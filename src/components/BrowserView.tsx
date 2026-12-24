import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bell,
  Bookmark,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Globe,
  History,
  Home,
  Loader2,
  Lock,
  MoreVertical,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  Plus,
  RotateCw,
  ScanSearch,
  Shield,
  ShieldAlert,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import {
  DetectedMedia,
  DownloadState,
  InspectAccessStatus,
  InspectResult,
  StreamJobState,
  TorrentState,
} from '../types/models';
import { SAMPLE_BROWSER_PAGES } from '../data/seedData';
import { formatNum, isHttpUrl, isStreamUrl } from '../logic/format';
import { ACTIVE_STATES, canPause, canResume } from '../logic/listLogic';
import { usePowerFast } from '../store/usePowerFastStore';
import { FileNameText, formatItemBytes, formatItemSpeed, Modal, SegmentMiniBar } from './Common';
import { XrayInspectorModal } from './XrayInspectorModal';
import { fmt } from '../i18n/strings';
import { JS_DOM_COLLECTOR_BOOKMARKLET } from '../logic/trackerHosts';

type BrowserPanel = 'page' | 'tabs' | 'bookmarks' | 'history' | 'netlog' | 'watchers';

interface BrowserTab {
  id: string;
  title: string;
  url: string;
  incognito: boolean;
}

const SEARCH_URLS: Record<string, string> = {
  DUCKDUCKGO: 'https://duckduckgo.com/?q=',
  GOOGLE: 'https://www.google.com/search?q=',
  STARTPAGE: 'https://www.startpage.com/sp/search?query=',
  BRAVE: 'https://search.brave.com/search?q=',
};

const PUBLIC_TEST_LINKS = [
  {
    url: 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf',
    kind: 'PDF',
  },
  {
    url: 'https://arxiv.org/abs/1706.03762',
    kind: 'HTML → PDF',
  },
];

export function BrowserView() {
  const {
    s,
    isRtl,
    arabicDigits,
    listPrefs,
    downloads,
    streams,
    torrents,
    bookmarks,
    history,
    browserSettings,
    sitePermissions,
    totalActiveSpeedBps,
    totalActiveCount,
    pendingBrowserUrl,
    clearPendingBrowserUrl,
    addBookmark,
    deleteBookmark,
    recordHistory,
    clearHistory,
    recordBlockedForUrl,
    openAddModal,
    openStreamPicker,
    openDownloadDetails,
    openSettings,
    setActiveRoute,
    pauseDownload,
    resumeDownload,
    pauseStream,
    resumeStream,
    pauseTorrent,
    resumeTorrent,
    pageWatches,
    updatePageWatch,
    removePageWatch,
    runPageWatchNow,
    showToast,
    copyText,
  } = usePowerFast();
  const closedTabsRef = useRef<BrowserTab[]>([]);

  const TABS_STORAGE_KEY = 'powerfast_browser_tabs_v1';
  const [tabs, setTabs] = useState<BrowserTab[]>(() => {
    if (browserSettings.rememberTabs) {
      try {
        const raw = localStorage.getItem(TABS_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as { tabs?: BrowserTab[] };
          if (Array.isArray(parsed.tabs) && parsed.tabs.length > 0) {
            return parsed.tabs.slice(0, 20);
          }
        }
      } catch {
        // ignore corrupt tab storage
      }
    }
    return [{ id: 't-1', title: s.browserStartTitle, url: '', incognito: false }];
  });
  const [activeTabId, setActiveTabId] = useState(() => {
    if (browserSettings.rememberTabs) {
      try {
        const raw = localStorage.getItem(TABS_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as { activeTabId?: string };
          if (typeof parsed.activeTabId === 'string' && parsed.activeTabId) return parsed.activeTabId;
        }
      } catch {
        // ignore
      }
    }
    return 't-1';
  });

  useEffect(() => {
    try {
      if (browserSettings.rememberTabs) {
        const nonIncognito = tabs.filter((t) => !t.incognito);
        const safeTabs = nonIncognito.length > 0 ? nonIncognito : [{ id: 't-1', title: s.browserStartTitle, url: '', incognito: false }];
        localStorage.setItem(TABS_STORAGE_KEY, JSON.stringify({ tabs: safeTabs, activeTabId }));
      } else {
        localStorage.removeItem(TABS_STORAGE_KEY);
      }
    } catch {
      // ignore storage quota errors
    }
  }, [tabs, activeTabId, browserSettings.rememberTabs, s.browserStartTitle]);
  const [addressDraft, setAddressDraft] = useState('');
  const [panel, setPanel] = useState<BrowserPanel>('page');
  const [menuOpen, setMenuOpen] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [xrayOpen, setXrayOpen] = useState(false);
  const [mediaOnlyLog, setMediaOnlyLog] = useState(false);
  const [downloadsPaneOpen, setDownloadsPaneOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [newBmTitle, setNewBmTitle] = useState('');
  const [newBmUrl, setNewBmUrl] = useState('');

  // Live inspection cache keyed by URL
  const [inspectResults, setInspectResults] = useState<Record<string, InspectResult>>({});
  const [inspectErrors, setInspectErrors] = useState<Record<string, string>>({});
  const [inspectLoadingUrl, setInspectLoadingUrl] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const activeTab = useMemo(() => tabs.find((t) => t.id === activeTabId) ?? tabs[0], [tabs, activeTabId]);
  const currentSample = useMemo(
    () => SAMPLE_BROWSER_PAGES.find((p) => p.url === activeTab.url) ?? null,
    [activeTab.url],
  );
  const currentInspect = activeTab.url ? inspectResults[activeTab.url] ?? null : null;
  const currentInspectError = activeTab.url ? inspectErrors[activeTab.url] ?? null : null;
  const isScanningCurrent = Boolean(activeTab.url && inspectLoadingUrl === activeTab.url);

  const detectedMedia: DetectedMedia[] = useMemo(() => {
    if (!browserSettings.captureMedia) return [];
    if (currentSample) return currentSample.media;
    if (currentInspect) return currentInspect.media;
    return [];
  }, [browserSettings.captureMedia, currentSample, currentInspect]);

  const currentNetworkLog = useMemo(() => {
    if (currentSample) return currentSample.network;
    if (currentInspect) return currentInspect.network;
    return [];
  }, [currentSample, currentInspect]);

  const activeDownloads = useMemo(
    () => downloads.filter((d) => ACTIVE_STATES.has(d.state) || d.state === DownloadState.PAUSED).slice(0, 6),
    [downloads],
  );
  const activeStreams = useMemo(
    () => streams.filter((st) => st.state !== StreamJobState.COMPLETED).slice(0, 3),
    [streams],
  );
  const activeTorrents = useMemo(
    () => torrents.filter((t) => t.state === TorrentState.DOWNLOADING || t.state === TorrentState.PAUSED).slice(0, 3),
    [torrents],
  );

  const runLiveInspect = useCallback(
    async (targetUrl: string, tabIdForTitle: string, incognito: boolean) => {
      if (!isHttpUrl(targetUrl)) return;
      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;

      setInspectLoadingUrl(targetUrl);
      setInspectErrors((prev) => {
        if (!(targetUrl in prev)) return prev;
        const copy = { ...prev };
        delete copy[targetUrl];
        return copy;
      });

      try {
        let adblockForSite = browserSettings.adblockEnabled;
        try {
          const host = new URL(targetUrl).hostname.toLowerCase();
          const perm = sitePermissions.find((p) => p.site.toLowerCase() === host);
          if (perm) adblockForSite = perm.adblock;
        } catch {
          // keep global default
        }
        const res = await fetch('/api/inspect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: targetUrl,
            adblockEnabled: adblockForSite,
            blockedHosts: browserSettings.blockedHosts ?? [],
          }),
          signal: controller.signal,
        });
        const data = (await res.json()) as InspectResult & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || `HTTP ${res.status}`);
        }
        setInspectResults((prev) => ({ ...prev, [targetUrl]: data }));
        if (data.blockedCount && data.blockedCount > 0) {
          recordBlockedForUrl(targetUrl, data.blockedCount);
        }
        const resolvedTitle = data.title || targetUrl;
        setTabs((prev) => prev.map((t) => (t.id === tabIdForTitle && t.url === targetUrl ? { ...t, title: resolvedTitle } : t)));
        if (!incognito) {
          recordHistory(resolvedTitle, targetUrl);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const msg = err instanceof Error ? err.message : s.inspectErrorTitle;
        setInspectErrors((prev) => ({ ...prev, [targetUrl]: msg }));
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setInspectLoadingUrl((curr) => (curr === targetUrl ? null : curr));
        }
      }
    },
    [browserSettings.adblockEnabled, browserSettings.blockedHosts, recordBlockedForUrl, recordHistory, s.inspectErrorTitle, sitePermissions],
  );

  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  const navigateInTab = (raw: string, openInNewTab = false, forceRescan = false) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      if (abortRef.current) abortRef.current.abort();
      setInspectLoadingUrl(null);
      setTabs((prev) => prev.map((t) => (t.id === activeTab.id ? { ...t, url: '', title: s.browserStartTitle } : t)));
      setAddressDraft('');
      setPanel('page');
      return;
    }
    const baseSearch = SEARCH_URLS[browserSettings.searchEngine] ?? SEARCH_URLS.DUCKDUCKGO;
    const url = /^https?:\/\//i.test(trimmed) ? trimmed : `${baseSearch}${encodeURIComponent(trimmed)}`;
    const sample = SAMPLE_BROWSER_PAGES.find((p) => p.url === url);
    const title = sample?.title ?? trimmed;
    let targetTabId = activeTab.id;
    let incognito = activeTab.incognito;

    if (openInNewTab) {
      const id = `t-${Date.now()}`;
      targetTabId = id;
      incognito = false;
      setTabs((prev) => [...prev, { id, url, title, incognito: false }]);
      setActiveTabId(id);
    } else {
      setTabs((prev) => prev.map((t) => (t.id === activeTab.id ? { ...t, url, title } : t)));
    }
    setAddressDraft(url);
    setPanel('page');

    if (sample) {
      if (!incognito) recordHistory(title, url);
      if (browserSettings.adblockEnabled) {
        const blocked = sample.network.filter((n) => n.blocked).length;
        if (blocked > 0) recordBlockedForUrl(url, blocked);
      }
      return;
    }

    if (forceRescan || !inspectResults[url]) {
      void runLiveInspect(url, targetTabId, incognito);
    } else if (!incognito) {
      recordHistory(inspectResults[url].title || title, url);
    }
  };

  // Automatically open URLs handed off from AddSheet, DetailsView, or Error cards
  useEffect(() => {
    if (!pendingBrowserUrl) return;
    navigateInTab(pendingBrowserUrl, true);
    clearPendingBrowserUrl();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingBrowserUrl]);

  const addNewTab = (incognito = false) => {
    const id = `t-${Date.now()}`;
    setTabs((prev) => [...prev, { id, title: s.browserStartTitle, url: '', incognito }]);
    setActiveTabId(id);
    setAddressDraft('');
    setPanel('page');
  };

  const restoreLastClosedTab = () => {
    const last = closedTabsRef.current.pop();
    if (!last) return;
    setTabs((prev) => [...prev, last]);
    setActiveTabId(last.id);
    setAddressDraft(last.url);
    setPanel('page');
  };

  const closeTab = (id: string) => {
    setTabs((prev) => {
      const closing = prev.find((t) => t.id === id);
      if (closing && (closing.url || prev.length > 1)) {
        closedTabsRef.current.push(closing);
        if (closedTabsRef.current.length > 10) closedTabsRef.current.shift();
        showToast(
          isRtl ? `تم إغلاق التبويب: ${closing.title}` : `Closed tab: ${closing.title}`,
          isRtl ? 'تراجع' : 'Undo',
          restoreLastClosedTab,
        );
      }
      if (prev.length === 1) return [{ id: 't-1', title: s.browserStartTitle, url: '', incognito: false }];
      const next = prev.filter((t) => t.id !== id);
      if (id === activeTabId) {
        const fallback = next[next.length - 1];
        setActiveTabId(fallback.id);
        setAddressDraft(fallback.url);
      }
      return next;
    });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const inInput = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
      if (inInput) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.shiftKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        restoreLastClosedTab();
      } else if (mod && !e.shiftKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        addNewTab(false);
      } else if (mod && !e.shiftKey && e.key.toLowerCase() === 'w') {
        e.preventDefault();
        closeTab(activeTabId);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const handOffMedia = (m: DetectedMedia) => {
    if (m.kind === 'DRM') {
      showToast(s.streamDrmBlocked);
      return;
    }
    if (!isHttpUrl(m.url)) {
      showToast(s.addUrlInvalid);
      return;
    }
    setMediaOpen(false);
    const sourcePage = activeTab.url || undefined;
    if (m.kind === 'HLS' || m.kind === 'DASH' || isStreamUrl(m.url)) {
      openStreamPicker(m.url, sourcePage);
    } else {
      openAddModal(m.url, sourcePage);
    }
  };

  const statusMeta = (status: InspectAccessStatus) => {
    switch (status) {
      case 'DIRECT_FILE':
        return { label: s.inspectStatusDirect, badgeClass: 'bg-success-container text-success', Icon: CheckCircle2, note: null };
      case 'PUBLIC':
        return { label: s.inspectStatusPublic, badgeClass: 'bg-primary-container text-primary', Icon: CheckCircle2, note: null };
      case 'CHALLENGE':
        return { label: s.inspectStatusChallenge, badgeClass: 'bg-warning-container text-warning', Icon: ShieldAlert, note: s.inspectChallengeNote };
      case 'AUTH_REQUIRED':
        return { label: s.inspectStatusAuth, badgeClass: 'bg-warning-container text-warning', Icon: Lock, note: s.inspectAuthNote };
      case 'BLOCKED':
        return { label: s.inspectStatusBlocked, badgeClass: 'bg-error-container text-error', Icon: ShieldAlert, note: s.inspectBlockedNote };
      case 'NOT_FOUND':
        return { label: s.inspectStatusNotFound, badgeClass: 'bg-error-container text-error', Icon: AlertTriangle, note: null };
      default:
        return { label: s.inspectStatusError, badgeClass: 'bg-error-container text-error', Icon: AlertTriangle, note: null };
    }
  };

  const BackIcon = isRtl ? ArrowRight : ArrowLeft;
  const speedText = formatItemSpeed(totalActiveSpeedBps, listPrefs.speedInBits, listPrefs.sizeUnits, arabicDigits, s);

  const liveQueueContent = (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-outline-variant/60 shrink-0">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-on-surface">{s.browserDownloadsPanel}</div>
          <div className="text-[11px] text-on-surface-variant tabular-nums">
            {fmt(s.listActiveCount, formatNum(totalActiveCount, arabicDigits))} · {speedText}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setActiveRoute('downloads')}
          className="inline-flex items-center gap-1 rounded-lg border border-outline-variant bg-surface-container px-2 py-1 text-[11px] font-medium hover:bg-surface-container-high cursor-pointer shrink-0"
        >
          <span>{s.browserOpenAllDownloads}</span>
          <ExternalLink className="w-3 h-3" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {activeDownloads.length === 0 && activeStreams.length === 0 && activeTorrents.length === 0 ? (
          <div className="py-10 text-center text-xs text-on-surface-variant">{s.browserNoActivePanel}</div>
        ) : (
          <>
            {activeStreams.map((st) => {
              const frac = st.partsTotal > 0 ? st.partsDone / st.partsTotal : 0;
              return (
                <div key={st.id} className="rounded-xl border border-outline-variant/60 bg-surface-container/40 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium truncate"><FileNameText name={st.fileName} /></span>
                    <button
                      type="button"
                      onClick={() => (st.state === StreamJobState.PAUSED ? resumeStream(st.id) : pauseStream(st.id))}
                      className="p-1 rounded-full hover:bg-surface-container cursor-pointer shrink-0"
                    >
                      {st.state === StreamJobState.PAUSED ? <Play className="w-3.5 h-3.5 text-primary" /> : <Pause className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <SegmentMiniBar segments={[]} fraction={frac} tone={st.state === StreamJobState.PAUSED ? 'muted' : 'primary'} />
                  <div className="flex justify-between text-[10px] text-on-surface-variant tabular-nums">
                    <span>{st.protocol} · {st.qualityLabel}</span>
                    <span>{st.bytesPerSecond > 0 ? formatItemSpeed(st.bytesPerSecond, listPrefs.speedInBits, listPrefs.sizeUnits, arabicDigits, s) : `${Math.round(frac * 100)}%`}</span>
                  </div>
                </div>
              );
            })}

            {activeDownloads.map((item) => {
              const frac = item.totalBytes && item.totalBytes > 0 ? Math.min(1, item.downloadedBytes / item.totalBytes) : null;
              return (
                <div
                  key={item.id}
                  onClick={() => openDownloadDetails(item.id)}
                  className="rounded-xl border border-outline-variant/60 bg-surface-container/40 hover:border-primary/60 p-2.5 space-y-1.5 cursor-pointer transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium truncate"><FileNameText name={item.fileName} /></span>
                    {(canPause(item.state) || canResume(item.state)) && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (canPause(item.state)) pauseDownload(item.id);
                          else resumeDownload(item.id);
                        }}
                        className="p-1 rounded-full hover:bg-surface-container cursor-pointer shrink-0"
                      >
                        {canPause(item.state) ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 text-primary" />}
                      </button>
                    )}
                  </div>
                  <SegmentMiniBar
                    segments={[]}
                    fraction={frac}
                    indeterminate={item.state === DownloadState.RUNNING && item.totalBytes == null}
                    tone={item.state === DownloadState.PAUSED ? 'muted' : 'primary'}
                  />
                  <div className="flex justify-between text-[10px] text-on-surface-variant tabular-nums">
                    <span>{frac != null ? `${Math.round(frac * 100)}%` : formatItemBytes(item.downloadedBytes, listPrefs.sizeUnits, arabicDigits)}</span>
                    <span>{item.bytesPerSecond > 0 ? formatItemSpeed(item.bytesPerSecond, listPrefs.speedInBits, listPrefs.sizeUnits, arabicDigits, s) : ''}</span>
                  </div>
                </div>
              );
            })}

            {activeTorrents.map((t) => (
              <div
                key={t.id}
                onClick={() => setActiveRoute('torrents')}
                className="rounded-xl border border-outline-variant/60 bg-surface-container/40 hover:border-primary/60 p-2.5 space-y-1.5 cursor-pointer transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium truncate"><FileNameText name={t.name} /></span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (t.state === TorrentState.PAUSED) resumeTorrent(t.id);
                      else pauseTorrent(t.id);
                    }}
                    className="p-1 rounded-full hover:bg-surface-container cursor-pointer shrink-0"
                  >
                    {t.state === TorrentState.PAUSED ? <Play className="w-3.5 h-3.5 text-primary" /> : <Pause className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <SegmentMiniBar segments={[]} fraction={t.progress} tone={t.state === TorrentState.PAUSED ? 'muted' : 'primary'} />
                <div className="flex justify-between text-[10px] text-on-surface-variant tabular-nums">
                  <span>Torrent · {Math.round(t.progress * 100)}%</span>
                  <span>{formatItemSpeed(t.downloadRate, listPrefs.speedInBits, listPrefs.sizeUnits, arabicDigits, s)}</span>
                </div>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );

  const addressBar = (
    <div className="flex items-center gap-1.5 border-b border-outline-variant/60 bg-surface-card px-2.5 py-2 shrink-0">
      <button type="button" onClick={() => navigateInTab('')} className="rounded-full p-1.5 hover:bg-surface-container cursor-pointer shrink-0" aria-label="Home">
        <Home className="w-4 h-4 text-on-surface-variant" />
      </button>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          navigateInTab(addressDraft, false, true);
        }}
        className="flex flex-1 min-w-0 items-center gap-1.5 sm:gap-2 rounded-full border border-outline-variant bg-surface-container px-2.5 sm:px-3 py-1.5"
      >
        {isScanningCurrent ? (
          <Loader2 className="w-3.5 h-3.5 text-primary animate-spin shrink-0" />
        ) : (
          <Globe className="w-3.5 h-3.5 text-on-surface-variant shrink-0" />
        )}
        <input
          dir="ltr"
          value={addressDraft}
          onChange={(e) => setAddressDraft(e.target.value)}
          placeholder={s.browserAddressHint}
          className="flex-1 min-w-0 bg-transparent text-xs outline-none font-mono"
        />
        {addressDraft && (
          <button type="button" onClick={() => setAddressDraft('')} className="text-on-surface-variant hover:text-on-surface cursor-pointer shrink-0">
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </form>
      <button
        type="button"
        onClick={() => navigateInTab(activeTab.url, false, true)}
        className="rounded-full p-1.5 hover:bg-surface-container cursor-pointer shrink-0"
        aria-label={s.inspectRescan}
        title={s.inspectRescan}
      >
        <RotateCw className={`w-4 h-4 text-on-surface-variant ${isScanningCurrent ? 'animate-spin' : ''}`} />
      </button>
      {activeTab.url && (
        <button
          type="button"
          onClick={() => setXrayOpen(true)}
          className="hidden sm:inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary-container/60 px-2.5 py-1.5 text-xs font-semibold text-primary hover:bg-primary-container cursor-pointer shrink-0"
          title={s.xrayTitle}
        >
          <ScanSearch className="w-3.5 h-3.5 shrink-0" />
          <span>{s.xrayOpenBtn}</span>
        </button>
      )}
      {detectedMedia.length > 0 && (
        <button
          type="button"
          onClick={() => setMediaOpen(true)}
          className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1.5 text-xs font-medium text-on-primary cursor-pointer shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="tabular-nums">{formatNum(detectedMedia.length, arabicDigits)}</span>
        </button>
      )}
      <button
        type="button"
        onClick={() => setDownloadsPaneOpen((v) => !v)}
        className="hidden lg:flex rounded-full p-1.5 hover:bg-surface-container text-on-surface-variant cursor-pointer shrink-0"
        title={downloadsPaneOpen ? s.browserHidePanel : s.browserDownloadsPanel}
      >
        {downloadsPaneOpen ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
      </button>
      <button
        type="button"
        onClick={() => setPanel(panel === 'tabs' ? 'page' : 'tabs')}
        className="h-7 min-w-7 rounded-md border border-outline text-[11px] font-bold px-1.5 tabular-nums hover:bg-surface-container cursor-pointer shrink-0"
        aria-label={s.browserTabs}
      >
        {tabs.length}
      </button>
      <button type="button" onClick={() => setMenuOpen(true)} className="rounded-full p-1.5 hover:bg-surface-container cursor-pointer shrink-0" aria-label={s.actionMore}>
        <MoreVertical className="w-4 h-4 text-on-surface-variant" />
      </button>
    </div>
  );

  const subHeader = (title: string) => (
    <div className="flex items-center gap-2 border-b border-outline-variant/60 bg-surface-card px-4 py-3 shrink-0">
      <button type="button" onClick={() => setPanel('page')} className="rounded-full p-1.5 hover:bg-surface-container cursor-pointer">
        <BackIcon className="w-5 h-5" />
      </button>
      <h2 className="text-base font-semibold">{title}</h2>
    </div>
  );

  const renderMediaCard = (m: DetectedMedia) => (
    <div key={m.id} className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 flex items-center justify-between gap-3">
      <div className="min-w-0 space-y-1">
        <div className="flex items-center gap-2 flex-wrap">
          <FileText className="w-4 h-4 text-primary shrink-0" />
          <span className="text-sm font-semibold break-all"><FileNameText name={m.fileName} /></span>
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${m.kind === 'DRM' ? 'bg-error-container text-error' : 'bg-primary-container text-primary'}`}>
            {m.kind}{m.protectionSystem ? ` · ${m.protectionSystem}` : ''}
          </span>
        </div>
        <div dir="ltr" className="text-[11px] font-mono text-on-surface-variant truncate">{m.url}</div>
        <div className="text-xs text-on-surface-variant tabular-nums">
          {m.mimeType}{m.sizeBytes != null ? ` · ${formatItemBytes(m.sizeBytes, listPrefs.sizeUnits, arabicDigits)}` : ''}
        </div>
      </div>
      <button
        type="button"
        onClick={() => handOffMedia(m)}
        className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-medium cursor-pointer ${
          m.kind === 'DRM' ? 'border border-error/40 text-error bg-error-container/40' : 'bg-primary text-on-primary'
        }`}
      >
        {m.kind === 'DRM' ? s.errProtectedTitle : s.actionAddDownload}
      </button>
    </div>
  );

  return (
    <div className="flex h-full w-full overflow-hidden bg-bg">
      {/* Main browser column */}
      <div className="flex flex-1 min-w-0 flex-col relative">
        {!browserSettings.bottomAddressBar && addressBar}

        <div className="flex-1 overflow-y-auto pb-20 lg:pb-6">
          {panel === 'page' && (
            <div className="p-4 sm:p-6 max-w-3xl mx-auto space-y-6">
              {!activeTab.url ? (
                <>
                  <div className="space-y-1.5">
                    <h1 className="text-xl font-bold tracking-tight">{s.browserStartTitle}</h1>
                    <p className="text-sm text-on-surface-variant">{s.browserStartSubtitle}</p>
                  </div>

                  {/* Real public live URL tests */}
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-on-surface-variant">
                      <CheckCircle2 className="w-3.5 h-3.5 text-success" />
                      <span>{s.inspectPublicTests}</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {PUBLIC_TEST_LINKS.map((item, idx) => (
                        <button
                          key={item.url}
                          type="button"
                          onClick={() => navigateInTab(item.url, false, true)}
                          className="text-start rounded-2xl border border-primary/40 bg-primary-container/20 p-4 hover:border-primary transition-colors space-y-1.5 cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold">
                              {idx === 0 ? s.inspectPublicPdfLabel : s.inspectPublicArxivLabel}
                            </span>
                            <span className="rounded-full bg-primary-container px-2 py-0.5 text-[10px] font-semibold text-primary shrink-0">
                              {item.kind}
                            </span>
                          </div>
                          <div dir="ltr" className="text-xs font-mono text-on-surface-variant truncate">{item.url}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Built-in offline sample test pages */}
                  <div className="space-y-2.5">
                    <div className="text-xs font-semibold text-on-surface-variant">{s.browserSamplePages}</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {SAMPLE_BROWSER_PAGES.map((p) => (
                        <button
                          key={p.url}
                          type="button"
                          onClick={() => navigateInTab(p.url)}
                          className="text-start rounded-2xl border border-outline-variant/60 bg-surface-card p-4 hover:border-primary transition-colors space-y-1.5 cursor-pointer"
                        >
                          <div className="text-sm font-semibold">{p.title}</div>
                          <div dir="ltr" className="text-xs font-mono text-on-surface-variant truncate">{p.url}</div>
                          <div className="text-xs text-primary font-medium">
                            {fmt(s.browserMediaFound, formatNum(p.media.length, arabicDigits))}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-on-surface-variant">{s.browserBookmarks}</span>
                      <button type="button" onClick={() => setPanel('bookmarks')} className="text-xs text-primary hover:underline cursor-pointer">{s.actionMore}</button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {bookmarks.filter((b) => !b.isFolder).slice(0, 6).map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => b.url && navigateInTab(b.url)}
                          className="flex items-center gap-2.5 rounded-xl border border-outline-variant/60 bg-surface-card px-3.5 py-2.5 text-start hover:bg-surface-container cursor-pointer"
                        >
                          <Bookmark className="w-4 h-4 text-primary shrink-0" />
                          <div className="min-w-0">
                            <div className="text-sm font-medium truncate">{b.title}</div>
                            <div dir="ltr" className="text-[11px] font-mono text-on-surface-variant truncate">{b.url}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : currentSample ? (
                <div className="space-y-5">
                  <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-5 space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <h2 className="text-lg font-bold">{currentSample.title}</h2>
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setXrayOpen(true)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-primary/40 bg-primary-container/60 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary-container cursor-pointer"
                        >
                          <ScanSearch className="w-3.5 h-3.5" />
                          <span>{s.xrayOpenBtn}</span>
                        </button>
                        {browserSettings.adblockEnabled && (
                          <button
                            type="button"
                            onClick={() => openSettings('browser')}
                            className="inline-flex items-center gap-1 rounded-full bg-success-container px-2.5 py-0.5 text-xs font-medium text-success cursor-pointer"
                          >
                            <Shield className="w-3.5 h-3.5" />
                            <span>{s.browserAdblock}</span>
                          </button>
                        )}
                      </div>
                    </div>
                    <div dir="ltr" className="text-xs font-mono text-on-surface-variant">{currentSample.url}</div>
                  </div>

                  <div className="space-y-2.5">
                    <div className="text-xs font-semibold text-on-surface-variant">{fmt(s.browserMediaFound, formatNum(detectedMedia.length, arabicDigits))}</div>
                    {detectedMedia.map(renderMediaCard)}
                  </div>
                </div>
              ) : isScanningCurrent ? (
                <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-8 text-center space-y-3">
                  <Loader2 className="w-7 h-7 mx-auto text-primary animate-spin" />
                  <div className="text-sm font-medium">{s.inspectLoading}</div>
                  <div dir="ltr" className="text-xs font-mono text-on-surface-variant break-all">{activeTab.url}</div>
                </div>
              ) : currentInspect ? (
                (() => {
                  const meta = statusMeta(currentInspect.accessStatus);
                  const StatusIcon = meta.Icon;
                  return (
                    <div className="space-y-5">
                      <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-5 space-y-3">
                        <div className="flex items-start justify-between gap-3 flex-wrap">
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="inline-flex items-center gap-1 rounded-full bg-primary-container px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                                {s.inspectLiveBadge}
                              </span>
                              <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}>
                                <StatusIcon className="w-3.5 h-3.5" />
                                <span>{meta.label}</span>
                              </span>
                              <span className="rounded-full border border-outline-variant px-2 py-0.5 text-[11px] font-mono tabular-nums">
                                HTTP {currentInspect.httpStatus}
                              </span>
                            </div>
                            <h2 className="text-lg font-bold break-words">{currentInspect.title}</h2>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setXrayOpen(true)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary cursor-pointer"
                            >
                              <ScanSearch className="w-3.5 h-3.5" />
                              <span>{s.xrayOpenBtn}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => navigateInTab(activeTab.url, false, true)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-outline-variant bg-surface-container px-3 py-1.5 text-xs font-medium hover:bg-surface-container-high cursor-pointer"
                            >
                              <RotateCw className="w-3.5 h-3.5" />
                              <span>{s.inspectRescan}</span>
                            </button>
                          </div>
                        </div>

                        <div dir="ltr" className="text-xs font-mono text-on-surface-variant break-all">
                          {currentInspect.finalUrl}
                        </div>

                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-on-surface-variant tabular-nums pt-1 border-t border-outline-variant/40">
                          <span>{currentInspect.contentType}</span>
                          {currentInspect.contentLength != null && (
                            <span>{formatItemBytes(currentInspect.contentLength, listPrefs.sizeUnits, arabicDigits)}</span>
                          )}
                          <span>{currentInspect.resumable ? s.rowResumable : s.rowNotResumable}</span>
                          <span>{currentInspect.canEmbed ? s.inspectIframeAllowed : s.inspectIframeBlocked}</span>
                          {currentInspect.serverHint && <span dir="ltr" className="font-mono">{currentInspect.serverHint}</span>}
                        </div>

                        {meta.note && (
                          <div className="rounded-xl bg-surface-container/70 border border-outline-variant/60 p-3 text-xs leading-relaxed text-on-surface">
                            {meta.note}
                          </div>
                        )}

                        {currentInspect.accessStatus === 'PUBLIC' && currentInspect.media.length === 0 && (
                          <div className="rounded-xl bg-surface-container/70 border border-outline-variant/60 p-3 text-xs leading-relaxed text-on-surface-variant">
                            {s.inspectNoMediaFound}
                          </div>
                        )}

                        <div className="flex flex-wrap gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setPanel('netlog')}
                            className="rounded-xl border border-outline-variant bg-surface-container px-3 py-1.5 text-xs font-medium hover:bg-surface-container-high cursor-pointer"
                          >
                            {s.browserNetworkLog} ({formatNum(currentInspect.network.length, arabicDigits)})
                          </button>
                          <button
                            type="button"
                            onClick={() => navigateInTab('')}
                            className="rounded-xl border border-outline-variant px-3 py-1.5 text-xs font-medium hover:bg-surface-container cursor-pointer"
                          >
                            {s.actionBack}
                          </button>
                        </div>
                      </div>

                      {detectedMedia.length > 0 && (
                        <div className="space-y-2.5">
                          <div className="text-xs font-semibold text-on-surface-variant">
                            {fmt(s.browserMediaFound, formatNum(detectedMedia.length, arabicDigits))}
                          </div>
                          {detectedMedia.map(renderMediaCard)}
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : (
                <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-6 space-y-3 text-center">
                  <AlertTriangle className="w-8 h-8 mx-auto text-warning" />
                  <div className="text-sm font-semibold">{s.inspectErrorTitle}</div>
                  <div dir="ltr" className="text-xs font-mono break-all text-on-surface-variant">{activeTab.url}</div>
                  {currentInspectError && (
                    <p className="text-xs text-error leading-relaxed">{currentInspectError}</p>
                  )}
                  <div className="flex flex-wrap justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => navigateInTab(activeTab.url, false, true)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-medium text-on-primary cursor-pointer"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>{s.inspectRescan}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openAddModal(activeTab.url, activeTab.url)}
                      className="rounded-xl border border-outline-variant px-4 py-2 text-xs font-medium cursor-pointer"
                    >
                      {s.inspectTryDownloadDirect}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateInTab('')}
                      className="rounded-xl border border-outline-variant px-4 py-2 text-xs font-medium cursor-pointer"
                    >
                      {s.actionBack}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {panel === 'tabs' && (
            <div className="flex flex-col h-full">
              {subHeader(s.browserTabs)}
              <div className="p-4 space-y-3 max-w-2xl">
                <div className="flex gap-2">
                  <button type="button" onClick={() => addNewTab(false)} className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-medium text-on-primary cursor-pointer">
                    <Plus className="w-4 h-4" />
                    <span>{s.browserNewTab}</span>
                  </button>
                  <button type="button" onClick={() => addNewTab(true)} className="inline-flex items-center gap-1.5 rounded-xl border border-outline-variant bg-surface-card px-3.5 py-2 text-xs font-medium cursor-pointer">
                    <span>{s.browserIncognito}</span>
                  </button>
                </div>
                <div className="space-y-2">
                  {tabs.map((t) => (
                    <div
                      key={t.id}
                      onClick={() => { setActiveTabId(t.id); setAddressDraft(t.url); setPanel('page'); }}
                      className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 cursor-pointer ${
                        t.id === activeTabId ? 'border-primary bg-primary-container/30' : 'border-outline-variant/60 bg-surface-card'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">
                          {t.incognito ? `[${s.browserIncognito}] ` : ''}{t.title}
                        </div>
                        <div dir="ltr" className="text-xs font-mono text-on-surface-variant truncate">{t.url || 'about:blank'}</div>
                      </div>
                      <button type="button" onClick={(e) => { e.stopPropagation(); closeTab(t.id); }} className="p-1.5 rounded-full hover:bg-surface-container cursor-pointer">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {panel === 'bookmarks' && (
            <div className="flex flex-col h-full">
              {subHeader(s.browserBookmarks)}
              <div className="p-4 space-y-4 max-w-2xl">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input value={newBmTitle} onChange={(e) => setNewBmTitle(e.target.value)} placeholder="Title" className="rounded-xl border border-outline-variant bg-surface-card px-3 py-2 text-sm flex-1" />
                  <input dir="ltr" value={newBmUrl} onChange={(e) => setNewBmUrl(e.target.value)} placeholder="https://..." className="rounded-xl border border-outline-variant bg-surface-card px-3 py-2 text-xs font-mono flex-1" />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newBmTitle.trim()) return;
                      addBookmark({ parentId: null, isFolder: !newBmUrl.trim(), title: newBmTitle.trim(), url: newBmUrl.trim() || null });
                      setNewBmTitle('');
                      setNewBmUrl('');
                    }}
                    className="rounded-xl bg-primary px-4 py-2 text-xs font-medium text-on-primary cursor-pointer"
                  >
                    {s.actionSave}
                  </button>
                </div>
                <div className="space-y-1.5">
                  {bookmarks.map((b) => (
                    <div key={b.id} className="flex items-center justify-between gap-2 rounded-xl border border-outline-variant/60 bg-surface-card px-3.5 py-2.5">
                      <button type="button" onClick={() => b.url && navigateInTab(b.url)} className="text-start min-w-0 flex-1 cursor-pointer">
                        <div className="text-sm font-medium truncate">{b.isFolder ? `📁 ${b.title}` : b.title}</div>
                        {b.url && <div dir="ltr" className="text-[11px] font-mono text-on-surface-variant truncate">{b.url}</div>}
                      </button>
                      <button type="button" onClick={() => deleteBookmark(b.id)} className="p-1.5 text-on-surface-variant hover:text-error cursor-pointer">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {panel === 'history' && (
            <div className="flex flex-col h-full">
              {subHeader(s.browserHistory)}
              <div className="p-4 space-y-3 max-w-2xl">
                <button type="button" onClick={clearHistory} className="rounded-xl border border-outline-variant bg-surface-card px-3.5 py-2 text-xs font-medium text-error cursor-pointer">
                  {s.browserClearHistory}
                </button>
                {history.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => navigateInTab(h.url)}
                    className="w-full text-start rounded-xl border border-outline-variant/60 bg-surface-card px-3.5 py-2.5 hover:bg-surface-container cursor-pointer"
                  >
                    <div className="text-sm font-medium truncate">{h.title}</div>
                    <div dir="ltr" className="text-xs font-mono text-on-surface-variant truncate">{h.url}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {panel === 'netlog' && (
            <div className="flex flex-col h-full">
              {subHeader(s.browserNetworkLog)}
              <div className="p-4 space-y-3 max-w-3xl">
                <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input type="checkbox" checked={mediaOnlyLog} onChange={(e) => setMediaOnlyLog(e.target.checked)} className="accent-primary" />
                  <span>Media only</span>
                </label>
                <div className="space-y-1.5">
                  {currentNetworkLog.length === 0 ? (
                    <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-6 text-center space-y-1.5">
                      <Globe className="w-6 h-6 text-on-surface-variant mx-auto opacity-60" />
                      <div className="text-sm font-medium">{isRtl ? 'لا توجد طلبات مسجلة لهذه الصفحة بعد' : 'No network requests recorded for this tab yet'}</div>
                      <p className="text-xs text-on-surface-variant">
                        {isRtl
                          ? 'افتح رابطاً عاماً أو صفحة معاينة لعرض الطلبات الحقيقية المسجلة هنا.'
                          : 'Navigate to a public URL or sample page to inspect its recorded network requests here.'}
                      </p>
                    </div>
                  ) : currentNetworkLog.filter((n) => !mediaOnlyLog || n.kind !== 'NONE').length === 0 ? (
                    <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-5 text-center text-xs text-on-surface-variant">
                      {isRtl ? 'لا توجد طلبات وسائط ضمن سجل هذه الصفحة.' : 'No media requests in this page log.'}
                    </div>
                  ) : (
                    currentNetworkLog
                      .filter((n) => !mediaOnlyLog || n.kind !== 'NONE')
                      .map((n) => (
                        <div key={n.id} className="rounded-xl border border-outline-variant/60 bg-surface-card px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <div dir="ltr" className="font-mono truncate">{n.method} {n.url}</div>
                            <div className="text-[11px] text-on-surface-variant tabular-nums">
                              {n.blocked ? (isRtl ? 'محظور' : 'BLOCKED') : `HTTP ${n.status}`} · {n.contentType} · {n.elapsedMillis}ms
                            </div>
                          </div>
                          {n.kind !== 'NONE' && (
                            <button
                              type="button"
                              onClick={() => (n.kind === 'HLS' || n.kind === 'DASH' ? openStreamPicker(n.url, activeTab.url || undefined) : openAddModal(n.url, activeTab.url || undefined))}
                              className="shrink-0 rounded-lg bg-primary-container px-2.5 py-1 font-medium text-primary cursor-pointer"
                            >
                              {n.kind}
                            </button>
                          )}
                        </div>
                      ))
                  )}
                </div>
              </div>
            </div>
          )}

          {panel === 'watchers' && (
            <div className="flex flex-col h-full">
              {subHeader(s.watchTitle)}
              <div className="p-4 space-y-3 max-w-2xl">
                <p className="text-xs text-on-surface-variant">
                  {isRtl
                    ? 'يتم إعادة فحص الصفحات المراقبة تلقائيًا أثناء فتح التطبيق وعرض الملفات المضافة أو المحذوفة.'
                    : 'Watched pages are re-scanned on schedule while the app is open, recording added or removed file diffs.'}
                </p>
                {pageWatches.length === 0 ? (
                  <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-6 text-center space-y-1.5">
                    <Bell className="w-7 h-7 mx-auto text-on-surface-variant" />
                    <div className="text-sm font-medium">{s.watchEmpty}</div>
                    <p className="text-xs text-on-surface-variant">
                      {isRtl
                        ? 'افتح أي صفحة ثم اضغط «تحليل عميق» لتفعيل مراقبة التحديثات.'
                        : 'Open any page, launch Deep Scan, and toggle Watch page to track updates.'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {pageWatches.map((w) => (
                      <div key={w.id} className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <button type="button" onClick={() => navigateInTab(w.url)} className="text-start min-w-0 flex-1 cursor-pointer">
                            <div className="text-sm font-semibold truncate">{w.title}</div>
                            <div dir="ltr" className="text-[11px] font-mono text-on-surface-variant truncate">{w.url}</div>
                          </button>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <select
                              value={w.intervalMinutes}
                              onChange={(e) => updatePageWatch(w.id, { intervalMinutes: Number(e.target.value) as 15 | 60 | 360 | 1440 })}
                              className="rounded-lg border border-outline-variant bg-surface-container px-2 py-1 text-[11px]"
                            >
                              <option value={15}>15m</option>
                              <option value={60}>1h</option>
                              <option value={360}>6h</option>
                              <option value={1440}>24h</option>
                            </select>
                            <input
                              type="checkbox"
                              checked={w.enabled}
                              onChange={(e) => updatePageWatch(w.id, { enabled: e.target.checked })}
                              className="w-4 h-4 accent-primary cursor-pointer"
                            />
                            <button
                              type="button"
                              onClick={() => removePageWatch(w.id)}
                              className="p-1.5 text-on-surface-variant hover:text-error cursor-pointer"
                              aria-label={s.actionDelete}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-on-surface-variant tabular-nums">
                          <span>
                            {w.lastResourceUrls.length} {isRtl ? 'ملفات معروفة' : 'known files'}
                            {w.lastCheckedAtMillis ? ` · ${new Date(w.lastCheckedAtMillis).toLocaleTimeString()}` : ''}
                            {w.lastError ? ` · ${w.lastError}` : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() => { void runPageWatchNow(w.id); }}
                            className="inline-flex items-center gap-1 rounded-lg border border-outline-variant px-2.5 py-1 text-[11px] font-medium hover:bg-surface-container cursor-pointer"
                          >
                            <RotateCw className="w-3 h-3" />
                            <span>{s.watchCheckNow}</span>
                          </button>
                        </div>
                        {w.history.length > 0 && (
                          <div className="space-y-1 pt-1 border-t border-outline-variant/40 text-[11px]">
                            {w.history.slice(0, 4).map((ev) => (
                              <div key={ev.id} className="space-y-0.5">
                                <div className="text-on-surface-variant tabular-nums">
                                  {new Date(ev.checkedAtMillis).toLocaleString()} ·{' '}
                                  <span className="text-success">+{ev.addedUrls.length}</span> /{' '}
                                  <span className="text-error">-{ev.removedUrls.length}</span>
                                </div>
                                {ev.addedUrls.slice(0, 3).map((u) => (
                                  <button
                                    key={u}
                                    type="button"
                                    onClick={() => openAddModal(u, w.url)}
                                    dir="ltr"
                                    className="block w-full text-start font-mono text-success truncate hover:underline cursor-pointer"
                                  >
                                    + {u}
                                  </button>
                                ))}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Mobile floating live downloads bar */}
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          aria-label={s.browserDownloadsPanel}
          className={`lg:hidden fixed ${browserSettings.bottomAddressBar ? 'bottom-32' : 'bottom-[74px]'} end-3 z-20 inline-flex items-center gap-1.5 rounded-full bg-surface-card/95 backdrop-blur border border-outline-variant px-3 py-1.5 text-xs font-semibold shadow-md cursor-pointer`}
        >
          <Download className="w-3.5 h-3.5 text-primary" />
          <span className="tabular-nums">{formatNum(totalActiveCount, arabicDigits)} · {speedText}</span>
        </button>

        {browserSettings.bottomAddressBar && addressBar}
      </div>

      {/* Desktop docked live Downloads side panel */}
      {downloadsPaneOpen && (
        <aside className="hidden lg:flex w-[320px] xl:w-[360px] flex-col border-s border-outline-variant/60 bg-surface-card shrink-0">
          {liveQueueContent}
        </aside>
      )}

      {/* Mobile live downloads drawer */}
      <Modal open={mobileDrawerOpen} onClose={() => setMobileDrawerOpen(false)} title={s.browserDownloadsPanel} maxWidth="max-w-md">
        <div className="h-[55vh] -mx-5 -my-4">{liveQueueContent}</div>
      </Modal>

      {/* Browser menu modal — settings links directly to Unified Settings Center */}
      <Modal open={menuOpen} onClose={() => setMenuOpen(false)} title={s.navBrowser} maxWidth="max-w-xs">
        <div className="space-y-1">
          {[
            { label: s.browserBookmarks, icon: Bookmark, action: () => setPanel('bookmarks') },
            { label: s.browserHistory, icon: History, action: () => setPanel('history') },
            { label: `${s.watchTitle} (${pageWatches.length})`, icon: Bell, action: () => setPanel('watchers') },
            { label: s.browserNetworkLog, icon: Globe, action: () => setPanel('netlog') },
          ].map((entry) => {
            const Ico = entry.icon;
            return (
              <button
                key={entry.label}
                type="button"
                onClick={() => { entry.action(); setMenuOpen(false); }}
                className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm hover:bg-surface-container cursor-pointer"
              >
                <Ico className="w-4 h-4 text-on-surface-variant" />
                <span>{entry.label}</span>
              </button>
            );
          })}
          <div className="my-1.5 border-t border-outline-variant/60" />
          <button
            type="button"
            onClick={() => {
              copyText(
                JS_DOM_COLLECTOR_BOOKMARKLET,
                isRtl
                  ? 'تم نسخ أداة جمع روابط JavaScript (Bookmarklet)'
                  : 'Copied JS DOM Collector Bookmarklet',
              );
              setMenuOpen(false);
            }}
            className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm hover:bg-surface-container cursor-pointer text-on-surface"
          >
            <ScanSearch className="w-4 h-4 text-primary" />
            <span className="truncate">{isRtl ? 'نسخ أداة جمع روابط JS' : 'Copy JS DOM Collector'}</span>
          </button>
          <button
            type="button"
            onClick={() => { setMenuOpen(false); openSettings('browser'); }}
            className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm hover:bg-surface-container cursor-pointer text-primary font-medium"
          >
            <Sliders className="w-4 h-4" />
            <span>{s.browserSettings} · {s.browserAdblock}</span>
          </button>
        </div>
      </Modal>

      {/* Detected media modal */}
      <Modal open={mediaOpen} onClose={() => setMediaOpen(false)} title={fmt(s.browserMediaFound, detectedMedia.length)}>
        <div className="space-y-2.5">
          {detectedMedia.map((m) => (
            <div key={m.id} className="flex items-center justify-between gap-2 rounded-xl border border-outline-variant/60 bg-surface-container/60 p-3">
              <div className="min-w-0">
                <div className="text-sm font-medium truncate">{m.fileName}</div>
                <div className="text-xs text-on-surface-variant">{m.kind}{m.protectionSystem ? ` · ${m.protectionSystem}` : ''}</div>
              </div>
              <button type="button" onClick={() => handOffMedia(m)} className="shrink-0 rounded-xl bg-primary px-3 py-1.5 text-xs font-medium text-on-primary cursor-pointer">
                {m.kind === 'DRM' ? <ShieldAlert className="w-4 h-4" /> : s.actionAddDownload}
              </button>
            </div>
          ))}
        </div>
      </Modal>

      <XrayInspectorModal
        open={xrayOpen}
        url={activeTab.url}
        onClose={() => setXrayOpen(false)}
        initialSample={currentSample}
      />
    </div>
  );
}
