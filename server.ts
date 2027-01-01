import express from 'express';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import type { IncomingHttpHeaders, IncomingMessage } from 'node:http';
import {
  BandwidthBudgetTracker,
  BoundedTtlCache,
  ConcurrencyGuard,
  SessionAuthVault,
  SlidingWindowLimiter,
  createRateLimitMiddleware,
  getClientIp,
} from './server/security';
import { ShareBridge } from './server/shareBridge';
import {
  type MuxInputFile,
  createMuxWorkspace,
  detectFfmpeg,
  probeMediaFile,
  removeMuxWorkspace,
  remuxAndMuxMedia,
  sanitizeMediaExt,
} from './server/mediaMux';
import { cleanupParallelWorkspace, runParallelRangeDownload } from './server/parallelDownload';
import { TorrentEngineManager } from './server/torrentEngine';
import { runLiveSearch } from './server/liveSearch';
import { MdmEngine } from './server/mdmEngine';
import { createMdmRouter } from './server/mdmRoutes';
import { extractPageReaderContent } from './server/pageReader';
import { identifyResourceMultiEvidence } from './src/logic/formatRegistry';
import { analyzeDocumentFromHtml } from './src/logic/documentIntelligence';
import { type RawDiscoveredCandidate, buildUniversalResourceGraph } from './src/logic/resourceGraph';
import crypto from 'node:crypto';
import fsp from 'node:fs/promises';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const MAX_URL_LENGTH = 2048;
const MAX_REDIRECTS = 5;
const REQUEST_TIMEOUT_MS = 8000;
const DOWNLOAD_TIMEOUT_MS = 30000;
const MAX_HTML_BYTES = 1_500_000;
const DEFAULT_MAX_DOWNLOAD_BYTES = 100 * 1024 * 1024; // 100 MiB default proxy safety cap
const envMaxBytes = Number(process.env.MAX_DOWNLOAD_BYTES || '');
const MAX_DOWNLOAD_BYTES =
  Number.isFinite(envMaxBytes) && envMaxBytes >= 10 * 1024 * 1024
    ? Math.min(Math.floor(envMaxBytes), 500 * 1024 * 1024)
    : DEFAULT_MAX_DOWNLOAD_BYTES;
const MAX_MEDIA_ITEMS = 50;
const JS_RENDER_ENDPOINT = (process.env.JS_RENDER_ENDPOINT || '').trim();

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata.internal',
]);

// Starter tracker/ad domain suffixes used when adblockEnabled is true during live page scans
const STARTER_AD_HOST_SUFFIXES = [
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'googletagmanager.com',
  'google-analytics.com',
  'adservice.google.com',
  'pagead2.googlesyndication.com',
  'connect.facebook.net',
  'analytics.twitter.com',
  'ads-twitter.com',
  'taboola.com',
  'outbrain.com',
  'criteo.com',
  'scorecardresearch.com',
  'quantserve.com',
  'hotjar.com',
  'mixpanel.com',
  'segment.io',
  'ads.tracker.example',
];

type AccessStatus =
  | 'DIRECT_FILE'
  | 'PUBLIC'
  | 'CHALLENGE'
  | 'AUTH_REQUIRED'
  | 'BLOCKED'
  | 'NOT_FOUND'
  | 'ERROR';

type MediaKind = 'VIDEO' | 'AUDIO' | 'HLS' | 'DASH' | 'FILE' | 'DRM';

interface InspectedMedia {
  id: string;
  url: string;
  fileName: string;
  kind: MediaKind;
  mimeType: string;
  sizeBytes: number | null;
  protection: 'UNENCRYPTED' | 'DRM_PROTECTED';
  protectionSystem?: string;
}

interface InspectedNetworkEntry {
  id: string;
  url: string;
  method: string;
  status: number;
  contentType: string;
  contentLength: number | null;
  kind: 'NONE' | 'VIDEO' | 'AUDIO' | 'HLS' | 'DASH' | 'FILE';
  blocked: boolean;
  elapsedMillis: number;
  timeMillis: number;
}

interface InspectResponse {
  requestedUrl: string;
  finalUrl: string;
  title: string;
  httpStatus: number;
  contentType: string;
  contentLength: number | null;
  resumable: boolean;
  canEmbed: boolean;
  accessStatus: AccessStatus;
  statusMessage: string;
  serverHint: string | null;
  media: InspectedMedia[];
  network: InspectedNetworkEntry[];
  blockedCount: number;
}

function parseIpv4(ip: string): number[] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    nums.push(n);
  }
  return nums;
}

function isBlockedIpv4(ip: string): boolean {
  const oct = parseIpv4(ip);
  if (!oct) return true;
  const [a, b, c] = oct;
  if (a === 0) return true;
  if (a === 10) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && c === 0) return true;
  if (a === 192 && b === 0 && c === 2) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a >= 224) return true;
  return false;
}

function isBlockedIp(rawIp: string): boolean {
  const ip = rawIp.toLowerCase().trim();
  const family = net.isIP(ip);
  if (family === 4) return isBlockedIpv4(ip);
  if (family === 6) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('::ffff:')) {
      const tail = ip.slice('::ffff:'.length);
      if (net.isIP(tail) === 4) return isBlockedIpv4(tail);
      const hexParts = tail.split(':');
      if (hexParts.length === 2 && /^[0-9a-f]{1,4}$/.test(hexParts[0]) && /^[0-9a-f]{1,4}$/.test(hexParts[1])) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        return isBlockedIpv4(`${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`);
      }
      return true;
    }
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true;
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) return true;
    if (ip.startsWith('ff')) return true;
    if (ip.startsWith('2001:db8:')) return true;
    return false;
  }
  return true;
}

function parsePublicHttpUrl(raw: string): URL {
  if (raw.length === 0 || raw.length > MAX_URL_LENGTH) {
    throw new Error('URL must be between 1 and 2048 characters.');
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('Invalid URL format.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are supported.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('Local or private network addresses are not allowed.');
  }
  return parsed;
}

async function resolveSafeTarget(parsed: URL): Promise<{ address: string; family: 4 | 6 }> {
  const rawHost = parsed.hostname;
  const host = rawHost.startsWith('[') && rawHost.endsWith(']') ? rawHost.slice(1, -1) : rawHost;
  const literalFamily = net.isIP(host);
  if (literalFamily === 4 || literalFamily === 6) {
    if (isBlockedIp(host)) {
      throw new Error('Private or reserved IP addresses are not allowed.');
    }
    return { address: host, family: literalFamily };
  }
  const records = await dns.lookup(host, { all: true, verbatim: true });
  if (!records || records.length === 0) {
    throw new Error('Could not resolve host name.');
  }
  for (const rec of records) {
    if (isBlockedIp(rec.address)) {
      throw new Error('Target resolves to a private or reserved network address.');
    }
  }
  const chosen = records[0];
  return { address: chosen.address, family: chosen.family === 6 ? 6 : 4 };
}

function isAdHost(hostname: string, extraBlocked: string[]): boolean {
  const host = hostname.toLowerCase();
  for (const suffix of STARTER_AD_HOST_SUFFIXES) {
    if (host === suffix || host.endsWith(`.${suffix}`)) return true;
  }
  for (const extra of extraBlocked) {
    const clean = extra.toLowerCase().trim();
    if (!clean) continue;
    if (host === clean || host.endsWith(`.${clean}`)) return true;
  }
  return false;
}

function headerValue(headers: IncomingHttpHeaders, name: string): string {
  const val = headers[name.toLowerCase()];
  if (Array.isArray(val)) return val.join(', ');
  return val ?? '';
}

function singleFetch(
  parsed: URL,
  target: { address: string; family: 4 | 6 },
  method: 'GET' | 'HEAD' = 'GET',
): Promise<{
  status: number;
  headers: IncomingHttpHeaders;
  bodyText: string;
  contentType: string;
  contentLength: number | null;
  elapsedMillis: number;
}> {
  const startTime = Date.now();
  const isHttps = parsed.protocol === 'https:';
  const port = parsed.port ? Number(parsed.port) : isHttps ? 443 : 80;
  const reqPath = `${parsed.pathname}${parsed.search}`;

  return new Promise((resolve, reject) => {
    const client = isHttps ? https : http;
    const req = client.request(
      {
        host: target.address,
        family: target.family,
        port,
        path: reqPath,
        method,
        timeout: REQUEST_TIMEOUT_MS,
        servername: isHttps && net.isIP(parsed.hostname) === 0 ? parsed.hostname : undefined,
        headers: {
          Host: parsed.host,
          'User-Agent': 'PowerFastInspector/1.0 (+public-link-inspector)',
          Accept: 'text/html,application/xhtml+xml,application/pdf,application/vnd.apple.mpegurl,application/dash+xml,*/*;q=0.8',
          'Accept-Encoding': 'gzip, deflate, br',
          Connection: 'close',
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const headers = res.headers;
        const rawCt = headerValue(headers, 'content-type');
        const contentType = rawCt.split(';')[0].trim().toLowerCase() || 'application/octet-stream';
        const rawLen = headerValue(headers, 'content-length');
        const parsedLen = rawLen && /^\d+$/.test(rawLen) ? Number(rawLen) : null;

        const isRedirect = status >= 300 && status < 400 && Boolean(headers.location);
        const shouldReadBody =
          method === 'GET' &&
          !isRedirect &&
          (contentType.includes('text/html') ||
            contentType.includes('text/plain') ||
            contentType.includes('application/xhtml+xml') ||
            contentType.includes('application/vnd.apple.mpegurl') ||
            contentType.includes('application/x-mpegurl') ||
            contentType.includes('application/dash+xml'));

        if (!shouldReadBody) {
          res.destroy();
          resolve({
            status,
            headers,
            bodyText: '',
            contentType,
            contentLength: parsedLen,
            elapsedMillis: Date.now() - startTime,
          });
          return;
        }

        const encoding = headerValue(headers, 'content-encoding').toLowerCase().trim();
        let stream: NodeJS.ReadableStream = res;
        let decompressor: zlib.Gunzip | zlib.Inflate | zlib.BrotliDecompress | null = null;
        if (encoding === 'gzip' || encoding === 'x-gzip') {
          decompressor = zlib.createGunzip();
          res.pipe(decompressor);
          stream = decompressor;
        } else if (encoding === 'deflate') {
          decompressor = zlib.createInflate();
          res.pipe(decompressor);
          stream = decompressor;
        } else if (encoding === 'br') {
          decompressor = zlib.createBrotliDecompress();
          res.pipe(decompressor);
          stream = decompressor;
        }

        const chunks: Buffer[] = [];
        let received = 0;
        let finished = false;

        const finish = () => {
          if (finished) return;
          finished = true;
          resolve({
            status,
            headers,
            bodyText: Buffer.concat(chunks).toString('utf8'),
            contentType,
            contentLength: parsedLen,
            elapsedMillis: Date.now() - startTime,
          });
        };

        stream.on('data', (chunk: Buffer) => {
          if (finished) return;
          const remaining = MAX_HTML_BYTES - received;
          if (remaining <= 0) {
            decompressor?.destroy();
            res.destroy();
            finish();
            return;
          }
          if (chunk.length > remaining) {
            chunks.push(chunk.subarray(0, remaining));
            received += remaining;
            decompressor?.destroy();
            res.destroy();
            finish();
            return;
          }
          chunks.push(chunk);
          received += chunk.length;
        });
        stream.on('end', finish);
        stream.on('close', finish);
        stream.on('error', () => {
          res.destroy();
          finish();
        });
        res.on('error', () => {
          decompressor?.destroy();
          finish();
        });
      },
    );

    req.on('timeout', () => {
      req.destroy(new Error('Request timed out after 8 seconds.'));
    });
    req.on('error', (err) => {
      reject(err);
    });
    req.end();
  });
}

interface FollowedFetchResult {
  requestedUrl: string;
  finalUrl: string;
  finalParsed: URL;
  lastResult: Awaited<ReturnType<typeof singleFetch>>;
  network: InspectedNetworkEntry[];
}

const rawPageCache = new BoundedTtlCache<FollowedFetchResult>(90_000, 80);
const inFlightPageFetches = new Map<string, Promise<FollowedFetchResult>>();

async function fetchFollowedPageWithDedup(
  rawUrl: string,
  bypassCache = false,
): Promise<FollowedFetchResult> {
  const requestedParsed = parsePublicHttpUrl(rawUrl.trim());
  const requestedUrl = requestedParsed.toString();

  if (!bypassCache) {
    const cached = rawPageCache.get(requestedUrl);
    if (cached) return cached;
    const inflight = inFlightPageFetches.get(requestedUrl);
    if (inflight) return inflight;
  }

  const job = (async (): Promise<FollowedFetchResult> => {
    let currentParsed = requestedParsed;
    const network: InspectedNetworkEntry[] = [];
    let lastResult: Awaited<ReturnType<typeof singleFetch>> | null = null;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const safeTarget = await resolveSafeTarget(currentParsed);
      const res = await singleFetch(currentParsed, safeTarget, 'GET');
      lastResult = res;

      const classification = classifyByMimeOrExt(currentParsed.toString(), res.contentType);
      network.push({
        id: `net-${hop + 1}`,
        url: currentParsed.toString(),
        method: 'GET',
        status: res.status,
        contentType: res.contentType,
        contentLength: res.contentLength,
        kind: res.status >= 300 && res.status < 400 ? 'NONE' : classification.kind,
        blocked: false,
        elapsedMillis: res.elapsedMillis,
        timeMillis: Date.now(),
      });

      const location = headerValue(res.headers, 'location');
      if (res.status >= 300 && res.status < 400 && location) {
        if (hop === MAX_REDIRECTS) throw new Error('Too many redirects.');
        currentParsed = parsePublicHttpUrl(new URL(location, currentParsed).toString());
        continue;
      }
      break;
    }

    if (!lastResult) throw new Error('No response received.');
    const out: FollowedFetchResult = {
      requestedUrl,
      finalUrl: currentParsed.toString(),
      finalParsed: currentParsed,
      lastResult,
      network,
    };
    rawPageCache.set(requestedUrl, out);
    if (out.finalUrl !== requestedUrl) {
      rawPageCache.set(out.finalUrl, out);
    }
    return out;
  })();

  if (!bypassCache) {
    inFlightPageFetches.set(requestedUrl, job);
  }
  try {
    return await job;
  } finally {
    if (inFlightPageFetches.get(requestedUrl) === job) {
      inFlightPageFetches.delete(requestedUrl);
    }
  }
}

function openStreamRequest(
  parsed: URL,
  target: { address: string; family: 4 | 6 },
  extraHeaders?: { range?: string; ifRange?: string; vaultHeaders?: Record<string, string> },
): Promise<{ req: http.ClientRequest; res: IncomingMessage }> {
  const isHttps = parsed.protocol === 'https:';
  const port = parsed.port ? Number(parsed.port) : isHttps ? 443 : 80;
  const reqPath = `${parsed.pathname}${parsed.search}`;

  const reqHeaders: Record<string, string> = {
    Host: parsed.host,
    'User-Agent': 'PowerFastDownloader/1.0 (+public-file-fetch)',
    Accept: '*/*',
    'Accept-Encoding': 'identity',
    Connection: 'close',
  };
  if (extraHeaders?.vaultHeaders) {
    for (const [k, v] of Object.entries(extraHeaders.vaultHeaders)) {
      const clean = v.replace(/[\r\n]/g, '').trim();
      if (!clean) continue;
      if (k === 'user-agent') reqHeaders['User-Agent'] = clean;
      else if (k === 'authorization') reqHeaders.Authorization = clean;
      else if (k === 'cookie') reqHeaders.Cookie = clean;
      else if (k === 'referer') reqHeaders.Referer = clean;
      else if (k === 'x-api-key') reqHeaders['X-Api-Key'] = clean;
    }
  }
  if (extraHeaders?.range && /^bytes=\d+-\d*$/.test(extraHeaders.range)) {
    reqHeaders.Range = extraHeaders.range;
    if (extraHeaders.ifRange && extraHeaders.ifRange.length <= 200) {
      reqHeaders['If-Range'] = extraHeaders.ifRange;
    }
  }

  return new Promise((resolve, reject) => {
    const client = isHttps ? https : http;
    const req = client.request(
      {
        host: target.address,
        family: target.family,
        port,
        path: reqPath,
        method: 'GET',
        timeout: DOWNLOAD_TIMEOUT_MS,
        servername: isHttps && net.isIP(parsed.hostname) === 0 ? parsed.hostname : undefined,
        headers: reqHeaders,
      },
      (res) => resolve({ req, res }),
    );
    req.on('timeout', () => {
      req.destroy(new Error('Download request timed out.'));
    });
    req.on('error', reject);
    req.end();
  });
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

function sanitizeDownloadFileName(raw: string, fallback = 'download'): string {
  const cleaned = raw
    .replace(/[\r\n\0<>:"/\\|?*]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
  if (!cleaned || cleaned === '.' || cleaned === '..') return fallback;
  return cleaned;
}

function fileNameFromDisposition(disposition: string): string | null {
  if (!disposition) return null;
  const starMatch = /filename\*\s*=\s*(?:utf-8''|UTF-8'')([^;\s]+)/i.exec(disposition);
  if (starMatch) {
    try {
      const decoded = decodeURIComponent(starMatch[1].replace(/^["']|["']$/g, '')).trim();
      if (decoded) return sanitizeDownloadFileName(decoded);
    } catch {
      // fall through
    }
  }
  const plainMatch = /filename\s*=\s*"([^"]+)"|filename\s*=\s*([^;\s]+)/i.exec(disposition);
  const raw = (plainMatch?.[1] ?? plainMatch?.[2] ?? '').trim();
  return raw ? sanitizeDownloadFileName(raw) : null;
}

function fileNameFromUrl(urlStr: string, fallback = 'download'): string {
  try {
    const u = new URL(urlStr);
    const seg = u.pathname.split('/').filter(Boolean).pop() ?? '';
    const decoded = decodeURIComponent(seg).trim();
    return decoded ? sanitizeDownloadFileName(decoded, fallback) : fallback;
  } catch {
    return fallback;
  }
}

function classifyByMimeOrExt(
  urlStr: string,
  mimeType: string,
): { kind: 'NONE' | 'VIDEO' | 'AUDIO' | 'HLS' | 'DASH' | 'FILE'; guessedMime: string } {
  const mime = mimeType.toLowerCase();
  const cleanPath = (() => {
    try {
      return new URL(urlStr).pathname.toLowerCase();
    } catch {
      return urlStr.toLowerCase().split(/[?#]/)[0];
    }
  })();

  if (mime.includes('mpegurl') || cleanPath.endsWith('.m3u8') || cleanPath.endsWith('.m3u')) {
    return { kind: 'HLS', guessedMime: 'application/vnd.apple.mpegurl' };
  }
  if (mime.includes('dash+xml') || cleanPath.endsWith('.mpd')) {
    return { kind: 'DASH', guessedMime: 'application/dash+xml' };
  }
  if (mime.startsWith('video/') || /\.(mp4|webm|mkv|mov|avi|m4v|ogv)$/.test(cleanPath)) {
    return { kind: 'VIDEO', guessedMime: mime.startsWith('video/') ? mime : guessMimeFromExt(cleanPath) };
  }
  if (mime.startsWith('audio/') || /\.(mp3|m4a|aac|ogg|opus|flac|wav)$/.test(cleanPath)) {
    return { kind: 'AUDIO', guessedMime: mime.startsWith('audio/') ? mime : guessMimeFromExt(cleanPath) };
  }
  if (
    mime === 'application/pdf' ||
    mime === 'application/zip' ||
    mime === 'application/x-7z-compressed' ||
    mime === 'application/x-rar-compressed' ||
    mime === 'application/gzip' ||
    mime === 'application/x-tar' ||
    mime === 'application/epub+zip' ||
    mime === 'application/x-bittorrent' ||
    mime === 'application/octet-stream' ||
    /\.(pdf|zip|7z|rar|tar|gz|tgz|bz2|xz|iso|img|epub|docx?|xlsx?|pptx?|apk|exe|dmg|deb|rpm|torrent)$/.test(cleanPath)
  ) {
    return {
      kind: 'FILE',
      guessedMime: mime && mime !== 'text/html' ? mime : guessMimeFromExt(cleanPath),
    };
  }
  return { kind: 'NONE', guessedMime: mime || 'application/octet-stream' };
}

function guessMimeFromExt(lowerPath: string): string {
  if (lowerPath.endsWith('.pdf')) return 'application/pdf';
  if (lowerPath.endsWith('.mp4') || lowerPath.endsWith('.m4v')) return 'video/mp4';
  if (lowerPath.endsWith('.webm')) return 'video/webm';
  if (lowerPath.endsWith('.mkv')) return 'video/x-matroska';
  if (lowerPath.endsWith('.mov')) return 'video/quicktime';
  if (lowerPath.endsWith('.mp3')) return 'audio/mpeg';
  if (lowerPath.endsWith('.m4a')) return 'audio/mp4';
  if (lowerPath.endsWith('.aac')) return 'audio/aac';
  if (lowerPath.endsWith('.ogg') || lowerPath.endsWith('.opus')) return 'audio/ogg';
  if (lowerPath.endsWith('.flac')) return 'audio/flac';
  if (lowerPath.endsWith('.wav')) return 'audio/wav';
  if (lowerPath.endsWith('.zip')) return 'application/zip';
  if (lowerPath.endsWith('.7z')) return 'application/x-7z-compressed';
  if (lowerPath.endsWith('.rar')) return 'application/x-rar-compressed';
  if (lowerPath.endsWith('.gz') || lowerPath.endsWith('.tgz')) return 'application/gzip';
  if (lowerPath.endsWith('.iso')) return 'application/x-iso9660-image';
  if (lowerPath.endsWith('.epub')) return 'application/epub+zip';
  if (lowerPath.endsWith('.torrent')) return 'application/x-bittorrent';
  if (lowerPath.endsWith('.apk')) return 'application/vnd.android.package-archive';
  return 'application/octet-stream';
}

function checkCanEmbed(headers: IncomingHttpHeaders): boolean {
  const xfo = headerValue(headers, 'x-frame-options').toLowerCase();
  if (xfo.includes('deny') || xfo.includes('sameorigin')) return false;
  const csp = headerValue(headers, 'content-security-policy').toLowerCase();
  if (csp.includes('frame-ancestors')) {
    const match = /frame-ancestors\s+([^;]+)/.exec(csp);
    if (match) {
      const value = match[1].trim();
      if (value.includes("'none'") || (value.includes("'self'") && !value.includes('*'))) {
        return false;
      }
    }
  }
  return true;
}

function detectDrmInManifest(manifestText: string): string | null {
  const upper = manifestText.toUpperCase();
  if (upper.includes('EDEF8BA9-79D6-4ACE-A3C8-27DCD51D21ED') || upper.includes('WIDEVINE')) return 'Widevine';
  if (upper.includes('9A04F079-9840-4286-AB92-E65BE0885F95') || upper.includes('PLAYREADY')) return 'PlayReady';
  if (upper.includes('COM.APPLE.STREAMINGKEYDELIVERY') || upper.includes('FAIRPLAY')) return 'FairPlay';
  if (upper.includes('SAMPLE-AES') && upper.includes('KEYFORMAT=')) return 'DRM Key Format';
  return null;
}

function extractTitle(html: string): string {
  const match = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  if (!match) return '';
  return decodeHtmlEntities(match[1].replace(/\s+/g, ' ').trim()).slice(0, 180);
}

function collectJsonLdMedia(node: unknown, out: Array<{ url: string; mime?: string }>, depth = 0): void {
  if (depth > 6 || !node || out.length >= MAX_MEDIA_ITEMS) return;
  if (Array.isArray(node)) {
    for (const item of node) collectJsonLdMedia(item, out, depth + 1);
    return;
  }
  if (typeof node !== 'object') return;
  const obj = node as Record<string, unknown>;
  const mime = typeof obj.encodingFormat === 'string' ? obj.encodingFormat : undefined;
  for (const key of ['contentUrl', 'downloadUrl', 'embedUrl', 'url']) {
    const val = obj[key];
    if (typeof val === 'string' && (key !== 'url' || Boolean(mime))) {
      out.push({ url: val, mime });
    }
  }
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') collectJsonLdMedia(val, out, depth + 1);
  }
}

function extractFromHtml(
  html: string,
  baseUrl: string,
  adblockEnabled: boolean,
  extraBlockedHosts: string[],
): { media: InspectedMedia[]; blockedEntries: InspectedNetworkEntry[] } {
  const seen = new Set<string>();
  const blockedSeen = new Set<string>();
  const results: InspectedMedia[] = [];
  const blockedEntries: InspectedNetworkEntry[] = [];

  const attrPattern = /\b(?:href|src|data)\s*=\s*(?:"([^"]{1,1500})"|'([^']{1,1500})'|([^\s>"']{1,1500}))/gi;
  const ogMediaPattern = /<meta[^>]+(?:property|name)\s*=\s*["'](?:og:(?:video|audio)(?::url|:secure_url)?|citation_pdf_url)["'][^>]+content\s*=\s*["']([^"']{1,1500})["']/gi;
  const ogMediaPatternRev = /<meta[^>]+content\s*=\s*["']([^"']{1,1500})["'][^>]+(?:property|name)\s*=\s*["'](?:og:(?:video|audio)(?::url|:secure_url)?|citation_pdf_url)["']/gi;
  const pdfTypedTagPattern = /<(?:a|link|embed|object)[^>]+type\s*=\s*["']application\/pdf["'][^>]+(?:href|src|data)\s*=\s*["']([^"']{1,1500})["']/gi;
  const pdfTypedTagPatternRev = /<(?:a|link|embed|object)[^>]+(?:href|src|data)\s*=\s*["']([^"']{1,1500})["'][^>]+type\s*=\s*["']application\/pdf["']/gi;
  const jsonLdPattern = /<script[^>]+type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  const inlineMediaUrlPattern = /https?:\\?\/\\?\/[^\s"'<>\\]{1,500}\.(?:pdf|mp4|webm|mkv|mov|mp3|m4a|m3u8|mpd|zip|epub)(?:\?[^\s"'<>\\]{0,300})?/gi;

  const pushCandidate = (rawCandidate: string, forcedMime?: string) => {
    if (results.length >= MAX_MEDIA_ITEMS) return;
    const cleaned = decodeHtmlEntities(rawCandidate.replace(/\\\//g, '/').trim());
    if (
      !cleaned ||
      cleaned.startsWith('#') ||
      cleaned.startsWith('data:') ||
      cleaned.startsWith('javascript:') ||
      cleaned.startsWith('mailto:')
    ) {
      return;
    }
    let resolved: URL;
    try {
      resolved = new URL(cleaned, baseUrl);
    } catch {
      return;
    }
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return;
    const finalHref = resolved.toString();

    if (adblockEnabled && isAdHost(resolved.hostname, extraBlockedHosts)) {
      if (!blockedSeen.has(resolved.hostname) && blockedEntries.length < 25) {
        blockedSeen.add(resolved.hostname);
        blockedEntries.push({
          id: `blk-${blockedEntries.length + 1}`,
          url: finalHref,
          method: 'GET',
          status: 0,
          contentType: 'blocked/ad-tracker',
          contentLength: null,
          kind: 'NONE',
          blocked: true,
          elapsedMillis: 0,
          timeMillis: Date.now(),
        });
      }
      return;
    }

    if (seen.has(finalHref)) return;
    const { kind, guessedMime } = classifyByMimeOrExt(finalHref, forcedMime ?? '');
    if (kind === 'NONE') return;

    seen.add(finalHref);
    const rawName = fileNameFromUrl(finalHref, 'file');
    const fileName =
      forcedMime === 'application/pdf' && !rawName.toLowerCase().endsWith('.pdf')
        ? `${rawName}.pdf`
        : rawName;
    results.push({
      id: `live-${results.length + 1}`,
      url: finalHref,
      fileName,
      kind,
      mimeType: guessedMime,
      sizeBytes: null,
      protection: 'UNENCRYPTED',
    });
  };

  let match: RegExpExecArray | null;
  while ((match = ogMediaPattern.exec(html)) !== null) {
    const isCitationPdf = /citation_pdf_url/i.test(match[0]);
    pushCandidate(match[1], isCitationPdf ? 'application/pdf' : undefined);
  }
  while ((match = ogMediaPatternRev.exec(html)) !== null) {
    const isCitationPdf = /citation_pdf_url/i.test(match[0]);
    pushCandidate(match[1], isCitationPdf ? 'application/pdf' : undefined);
  }
  while ((match = pdfTypedTagPattern.exec(html)) !== null) {
    pushCandidate(match[1], 'application/pdf');
  }
  while ((match = pdfTypedTagPatternRev.exec(html)) !== null) {
    pushCandidate(match[1], 'application/pdf');
  }
  while ((match = jsonLdPattern.exec(html)) !== null) {
    try {
      const parsedJson = JSON.parse(match[1]);
      const found: Array<{ url: string; mime?: string }> = [];
      collectJsonLdMedia(parsedJson, found);
      for (const item of found) pushCandidate(item.url, item.mime);
    } catch {
      // ignore malformed JSON-LD blocks
    }
  }
  while ((match = attrPattern.exec(html)) !== null) {
    pushCandidate(match[1] ?? match[2] ?? match[3] ?? '');
    if (results.length >= MAX_MEDIA_ITEMS) break;
  }
  while ((match = inlineMediaUrlPattern.exec(html)) !== null) {
    pushCandidate(match[0]);
    if (results.length >= MAX_MEDIA_ITEMS) break;
  }

  return { media: results, blockedEntries };
}

function classifyChallenge(
  status: number,
  headers: IncomingHttpHeaders,
  bodyText: string,
): { isChallenge: boolean; hint: string | null } {
  const cfMitigated = headerValue(headers, 'cf-mitigated').toLowerCase();
  const server = headerValue(headers, 'server').toLowerCase();
  const lowerTitle = extractTitle(bodyText).toLowerCase();
  if (cfMitigated.includes('challenge')) {
    return { isChallenge: true, hint: 'Cloudflare challenge' };
  }
  if (
    (status === 403 || status === 503) &&
    (server.includes('cloudflare') || lowerTitle.includes('just a moment') || lowerTitle.includes('attention required'))
  ) {
    return { isChallenge: true, hint: 'Cloudflare / bot verification' };
  }
  if (lowerTitle.includes('verify you are human') || lowerTitle.includes('captcha')) {
    return { isChallenge: true, hint: 'Bot verification / CAPTCHA' };
  }
  return { isChallenge: false, hint: null };
}

async function inspectUrl(
  rawUrl: string,
  adblockEnabled: boolean,
  extraBlockedHosts: string[],
  bypassCache = false,
): Promise<InspectResponse> {
  const followed = await fetchFollowedPageWithDedup(rawUrl, bypassCache);
  const requestedUrl = followed.requestedUrl;
  const currentParsed = followed.finalParsed;
  const lastResult = followed.lastResult;
  const network: InspectedNetworkEntry[] = followed.network.map((item) => ({ ...item }));

  const finalUrl = followed.finalUrl;
  const canEmbed = checkCanEmbed(lastResult.headers);
  const acceptRanges = headerValue(lastResult.headers, 'accept-ranges').toLowerCase();
  const resumable = acceptRanges.includes('bytes');
  const serverHint = headerValue(lastResult.headers, 'server').slice(0, 80) || null;
  const disposition = headerValue(lastResult.headers, 'content-disposition');
  const htmlTitle = lastResult.contentType.includes('html') ? extractTitle(lastResult.bodyText) : '';
  const challenge = classifyChallenge(lastResult.status, lastResult.headers, lastResult.bodyText);

  if (challenge.isChallenge) {
    return {
      requestedUrl,
      finalUrl,
      title: htmlTitle || currentParsed.hostname,
      httpStatus: lastResult.status,
      contentType: lastResult.contentType,
      contentLength: lastResult.contentLength,
      resumable,
      canEmbed,
      accessStatus: 'CHALLENGE',
      statusMessage: challenge.hint ?? 'Site returned a bot verification challenge.',
      serverHint,
      media: [],
      network,
      blockedCount: 0,
    };
  }

  if (lastResult.status === 401 || lastResult.status === 402) {
    return {
      requestedUrl,
      finalUrl,
      title: htmlTitle || currentParsed.hostname,
      httpStatus: lastResult.status,
      contentType: lastResult.contentType,
      contentLength: lastResult.contentLength,
      resumable,
      canEmbed,
      accessStatus: 'AUTH_REQUIRED',
      statusMessage: `HTTP ${lastResult.status} — sign-in or access authorization required.`,
      serverHint,
      media: [],
      network,
      blockedCount: 0,
    };
  }

  if (lastResult.status === 403 || lastResult.status === 429) {
    return {
      requestedUrl,
      finalUrl,
      title: htmlTitle || currentParsed.hostname,
      httpStatus: lastResult.status,
      contentType: lastResult.contentType,
      contentLength: lastResult.contentLength,
      resumable,
      canEmbed,
      accessStatus: 'BLOCKED',
      statusMessage: `HTTP ${lastResult.status} — server denied automated access.`,
      serverHint,
      media: [],
      network,
      blockedCount: 0,
    };
  }

  if (lastResult.status === 404 || lastResult.status === 410) {
    return {
      requestedUrl,
      finalUrl,
      title: htmlTitle || currentParsed.hostname,
      httpStatus: lastResult.status,
      contentType: lastResult.contentType,
      contentLength: lastResult.contentLength,
      resumable,
      canEmbed,
      accessStatus: 'NOT_FOUND',
      statusMessage: `HTTP ${lastResult.status} — resource not found.`,
      serverHint,
      media: [],
      network,
      blockedCount: 0,
    };
  }

  if (lastResult.status < 200 || lastResult.status >= 400) {
    return {
      requestedUrl,
      finalUrl,
      title: htmlTitle || currentParsed.hostname,
      httpStatus: lastResult.status,
      contentType: lastResult.contentType,
      contentLength: lastResult.contentLength,
      resumable,
      canEmbed,
      accessStatus: 'ERROR',
      statusMessage: `HTTP ${lastResult.status}`,
      serverHint,
      media: [],
      network,
      blockedCount: 0,
    };
  }

  const isAttachment = disposition.toLowerCase().includes('attachment');
  const directClass = classifyByMimeOrExt(finalUrl, lastResult.contentType);

  if (isAttachment || directClass.kind !== 'NONE') {
    const drmSystem =
      (directClass.kind === 'HLS' || directClass.kind === 'DASH') && lastResult.bodyText
        ? detectDrmInManifest(lastResult.bodyText)
        : null;
    const fileName = fileNameFromDisposition(disposition) ?? fileNameFromUrl(finalUrl, 'download');
    const item: InspectedMedia = {
      id: 'live-direct',
      url: finalUrl,
      fileName,
      kind: drmSystem ? 'DRM' : directClass.kind === 'NONE' ? 'FILE' : directClass.kind,
      mimeType: lastResult.contentType || directClass.guessedMime,
      sizeBytes: lastResult.contentLength,
      protection: drmSystem ? 'DRM_PROTECTED' : 'UNENCRYPTED',
      protectionSystem: drmSystem ?? undefined,
    };
    return {
      requestedUrl,
      finalUrl,
      title: fileName,
      httpStatus: lastResult.status,
      contentType: lastResult.contentType,
      contentLength: lastResult.contentLength,
      resumable,
      canEmbed,
      accessStatus: 'DIRECT_FILE',
      statusMessage: drmSystem
        ? `Stream signals ${drmSystem} DRM — download refused.`
        : 'Direct downloadable file detected.',
      serverHint,
      media: [item],
      network,
      blockedCount: 0,
    };
  }

  const extracted = lastResult.contentType.includes('html')
    ? extractFromHtml(lastResult.bodyText, finalUrl, adblockEnabled, extraBlockedHosts)
    : { media: [], blockedEntries: [] };

  const allNetwork = [...network, ...extracted.blockedEntries];
  return {
    requestedUrl,
    finalUrl,
    title: htmlTitle || currentParsed.hostname,
    httpStatus: lastResult.status,
    contentType: lastResult.contentType,
    contentLength: lastResult.contentLength,
    resumable,
    canEmbed,
    accessStatus: 'PUBLIC',
    statusMessage:
      extracted.media.length > 0
        ? `Found ${extracted.media.length} public media/file link(s).`
        : 'Public page loaded, but no direct downloadable file links were found in its HTML.',
    serverHint,
    media: extracted.media,
    network: allNetwork,
    blockedCount: extracted.blockedEntries.length,
  };
}

async function probeUrl(rawUrl: string) {
  let currentParsed = parsePublicHttpUrl(rawUrl.trim());
  let lastResult: Awaited<ReturnType<typeof singleFetch>> | null = null;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const safeTarget = await resolveSafeTarget(currentParsed);
    let res = await singleFetch(currentParsed, safeTarget, 'HEAD');
    // Fallback to GET (headers only for binary) when servers reject HEAD (405/403/501)
    if (res.status === 405 || res.status === 501 || res.status === 400) {
      res = await singleFetch(currentParsed, safeTarget, 'GET');
    }
    lastResult = res;
    const location = headerValue(res.headers, 'location');
    if (res.status >= 300 && res.status < 400 && location) {
      if (hop === MAX_REDIRECTS) throw new Error('Too many redirects.');
      currentParsed = parsePublicHttpUrl(new URL(location, currentParsed).toString());
      continue;
    }
    break;
  }

  if (!lastResult) throw new Error('No response received.');
  const finalUrl = currentParsed.toString();
  const disposition = headerValue(lastResult.headers, 'content-disposition');
  const acceptRanges = headerValue(lastResult.headers, 'accept-ranges').toLowerCase();
  const resumable = acceptRanges.includes('bytes');
  const fileName = fileNameFromDisposition(disposition) ?? fileNameFromUrl(finalUrl, 'download');
  const isHtml = lastResult.contentType.includes('text/html');
  const challenge = classifyChallenge(lastResult.status, lastResult.headers, lastResult.bodyText);

  if (challenge.isChallenge) {
    return {
      finalUrl,
      fileName,
      mimeType: lastResult.contentType,
      totalBytes: lastResult.contentLength,
      resumable: false,
      error: `HTTP ${lastResult.status}: ${challenge.hint}`,
      detectedType: 'HTML',
      supportStatus: 'CHALLENGE',
      conflicts: [],
      blockedReason: challenge.hint,
    };
  }

  if (lastResult.status >= 400) {
    return {
      finalUrl,
      fileName,
      mimeType: lastResult.contentType,
      totalBytes: null,
      resumable: false,
      error: `HTTP ${lastResult.status}`,
      detectedType: isHtml ? 'HTML' : 'DIRECT_HTTP',
      supportStatus: lastResult.status === 401 || lastResult.status === 403 ? 'BLOCKED' : 'ERROR',
      conflicts: [],
    };
  }

  const cls = classifyByMimeOrExt(finalUrl, lastResult.contentType);
  return {
    finalUrl,
    fileName,
    mimeType: lastResult.contentType,
    totalBytes: lastResult.contentLength,
    resumable,
    error: null,
    detectedType: cls.kind === 'HLS' ? 'HLS' : cls.kind === 'DASH' ? 'DASH' : isHtml ? 'HTML' : 'DIRECT_HTTP',
    supportStatus: isHtml ? 'WEB_PAGE' : 'SUPPORTED',
    conflicts: [],
  };
}

type XrayResourceCategory = 'FILE' | 'VIDEO' | 'AUDIO' | 'STREAM' | 'IMAGE' | 'SCRIPT' | 'STYLE' | 'FONT' | 'LINK';

const SAFE_RESPONSE_HEADERS = [
  'content-type',
  'content-length',
  'content-encoding',
  'cache-control',
  'etag',
  'last-modified',
  'accept-ranges',
  'server',
  'x-frame-options',
  'content-security-policy',
  'strict-transport-security',
  'referrer-policy',
  'x-content-type-options',
  'permissions-policy',
  'cf-mitigated',
  'access-control-allow-origin',
];

const SENSITIVE_PARAM_KEYS = /token|key|secret|auth|password|pass|sig|signature|cookie|session|jwt|bearer/i;

function stripHtmlTags(raw: string): string {
  return decodeHtmlEntities(
    raw
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );
}

function classifyXrayCategory(urlStr: string, tagHint: string, forcedMime?: string): XrayResourceCategory {
  const mime = (forcedMime ?? '').toLowerCase();
  const cleanPath = (() => {
    try {
      return new URL(urlStr).pathname.toLowerCase();
    } catch {
      return urlStr.toLowerCase().split(/[?#]/)[0];
    }
  })();
  if (mime.includes('mpegurl') || mime.includes('dash+xml') || /\.(m3u8|m3u|mpd)$/.test(cleanPath)) return 'STREAM';
  if (mime.startsWith('video/') || /\.(mp4|webm|mkv|mov|avi|m4v|ogv)$/.test(cleanPath) || tagHint === 'video') return 'VIDEO';
  if (mime.startsWith('audio/') || /\.(mp3|m4a|aac|ogg|opus|flac|wav)$/.test(cleanPath) || tagHint === 'audio') return 'AUDIO';
  if (
    mime === 'application/pdf' ||
    /\.(pdf|zip|7z|rar|tar|gz|tgz|bz2|xz|iso|img|epub|docx?|xlsx?|pptx?|apk|exe|dmg|deb|rpm|torrent|csv)$/.test(cleanPath)
  ) {
    return 'FILE';
  }
  if (tagHint === 'img' || /\.(png|jpe?g|gif|webp|avif|svg|ico)$/.test(cleanPath)) return 'IMAGE';
  if (tagHint === 'script' || /\.(js|mjs|cjs)$/.test(cleanPath)) return 'SCRIPT';
  if (tagHint === 'style' || /\.css$/.test(cleanPath)) return 'STYLE';
  if (/\.(woff2?|ttf|otf|eot)$/.test(cleanPath)) return 'FONT';
  return 'LINK';
}

function detectTechnologies(html: string, headers: IncomingHttpHeaders): string[] {
  const lower = html.toLowerCase();
  const server = headerValue(headers, 'server').toLowerCase();
  const found: string[] = [];
  const checks: Array<[string, boolean]> = [
    ['Next.js', lower.includes('__next_data__') || lower.includes('/_next/')],
    ['Nuxt.js', lower.includes('__nuxt__') || lower.includes('/_nuxt/')],
    ['React', lower.includes('data-reactroot') || lower.includes('react-dom') || /id=["']root["']/.test(lower)],
    ['Vue.js', lower.includes('data-v-') || lower.includes('__vue__')],
    ['Angular', lower.includes('ng-version') || lower.includes('ng-app')],
    ['WordPress', lower.includes('wp-content') || lower.includes('wp-includes')],
    ['Shopify', lower.includes('cdn.shopify.com') || lower.includes('shopify.theme')],
    ['Vite', lower.includes('/@vite/') || lower.includes('type="module"')],
    ['Tailwind CSS', lower.includes('tailwindcss') || /class=["'][^"']*(?:flex|grid|rounded-xl|text-sm)[^"']*["']/.test(lower)],
    ['Bootstrap', lower.includes('bootstrap.min.') || lower.includes('cdn.jsdelivr.net/npm/bootstrap')],
    ['jQuery', lower.includes('jquery')],
    ['Cloudflare', server.includes('cloudflare') || lower.includes('challenges.cloudflare.com')],
    ['MathJax', lower.includes('mathjax')],
    ['PDF.js', lower.includes('pdf.js') || lower.includes('pdfjs')],
    ['HLS.js', lower.includes('hls.js')],
    ['DASH.js', lower.includes('dash.all')],
    ['Video.js', lower.includes('video.js') || lower.includes('vjs-')],
    ['Google Fonts', lower.includes('fonts.googleapis.com')],
  ];
  for (const [name, matched] of checks) {
    if (matched) found.push(name);
  }
  return found;
}

async function analyzePageXray(rawUrl: string, adblockEnabled: boolean, extraBlockedHosts: string[]) {
  const requestedParsed = parsePublicHttpUrl(rawUrl.trim());
  const requestedUrl = requestedParsed.toString();

  let currentParsed = requestedParsed;
  const network: InspectedNetworkEntry[] = [];
  let lastResult: Awaited<ReturnType<typeof singleFetch>> | null = null;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const safeTarget = await resolveSafeTarget(currentParsed);
    const res = await singleFetch(currentParsed, safeTarget, 'GET');
    lastResult = res;

    const classification = classifyByMimeOrExt(currentParsed.toString(), res.contentType);
    network.push({
      id: `xray-net-${hop + 1}`,
      url: currentParsed.toString(),
      method: 'GET',
      status: res.status,
      contentType: res.contentType,
      contentLength: res.contentLength,
      kind: res.status >= 300 && res.status < 400 ? 'NONE' : classification.kind,
      blocked: false,
      elapsedMillis: res.elapsedMillis,
      timeMillis: Date.now(),
    });

    const location = headerValue(res.headers, 'location');
    if (res.status >= 300 && res.status < 400 && location) {
      if (hop === MAX_REDIRECTS) throw new Error('Too many redirects.');
      currentParsed = parsePublicHttpUrl(new URL(location, currentParsed).toString());
      continue;
    }
    break;
  }

  if (!lastResult) throw new Error('No response received.');
  const finalUrl = currentParsed.toString();
  const baseHost = currentParsed.hostname.toLowerCase();
  const canEmbed = checkCanEmbed(lastResult.headers);
  const acceptRanges = headerValue(lastResult.headers, 'accept-ranges').toLowerCase();
  const resumable = acceptRanges.includes('bytes');
  const serverHint = headerValue(lastResult.headers, 'server').slice(0, 80) || null;
  const html = lastResult.contentType.includes('html') ? lastResult.bodyText : '';
  const challenge = classifyChallenge(lastResult.status, lastResult.headers, html);

  let accessStatus: AccessStatus = 'PUBLIC';
  if (challenge.isChallenge) accessStatus = 'CHALLENGE';
  else if (lastResult.status === 401 || lastResult.status === 402) accessStatus = 'AUTH_REQUIRED';
  else if (lastResult.status === 403 || lastResult.status === 429) accessStatus = 'BLOCKED';
  else if (lastResult.status === 404 || lastResult.status === 410) accessStatus = 'NOT_FOUND';
  else if (lastResult.status < 200 || lastResult.status >= 400) accessStatus = 'ERROR';
  else if (
    headerValue(lastResult.headers, 'content-disposition').toLowerCase().includes('attachment') ||
    classifyByMimeOrExt(finalUrl, lastResult.contentType).kind !== 'NONE'
  ) {
    accessStatus = 'DIRECT_FILE';
  }

  const safeHeaders: Array<{ name: string; value: string }> = [];
  for (const name of SAFE_RESPONSE_HEADERS) {
    const val = headerValue(lastResult.headers, name);
    if (val) safeHeaders.push({ name, value: val.slice(0, 400) });
  }

  // Query parameters on the URL (redacting sensitive keys)
  const queryParams: Array<{ key: string; value: string; masked: boolean }> = [];
  for (const [key, value] of currentParsed.searchParams.entries()) {
    if (queryParams.length >= 25) break;
    const masked = SENSITIVE_PARAM_KEYS.test(key);
    queryParams.push({ key: key.slice(0, 80), value: masked ? '[redacted]' : value.slice(0, 120), masked });
  }

  // Meta tags
  const metaTags: Array<{ key: string; value: string }> = [];
  let description = '';
  let canonicalUrl: string | null = null;
  let lang = '';
  let charset = '';
  const headings: Array<{ level: string; text: string }> = [];
  const forms: Array<{ action: string; method: string; inputCount: number }> = [];
  const resources: Array<{
    id: string;
    url: string;
    fileName: string;
    category: XrayResourceCategory;
    host: string;
    isThirdParty: boolean;
    blocked: boolean;
    mimeType: string;
    sourceTag: string;
  }> = [];
  const apiEndpoints: string[] = [];
  const jsonLdTypes: string[] = [];
  let blockedCount = 0;

  if (html && accessStatus === 'PUBLIC') {
    const langMatch = /<html[^>]+lang\s*=\s*["']([^"']{1,30})["']/i.exec(html);
    if (langMatch) lang = langMatch[1].trim();
    const csMatch = /<meta[^>]+charset\s*=\s*["']?([^"'\s>]{1,30})/i.exec(html);
    if (csMatch) charset = csMatch[1].trim();
    const canonMatch = /<link[^>]+rel\s*=\s*["']canonical["'][^>]+href\s*=\s*["']([^"']{1,1200})["']/i.exec(html);
    if (canonMatch) {
      try {
        canonicalUrl = new URL(decodeHtmlEntities(canonMatch[1]), finalUrl).toString();
      } catch {
        canonicalUrl = null;
      }
    }

    const metaPat = /<meta\s+([^>]{1,1200})>/gi;
    let mm: RegExpExecArray | null;
    while ((mm = metaPat.exec(html)) !== null && metaTags.length < 30) {
      const attrs = mm[1];
      const nameM = /(?:name|property|http-equiv)\s*=\s*["']([^"']{1,80})["']/i.exec(attrs);
      const contM = /content\s*=\s*["']([^"']{1,400})["']/i.exec(attrs);
      if (nameM && contM) {
        const key = nameM[1].trim();
        const value = decodeHtmlEntities(contM[1].trim());
        metaTags.push({ key, value });
        if (!description && key.toLowerCase() === 'description') description = value;
      }
    }

    const hPat = /<(h[1-3])\b[^>]*>([\s\S]*?)<\/\1>/gi;
    let hm: RegExpExecArray | null;
    while ((hm = hPat.exec(html)) !== null && headings.length < 25) {
      const text = stripHtmlTags(hm[2]).slice(0, 140);
      if (text) headings.push({ level: hm[1].toUpperCase(), text });
    }

    const formPat = /<form\b([^>]*)>([\s\S]*?)<\/form>/gi;
    let fm: RegExpExecArray | null;
    while ((fm = formPat.exec(html)) !== null && forms.length < 15) {
      const attrs = fm[1];
      const body = fm[2];
      const actM = /action\s*=\s*["']([^"']{1,500})["']/i.exec(attrs);
      const mM = /method\s*=\s*["']([^"']{1,12})["']/i.exec(attrs);
      const inputCount = (body.match(/<(?:input|select|textarea)\b/gi) ?? []).length;
      forms.push({
        action: actM ? decodeHtmlEntities(actM[1]).slice(0, 160) : finalUrl,
        method: (mM?.[1] ?? 'GET').toUpperCase(),
        inputCount,
      });
    }

    const seenRes = new Set<string>();
    const addRes = (rawCandidate: string, tagHint: string, sourceTag: string, forcedMime?: string) => {
      if (resources.length >= 120) return;
      const cleaned = decodeHtmlEntities(rawCandidate.replace(/\\\//g, '/').trim());
      if (!cleaned || cleaned.startsWith('#') || cleaned.startsWith('data:') || cleaned.startsWith('javascript:') || cleaned.startsWith('mailto:')) {
        return;
      }
      let resolved: URL;
      try {
        resolved = new URL(cleaned, finalUrl);
      } catch {
        return;
      }
      if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return;
      const fullUrl = resolved.toString();
      if (seenRes.has(fullUrl)) return;
      seenRes.add(fullUrl);

      const host = resolved.hostname.toLowerCase();
      const isThirdParty = host !== baseHost && !host.endsWith(`.${baseHost}`) && !baseHost.endsWith(`.${host}`);
      const blocked = adblockEnabled && isAdHost(host, extraBlockedHosts);
      if (blocked) blockedCount++;
      const category = classifyXrayCategory(fullUrl, tagHint, forcedMime);
      const rawName = fileNameFromUrl(fullUrl, category.toLowerCase());
      const fileName = forcedMime === 'application/pdf' && !rawName.toLowerCase().endsWith('.pdf') ? `${rawName}.pdf` : rawName;
      const mimeType = forcedMime ?? (category === 'FILE' || category === 'VIDEO' || category === 'AUDIO' || category === 'STREAM' ? classifyByMimeOrExt(fullUrl, '').guessedMime : '');
      resources.push({
        id: `xr-${resources.length + 1}`,
        url: fullUrl,
        fileName,
        category,
        host,
        isThirdParty,
        blocked,
        mimeType,
        sourceTag,
      });
    };

    const tagPatterns: Array<{ pat: RegExp; hint: string; src: string; mime?: string }> = [
      { pat: /<meta[^>]+name\s*=\s*["']citation_pdf_url["'][^>]+content\s*=\s*["']([^"']{1,1200})["']/gi, hint: 'file', src: 'meta', mime: 'application/pdf' },
      { pat: /<meta[^>]+content\s*=\s*["']([^"']{1,1200})["'][^>]+name\s*=\s*["']citation_pdf_url["']/gi, hint: 'file', src: 'meta', mime: 'application/pdf' },
      { pat: /<meta[^>]+property\s*=\s*["']og:(?:video|audio)(?::url|:secure_url)?["'][^>]+content\s*=\s*["']([^"']{1,1200})["']/gi, hint: 'video', src: 'meta' },
      { pat: /<(?:a|link|embed|object)[^>]+type\s*=\s*["']application\/pdf["'][^>]+(?:href|src|data)\s*=\s*["']([^"']{1,1200})["']/gi, hint: 'file', src: 'link', mime: 'application/pdf' },
      { pat: /<source[^>]+src\s*=\s*["']([^"']{1,1200})["']/gi, hint: 'video', src: 'source' },
      { pat: /<video[^>]+src\s*=\s*["']([^"']{1,1200})["']/gi, hint: 'video', src: 'video' },
      { pat: /<audio[^>]+src\s*=\s*["']([^"']{1,1200})["']/gi, hint: 'audio', src: 'audio' },
      { pat: /<script[^>]+src\s*=\s*["']([^"']{1,1200})["']/gi, hint: 'script', src: 'script' },
      { pat: /<link[^>]+rel\s*=\s*["'][^"']*stylesheet[^"']*["'][^>]+href\s*=\s*["']([^"']{1,1200})["']/gi, hint: 'style', src: 'link' },
      { pat: /<img[^>]+src\s*=\s*["']([^"']{1,1200})["']/gi, hint: 'img', src: 'img' },
      { pat: /<a[^>]+href\s*=\s*["']([^"']{1,1200})["']/gi, hint: 'a', src: 'a' },
    ];

    // JSON-LD
    const jsonLdPat = /<script[^>]+type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    let jm: RegExpExecArray | null;
    while ((jm = jsonLdPat.exec(html)) !== null) {
      try {
        const obj = JSON.parse(jm[1]) as Record<string, unknown>;
        if (typeof obj['@type'] === 'string' && !jsonLdTypes.includes(obj['@type'])) {
          jsonLdTypes.push(obj['@type']);
        }
        const found: Array<{ url: string; mime?: string }> = [];
        collectJsonLdMedia(obj, found);
        for (const f of found) addRes(f.url, 'file', 'json-ld', f.mime);
      } catch {
        // ignore invalid JSON-LD
      }
    }

    for (const tp of tagPatterns) {
      let tm: RegExpExecArray | null;
      while ((tm = tp.pat.exec(html)) !== null) {
        addRes(tm[1], tp.hint, tp.src, tp.mime);
      }
    }

    // Inline public media URLs
    const inlineMediaPat = /https?:\\?\/\\?\/[^\s"'<>\\]{1,500}\.(?:pdf|mp4|webm|mkv|mov|mp3|m4a|m3u8|mpd|zip|epub)(?:\?[^\s"'<>\\]{0,200})?/gi;
    let im: RegExpExecArray | null;
    while ((im = inlineMediaPat.exec(html)) !== null) {
      addRes(im[0], 'file', 'inline');
    }

    // Public API endpoints referenced statically in HTML/inline script text
    const apiSet = new Set<string>();
    const apiPat = /(?:fetch\s*\(\s*["']|["'])((?:https?:\/\/[^\s"'<>]{1,180})?\/(?:api|graphql|v[1-9]|rest)\/[^\s"'<>]{1,140})/gi;
    let am: RegExpExecArray | null;
    while ((am = apiPat.exec(html)) !== null && apiSet.size < 25) {
      apiSet.add(am[1].slice(0, 180));
    }
    apiEndpoints.push(...apiSet);
  } else if (accessStatus === 'DIRECT_FILE') {
    const fileName = fileNameFromDisposition(headerValue(lastResult.headers, 'content-disposition')) ?? fileNameFromUrl(finalUrl, 'download');
    resources.push({
      id: 'xr-direct',
      url: finalUrl,
      fileName,
      category: classifyXrayCategory(finalUrl, 'file', lastResult.contentType),
      host: baseHost,
      isThirdParty: false,
      blocked: false,
      mimeType: lastResult.contentType,
      sourceTag: 'header',
    });
  }

  // Domain relationship map
  const domainMap = new Map<string, { host: string; isThirdParty: boolean; isTracker: boolean; resourceCount: number; categories: Set<string> }>();
  for (const r of resources) {
    const existing = domainMap.get(r.host) ?? {
      host: r.host,
      isThirdParty: r.isThirdParty,
      isTracker: r.blocked || isAdHost(r.host, extraBlockedHosts),
      resourceCount: 0,
      categories: new Set<string>(),
    };
    existing.resourceCount++;
    existing.categories.add(r.category);
    domainMap.set(r.host, existing);
  }
  const domains = [...domainMap.values()]
    .map((d) => ({
      host: d.host,
      isThirdParty: d.isThirdParty,
      isTracker: d.isTracker,
      resourceCount: d.resourceCount,
      categories: [...d.categories],
    }))
    .sort((a, b) => Number(b.isTracker) - Number(a.isTracker) || b.resourceCount - a.resourceCount);

  const visibleText = html ? stripHtmlTags(html) : '';
  const wordCount = visibleText ? visibleText.split(/\s+/).filter(Boolean).length : 0;
  const scriptCount = resources.filter((r) => r.category === 'SCRIPT').length;
  const styleCount = resources.filter((r) => r.category === 'STYLE').length;
  const imageCount = resources.filter((r) => r.category === 'IMAGE').length;
  const linkCount = resources.filter((r) => r.category === 'LINK').length;
  const technologies = html ? detectTechnologies(html, lastResult.headers) : serverHint ? [serverHint] : [];

  const renderMode: 'STATIC_HTML' | 'HYBRID_SSR' | 'SPA_JS_HEAVY' =
    scriptCount >= 6 && wordCount < 250
      ? 'SPA_JS_HEAVY'
      : technologies.some((t) => t === 'Next.js' || t === 'Nuxt.js' || t === 'React' || t === 'Vue.js' || t === 'Angular')
        ? 'HYBRID_SSR'
        : 'STATIC_HTML';

  const titleResolved = html ? extractTitle(html) || currentParsed.hostname : fileNameFromUrl(finalUrl, currentParsed.hostname);
  const tables = html ? extractTablesFromHtml(html) : [];
  const feeds = html ? extractFeedsFromHtml(html, finalUrl) : [];
  const reader = html ? extractReaderFromHtml(html, titleResolved) : undefined;
  const discovery = accessStatus === 'PUBLIC' || accessStatus === 'DIRECT_FILE'
    ? await fetchOriginDiscovery(currentParsed.origin)
    : undefined;

  return {
    scannedAtMillis: Date.now(),
    requestedUrl,
    finalUrl,
    title: titleResolved,
    httpStatus: lastResult.status,
    accessStatus,
    statusMessage: challenge.hint ?? '',
    contentType: lastResult.contentType,
    contentLength: lastResult.contentLength,
    resumable,
    canEmbed,
    serverHint,
    overview: {
      description,
      canonicalUrl,
      lang,
      charset,
      wordCount,
      headingCount: headings.length,
      imageCount,
      linkCount,
      formCount: forms.length,
      scriptCount,
      styleCount,
      metaTags,
      headings,
      forms,
    },
    resources,
    howItWorks: {
      technologies,
      renderMode,
      apiEndpoints,
      queryParams,
      jsonLdTypes,
    },
    network: {
      hops: network,
      headers: safeHeaders,
    },
    privacy: {
      https: currentParsed.protocol === 'https:',
      hsts: Boolean(headerValue(lastResult.headers, 'strict-transport-security')),
      csp: Boolean(headerValue(lastResult.headers, 'content-security-policy')),
      frameAncestorsBlocked: !canEmbed,
      blockedCount,
      domains,
    },
    tables,
    feeds,
    discovery,
    reader,
  };
}

function extractTablesFromHtml(html: string): Array<{
  id: string;
  caption: string;
  headers: string[];
  rows: string[][];
  truncated: boolean;
}> {
  const out: Array<{ id: string; caption: string; headers: string[]; rows: string[][]; truncated: boolean }> = [];
  const tableRe = /<table\b[^>]*>([\s\S]*?)<\/table>/gi;
  let m: RegExpExecArray | null;
  let idx = 0;
  while ((m = tableRe.exec(html)) && out.length < 8) {
    const inner = m[1];
    const capMatch = /<caption\b[^>]*>([\s\S]*?)<\/caption>/i.exec(inner);
    const caption = capMatch ? decodeHtmlEntities(stripHtmlTags(capMatch[1])).trim().slice(0, 140) : '';
    const trRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
    let headers: string[] = [];
    const rows: string[][] = [];
    let truncated = false;
    let tr: RegExpExecArray | null;
    while ((tr = trRe.exec(inner))) {
      const cells: string[] = [];
      let isHeaderRow = false;
      const cellRe = /<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/gi;
      let cell: RegExpExecArray | null;
      while ((cell = cellRe.exec(tr[1])) && cells.length < 16) {
        if (cell[1].toLowerCase() === 'th') isHeaderRow = true;
        cells.push(decodeHtmlEntities(stripHtmlTags(cell[2])).replace(/\s+/g, ' ').trim().slice(0, 200));
      }
      if (cells.length === 0) continue;
      if (headers.length === 0 && (isHeaderRow || rows.length === 0)) {
        headers = cells;
      } else if (rows.length < 25) {
        rows.push(cells);
      } else {
        truncated = true;
      }
    }
    if (headers.length > 0 || rows.length > 0) {
      out.push({ id: `tbl-${++idx}`, caption, headers, rows, truncated });
    }
  }
  return out;
}

function extractFeedsFromHtml(html: string, baseUrl: string): Array<{ url: string; title: string; type: 'RSS' | 'ATOM' | 'JSON' | 'OTHER' }> {
  const feeds: Array<{ url: string; title: string; type: 'RSS' | 'ATOM' | 'JSON' | 'OTHER' }> = [];
  const seen = new Set<string>();
  const linkRe = /<link\b[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = linkRe.exec(html)) && feeds.length < 15) {
    const tag = m[0];
    const rel = /\brel\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase() ?? '';
    if (!rel.includes('alternate')) continue;
    const typeRaw = (/\btype\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1] ?? '').toLowerCase();
    const href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1] ?? '';
    if (!href) continue;
    const isFeed = typeRaw.includes('rss') || typeRaw.includes('atom') || typeRaw.includes('feed+json') || /\.(rss|atom|xml)(\?|$)/i.test(href);
    if (!isFeed) continue;
    try {
      const resolved = new URL(decodeHtmlEntities(href), baseUrl).href;
      if (!/^https?:\/\//i.test(resolved) || seen.has(resolved)) continue;
      seen.add(resolved);
      const title = decodeHtmlEntities(/\btitle\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1] ?? '').trim() || resolved;
      const type: 'RSS' | 'ATOM' | 'JSON' | 'OTHER' = typeRaw.includes('atom')
        ? 'ATOM'
        : typeRaw.includes('rss')
          ? 'RSS'
          : typeRaw.includes('json')
            ? 'JSON'
            : 'OTHER';
      feeds.push({ url: resolved, title: title.slice(0, 120), type });
    } catch {
      // skip invalid feed URL
    }
  }
  return feeds;
}

function extractReaderFromHtml(html: string, title: string): {
  title: string;
  plainText: string;
  markdown: string;
  wordCount: number;
  readingMinutes: number;
} {
  const articleMatch = /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(html) || /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(html) || /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(html);
  let body = articleMatch ? articleMatch[1] : html;
  body = body
    .replace(/<(script|style|noscript|svg|nav|footer|aside|header|form|iframe)\b[\s\S]*?<\/\1>/gi, '\n')
    .replace(/<!--[\s\S]*?-->/g, '');

  const blocks: Array<{ md: string; txt: string }> = [];
  const blockRe = /<(h[1-4]|p|li|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(body)) && blocks.length < 250) {
    const tag = m[1].toLowerCase();
    const text = decodeHtmlEntities(stripHtmlTags(m[2])).replace(/\s+/g, ' ').trim();
    if (!text || text.length < 2) continue;
    if (tag === 'h1') blocks.push({ md: `# ${text}`, txt: text });
    else if (tag === 'h2') blocks.push({ md: `## ${text}`, txt: text });
    else if (tag === 'h3') blocks.push({ md: `### ${text}`, txt: text });
    else if (tag === 'h4') blocks.push({ md: `#### ${text}`, txt: text });
    else if (tag === 'li') blocks.push({ md: `- ${text}`, txt: `• ${text}` });
    else if (tag === 'blockquote') blocks.push({ md: `> ${text}`, txt: text });
    else blocks.push({ md: text, txt: text });
  }

  let plainText = blocks.map((b) => b.txt).join('\n\n').slice(0, 40_000);
  let markdown = `# ${title}\n\n${blocks.map((b) => b.md).join('\n\n')}`.slice(0, 45_000);
  if (!plainText) {
    plainText = decodeHtmlEntities(stripHtmlTags(body)).replace(/\s+/g, ' ').trim().slice(0, 20_000);
    markdown = `# ${title}\n\n${plainText}`;
  }
  const wordCount = plainText ? plainText.split(/\s+/).filter(Boolean).length : 0;
  return {
    title,
    plainText,
    markdown,
    wordCount,
    readingMinutes: Math.max(1, Math.round(wordCount / 200)),
  };
}

async function fetchOriginDiscovery(origin: string): Promise<{
  robotsUrl: string;
  robotsFound: boolean;
  robotsPreview: string;
  sitemapUrls: string[];
  sitemapSampleUrls: string[];
}> {
  const robotsUrl = `${origin}/robots.txt`;
  let robotsFound = false;
  let robotsPreview = '';
  const sitemapSet = new Set<string>();
  const sitemapSampleUrls: string[] = [];

  try {
    const r = await fetchPublicTextWithRedirects(robotsUrl);
    if (r.status >= 200 && r.status < 300 && r.bodyText && !r.contentType.includes('text/html')) {
      robotsFound = true;
      robotsPreview = r.bodyText.slice(0, 2000);
      for (const line of r.bodyText.split(/\r?\n/)) {
        const sm = /^\s*Sitemap:\s*(https?:\/\/\S+)/i.exec(line);
        if (sm && sitemapSet.size < 8) {
          sitemapSet.add(sm[1].trim());
        }
      }
    }
  } catch {
    // robots.txt optional
  }

  if (sitemapSet.size === 0) {
    sitemapSet.add(`${origin}/sitemap.xml`);
  }

  const primarySitemap = [...sitemapSet][0];
  if (primarySitemap) {
    try {
      const smRes = await fetchPublicTextWithRedirects(primarySitemap);
      if (smRes.status >= 200 && smRes.status < 300 && smRes.bodyText && /<(urlset|sitemapindex)/i.test(smRes.bodyText)) {
        const locRe = /<loc>\s*(https?:\/\/[^<\s]+)\s*<\/loc>/gi;
        let loc: RegExpExecArray | null;
        while ((loc = locRe.exec(smRes.bodyText)) && sitemapSampleUrls.length < 30) {
          sitemapSampleUrls.push(decodeHtmlEntities(loc[1].trim()));
        }
      } else if (!robotsFound) {
        sitemapSet.delete(primarySitemap);
      }
    } catch {
      if (!robotsFound) sitemapSet.delete(primarySitemap);
    }
  }

  return {
    robotsUrl,
    robotsFound,
    robotsPreview,
    sitemapUrls: [...sitemapSet],
    sitemapSampleUrls,
  };
}

function detectExpiringLinkHint(urlStr: string, headers?: Record<string, string | string[] | undefined>): string | null {
  try {
    const u = new URL(urlStr);
    const expiringParams = ['x-amz-expires', 'x-amz-signature', 'expires', 'exp', 'signature', 'sig', 'token', 'se', 'st', 'policy'];
    for (const p of expiringParams) {
      for (const [k] of u.searchParams.entries()) {
        if (k.toLowerCase() === p) {
          return `Signed/expiring query param (${k})`;
        }
      }
    }
  } catch {
    // ignore URL parse error
  }
  if (headers) {
    const expiresHdr = headerValue(headers, 'expires');
    if (expiresHdr) {
      const ts = Date.parse(expiresHdr);
      if (Number.isFinite(ts) && ts - Date.now() < 60 * 60 * 1000 && ts > Date.now() - 86_400_000) {
        return `Expires header: ${expiresHdr}`;
      }
    }
  }
  return null;
}

const MAX_STREAM_SEGMENTS = 150;

async function fetchPublicTextWithRedirects(rawUrl: string): Promise<{
  finalUrl: string;
  status: number;
  contentType: string;
  bodyText: string;
}> {
  let currentParsed = parsePublicHttpUrl(rawUrl);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const target = await resolveSafeTarget(currentParsed);
    const resp = await singleFetch(currentParsed, target, 'GET');
    if ([301, 302, 303, 307, 308].includes(resp.status)) {
      const loc = headerValue(resp.headers, 'location');
      if (!loc) throw new Error('Redirect missing Location header.');
      currentParsed = parsePublicHttpUrl(new URL(loc, currentParsed).toString());
      continue;
    }
    return {
      finalUrl: currentParsed.toString(),
      status: resp.status,
      contentType: resp.contentType,
      bodyText: resp.bodyText,
    };
  }
  throw new Error('Too many redirects.');
}

function parseAttrMap(line: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([A-Z0-9-]+)=("[^"]*"|[^,]*)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    const k = m[1].toUpperCase();
    const v = m[2].replace(/^"|"$/g, '').trim();
    out[k] = v;
  }
  return out;
}

function resolveStreamUrl(candidate: string, baseUrl: string): string | null {
  try {
    const resolved = new URL(candidate.trim(), baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return null;
    return resolved.toString();
  } catch {
    return null;
  }
}

function detectHlsEncryption(text: string): string | null {
  const drm = detectDrmInManifest(text);
  if (drm) return drm;
  const lines = text.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (line.toUpperCase().startsWith('#EXT-X-KEY:')) {
      const attrs = parseAttrMap(line.slice(11));
      const method = (attrs.METHOD || '').toUpperCase();
      if (method && method !== 'NONE') {
        return method === 'SAMPLE-AES' ? 'DRM (SAMPLE-AES)' : `Encrypted (${method})`;
      }
    }
    if (line.toUpperCase().startsWith('#EXT-X-SESSION-KEY:')) {
      const attrs = parseAttrMap(line.slice(19));
      const method = (attrs.METHOD || '').toUpperCase();
      if (method && method !== 'NONE') {
        return `DRM (${method})`;
      }
    }
  }
  return null;
}

function parseHlsMediaPlaylist(text: string, baseUrl: string): {
  segments: string[];
  initUrl: string | null;
  durationSec: number;
  live: boolean;
  encryption: string | null;
} {
  const encryption = detectHlsEncryption(text);
  const lines = text.split(/\r?\n/);
  let durationSec = 0;
  let initUrl: string | null = null;
  const segments: string[] = [];
  let hasEndList = false;
  let isVod = false;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line === '#EXT-X-ENDLIST') {
      hasEndList = true;
      continue;
    }
    if (line.toUpperCase().startsWith('#EXT-X-PLAYLIST-TYPE:')) {
      if (line.toUpperCase().includes('VOD')) isVod = true;
      continue;
    }
    if (line.toUpperCase().startsWith('#EXT-X-MAP:')) {
      const attrs = parseAttrMap(line.slice(11));
      if (attrs.URI) initUrl = resolveStreamUrl(attrs.URI, baseUrl);
      continue;
    }
    if (line.toUpperCase().startsWith('#EXTINF:')) {
      const durStr = line.slice(8).split(',')[0];
      const d = Number(durStr);
      if (Number.isFinite(d) && d > 0) durationSec += d;
      continue;
    }
    if (line.startsWith('#')) continue;
    const segUrl = resolveStreamUrl(line, baseUrl);
    if (segUrl && !segments.includes(segUrl) && segments.length < MAX_STREAM_SEGMENTS) {
      segments.push(segUrl);
    }
  }

  if (initUrl && segments.includes(initUrl)) {
    initUrl = null;
  }

  return {
    segments,
    initUrl,
    durationSec: Math.round(durationSec),
    live: !hasEndList && !isVod,
    encryption,
  };
}

function parseIsoDurationSeconds(raw: string): number | null {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(raw.trim());
  if (!m) return null;
  const days = Number(m[1] || 0);
  const hours = Number(m[2] || 0);
  const mins = Number(m[3] || 0);
  const secs = Number(m[4] || 0);
  const total = days * 86400 + hours * 3600 + mins * 60 + secs;
  return total > 0 ? Math.round(total) : null;
}

async function parsePublicStreamManifest(rawUrl: string) {
  const fetched = await fetchPublicTextWithRedirects(rawUrl);
  if (fetched.status < 200 || fetched.status >= 300) {
    throw new Error(`Manifest request returned HTTP ${fetched.status}.`);
  }

  const text = fetched.bodyText.trim();
  const baseUrl = fetched.finalUrl;
  const lowerUrl = baseUrl.toLowerCase();
  const lowerCt = fetched.contentType.toLowerCase();
  const isDash =
    lowerUrl.includes('.mpd') ||
    lowerCt.includes('dash+xml') ||
    /<MPD[\s>]/i.test(text.slice(0, 600));
  const isHls =
    lowerUrl.includes('.m3u8') ||
    lowerCt.includes('mpegurl') ||
    text.startsWith('#EXTM3U');

  if (!isHls && !isDash) {
    return {
      sourceUrl: baseUrl,
      protocol: 'HLS',
      variants: [],
      audio: [],
      subtitles: [],
      live: false,
      durationSec: null,
      protection: 'UNKNOWN_PROTECTION',
      protectionSystem: null,
      refusal: {
        reason: 'NOT_A_STREAM',
        message: 'URL did not return a valid HLS (.m3u8) or DASH (.mpd) manifest.',
      },
      isReal: true,
      totalSegments: 0,
    };
  }

  if (isHls) {
    const encryption = detectHlsEncryption(text);
    if (encryption) {
      return {
        sourceUrl: baseUrl,
        protocol: 'HLS',
        variants: [],
        audio: [],
        subtitles: [],
        live: false,
        durationSec: null,
        protection: 'DRM_PROTECTED',
        protectionSystem: encryption,
        refusal: {
          reason: 'DRM_PROTECTED',
          message: `Encrypted or DRM-protected HLS stream (${encryption}) cannot be downloaded.`,
        },
        isReal: true,
        totalSegments: 0,
      };
    }

    const lines = text.split(/\r?\n/);
    const isMaster = lines.some((l) => l.trim().toUpperCase().startsWith('#EXT-X-STREAM-INF:'));

    if (!isMaster) {
      const media = parseHlsMediaPlaylist(text, baseUrl);
      const estBw = 1_500_000;
      const estBytes = media.durationSec > 0 ? Math.round((estBw / 8) * media.durationSec) : media.segments.length * 350_000;
      return {
        sourceUrl: baseUrl,
        protocol: 'HLS',
        variants: [
          {
            id: 'hls-direct',
            protocol: 'HLS',
            qualityLabel: media.live ? 'Live stream' : 'Original quality',
            bandwidth: estBw,
            codecs: 'ts / mp4',
            estimatedBytes: estBytes,
            url: baseUrl,
            initUrl: media.initUrl,
            segmentUrls: media.segments,
            durationSec: media.durationSec || null,
          },
        ],
        audio: [],
        subtitles: [],
        live: media.live,
        durationSec: media.durationSec || null,
        protection: 'UNENCRYPTED',
        protectionSystem: null,
        refusal: media.live
          ? { reason: 'LIVE_NOT_SUPPORTED', message: 'Live HLS streams without #EXT-X-ENDLIST cannot be merged as a finite file.' }
          : null,
        isReal: true,
        totalSegments: media.segments.length,
      };
    }

    // Master playlist: collect audio/subtitle renditions and video variants
    const audio: Array<{ id: string; kind: 'AUDIO' | 'SUBTITLE'; language: string; name: string; isDefault?: boolean; codecs?: string; url?: string | null }> = [];
    const subtitles: Array<{ id: string; kind: 'AUDIO' | 'SUBTITLE'; language: string; name: string; isDefault?: boolean; codecs?: string; url?: string | null }> = [];
    const variants: Array<{
      id: string;
      protocol: 'HLS';
      qualityLabel: string;
      width?: number;
      height?: number;
      frameRate?: number;
      bandwidth: number;
      codecs: string;
      estimatedBytes: number;
      url?: string;
      initUrl?: string | null;
      segmentUrls?: string[];
      durationSec?: number | null;
    }> = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      const upper = line.toUpperCase();
      if (upper.startsWith('#EXT-X-MEDIA:')) {
        const attrs = parseAttrMap(line.slice(13));
        const uri = attrs.URI ? resolveStreamUrl(attrs.URI, baseUrl) : null;
        if (attrs.TYPE === 'AUDIO') {
          audio.push({
            id: `aud-${audio.length}`,
            kind: 'AUDIO',
            language: attrs.LANGUAGE || 'und',
            name: attrs.NAME || attrs.LANGUAGE || `Audio ${audio.length + 1}`,
            isDefault: attrs.DEFAULT === 'YES',
            codecs: attrs.CODECS || undefined,
            url: uri,
          });
        } else if (attrs.TYPE === 'SUBTITLES') {
          subtitles.push({
            id: `sub-${subtitles.length}`,
            kind: 'SUBTITLE',
            language: attrs.LANGUAGE || 'und',
            name: attrs.NAME || attrs.LANGUAGE || `Subtitle ${subtitles.length + 1}`,
            isDefault: attrs.DEFAULT === 'YES',
            url: uri,
          });
        }
        continue;
      }

      if (upper.startsWith('#EXT-X-STREAM-INF:')) {
        const attrs = parseAttrMap(line.slice(18));
        // Find next non-comment URI line
        let nextUri: string | null = null;
        for (let j = i + 1; j < lines.length; j++) {
          const candidate = lines[j].trim();
          if (!candidate) continue;
          if (candidate.startsWith('#')) continue;
          nextUri = resolveStreamUrl(candidate, baseUrl);
          i = j;
          break;
        }
        if (!nextUri) continue;
        const bw = Number(attrs.BANDWIDTH || attrs['AVERAGE-BANDWIDTH'] || 0) || 800_000;
        let width: number | undefined;
        let height: number | undefined;
        if (attrs.RESOLUTION && /^\d+x\d+$/i.test(attrs.RESOLUTION)) {
          const [w, h] = attrs.RESOLUTION.toLowerCase().split('x').map(Number);
          width = w;
          height = h;
        }
        const fps = attrs['FRAME-RATE'] ? Number(attrs['FRAME-RATE']) : undefined;
        variants.push({
          id: `hls-${variants.length}`,
          protocol: 'HLS',
          qualityLabel: height ? `${height}p` : `${Math.round(bw / 1000)} kbps`,
          width,
          height,
          frameRate: fps && Number.isFinite(fps) ? fps : undefined,
          bandwidth: bw,
          codecs: attrs.CODECS || 'h264/aac',
          estimatedBytes: 0,
          url: nextUri,
        });
      }
    }

    // Sort highest quality first and inspect up to 6 variants' media playlists to resolve real segments
    variants.sort((a, b) => (b.height || 0) - (a.height || 0) || b.bandwidth - a.bandwidth);
    const trimmedVariants = variants.slice(0, 6);
    let durationSec: number | null = null;
    let isLive = false;
    let blockedEnc: string | null = null;

    await Promise.all(
      trimmedVariants.map(async (v) => {
        if (!v.url) return;
        try {
          const sub = await fetchPublicTextWithRedirects(v.url);
          if (sub.status < 200 || sub.status >= 300) return;
          const parsed = parseHlsMediaPlaylist(sub.bodyText, sub.finalUrl);
          if (parsed.encryption) {
            blockedEnc = parsed.encryption;
            return;
          }
          v.segmentUrls = parsed.segments;
          v.initUrl = parsed.initUrl;
          v.durationSec = parsed.durationSec || null;
          if (parsed.durationSec > 0) {
            durationSec = parsed.durationSec;
            v.estimatedBytes = Math.round((v.bandwidth / 8) * parsed.durationSec);
          } else {
            v.estimatedBytes = parsed.segments.length * Math.max(120_000, Math.round((v.bandwidth / 8) * 4));
          }
          if (parsed.live) isLive = true;
        } catch {
          // leave variant selectable without pre-resolved segments
        }
      }),
    );

    if (blockedEnc) {
      return {
        sourceUrl: baseUrl,
        protocol: 'HLS',
        variants: [],
        audio: [],
        subtitles: [],
        live: false,
        durationSec: null,
        protection: 'DRM_PROTECTED',
        protectionSystem: blockedEnc,
        refusal: {
          reason: 'DRM_PROTECTED',
          message: `Variant playlist is encrypted or DRM-protected (${blockedEnc}).`,
        },
        isReal: true,
        totalSegments: 0,
      };
    }

    return {
      sourceUrl: baseUrl,
      protocol: 'HLS',
      variants: trimmedVariants,
      audio,
      subtitles,
      live: isLive,
      durationSec,
      protection: 'UNENCRYPTED',
      protectionSystem: null,
      refusal: isLive
        ? { reason: 'LIVE_NOT_SUPPORTED', message: 'Live HLS streams without #EXT-X-ENDLIST cannot be merged as a finite file.' }
        : null,
      isReal: true,
      totalSegments: trimmedVariants[0]?.segmentUrls?.length ?? 0,
    };
  }

  // DASH (.mpd)
  const drm = detectDrmInManifest(text);
  const hasContentProtection = /<ContentProtection\b/i.test(text);
  if (drm || hasContentProtection) {
    return {
      sourceUrl: baseUrl,
      protocol: 'DASH',
      variants: [],
      audio: [],
      subtitles: [],
      live: false,
      durationSec: null,
      protection: 'DRM_PROTECTED',
      protectionSystem: drm || 'ContentProtection',
      refusal: {
        reason: 'DRM_PROTECTED',
        message: `DRM-protected DASH stream (${drm || 'ContentProtection'}) cannot be downloaded.`,
      },
      isReal: true,
      totalSegments: 0,
    };
  }

  const isDynamic = /type\s*=\s*["']dynamic["']/i.test(text);
  const durMatch = /mediaPresentationDuration\s*=\s*["']([^"']+)["']/i.exec(text);
  const totalDuration = durMatch ? parseIsoDurationSeconds(durMatch[1]) : null;
  const baseUrlMatch = /<BaseURL[^>]*>([^<]+)<\/BaseURL>/i.exec(text);
  const mpdBase = baseUrlMatch ? resolveStreamUrl(decodeHtmlEntities(baseUrlMatch[1]), baseUrl) || baseUrl : baseUrl;

  const variants: Array<{
    id: string;
    protocol: 'DASH';
    qualityLabel: string;
    width?: number;
    height?: number;
    bandwidth: number;
    codecs: string;
    estimatedBytes: number;
    url?: string;
    initUrl?: string | null;
    segmentUrls?: string[];
    durationSec?: number | null;
  }> = [];

  const repRe = /<Representation\b([^>]*)>([\s\S]*?)<\/Representation>|<Representation\b([^>]*)\/>/gi;
  let rm: RegExpExecArray | null;
  while ((rm = repRe.exec(text)) !== null && variants.length < 8) {
    const attrStr = rm[1] || rm[3] || '';
    const inner = rm[2] || '';
    const bwM = /\bbandwidth\s*=\s*["'](\d+)["']/i.exec(attrStr);
    const wM = /\bwidth\s*=\s*["'](\d+)["']/i.exec(attrStr);
    const hM = /\bheight\s*=\s*["'](\d+)["']/i.exec(attrStr);
    const codecsM = /\bcodecs\s*=\s*["']([^"']+)["']/i.exec(attrStr);
    const mimeM = /\bmimeType\s*=\s*["']([^"']+)["']/i.exec(attrStr);
    if (mimeM && mimeM[1].toLowerCase().startsWith('audio/')) continue;
    const bw = bwM ? Number(bwM[1]) : 1_000_000;
    const width = wM ? Number(wM[1]) : undefined;
    const height = hM ? Number(hM[1]) : undefined;

    const segUrls: string[] = [];
    const repBaseMatch = /<BaseURL[^>]*>([^<]+)<\/BaseURL>/i.exec(inner);
    if (repBaseMatch) {
      const resolved = resolveStreamUrl(decodeHtmlEntities(repBaseMatch[1]), mpdBase);
      if (resolved) segUrls.push(resolved);
    }
    const segUrlRe = /<SegmentURL\b[^>]*\bmedia\s*=\s*["']([^"']+)["']/gi;
    let sm: RegExpExecArray | null;
    while ((sm = segUrlRe.exec(inner)) !== null && segUrls.length < MAX_STREAM_SEGMENTS) {
      const resolved = resolveStreamUrl(decodeHtmlEntities(sm[1]), mpdBase);
      if (resolved) segUrls.push(resolved);
    }

    const estBytes = totalDuration ? Math.round((bw / 8) * totalDuration) : segUrls.length * 300_000;
    variants.push({
      id: `dash-${variants.length}`,
      protocol: 'DASH',
      qualityLabel: height ? `${height}p` : `${Math.round(bw / 1000)} kbps`,
      width,
      height,
      bandwidth: bw,
      codecs: codecsM ? codecsM[1] : 'avc1/mp4a',
      estimatedBytes: estBytes,
      url: segUrls[0] || mpdBase,
      segmentUrls: segUrls,
      durationSec: totalDuration,
    });
  }

  variants.sort((a, b) => (b.height || 0) - (a.height || 0) || b.bandwidth - a.bandwidth);
  return {
    sourceUrl: baseUrl,
    protocol: 'DASH',
    variants,
    audio: [],
    subtitles: [],
    live: isDynamic,
    durationSec: totalDuration,
    protection: 'UNENCRYPTED',
    protectionSystem: null,
    refusal: isDynamic
      ? { reason: 'LIVE_NOT_SUPPORTED', message: 'Dynamic live DASH manifests cannot be merged as a finite file.' }
      : null,
    isReal: true,
    totalSegments: variants[0]?.segmentUrls?.length ?? 0,
  };
}

function isBadInputError(msg: string): boolean {
  return (
    msg.includes('URL') ||
    msg.includes('Only http') ||
    msg.includes('credentials') ||
    msg.includes('private') ||
    msg.includes('Local') ||
    msg.includes('reserved')
  );
}

function isSameOriginUiRequest(req: express.Request): boolean {
  const host = (req.headers.host || '').toLowerCase();
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  const referer = typeof req.headers.referer === 'string' ? req.headers.referer : '';
  if (origin) {
    try {
      return new URL(origin).host.toLowerCase() === host;
    } catch {
      return false;
    }
  }
  if (referer) {
    try {
      return new URL(referer).host.toLowerCase() === host;
    } catch {
      return false;
    }
  }
  const secFetchSite = typeof req.headers['sec-fetch-site'] === 'string' ? req.headers['sec-fetch-site'] : '';
  return secFetchSite === 'same-origin' || req.headers['x-powerfast-ui'] === '1';
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // The Mister Download Manager engine (engine/mdm), behind /api/mdm. Mounted before the 32 kB
  // JSON parser: its settings can be longer.
  const mdmAccessKey = (process.env.MDM_ACCESS_KEY || '').trim();
  if (mdmAccessKey && mdmAccessKey.length < 24) {
    throw new Error('MDM_ACCESS_KEY needs at least 24 characters.');
  }
  const mdmEngine = new MdmEngine({ root: __dirname });
  app.use(
    '/api/mdm',
    express.json({ limit: '512kb' }),
    createMdmRouter({
      engine: mdmEngine,
      accessKey: mdmAccessKey,
      // Without a key only this computer's own browser reaches the engine, and it may fetch from
      // the local network as the desktop program does. With a key, public addresses only.
      checkUrl: async (url) => {
        if (mdmAccessKey) await resolveSafeTarget(parsePublicHttpUrl(url));
      },
    }),
  );
  if (mdmEngine.state() !== 'missing') {
    mdmEngine.start().catch((err: unknown) => {
      console.error('The download engine did not start:', err instanceof Error ? err.message : err);
    });
  }
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      mdmEngine.shutdown();
      process.exit(0);
    });
  }
  app.use(
    express.json({
      limit: '32kb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBodyText?: string }).rawBodyText = buf.toString('utf8');
      },
    }),
  );

  // Server-side rate limiters, concurrency caps, daily byte budgets, and bounded TTL caches
  const inspectLimiter = new SlidingWindowLimiter({ windowMs: 60_000, maxRequests: 30, label: 'inspect' });
  const xrayLimiter = new SlidingWindowLimiter({ windowMs: 60_000, maxRequests: 15, label: 'xray' });
  const probeLimiter = new SlidingWindowLimiter({ windowMs: 60_000, maxRequests: 60, label: 'probe' });
  const batchProbeLimiter = new SlidingWindowLimiter({ windowMs: 60_000, maxRequests: 10, label: 'probe-batch' });
  const downloadLimiter = new SlidingWindowLimiter({ windowMs: 60_000, maxRequests: 40, label: 'download' });
  const bridgeLimiter = new SlidingWindowLimiter({ windowMs: 60_000, maxRequests: 60, label: 'bridge' });
  const vaultLimiter = new SlidingWindowLimiter({ windowMs: 60_000, maxRequests: 40, label: 'vault' });
  const muxLimiter = new SlidingWindowLimiter({ windowMs: 60_000, maxRequests: 20, label: 'media-mux' });
  const torrentLimiter = new SlidingWindowLimiter({ windowMs: 60_000, maxRequests: 60, label: 'torrent' });

  const envDailyBudgetBytes = Number(process.env.DAILY_IP_BUDGET_BYTES || '');
  const dailyBudgetBytes =
    Number.isFinite(envDailyBudgetBytes) && envDailyBudgetBytes >= 100 * 1024 * 1024
      ? Math.floor(envDailyBudgetBytes)
      : 2 * 1024 * 1024 * 1024;
  const bandwidthBudget = new BandwidthBudgetTracker(dailyBudgetBytes);
  const concurrencyGuard = new ConcurrencyGuard(16, 4, 3);

  const inspectCache = new BoundedTtlCache<Record<string, unknown>>(3 * 60_000, 120);
  const searchCache = new BoundedTtlCache<Record<string, unknown>>(3 * 60_000, 120);
  const readerCache = new BoundedTtlCache<Record<string, unknown>>(3 * 60_000, 100);
  const xrayCache = new BoundedTtlCache<Record<string, unknown>>(3 * 60_000, 80);
  const probeCache = new BoundedTtlCache<Record<string, unknown>>(2 * 60_000, 250);
  const streamCache = new BoundedTtlCache<Record<string, unknown>>(2 * 60_000, 120);

  const authVault = new SessionAuthVault();
  const shareBridge = new ShareBridge(process.env.POWERFAST_BRIDGE_TOKEN);
  const torrentEngine = new TorrentEngineManager(isBlockedIp, MAX_DOWNLOAD_BYTES);

  // Isolated temporary workspaces for multi-track FFmpeg muxing (auto-cleaned after 10 min)
  interface MuxSession {
    id: string;
    workDir: string;
    inputs: MuxInputFile[];
    createdAt: number;
  }
  const muxSessions = new Map<string, MuxSession>();
  const cleanupStaleMuxSessions = () => {
    const cutoff = Date.now() - 10 * 60_000;
    for (const [id, sess] of muxSessions) {
      if (sess.createdAt < cutoff) {
        muxSessions.delete(id);
        void removeMuxWorkspace(sess.workDir);
      }
    }
  };

  app.get('/robots.txt', (_req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send('User-agent: *\nDisallow: /api/\nAllow: /\n');
  });

  app.get('/api/status', async (req, res) => {
    const ip = getClientIp(req);
    const budget = bandwidthBudget.canConsume(ip);
    const ffmpegCaps = await detectFfmpeg();
    res.json({
      ok: true,
      maxDownloadBytes: MAX_DOWNLOAD_BYTES,
      dailyIpBudgetBytes: bandwidthBudget.maxBytesPerIp,
      remainingIpBudgetBytes: budget.remainingBytes,
      concurrency: concurrencyGuard.stats(),
      rateLimitsPerMin: {
        inspect: 30,
        xray: 15,
        probe: 60,
        probeBatch: 10,
        download: 40,
        bridge: 60,
        mux: 20,
        torrent: 60,
      },
      caches: {
        inspect: inspectCache.size(),
        xray: xrayCache.size(),
        probe: probeCache.size(),
        stream: streamCache.size(),
      },
      jsRenderAvailable: Boolean(JS_RENDER_ENDPOINT),
      ffmpegAvailable: ffmpegCaps.ffmpeg,
      ffprobeAvailable: ffmpegCaps.ffprobe,
      ffmpegVersion: ffmpegCaps.version,
      parallelRangeAvailable: true,
      torrentEngineAvailable: true,
      activeTorrents: torrentEngine.list().length,
      bridgePendingCount: shareBridge.pendingCount(),
    });
  });

  // --- Real 1–16 Parallel HTTP/HTTPS Range TCP Downloader ---
  app.get('/api/download/segmented', createRateLimitMiddleware(downloadLimiter, 'download'), async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const requestedParts = Math.max(1, Math.min(16, Math.floor(Number(req.query.parts) || 4)));
    const fileNameParam = typeof req.query.fileName === 'string' ? req.query.fileName.trim() : '';
    const vaultTokenHeader = typeof req.headers['x-vault-token'] === 'string' ? req.headers['x-vault-token'].trim() : '';
    const vaultToken = vaultTokenHeader || (typeof req.query.vaultToken === 'string' ? req.query.vaultToken.trim() : '');
    const ip = getClientIp(req);

    const budget = bandwidthBudget.canConsume(ip);
    if (!budget.allowed) {
      res.status(429).json({ error: 'Daily per-client bandwidth budget exceeded. Resets in 24h.' });
      return;
    }

    let parsed: URL;
    try {
      parsed = parsePublicHttpUrl(rawUrl);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid URL.' });
      return;
    }

    const slot = concurrencyGuard.tryAcquire(ip, parsed.hostname);
    if (!slot.ok) {
      res.status(429).json({ error: slot.reason });
      return;
    }

    const controller = new AbortController();
    req.once('close', () => {
      if (!res.writableEnded) controller.abort();
    });

    const vaultHeaders = authVault.resolveHeaders(vaultToken || undefined, parsed.hostname);
    let workDirToClean: string | null = null;
    try {
      const result = await runParallelRangeDownload({
        url: rawUrl,
        parts: requestedParts,
        maxBytes: MAX_DOWNLOAD_BYTES,
        headers: vaultHeaders,
        parsePublicHttpUrl,
        resolveSafeTarget,
        signal: controller.signal,
      });
      workDirToClean = result.workDir;
      bandwidthBudget.record(ip, result.totalBytes);

      const safeName = (fileNameParam || result.fileName || path.basename(parsed.pathname) || 'download')
        .replace(/[\r\n"\\/]+/g, '_')
        .slice(0, 180);

      res.setHeader('Content-Type', result.contentType || 'application/octet-stream');
      res.setHeader('Content-Length', String(result.totalBytes));
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      res.setHeader('X-PowerFast-Parts-Requested', String(result.partsRequested));
      res.setHeader('X-PowerFast-Parts-Used', String(result.partsUsed));
      res.setHeader('X-PowerFast-Parallel', String(result.parallelUsed));
      res.setHeader('X-PowerFast-Speed-Bps', String(result.averageSpeedBps));
      res.setHeader('X-PowerFast-Duration-Ms', String(result.durationMs));
      res.setHeader('X-PowerFast-Accept-Ranges', String(result.acceptRanges));
      res.setHeader(
        'Access-Control-Expose-Headers',
        'X-PowerFast-Parts-Requested, X-PowerFast-Parts-Used, X-PowerFast-Parallel, X-PowerFast-Speed-Bps, X-PowerFast-Duration-Ms, X-PowerFast-Accept-Ranges',
      );

      const stream = fs.createReadStream(result.tempFilePath);
      stream.pipe(res);
      await new Promise<void>((resolve, reject) => {
        stream.once('end', () => resolve());
        stream.once('error', reject);
        res.once('close', () => resolve());
      });
    } catch (err) {
      if (!res.headersSent) {
        const msg = err instanceof Error ? err.message : 'Parallel download failed.';
        const status = /private|reserved|invalid|only http/i.test(msg) ? 400 : 502;
        res.status(status).json({ error: msg });
      }
    } finally {
      slot.release();
      if (workDirToClean) void cleanupParallelWorkspace(workDirToClean);
    }
  });

  // --- Real FFmpeg Remux & Multi-Track Muxing Engine ---
  app.post('/api/media/session', createRateLimitMiddleware(muxLimiter, 'media-mux'), async (_req, res) => {
    cleanupStaleMuxSessions();
    if (muxSessions.size >= 8) {
      res.status(429).json({ error: 'Too many active mux sessions. Retry shortly.' });
      return;
    }
    const caps = await detectFfmpeg();
    if (!caps.ffmpeg) {
      res.status(503).json({ error: 'FFmpeg is not installed on this server.' });
      return;
    }
    const id = crypto.randomUUID();
    const workDir = await createMuxWorkspace();
    muxSessions.set(id, { id, workDir, inputs: [], createdAt: Date.now() });
    res.json({ id, ffmpegVersion: caps.version });
  });

  app.post(
    '/api/media/session/:id/track',
    createRateLimitMiddleware(muxLimiter, 'media-mux'),
    express.raw({ type: '*/*', limit: '100mb' }),
    async (req, res) => {
      const id = String(req.params.id || '');
      const sess = muxSessions.get(id);
      if (!sess) {
        res.status(404).json({ error: 'Mux session not found or expired.' });
        return;
      }
      const roleRaw = typeof req.query.role === 'string' ? req.query.role : 'video';
      const role: MuxInputFile['role'] =
        roleRaw === 'audio' ? 'audio' : roleRaw === 'subtitle' ? 'subtitle' : 'video';
      const origName = typeof req.query.name === 'string' ? req.query.name : `${role}.bin`;
      const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (buf.length === 0) {
        res.status(400).json({ error: 'Empty track payload.' });
        return;
      }
      if (buf.length > MAX_DOWNLOAD_BYTES) {
        res.status(413).json({ error: 'Track exceeds server size cap.' });
        return;
      }
      const ext = sanitizeMediaExt(origName, role === 'subtitle' ? '.vtt' : role === 'audio' ? '.m4a' : '.ts');
      const filePath = path.join(sess.workDir, `${role}_${sess.inputs.length}${ext}`);
      await fsp.writeFile(filePath, buf, { mode: 0o600 });
      // Replace existing role if uploaded twice
      sess.inputs = sess.inputs.filter((i) => i.role !== role);
      sess.inputs.push({ role, filePath, originalName: origName });
      const probe = role !== 'subtitle' ? await probeMediaFile(filePath) : null;
      res.json({ ok: true, role, bytes: buf.length, tracks: sess.inputs.map((i) => i.role), probe });
    },
  );

  app.post('/api/media/session/:id/remux', createRateLimitMiddleware(muxLimiter, 'media-mux'), async (req, res) => {
    const id = String(req.params.id || '');
    const sess = muxSessions.get(id);
    if (!sess) {
      res.status(404).json({ error: 'Mux session not found or expired.' });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const format: 'mp4' | 'mkv' = body.outputFormat === 'mkv' ? 'mkv' : 'mp4';
    const baseName = typeof body.outputBaseName === 'string' ? body.outputBaseName : 'powerfast_muxed';

    muxSessions.delete(id);
    try {
      const result = await remuxAndMuxMedia({
        workDir: sess.workDir,
        inputs: sess.inputs,
        outputFormat: format,
        outputBaseName: baseName,
      });
      res.setHeader('Content-Type', format === 'mkv' ? 'video/x-matroska' : 'video/mp4');
      res.setHeader('Content-Length', String(result.sizeBytes));
      res.setHeader('Content-Disposition', `attachment; filename="${result.outputFileName}"`);
      res.setHeader('X-PowerFast-Mux-Summary', result.commandSummary);
      res.setHeader('X-PowerFast-Used-Copy', String(result.usedCopy));
      res.setHeader('Access-Control-Expose-Headers', 'X-PowerFast-Mux-Summary, X-PowerFast-Used-Copy');

      const stream = fs.createReadStream(result.outputPath);
      stream.pipe(res);
      await new Promise<void>((resolve, reject) => {
        stream.once('end', () => resolve());
        stream.once('error', reject);
        res.once('close', () => resolve());
      });
    } catch (err) {
      if (!res.headersSent) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'FFmpeg remux failed.' });
      }
    } finally {
      void removeMuxWorkspace(sess.workDir);
    }
  });

  app.post(
    '/api/media/probe',
    createRateLimitMiddleware(muxLimiter, 'media-mux'),
    express.raw({ type: '*/*', limit: '50mb' }),
    async (req, res) => {
      const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (buf.length === 0) {
        res.status(400).json({ error: 'Empty media payload.' });
        return;
      }
      const workDir = await createMuxWorkspace();
      try {
        const ext = sanitizeMediaExt(typeof req.query.name === 'string' ? req.query.name : 'file.bin', '.bin');
        const fp = path.join(workDir, `probe${ext}`);
        await fsp.writeFile(fp, buf, { mode: 0o600 });
        const summary = await probeMediaFile(fp);
        if (!summary) {
          res.status(422).json({ error: 'Could not inspect media file with ffprobe.' });
          return;
        }
        res.json({ ok: true, probe: summary });
      } finally {
        void removeMuxWorkspace(workDir);
      }
    },
  );

  // --- Real Node.js BitTorrent P2P Client Engine ---
  app.get('/api/torrent/list', createRateLimitMiddleware(torrentLimiter, 'torrent'), (_req, res) => {
    res.json({ sessions: torrentEngine.list() });
  });

  app.post('/api/torrent/start', createRateLimitMiddleware(torrentLimiter, 'torrent'), async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const magnetUri = typeof body.magnetUri === 'string' ? body.magnetUri.trim() : '';
    if (!magnetUri.startsWith('magnet:?')) {
      res.status(400).json({ error: 'Provide a valid magnet:? URI.' });
      return;
    }
    try {
      const snapshot = await torrentEngine.startFromMagnet(magnetUri);
      res.status(201).json({ session: snapshot });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to start magnet torrent.' });
    }
  });

  app.post(
    '/api/torrent/start-file',
    createRateLimitMiddleware(torrentLimiter, 'torrent'),
    express.raw({ type: '*/*', limit: '5mb' }),
    async (req, res) => {
      const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (buf.length === 0) {
        res.status(400).json({ error: 'Empty .torrent file.' });
        return;
      }
      try {
        const snapshot = await torrentEngine.startFromTorrentBuffer(buf);
        res.status(201).json({ session: snapshot });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid .torrent file.' });
      }
    },
  );

  app.get('/api/torrent/:id/status', createRateLimitMiddleware(torrentLimiter, 'torrent'), (req, res) => {
    const snap = torrentEngine.get(String(req.params.id || ''));
    if (!snap) {
      res.status(404).json({ error: 'Torrent session not found.' });
      return;
    }
    res.json({ session: snap });
  });

  app.post('/api/torrent/:id/pause', createRateLimitMiddleware(torrentLimiter, 'torrent'), (req, res) => {
    const snap = torrentEngine.pause(String(req.params.id || ''));
    if (!snap) {
      res.status(404).json({ error: 'Torrent session not found.' });
      return;
    }
    res.json({ session: snap });
  });

  app.post('/api/torrent/:id/resume', createRateLimitMiddleware(torrentLimiter, 'torrent'), (req, res) => {
    const snap = torrentEngine.resume(String(req.params.id || ''));
    if (!snap) {
      res.status(404).json({ error: 'Torrent session not found.' });
      return;
    }
    res.json({ session: snap });
  });

  app.delete('/api/torrent/:id', createRateLimitMiddleware(torrentLimiter, 'torrent'), async (req, res) => {
    const ok = await torrentEngine.remove(String(req.params.id || ''));
    if (!ok) {
      res.status(404).json({ error: 'Torrent session not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/torrent/:id/file', createRateLimitMiddleware(torrentLimiter, 'torrent'), async (req, res) => {
    const out = torrentEngine.getOutputFile(String(req.params.id || ''));
    if (!out) {
      res.status(404).json({ error: 'Completed torrent output file is not ready yet.' });
      return;
    }
    try {
      const stat = await fsp.stat(out.filePath);
      const safeName = out.fileName.replace(/[\r\n"\\/]+/g, '_').slice(0, 180);
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Length', String(stat.size));
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      fs.createReadStream(out.filePath).pipe(res);
    } catch {
      res.status(404).json({ error: 'Output file missing.' });
    }
  });

  // Ephemeral in-memory per-domain Session Auth Vault (never persisted to disk or localStorage)
  app.post('/api/vault/session', createRateLimitMiddleware(vaultLimiter, 'vault'), (_req, res) => {
    const token = authVault.createSession();
    res.json({ token, ttlHours: 4 });
  });

  app.get('/api/vault/hosts', createRateLimitMiddleware(vaultLimiter, 'vault'), (req, res) => {
    const token = typeof req.headers['x-vault-token'] === 'string' ? req.headers['x-vault-token'] : '';
    if (!token) {
      res.status(401).json({ error: 'Missing session vault token.' });
      return;
    }
    res.json({ hosts: authVault.listHosts(token) });
  });

  app.post('/api/vault/hosts', createRateLimitMiddleware(vaultLimiter, 'vault'), (req, res) => {
    const token = typeof req.headers['x-vault-token'] === 'string' ? req.headers['x-vault-token'] : '';
    if (!token) {
      res.status(401).json({ error: 'Missing session vault token.' });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const host = typeof body.host === 'string' ? body.host : '';
    const headers = body.headers && typeof body.headers === 'object' ? (body.headers as Record<string, unknown>) : {};
    const saved = authVault.setEntry(token, host, headers);
    if (!saved) {
      res.status(400).json({ error: 'Provide a valid public hostname and at least one supported header.' });
      return;
    }
    res.json({
      host: saved.host,
      headerNames: Object.keys(saved.headers),
      expiresAt: saved.expiresAt,
      hosts: authVault.listHosts(token),
    });
  });

  app.delete('/api/vault/hosts/:host', createRateLimitMiddleware(vaultLimiter, 'vault'), (req, res) => {
    const token = typeof req.headers['x-vault-token'] === 'string' ? req.headers['x-vault-token'] : '';
    if (!token) {
      res.status(401).json({ error: 'Missing session vault token.' });
      return;
    }
    const deleted = authVault.deleteEntry(token, String(req.params.host || ''));
    res.json({ deleted, hosts: authVault.listHosts(token) });
  });

  app.delete('/api/vault/session', createRateLimitMiddleware(vaultLimiter, 'vault'), (req, res) => {
    const token = typeof req.headers['x-vault-token'] === 'string' ? req.headers['x-vault-token'] : '';
    if (token) authVault.clearSession(token);
    res.json({ cleared: true });
  });

  // Companion Extension <-> App Authenticated Share Bridge
  app.get('/api/bridge/token', createRateLimitMiddleware(bridgeLimiter, 'bridge'), (req, res) => {
    if (!isSameOriginUiRequest(req)) {
      res.status(403).json({ error: 'Bridge token can only be read by the same-origin PowerFast UI.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ token: shareBridge.getToken(), pendingCount: shareBridge.pendingCount() });
  });

  app.post('/api/bridge/rotate', createRateLimitMiddleware(bridgeLimiter, 'bridge'), (req, res) => {
    const rawBody = (req as express.Request & { rawBodyText?: string }).rawBodyText || '';
    const authed =
      shareBridge.authorize(
        typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined,
        typeof req.headers['x-powerfast-signature'] === 'string' ? req.headers['x-powerfast-signature'] : undefined,
        rawBody,
      ) || isSameOriginUiRequest(req);
    if (!authed) {
      res.status(401).json({ error: 'Unauthorized bridge token rotation.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ token: shareBridge.rotateToken(), pendingCount: shareBridge.pendingCount() });
  });

  app.post('/api/bridge/enqueue', createRateLimitMiddleware(bridgeLimiter, 'bridge'), async (req, res) => {
    const rawBody = (req as express.Request & { rawBodyText?: string }).rawBodyText || '';
    const ok = shareBridge.authorize(
      typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined,
      typeof req.headers['x-powerfast-signature'] === 'string' ? req.headers['x-powerfast-signature'] : undefined,
      rawBody,
    );
    if (!ok) {
      res.status(401).json({ error: 'Invalid or missing bridge Bearer token or HMAC signature.' });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
    try {
      const parsed = parsePublicHttpUrl(rawUrl);
      const rawHost = parsed.hostname;
      const host = rawHost.startsWith('[') && rawHost.endsWith(']') ? rawHost.slice(1, -1) : rawHost;
      if (net.isIP(host) !== 0 && isBlockedIp(host)) {
        throw new Error('Private or reserved IP addresses are not allowed.');
      }
      await resolveSafeTarget(parsed);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid public URL.' });
      return;
    }
    const item = shareBridge.enqueue({
      url: rawUrl,
      title: typeof body.title === 'string' ? body.title : undefined,
      pageUrl: typeof body.pageUrl === 'string' ? body.pageUrl : undefined,
      source: typeof body.source === 'string' ? body.source : 'extension',
    });
    res.status(202).json({ accepted: true, item, pendingCount: shareBridge.pendingCount() });
  });

  app.get('/api/bridge/poll', createRateLimitMiddleware(bridgeLimiter, 'bridge'), (req, res) => {
    const ok = shareBridge.authorize(
      typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined,
      undefined,
      '',
    );
    if (!ok) {
      res.status(401).json({ error: 'Valid Bearer bridge token is required.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    const items = shareBridge.drain();
    res.json({ items, pendingCount: shareBridge.pendingCount() });
  });

  app.get('/api/search', createRateLimitMiddleware(inspectLimiter, 'search'), async (req, res) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const lang = typeof req.query.lang === 'string' ? req.query.lang.trim().toLowerCase() : 'en';
    const engine = typeof req.query.engine === 'string' ? req.query.engine.trim().toUpperCase() : 'DUCKDUCKGO';

    if (!rawQ) {
      res.status(400).json({ error: 'Query parameter "q" is required.' });
      return;
    }
    if (rawQ.length > 200) {
      res.status(400).json({ error: 'Search query must be 200 characters or fewer.' });
      return;
    }

    const cacheKey = `${lang}|${engine}|${rawQ.toLowerCase()}`;
    const cached = searchCache.get(cacheKey);
    if (cached) {
      res.setHeader('X-Cache', 'HIT');
      res.json(cached);
      return;
    }

    try {
      const payload = await runLiveSearch(rawQ, { lang, engine });
      searchCache.set(cacheKey, payload as unknown as Record<string, unknown>);
      res.setHeader('X-Cache', 'MISS');
      res.json(payload);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Search failed.';
      res.status(502).json({ error: msg });
    }
  });

  app.get('/api/page-reader', createRateLimitMiddleware(inspectLimiter, 'page-reader'), async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'Query parameter "url" is required.' });
      return;
    }

    const cacheKey = rawUrl;
    const cached = readerCache.get(cacheKey);
    if (cached) {
      res.setHeader('X-Cache', 'HIT');
      res.json(cached);
      return;
    }

    try {
      const followed = await fetchFollowedPageWithDedup(rawUrl);
      const { lastResult, finalUrl } = followed;

      if (!lastResult.contentType.includes('html') && !lastResult.contentType.includes('text/plain')) {
        res.status(415).json({
          error: `This link returns ${lastResult.contentType || 'a binary file'}, not a readable web page.`,
          finalUrl,
          contentType: lastResult.contentType,
        });
        return;
      }

      const payload = extractPageReaderContent(lastResult.bodyText, finalUrl);
      readerCache.set(cacheKey, payload as unknown as Record<string, unknown>);
      if (finalUrl !== cacheKey) {
        readerCache.set(finalUrl, payload as unknown as Record<string, unknown>);
      }
      res.setHeader('X-Cache', 'MISS');
      res.json(payload);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load page preview.';
      res.status(isBadInputError(msg) ? 400 : 502).json({ error: msg });
    }
  });

  const MAX_MAGIC_PROBE_BYTES = 8192;
  async function readMagicHeaderBytes(rawUrl: string): Promise<{
    finalUrl: string;
    status: number;
    contentType: string;
    contentLength: number | null;
    bytes: Uint8Array;
  }> {
    let currentParsed = parsePublicHttpUrl(rawUrl.trim());
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const safeTarget = await resolveSafeTarget(currentParsed);
      const isHttps = currentParsed.protocol === 'https:';
      const port = currentParsed.port ? Number(currentParsed.port) : isHttps ? 443 : 80;
      const reqPath = `${currentParsed.pathname}${currentParsed.search}`;

      const result = await new Promise<{
        status: number;
        headers: IncomingHttpHeaders;
        bytes: Uint8Array;
      }>((resolve, reject) => {
        const client = isHttps ? https : http;
        const req = client.request(
          {
            host: safeTarget.address,
            family: safeTarget.family,
            port,
            path: reqPath,
            method: 'GET',
            timeout: 5000,
            servername: isHttps && net.isIP(currentParsed.hostname) === 0 ? currentParsed.hostname : undefined,
            headers: {
              Host: currentParsed.host,
              'User-Agent': 'PowerFastProbe/1.0 (+bounded-magic-probe)',
              Range: `bytes=0-${MAX_MAGIC_PROBE_BYTES - 1}`,
              Accept: '*/*',
              'Accept-Encoding': 'identity',
              Connection: 'close',
            },
          },
          (resp) => {
            const status = resp.statusCode ?? 0;
            const headers = resp.headers;
            if (status >= 300 && status < 400 && headers.location) {
              resp.destroy();
              resolve({ status, headers, bytes: new Uint8Array(0) });
              return;
            }
            const chunks: Buffer[] = [];
            let received = 0;
            let done = false;
            const finish = () => {
              if (done) return;
              done = true;
              const merged = Buffer.concat(chunks);
              resolve({
                status,
                headers,
                bytes: new Uint8Array(merged.buffer, merged.byteOffset, merged.byteLength),
              });
            };
            resp.on('data', (chunk: Buffer) => {
              if (done) return;
              const rem = MAX_MAGIC_PROBE_BYTES - received;
              if (rem <= 0) {
                resp.destroy();
                finish();
                return;
              }
              if (chunk.length > rem) {
                chunks.push(chunk.subarray(0, rem));
                received += rem;
                resp.destroy();
                finish();
                return;
              }
              chunks.push(chunk);
              received += chunk.length;
            });
            resp.on('end', finish);
            resp.on('close', finish);
            resp.on('error', finish);
          },
        );
        req.on('timeout', () => req.destroy(new Error('Magic probe timed out after 5 seconds.')));
        req.on('error', reject);
        req.end();
      });

      const location = headerValue(result.headers, 'location');
      if (result.status >= 300 && result.status < 400 && location) {
        if (hop === MAX_REDIRECTS) throw new Error('Too many redirects.');
        currentParsed = parsePublicHttpUrl(new URL(location, currentParsed).toString());
        continue;
      }

      const contentType = headerValue(result.headers, 'content-type').split(';')[0].trim().toLowerCase() || 'application/octet-stream';
      const contentRange = headerValue(result.headers, 'content-range');
      const rangeTotal = contentRange.match(/\/(\d+)\s*$/)?.[1];
      const lenHeader = headerValue(result.headers, 'content-length');
      const contentLength = rangeTotal
        ? Number(rangeTotal)
        : lenHeader && /^\d+$/.test(lenHeader)
          ? Number(lenHeader)
          : null;

      return {
        finalUrl: currentParsed.toString(),
        status: result.status,
        contentType,
        contentLength,
        bytes: result.bytes,
      };
    }
    throw new Error('Too many redirects.');
  }

  app.post('/api/probe/magic', createRateLimitMiddleware(inspectLimiter, 'magic-probe'), async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
    const fileName = typeof body.fileName === 'string' ? body.fileName.slice(0, 200) : undefined;
    if (!rawUrl) {
      res.status(400).json({ error: 'A valid http:// or https:// URL is required.' });
      return;
    }
    try {
      const probed = await readMagicHeaderBytes(rawUrl);
      const verdict = identifyResourceMultiEvidence({
        url: probed.finalUrl,
        fileName,
        declaredMime: probed.contentType,
        magicBytes: probed.bytes,
      });
      res.json({
        url: rawUrl,
        finalUrl: probed.finalUrl,
        httpStatus: probed.status,
        bytesInspected: probed.bytes.length,
        contentLength: probed.contentLength,
        declaredMime: probed.contentType,
        verdict,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Magic probe failed.';
      res.status(isBadInputError(msg) ? 400 : 502).json({ error: msg });
    }
  });

  app.post('/api/intelligence/analyze', createRateLimitMiddleware(inspectLimiter, 'intelligence'), async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
    const discoveryLevel =
      body.discoveryLevel === 'instant' ||
      body.discoveryLevel === 'smart' ||
      body.discoveryLevel === 'deep' ||
      body.discoveryLevel === 'expert'
        ? body.discoveryLevel
        : 'smart';

    if (!rawUrl) {
      res.status(400).json({ error: 'A valid http:// or https:// URL is required.' });
      return;
    }
    try {
      const followed = await fetchFollowedPageWithDedup(rawUrl);
      const { lastResult, finalUrl } = followed;
      const isHtml = lastResult.contentType.includes('html');
      const reader = isHtml ? extractPageReaderContent(lastResult.bodyText, finalUrl) : null;

      const docReport = analyzeDocumentFromHtml({
        url: finalUrl,
        contentType: lastResult.contentType,
        html: isHtml ? lastResult.bodyText : '',
        title: reader?.title || extractTitle(lastResult.bodyText) || undefined,
        dir: reader?.dir,
        lang: reader?.lang,
        textBlockCount: reader?.blocks.length ?? 0,
      });

      const candidates: RawDiscoveredCandidate[] = [];
      if (!isHtml) {
        candidates.push({
          url: finalUrl,
          declaredMime: lastResult.contentType,
          sizeBytes: lastResult.contentLength,
          detector: 'network-direct-response',
        });
      }

      if (reader) {
        for (const lk of reader.links) {
          const looksLikeFileOrMedia =
            /\.(?:mp4|m4v|mkv|webm|mov|avi|flv|ts|m3u8|mpd|mp3|m4a|aac|flac|ogg|opus|wav|pdf|docx?|xlsx?|pptx?|odt|ods|odp|epub|mobi|zip|rar|7z|tar|gz|iso|apk|exe|msi|dmg|wasm|srt|vtt|ass|ttml|torrent|jpg|jpeg|png|webp|avif|gif|svg|glb|gltf|sqlite|parquet|csv|geojson|dcm|ics|vcf)(?:[?#]|$)/i.test(
              lk.url,
            );
          candidates.push({
            url: lk.url,
            title: lk.text,
            detector: lk.isDownloadable || looksLikeFileOrMedia ? 'uddre-link-extractor' : 'dom-nav-link',
            kindHint: lk.isDownloadable ? 'FILE' : undefined,
            isTechnical: !lk.isDownloadable && !looksLikeFileOrMedia,
          });
        }
      }

      // Extract media/stream/font/script/image/subtitle candidates directly from bounded HTML
      if (isHtml) {
        const htmlSlice = lastResult.bodyText.slice(0, 300_000);
        const attrRe = /(?:src|href|data-src|data-url|data-video|data-file|poster)=["']([^"']+)["']/gi;
        const seen = new Set<string>();
        let m: RegExpExecArray | null;
        while ((m = attrRe.exec(htmlSlice)) !== null && candidates.length < 180) {
          const raw = (m[1] || '').trim();
          if (!raw || /^(?:#|javascript:|data:|mailto:|tel:|blob:)/i.test(raw)) continue;
          let resolved: string;
          try {
            const u = new URL(raw, finalUrl);
            if (u.protocol !== 'http:' && u.protocol !== 'https:') continue;
            resolved = u.toString();
          } catch {
            continue;
          }
          const key = resolved.toLowerCase();
          if (seen.has(key)) continue;
          seen.add(key);

          const isTech = /\.(?:js|mjs|cjs|css|map|woff2?|ttf|otf|webmanifest)(?:[?#]|$)/i.test(resolved);
          const isInteresting =
            isTech ||
            /\.(?:mp4|m4v|mkv|webm|mov|avi|flv|ts|m3u8|mpd|mp3|m4a|aac|flac|ogg|opus|wav|pdf|docx?|xlsx?|pptx?|odt|ods|odp|epub|mobi|zip|rar|7z|tar|gz|iso|apk|exe|msi|dmg|wasm|srt|vtt|ass|ttml|torrent|jpg|jpeg|png|webp|avif|gif|svg|glb|gltf|sqlite|parquet|csv|geojson|dcm|ics|vcf)(?:[?#]|$)/i.test(
              resolved,
            );
          if (!isInteresting) continue;

          candidates.push({
            url: resolved,
            detector: isTech ? 'dom-technical-detector' : 'dom-media-file-detector',
            isTechnical: isTech,
            isSegment: /\.(?:m4s)(?:[?#]|$)/i.test(resolved),
          });
        }

        // Detect DRM signaling hints honestly (classification only — never circumvention)
        if (/widevine|com\.widevine\.alpha|playready|com\.microsoft\.playready|fairplay|com\.apple\.fps|clearkey/i.test(htmlSlice)) {
          candidates.push({
            url: finalUrl,
            title: 'DRM / Encrypted Stream Signaling Detected',
            detector: 'protection-classifier',
            kindHint: 'DRM',
            protectionSystem: /widevine/i.test(htmlSlice)
              ? 'Widevine'
              : /playready/i.test(htmlSlice)
                ? 'PlayReady'
                : /fairplay/i.test(htmlSlice)
                  ? 'FairPlay'
                  : 'EME / ClearKey',
          });
        }
      }

      const graph = buildUniversalResourceGraph({
        pageUrl: finalUrl,
        pageTitle: reader?.title || docReport.title || finalUrl,
        candidates,
        document: docReport,
        discoveryLevel,
      });

      res.json({
        graph,
        readerBlocks: reader?.blocks ?? [],
        readerDescription: reader?.description ?? '',
        httpStatus: lastResult.status,
        contentType: lastResult.contentType,
        runtimeLimits: {
          mode: 'web+server',
          supportsMagicProbe: true,
          supportsAuthorizedTextExport: true,
          supportsNativeAndroidWebView: false,
          supportsDrmBypass: false,
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Intelligence analysis failed.';
      res.status(isBadInputError(msg) ? 400 : 502).json({ error: msg });
    }
  });

  app.post('/api/inspect', createRateLimitMiddleware(inspectLimiter, 'inspect'), async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const rawUrl = body.url;
    const adblockEnabled = body.adblockEnabled !== false;
    const noCache = body.noCache === true;
    const renderMode = body.renderMode === 'js' ? 'js' : 'static';
    const extraBlocked = Array.isArray(body.blockedHosts)
      ? body.blockedHosts.filter((x): x is string => typeof x === 'string').slice(0, 100)
      : [];

    if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
      res.status(400).json({ error: 'A valid http:// or https:// URL string is required.' });
      return;
    }

    const cacheKey = `${rawUrl.trim()}|ab=${adblockEnabled ? 1 : 0}|blk=${extraBlocked.slice().sort().join(',')}`;
    if (!noCache) {
      const cached = inspectCache.get(cacheKey);
      if (cached) {
        res.setHeader('X-Cache', 'HIT');
        res.json({
          ...cached,
          renderMode,
          jsRenderAvailable: Boolean(JS_RENDER_ENDPOINT),
          jsRenderNote:
            renderMode === 'js' && !JS_RENDER_ENDPOINT
              ? 'Headless JS rendering is not configured on this server. Showing static HTML scan — use the JS DOM Collector bookmarklet in your browser tab for SPA pages.'
              : null,
        });
        return;
      }
    }

    try {
      const result = await inspectUrl(rawUrl, adblockEnabled, extraBlocked, noCache);
      inspectCache.set(cacheKey, result as unknown as Record<string, unknown>);
      res.setHeader('X-Cache', 'MISS');
      res.json({
        ...result,
        renderMode,
        jsRenderAvailable: Boolean(JS_RENDER_ENDPOINT),
        jsRenderNote:
          renderMode === 'js' && !JS_RENDER_ENDPOINT
            ? 'Headless JS rendering is not configured on this server. Showing static HTML scan — use the JS DOM Collector bookmarklet in your browser tab for SPA pages.'
            : null,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Inspection failed.';
      res.status(isBadInputError(msg) ? 400 : 502).json({ error: msg });
    }
  });

  app.post('/api/xray', createRateLimitMiddleware(xrayLimiter, 'xray'), async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const rawUrl = body.url;
    const adblockEnabled = body.adblockEnabled !== false;
    const noCache = body.noCache === true;
    const renderMode = body.renderMode === 'js' ? 'js' : 'static';
    const extraBlocked = Array.isArray(body.blockedHosts)
      ? body.blockedHosts.filter((x): x is string => typeof x === 'string').slice(0, 100)
      : [];

    if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
      res.status(400).json({ error: 'A valid http:// or https:// URL string is required.' });
      return;
    }

    const cacheKey = `${rawUrl.trim()}|ab=${adblockEnabled ? 1 : 0}|blk=${extraBlocked.slice().sort().join(',')}`;
    if (!noCache) {
      const cached = xrayCache.get(cacheKey);
      if (cached) {
        res.setHeader('X-Cache', 'HIT');
        res.json({
          ...cached,
          renderMode,
          jsRenderAvailable: Boolean(JS_RENDER_ENDPOINT),
          jsRenderNote:
            renderMode === 'js' && !JS_RENDER_ENDPOINT
              ? 'Headless JS rendering is not configured on this server. Static HTML analysis returned — use the JS DOM Collector bookmarklet for SPA/player-injected links.'
              : null,
        });
        return;
      }
    }

    try {
      const result = await analyzePageXray(rawUrl, adblockEnabled, extraBlocked);
      xrayCache.set(cacheKey, result as unknown as Record<string, unknown>);
      res.setHeader('X-Cache', 'MISS');
      res.json({
        ...result,
        renderMode,
        jsRenderAvailable: Boolean(JS_RENDER_ENDPOINT),
        jsRenderNote:
          renderMode === 'js' && !JS_RENDER_ENDPOINT
            ? 'Headless JS rendering is not configured on this server. Static HTML analysis returned — use the JS DOM Collector bookmarklet for SPA/player-injected links.'
            : null,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Deep scan failed.';
      res.status(isBadInputError(msg) ? 400 : 502).json({ error: msg });
    }
  });

  app.post('/api/probe', createRateLimitMiddleware(probeLimiter, 'probe'), async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as { url?: unknown; noCache?: unknown }) : {};
    const rawUrl = body.url;
    if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
      res.status(400).json({ error: 'A valid http:// or https:// URL string is required.' });
      return;
    }

    const cacheKey = rawUrl.trim();
    if (body.noCache !== true) {
      const cached = probeCache.get(cacheKey);
      if (cached) {
        res.setHeader('X-Cache', 'HIT');
        res.json(cached);
        return;
      }
    }

    try {
      const result = await probeUrl(cacheKey);
      probeCache.set(cacheKey, result as unknown as Record<string, unknown>);
      res.setHeader('X-Cache', 'MISS');
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Probe failed.';
      res.status(isBadInputError(msg) ? 400 : 502).json({ error: msg });
    }
  });

  app.post('/api/probe/batch', createRateLimitMiddleware(batchProbeLimiter, 'probe-batch'), async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as { urls?: unknown }) : {};
    const rawUrls = Array.isArray(body.urls)
      ? body.urls.filter((u): u is string => typeof u === 'string' && /^https?:\/\//i.test(u.trim())).map((u) => u.trim())
      : [];
    const uniqueUrls = [...new Set(rawUrls)].slice(0, 25);
    if (uniqueUrls.length === 0) {
      res.status(400).json({ error: 'Provide at least one public http:// or https:// URL (max 25).' });
      return;
    }

    const results: Array<{
      url: string;
      finalUrl: string;
      status: number;
      verdict: 'OK' | 'REDIRECT' | 'EXPIRING' | 'DEAD' | 'BLOCKED' | 'ERROR';
      contentType: string;
      totalBytes: number | null;
      resumable: boolean;
      redirected: boolean;
      expiringHint: string | null;
      elapsedMillis: number;
      error: string | null;
    }> = new Array(uniqueUrls.length);

    let cursor = 0;
    const workerCount = Math.min(5, uniqueUrls.length);
    const workers = Array.from({ length: workerCount }, async () => {
      while (true) {
        const idx = cursor++;
        if (idx >= uniqueUrls.length) break;
        const target = uniqueUrls[idx];
        const started = Date.now();
        try {
          const cached = probeCache.get(target) as Awaited<ReturnType<typeof probeUrl>> | null;
          const p = cached ?? (await probeUrl(target));
          if (!cached) probeCache.set(target, p as unknown as Record<string, unknown>);
          const expiringHint = detectExpiringLinkHint(p.finalUrl || target);
          const redirected = Boolean(p.finalUrl && p.finalUrl !== target);
          const status = (p as { status?: number }).status ?? (p.error ? 0 : 200);
          let verdict: 'OK' | 'REDIRECT' | 'EXPIRING' | 'DEAD' | 'BLOCKED' | 'ERROR' = 'OK';
          if (p.supportStatus === 'CHALLENGE' || p.supportStatus === 'BLOCKED') verdict = 'BLOCKED';
          else if (status === 404 || status === 410 || p.error?.includes('404') || p.error?.includes('410')) verdict = 'DEAD';
          else if (p.error) verdict = 'ERROR';
          else if (expiringHint) verdict = 'EXPIRING';
          else if (redirected) verdict = 'REDIRECT';
          results[idx] = {
            url: target,
            finalUrl: p.finalUrl || target,
            status,
            verdict,
            contentType: p.mimeType || '',
            totalBytes: p.totalBytes ?? null,
            resumable: Boolean(p.resumable),
            redirected,
            expiringHint,
            elapsedMillis: Date.now() - started,
            error: p.error ?? null,
          };
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Probe error';
          results[idx] = {
            url: target,
            finalUrl: target,
            status: 0,
            verdict: isBadInputError(msg) ? 'BLOCKED' : 'ERROR',
            contentType: '',
            totalBytes: null,
            resumable: false,
            redirected: false,
            expiringHint: null,
            elapsedMillis: Date.now() - started,
            error: msg,
          };
        }
      }
    });

    await Promise.all(workers);
    res.json({ checkedAtMillis: Date.now(), results });
  });

  app.get('/api/download', createRateLimitMiddleware(downloadLimiter, 'download'), async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const customName = typeof req.query.filename === 'string' ? req.query.filename : '';
    if (!rawUrl.trim()) {
      res.status(400).json({ error: 'Missing url query parameter.' });
      return;
    }

    const clientIp = getClientIp(req);
    const budget = bandwidthBudget.canConsume(clientIp);
    if (!budget.allowed) {
      res.status(429).json({
        error: 'Daily proxy bandwidth budget reached for your client. Please retry after reset or use the native companion app.',
      });
      return;
    }

    let initialParsed: URL;
    try {
      initialParsed = parsePublicHttpUrl(rawUrl.trim());
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid URL.' });
      return;
    }

    const guard = concurrencyGuard.tryAcquire(clientIp, initialParsed.hostname);
    if (!guard.ok) {
      res.status(429).json({ error: guard.reason });
      return;
    }

    let activeReq: http.ClientRequest | null = null;
    const cleanup = () => {
      guard.release();
      if (activeReq && !activeReq.destroyed) activeReq.destroy();
    };
    req.on('close', cleanup);
    res.on('close', cleanup);

    const rawRange = typeof req.headers.range === 'string' ? req.headers.range.trim() : '';
    const safeRange = /^bytes=\d+-\d*$/.test(rawRange) ? rawRange : undefined;
    const rawIfRange = typeof req.headers['if-range'] === 'string' ? req.headers['if-range'].trim() : '';
    const safeIfRange = rawIfRange && rawIfRange.length <= 200 ? rawIfRange : undefined;
    const vaultToken = typeof req.headers['x-vault-token'] === 'string' ? req.headers['x-vault-token'] : undefined;

    try {
      let currentParsed = initialParsed;
      let upstream: IncomingMessage | null = null;

      for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        const target = await resolveSafeTarget(currentParsed);
        const vaultHeaders = vaultToken ? authVault.resolveHeaders(vaultToken, currentParsed.hostname) : undefined;
        const opened = await openStreamRequest(currentParsed, target, {
          range: safeRange,
          ifRange: safeIfRange,
          vaultHeaders,
        });
        activeReq = opened.req;
        upstream = opened.res;

        const status = upstream.statusCode ?? 0;
        const location = headerValue(upstream.headers, 'location');
        if (status >= 300 && status < 400 && location) {
          upstream.destroy();
          if (hop === MAX_REDIRECTS) throw new Error('Too many redirects.');
          currentParsed = parsePublicHttpUrl(new URL(location, currentParsed).toString());
          continue;
        }
        break;
      }

      if (!upstream) throw new Error('No response received.');
      const status = upstream.statusCode ?? 502;
      if (status !== 206 && (status < 200 || status >= 300)) {
        upstream.destroy();
        guard.release();
        res.status(status === 401 || status === 403 || status === 404 || status === 416 || status === 429 ? status : 502).json({
          error: `Upstream server returned HTTP ${status}.`,
        });
        return;
      }

      const rawLen = headerValue(upstream.headers, 'content-length');
      const totalBytes = rawLen && /^\d+$/.test(rawLen) ? Number(rawLen) : null;
      const contentRange = headerValue(upstream.headers, 'content-range');
      const rangeTotalMatch = /\/(\d+)$/.exec(contentRange);
      const fullSize = rangeTotalMatch ? Number(rangeTotalMatch[1]) : totalBytes;
      if (fullSize != null && fullSize > MAX_DOWNLOAD_BYTES) {
        upstream.destroy();
        guard.release();
        const maxMb = Math.round(MAX_DOWNLOAD_BYTES / (1024 * 1024));
        res.status(413).json({
          error: `File exceeds the ${maxMb} MB web proxy safety limit (${fullSize} bytes).`,
        });
        return;
      }

      const disposition = headerValue(upstream.headers, 'content-disposition');
      const safeName = sanitizeDownloadFileName(
        customName || fileNameFromDisposition(disposition) || fileNameFromUrl(currentParsed.toString(), 'download'),
      );
      const rawCt = headerValue(upstream.headers, 'content-type').split(';')[0].trim().toLowerCase();
      const safeCt = rawCt && !rawCt.includes('text/html') ? rawCt : 'application/octet-stream';
      const upstreamEtag = headerValue(upstream.headers, 'etag');
      const acceptRanges = headerValue(upstream.headers, 'accept-ranges').toLowerCase().includes('bytes');

      res.status(status === 206 ? 206 : 200);
      res.setHeader('Content-Type', safeCt);
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Accept-Ranges', acceptRanges || status === 206 ? 'bytes' : 'none');
      res.setHeader('X-Resumable', acceptRanges || status === 206 ? '1' : '0');
      res.setHeader('X-Max-Download-Bytes', String(MAX_DOWNLOAD_BYTES));
      if (upstreamEtag) {
        res.setHeader('ETag', upstreamEtag);
      }
      if (status === 206 && contentRange) {
        res.setHeader('Content-Range', contentRange);
      }
      if (totalBytes != null) {
        res.setHeader('Content-Length', String(totalBytes));
      }

      let streamed = 0;
      upstream.on('data', (chunk: Buffer) => {
        streamed += chunk.length;
        bandwidthBudget.record(clientIp, chunk.length);
        if (streamed > MAX_DOWNLOAD_BYTES) {
          upstream?.destroy();
          guard.release();
          if (!res.writableEnded) res.end();
          return;
        }
        if (!res.write(chunk)) {
          upstream?.pause();
          res.once('drain', () => upstream?.resume());
        }
      });
      upstream.on('end', () => {
        guard.release();
        if (!res.writableEnded) res.end();
      });
      upstream.on('error', () => {
        guard.release();
        if (!res.writableEnded) res.end();
      });
    } catch (err) {
      guard.release();
      const msg = err instanceof Error ? err.message : 'Download failed.';
      if (!res.headersSent) {
        res.status(isBadInputError(msg) ? 400 : 502).json({ error: msg });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  });

  app.post('/api/stream/parse', createRateLimitMiddleware(inspectLimiter, 'stream-parse'), async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as { url?: unknown; noCache?: unknown }) : {};
    const rawUrl = body.url;
    if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
      res.status(400).json({ error: 'A valid public http:// or https:// manifest URL is required.' });
      return;
    }

    const cacheKey = rawUrl.trim();
    if (body.noCache !== true) {
      const cached = streamCache.get(cacheKey);
      if (cached) {
        res.setHeader('X-Cache', 'HIT');
        res.json(cached);
        return;
      }
    }

    try {
      const manifest = await parsePublicStreamManifest(cacheKey);
      streamCache.set(cacheKey, manifest as unknown as Record<string, unknown>);
      res.setHeader('X-Cache', 'MISS');
      res.json(manifest);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to parse stream manifest.';
      res.status(isBadInputError(msg) ? 400 : 502).json({ error: msg });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        host: '0.0.0.0',
        port: PORT,
        allowedHosts: true,
        hmr: false,
      },
      appType: 'spa',
    });
    // Vite 6 middlewareMode injects /@vite/client which still attempts an HMR WebSocket
    // to port 24678 even when hmr: false; skip socket connect while preserving all exports.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const transformed = await vite.transformRequest('/@vite/client');
        if (!transformed) {
          next();
          return;
        }
        const patched = transformed.code
          .replaceAll('await wsTransport.connect(handlers);', 'return;')
          .replaceAll('await wsTransport.disconnect();', 'return;')
          .replaceAll('wsTransport.send(data);', 'return;');
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('App build not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PowerFast server listening on http://0.0.0.0:${PORT} (${IS_PROD ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start PowerFast server:', err);
  process.exit(1);
});
