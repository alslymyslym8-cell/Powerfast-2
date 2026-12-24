// File System Access API helper for saving real downloads/ZIPs/merged streams
// directly into a user-chosen local folder with graceful browser-download fallback.

interface WritableLike {
  write: (data: Blob) => Promise<void>;
  close: () => Promise<void>;
}

interface FileHandleLike {
  createWritable: () => Promise<WritableLike>;
}

interface DirectoryHandleLike {
  name: string;
  getFileHandle: (name: string, opts?: { create?: boolean }) => Promise<FileHandleLike>;
  queryPermission?: (opts: { mode: 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (opts: { mode: 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
}

type WindowWithPicker = Window & {
  showDirectoryPicker?: (opts?: { mode?: 'readwrite'; id?: string }) => Promise<DirectoryHandleLike>;
};

let activeDirectoryHandle: DirectoryHandleLike | null = null;
const listeners = new Set<(folderName: string | null) => void>();

function notify() {
  const name = activeDirectoryHandle ? activeDirectoryHandle.name : null;
  listeners.forEach((cb) => cb(name));
}

export function subscribeSaveFolder(cb: (folderName: string | null) => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function isFolderPickerSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof (window as WindowWithPicker).showDirectoryPicker === 'function';
}

export function getSelectedFolderName(): string | null {
  return activeDirectoryHandle ? activeDirectoryHandle.name : null;
}

export function clearSelectedFolder(): void {
  activeDirectoryHandle = null;
  notify();
}

export function sanitizeLocalFileName(raw: string, fallback = 'download'): string {
  const cleaned = raw
    .replace(/[\\/:*?"<>|\u0000-\u001F]+/g, '_')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

export async function pickSaveFolder(): Promise<{ ok: boolean; folderName: string | null; reason?: string }> {
  if (!isFolderPickerSupported()) {
    return { ok: false, folderName: null, reason: 'UNSUPPORTED' };
  }
  try {
    const picker = (window as WindowWithPicker).showDirectoryPicker!;
    const handle = await picker({ mode: 'readwrite', id: 'powerfast-downloads' });
    activeDirectoryHandle = handle;
    notify();
    return { ok: true, folderName: handle.name };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, folderName: getSelectedFolderName(), reason: 'CANCELLED' };
    }
    return { ok: false, folderName: getSelectedFolderName(), reason: 'DENIED' };
  }
}

export function triggerBrowserSave(blob: Blob, fileName: string): void {
  const safeName = sanitizeLocalFileName(fileName, 'download');
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
}

/**
 * Saves a Blob directly into the chosen local folder when supported and permitted,
 * otherwise falls back transparently to standard browser download.
 */
export async function saveBlobToTarget(
  blob: Blob,
  fileName: string,
): Promise<{ method: 'folder' | 'browser'; folderName: string | null }> {
  const safeName = sanitizeLocalFileName(fileName, 'download');
  const dir = activeDirectoryHandle;
  if (dir) {
    try {
      let permitted = true;
      if (typeof dir.queryPermission === 'function') {
        const current = await dir.queryPermission({ mode: 'readwrite' });
        if (current !== 'granted' && typeof dir.requestPermission === 'function') {
          const requested = await dir.requestPermission({ mode: 'readwrite' });
          permitted = requested === 'granted';
        } else {
          permitted = current === 'granted';
        }
      }
      if (permitted) {
        const fileHandle = await dir.getFileHandle(safeName, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(blob);
        await writable.close();
        return { method: 'folder', folderName: dir.name };
      }
    } catch {
      // Permission revoked or handle invalidated — gracefully fall back
    }
  }
  triggerBrowserSave(blob, safeName);
  return { method: 'browser', folderName: null };
}
