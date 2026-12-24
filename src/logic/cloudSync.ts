import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  BookmarkNode,
  DownloadItem,
  PageWatch,
  SitePermission,
  XraySnapshot,
} from '../types/models';

function safeDocId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 100);
  if (cleaned.length >= 1) return cleaned;
  return `${fallbackPrefix}_${Date.now()}`;
}

async function stableIdFromString(prefix: string, input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', buf);
    const hex = Array.from(new Uint8Array(digest))
      .slice(0, 12)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `${prefix}_${hex}`;
  }
  return safeDocId(`${prefix}_${input}`, prefix);
}

export interface CloudSyncPayload {
  downloads: DownloadItem[];
  bookmarks: BookmarkNode[];
  sitePermissions: SitePermission[];
  pageWatches: PageWatch[];
  xraySnapshots: Record<string, XraySnapshot>;
}

export interface CloudSyncPullResult {
  bookmarks: Array<{ id: string; title: string; url: string; isFolder: boolean }>;
  siteRules: SitePermission[];
  queueMeta: Array<{ url: string; fileName: string; state: string; mimeType: string; checksum: string }>;
  watches: Array<{ url: string; title: string; intervalMinutes: 15 | 60 | 360 | 1440; enabled: boolean; lastResourceCount: number }>;
  snapshots: Array<{ url: string; title: string; httpStatus: number; resourceCount: number; scannedAtMillis: number }>;
  lastSyncedMillis: number | null;
}

export async function ensureUserProfile(): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const path = `users/${user.uid}/profile/main`;
  try {
    const ref = doc(db, 'users', user.uid, 'profile', 'main');
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ownerId: user.uid,
        displayName: (user.displayName || '').slice(0, 120),
        email: (user.email || '').slice(0, 254),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: (user.displayName || '').slice(0, 120),
        email: (user.email || '').slice(0, 254),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function pushCloudSync(payload: CloudSyncPayload): Promise<{
  bookmarks: number;
  siteRules: number;
  queueMeta: number;
  watches: number;
  snapshots: number;
}> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in with Google first.');
  const uid = user.uid;

  await ensureUserProfile();

  const bms = payload.bookmarks.slice(0, 40);
  const rules = payload.sitePermissions.slice(0, 40);
  const queue = payload.downloads.slice(0, 40);
  const watches = payload.pageWatches.slice(0, 25);
  const snaps = Object.values(payload.xraySnapshots).slice(0, 25);

  const batch = writeBatch(db);
  const now = serverTimestamp();

  // Read existing doc IDs briefly? To respect immutable createdAt cleanly on updates, we write doc-by-doc with getDoc check only for summary/batch items.
  const writeIfNewOrUpdate = async (
    colName: string,
    id: string,
    createData: Record<string, unknown>,
    updateData: Record<string, unknown>,
  ) => {
    const ref = doc(db, 'users', uid, colName, id);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      batch.set(ref, { ...createData, ownerId: uid, createdAt: now, updatedAt: now });
    } else {
      batch.update(ref, { ...updateData, updatedAt: now });
    }
  };

  try {
    for (const b of bms) {
      const id = safeDocId(b.id, 'bm');
      const fields = {
        title: (b.title || '').slice(0, 200),
        url: (b.url || '').slice(0, 2048),
        isFolder: Boolean(b.isFolder),
      };
      await writeIfNewOrUpdate('bookmarks', id, fields, fields);
    }

    for (const r of rules) {
      const id = await stableIdFromString('rule', r.site.toLowerCase());
      const fields = {
        site: r.site.slice(0, 253),
        javascript: Boolean(r.javascript),
        images: Boolean(r.images),
        adblock: Boolean(r.adblock),
        desktopMode: Boolean(r.desktopMode),
      };
      await writeIfNewOrUpdate('siteRules', id, fields, fields);
    }

    for (const d of queue) {
      const id = await stableIdFromString('dl', `${d.url}|${d.fileName}`);
      const fields = {
        url: d.url.slice(0, 2048),
        fileName: d.fileName.slice(0, 255),
        state: String(d.state).slice(0, 40),
        mimeType: (d.mimeType || '').slice(0, 120),
        checksum: (d.checksum || '').slice(0, 160),
      };
      await writeIfNewOrUpdate('queueMeta', id, fields, fields);
    }

    for (const w of watches) {
      const id = await stableIdFromString('watch', w.url);
      const validInterval = [15, 60, 360, 1440].includes(w.intervalMinutes) ? w.intervalMinutes : 60;
      const fields = {
        url: w.url.slice(0, 2048),
        title: (w.title || w.url).slice(0, 200),
        intervalMinutes: validInterval,
        enabled: Boolean(w.enabled),
        lastResourceCount: Math.max(0, Math.min(5000, w.lastResourceUrls.length)),
      };
      await writeIfNewOrUpdate('pageWatches', id, fields, fields);
    }

    for (const s of snaps) {
      const id = await stableIdFromString('xray', s.url);
      const fields = {
        url: s.url.slice(0, 2048),
        title: (s.title || s.url).slice(0, 200),
        httpStatus: Math.max(0, Math.min(599, Math.round(s.httpStatus || 0))),
        resourceCount: Math.max(0, Math.min(5000, s.resourceUrls.length)),
        scannedAtMillis: Math.max(0, Math.round(s.scannedAtMillis || Date.now())),
      };
      await writeIfNewOrUpdate('xraySnapshots', id, fields, fields);
    }

    const summaryFields = {
      schemaVersion: 1,
      queueCount: queue.length,
      bookmarksCount: bms.length,
      siteRulesCount: rules.length,
      watchesCount: watches.length,
      snapshotsCount: snaps.length,
    };
    await writeIfNewOrUpdate('sync', 'state', summaryFields, summaryFields);

    await batch.commit();
    return {
      bookmarks: bms.length,
      siteRules: rules.length,
      queueMeta: queue.length,
      watches: watches.length,
      snapshots: snaps.length,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/sync`);
  }
}

export async function pullCloudSync(): Promise<CloudSyncPullResult> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in with Google first.');
  const uid = user.uid;

  try {
    const [summarySnap, bmSnap, rulesSnap, qSnap, watchSnap, xraySnap] = await Promise.all([
      getDoc(doc(db, 'users', uid, 'sync', 'state')),
      getDocs(query(collection(db, 'users', uid, 'bookmarks'), where('ownerId', '==', uid), limit(100))),
      getDocs(query(collection(db, 'users', uid, 'siteRules'), where('ownerId', '==', uid), limit(100))),
      getDocs(query(collection(db, 'users', uid, 'queueMeta'), where('ownerId', '==', uid), limit(100))),
      getDocs(query(collection(db, 'users', uid, 'pageWatches'), where('ownerId', '==', uid), limit(50))),
      getDocs(query(collection(db, 'users', uid, 'xraySnapshots'), where('ownerId', '==', uid), limit(50))),
    ]);

    const updatedAt = summarySnap.exists() ? summarySnap.data().updatedAt : null;
    const lastSyncedMillis = updatedAt && typeof updatedAt.toMillis === 'function' ? updatedAt.toMillis() : null;

    return {
      lastSyncedMillis,
      bookmarks: bmSnap.docs.map((d) => ({
        id: d.id,
        title: String(d.data().title ?? ''),
        url: String(d.data().url ?? ''),
        isFolder: Boolean(d.data().isFolder),
      })),
      siteRules: rulesSnap.docs.map((d) => ({
        site: String(d.data().site ?? ''),
        javascript: Boolean(d.data().javascript),
        images: Boolean(d.data().images),
        adblock: Boolean(d.data().adblock),
        desktopMode: Boolean(d.data().desktopMode),
      })),
      queueMeta: qSnap.docs.map((d) => ({
        url: String(d.data().url ?? ''),
        fileName: String(d.data().fileName ?? ''),
        state: String(d.data().state ?? ''),
        mimeType: String(d.data().mimeType ?? ''),
        checksum: String(d.data().checksum ?? ''),
      })),
      watches: watchSnap.docs.map((d) => ({
        url: String(d.data().url ?? ''),
        title: String(d.data().title ?? ''),
        intervalMinutes: ([15, 60, 360, 1440].includes(Number(d.data().intervalMinutes)) ? Number(d.data().intervalMinutes) : 60) as 15 | 60 | 360 | 1440,
        enabled: Boolean(d.data().enabled),
        lastResourceCount: Number(d.data().lastResourceCount ?? 0),
      })),
      snapshots: xraySnap.docs.map((d) => ({
        url: String(d.data().url ?? ''),
        title: String(d.data().title ?? ''),
        httpStatus: Number(d.data().httpStatus ?? 0),
        resourceCount: Number(d.data().resourceCount ?? 0),
        scannedAtMillis: Number(d.data().scannedAtMillis ?? 0),
      })),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}`);
  }
}
