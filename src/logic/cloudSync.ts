import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  BookmarkNode,
  DownloadItem,
  PageWatch,
  SitePermission,
  WatchIntervalMinutes,
  XraySnapshot,
} from '../types/models';

const SCHEMA_VERSION = 1;
const ID_SAFE_RE = /[^a-zA-Z0-9_-]/g;

export function toSafeDocId(raw: string): string {
  const cleaned = raw.replace(ID_SAFE_RE, '_').replace(/_+/g, '_').slice(0, 128);
  return cleaned.length > 0 ? cleaned : `doc_${Date.now()}`;
}

export function deterministicDocId(prefix: string, input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c * 31;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return toSafeDocId(`${prefix}_${h1.toString(16)}_${h2.toString(16)}`);
}

function clampStr(v: string | null | undefined, max: number, fallback = ''): string {
  const s = (v ?? fallback).trim();
  return s.length > max ? s.slice(0, max) : s;
}

function clampInt(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, Math.round(v)));
}

function validInterval(m: number): WatchIntervalMinutes {
  if (m === 15 || m === 60 || m === 360 || m === 1440) return m;
  return 60;
}

export interface SyncSummaryData {
  schemaVersion: number;
  queueCount: number;
  bookmarksCount: number;
  siteRulesCount: number;
  watchesCount: number;
  snapshotsCount: number;
  updatedAtMillis: number | null;
}

export interface CloudQueueMetaItem {
  id: string;
  url: string;
  fileName: string;
  state: string;
  mimeType: string;
  checksum: string;
}

export interface CloudPullResult {
  summary: SyncSummaryData | null;
  bookmarks: Array<{ id: string; title: string; url: string; isFolder: boolean }>;
  siteRules: Array<{ site: string; javascript: boolean; images: boolean; adblock: boolean; desktopMode: boolean }>;
  queueMeta: CloudQueueMetaItem[];
  pageWatches: Array<{ id: string; url: string; title: string; intervalMinutes: WatchIntervalMinutes; enabled: boolean; lastResourceCount: number }>;
  xraySnapshots: Array<{ url: string; title: string; httpStatus: number; resourceCount: number; scannedAtMillis: number }>;
}

export interface LocalSyncPayload {
  downloads: DownloadItem[];
  bookmarks: BookmarkNode[];
  sitePermissions: SitePermission[];
  pageWatches: PageWatch[];
  xraySnapshots: Record<string, XraySnapshot>;
}

async function upsertOwnedDoc(
  path: string,
  createData: Record<string, unknown>,
  updateData: Record<string, unknown>,
): Promise<void> {
  const ref = doc(db, path);
  let exists = false;
  try {
    const snap = await getDoc(ref);
    exists = snap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
  try {
    if (exists) {
      await updateDoc(ref, { ...updateData, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, { ...createData, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    }
  } catch (err) {
    handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function ensureUserProfile(user: User): Promise<void> {
  const uid = user.uid;
  const path = `users/${uid}/profile/main`;
  const displayName = clampStr(user.displayName, 120, 'PowerFast User');
  const email = clampStr(user.email, 254, '');
  await upsertOwnedDoc(
    path,
    { ownerId: uid, displayName, email },
    { displayName, email },
  );
}

export async function fetchSyncSummary(user: User): Promise<SyncSummaryData | null> {
  const path = `users/${user.uid}/sync/state`;
  try {
    const snap = await getDoc(doc(db, path));
    if (!snap.exists()) return null;
    const d = snap.data() as Record<string, unknown>;
    const ts = d.updatedAt as { toMillis?: () => number } | undefined;
    return {
      schemaVersion: typeof d.schemaVersion === 'number' ? d.schemaVersion : SCHEMA_VERSION,
      queueCount: typeof d.queueCount === 'number' ? d.queueCount : 0,
      bookmarksCount: typeof d.bookmarksCount === 'number' ? d.bookmarksCount : 0,
      siteRulesCount: typeof d.siteRulesCount === 'number' ? d.siteRulesCount : 0,
      watchesCount: typeof d.watchesCount === 'number' ? d.watchesCount : 0,
      snapshotsCount: typeof d.snapshotsCount === 'number' ? d.snapshotsCount : 0,
      updatedAtMillis: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

// Push compact, secret-free metadata (never cookies, headers, tokens, or file bytes).
export async function pushCloudSync(user: User, local: LocalSyncPayload): Promise<SyncSummaryData> {
  const uid = user.uid;
  await ensureUserProfile(user);

  const safeQueue = local.downloads
    .filter((d) => /^https?:\/\//i.test(d.url))
    .slice(0, 100);
  const safeBookmarks = local.bookmarks.slice(0, 100);
  const safeSiteRules = local.sitePermissions.filter((r) => r.site.trim().length > 0).slice(0, 100);
  const safeWatches = local.pageWatches.filter((w) => /^https?:\/\//i.test(w.url)).slice(0, 50);
  const safeSnapshots = Object.values(local.xraySnapshots)
    .filter((s) => /^https?:\/\//i.test(s.url))
    .slice(0, 50);

  for (const item of safeQueue) {
    const id = deterministicDocId('dl', item.url);
    const path = `users/${uid}/queueMeta/${id}`;
    const fields = {
      url: clampStr(item.url, 2048),
      fileName: clampStr(item.fileName || 'download', 255, 'download'),
      state: clampStr(item.state, 40, 'QUEUED'),
      mimeType: clampStr(item.mimeType ?? '', 120),
      checksum: clampStr(item.checksum ?? '', 160),
    };
    await upsertOwnedDoc(path, { ownerId: uid, ...fields }, fields);
  }

  for (const bm of safeBookmarks) {
    const id = toSafeDocId(bm.id);
    const path = `users/${uid}/bookmarks/${id}`;
    const fields = {
      title: clampStr(bm.title, 200),
      url: clampStr(bm.url ?? '', 2048),
      isFolder: Boolean(bm.isFolder),
    };
    await upsertOwnedDoc(path, { ownerId: uid, ...fields }, fields);
  }

  for (const rule of safeSiteRules) {
    const id = deterministicDocId('site', rule.site.toLowerCase());
    const path = `users/${uid}/siteRules/${id}`;
    const fields = {
      site: clampStr(rule.site.toLowerCase(), 253),
      javascript: Boolean(rule.javascript),
      images: Boolean(rule.images),
      adblock: Boolean(rule.adblock),
      desktopMode: Boolean(rule.desktopMode),
    };
    await upsertOwnedDoc(path, { ownerId: uid, ...fields }, fields);
  }

  for (const watch of safeWatches) {
    const id = toSafeDocId(watch.id);
    const path = `users/${uid}/pageWatches/${id}`;
    const fields = {
      url: clampStr(watch.url, 2048),
      title: clampStr(watch.title, 200),
      intervalMinutes: validInterval(watch.intervalMinutes),
      enabled: Boolean(watch.enabled),
      lastResourceCount: clampInt(watch.lastResourceUrls.length, 0, 5000),
    };
    await upsertOwnedDoc(path, { ownerId: uid, ...fields }, fields);
  }

  for (const snap of safeSnapshots) {
    const id = deterministicDocId('xray', snap.url);
    const path = `users/${uid}/xraySnapshots/${id}`;
    const fields = {
      url: clampStr(snap.url, 2048),
      title: clampStr(snap.title, 200),
      httpStatus: clampInt(snap.httpStatus, 0, 599),
      resourceCount: clampInt(snap.resourceUrls.length, 0, 5000),
      scannedAtMillis: clampInt(snap.scannedAtMillis, 0, Number.MAX_SAFE_INTEGER),
    };
    await upsertOwnedDoc(path, { ownerId: uid, ...fields }, fields);
  }

  const summaryFields = {
    schemaVersion: SCHEMA_VERSION,
    queueCount: safeQueue.length,
    bookmarksCount: safeBookmarks.length,
    siteRulesCount: safeSiteRules.length,
    watchesCount: safeWatches.length,
    snapshotsCount: safeSnapshots.length,
  };
  await upsertOwnedDoc(
    `users/${uid}/sync/state`,
    { ownerId: uid, ...summaryFields },
    summaryFields,
  );

  return { ...summaryFields, updatedAtMillis: Date.now() };
}

export async function pushHandoffUrl(
  user: User,
  input: { url: string; fileName?: string; mimeType?: string },
): Promise<CloudQueueMetaItem> {
  const uid = user.uid;
  const cleanUrl = clampStr(input.url, 2048);
  const derivedName = (() => {
    if (input.fileName?.trim()) return clampStr(input.fileName.trim(), 255);
    try {
      const u = new URL(cleanUrl);
      const last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || 'download');
      return clampStr(last, 255, 'download');
    } catch {
      return 'download';
    }
  })();
  const id = deterministicDocId('handoff', cleanUrl);
  const path = `users/${uid}/queueMeta/${id}`;
  const fields = {
    url: cleanUrl,
    fileName: derivedName,
    state: 'QUEUED',
    mimeType: clampStr(input.mimeType ?? '', 120),
    checksum: '',
  };
  await upsertOwnedDoc(path, { ownerId: uid, ...fields }, fields);
  return { id, ...fields };
}

export async function removeCloudQueueItem(user: User, docId: string): Promise<void> {
  const safeId = toSafeDocId(docId);
  const path = `users/${user.uid}/queueMeta/${safeId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function pullCloudSync(user: User): Promise<CloudPullResult> {
  const uid = user.uid;
  const summary = await fetchSyncSummary(user);

  const listOwned = async (subcollection: string, maxItems: number): Promise<Array<{ id: string } & Record<string, unknown>>> => {
    const path = `users/${uid}/${subcollection}`;
    try {
      const q = query(
        collection(db, path),
        where('ownerId', '==', uid),
        limit(maxItems),
      );
      const snap = await getDocs(q);
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  };

  const [bmDocs, ruleDocs, qDocs, watchDocs, snapDocs] = await Promise.all([
    listOwned('bookmarks', 500),
    listOwned('siteRules', 500),
    listOwned('queueMeta', 500),
    listOwned('pageWatches', 200),
    listOwned('xraySnapshots', 200),
  ]);

  return {
    summary,
    bookmarks: bmDocs.map((d) => ({
      id: String(d.id),
      title: String(d.title ?? ''),
      url: String(d.url ?? ''),
      isFolder: Boolean(d.isFolder),
    })),
    siteRules: ruleDocs.map((d) => ({
      site: String(d.site ?? ''),
      javascript: Boolean(d.javascript),
      images: Boolean(d.images),
      adblock: Boolean(d.adblock),
      desktopMode: Boolean(d.desktopMode),
    })),
    queueMeta: qDocs.map((d) => ({
      id: String(d.id),
      url: String(d.url ?? ''),
      fileName: String(d.fileName ?? 'download'),
      state: String(d.state ?? 'QUEUED'),
      mimeType: String(d.mimeType ?? ''),
      checksum: String(d.checksum ?? ''),
    })),
    pageWatches: watchDocs.map((d) => ({
      id: String(d.id),
      url: String(d.url ?? ''),
      title: String(d.title ?? ''),
      intervalMinutes: validInterval(Number(d.intervalMinutes ?? 60)),
      enabled: Boolean(d.enabled),
      lastResourceCount: clampInt(Number(d.lastResourceCount ?? 0), 0, 5000),
    })),
    xraySnapshots: snapDocs.map((d) => ({
      url: String(d.url ?? ''),
      title: String(d.title ?? ''),
      httpStatus: clampInt(Number(d.httpStatus ?? 0), 0, 599),
      resourceCount: clampInt(Number(d.resourceCount ?? 0), 0, 5000),
      scannedAtMillis: clampInt(Number(d.scannedAtMillis ?? 0), 0, Number.MAX_SAFE_INTEGER),
    })),
  };
}

export function subscribeQueueMeta(
  user: User,
  onItems: (items: CloudQueueMetaItem[]) => void,
  onError: (err: unknown) => void,
): Unsubscribe {
  const path = `users/${user.uid}/queueMeta`;
  const q = query(
    collection(db, path),
    where('ownerId', '==', user.uid),
    limit(100),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        return {
          id: docSnap.id,
          url: String(d.url ?? ''),
          fileName: String(d.fileName ?? 'download'),
          state: String(d.state ?? 'QUEUED'),
          mimeType: String(d.mimeType ?? ''),
          checksum: String(d.checksum ?? ''),
        };
      });
      onItems(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    },
  );
}
