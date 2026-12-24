import React, { useEffect, useState } from 'react';
import { Cloud, CloudDownload, CloudUpload, Loader2, LogIn, LogOut } from 'lucide-react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import { pullCloudSync, pushCloudSync } from '../logic/cloudSync';
import { usePowerFast } from '../store/usePowerFastStore';

export function CloudSyncPanel() {
  const {
    isRtl,
    downloads,
    bookmarks,
    sitePermissions,
    pageWatches,
    xraySnapshots,
    importBookmarks,
    updateSitePermission,
    addPageWatch,
    addDownload,
    showToast,
  } = usePowerFast();

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [busy, setBusy] = useState<'signin' | 'push' | 'pull' | null>(null);
  const [statusNote, setStatusNote] = useState('');

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const handleSignIn = async () => {
    setBusy('signin');
    setStatusNote('');
    try {
      await signInWithPopup(auth, googleProvider);
      showToast(isRtl ? 'تم تسجيل الدخول بنجاح' : 'Signed in with Google');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed';
      setStatusNote(msg);
      showToast(msg);
    } finally {
      setBusy(null);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setStatusNote('');
    showToast(isRtl ? 'تم تسجيل الخروج' : 'Signed out');
  };

  const handlePush = async () => {
    setBusy('push');
    setStatusNote('');
    try {
      const counts = await pushCloudSync({
        downloads,
        bookmarks,
        sitePermissions,
        pageWatches,
        xraySnapshots,
      });
      const msg = isRtl
        ? `تمت المزامنة إلى السحابة: ${counts.queueMeta} تنزيل · ${counts.bookmarks} إشارة · ${counts.siteRules} قاعدة · ${counts.watches} مراقب · ${counts.snapshots} لقطة`
        : `Synced to cloud: ${counts.queueMeta} queue · ${counts.bookmarks} bookmarks · ${counts.siteRules} rules · ${counts.watches} watchers · ${counts.snapshots} snapshots`;
      setStatusNote(msg);
      showToast(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Cloud sync failed';
      setStatusNote(msg);
      showToast(msg);
    } finally {
      setBusy(null);
    }
  };

  const handlePull = async () => {
    setBusy('pull');
    setStatusNote('');
    try {
      const res = await pullCloudSync();
      // Merge bookmarks
      if (res.bookmarks.length > 0) {
        const existingUrls = new Set(bookmarks.map((b) => (b.url || b.title).toLowerCase()));
        const toAdd = res.bookmarks
          .filter((b) => !existingUrls.has((b.url || b.title).toLowerCase()))
          .map((b) => ({
            id: b.id,
            parentId: null,
            isFolder: b.isFolder,
            title: b.title,
            url: b.url || null,
            createdAtMillis: Date.now(),
          }));
        if (toAdd.length > 0) importBookmarks(toAdd);
      }
      // Merge site rules
      for (const r of res.siteRules) {
        if (r.site) {
          updateSitePermission(r.site, {
            javascript: r.javascript,
            images: r.images,
            adblock: r.adblock,
            desktopMode: r.desktopMode,
          });
        }
      }
      // Merge watchers
      const existingWatchUrls = new Set(pageWatches.map((w) => w.url));
      for (const w of res.watches) {
        if (w.url && !existingWatchUrls.has(w.url)) {
          addPageWatch(w.url, w.title || w.url, w.intervalMinutes, []);
        }
      }
      // Merge missing queue items paused so nothing unexpectedly starts downloading
      const existingDlUrls = new Set(downloads.map((d) => d.url));
      let addedDl = 0;
      for (const q of res.queueMeta) {
        if (q.url && !existingDlUrls.has(q.url) && /^https?:\/\//i.test(q.url)) {
          const added = addDownload({
            url: q.url,
            fileName: q.fileName || null,
            mimeType: q.mimeType || null,
            checksum: q.checksum || null,
            startPaused: true,
          });
          if (added.ok) addedDl++;
        }
      }
      const msg = isRtl
        ? `تم السحب من السحابة (${addedDl} تنزيل جديد · ${res.bookmarks.length} إشارة · ${res.siteRules.length} قاعدة)`
        : `Restored from cloud (${addedDl} new queue items · ${res.bookmarks.length} bookmarks · ${res.siteRules.length} site rules)`;
      setStatusNote(msg);
      showToast(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Cloud restore failed';
      setStatusNote(msg);
      showToast(msg);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold text-primary flex items-center gap-1.5">
          <Cloud className="w-4 h-4" />
          <span>{isRtl ? 'المزامنة السحابية والحساب (Firebase)' : 'Multi-Device Cloud Sync & Account'}</span>
        </h2>
        {user && (
          <button
            type="button"
            onClick={() => { void handleSignOut(); }}
            className="inline-flex items-center gap-1 text-xs text-on-surface-variant hover:text-error cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{isRtl ? 'خروج' : 'Sign out'}</span>
          </button>
        )}
      </div>

      {!authReady ? (
        <div className="flex items-center gap-2 text-xs text-on-surface-variant">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>{isRtl ? 'جاري التحقق من الحساب…' : 'Checking account state…'}</span>
        </div>
      ) : !user ? (
        <div className="space-y-2.5">
          <p className="text-xs text-on-surface-variant leading-relaxed">
            {isRtl
              ? 'سجّل الدخول بحساب Google لمزامنة قائمة التنزيلات الوصفية، الإشارات المرجعية، قواعد المواقع، مراقبي الصفحات، ولقطات X-Ray عبر أجهزتك بأمان.'
              : 'Sign in with Google to sync queue metadata, bookmarks, site rules, page watchers, and X-Ray snapshots securely across devices. No cookies, tokens, or file bytes are uploaded.'}
          </p>
          <button
            type="button"
            disabled={busy === 'signin'}
            onClick={() => { void handleSignIn(); }}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-on-primary hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {busy === 'signin' ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
            <span>{isRtl ? 'تسجيل الدخول بحساب Google' : 'Sign in with Google'}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-2.5 rounded-xl bg-surface-container/60 border border-outline-variant/50 px-3 py-2">
            {user.photoURL && (
              <img src={user.photoURL} alt="" referrerPolicy="no-referrer" className="w-7 h-7 rounded-full shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold truncate">{user.displayName || user.email}</div>
              <div dir="ltr" className="text-[11px] text-on-surface-variant truncate">{user.email}</div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy != null}
              onClick={() => { void handlePush(); }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-medium text-on-primary disabled:opacity-50 cursor-pointer"
            >
              {busy === 'push' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CloudUpload className="w-3.5 h-3.5" />}
              <span>{isRtl ? 'رفع ومزامنة الآن' : 'Sync to Cloud'}</span>
            </button>
            <button
              type="button"
              disabled={busy != null}
              onClick={() => { void handlePull(); }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-outline-variant bg-surface-container px-3.5 py-2 text-xs font-medium hover:bg-surface-container-high disabled:opacity-50 cursor-pointer"
            >
              {busy === 'pull' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CloudDownload className="w-3.5 h-3.5" />}
              <span>{isRtl ? 'استعادة من السحابة' : 'Pull from Cloud'}</span>
            </button>
          </div>
        </div>
      )}

      {statusNote && (
        <p className="text-[11px] text-on-surface-variant break-words">{statusNote}</p>
      )}
    </section>
  );
}
