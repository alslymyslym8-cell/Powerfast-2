import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Cloud,
  CloudDownload,
  CloudUpload,
  LogIn,
  LogOut,
  Send,
  ShieldCheck,
  Radio,
} from 'lucide-react';
import { auth, formatCloudErrorMessage, signInWithGoogle, signOutUser } from '../firebase';
import {
  fetchSyncSummary,
  pullCloudSync,
  pushCloudSync,
  pushHandoffUrl,
  subscribeQueueMeta,
  type CloudQueueMetaItem,
  type SyncSummaryData,
} from '../logic/cloudSync';
import { usePowerFast } from '../store/usePowerFastStore';

export const CloudSyncPanel: React.FC = () => {
  const {
    lang,
    isRtl,
    downloads,
    bookmarks,
    sitePermissions,
    pageWatches,
    xraySnapshots,
    addDownload,
    importBookmarks,
    addPageWatch,
    updateSitePermission,
    showToast,
  } = usePowerFast();

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [busy, setBusy] = useState<'signin' | 'push' | 'pull' | 'handoff' | null>(null);
  const [summary, setSummary] = useState<SyncSummaryData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [handoffUrl, setHandoffUrl] = useState('');
  const [liveHandoff, setLiveHandoff] = useState(false);
  const [remoteQueue, setRemoteQueue] = useState<CloudQueueMetaItem[]>([]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      setError(null);
      if (!nextUser) {
        setSummary(null);
        setRemoteQueue([]);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    let active = true;
    fetchSyncSummary(user)
      .then((s) => {
        if (active) setSummary(s);
      })
      .catch((err) => {
        if (active) setError(formatCloudErrorMessage(err, lang));
      });
    return () => {
      active = false;
    };
  }, [authReady, user, lang]);

  useEffect(() => {
    if (!authReady || !user || !liveHandoff) return;
    const unsub = subscribeQueueMeta(
      user,
      (items) => setRemoteQueue(items),
      (err) => setError(formatCloudErrorMessage(err, lang)),
    );
    return unsub;
  }, [authReady, user, liveHandoff, lang]);

  const handleSignIn = async () => {
    setBusy('signin');
    setError(null);
    try {
      await signInWithGoogle();
      showToast(lang === 'ar' ? 'تم تسجيل الدخول إلى المزامنة السحابية.' : 'Signed in for cloud sync.');
    } catch (err) {
      setError(formatCloudErrorMessage(err, lang));
    } finally {
      setBusy(null);
    }
  };

  const handleSignOut = async () => {
    setLiveHandoff(false);
    await signOutUser();
    showToast(lang === 'ar' ? 'تم تسجيل الخروج من السحابة.' : 'Signed out of cloud sync.');
  };

  const handlePush = async () => {
    if (!user) return;
    setBusy('push');
    setError(null);
    try {
      const next = await pushCloudSync(user, {
        downloads,
        bookmarks,
        sitePermissions,
        pageWatches,
        xraySnapshots,
      });
      setSummary(next);
      showToast(
        lang === 'ar'
          ? `تمت مزامنة ${next.queueCount} رابطاً و${next.bookmarksCount} إشارة مرجعية إلى السحابة.`
          : `Synced ${next.queueCount} queue items & ${next.bookmarksCount} bookmarks to cloud.`,
      );
    } catch (err) {
      setError(formatCloudErrorMessage(err, lang));
    } finally {
      setBusy(null);
    }
  };

  const handlePull = async () => {
    if (!user) return;
    setBusy('pull');
    setError(null);
    try {
      const result = await pullCloudSync(user);
      setSummary(result.summary);
      setRemoteQueue(result.queueMeta);

      let addedQueue = 0;
      const existingUrls = new Set(downloads.map((d) => d.url));
      for (const qItem of result.queueMeta) {
        if (!/^https?:\/\//i.test(qItem.url) || existingUrls.has(qItem.url)) continue;
        const added = addDownload({
          url: qItem.url,
          fileName: qItem.fileName,
          startPaused: true,
        });
        if (added.ok) {
          existingUrls.add(qItem.url);
          addedQueue += 1;
        }
      }

      const existingBmUrls = new Set(bookmarks.map((b) => b.url || ''));
      const newBookmarks = result.bookmarks
        .filter((b) => b.title && (b.isFolder || (b.url && !existingBmUrls.has(b.url))))
        .map((b) => ({
          id: b.id,
          parentId: null,
          isFolder: b.isFolder,
          title: b.title,
          url: b.isFolder ? null : b.url,
          createdAtMillis: Date.now(),
        }));
      if (newBookmarks.length > 0) importBookmarks(newBookmarks);

      for (const rule of result.siteRules) {
        updateSitePermission(rule.site, {
          javascript: rule.javascript,
          images: rule.images,
          adblock: rule.adblock,
          desktopMode: rule.desktopMode,
        });
      }

      const existingWatchUrls = new Set(pageWatches.map((w) => w.url));
      for (const w of result.pageWatches) {
        if (/^https?:\/\//i.test(w.url) && !existingWatchUrls.has(w.url)) {
          addPageWatch(w.url, w.title, w.intervalMinutes);
        }
      }

      showToast(
        lang === 'ar'
          ? `تم السحب من السحابة: +${addedQueue} رابط جديد، +${newBookmarks.length} إشارة مرجعية.`
          : `Pulled from cloud: +${addedQueue} queue link(s), +${newBookmarks.length} bookmark(s).`,
      );
    } catch (err) {
      setError(formatCloudErrorMessage(err, lang));
    } finally {
      setBusy(null);
    }
  };

  const handleHandoff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const trimmed = handoffUrl.trim();
    if (!/^https?:\/\//i.test(trimmed)) {
      setError(
        lang === 'ar'
          ? 'أدخل رابط HTTP/HTTPS صحيحاً لإرساله لأجهزتك الأخرى.'
          : 'Enter a valid http:// or https:// URL to hand off to your other devices.',
      );
      return;
    }
    setBusy('handoff');
    setError(null);
    try {
      const sent = await pushHandoffUrl(user, { url: trimmed });
      setHandoffUrl('');
      setRemoteQueue((prev) => [sent, ...prev.filter((i) => i.id !== sent.id)].slice(0, 50));
      showToast(
        lang === 'ar'
          ? `تم إرسال "${sent.fileName}" إلى قائمة السحابة.`
          : `Sent "${sent.fileName}" to your cloud queue.`,
      );
    } catch (err) {
      setError(formatCloudErrorMessage(err, lang));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section
      className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-3"
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary-container text-on-primary-container">
            <Cloud className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-xs font-semibold text-primary">
              {lang === 'ar' ? 'المزامنة السحابية وتسليم الروابط بين الأجهزة' : 'Cloud Sync & Cross-Device Handoff'}
            </h2>
            <p className="text-[11px] text-on-surface-variant">
              {lang === 'ar'
                ? 'مزامنة خاصة لحسابك للروابط والإشارات وقواعد المواقع ومراقب الصفحات فقط.'
                : 'Private owner-only sync for queue links, bookmarks, site rules, and page watchers.'}
            </p>
          </div>
        </div>
        {user && (
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="inline-flex items-center gap-1 rounded-xl border border-outline-variant px-2.5 py-1.5 text-[11px] font-medium hover:bg-surface-container cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{lang === 'ar' ? 'خروج' : 'Sign out'}</span>
          </button>
        )}
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-outline-variant/50 bg-surface-container/40 p-2.5 text-[11px] text-on-surface-variant">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
        <span>
          {lang === 'ar'
            ? 'لا تُرفع أبداً ملفات التنزيل أو ملفات تعريف الارتباط أو رموز خزنة المصادقة إلى السحابة.'
            : 'Downloaded file bytes, cookies, and Auth Vault tokens are never uploaded to the cloud.'}
        </span>
      </div>

      {!authReady ? (
        <p className="text-xs text-on-surface-variant">
          {lang === 'ar' ? 'جاري التحقق من حالة الحساب...' : 'Checking account state...'}
        </p>
      ) : !user ? (
        <button
          type="button"
          onClick={() => void handleSignIn()}
          disabled={busy === 'signin'}
          className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-on-primary hover:opacity-95 disabled:opacity-60 cursor-pointer"
        >
          <LogIn className="h-4 w-4" />
          <span>
            {busy === 'signin'
              ? lang === 'ar'
                ? 'جاري تسجيل الدخول...'
                : 'Signing in...'
              : lang === 'ar'
                ? 'تسجيل الدخول عبر Google'
                : 'Sign in with Google'}
          </span>
        </button>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-outline-variant/60 bg-surface-container/30 px-3 py-2 text-xs">
            <div className="min-w-0">
              <div className="truncate font-semibold">{user.displayName || user.email}</div>
              <div className="truncate text-[11px] text-on-surface-variant" dir="ltr">
                {user.email}
              </div>
            </div>
            {summary && (
              <div className="text-[11px] text-on-surface-variant tabular-nums">
                {lang === 'ar'
                  ? `السحابة: ${summary.queueCount} رابط · ${summary.bookmarksCount} إشارة · ${summary.siteRulesCount} قاعدة`
                  : `Cloud: ${summary.queueCount} links · ${summary.bookmarksCount} bookmarks · ${summary.siteRulesCount} rules`}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handlePush()}
              disabled={busy !== null}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-on-primary hover:opacity-95 disabled:opacity-60 cursor-pointer"
            >
              <CloudUpload className="h-3.5 w-3.5" />
              <span>
                {busy === 'push'
                  ? lang === 'ar'
                    ? 'جاري الرفع...'
                    : 'Uploading...'
                  : lang === 'ar'
                    ? 'رفع إلى السحابة'
                    : 'Push to Cloud'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void handlePull()}
              disabled={busy !== null}
              className="inline-flex items-center gap-1.5 rounded-xl border border-outline-variant bg-surface-container px-3.5 py-2 text-xs font-medium hover:bg-surface-container-high disabled:opacity-60 cursor-pointer"
            >
              <CloudDownload className="h-3.5 w-3.5" />
              <span>
                {busy === 'pull'
                  ? lang === 'ar'
                    ? 'جاري السحب...'
                    : 'Pulling...'
                  : lang === 'ar'
                    ? 'سحب ودمج محلياً'
                    : 'Pull & Merge'}
              </span>
            </button>
            <label className="inline-flex items-center gap-1.5 rounded-xl border border-outline-variant/70 px-3 py-1.5 text-[11px] font-medium cursor-pointer select-none">
              <input
                type="checkbox"
                checked={liveHandoff}
                onChange={(e) => setLiveHandoff(e.target.checked)}
                className="accent-primary"
              />
              <Radio className="h-3.5 w-3.5 text-primary" />
              <span>{lang === 'ar' ? 'استماع مباشر للتسليم' : 'Live handoff listener'}</span>
            </label>
          </div>

          <form onSubmit={(e) => void handleHandoff(e)} className="flex flex-wrap items-center gap-2">
            <input
              type="url"
              dir="ltr"
              value={handoffUrl}
              onChange={(e) => setHandoffUrl(e.target.value)}
              placeholder="https://example.org/file.pdf"
              className="min-w-0 flex-1 rounded-xl border border-outline-variant bg-surface-card px-3 py-1.5 text-xs outline-none focus:border-primary"
            />
            <button
              type="submit"
              disabled={busy !== null}
              className="inline-flex items-center gap-1.5 rounded-xl border border-primary/40 bg-primary-container/40 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary-container disabled:opacity-60 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{lang === 'ar' ? 'إرسال لأجهزتي' : 'Send to devices'}</span>
            </button>
          </form>

          {remoteQueue.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-on-surface-variant">
                {lang === 'ar'
                  ? `روابط السحابة المستلمة (${remoteQueue.length})`
                  : `Cloud Queue Items (${remoteQueue.length})`}
              </div>
              <div className="max-h-40 space-y-1 overflow-y-auto">
                {remoteQueue.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-outline-variant/60 bg-surface-container/30 px-2.5 py-1.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium">{item.fileName}</div>
                      <div className="truncate font-mono text-[10px] text-on-surface-variant" dir="ltr">
                        {item.url}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const res = addDownload({ url: item.url, fileName: item.fileName, startPaused: true });
                        showToast(
                          res.ok
                            ? lang === 'ar'
                              ? `أُضيف "${item.fileName}" إلى القائمة.`
                              : `Added "${item.fileName}" to local queue.`
                            : lang === 'ar'
                              ? 'الرابط موجود بالفعل في القائمة.'
                              : 'Link is already in your local queue.',
                        );
                      }}
                      className="shrink-0 rounded-lg border border-outline-variant bg-surface-card px-2 py-1 text-[11px] font-medium hover:bg-surface-container cursor-pointer"
                    >
                      {lang === 'ar' ? 'إضافة محلياً' : 'Queue locally'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <p className="rounded-xl border border-error/40 bg-error-container/30 px-3 py-2 text-xs text-error break-words">
          {error}
        </p>
      )}
    </section>
  );
};
