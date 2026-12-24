import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bell,
  Bookmark,
  BookOpen,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  EyeOff,
  FileText,
  Globe,
  History,
  Home,
  LayoutPanelTop,
  Link2,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  MoreVertical,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  Plus,
  RotateCw,
  ScanSearch,
  Search,
  Shield,
  ShieldAlert,
  Sliders,
  Sparkles,
  Star,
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
import {
  buildSearchTabUrl,
  classifyAddressInput,
  parseSearchTabUrl,
} from '../logic/browserAddress';
import { ACTIVE_STATES, canPause, canResume } from '../logic/listLogic';
import { usePowerFast } from '../store/usePowerFastStore';
import { FileNameText, formatItemBytes, formatItemSpeed, Modal, SegmentMiniBar } from './Common';
import { XrayInspectorModal } from './XrayInspectorModal';
import { ResourceExplorerModal } from './ResourceExplorerModal';
import { fmt } from '../i18n/strings';
import { JS_DOM_COLLECTOR_BOOKMARKLET } from '../logic/trackerHosts';

type BrowserPanel = 'page' | 'tabs' | 'bookmarks' | 'history' | 'netlog' | 'watchers';
type PageViewMode = 'reader' | 'media' | 'iframe';
type SearchSourceFilter =
  | 'all'
  | 'google'
  | 'brave'
  | 'serper'
  | 'tavily'
  | 'duckduckgo'
  | 'wikipedia'
  | 'archive'
  | 'github';

interface BrowserTab {
  id: string;
  title: string;
  url: string;
  incognito: boolean;
  historyStack: string[];
  historyIndex: number;
}

interface SearchResultItem {
  id: string;
  title: string;
  url: string;
  displayUrl: string;
  snippet: string;
  source: Exclude<SearchSourceFilter, 'all'>;
  sourceLabel: string;
  kind: 'web' | 'wiki' | 'archive' | 'repo';
  mediaType?: string;
}

interface SearchResponsePayload {
  query: string;
  engine: string;
  externalSearchUrl: string;
  results: SearchResultItem[];
  sourcesUsed: string[];
  configuredWebProviders?: Array<'brave' | 'google' | 'serper' | 'tavily'>;
  note?: string;
}

type ReaderBlock =
  | { type: 'h1' | 'h2' | 'h3'; text: string }
  | { type: 'p'; text: string }
  | { type: 'li'; text: string };

interface PageReaderLink {
  text: string;
  url: string;
  isDownloadable: boolean;
}

interface PageReaderPayload {
  url: string;
  finalUrl: string;
  title: string;
  description: string;
  siteName: string;
  lang: string;
  dir: 'rtl' | 'ltr' | 'auto';
  blocks: ReaderBlock[];
  links: PageReaderLink[];
}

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

const TABS_STORAGE_KEY = 'powerfast_browser_tabs_v2';

function makeTab(id: string, title: string, url: string, incognito: boolean): BrowserTab {
  return {
    id,
    title,
    url,
    incognito,
    historyStack: [url],
    historyIndex: 0,
  };
}

function normalizeStoredTab(raw: unknown, fallbackTitle: string): BrowserTab | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id ? obj.id : `t-${Date.now()}`;
  const url = typeof obj.url === 'string' ? obj.url : '';
  const title = typeof obj.title === 'string' && obj.title ? obj.title : fallbackTitle;
  const incognito = obj.incognito === true;
  const stack = Array.isArray(obj.historyStack)
    ? obj.historyStack.filter((u): u is string => typeof u === 'string').slice(-30)
    : [url];
  const safeStack = stack.length > 0 ? stack : [url];
  const idx =
    typeof obj.historyIndex === 'number' && obj.historyIndex >= 0 && obj.historyIndex < safeStack.length
      ? obj.historyIndex
      : safeStack.length - 1;
  return { id, title, url, incognito, historyStack: safeStack, historyIndex: idx };
}

function friendlyAddress(url: string): string {
  const parsed = parseSearchTabUrl(url);
  return parsed ? parsed.query : url;
}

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

  const [tabs, setTabs] = useState<BrowserTab[]>(() => {
    if (browserSettings.rememberTabs) {
      try {
        const raw = localStorage.getItem(TABS_STORAGE_KEY) || localStorage.getItem('powerfast_browser_tabs_v1');
        if (raw) {
          const parsed = JSON.parse(raw) as { tabs?: unknown[] };
          if (Array.isArray(parsed.tabs) && parsed.tabs.length > 0) {
            const cleaned = parsed.tabs
              .map((t) => normalizeStoredTab(t, s.browserStartTitle))
              .filter((t): t is BrowserTab => t !== null)
              .slice(0, 20);
            if (cleaned.length > 0) return cleaned;
          }
        }
      } catch {
        // ignore corrupt storage
      }
    }
    return [makeTab('t-1', s.browserStartTitle, '', false)];
  });

  const [activeTabId, setActiveTabId] = useState(() => {
    if (browserSettings.rememberTabs) {
      try {
        const raw = localStorage.getItem(TABS_STORAGE_KEY) || localStorage.getItem('powerfast_browser_tabs_v1');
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
    const timer = window.setTimeout(() => {
      try {
        if (browserSettings.rememberTabs) {
          const nonIncognito = tabs.filter((t) => !t.incognito);
          const safeTabs = nonIncognito.length > 0 ? nonIncognito : [makeTab('t-1', s.browserStartTitle, '', false)];
          localStorage.setItem(TABS_STORAGE_KEY, JSON.stringify({ tabs: safeTabs, activeTabId }));
        } else {
          localStorage.removeItem(TABS_STORAGE_KEY);
        }
      } catch {
        // ignore quota errors
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [tabs, activeTabId, browserSettings.rememberTabs, s.browserStartTitle]);

  const [addressDraft, setAddressDraft] = useState('');
  const [panel, setPanel] = useState<BrowserPanel>('page');
  const [menuOpen, setMenuOpen] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [xrayOpen, setXrayOpen] = useState(false);
  const [explorerOpen, setExplorerOpen] = useState(false);
  const [mediaOnlyLog, setMediaOnlyLog] = useState(false);
  // Default closed so the browser opens as a clean, full-page Chrome-style viewport
  const [downloadsPaneOpen, setDownloadsPaneOpen] = useState(false);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [newBmTitle, setNewBmTitle] = useState('');
  const [newBmUrl, setNewBmUrl] = useState('');
  const [sourceFilter, setSourceFilter] = useState<SearchSourceFilter>('all');

  // Live inspection cache keyed by URL (bounded to keep phone/tablet RAM lean)
  const [inspectResults, setInspectResults] = useState<Record<string, InspectResult>>({});
  const [inspectErrors, setInspectErrors] = useState<Record<string, string>>({});
  const [inspectLoadingUrl, setInspectLoadingUrl] = useState<string | null>(null);
  const [viewModeByUrl, setViewModeByUrl] = useState<Record<string, PageViewMode>>({});
  const abortRef = useRef<AbortController | null>(null);

  // Fast in-app reader cache keyed by URL (bounded)
  const [readerResults, setReaderResults] = useState<Record<string, PageReaderPayload>>({});
  const [readerErrors, setReaderErrors] = useState<Record<string, string>>({});
  const [readerLoadingUrl, setReaderLoadingUrl] = useState<string | null>(null);
  const readerAbortRef = useRef<AbortController | null>(null);

  // Live search cache keyed by pf-search:// URL (bounded)
  const [searchResults, setSearchResults] = useState<Record<string, SearchResponsePayload>>({});
  const [searchErrors, setSearchErrors] = useState<Record<string, string>>({});
  const [searchLoadingUrl, setSearchLoadingUrl] = useState<string | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);

  // Refs for instant scroll-to-top, in-flight request dedup, and hover/focus prefetching
  const contentScrollRef = useRef<HTMLDivElement | null>(null);
  const activeInspectRef = useRef<string | null>(null);
  const activeReaderRef = useRef<string | null>(null);
  const activeSearchRef = useRef<string | null>(null);
  const prefetchedUrlsRef = useRef<Set<string>>(new Set());
  const prefetchTimerRef = useRef<number | null>(null);
  const readerResultsRef = useRef<Record<string, PageReaderPayload>>({});
  readerResultsRef.current = readerResults;

  const setBoundedEntry = useCallback(<T,>(
    prev: Record<string, T>,
    entries: Array<[string, T]>,
    maxEntries = 24,
  ): Record<string, T> => {
    const next: Record<string, T> = { ...prev };
    for (const [k, v] of entries) {
      delete next[k];
      next[k] = v;
    }
    const keys = Object.keys(next);
    if (keys.length > maxEntries) {
      for (let i = 0; i < keys.length - maxEntries; i++) {
        delete next[keys[i]];
      }
    }
    return next;
  }, []);

  const activeTab = useMemo(() => tabs.find((t) => t.id === activeTabId) ?? tabs[0], [tabs, activeTabId]);
  const currentSearchMeta = useMemo(() => parseSearchTabUrl(activeTab.url), [activeTab.url]);
  const isSearchTab = Boolean(currentSearchMeta);
  const currentSearchData = activeTab.url ? searchResults[activeTab.url] ?? null : null;
  const currentSearchError = activeTab.url ? searchErrors[activeTab.url] ?? null : null;
  const isSearchingCurrent = Boolean(activeTab.url && searchLoadingUrl === activeTab.url);

  const currentSample = useMemo(
    () => (isSearchTab ? null : SAMPLE_BROWSER_PAGES.find((p) => p.url === activeTab.url) ?? null),
    [activeTab.url, isSearchTab],
  );
  const currentInspect = activeTab.url && !isSearchTab ? inspectResults[activeTab.url] ?? null : null;
  const currentInspectError = activeTab.url && !isSearchTab ? inspectErrors[activeTab.url] ?? null : null;
  const isScanningCurrent = Boolean(activeTab.url && !isSearchTab && inspectLoadingUrl === activeTab.url);

  const currentReader =
    activeTab.url && !isSearchTab
      ? readerResults[currentInspect?.finalUrl ?? activeTab.url] ?? readerResults[activeTab.url] ?? null
      : null;
  const currentReaderError =
    activeTab.url && !isSearchTab
      ? readerErrors[currentInspect?.finalUrl ?? activeTab.url] ?? readerErrors[activeTab.url] ?? null
      : null;
  const isLoadingReader = Boolean(
    activeTab.url &&
      !isSearchTab &&
      (readerLoadingUrl === activeTab.url || (currentInspect?.finalUrl && readerLoadingUrl === currentInspect.finalUrl)),
  );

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

  const canGoBack = activeTab.historyIndex > 0;
  const canGoForward = activeTab.historyIndex < activeTab.historyStack.length - 1;
  const activeBookmark = useMemo(
    () => (activeTab.url && !isSearchTab ? bookmarks.find((b) => !b.isFolder && b.url === activeTab.url) ?? null : null),
    [activeTab.url, bookmarks, isSearchTab],
  );

  const runPageReader = useCallback(
    async (targetUrl: string) => {
      if (!isHttpUrl(targetUrl)) return;
      if (activeReaderRef.current === targetUrl) return;
      if (readerAbortRef.current) readerAbortRef.current.abort();
      const controller = new AbortController();
      readerAbortRef.current = controller;
      activeReaderRef.current = targetUrl;

      setReaderLoadingUrl(targetUrl);
      setReaderErrors((prev) => {
        if (!(targetUrl in prev)) return prev;
        const copy = { ...prev };
        delete copy[targetUrl];
        return copy;
      });

      try {
        const res = await fetch(`/api/page-reader?url=${encodeURIComponent(targetUrl)}`, {
          signal: controller.signal,
        });
        const data = (await res.json()) as PageReaderPayload & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || `HTTP ${res.status}`);
        }
        setReaderResults((prev) =>
          setBoundedEntry(prev, data.finalUrl !== targetUrl ? [[targetUrl, data], [data.finalUrl, data]] : [[targetUrl, data]], 24),
        );
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const msg = err instanceof Error ? err.message : 'Unable to load page';
        setReaderErrors((prev) => setBoundedEntry(prev, [[targetUrl, msg]], 16));
      } finally {
        if (readerAbortRef.current === controller) {
          readerAbortRef.current = null;
          activeReaderRef.current = null;
          setReaderLoadingUrl((curr) => (curr === targetUrl ? null : curr));
        }
      }
    },
    [setBoundedEntry],
  );

  const cancelScheduledPrefetch = useCallback(() => {
    if (prefetchTimerRef.current !== null) {
      window.clearTimeout(prefetchTimerRef.current);
      prefetchTimerRef.current = null;
    }
  }, []);

  const schedulePrefetch = useCallback(
    (targetUrl: string) => {
      if (!isHttpUrl(targetUrl)) return;
      if (readerResults[targetUrl] || prefetchedUrlsRef.current.has(targetUrl)) return;
      if (/\.(?:pdf|mp4|mkv|webm|mov|avi|mp3|m4a|wav|zip|rar|7z|tar|gz|iso|exe|apk|dmg|msi|m3u8|mpd)(?:[?#]|$)/i.test(targetUrl)) {
        return;
      }
      cancelScheduledPrefetch();
      prefetchTimerRef.current = window.setTimeout(() => {
        prefetchTimerRef.current = null;
        if (prefetchedUrlsRef.current.size >= 40) {
          prefetchedUrlsRef.current.clear();
        }
        prefetchedUrlsRef.current.add(targetUrl);
        fetch(`/api/page-reader?url=${encodeURIComponent(targetUrl)}`)
          .then(async (res) => {
            if (!res.ok) return;
            const data = (await res.json()) as PageReaderPayload;
            if (!data?.finalUrl) return;
            setReaderResults((prev) =>
              setBoundedEntry(
                prev,
                data.finalUrl !== targetUrl ? [[targetUrl, data], [data.finalUrl, data]] : [[targetUrl, data]],
                24,
              ),
            );
          })
          .catch(() => {
            prefetchedUrlsRef.current.delete(targetUrl);
          });
      }, 120);
    },
    [cancelScheduledPrefetch, readerResults, setBoundedEntry],
  );

  const runLiveInspect = useCallback(
    async (targetUrl: string, tabIdForTitle: string, incognito: boolean) => {
      if (!isHttpUrl(targetUrl)) return;
      if (activeInspectRef.current === targetUrl) return;
      if (abortRef.current) abortRef.current.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      activeInspectRef.current = targetUrl;

      setInspectLoadingUrl(targetUrl);
      setInspectErrors((prev) => {
        if (!(targetUrl in prev)) return prev;
        const copy = { ...prev };
        delete copy[targetUrl];
        return copy;
      });

      // Kick off fast in-app page reader in parallel unless already prefetched/cached!
      if (!readerResultsRef.current[targetUrl]) {
        void runPageReader(targetUrl);
      }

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
        setInspectResults((prev) => setBoundedEntry(prev, [[targetUrl, data]], 24));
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
        setInspectErrors((prev) => setBoundedEntry(prev, [[targetUrl, msg]], 16));
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          activeInspectRef.current = null;
          setInspectLoadingUrl((curr) => (curr === targetUrl ? null : curr));
        }
      }
    },
    [
      browserSettings.adblockEnabled,
      browserSettings.blockedHosts,
      recordBlockedForUrl,
      recordHistory,
      runPageReader,
      s.inspectErrorTitle,
      setBoundedEntry,
      sitePermissions,
    ],
  );

  const runLiveSearch = useCallback(
    async (query: string, tabUrl: string, tabIdForTitle: string, incognito: boolean) => {
      const trimmed = query.trim();
      if (!trimmed) return;
      if (activeSearchRef.current === tabUrl) return;
      if (searchAbortRef.current) searchAbortRef.current.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;
      activeSearchRef.current = tabUrl;

      setSearchLoadingUrl(tabUrl);
      setSourceFilter('all');
      setSearchErrors((prev) => {
        if (!(tabUrl in prev)) return prev;
        const copy = { ...prev };
        delete copy[tabUrl];
        return copy;
      });

      try {
        const lang = isRtl ? 'ar' : 'en';
        const engine = browserSettings.searchEngine || 'DUCKDUCKGO';
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(trimmed)}&lang=${encodeURIComponent(lang)}&engine=${encodeURIComponent(engine)}`,
          { signal: controller.signal },
        );
        const data = (await res.json()) as SearchResponsePayload & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || `HTTP ${res.status}`);
        }
        setSearchResults((prev) => setBoundedEntry(prev, [[tabUrl, data]], 20));
        const resolvedTitle = isRtl ? `بحث: ${trimmed}` : `Search: ${trimmed}`;
        setTabs((prev) => prev.map((t) => (t.id === tabIdForTitle && t.url === tabUrl ? { ...t, title: resolvedTitle } : t)));
        if (!incognito) {
          recordHistory(resolvedTitle, tabUrl);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const msg = err instanceof Error ? err.message : (isRtl ? 'تعذّر تنفيذ البحث الآن' : 'Search failed.');
        setSearchErrors((prev) => setBoundedEntry(prev, [[tabUrl, msg]], 16));
      } finally {
        if (searchAbortRef.current === controller) {
          searchAbortRef.current = null;
          activeSearchRef.current = null;
          setSearchLoadingUrl((curr) => (curr === tabUrl ? null : curr));
        }
      }
    },
    [browserSettings.searchEngine, isRtl, recordHistory, setBoundedEntry],
  );

  useEffect(() => {
    return () => {
      cancelScheduledPrefetch();
      if (abortRef.current) abortRef.current.abort();
      if (readerAbortRef.current) readerAbortRef.current.abort();
      if (searchAbortRef.current) searchAbortRef.current.abort();
    };
  }, [cancelScheduledPrefetch]);

  // Restore addressDraft, reset scroll smoothly, and auto-reload active tab on refresh or tab switch
  useEffect(() => {
    contentScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
    const parsed = parseSearchTabUrl(activeTab.url);
    if (parsed) {
      setAddressDraft(parsed.query);
      if (
        !searchResults[activeTab.url] &&
        activeSearchRef.current !== activeTab.url &&
        searchLoadingUrl !== activeTab.url &&
        !searchErrors[activeTab.url]
      ) {
        void runLiveSearch(parsed.query, activeTab.url, activeTab.id, activeTab.incognito);
      }
      return;
    }
    if (activeTab.url && isHttpUrl(activeTab.url)) {
      setAddressDraft(activeTab.url);
      const isSample = SAMPLE_BROWSER_PAGES.some((p) => p.url === activeTab.url);
      if (
        !isSample &&
        !inspectResults[activeTab.url] &&
        activeInspectRef.current !== activeTab.url &&
        inspectLoadingUrl !== activeTab.url &&
        !inspectErrors[activeTab.url]
      ) {
        void runLiveInspect(activeTab.url, activeTab.id, activeTab.incognito);
      }
      return;
    }
    setAddressDraft('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab.id, activeTab.url]);

  const loadDestination = (
    destUrl: string,
    title: string,
    opts: { openInNewTab?: boolean; forceRescan?: boolean; recordNav?: boolean },
  ) => {
    const recordNav = opts.recordNav !== false;
    let targetTabId = activeTab.id;
    let incognito = activeTab.incognito;

    if (opts.openInNewTab) {
      const id = `t-${Date.now()}-${Math.floor(Math.random() * 100)}`;
      targetTabId = id;
      incognito = false;
      setTabs((prev) => [...prev, makeTab(id, title, destUrl, false)]);
      setActiveTabId(id);
    } else {
      setTabs((prev) =>
        prev.map((t) => {
          if (t.id !== activeTab.id) return t;
          if (!recordNav) return { ...t, url: destUrl, title };
          if (t.url === destUrl) return { ...t, title };
          const sliced = t.historyStack.slice(0, t.historyIndex + 1);
          const nextStack = [...sliced, destUrl].slice(-30);
          return {
            ...t,
            url: destUrl,
            title,
            historyStack: nextStack,
            historyIndex: nextStack.length - 1,
          };
        }),
      );
    }

    setAddressDraft(friendlyAddress(destUrl));
    setPanel('page');

    if (!destUrl) {
      if (abortRef.current) abortRef.current.abort();
      if (readerAbortRef.current) readerAbortRef.current.abort();
      if (searchAbortRef.current) searchAbortRef.current.abort();
      activeInspectRef.current = null;
      activeReaderRef.current = null;
      activeSearchRef.current = null;
      setInspectLoadingUrl(null);
      setReaderLoadingUrl(null);
      setSearchLoadingUrl(null);
      return;
    }

    const parsedSearch = parseSearchTabUrl(destUrl);
    if (parsedSearch) {
      if (abortRef.current) abortRef.current.abort();
      if (readerAbortRef.current) readerAbortRef.current.abort();
      activeInspectRef.current = null;
      activeReaderRef.current = null;
      setInspectLoadingUrl(null);
      setReaderLoadingUrl(null);
      if (opts.forceRescan || !searchResults[destUrl]) {
        void runLiveSearch(parsedSearch.query, destUrl, targetTabId, incognito);
      } else if (!incognito) {
        recordHistory(title, destUrl);
      }
      return;
    }

    if (searchAbortRef.current) searchAbortRef.current.abort();
    activeSearchRef.current = null;
    setSearchLoadingUrl(null);

    const sample = SAMPLE_BROWSER_PAGES.find((p) => p.url === destUrl);
    if (sample) {
      if (!incognito) recordHistory(sample.title, destUrl);
      if (browserSettings.adblockEnabled) {
        const blocked = sample.network.filter((n) => n.blocked).length;
        if (blocked > 0) recordBlockedForUrl(destUrl, blocked);
      }
      return;
    }

    if (opts.forceRescan || !inspectResults[destUrl]) {
      void runLiveInspect(destUrl, targetTabId, incognito);
    } else {
      if (!readerResults[destUrl] && !readerErrors[destUrl]) {
        void runPageReader(destUrl);
      }
      if (!incognito) {
        recordHistory(inspectResults[destUrl].title || title, destUrl);
      }
    }
  };

  const navigateInTab = (raw: string, openInNewTab = false, forceRescan = false) => {
    const trimmed = raw.trim();
    const existingSearch = parseSearchTabUrl(trimmed);
    if (existingSearch) {
      const searchUrl = buildSearchTabUrl(existingSearch.query, existingSearch.engine);
      const title = isRtl ? `بحث: ${existingSearch.query}` : `Search: ${existingSearch.query}`;
      loadDestination(searchUrl, title, { openInNewTab, forceRescan });
      return;
    }

    const classified = classifyAddressInput(trimmed);
    if (classified.kind === 'empty') {
      loadDestination('', s.browserStartTitle, { openInNewTab: false, forceRescan: false });
      return;
    }

    if (classified.kind === 'search') {
      const searchUrl = buildSearchTabUrl(classified.query, browserSettings.searchEngine);
      const title = isRtl ? `بحث: ${classified.query}` : `Search: ${classified.query}`;
      loadDestination(searchUrl, title, { openInNewTab, forceRescan });
      return;
    }

    const sample = SAMPLE_BROWSER_PAGES.find((p) => p.url === classified.url);
    loadDestination(classified.url, sample?.title ?? classified.url, { openInNewTab, forceRescan });
  };

  const goBackInTab = () => {
    if (!canGoBack) return;
    const nextIdx = activeTab.historyIndex - 1;
    const dest = activeTab.historyStack[nextIdx];
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? {
              ...t,
              url: dest,
              historyIndex: nextIdx,
              title: dest ? (inspectResults[dest]?.title ?? (parseSearchTabUrl(dest)?.query || dest)) : s.browserStartTitle,
            }
          : t,
      ),
    );
    setAddressDraft(friendlyAddress(dest));
    setPanel('page');
  };

  const goForwardInTab = () => {
    if (!canGoForward) return;
    const nextIdx = activeTab.historyIndex + 1;
    const dest = activeTab.historyStack[nextIdx];
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? {
              ...t,
              url: dest,
              historyIndex: nextIdx,
              title: dest ? (inspectResults[dest]?.title ?? (parseSearchTabUrl(dest)?.query || dest)) : s.browserStartTitle,
            }
          : t,
      ),
    );
    setAddressDraft(friendlyAddress(dest));
    setPanel('page');
  };

  // Automatically open URLs handed off from AddSheet, DetailsView, or Error cards
  useEffect(() => {
    if (!pendingBrowserUrl) return;
    navigateInTab(pendingBrowserUrl, true);
    clearPendingBrowserUrl();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingBrowserUrl]);

  const addNewTab = (incognito = false) => {
    const id = `t-${Date.now()}-${Math.floor(Math.random() * 100)}`;
    setTabs((prev) => [...prev, makeTab(id, incognito ? s.browserIncognito : s.browserStartTitle, '', incognito)]);
    setActiveTabId(id);
    setAddressDraft('');
    setPanel('page');
  };

  const restoreLastClosedTab = () => {
    const last = closedTabsRef.current.pop();
    if (!last) return;
    setTabs((prev) => [...prev, last]);
    setActiveTabId(last.id);
    setAddressDraft(friendlyAddress(last.url));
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
      if (prev.length === 1) {
        setActiveTabId('t-1');
        setAddressDraft('');
        return [makeTab('t-1', s.browserStartTitle, '', false)];
      }
      const next = prev.filter((t) => t.id !== id);
      if (id === activeTabId) {
        const fallback = next[next.length - 1];
        setActiveTabId(fallback.id);
        setAddressDraft(friendlyAddress(fallback.url));
      }
      return next;
    });
  };

  const toggleBookmarkCurrent = () => {
    if (!activeTab.url || isSearchTab) return;
    if (activeBookmark) {
      deleteBookmark(activeBookmark.id);
      showToast(isRtl ? 'تمت إزالة الإشارة المرجعية' : 'Bookmark removed');
    } else {
      addBookmark({
        parentId: null,
        isFolder: false,
        title: currentInspect?.title || currentSample?.title || activeTab.title || activeTab.url,
        url: activeTab.url,
      });
      showToast(isRtl ? 'تمت إضافة الإشارة المرجعية' : 'Bookmark saved');
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullScreen && !menuOpen && !mediaOpen && !xrayOpen && !mobileDrawerOpen) {
        setIsFullScreen(false);
        return;
      }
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

  const handleReaderLinkClick = (link: PageReaderLink) => {
    if (link.isDownloadable) {
      if (isStreamUrl(link.url)) openStreamPicker(link.url, activeTab.url || undefined);
      else openAddModal(link.url, activeTab.url || undefined);
      return;
    }
    navigateInTab(link.url);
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
  const ForwardIcon = isRtl ? ArrowLeft : ArrowRight;
  const speedText = formatItemSpeed(totalActiveSpeedBps, listPrefs.speedInBits, listPrefs.sizeUnits, arabicDigits, s);
  const isBusy = isScanningCurrent || isSearchingCurrent || isLoadingReader;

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
          onClick={() => { setIsFullScreen(false); setActiveRoute('downloads'); }}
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
                  onClick={() => { setIsFullScreen(false); openDownloadDetails(item.id); }}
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
                onClick={() => { setIsFullScreen(false); setActiveRoute('torrents'); }}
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

  // Real Chrome-style horizontal tab bar
  const tabStrip = (
    <div className="flex items-center gap-1 bg-surface-container px-2 pt-1.5 border-b border-outline-variant/40 shrink-0 overflow-x-auto no-scrollbar">
      <div className="flex items-center gap-1 min-w-0 flex-1 overflow-x-auto no-scrollbar">
        {tabs.map((t) => {
          const isActive = t.id === activeTabId;
          const isSearch = Boolean(parseSearchTabUrl(t.url));
          return (
            <div
              key={t.id}
              onClick={() => {
                setActiveTabId(t.id);
                setAddressDraft(friendlyAddress(t.url));
                setPanel('page');
              }}
              role="tab"
              aria-selected={isActive}
              className={`group flex items-center gap-1.5 min-w-[116px] max-w-[200px] px-3 py-1.5 rounded-t-xl text-xs cursor-pointer select-none transition-colors shrink-0 ${
                isActive
                  ? 'bg-surface-card text-on-surface font-semibold shadow-sm border border-b-0 border-outline-variant/60'
                  : 'text-on-surface-variant hover:bg-surface-container-high/70 border border-transparent'
              }`}
            >
              {t.incognito ? (
                <EyeOff className="w-3.5 h-3.5 text-on-surface-variant shrink-0" />
              ) : isSearch ? (
                <Search className="w-3.5 h-3.5 text-primary shrink-0" />
              ) : (
                <Globe className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-primary' : 'text-on-surface-variant'}`} />
              )}
              <span dir="auto" className="truncate flex-1">{t.title}</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(t.id);
                }}
                aria-label={isRtl ? 'إغلاق التبويب' : 'Close tab'}
                className="p-0.5 rounded-full hover:bg-surface-container-high opacity-70 hover:opacity-100 cursor-pointer shrink-0"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          );
        })}
        <button
          type="button"
          onClick={() => addNewTab(false)}
          aria-label={s.browserNewTab}
          title={s.browserNewTab}
          className="rounded-full p-1.5 mb-0.5 hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
      <div className="flex items-center gap-0.5 pb-0.5 shrink-0">
        <button
          type="button"
          onClick={() => addNewTab(true)}
          title={s.browserIncognito}
          aria-label={s.browserIncognito}
          className="hidden sm:flex rounded-full p-1.5 hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface cursor-pointer"
        >
          <EyeOff className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setIsFullScreen((v) => !v)}
          title={isFullScreen ? (isRtl ? 'إنهاء ملء الشاشة' : 'Exit full screen') : (isRtl ? 'ملء الشاشة' : 'Full screen')}
          aria-label={isFullScreen ? (isRtl ? 'إنهاء ملء الشاشة' : 'Exit full screen') : (isRtl ? 'ملء الشاشة' : 'Full screen')}
          className={`rounded-full p-1.5 cursor-pointer ${
            isFullScreen ? 'bg-primary/15 text-primary' : 'hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface'
          }`}
        >
          {isFullScreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );

  // Chrome-style omnibox toolbar
  const addressBar = (
    <div className="flex items-center gap-1 sm:gap-1.5 border-b border-outline-variant/60 bg-surface-card px-2 py-1.5 shrink-0">
      <button
        type="button"
        onClick={goBackInTab}
        disabled={!canGoBack}
        aria-label={isRtl ? 'السابق' : 'Back'}
        title={isRtl ? 'السابق' : 'Back'}
        className="rounded-full p-1.5 hover:bg-surface-container disabled:opacity-35 disabled:cursor-default cursor-pointer shrink-0"
      >
        <BackIcon className="w-4 h-4 text-on-surface" />
      </button>
      <button
        type="button"
        onClick={goForwardInTab}
        disabled={!canGoForward}
        aria-label={isRtl ? 'التالي' : 'Forward'}
        title={isRtl ? 'التالي' : 'Forward'}
        className="hidden sm:flex rounded-full p-1.5 hover:bg-surface-container disabled:opacity-35 disabled:cursor-default cursor-pointer shrink-0"
      >
        <ForwardIcon className="w-4 h-4 text-on-surface" />
      </button>
      <button
        type="button"
        onClick={() => navigateInTab(activeTab.url, false, true)}
        className="rounded-full p-1.5 hover:bg-surface-container cursor-pointer shrink-0"
        aria-label={s.inspectRescan}
        title={s.inspectRescan}
      >
        <RotateCw className={`w-4 h-4 text-on-surface-variant ${isBusy ? 'animate-spin text-primary' : ''}`} />
      </button>
      <button
        type="button"
        onClick={() => navigateInTab('')}
        className="hidden sm:flex rounded-full p-1.5 hover:bg-surface-container cursor-pointer shrink-0"
        aria-label={isRtl ? 'الصفحة الرئيسية' : 'Home'}
        title={isRtl ? 'الصفحة الرئيسية' : 'Home'}
      >
        <Home className="w-4 h-4 text-on-surface-variant" />
      </button>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          navigateInTab(addressDraft, false, true);
        }}
        className="flex flex-1 min-w-0 items-center gap-1.5 sm:gap-2 rounded-full border border-outline-variant bg-surface-container px-2.5 sm:px-3 py-1.5 focus-within:border-primary focus-within:bg-surface-card transition-colors"
      >
        {isBusy ? (
          <Loader2 className="w-3.5 h-3.5 text-primary animate-spin shrink-0" />
        ) : isSearchTab ? (
          <Search className="w-3.5 h-3.5 text-primary shrink-0" />
        ) : activeTab.url.startsWith('https://') ? (
          <Lock className="w-3.5 h-3.5 text-success shrink-0" />
        ) : (
          <Globe className="w-3.5 h-3.5 text-on-surface-variant shrink-0" />
        )}
        <input
          dir="auto"
          value={addressDraft}
          onChange={(e) => setAddressDraft(e.target.value)}
          placeholder={isRtl ? 'ابحث داخل التطبيق أو اكتب رابطاً مثل example.org' : 'Search inside app or enter a URL like example.org'}
          aria-label={s.browserAddressHint}
          className="flex-1 min-w-0 bg-transparent text-xs sm:text-[13px] outline-none"
        />
        {addressDraft && (
          <button
            type="button"
            onClick={() => setAddressDraft('')}
            className="text-on-surface-variant hover:text-on-surface cursor-pointer shrink-0"
            aria-label={isRtl ? 'مسح' : 'Clear'}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="submit"
          className="rounded-full bg-primary text-on-primary p-1 hover:opacity-90 cursor-pointer shrink-0"
          aria-label={isRtl ? 'بحث أو انتقال' : 'Search or go'}
          title={isRtl ? 'بحث أو انتقال' : 'Search or go'}
        >
          <Search className="w-3.5 h-3.5" />
        </button>
      </form>

      {activeTab.url && !isSearchTab && (
        <button
          type="button"
          onClick={toggleBookmarkCurrent}
          title={activeBookmark ? (isRtl ? 'إزالة الإشارة' : 'Remove bookmark') : (isRtl ? 'حفظ الإشارة' : 'Bookmark page')}
          aria-label={isRtl ? 'إشارة مرجعية' : 'Bookmark'}
          className="hidden sm:flex rounded-full p-1.5 hover:bg-surface-container cursor-pointer shrink-0"
        >
          <Star className={`w-4 h-4 ${activeBookmark ? 'fill-primary text-primary' : 'text-on-surface-variant'}`} />
        </button>
      )}
      <button
        type="button"
        onClick={() => setExplorerOpen(true)}
        className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary-container/60 px-2.5 py-1 text-xs font-semibold text-primary hover:bg-primary-container cursor-pointer shrink-0"
        title={isRtl ? 'مستكشف الموارد والذكاء الشامل' : 'Universal Resource Explorer'}
        aria-label={isRtl ? 'مستكشف الموارد والذكاء الشامل' : 'Universal Resource Explorer'}
      >
        <Sparkles className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden sm:inline">{isRtl ? 'الموارد' : 'Explorer'}</span>
      </button>
      {activeTab.url && !isSearchTab && (
        <button
          type="button"
          onClick={() => setXrayOpen(true)}
          className="hidden md:inline-flex items-center gap-1 rounded-full border border-outline-variant bg-surface-card px-2.5 py-1 text-xs font-semibold text-on-surface-variant hover:bg-surface-container cursor-pointer shrink-0"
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
          className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-xs font-medium text-on-primary cursor-pointer shrink-0"
          title={fmt(s.browserMediaFound, detectedMedia.length)}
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
    <div className={isFullScreen ? 'fixed inset-0 z-40 flex h-screen w-screen overflow-hidden bg-bg' : 'flex h-full w-full overflow-hidden bg-bg'}>
      {/* Main full-page browser column */}
      <div className="flex flex-1 min-w-0 flex-col relative">
        {!browserSettings.bottomAddressBar && (
          <>
            {tabStrip}
            {addressBar}
          </>
        )}

        <div ref={contentScrollRef} className="flex-1 overflow-y-auto overscroll-contain pb-20 lg:pb-6">
          {panel === 'page' && !activeTab.url && (
            /* Chrome-style clean New Tab Start Page */
            <div className="min-h-full flex flex-col justify-center px-4 py-8 sm:py-12 max-w-3xl mx-auto space-y-8">
              <div className="text-center space-y-2">
                <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-on-primary text-lg font-extrabold shadow-sm">
                  PF
                </div>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                  {isRtl ? 'متصفح PowerFast السريع' : 'PowerFast Fast Browser'}
                </h1>
                <p className="text-sm text-on-surface-variant">
                  {isRtl
                    ? 'تصفح وابحث وافتح الروابط مباشرة داخل التطبيق بسرعة وبدون إعلانات أو فتح متصفح خارجي'
                    : 'Search, browse, and follow links fast right inside the app — ad-free and self-contained'}
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (addressDraft.trim()) navigateInTab(addressDraft, false, true);
                }}
                className="flex items-center gap-2.5 rounded-full border border-outline-variant bg-surface-card px-4 py-2.5 shadow-sm focus-within:border-primary focus-within:shadow-md transition-all"
              >
                <Search className="w-5 h-5 text-primary shrink-0" />
                <input
                  dir="auto"
                  value={addressDraft}
                  onChange={(e) => setAddressDraft(e.target.value)}
                  placeholder={isRtl ? 'ابحث في الويب أو اكتب رابطاً (مثل example.org)...' : 'Search the web or type a URL (e.g. example.org)...'}
                  className="flex-1 min-w-0 bg-transparent text-sm sm:text-base outline-none"
                />
                {addressDraft && (
                  <button
                    type="button"
                    onClick={() => setAddressDraft('')}
                    className="p-1 text-on-surface-variant hover:text-on-surface cursor-pointer"
                    aria-label={isRtl ? 'مسح' : 'Clear'}
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="submit"
                  className="rounded-full bg-primary px-4 py-1.5 text-xs sm:text-sm font-semibold text-on-primary cursor-pointer shrink-0 hover:opacity-90"
                >
                  {isRtl ? 'بحث' : 'Search'}
                </button>
              </form>

              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-on-surface-variant">
                  <CheckCircle2 className="w-3.5 h-3.5 text-success" />
                  <span>{isRtl ? 'اختصارات سريعة' : 'Quick shortcuts'}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {PUBLIC_TEST_LINKS.map((item, idx) => (
                    <button
                      key={item.url}
                      type="button"
                      onClick={() => navigateInTab(item.url, false, true)}
                      className="text-start rounded-2xl border border-primary/35 bg-primary-container/20 p-3.5 hover:border-primary transition-colors space-y-1 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold">
                          {idx === 0 ? s.inspectPublicPdfLabel : s.inspectPublicArxivLabel}
                        </span>
                        <span className="rounded-full bg-primary-container px-2 py-0.5 text-[10px] font-semibold text-primary shrink-0">
                          {item.kind}
                        </span>
                      </div>
                      <div dir="ltr" className="text-xs text-on-surface-variant truncate">{item.url}</div>
                    </button>
                  ))}
                  {SAMPLE_BROWSER_PAGES.map((p) => (
                    <button
                      key={p.url}
                      type="button"
                      onClick={() => navigateInTab(p.url)}
                      className="text-start rounded-2xl border border-outline-variant/60 bg-surface-card p-3.5 hover:border-primary transition-colors space-y-1 cursor-pointer"
                    >
                      <div className="text-sm font-semibold">{p.title}</div>
                      <div className="text-xs text-primary font-medium">
                        {fmt(s.browserMediaFound, formatNum(p.media.length, arabicDigits))}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {bookmarks.filter((b) => !b.isFolder).length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-on-surface-variant">{s.browserBookmarks}</span>
                    <button type="button" onClick={() => setPanel('bookmarks')} className="text-xs text-primary hover:underline cursor-pointer">{s.actionMore}</button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {bookmarks.filter((b) => !b.isFolder).slice(0, 6).map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => b.url && navigateInTab(b.url)}
                        className="flex items-center gap-2 rounded-xl border border-outline-variant/60 bg-surface-card px-3 py-2 text-start hover:bg-surface-container cursor-pointer"
                      >
                        <Bookmark className="w-3.5 h-3.5 text-primary shrink-0" />
                        <span className="text-xs font-medium truncate">{b.title}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {panel === 'page' && currentSearchMeta && (() => {
            const allResults = currentSearchData?.results ?? [];
            const filteredResults =
              sourceFilter === 'all' ? allResults : allResults.filter((r) => r.source === sourceFilter);
            const sourceLabels: Record<Exclude<SearchSourceFilter, 'all'>, string> = {
              google: 'Google',
              brave: 'Brave',
              serper: 'Serper',
              tavily: 'Tavily',
              wikipedia: isRtl ? 'ويكيبيديا' : 'Wikipedia',
              archive: 'Archive.org',
              duckduckgo: 'DuckDuckGo',
              github: 'GitHub',
            };
            const availableSources: Array<{ id: SearchSourceFilter; label: string; count: number }> = [
              { id: 'all', label: isRtl ? 'الكل' : 'All', count: allResults.length },
              ...(
                ['google', 'brave', 'serper', 'tavily', 'wikipedia', 'archive', 'duckduckgo', 'github'] as const
              )
                .map((src) => ({
                  id: src as SearchSourceFilter,
                  label: sourceLabels[src],
                  count: allResults.filter((r) => r.source === src).length,
                }))
                .filter((x) => x.count > 0),
            ];

            return (
              <div className="p-4 sm:p-6 max-w-4xl mx-auto space-y-4">
                <div className="flex flex-col gap-3 border-b border-outline-variant/60 pb-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="min-w-0 flex items-center gap-2">
                      <Search className="w-4 h-4 text-primary shrink-0" />
                      <h2 dir="auto" className="text-base sm:text-lg font-bold truncate">{currentSearchMeta.query}</h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigateInTab(activeTab.url, false, true)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-outline-variant bg-surface-card px-3 py-1 text-xs font-medium hover:bg-surface-container cursor-pointer shrink-0"
                    >
                      <RotateCw className={`w-3.5 h-3.5 ${isSearchingCurrent ? 'animate-spin' : ''}`} />
                      <span>{isRtl ? 'تحديث' : 'Refresh'}</span>
                    </button>
                  </div>

                  {allResults.length > 0 && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {availableSources.map((chip) => (
                        <button
                          key={chip.id}
                          type="button"
                          onClick={() => setSourceFilter(chip.id)}
                          className={`rounded-full px-3 py-1 text-xs font-medium cursor-pointer transition-colors ${
                            sourceFilter === chip.id
                              ? 'bg-primary text-on-primary'
                              : 'border border-outline-variant bg-surface-card text-on-surface-variant hover:bg-surface-container'
                          }`}
                        >
                          {chip.label} ({formatNum(chip.count, arabicDigits)})
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {isSearchingCurrent ? (
                  <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-10 text-center space-y-3">
                    <Loader2 className="w-7 h-7 mx-auto text-primary animate-spin" />
                    <div className="text-sm font-medium">
                      {isRtl ? 'جارٍ البحث السريع داخل التطبيق...' : 'Searching fast inside app...'}
                    </div>
                  </div>
                ) : currentSearchError ? (
                  <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-8 text-center space-y-3">
                    <AlertTriangle className="w-7 h-7 mx-auto text-warning" />
                    <div className="text-sm font-semibold">{isRtl ? 'تعذّر إتمام البحث' : 'Search failed'}</div>
                    <p className="text-xs text-error">{currentSearchError}</p>
                    <button
                      type="button"
                      onClick={() => navigateInTab(activeTab.url, false, true)}
                      className="rounded-xl bg-primary px-4 py-2 text-xs font-medium text-on-primary cursor-pointer"
                    >
                      {isRtl ? 'إعادة المحاولة' : 'Retry'}
                    </button>
                  </div>
                ) : filteredResults.length > 0 ? (
                  <div className="space-y-2.5">
                    {filteredResults.map((item) => (
                      <div
                        key={item.id}
                        onClick={() => navigateInTab(item.url)}
                        onMouseEnter={() => schedulePrefetch(item.url)}
                        onMouseLeave={cancelScheduledPrefetch}
                        onFocus={() => schedulePrefetch(item.url)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            navigateInTab(item.url);
                          }
                        }}
                        className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-1.5 hover:border-primary/70 hover:bg-surface-container/30 transition-colors cursor-pointer [content-visibility:auto] [contain-intrinsic-size:1px_118px]"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <span className="rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-semibold text-on-surface-variant shrink-0">
                              {item.sourceLabel}
                              {item.mediaType ? ` · ${item.mediaType}` : ''}
                            </span>
                            <span dir="ltr" className="text-[11px] text-on-surface-variant truncate">
                              {item.displayUrl}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigateInTab(item.url, true);
                            }}
                            title={isRtl ? 'فتح في تبويب جديد' : 'Open in new tab'}
                            className="rounded-lg border border-outline-variant px-2 py-0.5 text-[11px] font-medium text-on-surface-variant hover:text-primary hover:border-primary cursor-pointer shrink-0"
                          >
                            {isRtl ? '+ تبويب' : '+ Tab'}
                          </button>
                        </div>
                        <div dir="auto" className="text-base font-semibold text-primary hover:underline break-words">
                          {item.title}
                        </div>
                        {item.snippet && (
                          <p dir="auto" className="text-xs sm:text-[13px] text-on-surface-variant leading-relaxed line-clamp-3">
                            {item.snippet}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-8 text-center space-y-2.5">
                    <Search className="w-7 h-7 mx-auto text-on-surface-variant opacity-70" />
                    <div className="text-sm font-medium">
                      {isRtl ? 'لا توجد نتائج مطابقة حالياً.' : 'No matching results found.'}
                    </div>
                    <p className="text-xs text-on-surface-variant">
                      {isRtl
                        ? 'جرّب كلمات أقصر أو أكثر وضوحاً أو اكتب عنوان الموقع مباشرة في شريط العنوان.'
                        : 'Try shorter keywords or enter a website domain directly in the address bar.'}
                    </p>
                  </div>
                )}
              </div>
            );
          })()}

          {panel === 'page' && activeTab.url && !isSearchTab && currentSample && (
            <div className="p-4 sm:p-6 max-w-4xl mx-auto space-y-5">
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
                        onClick={() => { setIsFullScreen(false); openSettings('browser'); }}
                        className="inline-flex items-center gap-1 rounded-full bg-success-container px-2.5 py-0.5 text-xs font-medium text-success cursor-pointer"
                      >
                        <Shield className="w-3.5 h-3.5" />
                        <span>{s.browserAdblock}</span>
                      </button>
                    )}
                  </div>
                </div>
                <div dir="ltr" className="text-xs text-on-surface-variant">{currentSample.url}</div>
              </div>

              <div className="space-y-2.5">
                <div className="text-xs font-semibold text-on-surface-variant">{fmt(s.browserMediaFound, formatNum(detectedMedia.length, arabicDigits))}</div>
                {detectedMedia.map(renderMediaCard)}
              </div>
            </div>
          )}

          {panel === 'page' && activeTab.url && !isSearchTab && !currentSample && isScanningCurrent && !currentReader && (
            <div className="p-4 sm:p-6 max-w-4xl mx-auto">
              <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-10 text-center space-y-3">
                <Loader2 className="w-7 h-7 mx-auto text-primary animate-spin" />
                <div className="text-sm font-medium">{isRtl ? 'جارٍ فتح الصفحة بسرعة داخل التطبيق...' : 'Loading page fast inside app...'}</div>
                <div dir="ltr" className="text-xs text-on-surface-variant break-all">{activeTab.url}</div>
              </div>
            </div>
          )}

          {panel === 'page' && activeTab.url && !isSearchTab && !currentSample && (currentInspect || currentReader) && (() => {
            const finalUrl = currentInspect?.finalUrl ?? currentReader?.finalUrl ?? activeTab.url;
            const isDirectFile = currentInspect?.accessStatus === 'DIRECT_FILE';
            const canShowIframe = Boolean(currentInspect?.canEmbed);
            const defaultMode: PageViewMode = isDirectFile
              ? 'media'
              : currentInspect?.accessStatus === 'PUBLIC' || currentReader
                ? 'reader'
                : 'media';
            const activeMode = viewModeByUrl[finalUrl] ?? defaultMode;
            const meta = currentInspect ? statusMeta(currentInspect.accessStatus) : null;
            const StatusIcon = meta?.Icon ?? Globe;
            const pageTitle = currentReader?.title || currentInspect?.title || activeTab.title;

            return (
              <div className="w-full max-w-5xl mx-auto px-3 sm:px-6 py-3 sm:py-4 space-y-4">
                {/* Compact Chrome Page Mode & Status Strip */}
                <div className="rounded-2xl border border-outline-variant/60 bg-surface-card px-4 py-3 flex flex-col gap-2.5">
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {meta && (
                          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}>
                            <StatusIcon className="w-3 h-3" />
                            <span>{meta.label}</span>
                          </span>
                        )}
                        {currentInspect && (
                          <span className="rounded-full border border-outline-variant px-2 py-0.5 text-[10px] font-mono tabular-nums">
                            HTTP {currentInspect.httpStatus}
                          </span>
                        )}
                        {currentInspect?.contentLength != null && (
                          <span className="text-[11px] text-on-surface-variant tabular-nums">
                            {formatItemBytes(currentInspect.contentLength, listPrefs.sizeUnits, arabicDigits)}
                          </span>
                        )}
                      </div>
                      <h2 dir="auto" className="text-base sm:text-lg font-bold break-words">{pageTitle}</h2>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                      <button
                        type="button"
                        onClick={() => copyText(finalUrl, isRtl ? 'تم نسخ الرابط' : 'Link copied')}
                        className="rounded-xl border border-outline-variant bg-surface-container px-2.5 py-1.5 text-xs font-medium hover:bg-surface-container-high cursor-pointer inline-flex items-center gap-1"
                        title={isRtl ? 'نسخ الرابط' : 'Copy URL'}
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">{isRtl ? 'نسخ' : 'Copy'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setXrayOpen(true)}
                        className="rounded-xl bg-primary px-2.5 py-1.5 text-xs font-semibold text-on-primary cursor-pointer inline-flex items-center gap-1"
                      >
                        <ScanSearch className="w-3.5 h-3.5" />
                        <span>{s.xrayOpenBtn}</span>
                      </button>
                    </div>
                  </div>

                  {/* Mode Switcher: Fast Reader | Media | Live Frame */}
                  <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-outline-variant/40">
                    <div className="inline-flex rounded-xl border border-outline-variant bg-surface-container p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setViewModeByUrl((prev) => ({ ...prev, [finalUrl]: 'reader' }))}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium cursor-pointer ${
                          activeMode === 'reader' ? 'bg-primary text-on-primary' : 'text-on-surface-variant hover:text-on-surface'
                        }`}
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>{isRtl ? 'قراءة سريعة' : 'Fast page'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewModeByUrl((prev) => ({ ...prev, [finalUrl]: 'media' }))}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium cursor-pointer ${
                          activeMode === 'media' ? 'bg-primary text-on-primary' : 'text-on-surface-variant hover:text-on-surface'
                        }`}
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{isRtl ? `الوسائط (${formatNum(detectedMedia.length, arabicDigits)})` : `Media (${formatNum(detectedMedia.length, arabicDigits)})`}</span>
                      </button>
                      {canShowIframe && (
                        <button
                          type="button"
                          onClick={() => setViewModeByUrl((prev) => ({ ...prev, [finalUrl]: 'iframe' }))}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium cursor-pointer ${
                            activeMode === 'iframe' ? 'bg-primary text-on-primary' : 'text-on-surface-variant hover:text-on-surface'
                          }`}
                        >
                          <LayoutPanelTop className="w-3.5 h-3.5" />
                          <span>{isRtl ? 'إطار مباشر' : 'Live frame'}</span>
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setPanel('netlog')}
                      className="rounded-lg border border-outline-variant px-2.5 py-1 text-[11px] font-medium text-on-surface-variant hover:bg-surface-container cursor-pointer"
                    >
                      {s.browserNetworkLog} ({formatNum(currentInspect?.network.length ?? 0, arabicDigits)})
                    </button>
                  </div>

                  {meta?.note && (
                    <div className="rounded-xl bg-surface-container/70 border border-outline-variant/60 p-2.5 text-xs leading-relaxed text-on-surface">
                      {meta.note}
                    </div>
                  )}
                </div>

                {/* Detected Downloadable Files Pinned Bar inside Reader Mode */}
                {activeMode === 'reader' && detectedMedia.length > 0 && (
                  <div className="rounded-2xl border border-primary/40 bg-primary-container/20 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-primary">
                        {fmt(s.browserMediaFound, formatNum(detectedMedia.length, arabicDigits))}
                      </span>
                      <button
                        type="button"
                        onClick={() => setViewModeByUrl((prev) => ({ ...prev, [finalUrl]: 'media' }))}
                        className="text-xs text-primary font-medium hover:underline cursor-pointer"
                      >
                        {isRtl ? 'عرض الكل' : 'View all'}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {detectedMedia.slice(0, 4).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handOffMedia(m)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-surface-card border border-outline-variant px-2.5 py-1.5 text-xs font-medium hover:border-primary cursor-pointer max-w-full"
                        >
                          <Download className="w-3.5 h-3.5 text-primary shrink-0" />
                          <span dir="ltr" className="truncate max-w-[200px]">{m.fileName}</span>
                          <span className="text-[10px] font-semibold text-primary">{m.kind}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* FAST IN-APP READER VIEW (default — zero external redirects, zero ads, instant link following!) */}
                {activeMode === 'reader' && (
                  isLoadingReader && !currentReader ? (
                    <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-10 text-center space-y-3">
                      <Loader2 className="w-6 h-6 mx-auto text-primary animate-spin" />
                      <div className="text-xs text-on-surface-variant">
                        {isRtl ? 'جارٍ تحضير وضع القراءة السريع...' : 'Preparing fast in-app page view...'}
                      </div>
                    </div>
                  ) : currentReader ? (
                    <article
                      dir={currentReader.dir}
                      className="rounded-2xl border border-outline-variant/60 bg-surface-card p-5 sm:p-8 space-y-4 shadow-sm"
                    >
                      <div className="space-y-1.5 border-b border-outline-variant/40 pb-4">
                        <div className="text-xs font-medium text-primary">{currentReader.siteName}</div>
                        <h1 className="text-xl sm:text-2xl font-bold leading-snug">{currentReader.title}</h1>
                        {currentReader.description && (
                          <p className="text-sm text-on-surface-variant leading-relaxed">{currentReader.description}</p>
                        )}
                      </div>

                      <div className="space-y-3.5 text-[15px] leading-7 text-on-surface">
                        {currentReader.blocks.map((block, idx) => {
                          if (block.type === 'h1') {
                            return <h2 key={idx} className="text-xl font-bold pt-2 [content-visibility:auto] [contain-intrinsic-size:1px_40px]">{block.text}</h2>;
                          }
                          if (block.type === 'h2') {
                            return <h3 key={idx} className="text-lg font-bold pt-2 [content-visibility:auto] [contain-intrinsic-size:1px_36px]">{block.text}</h3>;
                          }
                          if (block.type === 'h3') {
                            return <h4 key={idx} className="text-base font-semibold pt-1 [content-visibility:auto] [contain-intrinsic-size:1px_32px]">{block.text}</h4>;
                          }
                          if (block.type === 'li') {
                            return <div key={idx} className="ps-4 relative before:content-['•'] before:absolute before:start-0 before:text-primary [content-visibility:auto] [contain-intrinsic-size:1px_36px]">{block.text}</div>;
                          }
                          return <p key={idx} className="leading-relaxed [content-visibility:auto] [contain-intrinsic-size:1px_72px]">{block.text}</p>;
                        })}
                      </div>

                      {currentReader.links.length > 0 && (
                        <div className="pt-5 mt-4 border-t border-outline-variant/50 space-y-2.5">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-on-surface-variant">
                            <Link2 className="w-3.5 h-3.5 text-primary" />
                            <span>
                              {isRtl
                                ? `الروابط داخل الصفحة (${formatNum(currentReader.links.length, arabicDigits)}) — تُفتح داخل التطبيق`
                                : `Links on this page (${formatNum(currentReader.links.length, arabicDigits)}) — open inside app`}
                            </span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {currentReader.links.map((lk, idx) => (
                              <button
                                key={`${lk.url}-${idx}`}
                                type="button"
                                onClick={() => handleReaderLinkClick(lk)}
                                onMouseEnter={() => { if (!lk.isDownloadable) schedulePrefetch(lk.url); }}
                                onMouseLeave={cancelScheduledPrefetch}
                                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-start text-xs cursor-pointer transition-colors ${
                                  lk.isDownloadable
                                    ? 'border-primary/40 bg-primary-container/20 text-primary font-semibold hover:bg-primary-container/40'
                                    : 'border-outline-variant/60 bg-surface-container/40 hover:border-primary/60 text-on-surface'
                                }`}
                              >
                                {lk.isDownloadable ? (
                                  <Download className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <Globe className="w-3.5 h-3.5 text-on-surface-variant shrink-0" />
                                )}
                                <span dir="auto" className="truncate flex-1">{lk.text}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </article>
                  ) : (
                    <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-6 text-center space-y-2">
                      <AlertTriangle className="w-6 h-6 mx-auto text-warning" />
                      <div className="text-sm font-medium">{currentReaderError || (isRtl ? 'لا يتوفر عرض قراءة لهذه الصفحة' : 'Reader preview unavailable for this page')}</div>
                      {detectedMedia.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setViewModeByUrl((prev) => ({ ...prev, [finalUrl]: 'media' }))}
                          className="rounded-xl bg-primary px-4 py-1.5 text-xs font-medium text-on-primary cursor-pointer"
                        >
                          {isRtl ? 'عرض الملفات المكتشفة' : 'View detected files'}
                        </button>
                      )}
                    </div>
                  )
                )}

                {/* LIVE SANDBOXED IFRAME VIEW (no allow-popups so links cannot hijack to external browser!) */}
                {activeMode === 'iframe' && canShowIframe && (
                  <div className="rounded-2xl border border-outline-variant/60 bg-white overflow-hidden shadow-sm">
                    <iframe
                      title={pageTitle}
                      src={finalUrl}
                      sandbox="allow-scripts allow-same-origin allow-forms"
                      referrerPolicy="no-referrer"
                      className="w-full min-h-[62vh] h-[calc(100vh-250px)] bg-white border-0"
                    />
                  </div>
                )}

                {/* MEDIA / FILES VIEW */}
                {activeMode === 'media' && (
                  detectedMedia.length > 0 ? (
                    <div className="space-y-2.5">
                      {detectedMedia.map(renderMediaCard)}
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-6 text-center text-xs text-on-surface-variant">
                      {s.inspectNoMediaFound}
                    </div>
                  )
                )}
              </div>
            );
          })()}

          {panel === 'page' && activeTab.url && !isSearchTab && !currentSample && !isScanningCurrent && !currentInspect && !currentReader && (
            <div className="p-4 sm:p-6 max-w-2xl mx-auto">
              <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-6 space-y-3 text-center">
                <AlertTriangle className="w-8 h-8 mx-auto text-warning" />
                <div className="text-sm font-semibold">{s.inspectErrorTitle}</div>
                <div dir="ltr" className="text-xs font-mono break-all text-on-surface-variant">{activeTab.url}</div>
                {currentInspectError && <p className="text-xs text-error leading-relaxed">{currentInspectError}</p>}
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
                      onClick={() => {
                        setActiveTabId(t.id);
                        setAddressDraft(friendlyAddress(t.url));
                        setPanel('page');
                      }}
                      className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 cursor-pointer ${
                        t.id === activeTabId ? 'border-primary bg-primary-container/30' : 'border-outline-variant/60 bg-surface-card'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">
                          {t.incognito ? `[${s.browserIncognito}] ` : ''}{t.title}
                        </div>
                        <div dir="auto" className="text-xs text-on-surface-variant truncate">
                          {friendlyAddress(t.url) || 'about:blank'}
                        </div>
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
                    <div dir="auto" className="text-xs text-on-surface-variant truncate">{friendlyAddress(h.url)}</div>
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
                {pageWatches.length === 0 ? (
                  <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-6 text-center space-y-1.5">
                    <Bell className="w-7 h-7 mx-auto text-on-surface-variant" />
                    <div className="text-sm font-medium">{s.watchEmpty}</div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {pageWatches.map((w) => (
                      <div key={w.id} className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <button type="button" onClick={() => navigateInTab(w.url)} className="text-start min-w-0 flex-1 cursor-pointer">
                            <div className="text-sm font-semibold truncate">{w.title}</div>
                            <div dir="ltr" className="text-[11px] text-on-surface-variant truncate">{w.url}</div>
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
                          <span>{w.lastResourceUrls.length} {isRtl ? 'ملفات معروفة' : 'known files'}</span>
                          <button
                            type="button"
                            onClick={() => { void runPageWatchNow(w.id); }}
                            className="inline-flex items-center gap-1 rounded-lg border border-outline-variant px-2.5 py-1 text-[11px] font-medium hover:bg-surface-container cursor-pointer"
                          >
                            <RotateCw className="w-3 h-3" />
                            <span>{s.watchCheckNow}</span>
                          </button>
                        </div>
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
          className={`lg:hidden fixed ${browserSettings.bottomAddressBar ? 'bottom-36' : 'bottom-[74px]'} end-3 z-20 inline-flex items-center gap-1.5 rounded-full bg-surface-card/95 backdrop-blur border border-outline-variant px-3 py-1.5 text-xs font-semibold shadow-md cursor-pointer`}
        >
          <Download className="w-3.5 h-3.5 text-primary" />
          <span className="tabular-nums">{formatNum(totalActiveCount, arabicDigits)} · {speedText}</span>
        </button>

        {browserSettings.bottomAddressBar && (
          <>
            {addressBar}
            {tabStrip}
          </>
        )}
      </div>

      {/* Desktop docked live Downloads side panel (hidden by default for full-page Chrome feel) */}
      {downloadsPaneOpen && (
        <aside className="hidden lg:flex w-[320px] xl:w-[360px] flex-col border-s border-outline-variant/60 bg-surface-card shrink-0">
          {liveQueueContent}
        </aside>
      )}

      {/* Mobile live downloads drawer */}
      <Modal open={mobileDrawerOpen} onClose={() => setMobileDrawerOpen(false)} title={s.browserDownloadsPanel} maxWidth="max-w-md">
        <div className="h-[55vh] -mx-5 -my-4">{liveQueueContent}</div>
      </Modal>

      {/* Browser menu modal */}
      <Modal open={menuOpen} onClose={() => setMenuOpen(false)} title={s.navBrowser} maxWidth="max-w-xs">
        <div className="space-y-1">
          {[
            { label: s.browserNewTab, icon: Plus, action: () => addNewTab(false) },
            { label: s.browserIncognito, icon: EyeOff, action: () => addNewTab(true) },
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
          {activeTab.url && !isSearchTab && (
            <button
              type="button"
              onClick={() => {
                copyText(activeTab.url, isRtl ? 'تم نسخ رابط الصفحة' : 'Copied page URL');
                setMenuOpen(false);
              }}
              className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm hover:bg-surface-container cursor-pointer"
            >
              <Copy className="w-4 h-4 text-on-surface-variant" />
              <span>{isRtl ? 'نسخ رابط الصفحة' : 'Copy page URL'}</span>
            </button>
          )}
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
            onClick={() => { setMenuOpen(false); setIsFullScreen(false); openSettings('browser'); }}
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

      <ResourceExplorerModal
        open={explorerOpen}
        url={activeTab.url}
        onClose={() => setExplorerOpen(false)}
      />
    </div>
  );
}
