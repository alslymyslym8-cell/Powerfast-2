import { zipSync } from 'fflate';
import { sanitizeLocalFileName, saveBlobToTarget } from './saveTarget';
import { extractFileNameFromUrl, isHttpUrl } from './format';

export interface ZipEntryInput {
  url: string;
  fileName?: string;
}

export interface ZipProgress {
  done: number;
  total: number;
  bytes: number;
  currentName: string;
}

export interface ZipResult {
  archiveName: string;
  addedCount: number;
  failed: Array<{ url: string; reason: string }>;
  totalBytes: number;
  savedMethod: 'folder' | 'browser';
  folderName: string | null;
}

const MAX_ZIP_FILES = 30;
const MAX_ZIP_TOTAL_BYTES = 150 * 1024 * 1024; // 150 MiB browser memory safety cap

function dedupeZipName(rawName: string, used: Set<string>): string {
  const safe = sanitizeLocalFileName(rawName, 'file');
  if (!used.has(safe.toLowerCase())) {
    used.add(safe.toLowerCase());
    return safe;
  }
  const dot = safe.lastIndexOf('.');
  const stem = dot > 0 ? safe.slice(0, dot) : safe;
  const ext = dot > 0 ? safe.slice(dot) : '';
  let idx = 2;
  while (idx < 999) {
    const candidate = `${stem} (${idx})${ext}`;
    if (!used.has(candidate.toLowerCase())) {
      used.add(candidate.toLowerCase());
      return candidate;
    }
    idx++;
  }
  const fallback = `${stem}-${Date.now()}${ext}`;
  used.add(fallback.toLowerCase());
  return fallback;
}

export async function downloadAndExportZip(
  entries: ZipEntryInput[],
  archiveName: string,
  options?: {
    signal?: AbortSignal;
    onProgress?: (p: ZipProgress) => void;
  },
): Promise<ZipResult> {
  const cleanEntries = entries
    .filter((e) => isHttpUrl(e.url))
    .slice(0, MAX_ZIP_FILES);

  if (cleanEntries.length === 0) {
    throw new Error('No valid public http/https URLs to archive.');
  }

  const zipFiles: Record<string, Uint8Array> = {};
  const usedNames = new Set<string>();
  const failed: Array<{ url: string; reason: string }> = [];
  let totalBytes = 0;
  let addedCount = 0;

  for (let i = 0; i < cleanEntries.length; i++) {
    if (options?.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const item = cleanEntries[i];
    const desiredName = item.fileName?.trim() || extractFileNameFromUrl(item.url) || `file-${i + 1}`;
    options?.onProgress?.({
      done: i,
      total: cleanEntries.length,
      bytes: totalBytes,
      currentName: desiredName,
    });

    try {
      const qs = new URLSearchParams({ url: item.url, filename: desiredName });
      const res = await fetch(`/api/download?${qs.toString()}`, { signal: options?.signal });
      if (!res.ok) {
        let msg = `HTTP ${res.status}`;
        try {
          const j = (await res.json()) as { error?: string };
          if (j.error) msg = j.error;
        } catch {
          // ignore
        }
        failed.push({ url: item.url, reason: msg });
        continue;
      }

      const buf = new Uint8Array(await res.arrayBuffer());
      if (totalBytes + buf.byteLength > MAX_ZIP_TOTAL_BYTES) {
        failed.push({ url: item.url, reason: 'Archive size cap (150 MB) reached.' });
        break;
      }

      const entryName = dedupeZipName(desiredName, usedNames);
      // level: 0 stores binary media/PDFs quickly without burning mobile CPU
      zipFiles[entryName] = buf;
      totalBytes += buf.byteLength;
      addedCount += 1;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      failed.push({
        url: item.url,
        reason: err instanceof Error ? err.message : 'Network error',
      });
    }
  }

  if (addedCount === 0) {
    throw new Error(failed[0]?.reason || 'Could not download any of the selected files.');
  }

  options?.onProgress?.({
    done: cleanEntries.length,
    total: cleanEntries.length,
    bytes: totalBytes,
    currentName: archiveName,
  });

  const zipped = zipSync(zipFiles, { level: 0 });
  const copy = new Uint8Array(zipped.byteLength);
  copy.set(zipped);
  const blob = new Blob([copy], { type: 'application/zip' });
  const safeArchive = sanitizeLocalFileName(archiveName.endsWith('.zip') ? archiveName : `${archiveName}.zip`, 'powerfast-batch.zip');
  const saved = await saveBlobToTarget(blob, safeArchive);

  return {
    archiveName: safeArchive,
    addedCount,
    failed,
    totalBytes,
    savedMethod: saved.method,
    folderName: saved.folderName,
  };
}
