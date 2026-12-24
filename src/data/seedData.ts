// Seed data faithfully ported from FakeDownloadsApi.kt, plus realistic Torrents, Streams, and Browser fixtures

import {
  AdblockSource,
  BookmarkNode,
  BrowserSettings,
  CompletionAction,
  ConflictPolicy,
  DateFilter,
  DetectedMedia,
  DownloadItem,
  DownloadState,
  EncryptionMode,
  EngineOptions,
  FailureKind,
  FilePriority,
  HistoryEntry,
  ListPrefs,
  NetworkLogEntry,
  NetworkRule,
  ProtectionClass,
  SeedLimitAction,
  SegmentView,
  Settings,
  SitePermission,
  SortKey,
  SplitMode,
  StreamEntry,
  StreamJobState,
  StreamManifest,
  StreamProtocol,
  TorrentItem,
  TorrentSettings,
  TorrentState,
  TrickleMode,
  WaitReason,
} from '../types/models';
import { guessMimeType } from '../logic/format';

const MB = 1024 * 1024;

export function segmentsFor(total: number | null, connections: number, resumable: boolean, downloaded: number): SegmentView[] {
  if (total == null || total <= 0) return [];
  const n = resumable ? Math.min(32, Math.max(1, connections)) : 1;
  const size = Math.floor(total / n);
  let left = downloaded;
  const out: SegmentView[] = [];
  for (let i = 0; i < n; i++) {
    const start = i * size;
    const end = i === n - 1 ? total - 1 : start + size - 1;
    const len = end - start + 1;
    const committed = Math.max(0, Math.min(len, left));
    left -= committed;
    out.push({ index: i, start, end, committed });
  }
  return out;
}

function unevenSegments(total: number, connections: number, fraction: number): SegmentView[] {
  const base = segmentsFor(total, connections, true, 0);
  return base.map((seg, i) => {
    const len = seg.end - seg.start + 1;
    const f = Math.max(0, Math.min(1, fraction * (1.4 - (i % 4) * 0.25)));
    return { ...seg, committed: Math.floor(len * f) };
  });
}

export function createInitialDownloads(now = Date.now()): DownloadItem[] {
  let pos = 0;
  function make(
    id: number,
    name: string,
    total: number | null,
    done: number,
    state: DownloadState,
    opts?: {
      failure?: FailureKind | null;
      detail?: string | null;
      resumable?: boolean;
      connections?: number;
      rule?: NetworkRule;
      ageMin?: number;
      checksum?: string | null;
      verified?: boolean | null;
      waitReason?: WaitReason | null;
      scheduledAtMillis?: number | null;
      mirrors?: string[];
    },
  ): DownloadItem {
    pos++;
    const resumable = opts?.resumable ?? true;
    const connections = resumable ? (opts?.connections ?? 8) : 1;
    const segments =
      total != null && resumable
        ? unevenSegments(total, connections, done)
        : segmentsFor(total, 1, false, Math.floor((total ?? 0) * done));
    const downloaded =
      state === DownloadState.COMPLETED && total != null
        ? total
        : total == null
          ? 12 * MB
          : Math.min(total, segments.reduce((a, s) => a + s.committed, 0));
    const ageMin = opts?.ageMin ?? 30;
    const createdAtMillis = now - ageMin * 60_000;
    return {
      id,
      url: `https://files.example.org/pub/${encodeURIComponent(name)}`,
      fileName: name,
      mimeType: guessMimeType(name),
      totalBytes: total,
      downloadedBytes: downloaded,
      bytesPerSecond: state === DownloadState.RUNNING ? 1_850_000 : 0,
      etaSeconds: state === DownloadState.RUNNING && total != null ? Math.floor((total - downloaded) / 1_850_000) : null,
      state,
      failure: opts?.failure ?? null,
      failureDetail: opts?.detail ?? null,
      resumable,
      connections,
      segments: state === DownloadState.COMPLETED && total != null ? segmentsFor(total, connections, resumable, total) : segments,
      queuePosition: pos,
      networkRule: opts?.rule ?? NetworkRule.ANY,
      destinationLabel: 'Download/PowerFast',
      createdAtMillis,
      startedAtMillis: state === DownloadState.RUNNING || state === DownloadState.COMPLETED ? createdAtMillis + 4000 : null,
      completedAtMillis: state === DownloadState.COMPLETED ? now - (ageMin - 5) * 60_000 : null,
      checksum: opts?.checksum ?? null,
      checksumVerified: opts?.verified ?? null,
      waitReason: opts?.waitReason ?? null,
      scheduledAtMillis: opts?.scheduledAtMillis ?? (state === DownloadState.SCHEDULED ? now + 90_000 : null),
      mirrors: opts?.mirrors ?? [],
      headers: {},
    };
  }

  return [
    make(1, 'lecture-arabic-grammar-part3.mp4', 980 * MB, 0.42, DownloadState.RUNNING, {
      rule: NetworkRule.WIFI_ONLY,
      mirrors: ['https://mirror2.example.org/lectures/part3.mp4'],
    }),
    make(2, 'debian-13-netinst-arm64.iso', 654 * MB, 0.0, DownloadState.WAITING_WIFI, { rule: NetworkRule.WIFI_ONLY }),
    make(3, 'تقرير الميزانية ٢٠٢٦.pdf', 8_800_000, 0.37, DownloadState.RETRYING, {
      failure: FailureKind.NETWORK,
      detail: 'attempt 3 — connection reset',
      connections: 4,
    }),
    make(4, 'podcast-episode-118.mp3', 61 * MB, 0.36, DownloadState.FAILED, {
      failure: FailureKind.CAPTIVE_PORTAL,
      detail: 'HTTP 200 — Content-Type: text/html\nexpected: audio/mpeg\ncaptive-portal check: positive',
      connections: 4,
    }),
    make(5, 'physics-term2.zip', 240 * MB, 0.30, DownloadState.PAUSED),
    make(6, 'ubuntu-24.04-desktop-amd64.iso', 5_900 * MB, 0.0, DownloadState.QUEUED),
    make(7, 'android-sdk-tools.tar.gz', 1_200 * MB, 0.0, DownloadState.SCHEDULED),
    make(8, 'firmware-update-v2.bin', 96 * MB, 0.55, DownloadState.WAITING_NETWORK),
    make(9, 'live-radio-recording.aac', null, 0.0, DownloadState.RUNNING, { resumable: false }),
    make(10, 'big-dataset-2026.csv', 3_400 * MB, 0.81, DownloadState.FAILED, {
      failure: FailureKind.NO_SPACE,
      detail: 'ENOSPC: 120 MB free, 640 MB needed',
    }),
    make(11, 'course-video-week1.mp4', 410 * MB, 0.12, DownloadState.FAILED, {
      failure: FailureKind.LINK_EXPIRED,
      detail: 'HTTP 403 — signed URL expired',
    }),
    make(12, 'setup-tool-1.4.exe', 44 * MB, 1.0, DownloadState.FAILED, {
      failure: FailureKind.CHECKSUM_MISMATCH,
      detail: 'expected sha256:0000aa…7c31\nactual   sha256:9f2c…e41a',
      checksum: 'sha256:0000aa7c31',
      verified: false,
    }),
    make(13, 'secure-backup.7z', 150 * MB, 0.05, DownloadState.FAILED, {
      failure: FailureKind.PROXY_FAILED_CLOSED,
      detail: 'SOCKS5 127.0.0.1:1080 — connection refused',
    }),
    make(14, 'map-tiles-yemen.zip', 720 * MB, 0.64, DownloadState.FAILED, {
      failure: FailureKind.SIZE_CHANGED,
      detail: 'ETag changed; Content-Length 720 MB → 731 MB',
    }),
    make(15, 'old-notes.txt', 2 * MB, 0.2, DownloadState.CANCELLED, {
      failure: FailureKind.CANCELLED_BY_USER,
      connections: 1,
    }),
    make(16, 'photo-archive-2025.zip', 1_350 * MB, 1.0, DownloadState.COMPLETED, {
      ageMin: 600,
      checksum: 'sha256:3b7d4f19c2a8e6f0d5b1a9c7e3f2d8b6a4c0e9f7d5b3a1c8e6f4d2b0a9c7e5f3',
      verified: true,
    }),
    make(17, 'quran-recitation-al-baqarah.mp3', 118 * MB, 1.0, DownloadState.COMPLETED, { ageMin: 1500 }),
    make(18, 'app-release-notes.pdf', 1_400_000, 1.0, DownloadState.COMPLETED, { ageMin: 3000, connections: 1 }),
    make(19, 'small-test-file.zip', 6 * MB, 0.92, DownloadState.RUNNING, { connections: 4 }),
  ];
}

export const DEFAULT_SETTINGS: Settings = {
  defaultConnections: 8,
  maxParallelDownloads: 3,
  networkRule: NetworkRule.ANY,
  globalSpeedLimitBytesPerSecond: null,
  autoRetry: true,
  retryBudgetMinutes: 34,
  clipboardOnOpen: true,
  language: 'ar',
  theme: 'system',
  dynamicColor: false,
  proxy: null,
  destinationLabel: 'Download/PowerFast',
  duplicatePolicy: ConflictPolicy.ASK,
  fileExistsPolicy: ConflictPolicy.RENAME,
  maxDownloadsPerHost: 0,
  hostRules: [],
  proxies: [],
  lowSpaceThresholdBytes: 200 * MB,
  exactAlarms: true,
  dailyWindow: null,
  engineMode: 'auto',
};

export const DEFAULT_ENGINE_OPTIONS: EngineOptions = {
  splitMode: SplitMode.SMART,
  maxRetries: -1,
  preallocate: false,
  checkpointSeconds: 2,
  speedFloorBytesPerSecond: 4096,
  speedFloorWindowSeconds: 10,
  autoHash: null,
  maxSizeOnMobileBytes: 0,
  trickle: TrickleMode.AUTO,
  wifiAboveBytes: 0,
  userAgent: null,
  minTls: '1.2',
  hostProfiles: [],
  maxParallelOnMobile: 0,
  forceExtraSlots: 2,
  linkHandlerEnabled: true,
  quickAdd: false,
  autoAddIntercepted: false,
  clipboardWatch: true,
  beautifyNames: false,
  catalogByType: false,
  defaultFolder: '',
  recentFolders: ['Video', 'Documents', 'Archives'],
  windowDays: [],
  closeAfterScheduledStop: false,
  pauseBelowBatteryPercent: 0,
  onlyWhenCharging: false,
  onComplete: CompletionAction.NONE,
  exitWhenAllDone: false,
  soundOnComplete: false,
  numerals: 'latin',
  expertMode: false,
};

export const DEFAULT_LIST_PREFS: ListPrefs = {
  showSpeed: true,
  showEta: true,
  showBadges: true,
  showSegments: true,
  showStats: false,
  averageSpeed: false,
  sizeUnits: 'binary',
  speedInBits: false,
  showFab: true,
  showHeaderButtons: true,
  barAtBottom: false,
  longPressMenu: true,
  query: {
    sort: SortKey.QUEUE,
    descending: false,
    kinds: [],
    date: DateFilter.ANY,
  },
};

export const DEFAULT_TORRENT_SETTINGS: TorrentSettings = {
  enabled: true,
  sequentialByDefault: false,
  addDefaultTrackers: true,
  defaultTrackers: ['udp://tracker.opentrackr.org:1337/announce'],
  watchFolderEnabled: false,
  removeAddedTorrentFiles: true,
  seedingEnabled: true,
  maxActiveSeeds: 5,
  seedRatioLimit: 2.0,
  seedTimeLimitMinutes: 60,
  seedLimitAction: SeedLimitAction.STOP,
  stopSeedingOnMeteredNetwork: true,
  downloadLimit: null,
  uploadLimit: null,
  seedingUploadLimit: null,
  maxConnections: 210,
  maxConnectionsPerTorrent: 70,
  uploadSlotsPerTorrent: 4,
  maxActiveDownloads: 3,
  dht: true,
  lsd: true,
  pex: true,
  utp: true,
  portMapping: true,
  incomingConnections: true,
  randomPort: true,
  listenPort: 37000,
  anonymousMode: false,
  encryption: EncryptionMode.PREFER,
  networkRule: NetworkRule.ANY,
};

export function createInitialTorrents(now = Date.now()): TorrentItem[] {
  const pieces1 = Array.from({ length: 64 }, (_, i) => (i < 42 ? 1 : i < 46 ? 0.45 : 0));
  const files1 = [
    { index: 0, path: 'ubuntu-24.04.1-desktop-amd64.iso', size: 6_180 * MB, priority: FilePriority.HIGH, doneBytes: 4_080 * MB },
    { index: 1, path: 'SHA256SUMS', size: 4_200, priority: FilePriority.NORMAL, doneBytes: 4_200 },
    { index: 2, path: 'SHA256SUMS.gpg', size: 833, priority: FilePriority.NORMAL, doneBytes: 833 },
  ];
  const files2 = [
    { index: 0, path: 'blender-4.3-demo-scenes/classroom.blend', size: 420 * MB, priority: FilePriority.NORMAL, doneBytes: 420 * MB },
    { index: 1, path: 'blender-4.3-demo-scenes/textures.tar', size: 890 * MB, priority: FilePriority.NORMAL, doneBytes: 890 * MB },
  ];
  return [
    {
      id: 'd41d8cd98f00b204e9800998ecf8427e01234567',
      name: 'ubuntu-24.04.1-desktop-amd64.iso',
      state: TorrentState.DOWNLOADING,
      progress: 0.66,
      totalWanted: 6_180 * MB,
      doneBytes: 4_080 * MB,
      downloadRate: 3_400_000,
      uploadRate: 380_000,
      uploadedBytes: 620 * MB,
      downloadedBytes: 4_080 * MB,
      ratio: 0.15,
      seedingSeconds: 0,
      peers: 18,
      seeds: 42,
      etaSeconds: 617,
      sequential: false,
      errorDetail: null,
      destinationLabel: 'Download/PowerFast/Torrents',
      addedAtMillis: now - 45 * 60_000,
      completedAtMillis: null,
      downloadLimit: null,
      uploadLimit: null,
      queuePosition: 1,
      hasMetadata: true,
      availability: 12.4,
      files: files1,
      peerList: [
        { address: '185.125.190.42:51413', client: 'qBittorrent 4.6.5', downloadRate: 1_200_000, uploadRate: 110_000, progress: 1, transport: 'UTP', encrypted: true },
        { address: '91.189.91.81:6881', client: 'Transmission 4.0.6', downloadRate: 850_000, uploadRate: 0, progress: 1, transport: 'TCP', encrypted: true },
        { address: '198.51.100.14:44312', client: 'libtorrent 2.1.0', downloadRate: 620_000, uploadRate: 90_000, progress: 0.84, transport: 'UTP', encrypted: false },
      ],
      trackers: [
        { url: 'https://torrent.ubuntu.com/announce', tier: 0, working: true, updating: false, fails: 0, message: 'OK (seeds: 42)' },
        { url: 'udp://tracker.opentrackr.org:1337/announce', tier: 1, working: true, updating: false, fails: 0, message: 'OK' },
      ],
      pieces: pieces1,
      metadata: {
        infoHashV1: 'd41d8cd98f00b204e9800998ecf8427e01234567',
        infoHashV2: null,
        name: 'ubuntu-24.04.1-desktop-amd64.iso',
        totalSize: 6_180 * MB,
        pieceLength: 262_144,
        pieceCount: 24720,
        files: files1,
        trackers: ['https://torrent.ubuntu.com/announce', 'udp://tracker.opentrackr.org:1337/announce'],
        webSeeds: [],
        comment: 'Ubuntu 24.04.1 LTS Desktop amd64',
        createdBy: 'mktorrent 1.1',
        creationDateSeconds: Math.floor((now - 86_400_000 * 30) / 1000),
        isPrivate: false,
      },
    },
    {
      id: '89ab23cd45ef670123456789abcdef0123456789',
      name: 'blender-4.3-demo-scenes',
      state: TorrentState.SEEDING,
      progress: 1.0,
      totalWanted: 1_310 * MB,
      doneBytes: 1_310 * MB,
      downloadRate: 0,
      uploadRate: 510_000,
      uploadedBytes: 1_840 * MB,
      downloadedBytes: 1_310 * MB,
      ratio: 1.4,
      seedingSeconds: 4320,
      peers: 7,
      seeds: 19,
      etaSeconds: null,
      sequential: false,
      errorDetail: null,
      destinationLabel: 'Download/PowerFast/Torrents',
      addedAtMillis: now - 180 * 60_000,
      completedAtMillis: now - 90 * 60_000,
      downloadLimit: null,
      uploadLimit: null,
      queuePosition: 2,
      hasMetadata: true,
      availability: 19,
      files: files2,
      peerList: [
        { address: '203.0.113.21:55210', client: 'Deluge 2.1.1', downloadRate: 0, uploadRate: 280_000, progress: 0.42, transport: 'TCP', encrypted: true },
        { address: '192.0.2.88:41200', client: 'qBittorrent 5.0.0', downloadRate: 0, uploadRate: 230_000, progress: 0.77, transport: 'UTP', encrypted: true },
      ],
      trackers: [
        { url: 'udp://tracker.opentrackr.org:1337/announce', tier: 0, working: true, updating: false, fails: 0, message: 'Announced' },
      ],
      pieces: Array.from({ length: 64 }, () => 1),
      metadata: {
        infoHashV1: '89ab23cd45ef670123456789abcdef0123456789',
        infoHashV2: 'c1e4f8a2b3d690123456789abcdef0123456789abcdef0123456789abcdef01',
        name: 'blender-4.3-demo-scenes',
        totalSize: 1_310 * MB,
        pieceLength: 1_048_576,
        pieceCount: 1310,
        files: files2,
        trackers: ['udp://tracker.opentrackr.org:1337/announce'],
        webSeeds: [],
        comment: 'Open license CC-BY demo scenes',
        createdBy: 'libtorrent 2.1',
        creationDateSeconds: Math.floor((now - 86_400_000 * 10) / 1000),
        isPrivate: false,
      },
    },
  ];
}

export function createInitialStreams(now = Date.now()): StreamEntry[] {
  return [
    {
      id: 'stream-1',
      url: 'https://cdn.example.org/hls/arabic-typography-course/master.m3u8',
      fileName: 'arabic-typography-lesson-04.mp4',
      qualityLabel: '1080p',
      protocol: StreamProtocol.HLS,
      state: StreamJobState.DOWNLOADING,
      partsDone: 48,
      partsTotal: 120,
      bytes: 186 * MB,
      bytesPerSecond: 2_250_000,
      audioLabel: 'العربية (AAC 128k)',
      subtitleLabel: 'العربية (WebVTT)',
      createdAtMillis: now - 4 * 60_000,
    },
  ];
}

export function buildSampleStreamManifest(url: string): StreamManifest {
  const lower = url.toLowerCase();
  const isDash = lower.includes('.mpd') || lower.includes('dash');
  if (lower.includes('drm') || lower.includes('widevine') || lower.includes('playready') || lower.includes('fairplay')) {
    return {
      sourceUrl: url,
      protocol: isDash ? StreamProtocol.DASH : StreamProtocol.HLS,
      variants: [],
      audio: [],
      subtitles: [],
      live: false,
      durationSec: 1840,
      protection: ProtectionClass.DRM_PROTECTED,
      protectionSystem: lower.includes('fairplay') ? 'FairPlay' : lower.includes('playready') ? 'PlayReady' : 'Widevine',
      refusal: {
        reason: 'DRM_PROTECTED' as StreamManifest['refusal'] extends { reason: infer R } ? R : never,
        message: 'Widevine / PlayReady / FairPlay DRM signalled — download refused per policy.',
      },
    };
  }
  const isAes = lower.includes('aes');
  return {
    sourceUrl: url,
    protocol: isDash ? StreamProtocol.DASH : StreamProtocol.HLS,
    variants: [
      { id: 'v1080', protocol: isDash ? StreamProtocol.DASH : StreamProtocol.HLS, qualityLabel: '1080p', width: 1920, height: 1080, frameRate: 30, bandwidth: 4_800_000, codecs: 'avc1.640028', estimatedBytes: 420 * MB },
      { id: 'v720', protocol: isDash ? StreamProtocol.DASH : StreamProtocol.HLS, qualityLabel: '720p', width: 1280, height: 720, frameRate: 30, bandwidth: 2_600_000, codecs: 'avc1.4d401f', estimatedBytes: 228 * MB },
      { id: 'v480', protocol: isDash ? StreamProtocol.DASH : StreamProtocol.HLS, qualityLabel: '480p', width: 854, height: 480, frameRate: 30, bandwidth: 1_200_000, codecs: 'avc1.4d401e', estimatedBytes: 105 * MB },
      { id: 'v360', protocol: isDash ? StreamProtocol.DASH : StreamProtocol.HLS, qualityLabel: '360p', width: 640, height: 360, frameRate: 30, bandwidth: 680_000, codecs: 'avc1.42c01e', estimatedBytes: 59 * MB },
    ],
    audio: [
      { id: 'a-ar', kind: 'AUDIO', language: 'ar', name: 'العربية (AAC 128k)', isDefault: true, codecs: 'mp4a.40.2' },
      { id: 'a-en', kind: 'AUDIO', language: 'en', name: 'English (AAC 128k)', codecs: 'mp4a.40.2' },
    ],
    subtitles: [
      { id: 's-ar', kind: 'SUBTITLE', language: 'ar', name: 'العربية (WebVTT)', isDefault: true },
      { id: 's-en', kind: 'SUBTITLE', language: 'en', name: 'English (WebVTT)' },
    ],
    live: lower.includes('live'),
    durationSec: 700,
    protection: isAes ? ProtectionClass.ENCRYPTED_AUTHORIZED_KEY : ProtectionClass.UNENCRYPTED,
    protectionSystem: isAes ? 'AES-128 (clear-key)' : null,
    refusal: null,
  };
}

export const DEFAULT_BROWSER_SETTINGS: BrowserSettings = {
  historyEnabled: true,
  rememberTabs: true,
  bottomAddressBar: false,
  javascript: true,
  blockImages: false,
  captureMedia: true,
  adblockEnabled: true,
  popupBlocker: true,
  adblockAutoUpdate: true,
  adblockIntervalDays: 7,
  blockedTotal: 142,
  searchEngine: 'DUCKDUCKGO',
  homePage: 'about:blank',
};

export const INITIAL_BOOKMARKS: BookmarkNode[] = [
  { id: 'bm-f1', parentId: null, isFolder: true, title: 'Open Source ISOs', url: null, createdAtMillis: Date.now() - 86400000 * 5 },
  { id: 'bm-1', parentId: 'bm-f1', isFolder: false, title: 'Debian ARM64 Downloads', url: 'https://cdimage.debian.org/debian-cd/', createdAtMillis: Date.now() - 86400000 * 4 },
  { id: 'bm-2', parentId: null, isFolder: false, title: 'HLS & DASH Media Lab', url: 'https://media.example.org/open-streams', createdAtMillis: Date.now() - 86400000 * 3 },
  { id: 'bm-3', parentId: null, isFolder: false, title: 'Arabic Open Courses', url: 'https://courses.example.org/arabic', createdAtMillis: Date.now() - 86400000 * 2 },
];

export const INITIAL_HISTORY: HistoryEntry[] = [
  { id: 'h-1', title: 'HLS & DASH Media Lab', url: 'https://media.example.org/open-streams', visitedAtMillis: Date.now() - 18 * 60_000 },
  { id: 'h-2', title: 'Arabic Open Courses', url: 'https://courses.example.org/arabic', visitedAtMillis: Date.now() - 95 * 60_000 },
];

export const INITIAL_ADBLOCK_SOURCES: AdblockSource[] = [
  {
    id: 'src-builtin',
    name: 'PowerFast Starter Hosts',
    url: '',
    builtIn: true,
    enabled: true,
    hostCount: 1248,
    lastSuccessMillis: Date.now() - 86400000,
    licence: 'CC0-1.0',
  },
  {
    id: 'src-steven',
    name: 'StevenBlack Hosts (Unified)',
    url: 'https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts',
    builtIn: false,
    enabled: true,
    hostCount: 142310,
    lastSuccessMillis: Date.now() - 86400000 * 2,
    licence: 'MIT',
  },
];

export const INITIAL_SITE_PERMISSIONS: SitePermission[] = [
  {
    site: 'media.example.org',
    javascript: true,
    images: true,
    desktopMode: false,
    adblock: true,
    popups: false,
    cookieConsent: 'ALLOW',
  },
  {
    site: 'courses.example.org',
    javascript: true,
    images: true,
    desktopMode: false,
    adblock: true,
    popups: false,
    cookieConsent: 'ASK',
  },
];

export interface SampleBrowserPage {
  url: string;
  title: string;
  media: DetectedMedia[];
  network: NetworkLogEntry[];
}

export const SAMPLE_BROWSER_PAGES: SampleBrowserPage[] = [
  {
    url: 'https://media.example.org/open-streams',
    title: 'HLS & DASH Media Lab',
    media: [
      { id: 'm1', url: 'https://cdn.example.org/streams/documentary-4k/master.m3u8', fileName: 'documentary-4k.mp4', kind: 'HLS', mimeType: 'application/vnd.apple.mpegurl', sizeBytes: 420 * MB, protection: ProtectionClass.UNENCRYPTED },
      { id: 'm2', url: 'https://cdn.example.org/streams/history-dash/manifest.mpd', fileName: 'history-episode.mp4', kind: 'DASH', mimeType: 'application/dash+xml', sizeBytes: 228 * MB, protection: ProtectionClass.UNENCRYPTED },
      { id: 'm3', url: 'https://cdn.example.org/streams/drm-sample/master.m3u8', fileName: 'protected-movie.mp4', kind: 'DRM', mimeType: 'application/vnd.apple.mpegurl', sizeBytes: null, protection: ProtectionClass.DRM_PROTECTED, protectionSystem: 'Widevine' },
    ],
    network: [
      { id: 'n1', url: 'https://media.example.org/open-streams', method: 'GET', status: 200, contentType: 'text/html', contentLength: 24580, kind: 'NONE', blocked: false, elapsedMillis: 84, timeMillis: Date.now() - 4000 },
      { id: 'n2', url: 'https://ads.tracker.example/pixel.js', method: 'GET', status: 0, contentType: 'text/javascript', contentLength: null, kind: 'NONE', blocked: true, elapsedMillis: 2, timeMillis: Date.now() - 3600 },
      { id: 'n3', url: 'https://cdn.example.org/streams/documentary-4k/master.m3u8', method: 'GET', status: 200, contentType: 'application/vnd.apple.mpegurl', contentLength: 1842, kind: 'HLS', blocked: false, elapsedMillis: 121, timeMillis: Date.now() - 3200 },
      { id: 'n4', url: 'https://cdn.example.org/streams/history-dash/manifest.mpd', method: 'GET', status: 200, contentType: 'application/dash+xml', contentLength: 3910, kind: 'DASH', blocked: false, elapsedMillis: 145, timeMillis: Date.now() - 2800 },
    ],
  },
  {
    url: 'https://courses.example.org/arabic',
    title: 'Arabic Open Courses',
    media: [
      { id: 'm4', url: 'https://courses.example.org/files/arabic-syntax-ch1.mp4', fileName: 'arabic-syntax-ch1.mp4', kind: 'VIDEO', mimeType: 'video/mp4', sizeBytes: 184 * MB, protection: ProtectionClass.UNENCRYPTED },
      { id: 'm5', url: 'https://courses.example.org/files/arabic-syntax-slides.pdf', fileName: 'arabic-syntax-slides.pdf', kind: 'FILE', mimeType: 'application/pdf', sizeBytes: 14 * MB, protection: ProtectionClass.UNENCRYPTED },
      { id: 'm6', url: 'https://courses.example.org/audio/summary-lesson1.mp3', fileName: 'summary-lesson1.mp3', kind: 'AUDIO', mimeType: 'audio/mpeg', sizeBytes: 22 * MB, protection: ProtectionClass.UNENCRYPTED },
    ],
    network: [
      { id: 'n5', url: 'https://courses.example.org/arabic', method: 'GET', status: 200, contentType: 'text/html', contentLength: 31200, kind: 'NONE', blocked: false, elapsedMillis: 92, timeMillis: Date.now() - 5000 },
      { id: 'n6', url: 'https://courses.example.org/files/arabic-syntax-ch1.mp4', method: 'HEAD', status: 206, contentType: 'video/mp4', contentLength: 184 * MB, kind: 'VIDEO', blocked: false, elapsedMillis: 110, timeMillis: Date.now() - 4100 },
      { id: 'n7', url: 'https://courses.example.org/files/arabic-syntax-slides.pdf', method: 'GET', status: 200, contentType: 'application/pdf', contentLength: 14 * MB, kind: 'FILE', blocked: false, elapsedMillis: 67, timeMillis: Date.now() - 3700 },
    ],
  },
];

export const OPEN_SOURCE_COMPONENTS = [
  { name: 'React & React DOM', licence: 'MIT' },
  { name: 'TypeScript', licence: 'Apache-2.0' },
  { name: 'Vite', licence: 'MIT' },
  { name: 'Tailwind CSS', licence: 'MIT' },
  { name: 'Lucide Icons', licence: 'ISC' },
  { name: 'Original Kotlin/JVM Core Design (:core / :discovery)', licence: 'Apache-2.0 / MIT' },
  { name: 'OkHttp (original Android engine)', licence: 'Apache-2.0' },
  { name: 'libtorrent4j (original torrent wrapper)', licence: 'MIT / BSD-3' },
];
