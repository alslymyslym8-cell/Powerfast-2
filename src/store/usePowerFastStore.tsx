import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdblockSource,
  AddRequest,
  BookmarkNode,
  BrowserSettings,
  CompletionAction,
  ConflictPolicy,
  DownloadItem,
  DownloadState,
  EditRequest,
  EngineOptions,
  FailureKind,
  FilePriority,
  HistoryEntry,
  ImportResult,
  ListPrefs,
  MoveTo,
  NetworkRule,
  PageWatch,
  ProbeResult,
  Settings,
  SitePermission,
  StreamEntry,
  StreamJobState,
  StreamProtocol,
  TorrentItem,
  TorrentMetadata,
  TorrentSettings,
  TorrentState,
  WatchDiffEntry,
  WatchIntervalMinutes,
  XrayReport,
  XraySnapshot,
} from '../types/models';
import {
  createInitialDownloads,
  createInitialStreams,
  createInitialTorrents,
  DEFAULT_BROWSER_SETTINGS,
  DEFAULT_ENGINE_OPTIONS,
  DEFAULT_LIST_PREFS,
  DEFAULT_SETTINGS,
  DEFAULT_TORRENT_SETTINGS,
  INITIAL_ADBLOCK_SOURCES,
  INITIAL_BOOKMARKS,
  INITIAL_HISTORY,
  INITIAL_SITE_PERMISSIONS,
  segmentsFor,
} from '../data/seedData';
import { extractFileNameFromUrl, guessMimeType, isHttpUrl, makeUniqueName } from '../logic/format';
import { md5Hex } from '../logic/md5';
import { ACTIVE_STATES, moveTargetIndex, PAUSABLE_STATES, parseLinkLines } from '../logic/listLogic';
import {
  clearSelectedFolder,
  getSelectedFolderName,
  isFolderPickerSupported,
  pickSaveFolder,
  saveBlobToTarget,
  subscribeSaveFolder,
} from '../logic/saveTarget';
import { fmt, Lang, STRINGS, Strings } from '../i18n/strings';
import {
  idbDelete,
  idbGet,
  idbGetAll,
  idbPut,
  listVerifiedHashes,
  PartialDownloadMeta,
  removeVerifiedHash,
  saveVerifiedHashEntry,
  STORES,
  VerifiedHashEntry,
} from '../logic/storageDb';
import {
  cleanupStreamSegments,
  deletePersistentPartial,
  isOpfsSupported,
  openPersistentWriter,
  readPersistentPartialSize,
  readStreamSegmentChunk,
  saveDirectWithWritablePicker,
  storeCompletedPreviewFile,
  writeStreamSegmentChunk,
} from '../logic/diskStream';
import { BUILTIN_TRACKER_HOSTS } from '../logic/trackerHosts';

export type AppRoute = 'downloads' | 'torrents' | 'browser' | 'mdm' | 'settings';
export type SettingsSection = 'general' | 'appearance' | 'network' | 'browser' | 'companion' | 'torrent' | 'data';

export interface ToastMessage {
  id: number;
  text: string;
  actionLabel?: string;
  onAction?: () => void;
}

export interface TorrentAddInput {
  magnet?: string;
  fileName?: string;
  metadata?: TorrentMetadata;
}

interface PersistedState {
  version: 1;
  downloads: DownloadItem[];
  nextId: number;
  settings: Settings;
  engineOptions: EngineOptions;
  listPrefs: ListPrefs;
  torrents: TorrentItem[];
  torrentSettings: TorrentSettings;
  streams: StreamEntry[];
  bookmarks: BookmarkNode[];
  history: HistoryEntry[];
  adblockSources: AdblockSource[];
  sitePermissions: SitePermission[];
  browserSettings: BrowserSettings;
  pageWatches?: PageWatch[];
  xraySnapshots?: Record<string, XraySnapshot>;
  trashedDownloads?: DownloadItem[];
  trashedHistory?: HistoryEntry[];
}

const STORAGE_KEY = 'powerfast_downloader_state_v1';
const IDB_STATE_KEY = 'app_state_v1';
const STORAGE_WARN_BYTES = 25 * 1024 * 1024;
const MB = 1024 * 1024;

function loadState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (parsed && parsed.version === 1 && Array.isArray(parsed.downloads)) {
        return {
          version: 1,
          downloads: parsed.downloads,
          nextId: typeof parsed.nextId === 'number' ? parsed.nextId : Math.max(1, ...parsed.downloads.map((d) => d.id + 1)),
          settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
          engineOptions: { ...DEFAULT_ENGINE_OPTIONS, ...(parsed.engineOptions ?? {}) },
          listPrefs: {
            ...DEFAULT_LIST_PREFS,
            ...(parsed.listPrefs ?? {}),
            query: { ...DEFAULT_LIST_PREFS.query, ...(parsed.listPrefs?.query ?? {}) },
          },
          torrents: Array.isArray(parsed.torrents) ? parsed.torrents : [],
          torrentSettings: { ...DEFAULT_TORRENT_SETTINGS, ...(parsed.torrentSettings ?? {}) },
          streams: Array.isArray(parsed.streams) ? parsed.streams : [],
          bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : [],
          history: Array.isArray(parsed.history) ? parsed.history : [],
          adblockSources: Array.isArray(parsed.adblockSources) ? parsed.adblockSources : INITIAL_ADBLOCK_SOURCES,
          sitePermissions: Array.isArray(parsed.sitePermissions) ? parsed.sitePermissions : [],
          browserSettings: {
            ...DEFAULT_BROWSER_SETTINGS,
            ...(parsed.browserSettings ?? {}),
            blockedHosts: Array.isArray(parsed.browserSettings?.blockedHosts) ? parsed.browserSettings.blockedHosts : [],
          },
          pageWatches: Array.isArray(parsed.pageWatches) ? parsed.pageWatches : [],
          xraySnapshots: parsed.xraySnapshots && typeof parsed.xraySnapshots === 'object' ? parsed.xraySnapshots : {},
          trashedDownloads: Array.isArray(parsed.trashedDownloads) ? parsed.trashedDownloads : [],
          trashedHistory: Array.isArray(parsed.trashedHistory) ? parsed.trashedHistory : [],
        };
      }
    }
  } catch {
    // ignore corrupt storage
  }
  // Clean real workspace on first launch (users can explicitly load the optional sample playground)
  return {
    version: 1,
    downloads: [],
    nextId: 1,
    settings: DEFAULT_SETTINGS,
    engineOptions: DEFAULT_ENGINE_OPTIONS,
    listPrefs: DEFAULT_LIST_PREFS,
    torrents: [],
    torrentSettings: DEFAULT_TORRENT_SETTINGS,
    streams: [],
    bookmarks: [],
    history: [],
    adblockSources: INITIAL_ADBLOCK_SOURCES,
    sitePermissions: [],
    browserSettings: DEFAULT_BROWSER_SETTINGS,
    pageWatches: [],
    xraySnapshots: {},
    trashedDownloads: [],
    trashedHistory: [],
  };
}

function triggerDownloadBlob(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function buildLocalTorrentItem(
  name: string,
  hash: string,
  sequential: boolean,
  metadata?: TorrentMetadata,
  trackers?: string[],
): TorrentItem {
  const realFiles = metadata?.files ?? [];
  const total = metadata?.totalSize ?? realFiles.reduce((a, f) => a + f.size, 0);
  const trackerList = metadata?.trackers?.length ? metadata.trackers : trackers ?? [];
  return {
    id: hash || `torrent-${Date.now()}`,
    name,
    state: TorrentState.PAUSED,
    progress: 0,
    totalWanted: total,
    doneBytes: 0,
    downloadRate: 0,
    uploadRate: 0,
    uploadedBytes: 0,
    downloadedBytes: 0,
    ratio: 0,
    seedingSeconds: 0,
    peers: 0,
    seeds: 0,
    etaSeconds: null,
    sequential,
    errorDetail: 'Metadata saved locally. Live P2P swarming requires a native torrent client.',
    destinationLabel: 'Native torrent client required',
    addedAtMillis: Date.now(),
    completedAtMillis: null,
    downloadLimit: null,
    uploadLimit: null,
    queuePosition: 1,
    hasMetadata: Boolean(metadata),
    availability: 0,
    files: realFiles,
    peerList: [],
    trackers: trackerList.map((url, idx) => ({
      url,
      tier: idx,
      working: false,
      updating: false,
      fails: 0,
      message: 'Saved locally (P2P requires native client)',
    })),
    pieces: Array.from({ length: Math.min(64, Math.max(0, metadata?.pieceCount ?? 0)) }, () => 0),
    metadata: metadata ?? {
      infoHashV1: hash || null,
      infoHashV2: null,
      name,
      totalSize: 0,
      pieceLength: 0,
      pieceCount: 0,
      files: [],
      trackers: trackerList,
      webSeeds: [],
      comment: 'Magnet link saved locally (no P2P sockets in browser)',
      createdBy: 'PowerFast Web',
      creationDateSeconds: Math.floor(Date.now() / 1000),
      isPrivate: false,
    },
  };
}

export interface PowerFastContextValue {
  lang: Lang;
  s: Strings;
  isRtl: boolean;
  isDark: boolean;
  arabicDigits: boolean;
  freeSpaceBytes: number | null;
  downloads: DownloadItem[];
  settings: Settings;
  engineOptions: EngineOptions;
  listPrefs: ListPrefs;
  torrents: TorrentItem[];
  torrentSettings: TorrentSettings;
  streams: StreamEntry[];
  bookmarks: BookmarkNode[];
  history: HistoryEntry[];
  adblockSources: AdblockSource[];
  sitePermissions: SitePermission[];
  browserSettings: BrowserSettings;
  speedHistory: number[];
  storageUsageBytes: number;
  storageWarning: boolean;
  // UI navigation & overlays
  activeRoute: AppRoute;
  setActiveRoute: (r: AppRoute) => void;
  settingsSection: SettingsSection;
  openSettings: (section?: SettingsSection) => void;
  pendingBrowserUrl: string | null;
  openInBrowser: (url?: string) => void;
  clearPendingBrowserUrl: () => void;
  openDownloadDetails: (id: number) => void;
  totalActiveSpeedBps: number;
  totalActiveCount: number;
  selectedDownloadId: number | null;
  setSelectedDownloadId: (id: number | null) => void;
  addModalUrl: string | null;
  addModalPageUrl: string | null;
  addModalSuggestedName: string | null;
  addModalOpen: boolean;
  openAddModal: (url?: string, pageUrl?: string, suggestedName?: string) => void;
  closeAddModal: () => void;
  batchModalOpen: boolean;
  setBatchModalOpen: (open: boolean) => void;
  streamPickerUrl: string | null;
  streamPickerPageUrl: string | null;
  openStreamPicker: (url: string, pageUrl?: string) => void;
  closeStreamPicker: () => void;
  torrentAddInput: TorrentAddInput | null;
  openTorrentAdd: (input: TorrentAddInput) => void;
  closeTorrentAdd: () => void;
  toast: ToastMessage | null;
  dismissToast: () => void;
  showToast: (text: string, actionLabel?: string, onAction?: () => void) => void;
  copyText: (text: string, message?: string) => void;
  // Save folder (File System Access API)
  folderPickerSupported: boolean;
  saveFolderName: string | null;
  chooseSaveFolder: () => Promise<boolean>;
  clearSaveFolder: () => void;
  // Page Watcher & persistent X-Ray snapshots
  pageWatches: PageWatch[];
  xraySnapshots: Record<string, XraySnapshot>;
  saveXraySnapshot: (snap: XraySnapshot) => void;
  addPageWatch: (url: string, title: string, intervalMinutes: WatchIntervalMinutes, initialUrls?: string[]) => void;
  updatePageWatch: (id: string, patch: Partial<Pick<PageWatch, 'enabled' | 'intervalMinutes' | 'title'>>) => void;
  removePageWatch: (id: string) => void;
  runPageWatchNow: (id: string) => Promise<void>;
  // Downloads API
  probe: (url: string) => Promise<ProbeResult>;
  addDownload: (req: AddRequest) => { ok: boolean; id?: number; duplicateOf?: number; error?: string };
  addBatch: (urls: string[], opts: { folder?: string; networkRule?: NetworkRule; startPaused?: boolean; force?: boolean; headers?: Record<string, string>; proxyName?: string | null; fileNames?: Record<string, string> }) => ImportResult;
  pauseDownload: (id: number) => void;
  resumeDownload: (id: number) => void;
  retryDownload: (id: number) => void;
  startNowDownload: (id: number) => void;
  redownload: (id: number) => void;
  cancelDownload: (id: number) => void;
  deleteDownloads: (ids: number[], deleteFiles: boolean) => void;
  trashedDownloads: DownloadItem[];
  restoreDownloadFromTrash: (id: number) => void;
  emptyTrash: () => void;
  trashedHistory: HistoryEntry[];
  restoreHistoryFromTrash: () => void;
  clearFinished: () => number;
  pauseAllDownloads: () => void;
  resumeAllDownloads: () => void;
  editDownload: (id: number, req: EditRequest) => void;
  refreshDownloadLink: (id: number, newUrl: string) => boolean;
  addMirror: (id: number, mirrorUrl: string) => void;
  removeMirror: (id: number, mirrorUrl: string) => void;
  moveDownload: (id: number, to: MoveTo) => void;
  applyQueueOrder: (orderedIds: number[]) => void;
  updateDownloadRule: (id: number, rule: NetworkRule) => void;
  // Settings API
  updateSettings: (patch: Partial<Settings>) => void;
  updateEngineOptions: (patch: Partial<EngineOptions>) => void;
  updateListPrefs: (patch: Partial<ListPrefs>) => void;
  importFromText: (text: string) => ImportResult;
  exportJson: () => void;
  exportLinks: () => void;
  exportDiagnostics: () => void;
  resetDemoData: () => void;
  loadSamplePlayground: () => void;
  clearWorkspaceData: () => void;
  // Torrents API
  addTorrent: (opts: { name: string; hash: string; sequential: boolean; filePriorities?: FilePriority[]; metadata?: TorrentMetadata; trackers?: string[] }) => void;
  pauseTorrent: (id: string) => void;
  resumeTorrent: (id: string) => void;
  recheckTorrent: (id: string) => void;
  reannounceTorrent: (id: string) => void;
  removeTorrent: (id: string) => void;
  setTorrentFilePriority: (id: string, fileIndex: number, priority: FilePriority) => void;
  setTorrentSequential: (id: string, sequential: boolean) => void;
  updateTorrentSettings: (patch: Partial<TorrentSettings>) => void;
  // Streams API
  addStream: (entry: Omit<StreamEntry, 'id' | 'createdAtMillis' | 'partsDone' | 'bytes' | 'bytesPerSecond' | 'state'> & { estimatedBytes: number }) => void;
  pauseStream: (id: string) => void;
  resumeStream: (id: string) => void;
  removeStream: (id: string) => void;
  // Browser API
  addBookmark: (node: Omit<BookmarkNode, 'id' | 'createdAtMillis'>) => void;
  updateBookmark: (id: string, patch: Partial<BookmarkNode>) => void;
  deleteBookmark: (id: string) => void;
  importBookmarks: (nodes: BookmarkNode[]) => void;
  recordHistory: (title: string, url: string) => void;
  clearHistory: () => void;
  addAdblockSource: (name: string, url: string) => void;
  toggleAdblockSource: (id: string) => void;
  removeAdblockSource: (id: string) => void;
  refreshAdblockSources: () => void;
  updateSitePermission: (site: string, patch: Partial<SitePermission>) => void;
  deleteSitePermission: (site: string) => void;
  updateBrowserSettings: (patch: Partial<BrowserSettings>) => void;
  toggleBlockedHost: (host: string) => boolean;
  enableBuiltinTrackers: () => number;
  recordBlockedForUrl: (url: string, count: number) => void;
  incrementBlocked: (count?: number) => void;
  // Disk persistence, preview, hash catalog, Session Auth Vault, Share Bridge
  persistedStorageBackend: 'opfs' | 'idb';
  verifiedHashes: VerifiedHashEntry[];
  removeVerifiedHashEntry: (hexKey: string) => void;
  previewDownloadId: number | null;
  openPreview: (downloadId: number) => void;
  closePreview: () => void;
  startRealDownloadToDisk: (id: number) => Promise<void>;
  authVaultOpen: boolean;
  openAuthVault: () => void;
  closeAuthVault: () => void;
  vaultToken: string | null;
  vaultHosts: Array<{ host: string; headerNames: string[]; expiresAt: number }>;
  addVaultHost: (host: string, headers: Record<string, string>) => Promise<{ ok: boolean; error?: string }>;
  removeVaultHost: (host: string) => Promise<void>;
  clearVault: () => Promise<void>;
  bridgeToken: string | null;
  bridgeEnabled: boolean;
  bridgePendingCount: number;
  setBridgeEnabled: (enabled: boolean) => void;
  refreshBridgeToken: () => Promise<void>;
  rotateBridgeToken: () => Promise<void>;
  pollBridgeNow: () => Promise<number>;
}

const PowerFastContext = createContext<PowerFastContextValue | null>(null);

export function PowerFastProvider({ children }: { children: React.ReactNode }) {
  const initial = useMemo(() => loadState(), []);
  const [downloads, setDownloads] = useState<DownloadItem[]>(initial.downloads);
  const nextIdRef = useRef<number>(initial.nextId);
  const [settings, setSettings] = useState<Settings>(initial.settings);
  const [engineOptions, setEngineOptions] = useState<EngineOptions>(initial.engineOptions);
  const [listPrefs, setListPrefs] = useState<ListPrefs>(initial.listPrefs);
  const [torrents, setTorrents] = useState<TorrentItem[]>(initial.torrents);
  const [torrentSettings, setTorrentSettings] = useState<TorrentSettings>(initial.torrentSettings);
  const [streams, setStreams] = useState<StreamEntry[]>(initial.streams);
  const [bookmarks, setBookmarks] = useState<BookmarkNode[]>(initial.bookmarks);
  const [history, setHistory] = useState<HistoryEntry[]>(initial.history);
  const [adblockSources, setAdblockSources] = useState<AdblockSource[]>(initial.adblockSources);
  const [sitePermissions, setSitePermissions] = useState<SitePermission[]>(initial.sitePermissions);
  const [browserSettings, setBrowserSettings] = useState<BrowserSettings>(initial.browserSettings);
  const [pageWatches, setPageWatches] = useState<PageWatch[]>(initial.pageWatches ?? []);
  const [xraySnapshots, setXraySnapshots] = useState<Record<string, XraySnapshot>>(initial.xraySnapshots ?? {});
  const [trashedDownloads, setTrashedDownloads] = useState<DownloadItem[]>(initial.trashedDownloads ?? []);
  const [trashedHistory, setTrashedHistory] = useState<HistoryEntry[]>(initial.trashedHistory ?? []);
  const [saveFolderName, setSaveFolderName] = useState<string | null>(() => getSelectedFolderName());
  const folderPickerSupported = useMemo(() => isFolderPickerSupported(), []);
  const [speedHistory, setSpeedHistory] = useState<number[]>(() => Array(60).fill(0));
  const [storageUsageBytes, setStorageUsageBytes] = useState(0);
  const [storageWarning, setStorageWarning] = useState(false);
  const [freeSpaceBytes, setFreeSpaceBytes] = useState<number | null>(null);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return;
    let active = true;
    navigator.storage
      .estimate()
      .then((est) => {
        if (!active) return;
        if (typeof est.quota === 'number' && typeof est.usage === 'number') {
          setFreeSpaceBytes(Math.max(0, est.quota - est.usage));
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [storageUsageBytes]);

  // UI state
  const [activeRoute, setActiveRoute] = useState<AppRoute>('downloads');
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('general');
  const [pendingBrowserUrl, setPendingBrowserUrl] = useState<string | null>(null);
  const [selectedDownloadId, setSelectedDownloadId] = useState<number | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addModalUrl, setAddModalUrl] = useState<string | null>(null);
  const [addModalPageUrl, setAddModalPageUrl] = useState<string | null>(null);
  const [addModalSuggestedName, setAddModalSuggestedName] = useState<string | null>(null);
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [streamPickerUrl, setStreamPickerUrl] = useState<string | null>(null);
  const [streamPickerPageUrl, setStreamPickerPageUrl] = useState<string | null>(null);
  const [torrentAddInput, setTorrentAddInput] = useState<TorrentAddInput | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const toastIdRef = useRef(1);
  const [idbHydrated, setIdbHydrated] = useState(false);
  const [persistedStorageBackend] = useState<'opfs' | 'idb'>(() => (isOpfsSupported() ? 'opfs' : 'idb'));
  const [verifiedHashes, setVerifiedHashes] = useState<VerifiedHashEntry[]>([]);
  const [previewDownloadId, setPreviewDownloadId] = useState<number | null>(null);
  const [authVaultOpen, setAuthVaultOpen] = useState(false);
  // Session Auth Vault token & metadata live strictly in React memory (never persisted to localStorage)
  const [vaultToken, setVaultToken] = useState<string | null>(null);
  const [vaultHosts, setVaultHosts] = useState<Array<{ host: string; headerNames: string[]; expiresAt: number }>>([]);
  const vaultTokenRef = useRef<string | null>(null);
  vaultTokenRef.current = vaultToken;
  const [bridgeToken, setBridgeToken] = useState<string | null>(null);
  const [bridgeEnabled, setBridgeEnabled] = useState(false);
  const [bridgePendingCount, setBridgePendingCount] = useState(0);

  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)').matches : false,
  );

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const lang: Lang = useMemo(() => {
    if (settings.language === 'ar') return 'ar';
    if (settings.language === 'en') return 'en';
    if (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('en')) return 'en';
    return 'ar';
  }, [settings.language]);

  const isRtl = lang === 'ar';
  const s = STRINGS[lang];
  const isDark = settings.theme === 'dark' || (settings.theme === 'system' && systemDark);
  const arabicDigits = lang === 'ar' && engineOptions.numerals === 'arabic';

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
  }, [lang, isRtl]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current != null) window.clearTimeout(toastTimerRef.current);
    setToast(null);
  }, []);

  const showToast = useCallback((text: string, actionLabel?: string, onAction?: () => void) => {
    if (toastTimerRef.current != null) window.clearTimeout(toastTimerRef.current);
    const id = toastIdRef.current++;
    setToast({ id, text, actionLabel, onAction });
    toastTimerRef.current = window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, actionLabel ? 5500 : 3200);
  }, []);

  const copyText = useCallback(
    (text: string, message?: string) => {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).catch(() => {});
      }
      showToast(message ?? s.linkCopied);
    },
    [showToast, s.linkCopied],
  );

  // Hydrate persisted state from IndexedDB (migrating once from legacy localStorage blob) + partial downloads & hash catalog
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const stored = await idbGet<PersistedState>(STORES.STATE, IDB_STATE_KEY);
        if (active && stored && stored.version === 1 && Array.isArray(stored.downloads)) {
          setDownloads(stored.downloads);
          nextIdRef.current =
            typeof stored.nextId === 'number'
              ? stored.nextId
              : Math.max(1, ...stored.downloads.map((d) => d.id + 1));
          setSettings({ ...DEFAULT_SETTINGS, ...(stored.settings ?? {}) });
          setEngineOptions({ ...DEFAULT_ENGINE_OPTIONS, ...(stored.engineOptions ?? {}) });
          setListPrefs({
            ...DEFAULT_LIST_PREFS,
            ...(stored.listPrefs ?? {}),
            query: { ...DEFAULT_LIST_PREFS.query, ...(stored.listPrefs?.query ?? {}) },
          });
          if (Array.isArray(stored.torrents)) setTorrents(stored.torrents);
          if (stored.torrentSettings) setTorrentSettings({ ...DEFAULT_TORRENT_SETTINGS, ...stored.torrentSettings });
          if (Array.isArray(stored.streams)) setStreams(stored.streams);
          if (Array.isArray(stored.bookmarks)) setBookmarks(stored.bookmarks);
          if (Array.isArray(stored.history)) setHistory(stored.history);
          if (Array.isArray(stored.adblockSources) && stored.adblockSources.length > 0) {
            setAdblockSources(stored.adblockSources);
          }
          if (Array.isArray(stored.sitePermissions)) setSitePermissions(stored.sitePermissions);
          if (stored.browserSettings) setBrowserSettings({ ...DEFAULT_BROWSER_SETTINGS, ...stored.browserSettings });
          if (Array.isArray(stored.pageWatches)) setPageWatches(stored.pageWatches);
          if (stored.xraySnapshots && typeof stored.xraySnapshots === 'object') setXraySnapshots(stored.xraySnapshots);
          if (Array.isArray(stored.trashedDownloads)) setTrashedDownloads(stored.trashedDownloads);
          if (Array.isArray(stored.trashedHistory)) setTrashedHistory(stored.trashedHistory);
        }

        // Hydrate persisted partial downloads across reloads
        const partialRows = await idbGetAll<PartialDownloadMeta>(STORES.PARTIALS);
        if (active && partialRows.length > 0) {
          const sizesById = new Map<number, { bytes: number; kind: 'opfs' | 'idb' }>();
          for (const row of partialRows) {
            const meta = row.value;
            const realSize = await readPersistentPartialSize(meta);
            if (realSize > 0) {
              partialMetaRef.current.set(meta.id, { ...meta, receivedBytes: realSize });
              sizesById.set(meta.id, { bytes: realSize, kind: meta.storageKind });
            } else {
              await deletePersistentPartial(meta);
            }
          }
          if (sizesById.size > 0) {
            setDownloads((prev) =>
              prev.map((d) => {
                const hit = sizesById.get(d.id);
                if (!hit) return d;
                const nextState =
                  d.state === DownloadState.RUNNING ? DownloadState.PAUSED : d.state;
                return {
                  ...d,
                  state: nextState,
                  downloadedBytes: Math.max(d.downloadedBytes, hit.bytes),
                  persistedPartialBytes: hit.bytes,
                  persistedStorageKind: hit.kind,
                  bytesPerSecond: 0,
                  etaSeconds: null,
                };
              }),
            );
          }
        }

        // Hydrate verified hash catalog
        const hashes = await listVerifiedHashes();
        if (active) setVerifiedHashes(hashes);

        // One-time cleanup of legacy 5 MB localStorage blob after IndexedDB is confirmed
        if (active) {
          try {
            if (localStorage.getItem(STORAGE_KEY)) {
              localStorage.removeItem(STORAGE_KEY);
            }
          } catch {
            // ignore
          }
        }
      } finally {
        if (active) setIdbHydrated(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Persist app state to IndexedDB (debounced) — removes the 5 MB localStorage ceiling
  useEffect(() => {
    if (!idbHydrated) return;
    const t = window.setTimeout(() => {
      const snapshot: PersistedState = {
        version: 1,
        downloads,
        nextId: nextIdRef.current,
        settings,
        engineOptions,
        listPrefs,
        torrents,
        torrentSettings,
        streams,
        bookmarks,
        history,
        adblockSources,
        sitePermissions,
        browserSettings,
        pageWatches,
        xraySnapshots,
        trashedDownloads,
        trashedHistory,
      };
      const serialized = JSON.stringify(snapshot);
      const bytes = new Blob([serialized]).size;
      setStorageUsageBytes(bytes);
      setStorageWarning(bytes >= STORAGE_WARN_BYTES);
      void idbPut(STORES.STATE, IDB_STATE_KEY, snapshot);
    }, 350);
    return () => window.clearTimeout(t);
  }, [idbHydrated, downloads, settings, engineOptions, listPrefs, torrents, torrentSettings, streams, bookmarks, history, adblockSources, sitePermissions, browserSettings, pageWatches, xraySnapshots, trashedDownloads, trashedHistory]);

  useEffect(() => subscribeSaveFolder((name) => setSaveFolderName(name)), []);

  // Refs for latest settings in queue scheduler / retry loop
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const engineOptionsRef = useRef(engineOptions);
  engineOptionsRef.current = engineOptions;
  const sRef = useRef(s);
  sRef.current = s;
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;
  const pageWatchesRef = useRef(pageWatches);
  pageWatchesRef.current = pageWatches;
  const browserSettingsRef = useRef(browserSettings);
  browserSettingsRef.current = browserSettings;
  const sitePermissionsRef = useRef(sitePermissions);
  sitePermissionsRef.current = sitePermissions;

  const realControllersRef = useRef<Map<number, AbortController>>(new Map());
  const streamControllersRef = useRef<Map<string, AbortController>>(new Map());
  const retryTimersRef = useRef<Map<number, number>>(new Map());
  // Persistent partial download metadata backed by OPFS/IndexedDB chunks (survives tab reloads!)
  const partialMetaRef = useRef<Map<number, PartialDownloadMeta>>(new Map());
  // Deduplicated URL -> blocked count so rescanning the same page never inflates blockedTotal
  const blockedByPageRef = useRef<Map<string, number>>(new Map());

  const isFixtureUrl = (url: string) => {
    try {
      const host = new URL(url).hostname.toLowerCase();
      return host === 'example.org' || host.endsWith('.example.org');
    } catch {
      return false;
    }
  };

  const triggerBrowserSave = async (blob: Blob, fileName: string) => {
    const saved = await saveBlobToTarget(blob, fileName);
    if (saved.method === 'folder' && saved.folderName) {
      showToastRef.current(fmt(sRef.current.folderPickSaved, saved.folderName));
    }
  };

  const computeDigestHex = async (algo: 'SHA-1' | 'SHA-256' | 'SHA-512', buffer: ArrayBuffer): Promise<string> => {
    const digest = await crypto.subtle.digest(algo, buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  };

  const abortRealDownload = useCallback((id: number, clearPartial = false) => {
    const rt = retryTimersRef.current.get(id);
    if (rt != null) {
      window.clearTimeout(rt);
      retryTimersRef.current.delete(id);
    }
    const ctrl = realControllersRef.current.get(id);
    if (ctrl) {
      ctrl.abort();
      realControllersRef.current.delete(id);
    }
    if (clearPartial) {
      const existing = partialMetaRef.current.get(id);
      partialMetaRef.current.delete(id);
      if (existing) {
        void deletePersistentPartial(existing);
      } else {
        void idbDelete(STORES.PARTIALS, String(id));
      }
    }
  }, []);

  const verifyChecksumAndRecord = useCallback(
    async (item: DownloadItem, blob: Blob, received: number): Promise<{ ok: boolean; verified: boolean | null; detail?: string }> => {
      if (!item.checksum) return { ok: true, verified: null };
      const raw = item.checksum.trim();
      const lower = raw.toLowerCase();
      let algoLabel: 'md5' | 'sha1' | 'sha256' | 'sha512' | '' = '';
      let algoKind: 'MD5' | 'SHA-1' | 'SHA-256' | 'SHA-512' | null = null;
      let expected = lower;

      if (lower.startsWith('md5:')) {
        algoLabel = 'md5';
        algoKind = 'MD5';
        expected = lower.slice(4).trim();
      } else if (lower.startsWith('sha1:')) {
        algoLabel = 'sha1';
        algoKind = 'SHA-1';
        expected = lower.slice(5).trim();
      } else if (lower.startsWith('sha256:')) {
        algoLabel = 'sha256';
        algoKind = 'SHA-256';
        expected = lower.slice(7).trim();
      } else if (lower.startsWith('sha512:')) {
        algoLabel = 'sha512';
        algoKind = 'SHA-512';
        expected = lower.slice(7).trim();
      } else if (/^[0-9a-f]{32}$/.test(lower)) {
        algoLabel = 'md5';
        algoKind = 'MD5';
      } else if (/^[0-9a-f]{40}$/.test(lower)) {
        algoLabel = 'sha1';
        algoKind = 'SHA-1';
      } else if (/^[0-9a-f]{64}$/.test(lower)) {
        algoLabel = 'sha256';
        algoKind = 'SHA-256';
      } else if (/^[0-9a-f]{128}$/.test(lower)) {
        algoLabel = 'sha512';
        algoKind = 'SHA-512';
      }

      if (!algoKind || !algoLabel || !/^[0-9a-f]+$/.test(expected)) return { ok: true, verified: null };
      const buf = await blob.arrayBuffer();
      const actual = algoKind === 'MD5' ? md5Hex(buf) : await computeDigestHex(algoKind, buf);
      if (actual !== expected) {
        return { ok: false, verified: false, detail: `expected ${algoLabel}:${expected}\nactual   ${algoLabel}:${actual}` };
      }

      const entry: VerifiedHashEntry = {
        key: `${algoLabel}:${actual}`,
        algo: algoLabel,
        hex: actual,
        fileName: item.fileName,
        url: item.url,
        sizeBytes: received,
        verifiedAt: Date.now(),
      };
      await saveVerifiedHashEntry(entry);
      setVerifiedHashes((prev) => [entry, ...prev.filter((h) => h.key !== entry.key)]);
      return { ok: true, verified: true };
    },
    [],
  );

  const startRealDownload = useCallback(async (item: DownloadItem, directWritable?: FileSystemWritableFileStream | null) => {
    if (realControllersRef.current.has(item.id)) return;
    const ctrl = new AbortController();
    realControllersRef.current.set(item.id, ctrl);

    const existingMeta = directWritable ? undefined : partialMetaRef.current.get(item.id);
    const canTryResume = Boolean(existingMeta && existingMeta.receivedBytes > 0 && existingMeta.resumable);
    const resumeOffset = canTryResume ? existingMeta!.receivedBytes : 0;

    const startedAt = Date.now();
    let sessionBytes = 0;
    let writer: Awaited<ReturnType<typeof openPersistentWriter>> | null = null;
    let lastMetaFlush = 0;

    setDownloads((prev) =>
      prev.map((d) =>
        d.id === item.id
          ? {
              ...d,
              state: DownloadState.RUNNING,
              startedAtMillis: d.startedAtMillis ?? startedAt,
              failure: null,
              failureDetail: null,
              downloadedBytes: resumeOffset,
              bytesPerSecond: 0,
            }
          : d,
      ),
    );

    const scheduleRetryIfAllowed = (reason: string, statusCode?: number) => {
      const cfg = settingsRef.current;
      const maxRetries = engineOptionsRef.current.maxRetries < 0 ? 3 : Math.min(8, engineOptionsRef.current.maxRetries);
      const transient = !statusCode || statusCode === 429 || statusCode === 500 || statusCode === 502 || statusCode === 503 || statusCode === 504;
      const attempt = (item.retryAttempts ?? 0) + 1;
      if (cfg.autoRetry && transient && attempt <= maxRetries) {
        const delayMs = Math.min(15_000, 1200 * Math.pow(2, attempt - 1));
        setDownloads((prev) =>
          prev.map((d) =>
            d.id === item.id
              ? {
                  ...d,
                  state: DownloadState.RETRYING,
                  failureDetail: `${reason} — retry ${attempt}/${maxRetries} in ${Math.round(delayMs / 1000)}s`,
                  retryAttempts: attempt,
                  bytesPerSecond: 0,
                  etaSeconds: null,
                }
              : d,
          ),
        );
        const timer = window.setTimeout(() => {
          retryTimersRef.current.delete(item.id);
          setDownloads((prev) =>
            prev.map((d) =>
              d.id === item.id && d.state === DownloadState.RETRYING ? { ...d, state: DownloadState.QUEUED } : d,
            ),
          );
        }, delayMs);
        retryTimersRef.current.set(item.id, timer);
        return true;
      }
      return false;
    };

    try {
      const qs = new URLSearchParams({ url: item.url, filename: item.fileName });
      const fetchHeaders: Record<string, string> = {};
      if (vaultTokenRef.current) {
        fetchHeaders['X-Vault-Token'] = vaultTokenRef.current;
      }
      if (canTryResume && resumeOffset > 0) {
        fetchHeaders.Range = `bytes=${resumeOffset}-`;
        if (existingMeta?.etag) {
          fetchHeaders['If-Range'] = existingMeta.etag;
        }
      }

      const useParallel = !canTryResume && (item.connections ?? 1) > 1 && !directWritable;
      const endpoint = useParallel
        ? `/api/download/segmented?${new URLSearchParams({ url: item.url, fileName: item.fileName, parts: String(Math.min(16, Math.max(2, item.connections))) }).toString()}`
        : `/api/download?${qs.toString()}`;

      const res = await fetch(endpoint, {
        signal: ctrl.signal,
        headers: fetchHeaders,
      });
      if (!res.ok) {
        let msg = `HTTP ${res.status}`;
        try {
          const j = (await res.json()) as { error?: string };
          if (j.error) msg = j.error;
        } catch {
          // ignore parse error
        }
        if (directWritable) {
          try {
            await directWritable.abort();
          } catch {
            // ignore
          }
        }
        if (scheduleRetryIfAllowed(msg, res.status)) return;
        const kind = res.status === 401 || res.status === 403 ? FailureKind.LINK_EXPIRED : FailureKind.HTTP;
        setDownloads((prev) =>
          prev.map((d) =>
            d.id === item.id
              ? { ...d, state: DownloadState.FAILED, failure: kind, failureDetail: msg, bytesPerSecond: 0, etaSeconds: null }
              : d,
          ),
        );
        return;
      }

      const isPartial206 = res.status === 206 && canTryResume;
      const contentRange = res.headers.get('content-range') ?? '';
      const totalFromRange = /\/(\d+)$/.exec(contentRange);
      const lenHeader = res.headers.get('content-length');
      const totalBytes = totalFromRange
        ? Number(totalFromRange[1])
        : lenHeader && /^\d+$/.test(lenHeader)
          ? (isPartial206 ? resumeOffset + Number(lenHeader) : Number(lenHeader))
          : item.totalBytes;
      const resumable = res.headers.get('x-resumable') === '1' || isPartial206;
      const etag = res.headers.get('etag') || (isPartial206 ? existingMeta?.etag ?? null : null);
      const storageKey = existingMeta?.storageKey ?? `dl_${item.id}_${Date.now()}`;

      const reader = res.body?.getReader();
      if (!reader) throw new Error('Browser streaming body unavailable.');

      if (!directWritable) {
        writer = await openPersistentWriter(storageKey, {
          append: isPartial206,
          initialBytes: isPartial206 ? resumeOffset : 0,
          initialChunkCount: isPartial206 ? existingMeta?.chunkCount ?? 0 : 0,
        });
      }

      let received = isPartial206 ? resumeOffset : 0;
      let lastReport = 0;

      const persistMeta = async () => {
        if (!writer) return;
        const meta: PartialDownloadMeta = {
          id: item.id,
          url: item.url,
          fileName: item.fileName,
          mimeType: item.mimeType || 'application/octet-stream',
          receivedBytes: received,
          totalBytes,
          etag,
          resumable,
          storageKind: writer.kind,
          storageKey: writer.storageKey,
          chunkCount: writer.getChunkCount(),
          updatedAt: Date.now(),
        };
        partialMetaRef.current.set(item.id, meta);
        await idbPut(STORES.PARTIALS, String(item.id), meta);
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;

        if (directWritable) {
          const copy = new Uint8Array(value.byteLength);
          copy.set(value);
          await directWritable.write(copy);
        } else if (writer) {
          await writer.write(value);
        }
        received += value.byteLength;
        sessionBytes += value.byteLength;

        const now = Date.now();
        if (writer && now - lastMetaFlush >= 800) {
          lastMetaFlush = now;
          void persistMeta();
        }

        // Real speed limit enforcement (per-item limit overrides global limit)
        const limitBps = item.speedLimitBytesPerSecond ?? settingsRef.current.globalSpeedLimitBytesPerSecond;
        if (limitBps != null && limitBps > 0) {
          const expectedMs = (sessionBytes / limitBps) * 1000;
          const actualMs = Date.now() - startedAt;
          if (expectedMs > actualMs) {
            const delayMs = Math.min(800, Math.round(expectedMs - actualMs));
            if (delayMs > 0) {
              await new Promise<void>((resolve) => {
                const timer = window.setTimeout(resolve, delayMs);
                ctrl.signal.addEventListener('abort', () => {
                  window.clearTimeout(timer);
                  resolve();
                }, { once: true });
              });
              if (ctrl.signal.aborted) {
                await persistMeta();
                throw new DOMException('Aborted', 'AbortError');
              }
            }
          }
        }

        if (now - lastReport >= 160) {
          lastReport = now;
          const elapsedSec = Math.max(0.1, (now - startedAt) / 1000);
          const rate = Math.round(sessionBytes / elapsedSec);
          const eta = totalBytes != null && rate > 0 ? Math.max(0, Math.floor((totalBytes - received) / rate)) : null;
          setDownloads((prev) =>
            prev.map((d) =>
              d.id === item.id
                ? {
                    ...d,
                    downloadedBytes: received,
                    totalBytes,
                    resumable,
                    persistedPartialBytes: writer ? received : undefined,
                    persistedStorageKind: writer ? writer.kind : undefined,
                    bytesPerSecond: rate,
                    etaSeconds: eta,
                    segments: totalBytes != null ? segmentsFor(totalBytes, 1, false, received) : [],
                  }
                : d,
            ),
          );
        }
      }

      if (directWritable) {
        await directWritable.close();
        const completedAt = Date.now();
        setDownloads((prev) =>
          prev.map((d) =>
            d.id === item.id
              ? {
                  ...d,
                  state: DownloadState.COMPLETED,
                  downloadedBytes: received,
                  totalBytes: received,
                  resumable,
                  bytesPerSecond: 0,
                  etaSeconds: 0,
                  completedAtMillis: completedAt,
                  retryAttempts: 0,
                  segments: segmentsFor(received, 1, false, received),
                }
              : d,
          ),
        );
        showToastRef.current(fmt(sRef.current.completedToast, item.fileName));
        return;
      }

      if (!writer) throw new Error('Persistent writer unavailable.');
      await writer.close();
      const blob = await writer.readBlob(item.mimeType || 'application/octet-stream');

      const hashCheck = await verifyChecksumAndRecord(item, blob, received);
      if (!hashCheck.ok) {
        await writer.cleanup();
        partialMetaRef.current.delete(item.id);
        await idbDelete(STORES.PARTIALS, String(item.id));
        setDownloads((prev) =>
          prev.map((d) =>
            d.id === item.id
              ? {
                  ...d,
                  state: DownloadState.FAILED,
                  failure: FailureKind.CHECKSUM_MISMATCH,
                  failureDetail: hashCheck.detail ?? 'Checksum mismatch',
                  checksumVerified: false,
                  persistedPartialBytes: undefined,
                  downloadedBytes: received,
                  totalBytes: received,
                  bytesPerSecond: 0,
                  etaSeconds: null,
                }
              : d,
          ),
        );
        return;
      }

      // Persist preview copy (<= 40 MB) in OPFS/IDB for in-app preview modal
      const savedPreview = await storeCompletedPreviewFile(
        item.id,
        item.fileName,
        item.mimeType || 'application/octet-stream',
        blob,
      );

      await writer.cleanup();
      partialMetaRef.current.delete(item.id);
      await idbDelete(STORES.PARTIALS, String(item.id));

      await triggerBrowserSave(blob, item.fileName);
      const completedAt = Date.now();
      setDownloads((prev) =>
        prev.map((d) =>
          d.id === item.id
            ? {
                ...d,
                state: DownloadState.COMPLETED,
                downloadedBytes: received,
                totalBytes: received,
                resumable,
                bytesPerSecond: 0,
                etaSeconds: 0,
                completedAtMillis: completedAt,
                checksumVerified: hashCheck.verified,
                hasStoredPreview: Boolean(savedPreview),
                persistedPartialBytes: undefined,
                retryAttempts: 0,
                segments: segmentsFor(received, 1, false, received),
              }
            : d,
        ),
      );
      showToastRef.current(fmt(sRef.current.completedToast, item.fileName));
    } catch (err) {
      if (writer) {
        await writer.abortAndKeep();
        const latestMeta: PartialDownloadMeta = {
          id: item.id,
          url: item.url,
          fileName: item.fileName,
          mimeType: item.mimeType || 'application/octet-stream',
          receivedBytes: writer.getBytesWritten(),
          totalBytes: item.totalBytes,
          etag: existingMeta?.etag ?? null,
          resumable: true,
          storageKind: writer.kind,
          storageKey: writer.storageKey,
          chunkCount: writer.getChunkCount(),
          updatedAt: Date.now(),
        };
        if (latestMeta.receivedBytes > 0) {
          partialMetaRef.current.set(item.id, latestMeta);
          await idbPut(STORES.PARTIALS, String(item.id), latestMeta);
        }
      }
      if (directWritable) {
        try {
          await directWritable.abort();
        } catch {
          // ignore
        }
      }
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const msg = err instanceof Error ? err.message : 'Download failed.';
      if (scheduleRetryIfAllowed(msg)) return;
      setDownloads((prev) =>
        prev.map((d) =>
          d.id === item.id
            ? { ...d, state: DownloadState.FAILED, failure: FailureKind.NETWORK, failureDetail: msg, bytesPerSecond: 0, etaSeconds: null }
            : d,
        ),
      );
    } finally {
      if (realControllersRef.current.get(item.id) === ctrl) {
        realControllersRef.current.delete(item.id);
      }
    }
  }, [verifyChecksumAndRecord]);

  const startRealDownloadToDisk = useCallback(async (id: number) => {
    const target = downloads.find((d) => d.id === id);
    if (!target) return;
    const writable = await saveDirectWithWritablePicker(target.fileName);
    if (!writable) {
      showToastRef.current(
        lang === 'ar'
          ? 'تم الإلغاء أو أن المتصفح لا يدعم الكتابة المباشرة للقرص.'
          : 'Cancelled or direct disk streaming is unsupported in this browser.',
      );
      return;
    }
    abortRealDownload(id, true);
    await startRealDownload({ ...target, isRealDownload: true }, writable);
  }, [abortRealDownload, downloads, lang, startRealDownload]);

  // 500ms simulation tick replicating FakeDownloadsApi + Torrent + Streams (skips real HTTP downloads)
  useEffect(() => {
    const tick = window.setInterval(() => {
      const now = Date.now();
      const cfg = settingsRef.current;
      let totalDownloadBps = 0;

      setDownloads((prev) => {
        let changed = false;
        const completedNow: string[] = [];
        const realToStart: DownloadItem[] = [];
        const next = prev.map((it) => ({ ...it }));

        // Promote scheduled items
        for (const it of next) {
          if (it.state === DownloadState.SCHEDULED && it.scheduledAtMillis && it.scheduledAtMillis <= now) {
            it.state = DownloadState.QUEUED;
            it.scheduledAtMillis = null;
            changed = true;
          }
        }

        // Fill parallel slots while honoring per-host concurrency caps
        let runningCount = next.filter((d) => d.state === DownloadState.RUNNING).length;
        const hostRunning = new Map<string, number>();
        for (const d of next) {
          if (d.state !== DownloadState.RUNNING) continue;
          try {
            const h = new URL(d.url).hostname.toLowerCase();
            hostRunning.set(h, (hostRunning.get(h) ?? 0) + 1);
          } catch {
            // ignore
          }
        }
        const queued = next
          .filter((d) => d.state === DownloadState.QUEUED)
          .sort((a, b) => a.queuePosition - b.queuePosition);
        for (const it of queued) {
          if (runningCount >= cfg.maxParallelDownloads && !it.startNowOverride && !it.forced) break;
          let hostKey = '';
          try {
            hostKey = new URL(it.url).hostname.toLowerCase();
          } catch {
            hostKey = '';
          }
          const matchedRule = cfg.hostRules.find((r) => hostKey && hostKey.includes(r.pattern.toLowerCase()));
          const perHostCap = matchedRule?.maxConnections ?? (cfg.maxDownloadsPerHost > 0 ? cfg.maxDownloadsPerHost : 2);
          if (hostKey && !it.forced && (hostRunning.get(hostKey) ?? 0) >= perHostCap) {
            continue;
          }
          it.state = DownloadState.RUNNING;
          it.startedAtMillis = it.startedAtMillis ?? now;
          runningCount++;
          if (hostKey) hostRunning.set(hostKey, (hostRunning.get(hostKey) ?? 0) + 1);
          changed = true;
          if (it.isRealDownload) {
            realToStart.push(it);
          }
        }

        if (realToStart.length > 0) {
          window.setTimeout(() => {
            realToStart.forEach((it) => void startRealDownload(it));
          }, 0);
        }

        const runningSim = next.filter((d) => d.state === DownloadState.RUNNING && !d.isRealDownload);
        const cap = cfg.globalSpeedLimitBytesPerSecond && cfg.globalSpeedLimitBytesPerSecond > 0 ? cfg.globalSpeedLimitBytesPerSecond : null;
        const perSlotCap = cap && runningSim.length > 0 ? Math.floor(cap / runningSim.length) : null;

        for (let i = 0; i < next.length; i++) {
          const it = next[i];
          if (it.state !== DownloadState.RUNNING) continue;
          if (it.isRealDownload) {
            totalDownloadBps += it.bytesPerSecond;
            continue;
          }
          changed = true;
          const jitter = 0.78 + Math.random() * 0.44;
          let rate = Math.round((it.resumable ? 2_400_000 : 880_000) * jitter);
          if (perSlotCap != null) rate = Math.min(rate, perSlotCap);
          if (it.speedLimitBytesPerSecond && it.speedLimitBytesPerSecond > 0) {
            rate = Math.min(rate, it.speedLimitBytesPerSecond);
          }
          totalDownloadBps += rate;
          const step = Math.floor(rate / 2); // 500ms tick

          if (it.totalBytes == null) {
            it.downloadedBytes += step;
            it.bytesPerSecond = rate;
            it.etaSeconds = null;
          } else {
            const left = it.totalBytes - it.downloadedBytes;
            const add = Math.min(step, left);
            const segs = it.segments.map((sg) => ({ ...sg }));
            const incomplete = segs.filter((sg) => sg.committed < sg.end - sg.start + 1);
            if (incomplete.length > 0) {
              const each = Math.max(1, Math.floor(add / incomplete.length));
              let rem = add;
              for (const sg of incomplete) {
                const segLen = sg.end - sg.start + 1;
                const room = segLen - sg.committed;
                const put = Math.min(room, rem > each ? each : rem);
                sg.committed += put;
                rem -= put;
              }
            }
            const done = segs.length > 0 ? Math.min(it.totalBytes, segs.reduce((a, sg) => a + sg.committed, 0)) : Math.min(it.totalBytes, it.downloadedBytes + add);
            if (done >= it.totalBytes) {
              if (it.checksum && it.checksum.toLowerCase().includes('0000')) {
                it.state = DownloadState.FAILED;
                it.failure = FailureKind.CHECKSUM_MISMATCH;
                it.failureDetail = `expected ${it.checksum}\nactual   sha256:9f2c...e41a`;
                it.checksumVerified = false;
                it.downloadedBytes = it.totalBytes;
                it.bytesPerSecond = 0;
                it.etaSeconds = null;
                it.segments = segs;
              } else {
                it.state = DownloadState.COMPLETED;
                it.downloadedBytes = it.totalBytes;
                it.bytesPerSecond = 0;
                it.etaSeconds = 0;
                it.completedAtMillis = now;
                it.checksumVerified = it.checksum ? true : null;
                it.segments = segmentsFor(it.totalBytes, it.connections, it.resumable, it.totalBytes);
                completedNow.push(it.fileName);
              }
            } else {
              it.downloadedBytes = done;
              it.bytesPerSecond = rate;
              it.etaSeconds = rate > 0 ? Math.floor((it.totalBytes - done) / rate) : null;
              it.segments = segs;
            }
          }
        }

        if (completedNow.length > 0) {
          window.setTimeout(() => {
            completedNow.forEach((name) => showToastRef.current(fmt(sRef.current.completedToast, name)));
          }, 0);
        }

        return changed ? next : prev;
      });

      setTorrents((prev) => {
        let changed = false;
        const next = prev.map((t) => {
          if (t.state === TorrentState.DOWNLOADING) {
            changed = true;
            const rate = Math.round((t.downloadLimit ? Math.min(3_200_000, t.downloadLimit) : 3_200_000) * (0.85 + Math.random() * 0.3));
            const upRate = Math.round(350_000 * (0.8 + Math.random() * 0.4));
            totalDownloadBps += rate;
            const add = Math.floor(rate / 2);
            const done = Math.min(t.totalWanted, t.doneBytes + add);
            const prog = t.totalWanted > 0 ? done / t.totalWanted : 0;
            const uploaded = t.uploadedBytes + Math.floor(upRate / 2);
            const files = t.files.map((f) => ({
              ...f,
              doneBytes: f.priority === FilePriority.SKIP ? f.doneBytes : Math.min(f.size, Math.floor(f.size * prog)),
            }));
            const pieces = t.pieces.map((_, idx) => {
              const frac = (idx + 1) / t.pieces.length;
              return frac <= prog ? 1 : frac <= prog + 0.05 ? 0.5 : 0;
            });
            const finished = done >= t.totalWanted;
            return {
              ...t,
              doneBytes: done,
              downloadedBytes: done,
              uploadedBytes: uploaded,
              ratio: done > 0 ? Number((uploaded / done).toFixed(2)) : 0,
              progress: prog,
              downloadRate: finished ? 0 : rate,
              uploadRate: upRate,
              etaSeconds: finished ? null : Math.floor((t.totalWanted - done) / Math.max(1, rate)),
              state: finished ? TorrentState.SEEDING : TorrentState.DOWNLOADING,
              completedAtMillis: finished ? now : t.completedAtMillis,
              files,
              pieces,
            };
          }
          if (t.state === TorrentState.SEEDING) {
            changed = true;
            const upRate = Math.round(420_000 * (0.8 + Math.random() * 0.4));
            const uploaded = t.uploadedBytes + Math.floor(upRate / 2);
            return {
              ...t,
              uploadRate: upRate,
              uploadedBytes: uploaded,
              seedingSeconds: t.seedingSeconds + 0.5,
              ratio: t.downloadedBytes > 0 ? Number((uploaded / t.downloadedBytes).toFixed(2)) : t.ratio,
            };
          }
          return t;
        });
        return changed ? next : prev;
      });

      setStreams((prev) => {
        let changed = false;
        const next = prev.map((st) => {
          if (st.isReal) {
            if (st.state === StreamJobState.DOWNLOADING) totalDownloadBps += st.bytesPerSecond;
            return st;
          }
          if (st.state === StreamJobState.DOWNLOADING) {
            changed = true;
            const rate = Math.round(2_100_000 * (0.82 + Math.random() * 0.36));
            totalDownloadBps += rate;
            const advance = Math.random() < 0.65 ? 1 : 0;
            const done = Math.min(st.partsTotal, st.partsDone + advance);
            if (done >= st.partsTotal) {
              return { ...st, partsDone: st.partsTotal, bytes: st.bytes + Math.floor(rate / 2), bytesPerSecond: 0, state: StreamJobState.MERGING };
            }
            return { ...st, partsDone: done, bytes: st.bytes + Math.floor(rate / 2), bytesPerSecond: rate };
          }
          if (st.state === StreamJobState.MERGING) {
            changed = true;
            return { ...st, state: StreamJobState.COMPLETED, bytesPerSecond: 0 };
          }
          return st;
        });
        return changed ? next : prev;
      });

      setSpeedHistory((prev) => [...prev.slice(1), totalDownloadBps]);
    }, 500);
    return () => {
      window.clearInterval(tick);
      realControllersRef.current.forEach((ctrl) => ctrl.abort());
      realControllersRef.current.clear();
      streamControllersRef.current.forEach((ctrl) => ctrl.abort());
      streamControllersRef.current.clear();
    };
  }, [startRealDownload]);

  const probe = useCallback(async (url: string): Promise<ProbeResult> => {
    const trimmed = url.trim();
    const fallbackName = extractFileNameFromUrl(trimmed);
    const fallbackMime = guessMimeType(fallbackName);
    const mode = settingsRef.current.engineMode ?? 'auto';
    const isFixture = isFixtureUrl(trimmed);

    // Auto-switch to offline simulation for preview URLs or when simulation mode is selected
    if (mode === 'simulation' || (mode === 'auto' && isFixture)) {
      await new Promise((r) => window.setTimeout(r, 260));
      const lower = trimmed.toLowerCase();
      if (lower.endsWith('.html') || lower.endsWith('.htm')) {
        return {
          finalUrl: trimmed,
          fileName: 'index.html',
          mimeType: 'text/html',
          totalBytes: 24_500,
          resumable: false,
          error: null,
          detectedType: 'HTML',
          supportStatus: 'WEB_PAGE',
          conflicts: [],
        };
      }
      return {
        finalUrl: trimmed,
        fileName: fallbackName,
        mimeType: fallbackMime,
        totalBytes: lower.includes('unknown') ? null : 186 * MB + fallbackName.length * 412_000,
        resumable: !lower.includes('noresume') && !lower.includes('live'),
        error: null,
        detectedType: lower.includes('.m3u8') ? 'HLS' : lower.includes('.mpd') ? 'DASH' : 'DIRECT_HTTP',
        supportStatus: 'SIMULATED',
        conflicts: [],
      };
    }

    try {
      const res = await fetch('/api/probe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed }),
      });
      const data = (await res.json()) as ProbeResult & { error?: string };
      if (!res.ok && !data.finalUrl) {
        return {
          finalUrl: trimmed,
          fileName: fallbackName,
          mimeType: fallbackMime,
          totalBytes: null,
          resumable: false,
          error: data.error || `HTTP ${res.status}`,
          detectedType: 'DIRECT_HTTP',
          supportStatus: 'ERROR',
          conflicts: [],
        };
      }
      return data;
    } catch (err) {
      return {
        finalUrl: trimmed,
        fileName: fallbackName,
        mimeType: fallbackMime,
        totalBytes: null,
        resumable: false,
        error: err instanceof Error ? err.message : 'Probe request failed.',
        detectedType: 'DIRECT_HTTP',
        supportStatus: 'ERROR',
        conflicts: [],
      };
    }
  }, []);

  const addDownload = useCallback(
    (req: AddRequest) => {
      const url = req.url.trim();
      if (!isHttpUrl(url)) return { ok: false, error: s.addUrlInvalid };
      const existing = downloads.find((d) => d.url === url);
      if (existing && (!req.onDuplicate || req.onDuplicate === ConflictPolicy.ASK)) {
        return { ok: false, duplicateOf: existing.id };
      }
      if (existing && req.onDuplicate === ConflictPolicy.SKIP) {
        return { ok: true, id: existing.id };
      }
      const id = nextIdRef.current++;
      const baseName = req.fileName?.trim() || extractFileNameFromUrl(url);
      const takenNames = new Set(downloads.map((d) => d.fileName.toLowerCase()));
      const fileName =
        existing && req.onDuplicate === ConflictPolicy.OVERWRITE
          ? baseName
          : existing && req.onDuplicate === ConflictPolicy.RENAME
            ? makeUniqueName(baseName, takenNames)
            : settings.fileExistsPolicy === ConflictPolicy.RENAME
              ? makeUniqueName(baseName, takenNames)
              : baseName;

      const mode = settings.engineMode ?? 'auto';
      const isReal = mode === 'real' ? true : mode === 'simulation' ? false : !isFixtureUrl(url);
      const total =
        req.totalBytes !== undefined
          ? req.totalBytes
          : isReal
            ? null
            : url.toLowerCase().includes('unknown')
              ? null
              : 186 * MB + baseName.length * 412_000;
      const resumable =
        req.resumable !== undefined && req.resumable !== null
          ? req.resumable
          : !url.toLowerCase().includes('noresume');
      const conns = isReal ? 1 : Math.max(1, Math.min(16, req.connections ?? settings.defaultConnections));
      const initialState = req.startPaused
        ? DownloadState.PAUSED
        : req.scheduledAtMillis && req.scheduledAtMillis > Date.now()
          ? DownloadState.SCHEDULED
          : DownloadState.QUEUED;

      const item: DownloadItem = {
        id,
        url,
        fileName,
        mimeType: req.mimeType ?? guessMimeType(fileName),
        totalBytes: total,
        downloadedBytes: 0,
        bytesPerSecond: 0,
        etaSeconds: null,
        state: initialState,
        failure: null,
        failureDetail: null,
        resumable,
        connections: resumable ? conns : 1,
        segments: segmentsFor(total, conns, resumable, 0),
        queuePosition: Math.max(0, ...downloads.map((d) => d.queuePosition)) + 1,
        networkRule: req.networkRule ?? settings.networkRule,
        destinationLabel: req.folder ? `${settings.destinationLabel}/${req.folder}` : settings.destinationLabel,
        createdAtMillis: Date.now(),
        completedAtMillis: null,
        checksum: req.checksum?.trim() || null,
        checksumVerified: null,
        scheduledAtMillis: req.scheduledAtMillis ?? null,
        mirrors: req.mirrors ?? [],
        proxyName: req.proxyName ?? null,
        speedLimitBytesPerSecond: req.speedLimitBytesPerSecond ?? null,
        headers: req.headers ?? {},
        folder: req.folder ?? null,
        onComplete: req.onComplete ?? CompletionAction.NONE,
        pageUrl: req.pageUrl ?? null,
        forced: req.force ?? false,
        startNowOverride: req.force ?? false,
        isRealDownload: isReal,
      };

      setDownloads((prev) => {
        if (existing && req.onDuplicate === ConflictPolicy.OVERWRITE) {
          return prev.map((d) => (d.id === existing.id ? item : d));
        }
        return [item, ...prev];
      });
      return { ok: true, id };
    },
    [downloads, s.addUrlInvalid, settings.defaultConnections, settings.destinationLabel, settings.engineMode, settings.fileExistsPolicy, settings.networkRule],
  );

  const addBatch = useCallback(
    (
      urls: string[],
      opts: { folder?: string; networkRule?: NetworkRule; startPaused?: boolean; force?: boolean; headers?: Record<string, string>; proxyName?: string | null; fileNames?: Record<string, string> },
    ): ImportResult => {
      let added = 0;
      let duplicatesSkipped = 0;
      let rejectedLines = 0;
      const errors: string[] = [];
      const seen = new Set(downloads.map((d) => d.url));
      const newItems: DownloadItem[] = [];
      let maxPos = Math.max(0, ...downloads.map((d) => d.queuePosition));
      const mode = settings.engineMode ?? 'auto';

      for (const raw of urls) {
        const u = raw.trim();
        if (!u) continue;
        if (!isHttpUrl(u)) {
          rejectedLines++;
          errors.push(u);
          continue;
        }
        if (seen.has(u)) {
          duplicatesSkipped++;
          continue;
        }
        seen.add(u);
        maxPos++;
        const id = nextIdRef.current++;
        const overrideName = opts.fileNames?.[u]?.trim();
        const fileName = overrideName || extractFileNameFromUrl(u);
        const isReal = mode === 'real' ? true : mode === 'simulation' ? false : !isFixtureUrl(u);
        const total = isReal ? null : 96 * MB + (fileName.length % 10) * 18 * MB;
        const conns = isReal ? 1 : settings.defaultConnections;
        newItems.push({
          id,
          url: u,
          fileName,
          mimeType: guessMimeType(fileName),
          totalBytes: total,
          downloadedBytes: 0,
          bytesPerSecond: 0,
          etaSeconds: null,
          state: opts.startPaused ? DownloadState.PAUSED : DownloadState.QUEUED,
          failure: null,
          failureDetail: null,
          resumable: !isReal,
          connections: conns,
          segments: total != null ? segmentsFor(total, conns, true, 0) : [],
          queuePosition: maxPos,
          networkRule: opts.networkRule ?? settings.networkRule,
          destinationLabel: opts.folder ? `${settings.destinationLabel}/${opts.folder}` : settings.destinationLabel,
          createdAtMillis: Date.now(),
          completedAtMillis: null,
          checksum: null,
          checksumVerified: null,
          mirrors: [],
          proxyName: opts.proxyName ?? null,
          headers: opts.headers ?? {},
          folder: opts.folder ?? null,
          forced: opts.force ?? false,
          startNowOverride: opts.force ?? false,
          isRealDownload: isReal,
        });
        added++;
      }

      if (newItems.length > 0) setDownloads((prev) => [...newItems, ...prev]);
      return { added, duplicatesSkipped, rejectedLines, errors };
    },
    [downloads, settings.defaultConnections, settings.destinationLabel, settings.engineMode, settings.networkRule],
  );

  const pauseDownload = useCallback((id: number) => {
    abortRealDownload(id);
    setDownloads((prev) =>
      prev.map((d) => (d.id === id && PAUSABLE_STATES.has(d.state) ? { ...d, state: DownloadState.PAUSED, bytesPerSecond: 0, etaSeconds: null } : d)),
    );
  }, [abortRealDownload]);

  const resumeDownload = useCallback((id: number) => {
    setDownloads((prev) =>
      prev.map((d) =>
        d.id === id
          ? {
              ...d,
              state: d.state === DownloadState.FAILED || d.state === DownloadState.CANCELLED || d.state === DownloadState.PAUSED || d.state === DownloadState.WAITING_NETWORK || d.state === DownloadState.WAITING_WIFI || d.state === DownloadState.SCHEDULED
                ? DownloadState.QUEUED
                : d.state,
              failure: null,
              failureDetail: null,
              waitReason: null,
            }
          : d,
      ),
    );
  }, []);

  const retryDownload = resumeDownload;

  const startNowDownload = useCallback((id: number) => {
    setDownloads((prev) =>
      prev.map((d) =>
        d.id === id
          ? { ...d, state: DownloadState.QUEUED, startNowOverride: true, forced: true, waitReason: null, failure: null, failureDetail: null, scheduledAtMillis: null }
          : d,
      ),
    );
  }, []);

  const redownload = useCallback((id: number) => {
    abortRealDownload(id, true);
    setDownloads((prev) =>
      prev.map((d) =>
        d.id === id
          ? {
              ...d,
              downloadedBytes: 0,
              bytesPerSecond: 0,
              etaSeconds: null,
              state: DownloadState.QUEUED,
              failure: null,
              failureDetail: null,
              checksumVerified: null,
              completedAtMillis: null,
              segments: segmentsFor(d.totalBytes, d.connections, d.resumable, 0),
            }
          : d,
      ),
    );
  }, [abortRealDownload]);

  const cancelDownload = useCallback((id: number) => {
    abortRealDownload(id, true);
    setDownloads((prev) =>
      prev.map((d) =>
        d.id === id ? { ...d, state: DownloadState.CANCELLED, failure: FailureKind.CANCELLED_BY_USER, bytesPerSecond: 0, etaSeconds: null } : d,
      ),
    );
  }, [abortRealDownload]);

  const restoreDownloadFromTrash = useCallback((id: number) => {
    setTrashedDownloads((prev) => {
      const target = prev.find((d) => d.id === id);
      if (target) {
        setDownloads((curr) => (curr.some((d) => d.id === target.id) ? curr : [target, ...curr]));
      }
      return prev.filter((d) => d.id !== id);
    });
  }, []);

  const emptyTrash = useCallback(() => {
    setTrashedDownloads([]);
  }, []);

  const deleteDownloads = useCallback((ids: number[], _deleteFiles: boolean) => {
    ids.forEach((id) => abortRealDownload(id, true));
    const set = new Set(ids);
    const removed = downloads.filter((d) => set.has(d.id));
    if (removed.length > 0) {
      setTrashedDownloads((prev) => [...removed, ...prev.filter((x) => !set.has(x.id))].slice(0, 50));
      const removedIds = removed.map((d) => d.id);
      showToastRef.current(
        lang === 'ar' ? `تم نقل ${removed.length} إلى سلة المحذوفات` : `Moved ${removed.length} item${removed.length === 1 ? '' : 's'} to Trash`,
        lang === 'ar' ? 'تراجع' : 'Undo',
        () => {
          removedIds.forEach((rid) => restoreDownloadFromTrash(rid));
        },
      );
    }
    setDownloads((prev) => prev.filter((d) => !set.has(d.id)));
    setSelectedDownloadId((curr) => (curr != null && set.has(curr) ? null : curr));
  }, [abortRealDownload, downloads, lang, restoreDownloadFromTrash]);

  const clearFinished = useCallback(() => {
    const count = downloads.filter((d) => d.state === DownloadState.COMPLETED).length;
    setDownloads((prev) => prev.filter((d) => d.state !== DownloadState.COMPLETED));
    return count;
  }, [downloads]);

  const pauseAllDownloads = useCallback(() => {
    realControllersRef.current.forEach((ctrl) => ctrl.abort());
    realControllersRef.current.clear();
    setDownloads((prev) =>
      prev.map((d) => (PAUSABLE_STATES.has(d.state) ? { ...d, state: DownloadState.PAUSED, bytesPerSecond: 0, etaSeconds: null } : d)),
    );
  }, []);

  const resumeAllDownloads = useCallback(() => {
    setDownloads((prev) =>
      prev.map((d) =>
        d.state === DownloadState.PAUSED || d.state === DownloadState.WAITING_WIFI || d.state === DownloadState.WAITING_NETWORK
          ? { ...d, state: DownloadState.QUEUED, waitReason: null }
          : d,
      ),
    );
  }, []);

  const editDownload = useCallback(
    (id: number, req: EditRequest) => {
      setDownloads((prev) =>
        prev.map((d) => {
          if (d.id !== id) return d;
          const nextConns = req.connections != null ? Math.max(1, Math.min(16, req.connections)) : d.connections;
          const nextName = req.fileName?.trim() || d.fileName;
          return {
            ...d,
            fileName: nextName,
            mimeType: req.fileName ? guessMimeType(nextName) : d.mimeType,
            connections: d.resumable ? nextConns : 1,
            speedLimitBytesPerSecond:
              req.speedLimitBytesPerSecond === 0 ? null : req.speedLimitBytesPerSecond !== undefined ? req.speedLimitBytesPerSecond : d.speedLimitBytesPerSecond,
            networkRule: req.networkRule ?? d.networkRule,
            checksum: req.checksum === '' ? null : req.checksum !== undefined ? req.checksum : d.checksum,
            headers: req.headers ?? d.headers,
            proxyName: req.proxyName !== undefined ? req.proxyName : d.proxyName,
            folder: req.folder !== undefined ? req.folder : d.folder,
            destinationLabel: req.folder !== undefined ? (req.folder ? `${settings.destinationLabel}/${req.folder}` : settings.destinationLabel) : d.destinationLabel,
            onComplete: req.onComplete !== undefined ? req.onComplete : d.onComplete,
          };
        }),
      );
    },
    [settings.destinationLabel],
  );

  const refreshDownloadLink = useCallback((id: number, newUrl: string) => {
    const trimmed = newUrl.trim();
    if (!isHttpUrl(trimmed)) return false;
    setDownloads((prev) =>
      prev.map((d) =>
        d.id === id ? { ...d, url: trimmed, state: DownloadState.QUEUED, failure: null, failureDetail: null, waitReason: null } : d,
      ),
    );
    return true;
  }, []);

  const addMirror = useCallback((id: number, mirrorUrl: string) => {
    const trimmed = mirrorUrl.trim();
    if (!isHttpUrl(trimmed)) return;
    setDownloads((prev) =>
      prev.map((d) => (d.id === id && !d.mirrors.includes(trimmed) ? { ...d, mirrors: [...d.mirrors, trimmed] } : d)),
    );
  }, []);

  const removeMirror = useCallback((id: number, mirrorUrl: string) => {
    setDownloads((prev) => prev.map((d) => (d.id === id ? { ...d, mirrors: d.mirrors.filter((m) => m !== mirrorUrl) } : d)));
  }, []);

  const moveDownload = useCallback((id: number, to: MoveTo) => {
    setDownloads((prev) => {
      const sorted = [...prev].sort((a, b) => a.queuePosition - b.queuePosition);
      const orderedIds = sorted.map((d) => d.id);
      const from = orderedIds.indexOf(id);
      if (from < 0) return prev;
      const target = moveTargetIndex(orderedIds, id, to);
      if (target == null || target === from) return prev;
      const [moved] = sorted.splice(from, 1);
      sorted.splice(target, 0, moved);
      const posMap = new Map<number, number>();
      sorted.forEach((d, idx) => posMap.set(d.id, idx + 1));
      return prev.map((d) => ({ ...d, queuePosition: posMap.get(d.id) ?? d.queuePosition }));
    });
  }, []);

  const applyQueueOrder = useCallback((orderedIds: number[]) => {
    const posMap = new Map<number, number>();
    orderedIds.forEach((id, idx) => posMap.set(id, idx + 1));
    setDownloads((prev) => {
      let nextPos = orderedIds.length + 1;
      return prev.map((d) => ({ ...d, queuePosition: posMap.get(d.id) ?? nextPos++ }));
    });
  }, []);

  const updateDownloadRule = useCallback((id: number, rule: NetworkRule) => {
    setDownloads((prev) =>
      prev.map((d) =>
        d.id === id ? { ...d, networkRule: rule, state: d.state === DownloadState.WAITING_WIFI ? DownloadState.QUEUED : d.state } : d,
      ),
    );
  }, []);

  const updateSettings = useCallback((patch: Partial<Settings>) => setSettings((prev) => ({ ...prev, ...patch })), []);
  const updateEngineOptions = useCallback((patch: Partial<EngineOptions>) => setEngineOptions((prev) => ({ ...prev, ...patch })), []);
  const updateListPrefs = useCallback((patch: Partial<ListPrefs>) => {
    setListPrefs((prev) => ({ ...prev, ...patch, query: patch.query ? { ...prev.query, ...patch.query } : prev.query }));
  }, []);

  const importFromText = useCallback(
    (text: string): ImportResult => {
      const trimmed = text.trim();
      if (trimmed.startsWith('{')) {
        try {
          const parsed = JSON.parse(trimmed) as { settings?: Partial<Settings>; urls?: string[] };
          if (parsed.settings) updateSettings(parsed.settings);
          if (Array.isArray(parsed.urls)) return addBatch(parsed.urls, {});
          return { added: 0, duplicatesSkipped: 0, rejectedLines: 0, errors: [] };
        } catch {
          // fall through to line parsing
        }
      }
      const lines = parseLinkLines(text).map((l) => l.text);
      return addBatch(lines, {});
    },
    [addBatch, updateSettings],
  );

  const exportJson = useCallback(() => {
    const payload = {
      app: 'PowerFast Downloader (Web)',
      exportedAt: new Date().toISOString(),
      settings: { ...settings, proxies: settings.proxies.map((p) => ({ name: p.name, spec: p.spec.replace(/:\/\/[^@]+@/, '://***@') })) },
      engineOptions,
      downloads: downloads.map((d) => ({ url: d.url, fileName: d.fileName, totalBytes: d.totalBytes, state: d.state, folder: d.folder })),
    };
    triggerDownloadBlob('powerfast-backup.json', JSON.stringify(payload, null, 2), 'application/json');
    showToast(s.settingsExportDone);
  }, [downloads, engineOptions, s.settingsExportDone, settings, showToast]);

  const exportLinks = useCallback(() => {
    const text = downloads.map((d) => d.url).join('\n');
    triggerDownloadBlob('powerfast-links.txt', text, 'text/plain;charset=utf-8');
    showToast(s.settingsExportDone);
  }, [downloads, s.settingsExportDone, showToast]);

  const exportDiagnostics = useCallback(() => {
    const active = downloads.filter((d) => ACTIVE_STATES.has(d.state)).length;
    const failed = downloads.filter((d) => d.state === DownloadState.FAILED).length;
    const report = [
      'PowerFast Downloader Diagnostics',
      `Timestamp: ${new Date().toISOString()}`,
      `Language: ${lang}`,
      `Theme: ${settings.theme}`,
      `Downloads: ${downloads.length} total, ${active} active, ${failed} failed`,
      `Torrents: ${torrents.length}`,
      `Streams: ${streams.length}`,
      `Max parallel: ${settings.maxParallelDownloads}`,
      `Default connections: ${settings.defaultConnections}`,
      `User-Agent: ${navigator.userAgent}`,
    ].join('\n');
    triggerDownloadBlob('powerfast-diagnostics.txt', report, 'text/plain;charset=utf-8');
    showToast(s.settingsExportDone);
  }, [downloads, lang, s.settingsExportDone, settings.defaultConnections, settings.maxParallelDownloads, settings.theme, showToast, streams.length, torrents.length]);

  const loadSamplePlayground = useCallback(() => {
    setDownloads(createInitialDownloads());
    setTorrents(createInitialTorrents());
    setStreams(createInitialStreams());
    setBookmarks(INITIAL_BOOKMARKS);
    setHistory(INITIAL_HISTORY);
    setSitePermissions(INITIAL_SITE_PERMISSIONS);
    nextIdRef.current = 20;
    showToast(lang === 'ar' ? 'تم تحميل بيانات المعاينة التجريبية' : 'Loaded sample playground data');
  }, [lang, showToast]);

  const clearWorkspaceData = useCallback(() => {
    realControllersRef.current.forEach((ctrl) => ctrl.abort());
    realControllersRef.current.clear();
    partialMetaRef.current.forEach((m) => void deletePersistentPartial(m));
    partialMetaRef.current.clear();
    streamControllersRef.current.forEach((ctrl) => ctrl.abort());
    streamControllersRef.current.clear();
    blockedByPageRef.current.clear();
    setDownloads([]);
    setTorrents([]);
    setStreams([]);
    setBookmarks([]);
    setHistory([]);
    setSitePermissions([]);
    setPageWatches([]);
    setXraySnapshots({});
    setTrashedDownloads([]);
    setTrashedHistory([]);
    setBrowserSettings((prev) => ({ ...prev, blockedTotal: 0, blockedHosts: [] }));
    setSelectedDownloadId(null);
    nextIdRef.current = 1;
    showToast(lang === 'ar' ? 'تم مسح مساحة العمل والعودة للبداية النظيفة' : 'Cleared workspace to a clean state');
  }, [lang, showToast]);

  const resetDemoData = clearWorkspaceData;

  // Torrents actions (real metadata stored locally; live P2P requires native client)
  const addTorrent = useCallback(
    (opts: { name: string; hash: string; sequential: boolean; filePriorities?: FilePriority[]; metadata?: TorrentMetadata; trackers?: string[] }) => {
      const t = buildLocalTorrentItem(opts.name, opts.hash, opts.sequential, opts.metadata, opts.trackers);
      if (opts.filePriorities && t.files.length > 0) {
        t.files = t.files.map((f, i) => ({ ...f, priority: opts.filePriorities?.[i] ?? f.priority }));
      }
      setTorrents((prev) => [t, ...prev.filter((x) => x.id !== t.id)]);
      showToast(s.torrentAdded);
    },
    [s.torrentAdded, showToast],
  );

  const pauseTorrent = useCallback((id: string) => {
    setTorrents((prev) => prev.map((t) => (t.id === id ? { ...t, state: TorrentState.PAUSED, downloadRate: 0, uploadRate: 0, etaSeconds: null } : t)));
  }, []);

  const resumeTorrent = useCallback(
    (id: string) => {
      const target = torrents.find((t) => t.id === id);
      if (target && target.destinationLabel === 'Native torrent client required') {
        showToast(
          lang === 'ar'
            ? 'تنزيل التورنت عبر P2P يتطلب عميلاً أصلياً — تم حفظ البيانات الوصفية محلياً فقط.'
            : 'Live P2P torrent downloading requires a native client — metadata is saved locally only.',
        );
        return;
      }
      setTorrents((prev) =>
        prev.map((t) => (t.id === id ? { ...t, state: t.progress >= 1 ? TorrentState.SEEDING : TorrentState.DOWNLOADING } : t)),
      );
    },
    [lang, showToast, torrents],
  );

  const recheckTorrent = useCallback(
    (id: string) => {
      const target = torrents.find((t) => t.id === id);
      if (target && target.destinationLabel === 'Native torrent client required') {
        showToast(
          lang === 'ar'
            ? 'فحص القطع متاح فقط بعد تنزيل الملفات عبر عميل تورنت أصلي.'
            : 'Piece rechecking requires files downloaded by a native torrent client.',
        );
        return;
      }
      setTorrents((prev) => prev.map((t) => (t.id === id ? { ...t, state: TorrentState.CHECKING } : t)));
      window.setTimeout(() => {
        setTorrents((prev) => prev.map((t) => (t.id === id ? { ...t, state: t.progress >= 1 ? TorrentState.SEEDING : TorrentState.DOWNLOADING } : t)));
      }, 900);
    },
    [lang, showToast, torrents],
  );

  const reannounceTorrent = useCallback(
    (id: string) => {
      const target = torrents.find((t) => t.id === id);
      if (target && target.destinationLabel === 'Native torrent client required') {
        showToast(
          lang === 'ar'
            ? 'إعادة الإعلان للمتتبعات (UDP/HTTP) غير مدعومة في المتصفح.'
            : 'Tracker announce (UDP/HTTP) requires a native torrent client.',
        );
        return;
      }
      setTorrents((prev) =>
        prev.map((t) =>
          t.id === id ? { ...t, trackers: t.trackers.map((tr) => ({ ...tr, updating: false, working: true, message: `Announced (${new Date().toLocaleTimeString()})` })) } : t,
        ),
      );
      showToast(s.torrentAnnounce);
    },
    [lang, s.torrentAnnounce, showToast, torrents],
  );

  const removeTorrent = useCallback((id: string) => setTorrents((prev) => prev.filter((t) => t.id !== id)), []);

  const setTorrentFilePriority = useCallback((id: string, fileIndex: number, priority: FilePriority) => {
    setTorrents((prev) =>
      prev.map((t) => (t.id === id ? { ...t, files: t.files.map((f) => (f.index === fileIndex ? { ...f, priority } : f)) } : t)),
    );
  }, []);

  const setTorrentSequential = useCallback((id: string, sequential: boolean) => {
    setTorrents((prev) => prev.map((t) => (t.id === id ? { ...t, sequential } : t)));
  }, []);

  const updateTorrentSettings = useCallback((patch: Partial<TorrentSettings>) => {
    setTorrentSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  // Real public HLS/DASH segment downloader with per-segment exponential-backoff retries, OPFS/IDB resume & companion tracks
  const startRealStream = useCallback(async (entry: StreamEntry) => {
    const segUrls = entry.segmentUrls ?? [];
    if (segUrls.length === 0 || streamControllersRef.current.has(entry.id)) return;
    const ctrl = new AbortController();
    streamControllersRef.current.set(entry.id, ctrl);
    const MAX_STREAM_BYTES = 100 * MB;
    const allUrls = entry.initUrl ? [entry.initUrl, ...segUrls] : segUrls;
    const totalParts = allUrls.length;
    const startIndex = Math.max(0, Math.min(totalParts, entry.partsDone || 0));
    const startedAt = Date.now();
    let bytes = entry.bytes || 0;
    let storageKind: 'opfs' | 'idb' = isOpfsSupported() ? 'opfs' : 'idb';

    setStreams((prev) =>
      prev.map((st) =>
        st.id === entry.id ? { ...st, state: StreamJobState.DOWNLOADING, partsTotal: totalParts, errorMessage: null } : st,
      ),
    );

    const fetchWithRetry = async (targetUrl: string, segLabel: string): Promise<Uint8Array> => {
      const delays = [500, 1500, 3500];
      let lastErr: Error | null = null;
      for (let attempt = 0; attempt <= delays.length; attempt++) {
        if (ctrl.signal.aborted) throw new DOMException('Aborted', 'AbortError');
        try {
          const qs = new URLSearchParams({ url: targetUrl, filename: segLabel });
          const headers: Record<string, string> = {};
          if (vaultTokenRef.current) headers['X-Vault-Token'] = vaultTokenRef.current;
          const res = await fetch(`/api/download?${qs.toString()}`, { signal: ctrl.signal, headers });
          if (!res.ok) throw new Error(`${segLabel} failed (HTTP ${res.status})`);
          return new Uint8Array(await res.arrayBuffer());
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') throw err;
          lastErr = err instanceof Error ? err : new Error('Segment fetch failed');
          if (attempt < delays.length) {
            await new Promise<void>((resolve) => {
              const t = window.setTimeout(resolve, delays[attempt]);
              ctrl.signal.addEventListener('abort', () => {
                window.clearTimeout(t);
                resolve();
              }, { once: true });
            });
          }
        }
      }
      throw lastErr ?? new Error(`${segLabel} failed`);
    };

    try {
      for (let i = startIndex; i < totalParts; i++) {
        if (ctrl.signal.aborted) throw new DOMException('Aborted', 'AbortError');
        const buf = await fetchWithRetry(allUrls[i], `seg-${i}`);
        bytes += buf.byteLength;
        if (bytes > MAX_STREAM_BYTES) {
          throw new Error('Merged stream exceeded the 100 MB browser safety cap.');
        }
        storageKind = await writeStreamSegmentChunk(entry.id, i, buf);
        const elapsed = Math.max(0.2, (Date.now() - startedAt) / 1000);
        const rate = Math.round(bytes / elapsed);
        setStreams((prev) =>
          prev.map((st) =>
            st.id === entry.id ? { ...st, partsDone: i + 1, bytes, bytesPerSecond: rate } : st,
          ),
        );
      }

      setStreams((prev) =>
        prev.map((st) => (st.id === entry.id ? { ...st, state: StreamJobState.MERGING, bytesPerSecond: 0 } : st)),
      );
      const isTs = !entry.initUrl && segUrls[0]?.toLowerCase().includes('.ts');
      const mimeType = isTs ? 'video/mp2t' : 'video/mp4';
      const blobs: Blob[] = [];
      for (let i = 0; i < totalParts; i++) {
        const partBlob = await readStreamSegmentChunk(entry.id, i, storageKind);
        if (!partBlob) throw new Error(`Missing cached segment ${i + 1} during assembly.`);
        blobs.push(partBlob);
      }
      const blob = new Blob(blobs, { type: mimeType });
      const outName = isTs && /\.mp4$/i.test(entry.fileName) ? entry.fileName.replace(/\.mp4$/i, '.ts') : entry.fileName;
      await triggerBrowserSave(blob, outName);

      // Save selected separate audio / subtitle companion tracks honestly alongside the video
      if (entry.audioUrl) {
        try {
          const audioBytes = await fetchWithRetry(entry.audioUrl, entry.audioFileName || 'audio-track');
          const audioCopy = new Uint8Array(audioBytes.byteLength);
          audioCopy.set(audioBytes);
          const audioName = entry.audioFileName || outName.replace(/\.[^.]+$/, '') + '.audio.m4a';
          await triggerBrowserSave(new Blob([audioCopy], { type: 'audio/mp4' }), audioName);
        } catch {
          showToastRef.current(
            lang === 'ar' ? 'تعذر تنزيل المسار الصوتي المرافق.' : 'Could not download companion audio track.',
          );
        }
      }
      if (entry.subtitleUrl) {
        try {
          const subBytes = await fetchWithRetry(entry.subtitleUrl, entry.subtitleFileName || 'subtitles.vtt');
          const subCopy = new Uint8Array(subBytes.byteLength);
          subCopy.set(subBytes);
          const subName = entry.subtitleFileName || outName.replace(/\.[^.]+$/, '') + '.vtt';
          await triggerBrowserSave(new Blob([subCopy], { type: 'text/vtt' }), subName);
        } catch {
          showToastRef.current(
            lang === 'ar' ? 'تعذر تنزيل ملف الترجمة المرافق.' : 'Could not download companion subtitle track.',
          );
        }
      }

      await cleanupStreamSegments(entry.id);
      setStreams((prev) =>
        prev.map((st) => (st.id === entry.id ? { ...st, fileName: outName, state: StreamJobState.COMPLETED, bytesPerSecond: 0 } : st)),
      );
      showToastRef.current(fmt(sRef.current.completedToast, outName));
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const msg = err instanceof Error ? err.message : 'Stream download failed.';
      setStreams((prev) =>
        prev.map((st) => (st.id === entry.id ? { ...st, state: StreamJobState.FAILED, bytesPerSecond: 0, errorMessage: msg } : st)),
      );
      showToastRef.current(msg);
    } finally {
      if (streamControllersRef.current.get(entry.id) === ctrl) {
        streamControllersRef.current.delete(entry.id);
      }
    }
  }, [lang]);

  // Streams actions
  const addStream = useCallback(
    (entry: Omit<StreamEntry, 'id' | 'createdAtMillis' | 'partsDone' | 'bytes' | 'bytesPerSecond' | 'state'> & { estimatedBytes: number }) => {
      const id = `stream-${Date.now()}`;
      const isReal = Boolean(entry.isReal && entry.segmentUrls && entry.segmentUrls.length > 0);
      const newEntry: StreamEntry = {
        id,
        url: entry.url,
        fileName: entry.fileName,
        qualityLabel: entry.qualityLabel,
        protocol: entry.protocol as StreamProtocol,
        state: StreamJobState.DOWNLOADING,
        partsDone: 0,
        partsTotal: isReal ? (entry.segmentUrls!.length + (entry.initUrl ? 1 : 0)) : Math.max(20, entry.partsTotal),
        bytes: 0,
        bytesPerSecond: isReal ? 0 : 1_800_000,
        audioLabel: entry.audioLabel,
        subtitleLabel: entry.subtitleLabel,
        audioUrl: entry.audioUrl ?? null,
        subtitleUrl: entry.subtitleUrl ?? null,
        audioFileName: entry.audioFileName ?? null,
        subtitleFileName: entry.subtitleFileName ?? null,
        createdAtMillis: Date.now(),
        isReal,
        initUrl: entry.initUrl ?? null,
        segmentUrls: entry.segmentUrls,
      };
      setStreams((prev) => [newEntry, ...prev]);
      showToast(fmt(s.addAdded, entry.fileName));
      if (isReal) {
        void startRealStream(newEntry);
      }
    },
    [s.addAdded, showToast, startRealStream],
  );

  const pauseStream = useCallback((id: string) => {
    const ctrl = streamControllersRef.current.get(id);
    if (ctrl) {
      ctrl.abort();
      streamControllersRef.current.delete(id);
    }
    setStreams((prev) => prev.map((st) => (st.id === id ? { ...st, state: StreamJobState.PAUSED, bytesPerSecond: 0 } : st)));
  }, []);

  const resumeStream = useCallback((id: string) => {
    let target: StreamEntry | undefined;
    setStreams((prev) =>
      prev.map((st) => {
        if (st.id === id) {
          target = st;
          return { ...st, state: StreamJobState.DOWNLOADING };
        }
        return st;
      }),
    );
    window.setTimeout(() => {
      if (target && target.isReal) {
        void startRealStream(target);
      }
    }, 0);
  }, [startRealStream]);

  const removeStream = useCallback((id: string) => {
    const ctrl = streamControllersRef.current.get(id);
    if (ctrl) {
      ctrl.abort();
      streamControllersRef.current.delete(id);
    }
    void cleanupStreamSegments(id);
    setStreams((prev) => prev.filter((st) => st.id !== id));
  }, []);

  // Folder picker (File System Access API)
  const chooseSaveFolder = useCallback(async () => {
    const res = await pickSaveFolder();
    if (res.ok && res.folderName) {
      showToast(fmt(s.folderPickActive, res.folderName));
      return true;
    }
    if (res.reason === 'UNSUPPORTED') {
      showToast(s.folderPickUnsupported);
    }
    return false;
  }, [s.folderPickActive, s.folderPickUnsupported, showToast]);

  const clearSaveFolder = useCallback(() => {
    clearSelectedFolder();
  }, []);

  // Persistent X-Ray snapshot history (capped at 20 URLs)
  const saveXraySnapshot = useCallback((snap: XraySnapshot) => {
    setXraySnapshots((prev) => {
      const next: Record<string, XraySnapshot> = {
        ...prev,
        [snap.url]: {
          ...snap,
          resourceUrls: Array.from(new Set(snap.resourceUrls)).slice(0, 120),
        },
      };
      const entries = Object.values(next).sort((a, b) => b.scannedAtMillis - a.scannedAtMillis);
      if (entries.length > 20) {
        const trimmed: Record<string, XraySnapshot> = {};
        for (const e of entries.slice(0, 20)) trimmed[e.url] = e;
        return trimmed;
      }
      return next;
    });
  }, []);

  // Page Watchers (recurring X-Ray with persistent diff history)
  const addPageWatch = useCallback(
    (url: string, title: string, intervalMinutes: WatchIntervalMinutes, initialUrls: string[] = []) => {
      if (!isHttpUrl(url)) return;
      const now = Date.now();
      const normalized = url.trim();
      setPageWatches((prev) => {
        const exists = prev.find((w) => w.url === normalized);
        if (exists) {
          return prev.map((w) =>
            w.url === normalized
              ? { ...w, title: title || w.title, intervalMinutes, enabled: true, nextCheckAtMillis: now + intervalMinutes * 60_000 }
              : w,
          );
        }
        const created: PageWatch = {
          id: `watch-${now}`,
          url: normalized,
          title: title || normalized,
          intervalMinutes,
          enabled: true,
          lastCheckedAtMillis: initialUrls.length > 0 ? now : null,
          nextCheckAtMillis: now + intervalMinutes * 60_000,
          lastResourceUrls: Array.from(new Set(initialUrls)).slice(0, 120),
          lastError: null,
          history: [],
        };
        return [created, ...prev];
      });
      showToast(`${s.watchWatching}: ${title || normalized}`);
    },
    [s.watchWatching, showToast],
  );

  const updatePageWatch = useCallback((id: string, patch: Partial<Pick<PageWatch, 'enabled' | 'intervalMinutes' | 'title'>>) => {
    setPageWatches((prev) =>
      prev.map((w) => {
        if (w.id !== id) return w;
        const nextInterval = patch.intervalMinutes ?? w.intervalMinutes;
        return {
          ...w,
          ...patch,
          nextCheckAtMillis: patch.intervalMinutes ? Date.now() + nextInterval * 60_000 : w.nextCheckAtMillis,
        };
      }),
    );
  }, []);

  const removePageWatch = useCallback((id: string) => {
    setPageWatches((prev) => prev.filter((w) => w.id !== id));
  }, []);

  const runPageWatchNow = useCallback(async (id: string) => {
    const watch = pageWatchesRef.current.find((w) => w.id === id);
    if (!watch || !isHttpUrl(watch.url)) return;
    const now = Date.now();
    try {
      let adblockForSite = browserSettingsRef.current.adblockEnabled;
      try {
        const host = new URL(watch.url).hostname.toLowerCase();
        const perm = sitePermissionsRef.current.find((p) => p.site.toLowerCase() === host);
        if (perm) adblockForSite = perm.adblock;
      } catch {
        // default
      }
      const res = await fetch('/api/xray', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: watch.url,
          adblockEnabled: adblockForSite,
          blockedHosts: browserSettingsRef.current.blockedHosts ?? [],
        }),
      });
      const data = (await res.json()) as XrayReport & { error?: string };
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

      const nextUrls = Array.from(new Set((data.resources ?? []).map((r) => r.url))).slice(0, 120);
      const prevSet = new Set(watch.lastResourceUrls);
      const nextSet = new Set(nextUrls);
      const addedUrls = watch.lastCheckedAtMillis ? nextUrls.filter((u) => !prevSet.has(u)) : [];
      const removedUrls = watch.lastCheckedAtMillis ? watch.lastResourceUrls.filter((u) => !nextSet.has(u)) : [];

      const diffEntry: WatchDiffEntry = {
        id: `wd-${now}`,
        checkedAtMillis: now,
        addedUrls: addedUrls.slice(0, 40),
        removedUrls: removedUrls.slice(0, 40),
        error: null,
      };

      setPageWatches((prev) =>
        prev.map((w) =>
          w.id === id
            ? {
                ...w,
                title: data.title || w.title,
                lastCheckedAtMillis: now,
                nextCheckAtMillis: now + w.intervalMinutes * 60_000,
                lastResourceUrls: nextUrls,
                lastError: null,
                history: [diffEntry, ...w.history].slice(0, 20),
              }
            : w,
        ),
      );
      saveXraySnapshot({
        url: watch.url,
        scannedAtMillis: now,
        title: data.title || watch.title,
        httpStatus: data.httpStatus,
        resourceUrls: nextUrls,
      });

      if (addedUrls.length > 0) {
        const msg = fmt(sRef.current.watchNewFilesToast, addedUrls.length, data.title || watch.title);
        showToastRef.current(msg);
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          try {
            new Notification('PowerFast Downloader', { body: msg });
          } catch {
            // ignore notification errors in iframe contexts
          }
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Check failed';
      setPageWatches((prev) =>
        prev.map((w) =>
          w.id === id
            ? {
                ...w,
                lastCheckedAtMillis: now,
                nextCheckAtMillis: now + w.intervalMinutes * 60_000,
                lastError: msg,
                history: [{ id: `wd-${now}`, checkedAtMillis: now, addedUrls: [], removedUrls: [], error: msg }, ...w.history].slice(0, 20),
              }
            : w,
        ),
      );
    }
  }, [saveXraySnapshot]);

  // Recurring background Page Watcher scheduler (checks every 60s)
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      const due = pageWatchesRef.current.filter((w) => w.enabled && w.nextCheckAtMillis <= now);
      due.slice(0, 2).forEach((w) => {
        void runPageWatchNow(w.id);
      });
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [runPageWatchNow]);

  // Browser actions
  const addBookmark = useCallback((node: Omit<BookmarkNode, 'id' | 'createdAtMillis'>) => {
    setBookmarks((prev) => [{ ...node, id: `bm-${Date.now()}`, createdAtMillis: Date.now() }, ...prev]);
  }, []);

  const updateBookmark = useCallback((id: string, patch: Partial<BookmarkNode>) => {
    setBookmarks((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  }, []);

  const deleteBookmark = useCallback((id: string) => {
    setBookmarks((prev) => prev.filter((b) => b.id !== id && b.parentId !== id));
  }, []);

  const importBookmarks = useCallback((nodes: BookmarkNode[]) => {
    setBookmarks((prev) => [...nodes, ...prev]);
  }, []);

  const recordHistory = useCallback(
    (title: string, url: string) => {
      if (!browserSettings.historyEnabled) return;
      setHistory((prev) => [{ id: `h-${Date.now()}`, title, url, visitedAtMillis: Date.now() }, ...prev.slice(0, 199)]);
    },
    [browserSettings.historyEnabled],
  );

  const restoreHistoryFromTrash = useCallback(() => {
    setTrashedHistory((prev) => {
      if (prev.length > 0) {
        setHistory((curr) => [...prev, ...curr].slice(0, 200));
      }
      return [];
    });
  }, []);

  const clearHistory = useCallback(() => {
    setHistory((prev) => {
      if (prev.length > 0) {
        const snapshot = [...prev];
        setTrashedHistory(snapshot);
        showToastRef.current(
          lang === 'ar' ? `تم مسح السجل (${snapshot.length})` : `Cleared ${snapshot.length} history entries`,
          lang === 'ar' ? 'تراجع' : 'Undo',
          () => {
            setHistory(snapshot);
            setTrashedHistory([]);
          },
        );
      }
      return [];
    });
  }, [lang]);

  const addAdblockSource = useCallback((name: string, url: string) => {
    setAdblockSources((prev) => [
      ...prev,
      { id: `src-${Date.now()}`, name, url, builtIn: false, enabled: true, hostCount: 48200, lastSuccessMillis: Date.now(), licence: 'Custom' },
    ]);
  }, []);

  const toggleAdblockSource = useCallback((id: string) => {
    setAdblockSources((prev) => prev.map((src) => (src.id === id ? { ...src, enabled: !src.enabled } : src)));
  }, []);

  const removeAdblockSource = useCallback((id: string) => {
    setAdblockSources((prev) => prev.filter((src) => src.id !== id || src.builtIn));
  }, []);

  const refreshAdblockSources = useCallback(() => {
    setAdblockSources((prev) => prev.map((src) => (src.enabled ? { ...src, lastSuccessMillis: Date.now() } : src)));
  }, []);

  const updateSitePermission = useCallback((site: string, patch: Partial<SitePermission>) => {
    setSitePermissions((prev) => {
      const exists = prev.find((p) => p.site === site);
      if (exists) return prev.map((p) => (p.site === site ? { ...p, ...patch } : p));
      return [...prev, { site, javascript: true, images: true, desktopMode: false, adblock: true, popups: false, cookieConsent: 'ASK', ...patch }];
    });
  }, []);

  const deleteSitePermission = useCallback((site: string) => setSitePermissions((prev) => prev.filter((p) => p.site !== site)), []);
  const updateBrowserSettings = useCallback((patch: Partial<BrowserSettings>) => setBrowserSettings((prev) => ({ ...prev, ...patch })), []);
  const toggleBlockedHost = useCallback((rawHost: string): boolean => {
    const host = rawHost.trim().toLowerCase().replace(/^www\./, '');
    if (!host) return false;
    let added = false;
    setBrowserSettings((prev) => {
      const current = prev.blockedHosts ?? [];
      if (current.includes(host)) {
        added = false;
        return { ...prev, blockedHosts: current.filter((h) => h !== host) };
      }
      added = true;
      return { ...prev, blockedHosts: [...current, host], blockedTotal: prev.blockedTotal + 1 };
    });
    return added;
  }, []);
  const recordBlockedForUrl = useCallback((rawUrl: string, count: number) => {
    if (!rawUrl || count <= 0) return;
    const prevCount = blockedByPageRef.current.get(rawUrl) ?? 0;
    if (count > prevCount) {
      blockedByPageRef.current.set(rawUrl, count);
      const delta = count - prevCount;
      setBrowserSettings((prev) => ({ ...prev, blockedTotal: prev.blockedTotal + delta }));
    }
  }, []);
  const enableBuiltinTrackers = useCallback((): number => {
    let added = 0;
    setBrowserSettings((prev) => {
      const merged = new Set((prev.blockedHosts ?? []).map((h) => h.toLowerCase()));
      for (const h of BUILTIN_TRACKER_HOSTS) {
        if (!merged.has(h)) {
          merged.add(h);
          added += 1;
        }
      }
      return { ...prev, adblockEnabled: true, blockedHosts: Array.from(merged) };
    });
    return added;
  }, []);

  const removeVerifiedHashEntry = useCallback((hexKey: string) => {
    void removeVerifiedHash(hexKey);
    setVerifiedHashes((prev) => prev.filter((h) => h.key !== hexKey));
  }, []);

  const openPreview = useCallback((downloadId: number) => setPreviewDownloadId(downloadId), []);
  const closePreview = useCallback(() => setPreviewDownloadId(null), []);
  const openAuthVault = useCallback(() => setAuthVaultOpen(true), []);
  const closeAuthVault = useCallback(() => setAuthVaultOpen(false), []);

  const ensureVaultSession = useCallback(async (): Promise<string | null> => {
    if (vaultTokenRef.current) return vaultTokenRef.current;
    try {
      const res = await fetch('/api/vault/session', { method: 'POST' });
      if (!res.ok) return null;
      const data = (await res.json()) as { token?: string };
      if (data.token) {
        vaultTokenRef.current = data.token;
        setVaultToken(data.token);
        return data.token;
      }
    } catch {
      // ignore
    }
    return null;
  }, []);

  const addVaultHost = useCallback(async (host: string, headers: Record<string, string>) => {
    const token = await ensureVaultSession();
    if (!token) return { ok: false, error: 'Could not open ephemeral vault session.' };
    try {
      const res = await fetch('/api/vault/hosts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Vault-Token': token },
        body: JSON.stringify({ host, headers }),
      });
      const data = (await res.json()) as { hosts?: Array<{ host: string; headerNames: string[]; expiresAt: number }>; error?: string };
      if (!res.ok) return { ok: false, error: data.error || `HTTP ${res.status}` };
      setVaultHosts(data.hosts ?? []);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Vault error' };
    }
  }, [ensureVaultSession]);

  const removeVaultHost = useCallback(async (host: string) => {
    const token = vaultTokenRef.current;
    if (!token) return;
    try {
      const res = await fetch(`/api/vault/hosts/${encodeURIComponent(host)}`, {
        method: 'DELETE',
        headers: { 'X-Vault-Token': token },
      });
      if (res.ok) {
        const data = (await res.json()) as { hosts?: Array<{ host: string; headerNames: string[]; expiresAt: number }> };
        setVaultHosts(data.hosts ?? []);
      }
    } catch {
      // ignore
    }
  }, []);

  const clearVault = useCallback(async () => {
    const token = vaultTokenRef.current;
    vaultTokenRef.current = null;
    setVaultToken(null);
    setVaultHosts([]);
    if (!token) return;
    try {
      await fetch('/api/vault/session', { method: 'DELETE', headers: { 'X-Vault-Token': token } });
    } catch {
      // ignore
    }
  }, []);

  const refreshBridgeToken = useCallback(async () => {
    try {
      const res = await fetch('/api/bridge/token', { headers: { 'X-PowerFast-UI': '1' } });
      if (!res.ok) return;
      const data = (await res.json()) as { token?: string; pendingCount?: number };
      if (data.token) setBridgeToken(data.token);
      if (typeof data.pendingCount === 'number') setBridgePendingCount(data.pendingCount);
    } catch {
      // ignore
    }
  }, []);

  const rotateBridgeToken = useCallback(async () => {
    try {
      const res = await fetch('/api/bridge/rotate', {
        method: 'POST',
        headers: { 'X-PowerFast-UI': '1' },
      });
      if (!res.ok) return;
      const data = (await res.json()) as { token?: string; pendingCount?: number };
      if (data.token) setBridgeToken(data.token);
      if (typeof data.pendingCount === 'number') setBridgePendingCount(data.pendingCount);
      showToastRef.current(lang === 'ar' ? 'تم تدوير رمز الجسر بنجاح.' : 'Bridge token rotated.');
    } catch {
      // ignore
    }
  }, [lang]);

  const pollBridgeNow = useCallback(async (): Promise<number> => {
    if (!bridgeToken) return 0;
    try {
      const res = await fetch('/api/bridge/poll', {
        headers: { Authorization: `Bearer ${bridgeToken}` },
      });
      if (!res.ok) return 0;
      const data = (await res.json()) as {
        items?: Array<{ id: string; url: string; title?: string; pageUrl?: string }>;
        pendingCount?: number;
      };
      setBridgePendingCount(data.pendingCount ?? 0);
      const items = data.items ?? [];
      if (items.length > 0) {
        addBatch(
          items.map((x) => x.url),
          {
            fileNames: Object.fromEntries(items.filter((x) => x.title).map((x) => [x.url, x.title!])),
          },
        );
        showToastRef.current(
          lang === 'ar'
            ? `تم استقبال ${items.length} رابط من الإضافة`
            : `Received ${items.length} link(s) from extension bridge`,
        );
      }
      return items.length;
    } catch {
      return 0;
    }
  }, [addBatch, bridgeToken, lang]);

  useEffect(() => {
    if (!bridgeEnabled || !bridgeToken) return;
    const t = window.setInterval(() => {
      void pollBridgeNow();
    }, 4000);
    return () => window.clearInterval(t);
  }, [bridgeEnabled, bridgeToken, pollBridgeNow]);

  const incrementBlocked = useCallback((count = 1) => setBrowserSettings((prev) => ({ ...prev, blockedTotal: prev.blockedTotal + count })), []);

  const openSettings = useCallback((section: SettingsSection = 'general') => {
    setSettingsSection(section);
    setActiveRoute('settings');
  }, []);

  const openInBrowser = useCallback((url?: string) => {
    if (url && url.trim()) setPendingBrowserUrl(url.trim());
    setActiveRoute('browser');
  }, []);

  const clearPendingBrowserUrl = useCallback(() => setPendingBrowserUrl(null), []);

  const openDownloadDetails = useCallback((id: number) => {
    setSelectedDownloadId(id);
    setActiveRoute('downloads');
  }, []);

  const openAddModal = useCallback((url?: string, pageUrl?: string, suggestedName?: string) => {
    setAddModalUrl(url ?? null);
    setAddModalPageUrl(pageUrl ?? null);
    setAddModalSuggestedName(suggestedName ?? null);
    setAddModalOpen(true);
  }, []);

  const closeAddModal = useCallback(() => {
    setAddModalOpen(false);
    setAddModalUrl(null);
    setAddModalPageUrl(null);
    setAddModalSuggestedName(null);
  }, []);

  const openStreamPicker = useCallback((url: string, pageUrl?: string) => {
    setStreamPickerUrl(url);
    setStreamPickerPageUrl(pageUrl ?? null);
  }, []);
  const closeStreamPicker = useCallback(() => {
    setStreamPickerUrl(null);
    setStreamPickerPageUrl(null);
  }, []);
  const openTorrentAdd = useCallback((input: TorrentAddInput) => setTorrentAddInput(input), []);
  const closeTorrentAdd = useCallback(() => setTorrentAddInput(null), []);

  const totalActiveSpeedBps = useMemo(() => {
    const dl = downloads.reduce((a, d) => a + (d.state === DownloadState.RUNNING ? d.bytesPerSecond : 0), 0);
    const tr = torrents.reduce((a, t) => a + (t.state === TorrentState.DOWNLOADING ? t.downloadRate : 0), 0);
    const st = streams.reduce((a, x) => a + (x.state === StreamJobState.DOWNLOADING ? x.bytesPerSecond : 0), 0);
    return dl + tr + st;
  }, [downloads, torrents, streams]);

  const totalActiveCount = useMemo(() => {
    const dl = downloads.filter((d) => ACTIVE_STATES.has(d.state)).length;
    const tr = torrents.filter((t) => t.state === TorrentState.DOWNLOADING || t.state === TorrentState.FETCHING_METADATA).length;
    const st = streams.filter((x) => x.state === StreamJobState.DOWNLOADING || x.state === StreamJobState.MERGING || x.state === StreamJobState.QUEUED).length;
    return dl + tr + st;
  }, [downloads, torrents, streams]);

  const value: PowerFastContextValue = {
    lang,
    s,
    isRtl,
    isDark,
    arabicDigits,
    freeSpaceBytes,
    downloads,
    settings,
    engineOptions,
    listPrefs,
    torrents,
    torrentSettings,
    streams,
    bookmarks,
    history,
    adblockSources,
    sitePermissions,
    browserSettings,
    speedHistory,
    storageUsageBytes,
    storageWarning,
    activeRoute,
    setActiveRoute,
    settingsSection,
    openSettings,
    pendingBrowserUrl,
    openInBrowser,
    clearPendingBrowserUrl,
    openDownloadDetails,
    totalActiveSpeedBps,
    totalActiveCount,
    selectedDownloadId,
    setSelectedDownloadId,
    addModalUrl,
    addModalPageUrl,
    addModalSuggestedName,
    addModalOpen,
    openAddModal,
    closeAddModal,
    batchModalOpen,
    setBatchModalOpen,
    streamPickerUrl,
    streamPickerPageUrl,
    openStreamPicker,
    closeStreamPicker,
    torrentAddInput,
    openTorrentAdd,
    closeTorrentAdd,
    toast,
    dismissToast,
    showToast,
    copyText,
    folderPickerSupported,
    saveFolderName,
    chooseSaveFolder,
    clearSaveFolder,
    pageWatches,
    xraySnapshots,
    saveXraySnapshot,
    addPageWatch,
    updatePageWatch,
    removePageWatch,
    runPageWatchNow,
    probe,
    addDownload,
    addBatch,
    pauseDownload,
    resumeDownload,
    retryDownload,
    startNowDownload,
    redownload,
    cancelDownload,
    deleteDownloads,
    trashedDownloads,
    restoreDownloadFromTrash,
    emptyTrash,
    trashedHistory,
    restoreHistoryFromTrash,
    clearFinished,
    pauseAllDownloads,
    resumeAllDownloads,
    editDownload,
    refreshDownloadLink,
    addMirror,
    removeMirror,
    moveDownload,
    applyQueueOrder,
    updateDownloadRule,
    updateSettings,
    updateEngineOptions,
    updateListPrefs,
    importFromText,
    exportJson,
    exportLinks,
    exportDiagnostics,
    resetDemoData,
    loadSamplePlayground,
    clearWorkspaceData,
    addTorrent,
    pauseTorrent,
    resumeTorrent,
    recheckTorrent,
    reannounceTorrent,
    removeTorrent,
    setTorrentFilePriority,
    setTorrentSequential,
    updateTorrentSettings,
    addStream,
    pauseStream,
    resumeStream,
    removeStream,
    addBookmark,
    updateBookmark,
    deleteBookmark,
    importBookmarks,
    recordHistory,
    clearHistory,
    addAdblockSource,
    toggleAdblockSource,
    removeAdblockSource,
    refreshAdblockSources,
    updateSitePermission,
    deleteSitePermission,
    updateBrowserSettings,
    toggleBlockedHost,
    enableBuiltinTrackers,
    recordBlockedForUrl,
    incrementBlocked,
    persistedStorageBackend,
    verifiedHashes,
    removeVerifiedHashEntry,
    previewDownloadId,
    openPreview,
    closePreview,
    startRealDownloadToDisk,
    authVaultOpen,
    openAuthVault,
    closeAuthVault,
    vaultToken,
    vaultHosts,
    addVaultHost,
    removeVaultHost,
    clearVault,
    bridgeToken,
    bridgeEnabled,
    bridgePendingCount,
    setBridgeEnabled,
    refreshBridgeToken,
    rotateBridgeToken,
    pollBridgeNow,
  };

  return <PowerFastContext.Provider value={value}>{children}</PowerFastContext.Provider>;
}

export function usePowerFast(): PowerFastContextValue {
  const ctx = useContext(PowerFastContext);
  if (!ctx) throw new Error('usePowerFast must be used inside PowerFastProvider');
  return ctx;
}
