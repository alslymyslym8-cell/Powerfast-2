// Real 1–16 parallel HTTP/HTTPS Range TCP downloader running on Node.js.
// Streams parts directly to an isolated temp file on disk (no RAM ceiling beyond MAX_DOWNLOAD_BYTES).
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';

export interface SafeTargetResolver {
  (parsed: URL): Promise<{ address: string; family: 4 | 6 }>;
}

export interface ParallelDownloadOptions {
  url: string;
  parts: number; // clamped to 1..16
  maxBytes: number;
  headers?: Record<string, string>;
  resolveSafeTarget: SafeTargetResolver;
  parsePublicHttpUrl: (raw: string) => URL;
  maxRedirects?: number;
  partTimeoutMs?: number;
  signal?: AbortSignal;
}

export interface ParallelDownloadResult {
  tempFilePath: string;
  workDir: string;
  totalBytes: number;
  partsRequested: number;
  partsUsed: number;
  parallelUsed: boolean;
  contentType: string;
  fileName: string | null;
  etag: string | null;
  acceptRanges: boolean;
  durationMs: number;
  averageSpeedBps: number;
}

interface ProbeMeta {
  finalUrl: string;
  status: number;
  contentLength: number | null;
  acceptRanges: boolean;
  contentType: string;
  contentDisposition: string | null;
  etag: string | null;
}

function parseFilenameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const star = header.match(/filename\*\s*=\s*(?:UTF-8''|utf-8'')?([^;\r\n]+)/);
  if (star) {
    try {
      return decodeURIComponent(star[1].trim().replace(/^"|"$/g, ''));
    } catch {
      return star[1].trim().replace(/^"|"$/g, '');
    }
  }
  const plain = header.match(/filename\s*=\s*"?([^";\r\n]+)"?/i);
  return plain ? plain[1].trim() : null;
}

async function openPinnedRequest(
  rawUrl: string,
  method: 'GET' | 'HEAD',
  headers: Record<string, string>,
  parsePublicHttpUrl: (raw: string) => URL,
  resolveSafeTarget: SafeTargetResolver,
  timeoutMs: number,
  maxRedirects: number,
  signal?: AbortSignal,
): Promise<{ res: http.IncomingMessage; finalUrl: string }> {
  let current = rawUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const parsed = parsePublicHttpUrl(current);
    const { address, family } = await resolveSafeTarget(parsed);
    const isHttps = parsed.protocol === 'https:';
    const mod = isHttps ? https : http;

    const reqHeaders: Record<string, string> = {
      'User-Agent': 'PowerFast-ParallelEngine/1.1',
      Accept: '*/*',
      Host: parsed.host,
      ...headers,
    };

    const res = await new Promise<http.IncomingMessage>((resolve, reject) => {
      const req = mod.request(
        {
          hostname: address,
          port: parsed.port ? Number(parsed.port) : isHttps ? 443 : 80,
          path: `${parsed.pathname}${parsed.search}`,
          method,
          family,
          headers: reqHeaders,
          servername: isHttps ? parsed.hostname : undefined,
          timeout: timeoutMs,
        },
        (response) => resolve(response),
      );
      const onAbort = () => {
        req.destroy(new Error('Download aborted.'));
      };
      if (signal) {
        if (signal.aborted) {
          req.destroy(new Error('Download aborted.'));
          return;
        }
        signal.addEventListener('abort', onAbort, { once: true });
        req.once('close', () => signal.removeEventListener('abort', onAbort));
      }
      req.once('timeout', () => req.destroy(new Error('Upstream connection timed out.')));
      req.once('error', reject);
      req.end();
    });

    if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
      res.resume();
      const nextUrl = new URL(res.headers.location, current).toString();
      current = nextUrl;
      continue;
    }

    return { res, finalUrl: current };
  }
  throw new Error('Too many redirects.');
}

async function probeRangeSupport(opts: ParallelDownloadOptions): Promise<ProbeMeta> {
  const { res, finalUrl } = await openPinnedRequest(
    opts.url,
    'GET',
    { ...(opts.headers ?? {}), Range: 'bytes=0-0' },
    opts.parsePublicHttpUrl,
    opts.resolveSafeTarget,
    opts.partTimeoutMs ?? 15_000,
    opts.maxRedirects ?? 5,
    opts.signal,
  );

  const status = res.statusCode ?? 0;
  const contentRange = typeof res.headers['content-range'] === 'string' ? res.headers['content-range'] : '';
  const crMatch = contentRange.match(/bytes\s+\d+-\d+\/(\d+)/i);
  const clHeader = typeof res.headers['content-length'] === 'string' ? Number(res.headers['content-length']) : NaN;
  const acceptRangesHeader = String(res.headers['accept-ranges'] ?? '').toLowerCase();

  let contentLength: number | null = null;
  let acceptRanges = false;
  if (status === 206 && crMatch) {
    contentLength = Number(crMatch[1]);
    acceptRanges = true;
  } else if (Number.isFinite(clHeader) && clHeader > 0 && status !== 206) {
    contentLength = clHeader;
    acceptRanges = acceptRangesHeader.includes('bytes');
  }

  // Drain tiny probe response immediately
  res.resume();

  return {
    finalUrl,
    status,
    contentLength,
    acceptRanges,
    contentType: String(res.headers['content-type'] ?? 'application/octet-stream'),
    contentDisposition: typeof res.headers['content-disposition'] === 'string' ? res.headers['content-disposition'] : null,
    etag: typeof res.headers.etag === 'string' ? res.headers.etag : null,
  };
}

export async function runParallelRangeDownload(opts: ParallelDownloadOptions): Promise<ParallelDownloadResult> {
  const startTime = Date.now();
  const partsRequested = Math.max(1, Math.min(16, Math.floor(opts.parts || 1)));
  const workDir = path.join(os.tmpdir(), `powerfast-seg-${crypto.randomUUID()}`);
  await fs.mkdir(workDir, { recursive: true, mode: 0o700 });
  const tempFilePath = path.join(workDir, 'assembled.bin');

  try {
    const probe = await probeRangeSupport(opts);
    if (probe.status >= 400 || probe.status === 0) {
      throw new Error(`Upstream returned HTTP ${probe.status || 'error'}.`);
    }
    if (probe.contentLength !== null && probe.contentLength > opts.maxBytes) {
      throw new Error(`File exceeds maximum allowed proxy size (${Math.round(opts.maxBytes / (1024 * 1024))} MiB).`);
    }

    const canParallel =
      probe.acceptRanges &&
      probe.contentLength !== null &&
      probe.contentLength >= 64 * 1024 && // Worth splitting >= 64 KiB
      partsRequested > 1;

    if (!canParallel) {
      // Single-stream disk download fallback
      const { res } = await openPinnedRequest(
        probe.finalUrl,
        'GET',
        opts.headers ?? {},
        opts.parsePublicHttpUrl,
        opts.resolveSafeTarget,
        opts.partTimeoutMs ?? 30_000,
        opts.maxRedirects ?? 5,
        opts.signal,
      );
      if ((res.statusCode ?? 0) >= 400) {
        res.resume();
        throw new Error(`Upstream returned HTTP ${res.statusCode}.`);
      }
      const fh = await fs.open(tempFilePath, 'w', 0o600);
      let written = 0;
      try {
        for await (const chunk of res) {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          written += buf.length;
          if (written > opts.maxBytes) {
            throw new Error(`File exceeded max size (${Math.round(opts.maxBytes / (1024 * 1024))} MiB).`);
          }
          await fh.write(buf);
        }
      } finally {
        await fh.close();
      }
      const durationMs = Math.max(1, Date.now() - startTime);
      return {
        tempFilePath,
        workDir,
        totalBytes: written,
        partsRequested,
        partsUsed: 1,
        parallelUsed: false,
        contentType: String(res.headers['content-type'] ?? probe.contentType),
        fileName: parseFilenameFromDisposition(
          typeof res.headers['content-disposition'] === 'string'
            ? res.headers['content-disposition']
            : probe.contentDisposition,
        ),
        etag: probe.etag,
        acceptRanges: probe.acceptRanges,
        durationMs,
        averageSpeedBps: Math.round((written / durationMs) * 1000),
      };
    }

    const totalBytes = probe.contentLength!;
    const effectiveParts = Math.min(partsRequested, Math.max(1, Math.floor(totalBytes / (32 * 1024))));
    const chunkSize = Math.ceil(totalBytes / effectiveParts);

    // Pre-allocate target file and write each byte range directly at its exact offset
    const fh = await fs.open(tempFilePath, 'w+', 0o600);
    try {
      await fh.truncate(totalBytes);

      const downloadPart = async (partIndex: number): Promise<void> => {
        const start = partIndex * chunkSize;
        const end = Math.min(totalBytes - 1, start + chunkSize - 1);
        if (start > end) return;

        let lastErr: unknown;
        for (let attempt = 0; attempt < 3; attempt++) {
          if (opts.signal?.aborted) throw new Error('Download aborted.');
          try {
            const { res } = await openPinnedRequest(
              probe.finalUrl,
              'GET',
              { ...(opts.headers ?? {}), Range: `bytes=${start}-${end}` },
              opts.parsePublicHttpUrl,
              opts.resolveSafeTarget,
              opts.partTimeoutMs ?? 30_000,
              opts.maxRedirects ?? 5,
              opts.signal,
            );
            if (res.statusCode !== 206) {
              res.resume();
              throw new Error(`Part ${partIndex + 1} expected HTTP 206 but got ${res.statusCode}.`);
            }
            let offset = start;
            for await (const chunk of res) {
              const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
              if (offset + buf.length > end + 1) {
                throw new Error(`Part ${partIndex + 1} overflowed assigned byte range.`);
              }
              await fh.write(buf, 0, buf.length, offset);
              offset += buf.length;
            }
            if (offset !== end + 1) {
              throw new Error(`Part ${partIndex + 1} ended early (${offset - start}/${end - start + 1} bytes).`);
            }
            return;
          } catch (err) {
            lastErr = err;
            await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
          }
        }
        throw lastErr instanceof Error ? lastErr : new Error(`Part ${partIndex + 1} failed.`);
      };

      await Promise.all(Array.from({ length: effectiveParts }, (_, idx) => downloadPart(idx)));
    } finally {
      await fh.close();
    }

    const durationMs = Math.max(1, Date.now() - startTime);
    return {
      tempFilePath,
      workDir,
      totalBytes,
      partsRequested,
      partsUsed: effectiveParts,
      parallelUsed: effectiveParts > 1,
      contentType: probe.contentType,
      fileName: parseFilenameFromDisposition(probe.contentDisposition),
      etag: probe.etag,
      acceptRanges: true,
      durationMs,
      averageSpeedBps: Math.round((totalBytes / durationMs) * 1000),
    };
  } catch (err) {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
    throw err;
  }
}

export async function cleanupParallelWorkspace(workDir: string): Promise<void> {
  await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
}
