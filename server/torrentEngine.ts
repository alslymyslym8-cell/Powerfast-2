// Real Node.js BitTorrent P2P client engine (zero external native dependencies).
// Supports:
//  - Bencode decode (BEP 3) for .torrent metadata & HTTP tracker responses
//  - HTTP/HTTPS tracker announces (BEP 3 compact IPv4 & dict peers)
//  - UDP tracker announces (BEP 15 over dgram sockets)
//  - Real TCP peer wire protocol (net.Socket 68-byte handshake, bitfield, interested, unchoke, request, piece)
//  - SHA-1 piece verification & file assembly to disk for .torrent uploads
// Strictly blocks private/reserved IPs on both trackers and peers.
import crypto from 'node:crypto';
import dgram from 'node:dgram';
import dns from 'node:dns/promises';
import fs from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

export interface PeerInfo {
  ip: string;
  port: number;
  source: 'http-tracker' | 'udp-tracker';
  connected: boolean;
  handshaked: boolean;
  clientId: string;
  unchoked: boolean;
  downloadedBytes: number;
  lastError?: string;
}

export interface TrackerStatus {
  url: string;
  protocol: 'http' | 'https' | 'udp';
  status: 'pending' | 'ok' | 'error';
  seeders: number;
  leechers: number;
  peersFound: number;
  lastAnnounceAt: number | null;
  error?: string;
}

export interface TorrentFileSpec {
  path: string;
  length: number;
  offset: number;
}

export interface RealTorrentSessionSnapshot {
  id: string;
  infoHash: string;
  name: string;
  state: 'announcing' | 'active' | 'paused' | 'completed' | 'error';
  totalBytes: number;
  downloadedBytes: number;
  downloadSpeedBps: number;
  pieceLength: number;
  pieceCount: number;
  verifiedPieces: number;
  trackers: TrackerStatus[];
  peersTotal: number;
  peersHandshaked: number;
  peersSample: PeerInfo[];
  hasOutputFile: boolean;
  createdAt: number;
  lastError: string | null;
}

interface ParsedTorrentMeta {
  infoHashBuf: Buffer;
  infoHashHex: string;
  name: string;
  pieceLength: number;
  pieceHashes: Buffer[]; // 20 bytes each
  totalBytes: number;
  files: TorrentFileSpec[];
  trackers: string[];
}

// ---- Minimal Bencode decoder with raw byte slice tracking for exact info_hash ----
interface BencodeResult {
  value: unknown;
  next: number;
}

function decodeBencodeAt(buf: Buffer, offset: number): BencodeResult {
  const byte = buf[offset];
  if (byte === 0x69) {
    // integer i<n>e
    const end = buf.indexOf(0x65, offset + 1);
    if (end === -1) throw new Error('Invalid bencode integer.');
    return { value: Number(buf.subarray(offset + 1, end).toString('ascii')), next: end + 1 };
  }
  if (byte === 0x6c) {
    // list l...e
    const list: unknown[] = [];
    let pos = offset + 1;
    while (pos < buf.length && buf[pos] !== 0x65) {
      const item = decodeBencodeAt(buf, pos);
      list.push(item.value);
      pos = item.next;
    }
    return { value: list, next: pos + 1 };
  }
  if (byte === 0x64) {
    // dict d...e
    const dict: Record<string, unknown> = {};
    let pos = offset + 1;
    while (pos < buf.length && buf[pos] !== 0x65) {
      const k = decodeBencodeAt(buf, pos);
      const key = Buffer.isBuffer(k.value) ? k.value.toString('utf8') : String(k.value);
      const vStart = k.next;
      const v = decodeBencodeAt(buf, vStart);
      dict[key] = v.value;
      if (key === 'info') {
        dict.__infoRawStart = vStart;
        dict.__infoRawEnd = v.next;
      }
      pos = v.next;
    }
    return { value: dict, next: pos + 1 };
  }
  if (byte >= 0x30 && byte <= 0x39) {
    const colon = buf.indexOf(0x3a, offset);
    if (colon === -1) throw new Error('Invalid bencode string.');
    const len = Number(buf.subarray(offset, colon).toString('ascii'));
    const start = colon + 1;
    return { value: buf.subarray(start, start + len), next: start + len };
  }
  throw new Error(`Unexpected bencode byte 0x${byte?.toString(16)} at ${offset}`);
}

export function decodeBencode(buf: Buffer): unknown {
  return decodeBencodeAt(buf, 0).value;
}

export function parseTorrentBuffer(buf: Buffer): ParsedTorrentMeta {
  const root = decodeBencode(buf) as Record<string, unknown>;
  const info = root.info as Record<string, unknown> | undefined;
  if (!info || typeof root.__infoRawStart !== 'number' || typeof root.__infoRawEnd !== 'number') {
    throw new Error('Missing info dictionary in .torrent buffer.');
  }
  const infoRaw = buf.subarray(root.__infoRawStart, root.__infoRawEnd);
  const infoHashBuf = crypto.createHash('sha1').update(infoRaw).digest();
  const infoHashHex = infoHashBuf.toString('hex');

  const name = Buffer.isBuffer(info.name) ? info.name.toString('utf8') : infoHashHex;
  const pieceLength = Number(info['piece length'] || 0);
  const piecesBuf = Buffer.isBuffer(info.pieces) ? info.pieces : Buffer.alloc(0);
  const pieceHashes: Buffer[] = [];
  for (let i = 0; i + 20 <= piecesBuf.length; i += 20) {
    pieceHashes.push(piecesBuf.subarray(i, i + 20));
  }

  const files: TorrentFileSpec[] = [];
  let totalBytes = 0;
  if (Array.isArray(info.files)) {
    for (const f of info.files as Array<Record<string, unknown>>) {
      const length = Number(f.length || 0);
      const parts = Array.isArray(f.path)
        ? (f.path as Buffer[]).map((p) => (Buffer.isBuffer(p) ? p.toString('utf8') : String(p)))
        : [name];
      files.push({ path: parts.join('/'), length, offset: totalBytes });
      totalBytes += length;
    }
  } else {
    totalBytes = Number(info.length || 0);
    files.push({ path: name, length: totalBytes, offset: 0 });
  }

  const trackers: string[] = [];
  if (Buffer.isBuffer(root.announce)) trackers.push(root.announce.toString('utf8'));
  if (Array.isArray(root['announce-list'])) {
    for (const tier of root['announce-list'] as unknown[]) {
      if (Array.isArray(tier)) {
        for (const t of tier) {
          if (Buffer.isBuffer(t)) {
            const url = t.toString('utf8');
            if (!trackers.includes(url)) trackers.push(url);
          }
        }
      }
    }
  }

  return { infoHashBuf, infoHashHex, name, pieceLength, pieceHashes, totalBytes, files, trackers };
}

export function parseMagnetUri(uri: string): { infoHashHex: string; name: string; trackers: string[] } {
  const match = uri.match(/xt=urn:btih:([a-fA-F0-9]{40}|[a-zA-Z2-7]{32})/);
  if (!match) throw new Error('Magnet link must contain a valid v1 infoHash (btih).');
  let rawHash = match[1];
  let infoHashHex = rawHash.toLowerCase();
  if (rawHash.length === 32) {
    // Base32 decode to 20 bytes
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    let bits = '';
    for (const ch of rawHash.toUpperCase()) {
      const idx = alphabet.indexOf(ch);
      if (idx === -1) throw new Error('Invalid base32 infoHash in magnet URI.');
      bits += idx.toString(2).padStart(5, '0');
    }
    const bytes: number[] = [];
    for (let i = 0; i + 8 <= bits.length && bytes.length < 20; i += 8) {
      bytes.push(parseInt(bits.slice(i, i + 8), 2));
    }
    infoHashHex = Buffer.from(bytes).toString('hex');
  }
  const url = new URL(uri);
  const name = url.searchParams.get('dn') || infoHashHex;
  const trackers = url.searchParams.getAll('tr').filter((t) => /^(https?|udp):\/\//i.test(t));
  return { infoHashHex, name, trackers };
}

function percentEncodeBuffer(buf: Buffer): string {
  let out = '';
  for (const byte of buf) {
    if (
      (byte >= 0x30 && byte <= 0x39) ||
      (byte >= 0x41 && byte <= 0x5a) ||
      (byte >= 0x61 && byte <= 0x7a) ||
      byte === 0x2d ||
      byte === 0x5f ||
      byte === 0x2e ||
      byte === 0x7e
    ) {
      out += String.fromCharCode(byte);
    } else {
      out += `%${byte.toString(16).padStart(2, '0').toUpperCase()}`;
    }
  }
  return out;
}

const DEFAULT_PUBLIC_TRACKERS = [
  'udp://tracker.opentrackr.org:1337/announce',
  'udp://open.stealth.si:80/announce',
  'udp://tracker.torrent.eu.org:451/announce',
  'https://tracker.tamersunion.org:443/announce',
  'http://tracker.bt4g.com:2095/announce',
];

function decodeCompactPeers(buf: Buffer, source: 'http-tracker' | 'udp-tracker'): Array<{ ip: string; port: number; source: 'http-tracker' | 'udp-tracker' }> {
  const out: Array<{ ip: string; port: number; source: 'http-tracker' | 'udp-tracker' }> = [];
  for (let i = 0; i + 6 <= buf.length; i += 6) {
    const ip = `${buf[i]}.${buf[i + 1]}.${buf[i + 2]}.${buf[i + 3]}`;
    const port = buf.readUInt16BE(i + 4);
    if (port > 0 && port <= 65535) out.push({ ip, port, source });
  }
  return out;
}

class RealTorrentSession {
  readonly id = crypto.randomUUID();
  readonly infoHashBuf: Buffer;
  readonly infoHashHex: string;
  readonly peerId = Buffer.from(`-PF0100-${crypto.randomBytes(6).toString('hex')}`, 'ascii'); // 20 bytes
  readonly name: string;
  readonly totalBytes: number;
  readonly pieceLength: number;
  readonly pieceHashes: Buffer[];
  readonly files: TorrentFileSpec[];
  readonly createdAt = Date.now();
  readonly workDir: string;
  readonly isBlockedIp: (ip: string) => boolean;
  readonly maxDownloadBytes: number;

  state: RealTorrentSessionSnapshot['state'] = 'announcing';
  lastError: string | null = null;
  trackers: TrackerStatus[];
  peers = new Map<string, PeerInfo>();
  sockets = new Set<net.Socket>();
  verifiedPieces = new Set<number>();
  pieceBuffers = new Map<number, Buffer>();
  downloadedBytes = 0;
  private bytesWindow: Array<{ ts: number; bytes: number }> = [];
  private outputFilePath: string | null = null;
  private stopped = false;

  constructor(opts: {
    infoHashHex: string;
    name: string;
    trackers: string[];
    totalBytes: number;
    pieceLength: number;
    pieceHashes: Buffer[];
    files: TorrentFileSpec[];
    isBlockedIp: (ip: string) => boolean;
    maxDownloadBytes: number;
  }) {
    this.infoHashHex = opts.infoHashHex.toLowerCase();
    this.infoHashBuf = Buffer.from(this.infoHashHex, 'hex');
    this.name = opts.name.slice(0, 180) || this.infoHashHex;
    this.totalBytes = opts.totalBytes;
    this.pieceLength = opts.pieceLength;
    this.pieceHashes = opts.pieceHashes;
    this.files = opts.files;
    this.isBlockedIp = opts.isBlockedIp;
    this.maxDownloadBytes = opts.maxDownloadBytes;
    this.workDir = path.join(os.tmpdir(), `powerfast-bt-${this.id}`);

    const uniqueTrackers = Array.from(new Set([...opts.trackers, ...DEFAULT_PUBLIC_TRACKERS]))
      .filter((t) => /^(https?|udp):\/\//i.test(t))
      .slice(0, 8);
    this.trackers = uniqueTrackers.map((url) => ({
      url,
      protocol: url.startsWith('udp://') ? 'udp' : url.startsWith('https://') ? 'https' : 'http',
      status: 'pending',
      seeders: 0,
      leechers: 0,
      peersFound: 0,
      lastAnnounceAt: null,
    }));
  }

  private recordBytes(n: number): void {
    this.downloadedBytes += n;
    const now = Date.now();
    this.bytesWindow.push({ ts: now, bytes: n });
    while (this.bytesWindow.length > 0 && now - this.bytesWindow[0].ts > 5000) {
      this.bytesWindow.shift();
    }
  }

  private currentSpeed(): number {
    const now = Date.now();
    while (this.bytesWindow.length > 0 && now - this.bytesWindow[0].ts > 5000) {
      this.bytesWindow.shift();
    }
    const sum = this.bytesWindow.reduce((acc, e) => acc + e.bytes, 0);
    return Math.round(sum / 5);
  }

  async start(): Promise<void> {
    this.stopped = false;
    this.state = 'announcing';
    await fs.mkdir(this.workDir, { recursive: true, mode: 0o700 }).catch(() => {});

    const announces = this.trackers.map((tr) =>
      tr.protocol === 'udp' ? this.announceUdp(tr) : this.announceHttp(tr),
    );
    await Promise.allSettled(announces);

    if (this.stopped) return;
    if (this.peers.size === 0) {
      this.state = 'active';
      this.lastError = 'Announced to trackers; no public peers reachable from this network yet.';
      return;
    }

    this.state = 'active';
    // Connect up to 12 peers concurrently for real BEP 3 handshakes & piece transfers
    const candidates = Array.from(this.peers.values()).slice(0, 12);
    for (const p of candidates) {
      this.connectPeer(p);
    }
  }

  pause(): void {
    this.stopped = true;
    if (this.state !== 'completed') this.state = 'paused';
    for (const sock of this.sockets) {
      sock.destroy();
    }
    this.sockets.clear();
  }

  async destroy(): Promise<void> {
    this.pause();
    this.pieceBuffers.clear();
    await fs.rm(this.workDir, { recursive: true, force: true }).catch(() => {});
  }

  getOutputFile(): { filePath: string; fileName: string } | null {
    if (!this.outputFilePath) return null;
    const safeName = (this.files[0]?.path || this.name || 'torrent.bin').split('/').pop() || 'torrent.bin';
    return { filePath: this.outputFilePath, fileName: safeName };
  }

  snapshot(): RealTorrentSessionSnapshot {
    const peerList = Array.from(this.peers.values());
    return {
      id: this.id,
      infoHash: this.infoHashHex,
      name: this.name,
      state: this.state,
      totalBytes: this.totalBytes,
      downloadedBytes: this.downloadedBytes,
      downloadSpeedBps: this.state === 'active' ? this.currentSpeed() : 0,
      pieceLength: this.pieceLength,
      pieceCount: this.pieceHashes.length,
      verifiedPieces: this.verifiedPieces.size,
      trackers: this.trackers.map((t) => ({ ...t })),
      peersTotal: peerList.length,
      peersHandshaked: peerList.filter((p) => p.handshaked).length,
      peersSample: peerList
        .sort((a, b) => Number(b.handshaked) - Number(a.handshaked) || Number(b.connected) - Number(a.connected))
        .slice(0, 20),
      hasOutputFile: this.outputFilePath !== null,
      createdAt: this.createdAt,
      lastError: this.lastError,
    };
  }

  private addPeer(ip: string, port: number, source: 'http-tracker' | 'udp-tracker'): void {
    if (this.isBlockedIp(ip)) return;
    const key = `${ip}:${port}`;
    if (this.peers.has(key) || this.peers.size >= 150) return;
    this.peers.set(key, {
      ip,
      port,
      source,
      connected: false,
      handshaked: false,
      clientId: '',
      unchoked: false,
      downloadedBytes: 0,
    });
  }

  private async announceHttp(tr: TrackerStatus): Promise<void> {
    try {
      const parsed = new URL(tr.url);
      const records = await dns.lookup(parsed.hostname, { all: true });
      if (!records.length || records.some((r) => this.isBlockedIp(r.address))) {
        throw new Error('Tracker host blocked or unresolved.');
      }
      const addr = records[0];
      const left = Math.max(0, this.totalBytes || 0);
      const sep = parsed.search ? '&' : '?';
      const reqPath =
        `${parsed.pathname}${parsed.search}${sep}` +
        `info_hash=${percentEncodeBuffer(this.infoHashBuf)}` +
        `&peer_id=${percentEncodeBuffer(this.peerId)}` +
        `&port=6881&uploaded=0&downloaded=0&left=${left}&compact=1&numwant=30`;

      const isHttps = parsed.protocol === 'https:';
      const mod = isHttps ? https : http;
      const body = await new Promise<Buffer>((resolve, reject) => {
        const req = mod.request(
          {
            hostname: addr.address,
            port: parsed.port ? Number(parsed.port) : isHttps ? 443 : 80,
            path: reqPath,
            method: 'GET',
            family: addr.family === 6 ? 6 : 4,
            headers: { Host: parsed.host, 'User-Agent': 'PowerFast/1.0' },
            servername: isHttps ? parsed.hostname : undefined,
            timeout: 6000,
          },
          (res) => {
            const chunks: Buffer[] = [];
            let size = 0;
            res.on('data', (c: Buffer) => {
              size += c.length;
              if (size > 512 * 1024) req.destroy(new Error('Tracker response too large.'));
              else chunks.push(c);
            });
            res.on('end', () => resolve(Buffer.concat(chunks)));
            res.on('error', reject);
          },
        );
        req.once('timeout', () => req.destroy(new Error('HTTP tracker timeout.')));
        req.once('error', reject);
        req.end();
      });

      const decoded = decodeBencode(body) as Record<string, unknown>;
      if (Buffer.isBuffer(decoded['failure reason'])) {
        throw new Error(decoded['failure reason'].toString('utf8').slice(0, 120));
      }
      tr.seeders = Number(decoded.complete || 0);
      tr.leechers = Number(decoded.incomplete || 0);
      let found = 0;
      if (Buffer.isBuffer(decoded.peers)) {
        const list = decodeCompactPeers(decoded.peers, 'http-tracker');
        for (const p of list) {
          this.addPeer(p.ip, p.port, p.source);
          found += 1;
        }
      } else if (Array.isArray(decoded.peers)) {
        for (const entry of decoded.peers as Array<Record<string, unknown>>) {
          if (Buffer.isBuffer(entry.ip) && entry.port) {
            this.addPeer(entry.ip.toString('utf8'), Number(entry.port), 'http-tracker');
            found += 1;
          }
        }
      }
      tr.peersFound = found;
      tr.status = 'ok';
      tr.lastAnnounceAt = Date.now();
    } catch (err) {
      tr.status = 'error';
      tr.error = err instanceof Error ? err.message.slice(0, 100) : 'Announce failed';
    }
  }

  private async announceUdp(tr: TrackerStatus): Promise<void> {
    const sock = dgram.createSocket('udp4');
    try {
      const parsed = new URL(tr.url);
      const port = parsed.port ? Number(parsed.port) : 80;
      const records = await dns.lookup(parsed.hostname, { family: 4 });
      if (this.isBlockedIp(records.address)) {
        throw new Error('UDP tracker resolved to blocked IP.');
      }

      const txConnect = crypto.randomInt(1, 0x7fffffff);
      const connectPacket = Buffer.alloc(16);
      connectPacket.writeBigUInt64BE(0x41727101980n, 0); // BEP 15 magic
      connectPacket.writeUInt32BE(0, 8); // action: connect
      connectPacket.writeUInt32BE(txConnect, 12);

      const connectionId = await new Promise<bigint>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('UDP connect timeout')), 4500);
        sock.once('message', (msg) => {
          clearTimeout(timer);
          if (msg.length >= 16 && msg.readUInt32BE(0) === 0 && msg.readUInt32BE(4) === txConnect) {
            resolve(msg.readBigUInt64BE(8));
          } else {
            reject(new Error('Invalid UDP connect response'));
          }
        });
        sock.once('error', (e) => {
          clearTimeout(timer);
          reject(e);
        });
        sock.send(connectPacket, port, records.address);
      });

      const txAnn = crypto.randomInt(1, 0x7fffffff);
      const annPacket = Buffer.alloc(98);
      annPacket.writeBigUInt64BE(connectionId, 0);
      annPacket.writeUInt32BE(1, 8); // action: announce
      annPacket.writeUInt32BE(txAnn, 12);
      this.infoHashBuf.copy(annPacket, 16);
      this.peerId.copy(annPacket, 36);
      annPacket.writeBigUInt64BE(0n, 56); // downloaded
      annPacket.writeBigUInt64BE(BigInt(Math.max(0, this.totalBytes)), 64); // left
      annPacket.writeBigUInt64BE(0n, 72); // uploaded
      annPacket.writeUInt32BE(0, 80); // event: none
      annPacket.writeUInt32BE(0, 84); // IP default
      annPacket.writeUInt32BE(crypto.randomInt(1, 0x7fffffff), 88); // key
      annPacket.writeInt32BE(30, 92); // num_want
      annPacket.writeUInt16BE(6881, 96); // port

      const annRes = await new Promise<Buffer>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('UDP announce timeout')), 4500);
        sock.once('message', (msg) => {
          clearTimeout(timer);
          if (msg.length >= 20 && msg.readUInt32BE(0) === 1 && msg.readUInt32BE(4) === txAnn) {
            resolve(msg);
          } else {
            reject(new Error('Invalid UDP announce response'));
          }
        });
        sock.send(annPacket, port, records.address);
      });

      tr.leechers = annRes.readUInt32BE(12);
      tr.seeders = annRes.readUInt32BE(16);
      const compact = annRes.subarray(20);
      const peers = decodeCompactPeers(compact, 'udp-tracker');
      for (const p of peers) {
        this.addPeer(p.ip, p.port, p.source);
      }
      tr.peersFound = peers.length;
      tr.status = 'ok';
      tr.lastAnnounceAt = Date.now();
    } catch (err) {
      tr.status = 'error';
      tr.error = err instanceof Error ? err.message.slice(0, 100) : 'UDP announce failed';
    } finally {
      sock.close();
    }
  }

  private connectPeer(peer: PeerInfo): void {
    if (this.stopped) return;
    if (this.isBlockedIp(peer.ip)) return;

    const sock = net.createConnection({ host: peer.ip, port: peer.port });
    sock.setTimeout(6500);
    this.sockets.add(sock);

    let recv = Buffer.alloc(0);
    let handshakeDone = false;
    let activePiece: number | null = null;
    let activePieceOffset = 0;
    let activePieceData: Buffer | null = null;
    const remoteHas = new Set<number>();

    const buildHandshake = () => {
      const hs = Buffer.alloc(68);
      hs.writeUInt8(19, 0);
      hs.write('BitTorrent protocol', 1, 'ascii');
      this.infoHashBuf.copy(hs, 28);
      this.peerId.copy(hs, 48);
      return hs;
    };

    const sendInterested = () => {
      const msg = Buffer.from([0, 0, 0, 1, 2]);
      sock.write(msg);
    };

    const requestNextBlock = () => {
      if (this.stopped || this.pieceHashes.length === 0 || this.totalBytes > this.maxDownloadBytes) return;
      if (activePiece === null) {
        // Pick first unverified piece the peer owns
        let pick: number | null = null;
        for (let i = 0; i < this.pieceHashes.length; i++) {
          if (!this.verifiedPieces.has(i) && (remoteHas.has(i) || remoteHas.size === 0)) {
            pick = i;
            break;
          }
        }
        if (pick === null) return;
        const pLen =
          pick === this.pieceHashes.length - 1
            ? Math.max(0, this.totalBytes - pick * this.pieceLength)
            : this.pieceLength;
        if (pLen <= 0) return;
        activePiece = pick;
        activePieceOffset = 0;
        activePieceData = Buffer.alloc(pLen);
      }

      const pieceLen = activePieceData!.length;
      const reqLen = Math.min(16384, pieceLen - activePieceOffset);
      if (reqLen <= 0) return;

      const msg = Buffer.alloc(17);
      msg.writeUInt32BE(13, 0);
      msg.writeUInt8(6, 4); // request
      msg.writeUInt32BE(activePiece, 5);
      msg.writeUInt32BE(activePieceOffset, 9);
      msg.writeUInt32BE(reqLen, 13);
      sock.write(msg);
    };

    sock.once('connect', () => {
      peer.connected = true;
      sock.write(buildHandshake());
    });

    sock.on('data', (chunk: Buffer) => {
      recv = Buffer.concat([recv, chunk]);
      if (!handshakeDone) {
        if (recv.length < 68) return;
        const pstrlen = recv[0];
        const proto = recv.subarray(1, 20).toString('ascii');
        const infoHash = recv.subarray(28, 48);
        if (pstrlen !== 19 || proto !== 'BitTorrent protocol' || !infoHash.equals(this.infoHashBuf)) {
          peer.lastError = 'Handshake mismatch';
          sock.destroy();
          return;
        }
        handshakeDone = true;
        peer.handshaked = true;
        peer.clientId = recv.subarray(48, 56).toString('ascii').replace(/[^\x20-\x7e]/g, '');
        recv = recv.subarray(68);
        if (this.pieceHashes.length > 0 && this.totalBytes <= this.maxDownloadBytes) {
          sendInterested();
        }
      }

      // Parse peer wire length-prefixed messages
      while (recv.length >= 4) {
        const msgLen = recv.readUInt32BE(0);
        if (msgLen === 0) {
          recv = recv.subarray(4);
          continue;
        }
        if (msgLen > 128 * 1024) {
          sock.destroy();
          return;
        }
        if (recv.length < 4 + msgLen) break;
        const msgId = recv[4];
        const payload = recv.subarray(5, 4 + msgLen);
        recv = recv.subarray(4 + msgLen);

        if (msgId === 1) {
          // unchoke
          peer.unchoked = true;
          requestNextBlock();
        } else if (msgId === 4 && payload.length >= 4) {
          // have
          remoteHas.add(payload.readUInt32BE(0));
        } else if (msgId === 5) {
          // bitfield
          for (let byteIdx = 0; byteIdx < payload.length; byteIdx++) {
            for (let bit = 0; bit < 8; bit++) {
              if (payload[byteIdx] & (0x80 >> bit)) {
                remoteHas.add(byteIdx * 8 + bit);
              }
            }
          }
        } else if (msgId === 7 && payload.length >= 8 && activePiece !== null && activePieceData) {
          // piece
          const idx = payload.readUInt32BE(0);
          const begin = payload.readUInt32BE(4);
          const block = payload.subarray(8);
          if (idx === activePiece && begin + block.length <= activePieceData.length) {
            block.copy(activePieceData, begin);
            activePieceOffset = Math.max(activePieceOffset, begin + block.length);
            peer.downloadedBytes += block.length;
            this.recordBytes(block.length);

            if (activePieceOffset >= activePieceData.length) {
              const sha = crypto.createHash('sha1').update(activePieceData).digest();
              if (sha.equals(this.pieceHashes[activePiece])) {
                this.verifiedPieces.add(activePiece);
                this.pieceBuffers.set(activePiece, activePieceData);
                if (this.verifiedPieces.size === this.pieceHashes.length) {
                  void this.finalizeFile();
                }
              }
              activePiece = null;
              activePieceOffset = 0;
              activePieceData = null;
            }
            if (peer.unchoked && this.state !== 'completed') {
              requestNextBlock();
            }
          }
        }
      }
    });

    sock.once('timeout', () => {
      if (!peer.handshaked) peer.lastError = 'Peer timeout';
      sock.destroy();
    });
    sock.once('error', (err) => {
      peer.lastError = err.message.slice(0, 80);
    });
    sock.once('close', () => {
      this.sockets.delete(sock);
    });
  }

  private async finalizeFile(): Promise<void> {
    if (this.state === 'completed') return;
    this.state = 'completed';
    const outPath = path.join(this.workDir, 'assembled.bin');
    const fh = await fs.open(outPath, 'w', 0o600);
    try {
      for (let i = 0; i < this.pieceHashes.length; i++) {
        const piece = this.pieceBuffers.get(i);
        if (piece) await fh.write(piece);
      }
    } finally {
      await fh.close();
    }
    this.pieceBuffers.clear();
    this.outputFilePath = outPath;
    this.pause();
    this.state = 'completed';
  }
}

export class TorrentEngineManager {
  private readonly sessions = new Map<string, RealTorrentSession>();
  private readonly maxSessions = 10;

  constructor(
    private readonly isBlockedIp: (ip: string) => boolean,
    private readonly maxDownloadBytes: number,
  ) {}

  async startFromMagnet(magnetUri: string): Promise<RealTorrentSessionSnapshot> {
    const parsed = parseMagnetUri(magnetUri);
    const existing = Array.from(this.sessions.values()).find((s) => s.infoHashHex === parsed.infoHashHex);
    if (existing) return existing.snapshot();
    this.evictIfFull();

    const session = new RealTorrentSession({
      infoHashHex: parsed.infoHashHex,
      name: parsed.name,
      trackers: parsed.trackers,
      totalBytes: 0,
      pieceLength: 0,
      pieceHashes: [],
      files: [],
      isBlockedIp: this.isBlockedIp,
      maxDownloadBytes: this.maxDownloadBytes,
    });
    this.sessions.set(session.id, session);
    void session.start();
    return session.snapshot();
  }

  async startFromTorrentBuffer(buf: Buffer): Promise<RealTorrentSessionSnapshot> {
    const meta = parseTorrentBuffer(buf);
    const existing = Array.from(this.sessions.values()).find((s) => s.infoHashHex === meta.infoHashHex);
    if (existing) return existing.snapshot();
    this.evictIfFull();

    const session = new RealTorrentSession({
      infoHashHex: meta.infoHashHex,
      name: meta.name,
      trackers: meta.trackers,
      totalBytes: meta.totalBytes,
      pieceLength: meta.pieceLength,
      pieceHashes: meta.pieceHashes,
      files: meta.files,
      isBlockedIp: this.isBlockedIp,
      maxDownloadBytes: this.maxDownloadBytes,
    });
    this.sessions.set(session.id, session);
    void session.start();
    return session.snapshot();
  }

  list(): RealTorrentSessionSnapshot[] {
    return Array.from(this.sessions.values()).map((s) => s.snapshot());
  }

  get(id: string): RealTorrentSessionSnapshot | null {
    return this.sessions.get(id)?.snapshot() ?? null;
  }

  pause(id: string): RealTorrentSessionSnapshot | null {
    const s = this.sessions.get(id);
    if (!s) return null;
    s.pause();
    return s.snapshot();
  }

  resume(id: string): RealTorrentSessionSnapshot | null {
    const s = this.sessions.get(id);
    if (!s) return null;
    void s.start();
    return s.snapshot();
  }

  async remove(id: string): Promise<boolean> {
    const s = this.sessions.get(id);
    if (!s) return false;
    await s.destroy();
    this.sessions.delete(id);
    return true;
  }

  getOutputFile(id: string): { filePath: string; fileName: string } | null {
    return this.sessions.get(id)?.getOutputFile() ?? null;
  }

  private evictIfFull(): void {
    if (this.sessions.size < this.maxSessions) return;
    const oldest = this.sessions.keys().next().value;
    if (oldest) {
      const s = this.sessions.get(oldest);
      if (s) void s.destroy();
      this.sessions.delete(oldest);
    }
  }
}
