// Pure client-side read-only Bencode & .torrent metadata parser
// Computes real SHA-1 infoHashV1 via Web Crypto and builds magnet: links (no P2P sockets).

import { FilePriority, TorrentMetadata } from '../types/models';

type BencodeValue = number | Uint8Array | BencodeValue[] | { [key: string]: BencodeValue };

const decoder = new TextDecoder('utf-8', { fatal: false });

function bytesToHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function asString(val: BencodeValue | undefined): string {
  if (val instanceof Uint8Array) return decoder.decode(val);
  if (typeof val === 'number') return String(val);
  return '';
}

export async function parseTorrentBytes(input: ArrayBuffer | Uint8Array): Promise<{
  metadata: TorrentMetadata;
  magnetUri: string;
}> {
  const buf = input instanceof Uint8Array ? input : new Uint8Array(input);
  let pos = 0;
  const infoSliceRef: { value: { start: number; end: number } | null } = { value: null };

  function readInt(): number {
    pos++; // skip 'i'
    const endIdx = buf.indexOf(0x65, pos); // 'e'
    if (endIdx === -1) throw new Error('Invalid bencode integer.');
    const numStr = decoder.decode(buf.subarray(pos, endIdx));
    pos = endIdx + 1;
    const n = Number(numStr);
    if (!Number.isFinite(n)) throw new Error('Invalid integer value in .torrent file.');
    return n;
  }

  function readBytes(): Uint8Array {
    const colon = buf.indexOf(0x3a, pos); // ':'
    if (colon === -1) throw new Error('Invalid bencode byte string.');
    const lenStr = decoder.decode(buf.subarray(pos, colon));
    const len = Number(lenStr);
    if (!Number.isInteger(len) || len < 0 || colon + 1 + len > buf.length) {
      throw new Error('Corrupt byte string length in .torrent file.');
    }
    pos = colon + 1;
    const out = buf.subarray(pos, pos + len);
    pos += len;
    return out;
  }

  function readValue(depth: number): BencodeValue {
    if (depth > 20) throw new Error('Torrent nesting depth exceeded.');
    if (pos >= buf.length) throw new Error('Unexpected end of .torrent file.');
    const ch = buf[pos];
    if (ch === 0x69) return readInt(); // 'i'
    if (ch === 0x6c) {
      // 'l'
      pos++;
      const list: BencodeValue[] = [];
      while (pos < buf.length && buf[pos] !== 0x65) {
        list.push(readValue(depth + 1));
      }
      if (buf[pos] !== 0x65) throw new Error('Unterminated bencode list.');
      pos++;
      return list;
    }
    if (ch === 0x64) {
      // 'd'
      pos++;
      const dict: { [key: string]: BencodeValue } = {};
      while (pos < buf.length && buf[pos] !== 0x65) {
        const keyBytes = readBytes();
        const key = decoder.decode(keyBytes);
        const valStart = pos;
        const val = readValue(depth + 1);
        const valEnd = pos;
        if (depth === 0 && key === 'info') {
          infoSliceRef.value = { start: valStart, end: valEnd };
        }
        dict[key] = val;
      }
      if (buf[pos] !== 0x65) throw new Error('Unterminated bencode dictionary.');
      pos++;
      return dict;
    }
    if (ch >= 0x30 && ch <= 0x39) return readBytes();
    throw new Error(`Invalid bencode marker byte: 0x${ch.toString(16)}`);
  }

  const root = readValue(0);
  if (!(root && typeof root === 'object' && !Array.isArray(root) && !(root instanceof Uint8Array))) {
    throw new Error('Torrent file root must be a dictionary.');
  }

  const infoRaw = root.info;
  if (!(infoRaw && typeof infoRaw === 'object' && !Array.isArray(infoRaw) && !(infoRaw instanceof Uint8Array))) {
    throw new Error('Torrent file is missing its "info" dictionary.');
  }

  const info = infoRaw as { [key: string]: BencodeValue };
  let infoHashV1: string | null = null;
  if (infoSliceRef.value && typeof crypto !== 'undefined' && crypto.subtle) {
    const rawInfo = buf.subarray(infoSliceRef.value.start, infoSliceRef.value.end);
    const copy = new Uint8Array(rawInfo.byteLength);
    copy.set(rawInfo);
    const digest = await crypto.subtle.digest('SHA-1', copy);
    infoHashV1 = bytesToHex(digest);
  }

  const name = asString(info.name) || 'torrent-download';
  const pieceLength = typeof info['piece length'] === 'number' ? info['piece length'] : 0;
  const piecesBytes = info.pieces instanceof Uint8Array ? info.pieces : new Uint8Array(0);
  const pieceCount = Math.floor(piecesBytes.byteLength / 20);
  const isPrivate = info.private === 1;

  const files: TorrentMetadata['files'] = [];
  let totalSize = 0;

  if (Array.isArray(info.files)) {
    info.files.forEach((fRaw, idx) => {
      if (!(fRaw && typeof fRaw === 'object' && !Array.isArray(fRaw) && !(fRaw instanceof Uint8Array))) return;
      const f = fRaw as { [key: string]: BencodeValue };
      const size = typeof f.length === 'number' && f.length >= 0 ? f.length : 0;
      const pathParts = Array.isArray(f.path) ? f.path.map((p) => asString(p)).filter(Boolean) : [];
      const filePath = pathParts.length > 0 ? pathParts.join('/') : `file-${idx + 1}`;
      totalSize += size;
      files.push({
        index: idx,
        path: filePath,
        size,
        priority: FilePriority.NORMAL,
        doneBytes: 0,
      });
    });
  } else {
    const len = typeof info.length === 'number' && info.length >= 0 ? info.length : 0;
    totalSize = len;
    files.push({
      index: 0,
      path: name,
      size: len,
      priority: FilePriority.NORMAL,
      doneBytes: 0,
    });
  }

  const trackerSet = new Set<string>();
  const primaryAnnounce = asString(root.announce);
  if (primaryAnnounce) trackerSet.add(primaryAnnounce);
  if (Array.isArray(root['announce-list'])) {
    for (const tier of root['announce-list']) {
      if (Array.isArray(tier)) {
        for (const t of tier) {
          const s = asString(t);
          if (s) trackerSet.add(s);
        }
      }
    }
  }
  const trackers = Array.from(trackerSet);

  const webSeeds: string[] = [];
  if (root['url-list'] instanceof Uint8Array) {
    const ws = asString(root['url-list']);
    if (ws) webSeeds.push(ws);
  } else if (Array.isArray(root['url-list'])) {
    root['url-list'].forEach((u) => {
      const ws = asString(u);
      if (ws) webSeeds.push(ws);
    });
  }

  const metadata: TorrentMetadata = {
    infoHashV1,
    infoHashV2: null,
    name,
    totalSize,
    pieceLength,
    pieceCount,
    files,
    trackers,
    webSeeds,
    comment: asString(root.comment) || null,
    createdBy: asString(root['created by']) || null,
    creationDateSeconds: typeof root['creation date'] === 'number' ? root['creation date'] : null,
    isPrivate,
  };

  const magnetParts: string[] = [];
  if (infoHashV1) magnetParts.push(`xt=urn:btih:${infoHashV1}`);
  magnetParts.push(`dn=${encodeURIComponent(name)}`);
  trackers.slice(0, 8).forEach((tr) => magnetParts.push(`tr=${encodeURIComponent(tr)}`));
  const magnetUri = infoHashV1 ? `magnet:?${magnetParts.join('&')}` : '';

  return { metadata, magnetUri };
}
