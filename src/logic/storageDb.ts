// IndexedDB persistence layer replacing the 5 MB localStorage JSON blob for state, partial metadata, and verified hash catalog.

const DB_NAME = 'powerfast_db_v1';
const DB_VERSION = 1;

export const STORES = {
  STATE: 'state',
  PARTIALS: 'partials',
  CHUNKS: 'chunks',
  FILES: 'files',
  HASH_CATALOG: 'hash_catalog',
} as const;

export interface PartialDownloadMeta {
  id: number;
  url: string;
  fileName: string;
  mimeType: string;
  receivedBytes: number;
  totalBytes: number | null;
  etag: string | null;
  resumable: boolean;
  storageKind: 'opfs' | 'idb';
  storageKey: string;
  chunkCount: number;
  updatedAt: number;
}

export interface StreamPartialMeta {
  id: string;
  url: string;
  fileName: string;
  totalParts: number;
  completedParts: number;
  bytes: number;
  storageKind: 'opfs' | 'idb';
  updatedAt: number;
}

export interface VerifiedHashEntry {
  key: string; // normalized lowercase hex
  algo: 'md5' | 'sha1' | 'sha256' | 'sha512';
  hex: string;
  fileName: string;
  url: string;
  sizeBytes: number;
  verifiedAt: number;
}

export interface StoredFilePreviewMeta {
  downloadId: number;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storageKind: 'opfs' | 'idb';
  storageKey: string;
  savedAt: number;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

export function openPowerFastDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORES.STATE)) db.createObjectStore(STORES.STATE);
        if (!db.objectStoreNames.contains(STORES.PARTIALS)) db.createObjectStore(STORES.PARTIALS);
        if (!db.objectStoreNames.contains(STORES.CHUNKS)) db.createObjectStore(STORES.CHUNKS);
        if (!db.objectStoreNames.contains(STORES.FILES)) db.createObjectStore(STORES.FILES);
        if (!db.objectStoreNames.contains(STORES.HASH_CATALOG)) db.createObjectStore(STORES.HASH_CATALOG);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export async function idbGet<T>(storeName: string, key: IDBValidKey): Promise<T | null> {
  const db = await openPowerFastDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbPut<T>(storeName: string, key: IDBValidKey, value: T): Promise<boolean> {
  const db = await openPowerFastDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function idbDelete(storeName: string, key: IDBValidKey): Promise<boolean> {
  const db = await openPowerFastDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function idbGetAll<T>(storeName: string): Promise<Array<{ key: string; value: T }>> {
  const db = await openPowerFastDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const out: Array<{ key: string; value: T }> = [];
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          out.push({ key: String(cursor.key), value: cursor.value as T });
          cursor.continue();
        } else {
          resolve(out);
        }
      };
      cursorReq.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function idbDeletePrefix(storeName: string, prefix: string): Promise<void> {
  const db = await openPowerFastDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          if (String(cursor.key).startsWith(prefix)) {
            cursor.delete();
          }
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function idbClearStore(storeName: string): Promise<void> {
  const db = await openPowerFastDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function saveVerifiedHashEntry(entry: VerifiedHashEntry): Promise<boolean> {
  return idbPut(STORES.HASH_CATALOG, entry.key.toLowerCase(), entry);
}

export async function listVerifiedHashes(): Promise<VerifiedHashEntry[]> {
  const rows = await idbGetAll<VerifiedHashEntry>(STORES.HASH_CATALOG);
  return rows.map((r) => r.value).sort((a, b) => b.verifiedAt - a.verifiedAt);
}

export function removeVerifiedHash(hexKey: string): Promise<boolean> {
  return idbDelete(STORES.HASH_CATALOG, hexKey.toLowerCase());
}
