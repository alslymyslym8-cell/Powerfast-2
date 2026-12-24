// Direct TypeScript port of :model, :torrent, :streams-core, and :browser contracts

export enum DownloadState {
  QUEUED = 'QUEUED',
  PROBING = 'PROBING',
  RUNNING = 'RUNNING',
  PAUSED = 'PAUSED',
  WAITING_NETWORK = 'WAITING_NETWORK',
  WAITING_WIFI = 'WAITING_WIFI',
  SCHEDULED = 'SCHEDULED',
  RETRYING = 'RETRYING',
  VERIFYING = 'VERIFYING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
}

export enum FailureKind {
  NETWORK = 'NETWORK',
  HTTP = 'HTTP',
  LINK_EXPIRED = 'LINK_EXPIRED',
  NO_SPACE = 'NO_SPACE',
  STORAGE_DENIED = 'STORAGE_DENIED',
  CHECKSUM_MISMATCH = 'CHECKSUM_MISMATCH',
  SIZE_CHANGED = 'SIZE_CHANGED',
  PROXY_FAILED_CLOSED = 'PROXY_FAILED_CLOSED',
  CANCELLED_BY_USER = 'CANCELLED_BY_USER',
  UNKNOWN = 'UNKNOWN',
  CAPTIVE_PORTAL = 'CAPTIVE_PORTAL',
  UNSUPPORTED_RESOURCE = 'UNSUPPORTED_RESOURCE',
  PROTECTED = 'PROTECTED',
}

export enum NetworkRule {
  ANY = 'ANY',
  WIFI_ONLY = 'WIFI_ONLY',
  UNMETERED_ONLY = 'UNMETERED_ONLY',
}

export enum WaitReason {
  CAPTIVE_PORTAL = 'CAPTIVE_PORTAL',
  LOW_SPACE = 'LOW_SPACE',
  OUTSIDE_WINDOW = 'OUTSIDE_WINDOW',
  HOST_LIMIT = 'HOST_LIMIT',
}

export enum ConflictPolicy {
  ASK = 'ASK',
  RENAME = 'RENAME',
  OVERWRITE = 'OVERWRITE',
  SKIP = 'SKIP',
}

export enum SplitMode {
  SMART = 'SMART',
  CLASSIC = 'CLASSIC',
}

export enum TrickleMode {
  OFF = 'OFF',
  AUTO = 'AUTO',
  ON = 'ON',
}

export enum CompletionAction {
  NONE = 'NONE',
  OPEN_FILE = 'OPEN_FILE',
  OPEN_FOLDER = 'OPEN_FOLDER',
  REMOVE_FROM_LIST = 'REMOVE_FROM_LIST',
}

export interface NamedProxy {
  name: string;
  spec: string;
}

export interface HostRule {
  pattern: string;
  maxConnections: number;
}

export interface HostProfile {
  pattern: string;
  speedLimitBytesPerSecond?: number | null;
  userAgent?: string | null;
  username?: string | null;
  password?: string | null;
}

export interface SegmentView {
  index: number;
  start: number;
  end: number;
  committed: number;
}

export interface DownloadItem {
  id: number;
  url: string;
  fileName: string;
  mimeType: string | null;
  totalBytes: number | null;
  downloadedBytes: number;
  bytesPerSecond: number;
  etaSeconds: number | null;
  state: DownloadState;
  failure: FailureKind | null;
  failureDetail: string | null;
  resumable: boolean;
  connections: number;
  segments: SegmentView[];
  queuePosition: number;
  networkRule: NetworkRule;
  destinationLabel: string;
  createdAtMillis: number;
  completedAtMillis: number | null;
  checksum: string | null;
  checksumVerified: boolean | null;
  scheduledAtMillis?: number | null;
  waitReason?: WaitReason | null;
  mirrors: string[];
  proxyName?: string | null;
  speedLimitBytesPerSecond?: number | null;
  startedAtMillis?: number | null;
  startNowOverride?: boolean;
  headers: Record<string, string>;
  fileMissing?: boolean;
  folder?: string | null;
  onComplete?: CompletionAction | null;
  pageUrl?: string | null;
  forced?: boolean;
  isRealDownload?: boolean;
  hasStoredPreview?: boolean;
  persistedPartialBytes?: number;
  persistedStorageKind?: 'opfs' | 'idb' | null;
  retryAttempts?: number;
}

export interface EditRequest {
  fileName?: string;
  connections?: number;
  speedLimitBytesPerSecond?: number | null; // 0 removes limit
  networkRule?: NetworkRule;
  checksum?: string | null; // "" removes checksum
  headers?: Record<string, string>;
  proxyName?: string | null;
  folder?: string | null;
  onComplete?: CompletionAction | null;
}

export interface ProbeResult {
  finalUrl: string;
  fileName: string;
  mimeType: string | null;
  totalBytes: number | null;
  resumable: boolean;
  error: string | null;
  detectedType?: string | null;
  supportStatus?: string | null;
  conflicts: string[];
  blockedReason?: string | null;
}

export interface AddRequest {
  url: string;
  fileName?: string | null;
  headers?: Record<string, string>;
  connections?: number | null;
  networkRule?: NetworkRule | null;
  startPaused?: boolean;
  scheduledAtMillis?: number | null;
  checksum?: string | null;
  speedLimitBytesPerSecond?: number | null;
  mirrors?: string[];
  proxyName?: string | null;
  onDuplicate?: ConflictPolicy | null;
  folder?: string | null;
  onComplete?: CompletionAction | null;
  pageUrl?: string | null;
  force?: boolean;
  totalBytes?: number | null;
  mimeType?: string | null;
  resumable?: boolean | null;
}

export interface ImportResult {
  added: number;
  duplicatesSkipped: number;
  rejectedLines: number;
  errors: string[];
}

export type EngineMode = 'auto' | 'real' | 'simulation';

export interface Settings {
  defaultConnections: number;
  maxParallelDownloads: number;
  networkRule: NetworkRule;
  globalSpeedLimitBytesPerSecond: number | null;
  autoRetry: boolean;
  retryBudgetMinutes: number;
  clipboardOnOpen: boolean;
  language: 'system' | 'ar' | 'en';
  theme: 'system' | 'light' | 'dark';
  dynamicColor: boolean;
  proxy: string | null;
  destinationLabel: string;
  duplicatePolicy: ConflictPolicy;
  fileExistsPolicy: ConflictPolicy;
  maxDownloadsPerHost: number;
  hostRules: HostRule[];
  proxies: NamedProxy[];
  lowSpaceThresholdBytes: number;
  exactAlarms: boolean;
  dailyWindow: string | null;
  engineMode?: EngineMode;
}

export interface EngineOptions {
  splitMode: SplitMode;
  maxRetries: number;
  preallocate: boolean;
  checkpointSeconds: number;
  speedFloorBytesPerSecond: number;
  speedFloorWindowSeconds: number;
  autoHash: string | null;
  maxSizeOnMobileBytes: number;
  trickle: TrickleMode;
  wifiAboveBytes: number;
  userAgent: string | null;
  minTls: '1.2' | '1.3';
  hostProfiles: HostProfile[];
  maxParallelOnMobile: number;
  forceExtraSlots: number;
  linkHandlerEnabled: boolean;
  quickAdd: boolean;
  autoAddIntercepted: boolean;
  clipboardWatch: boolean;
  beautifyNames: boolean;
  catalogByType: boolean;
  defaultFolder: string;
  recentFolders: string[];
  windowDays: number[];
  closeAfterScheduledStop: boolean;
  pauseBelowBatteryPercent: number;
  onlyWhenCharging: boolean;
  onComplete: CompletionAction;
  exitWhenAllDone: boolean;
  soundOnComplete: boolean;
  numerals: 'latin' | 'arabic';
  expertMode: boolean;
}

export enum SortKey {
  QUEUE = 'QUEUE',
  NAME = 'NAME',
  SIZE = 'SIZE',
  ADDED = 'ADDED',
  PROGRESS = 'PROGRESS',
  TYPE = 'TYPE',
}

export enum DateFilter {
  ANY = 'ANY',
  TODAY = 'TODAY',
  WEEK = 'WEEK',
  MONTH = 'MONTH',
}

export enum FileKind {
  VIDEO = 'VIDEO',
  AUDIO = 'AUDIO',
  IMAGE = 'IMAGE',
  DOCUMENT = 'DOCUMENT',
  ARCHIVE = 'ARCHIVE',
  APP = 'APP',
  OTHER = 'OTHER',
}

export enum MoveTo {
  TOP = 'TOP',
  UP = 'UP',
  DOWN = 'DOWN',
  BOTTOM = 'BOTTOM',
}

export interface ListQuery {
  sort: SortKey;
  descending: boolean;
  kinds: FileKind[];
  date: DateFilter;
}

export interface ListPrefs {
  showSpeed: boolean;
  showEta: boolean;
  showBadges: boolean;
  showSegments: boolean;
  showStats: boolean;
  averageSpeed: boolean;
  sizeUnits: 'binary' | 'iec' | 'decimal';
  speedInBits: boolean;
  showFab: boolean;
  showHeaderButtons: boolean;
  barAtBottom: boolean;
  longPressMenu: boolean;
  query: ListQuery;
}

// ---- Torrents (:torrent) ----

export enum FilePriority {
  SKIP = 'SKIP',
  LOW = 'LOW',
  NORMAL = 'NORMAL',
  HIGH = 'HIGH',
}

export enum TorrentState {
  FETCHING_METADATA = 'FETCHING_METADATA',
  CHECKING = 'CHECKING',
  QUEUED = 'QUEUED',
  DOWNLOADING = 'DOWNLOADING',
  PAUSED = 'PAUSED',
  SEEDING = 'SEEDING',
  COMPLETED = 'COMPLETED',
  WAITING_NETWORK = 'WAITING_NETWORK',
  ERROR = 'ERROR',
}

export enum SeedLimitAction {
  STOP = 'STOP',
  REMOVE = 'REMOVE',
  REMOVE_WITH_DATA = 'REMOVE_WITH_DATA',
}

export enum EncryptionMode {
  PREFER = 'PREFER',
  REQUIRE = 'REQUIRE',
  DISABLE = 'DISABLE',
}

export interface TorrentFileInfo {
  index: number;
  path: string;
  size: number;
  priority: FilePriority;
  doneBytes: number;
}

export interface PeerView {
  address: string;
  client: string;
  downloadRate: number;
  uploadRate: number;
  progress: number;
  transport: 'TCP' | 'UTP' | 'OTHER';
  encrypted: boolean;
}

export interface TrackerView {
  url: string;
  tier: number;
  working: boolean;
  updating: boolean;
  fails: number;
  message: string | null;
}

export interface TorrentMetadata {
  infoHashV1: string | null;
  infoHashV2: string | null;
  name: string;
  totalSize: number;
  pieceLength: number;
  pieceCount: number;
  files: TorrentFileInfo[];
  trackers: string[];
  webSeeds: string[];
  comment: string | null;
  createdBy: string | null;
  creationDateSeconds: number | null;
  isPrivate: boolean;
}

export interface TorrentItem {
  id: string;
  name: string;
  state: TorrentState;
  progress: number;
  totalWanted: number;
  doneBytes: number;
  downloadRate: number;
  uploadRate: number;
  uploadedBytes: number;
  downloadedBytes: number;
  ratio: number;
  seedingSeconds: number;
  peers: number;
  seeds: number;
  etaSeconds: number | null;
  sequential: boolean;
  errorDetail: string | null;
  destinationLabel: string;
  addedAtMillis: number;
  completedAtMillis: number | null;
  downloadLimit: number | null;
  uploadLimit: number | null;
  queuePosition: number;
  hasMetadata: boolean;
  availability: number;
  files: TorrentFileInfo[];
  peerList: PeerView[];
  trackers: TrackerView[];
  pieces: number[]; // 0..1 cells
  metadata: TorrentMetadata;
}

export interface TorrentSettings {
  enabled: boolean;
  sequentialByDefault: boolean;
  addDefaultTrackers: boolean;
  defaultTrackers: string[];
  watchFolderEnabled: boolean;
  removeAddedTorrentFiles: boolean;
  seedingEnabled: boolean;
  maxActiveSeeds: number;
  seedRatioLimit: number | null;
  seedTimeLimitMinutes: number | null;
  seedLimitAction: SeedLimitAction;
  stopSeedingOnMeteredNetwork: boolean;
  downloadLimit: number | null;
  uploadLimit: number | null;
  seedingUploadLimit: number | null;
  maxConnections: number;
  maxConnectionsPerTorrent: number;
  uploadSlotsPerTorrent: number;
  maxActiveDownloads: number;
  dht: boolean;
  lsd: boolean;
  pex: boolean;
  utp: boolean;
  portMapping: boolean;
  incomingConnections: boolean;
  randomPort: boolean;
  listenPort: number;
  anonymousMode: boolean;
  encryption: EncryptionMode;
  networkRule: NetworkRule;
}

// ---- Streams (:streams-core) ----

export enum StreamProtocol {
  HLS = 'HLS',
  DASH = 'DASH',
}

export enum ProtectionClass {
  UNENCRYPTED = 'UNENCRYPTED',
  ENCRYPTED_AUTHORIZED_KEY = 'ENCRYPTED_AUTHORIZED_KEY',
  DRM_PROTECTED = 'DRM_PROTECTED',
  REQUIRES_LICENSE = 'REQUIRES_LICENSE',
  AUTHENTICATION_REQUIRED = 'AUTHENTICATION_REQUIRED',
  UNSUPPORTED_ENCRYPTION = 'UNSUPPORTED_ENCRYPTION',
  UNKNOWN_PROTECTION = 'UNKNOWN_PROTECTION',
}

export enum RefusalReason {
  DRM_PROTECTED = 'DRM_PROTECTED',
  AUTHENTICATION_REQUIRED = 'AUTHENTICATION_REQUIRED',
  LINK_EXPIRED = 'LINK_EXPIRED',
  DETECTED_ONLY = 'DETECTED_ONLY',
  ENCRYPTION_NOT_ALLOWED = 'ENCRYPTION_NOT_ALLOWED',
  LIVE_NOT_SUPPORTED = 'LIVE_NOT_SUPPORTED',
  UNSUPPORTED = 'UNSUPPORTED',
  NOT_A_STREAM = 'NOT_A_STREAM',
  MALFORMED = 'MALFORMED',
}

export enum StreamJobState {
  QUEUED = 'QUEUED',
  RESOLVING = 'RESOLVING',
  DOWNLOADING = 'DOWNLOADING',
  PAUSED = 'PAUSED',
  MERGING = 'MERGING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
}

export interface StreamVariant {
  id: string;
  protocol: StreamProtocol;
  qualityLabel: string;
  width?: number;
  height?: number;
  frameRate?: number;
  bandwidth: number;
  codecs: string;
  estimatedBytes: number;
  url?: string;
  initUrl?: string | null;
  segmentUrls?: string[];
  durationSec?: number | null;
}

export interface StreamRendition {
  id: string;
  kind: 'AUDIO' | 'SUBTITLE';
  language: string;
  name: string;
  isDefault?: boolean;
  codecs?: string;
  url?: string | null;
}

export interface StreamManifest {
  sourceUrl: string;
  protocol: StreamProtocol;
  variants: StreamVariant[];
  audio: StreamRendition[];
  subtitles: StreamRendition[];
  live: boolean;
  durationSec: number | null;
  protection: ProtectionClass;
  protectionSystem?: string | null;
  refusal?: { reason: RefusalReason; message: string } | null;
  isReal?: boolean;
  totalSegments?: number;
}

export interface StreamEntry {
  id: string;
  url: string;
  fileName: string;
  qualityLabel: string;
  protocol: StreamProtocol;
  state: StreamJobState;
  partsDone: number;
  partsTotal: number;
  bytes: number;
  bytesPerSecond: number;
  failureCode?: RefusalReason | null;
  audioLabel?: string | null;
  subtitleLabel?: string | null;
  audioUrl?: string | null;
  subtitleUrl?: string | null;
  audioFileName?: string | null;
  subtitleFileName?: string | null;
  createdAtMillis: number;
  isReal?: boolean;
  initUrl?: string | null;
  segmentUrls?: string[];
  errorMessage?: string | null;
}

// ---- Browser (:browser) ----

export interface BookmarkNode {
  id: string;
  parentId: string | null;
  isFolder: boolean;
  title: string;
  url: string | null;
  createdAtMillis: number;
}

export interface HistoryEntry {
  id: string;
  title: string;
  url: string;
  visitedAtMillis: number;
}

export interface AdblockSource {
  id: string;
  name: string;
  url: string;
  builtIn: boolean;
  enabled: boolean;
  hostCount: number;
  lastSuccessMillis: number | null;
  licence?: string;
}

export interface SitePermission {
  site: string;
  javascript: boolean;
  images: boolean;
  desktopMode: boolean;
  adblock: boolean;
  popups: boolean;
  cookieConsent: 'ASK' | 'ALLOW' | 'DENY';
}

export interface DetectedMedia {
  id: string;
  url: string;
  fileName: string;
  kind: 'VIDEO' | 'AUDIO' | 'HLS' | 'DASH' | 'FILE' | 'DRM';
  mimeType: string;
  sizeBytes: number | null;
  protection?: ProtectionClass;
  protectionSystem?: string;
}

export interface NetworkLogEntry {
  id: string;
  url: string;
  method: string;
  status: number;
  contentType: string;
  contentLength: number | null;
  kind: 'NONE' | 'VIDEO' | 'AUDIO' | 'HLS' | 'DASH' | 'FILE';
  blocked: boolean;
  elapsedMillis: number;
  timeMillis: number;
}

export interface BrowserSettings {
  historyEnabled: boolean;
  rememberTabs: boolean;
  bottomAddressBar: boolean;
  javascript: boolean;
  blockImages: boolean;
  captureMedia: boolean;
  adblockEnabled: boolean;
  popupBlocker: boolean;
  adblockAutoUpdate: boolean;
  adblockIntervalDays: number;
  blockedTotal: number;
  blockedHosts?: string[];
  searchEngine: 'DUCKDUCKGO' | 'GOOGLE' | 'STARTPAGE' | 'BRAVE';
  homePage: string;
}

export type InspectAccessStatus =
  | 'DIRECT_FILE'
  | 'PUBLIC'
  | 'CHALLENGE'
  | 'AUTH_REQUIRED'
  | 'BLOCKED'
  | 'NOT_FOUND'
  | 'ERROR';

export interface InspectResult {
  requestedUrl: string;
  finalUrl: string;
  title: string;
  httpStatus: number;
  contentType: string;
  contentLength: number | null;
  resumable: boolean;
  canEmbed: boolean;
  accessStatus: InspectAccessStatus;
  statusMessage: string;
  serverHint: string | null;
  media: DetectedMedia[];
  network: NetworkLogEntry[];
  blockedCount?: number;
  renderMode?: 'static' | 'js';
  jsRenderAvailable?: boolean;
  jsRenderNote?: string | null;
}

export type XrayResourceCategory =
  | 'FILE'
  | 'VIDEO'
  | 'AUDIO'
  | 'STREAM'
  | 'IMAGE'
  | 'SCRIPT'
  | 'STYLE'
  | 'FONT'
  | 'LINK';

export interface XrayResource {
  id: string;
  url: string;
  fileName: string;
  category: XrayResourceCategory;
  host: string;
  isThirdParty: boolean;
  blocked: boolean;
  mimeType: string;
  sourceTag: string;
}

export interface XrayDomain {
  host: string;
  isThirdParty: boolean;
  isTracker: boolean;
  resourceCount: number;
  categories: string[];
}

export interface XrayTable {
  id: string;
  caption: string;
  headers: string[];
  rows: string[][];
  truncated: boolean;
}

export interface XrayFeed {
  url: string;
  title: string;
  type: 'RSS' | 'ATOM' | 'JSON' | 'OTHER';
}

export interface XrayDiscovery {
  robotsUrl: string;
  robotsFound: boolean;
  robotsPreview: string;
  sitemapUrls: string[];
  sitemapSampleUrls: string[];
}

export interface XrayReaderContent {
  title: string;
  plainText: string;
  markdown: string;
  wordCount: number;
  readingMinutes: number;
}

export interface LinkHealthResult {
  url: string;
  finalUrl: string;
  status: number;
  verdict: 'OK' | 'REDIRECT' | 'EXPIRING' | 'DEAD' | 'BLOCKED' | 'ERROR';
  contentType: string;
  totalBytes: number | null;
  resumable: boolean;
  redirected: boolean;
  expiringHint: string | null;
  elapsedMillis: number;
  error: string | null;
}

export interface XrayReport {
  scannedAtMillis: number;
  requestedUrl: string;
  finalUrl: string;
  title: string;
  httpStatus: number;
  accessStatus: InspectAccessStatus;
  statusMessage: string;
  contentType: string;
  contentLength: number | null;
  resumable: boolean;
  canEmbed: boolean;
  serverHint: string | null;
  overview: {
    description: string;
    canonicalUrl: string | null;
    lang: string;
    charset: string;
    wordCount: number;
    headingCount: number;
    imageCount: number;
    linkCount: number;
    formCount: number;
    scriptCount: number;
    styleCount: number;
    metaTags: Array<{ key: string; value: string }>;
    headings: Array<{ level: string; text: string }>;
    forms: Array<{ action: string; method: string; inputCount: number }>;
  };
  resources: XrayResource[];
  howItWorks: {
    technologies: string[];
    renderMode: 'STATIC_HTML' | 'HYBRID_SSR' | 'SPA_JS_HEAVY';
    apiEndpoints: string[];
    queryParams: Array<{ key: string; value: string; masked: boolean }>;
    jsonLdTypes: string[];
  };
  network: {
    hops: NetworkLogEntry[];
    headers: Array<{ name: string; value: string }>;
  };
  privacy: {
    https: boolean;
    hsts: boolean;
    csp: boolean;
    frameAncestorsBlocked: boolean;
    blockedCount: number;
    domains: XrayDomain[];
  };
  tables?: XrayTable[];
  feeds?: XrayFeed[];
  discovery?: XrayDiscovery;
  reader?: XrayReaderContent;
  renderMode?: 'static' | 'js';
  jsRenderAvailable?: boolean;
  jsRenderNote?: string | null;
}

export type WatchIntervalMinutes = 15 | 60 | 360 | 1440;

export interface WatchDiffEntry {
  id: string;
  checkedAtMillis: number;
  addedUrls: string[];
  removedUrls: string[];
  error?: string | null;
}

export interface PageWatch {
  id: string;
  url: string;
  title: string;
  intervalMinutes: WatchIntervalMinutes;
  enabled: boolean;
  lastCheckedAtMillis: number | null;
  nextCheckAtMillis: number;
  lastResourceUrls: string[];
  lastError: string | null;
  history: WatchDiffEntry[];
}

export interface XraySnapshot {
  url: string;
  scannedAtMillis: number;
  title: string;
  httpStatus: number;
  resourceUrls: string[];
}

export interface XrayHistoryEntry {
  id: string;
  url: string;
  title: string;
  scannedAtMillis: number;
  httpStatus: number;
  resourceCount: number;
  addedCount: number;
  removedCount: number;
  resourceUrls: string[];
}


