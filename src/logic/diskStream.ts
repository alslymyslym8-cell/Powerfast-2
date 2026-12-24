// True disk streaming via OPFS (Origin Private File System) and FileSystemWritableFileStream, with IndexedDB chunk fallback.
import {
  idbDelete,
  idbDeletePrefix,
  idbGet,
  idbPut,
  PartialDownloadMeta,
  STORES,
  StoredFilePreviewMeta,
} from './storageDb';

export function isOpfsSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.storage?.getDirectory === 'function';
}

export function isWritableFilePickerSupported(): boolean {
  return typeof window !== 'undefined' && typeof (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker === 'function';
}

async function getOpfsSubdir(name: string): Promise<FileSystemDirectoryHandle | null> {
  if (!isOpfsSupported()) return null;
  try {
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle(name, { create: true });
  } catch {
    return null;
  }
}

export interface PersistentChunkWriter {
  kind: 'opfs' | 'idb';
  storageKey: string;
  write(chunk: Uint8Array): Promise<void>;
  getBytesWritten(): number;
  getChunkCount(): number;
  close(): Promise<void>;
  readBlob(mimeType: string): Promise<Blob>;
  abortAndKeep(): Promise<void>;
  cleanup(): Promise<void>;
}

/**
 * Opens an appendable persistent writer backed by OPFS when supported,
 * falling back to IndexedDB chunk records so downloads never live solely in React RAM.
 */
export async function openPersistentWriter(
  storageKey: string,
  opts: { append?: boolean; initialBytes?: number; initialChunkCount?: number } = {},
): Promise<PersistentChunkWriter> {
  const safeKey = storageKey.replace(/[^a-zA-Z0-9._-]/g, '_');
  const opfsDir = await getOpfsSubdir('pf_partials');

  if (opfsDir) {
    try {
      const handle = await opfsDir.getFileHandle(safeKey, { create: true });
      const existingFile = opts.append ? await handle.getFile() : null;
      const startOffset = opts.append && existingFile ? existingFile.size : 0;
      const writable = await handle.createWritable({ keepExistingData: Boolean(opts.append) });
      if (opts.append && startOffset > 0) {
        await writable.seek(startOffset);
      }
      let written = startOffset;
      let count = opts.initialChunkCount ?? 0;

      return {
        kind: 'opfs',
        storageKey: safeKey,
        async write(chunk: Uint8Array) {
          const copy = new Uint8Array(chunk.byteLength);
          copy.set(chunk);
          await writable.write(copy);
          written += copy.byteLength;
          count += 1;
        },
        getBytesWritten: () => written,
        getChunkCount: () => count,
        async close() {
          await writable.close();
        },
        async readBlob(mimeType: string) {
          const f = await handle.getFile();
          return new Blob([f], { type: mimeType || 'application/octet-stream' });
        },
        async abortAndKeep() {
          try {
            await writable.close();
          } catch {
            // ignore close errors on abort
          }
        },
        async cleanup() {
          try {
            await writable.close();
          } catch {
            // ignore
          }
          try {
            await opfsDir.removeEntry(safeKey);
          } catch {
            // ignore missing entry
          }
        },
      };
    } catch {
      // Fallback to IndexedDB below
    }
  }

  // IndexedDB chunk fallback
  if (!opts.append) {
    await idbDeletePrefix(STORES.CHUNKS, `${safeKey}:`);
  }
  let written = opts.append ? (opts.initialBytes ?? 0) : 0;
  let count = opts.append ? (opts.initialChunkCount ?? 0) : 0;

  return {
    kind: 'idb',
    storageKey: safeKey,
    async write(chunk: Uint8Array) {
      const copy = new Uint8Array(chunk.byteLength);
      copy.set(chunk);
      await idbPut(STORES.CHUNKS, `${safeKey}:${String(count).padStart(7, '0')}`, copy);
      written += copy.byteLength;
      count += 1;
    },
    getBytesWritten: () => written,
    getChunkCount: () => count,
    async close() {
      // nothing to flush for IndexedDB puts
    },
    async readBlob(mimeType: string) {
      const parts: ArrayBuffer[] = [];
      for (let i = 0; i < count; i++) {
        const part = await idbGet<Uint8Array>(STORES.CHUNKS, `${safeKey}:${String(i).padStart(7, '0')}`);
        if (part) {
          const copy = new ArrayBuffer(part.byteLength);
          new Uint8Array(copy).set(part);
          parts.push(copy);
        }
      }
      return new Blob(parts, { type: mimeType || 'application/octet-stream' });
    },
    async abortAndKeep() {
      // chunks already persisted individually
    },
    async cleanup() {
      await idbDeletePrefix(STORES.CHUNKS, `${safeKey}:`);
    },
  };
}

export async function readPersistentPartialSize(meta: PartialDownloadMeta): Promise<number> {
  if (meta.storageKind === 'opfs') {
    const opfsDir = await getOpfsSubdir('pf_partials');
    if (!opfsDir) return 0;
    try {
      const handle = await opfsDir.getFileHandle(meta.storageKey);
      const file = await handle.getFile();
      return file.size;
    } catch {
      return 0;
    }
  }
  return meta.receivedBytes;
}

export async function deletePersistentPartial(meta: PartialDownloadMeta): Promise<void> {
  await idbDelete(STORES.PARTIALS, String(meta.id));
  if (meta.storageKind === 'opfs') {
    const opfsDir = await getOpfsSubdir('pf_partials');
    if (opfsDir) {
      try {
        await opfsDir.removeEntry(meta.storageKey);
      } catch {
        // ignore
      }
    }
  } else {
    await idbDeletePrefix(STORES.CHUNKS, `${meta.storageKey}:`);
  }
}

export async function storeCompletedPreviewFile(
  downloadId: number,
  fileName: string,
  mimeType: string,
  blob: Blob,
  maxPreviewBytes = 40 * 1024 * 1024,
): Promise<StoredFilePreviewMeta | null> {
  if (blob.size > maxPreviewBytes) return null;
  const safeKey = `preview_${downloadId}`;
  const opfsDir = await getOpfsSubdir('pf_previews');
  if (opfsDir) {
    try {
      const handle = await opfsDir.getFileHandle(safeKey, { create: true });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      const meta: StoredFilePreviewMeta = {
        downloadId,
        fileName,
        mimeType,
        sizeBytes: blob.size,
        storageKind: 'opfs',
        storageKey: safeKey,
        savedAt: Date.now(),
      };
      await idbPut(STORES.FILES, String(downloadId), meta);
      return meta;
    } catch {
      // fallback to IDB
    }
  }

  try {
    await idbPut(STORES.CHUNKS, `file:${safeKey}`, blob);
    const meta: StoredFilePreviewMeta = {
      downloadId,
      fileName,
      mimeType,
      sizeBytes: blob.size,
      storageKind: 'idb',
      storageKey: safeKey,
      savedAt: Date.now(),
    };
    await idbPut(STORES.FILES, String(downloadId), meta);
    return meta;
  } catch {
    return null;
  }
}

export async function loadPreviewFileBlob(downloadId: number): Promise<{ blob: Blob; meta: StoredFilePreviewMeta } | null> {
  const meta = await idbGet<StoredFilePreviewMeta>(STORES.FILES, String(downloadId));
  if (!meta) return null;
  if (meta.storageKind === 'opfs') {
    const opfsDir = await getOpfsSubdir('pf_previews');
    if (!opfsDir) return null;
    try {
      const handle = await opfsDir.getFileHandle(meta.storageKey);
      const file = await handle.getFile();
      return { blob: new Blob([file], { type: meta.mimeType || file.type || 'application/octet-stream' }), meta };
    } catch {
      return null;
    }
  }
  const blob = await idbGet<Blob>(STORES.CHUNKS, `file:${meta.storageKey}`);
  if (!blob) return null;
  return { blob, meta };
}

export async function writeStreamSegmentChunk(streamId: string, partIndex: number, data: Uint8Array): Promise<'opfs' | 'idb'> {
  const safeDirName = `stream_${streamId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  const segName = `seg_${String(partIndex).padStart(5, '0')}`;
  const dir = await getOpfsSubdir(safeDirName);
  if (dir) {
    try {
      const handle = await dir.getFileHandle(segName, { create: true });
      const writable = await handle.createWritable();
      const copy = new Uint8Array(data.byteLength);
      copy.set(data);
      await writable.write(copy);
      await writable.close();
      return 'opfs';
    } catch {
      // fallback
    }
  }
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  await idbPut(STORES.CHUNKS, `seg:${streamId}:${segName}`, copy);
  return 'idb';
}

export async function readStreamSegmentChunk(streamId: string, partIndex: number, kind: 'opfs' | 'idb'): Promise<Blob | null> {
  const safeDirName = `stream_${streamId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  const segName = `seg_${String(partIndex).padStart(5, '0')}`;
  if (kind === 'opfs') {
    const dir = await getOpfsSubdir(safeDirName);
    if (!dir) return null;
    try {
      const handle = await dir.getFileHandle(segName);
      return await handle.getFile();
    } catch {
      return null;
    }
  }
  const data = await idbGet<Uint8Array>(STORES.CHUNKS, `seg:${streamId}:${segName}`);
  if (!data) return null;
  const copy = new ArrayBuffer(data.byteLength);
  new Uint8Array(copy).set(data);
  return new Blob([copy]);
}

export async function cleanupStreamSegments(streamId: string): Promise<void> {
  const safeDirName = `stream_${streamId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  if (isOpfsSupported()) {
    try {
      const root = await navigator.storage.getDirectory();
      await root.removeEntry(safeDirName, { recursive: true });
    } catch {
      // ignore missing
    }
  }
  await idbDeletePrefix(STORES.CHUNKS, `seg:${streamId}:`);
}

export async function saveDirectWithWritablePicker(suggestedName: string): Promise<FileSystemWritableFileStream | null> {
  if (!isWritableFilePickerSupported()) return null;
  try {
    const picker = (window as unknown as {
      showSaveFilePicker: (opts?: { suggestedName?: string }) => Promise<FileSystemFileHandle>;
    }).showSaveFilePicker;
    const handle = await picker({ suggestedName });
    return await handle.createWritable();
  } catch {
    return null;
  }
}
