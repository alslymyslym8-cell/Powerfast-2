// Complete bilingual Arabic (default) and English string table ported from app/src/main/res/values*/strings*.xml

export type Lang = 'ar' | 'en';

export interface Strings {
  appName: string;
  navDownloads: string;
  navTorrents: string;
  navBrowser: string;
  navMore: string;
  navMdm: string;
  actionBack: string;
  actionClose: string;
  actionCancel: string;
  actionOk: string;
  actionSave: string;
  actionDelete: string;
  actionPause: string;
  actionResume: string;
  actionRetry: string;
  actionOpen: string;
  actionDetails: string;
  actionCopyLink: string;
  actionSearch: string;
  actionClearSearch: string;
  actionAddDownload: string;
  actionStartAll: string;
  actionStopAll: string;
  actionSelectAll: string;
  actionInvertSelection: string;
  actionExitSelection: string;
  actionCopyDetails: string;
  actionMore: string;
  actionStartNow: string;
  actionRemoveFromList: string;
  actionAddTorrent: string;
  actionApply: string;
  actionReset: string;
  listTitle: string;
  listTotalSpeed: string;
  listActiveCount: string;
  tabQueue: string;
  tabFinished: string;
  tabAll: string;
  filterAll: string;
  filterActive: string;
  filterPaused: string;
  filterFailed: string;
  searchHint: string;
  emptyTitle: string;
  emptyBody: string;
  emptyFiltered: string;
  emptySearch: string;
  storageFree: string;
  selectedCount: string;
  rowProgressOf: string;
  rowUnknownSize: string;
  rowEta: string;
  rowStoppedAt: string;
  rowWhy: string;
  rowWhatToDo: string;
  rowResumable: string;
  rowNotResumable: string;
  rowChecksumOk: string;
  rowMissing: string;
  rowAverage: string;
  rowConnections: string;
  speedPerSecond: string;
  timeSeconds: string;
  timeMinutes: string;
  timeHours: string;
  timeDays: string;
  demoBanner: string;
  linkCopied: string;
  completedToast: string;
  // States
  stateQueued: string;
  stateProbing: string;
  stateRunning: string;
  statePaused: string;
  stateWaitingNetwork: string;
  stateWaitingWifi: string;
  stateScheduled: string;
  stateRetrying: string;
  stateVerifying: string;
  stateCompleted: string;
  stateFailed: string;
  stateCancelled: string;
  // Wait reasons
  waitReasonNetwork: string;
  waitReasonWifi: string;
  waitReasonScheduled: string;
  waitReasonScheduledAt: string;
  waitReasonQueued: string;
  waitReasonRetrying: string;
  waitReasonPortal: string;
  waitReasonLowSpace: string;
  waitReasonWindow: string;
  waitReasonHostLimit: string;
  waitReasonPausedEngine: string;
  waitOverrideOn: string;
  waitWindowNote: string;
  waitChangeRule: string;
  waitRetryNow: string;
  // Rules
  ruleAny: string;
  ruleWifi: string;
  ruleUnmetered: string;
  // Add sheet
  addTitle: string;
  addUrlLabel: string;
  addUrlHint: string;
  addPaste: string;
  addUrlInvalid: string;
  addNameLabel: string;
  addKeepOriginal: string;
  addFolderLabel: string;
  addBeforeStart: string;
  addProbing: string;
  addProbeFailed: string;
  addSize: string;
  addSizeVerified: string;
  addSizeUnknown: string;
  addResumableYes: string;
  addResumeWarning: string;
  addFreeSpace: string;
  addNetworkRule: string;
  addStartPaused: string;
  addAdvanced: string;
  addConnections: string;
  addConnectionsNote: string;
  addSpeedLimit: string;
  addSpeedLimitHint: string;
  addHeaders: string;
  addHeadersNote: string;
  addReferer: string;
  addCookie: string;
  addUserAgent: string;
  addChecksum: string;
  addChecksumNote: string;
  addChecksumAlgo: string;
  addChecksumValue: string;
  addChecksumInvalid: string;
  addStart: string;
  addStartNow: string;
  addSchedule: string;
  addConfirm: string;
  addConfirmPaused: string;
  addAdded: string;
  addHtmlNote: string;
  addOpenInBrowser: string;
  addBatchEntry: string;
  addRemember: string;
  // Duplicate
  dupTitle: string;
  dupBody: string;
  dupOpenExisting: string;
  dupNewName: string;
  dupReplace: string;
  dupAddAnyway: string;
  // Delete
  deleteTitleOne: string;
  deleteTitleMany: string;
  deleteListOnly: string;
  deleteWithFile: string;
  deleteNote: string;
  // Details
  detailsTitle: string;
  detailsOverview: string;
  detailsWhy: string;
  detailsStatus: string;
  detailsName: string;
  detailsPath: string;
  detailsLink: string;
  detailsPercent: string;
  detailsSize: string;
  detailsDownloaded: string;
  detailsRemaining: string;
  detailsSpeed: string;
  detailsTimeLeft: string;
  detailsDownloadTime: string;
  detailsConnections: string;
  detailsNetworkRule: string;
  detailsQueuePosition: string;
  detailsResumable: string;
  detailsAdded: string;
  detailsFinished: string;
  detailsMime: string;
  detailsChecksum: string;
  detailsChecksumNone: string;
  detailsChecksumOk: string;
  detailsChecksumBad: string;
  detailsChecksumPending: string;
  detailsSegments: string;
  detailsNoSegments: string;
  detailsNotFound: string;
  propAverage: string;
  propCategory: string;
  propDefault: string;
  propMirrors: string;
  propProxy: string;
  propScheduled: string;
  propSpeedLimit: string;
  propStarted: string;
  propUpload: string;
  propUploadNone: string;
  propUserAgent: string;
  valueYes: string;
  valueNo: string;
  valueUnknown: string;
  valueNone: string;
  // Error explainer
  errTitle: string;
  errTried: string;
  errTriedSaved: string;
  errTech: string;
  errNetworkTitle: string;
  errNetworkBody: string;
  errHttpTitle: string;
  errHttpBody: string;
  errExpiredTitle: string;
  errExpiredBody: string;
  errSpaceTitle: string;
  errSpaceBody: string;
  errStorageTitle: string;
  errStorageBody: string;
  errChecksumTitle: string;
  errChecksumBody: string;
  errSizeTitle: string;
  errSizeBody: string;
  errProxyTitle: string;
  errProxyBody: string;
  errCancelledTitle: string;
  errCancelledBody: string;
  errPortalTitle: string;
  errPortalBody: string;
  errProtectedTitle: string;
  errProtectedBody: string;
  errUnsupportedTitle: string;
  errUnsupportedBody: string;
  errUnknownTitle: string;
  errUnknownBody: string;
  errActionOpenPage: string;
  errActionSettings: string;
  errActionRedownload: string;
  // Row menu & dialogs
  menuForceStart: string;
  menuRedownload: string;
  menuEdit: string;
  menuRefreshLink: string;
  menuAddMirror: string;
  menuHash: string;
  menuMoveTop: string;
  menuMoveUp: string;
  menuMoveDown: string;
  menuMoveBottom: string;
  menuSelect: string;
  clearFinishedTitle: string;
  clearFinishedBody: string;
  clearFinishedConfirm: string;
  clearFinishedDone: string;
  deleteAllTitle: string;
  deleteAllBody: string;
  changeAllTitle: string;
  changeAllBody: string;
  editTitle: string;
  refreshTitle: string;
  refreshBody: string;
  refreshDone: string;
  mirrorBody: string;
  mirrorCurrent: string;
  hashCompare: string;
  hashMatch: string;
  hashMismatch: string;
  hashNoClip: string;
  hashCalculating: string;
  // Filter & Sort
  filterTitle: string;
  sortBy: string;
  sortDescending: string;
  sortQueue: string;
  sortName: string;
  sortSize: string;
  sortAdded: string;
  sortProgress: string;
  sortType: string;
  sortApply: string;
  sortApplyNote: string;
  filterType: string;
  filterDate: string;
  dateAny: string;
  dateToday: string;
  dateWeek: string;
  dateMonth: string;
  kindVideo: string;
  kindAudio: string;
  kindImage: string;
  kindDocument: string;
  kindArchive: string;
  kindApp: string;
  kindOther: string;
  // Quick options
  quickTitle: string;
  quickCard: string;
  quickUnits: string;
  quickBars: string;
  cardSpeed: string;
  cardEta: string;
  cardBadges: string;
  cardSegments: string;
  cardStats: string;
  unitsAverage: string;
  unitsBits: string;
  barsFab: string;
  barsButtons: string;
  graphCaption: string;
  // Batch add
  batchTitle: string;
  batchIntro: string;
  batchLinksLabel: string;
  batchCounts: string;
  batchPattern: string;
  batchPatternNote: string;
  batchDedupe: string;
  batchDropInvalid: string;
  batchSort: string;
  batchImportFile: string;
  batchAddBtn: string;
  batchResult: string;
  batchInvalidTitle: string;
  // Settings
  settingsTitle: string;
  settingsGroupDownloading: string;
  settingsParallel: string;
  settingsConnections: string;
  settingsConnectionsNote: string;
  settingsSpeedLimit: string;
  settingsSpeedUnlimited: string;
  settingsAutoRetry: string;
  settingsAutoRetryNote: string;
  settingsClipboard: string;
  settingsGroupNetwork: string;
  settingsNetworkRule: string;
  settingsProxy: string;
  settingsProxyNone: string;
  settingsProxyHint: string;
  settingsProxyNote: string;
  settingsProxyInvalid: string;
  settingsGroupStorage: string;
  settingsDestination: string;
  settingsGroupR1b: string;
  settingsTorrent: string;
  settingsTorrentNote: string;
  settingsBrowser: string;
  settingsBrowserNote: string;
  settingsGroupInterface: string;
  settingsLanguage: string;
  langSystem: string;
  langAr: string;
  langEn: string;
  settingsTheme: string;
  themeSystem: string;
  themeLight: string;
  themeDark: string;
  settingsNumerals: string;
  numeralsLatin: string;
  numeralsArabic: string;
  settingsGroupRules: string;
  settingsDuplicate: string;
  settingsFileExists: string;
  policyAsk: string;
  policyRename: string;
  policyOverwrite: string;
  policySkip: string;
  settingsPerHost: string;
  settingsNoLimit: string;
  settingsHostRules: string;
  settingsHostRulesNote: string;
  settingsLowSpace: string;
  settingsGroupSchedule: string;
  settingsWindow: string;
  settingsWindowOff: string;
  settingsWindowNote: string;
  settingsWindowInvalid: string;
  settingsGroupProxies: string;
  settingsProxies: string;
  settingsProxiesNote: string;
  settingsGroupAdvanced: string;
  settingsSplitMode: string;
  settingsPreallocate: string;
  settingsAutoHash: string;
  settingsTrickle: string;
  settingsMinTls: string;
  settingsBeautifyNames: string;
  settingsCatalogByType: string;
  settingsOnComplete: string;
  settingsGroupData: string;
  settingsImport: string;
  settingsImportNote: string;
  settingsExportJson: string;
  settingsExportJsonNote: string;
  settingsExportLinks: string;
  settingsDiagnostics: string;
  settingsDiagnosticsNote: string;
  settingsImportDone: string;
  settingsExportDone: string;
  settingsGroupAbout: string;
  settingsVersion: string;
  settingsLicences: string;
  aboutTitle: string;
  aboutBody: string;
  aboutOpenSource: string;
  updateCheck: string;
  updateUpToDate: string;
  // Torrents
  torrentsTitle: string;
  torrentsEmpty: string;
  torrentsEmptyBody: string;
  torrentAddMagnet: string;
  torrentOpenFile: string;
  torrentMagnetLabel: string;
  torrentMagnetInvalid: string;
  torrentAdded: string;
  torrentDetailsTitle: string;
  torrentSpeeds: string;
  torrentTabInfo: string;
  torrentTabFiles: string;
  torrentTabPeers: string;
  torrentTabTrackers: string;
  torrentTabPieces: string;
  torrentSequential: string;
  torrentForceRecheck: string;
  torrentAnnounce: string;
  torrentSettingsTitle: string;
  torrentEnabled: string;
  torrentSeeding: string;
  torrentRatioLimit: string;
  torrentTimeLimit: string;
  torrentStopMetered: string;
  torrentDht: string;
  torrentLsd: string;
  torrentPex: string;
  torrentUtp: string;
  torrentAnonymous: string;
  torrentEncryption: string;
  torrentPeers: string;
  torrentSeeds: string;
  torrentRatio: string;
  torrentStateFetching: string;
  torrentStateChecking: string;
  torrentStateQueued: string;
  torrentStateDownloading: string;
  torrentStatePaused: string;
  torrentStateSeeding: string;
  torrentStateCompleted: string;
  torrentStateWaiting: string;
  torrentStateError: string;
  // Streams
  streamsTitle: string;
  streamStateQueued: string;
  streamStateResolving: string;
  streamStateDownloading: string;
  streamStatePaused: string;
  streamStateMerging: string;
  streamStateCompleted: string;
  streamStateFailed: string;
  streamStateCancelled: string;
  streamParts: string;
  streamQualityPicker: string;
  streamAudioTrack: string;
  streamSubtitles: string;
  streamDrmBlocked: string;
  streamStartDownload: string;
  // Browser
  browserAddressHint: string;
  browserStartTitle: string;
  browserStartSubtitle: string;
  browserMediaFound: string;
  browserTabs: string;
  browserNewTab: string;
  browserIncognito: string;
  browserBookmarks: string;
  browserHistory: string;
  browserAdblock: string;
  browserSites: string;
  browserNetworkLog: string;
  browserSettings: string;
  browserClearHistory: string;
  browserNewFolder: string;
  browserBlockedTotal: string;
  browserRulesLoaded: string;
  browserAdblockNote: string;
  browserSamplePages: string;
  browserDownloadsPanel: string;
  browserHidePanel: string;
  browserOpenAllDownloads: string;
  browserNoActivePanel: string;
  browserSearchEngine: string;
  browserBlockImages: string;
  browserBottomBar: string;
  browserCaptureMedia: string;
  browserPopupBlocker: string;
  browserSaveHistory: string;
  settingsTabGeneral: string;
  settingsTabAppearance: string;
  settingsTabNetwork: string;
  settingsTabBrowser: string;
  settingsTabTorrent: string;
  settingsTabData: string;
  settingsOpenDisplayOptions: string;
  sourcePageLabel: string;
  openSourcePage: string;
  viewDetailsAction: string;
  inspectLoading: string;
  inspectLiveBadge: string;
  inspectStatusPublic: string;
  inspectStatusDirect: string;
  inspectStatusChallenge: string;
  inspectStatusAuth: string;
  inspectStatusBlocked: string;
  inspectStatusNotFound: string;
  inspectStatusError: string;
  inspectChallengeNote: string;
  inspectAuthNote: string;
  inspectBlockedNote: string;
  inspectNoMediaFound: string;
  inspectIframeBlocked: string;
  inspectIframeAllowed: string;
  inspectPublicTests: string;
  inspectPublicPdfLabel: string;
  inspectPublicArxivLabel: string;
  inspectRescan: string;
  inspectErrorTitle: string;
  inspectTryDownloadDirect: string;
  engineModeTitle: string;
  engineModeNote: string;
  engineModeAuto: string;
  engineModeReal: string;
  engineModeSim: string;
  modeBadgeReal: string;
  modeBadgeSim: string;
  autoSwitchReal: string;
  autoSwitchSim: string;
  autoSwitchSimPreview: string;
  autoSwitchOverCap: string;
  autoSwitchBlocked: string;
  autoSwitchHashDetected: string;
  xrayOpenBtn: string;
  xrayTitle: string;
  xrayScanning: string;
  xrayTabOverview: string;
  xrayTabResources: string;
  xrayTabHow: string;
  xrayTabNetwork: string;
  xrayTabPrivacy: string;
  xrayTabExport: string;
  xrayWords: string;
  xrayHeadings: string;
  xrayLinks: string;
  xrayImages: string;
  xrayForms: string;
  xrayScripts: string;
  xrayMetaTags: string;
  xrayRenderMode: string;
  xrayRenderStatic: string;
  xrayRenderHybrid: string;
  xrayRenderSpa: string;
  xrayTechStack: string;
  xrayApiEndpoints: string;
  xrayQueryParams: string;
  xrayJsonLd: string;
  xrayRedirectChain: string;
  xrayResponseHeaders: string;
  xrayDomainsMap: string;
  xrayFirstParty: string;
  xrayThirdParty: string;
  xrayTracker: string;
  xrayBlockHost: string;
  xrayAllowHost: string;
  xraySendSelected: string;
  xraySendAllBatch: string;
  xrayDedupe: string;
  xrayExportJson: string;
  xrayExportTxt: string;
  xrayDiffLabel: string;
  xrayAddedCount: string;
  xrayRemovedCount: string;
  xrayFilterPlaceholder: string;
  xrayNoResults: string;
  xrayProbeBtn: string;
  xrayEditName: string;
  xrayCatAll: string;
  xrayCatFiles: string;
  xrayCatMedia: string;
  xrayCatStreams: string;
  xrayCatImages: string;
  xrayCatCode: string;
  xrayCatLinks: string;
  xrayCopied: string;
  // Folder picker (File System Access API)
  folderPickTitle: string;
  folderPickBtn: string;
  folderPickActive: string;
  folderPickClear: string;
  folderPickUnsupported: string;
  folderPickSaved: string;
  folderPickNote: string;
  // ZIP batch export
  zipDownloadBtn: string;
  zipWorking: string;
  zipDone: string;
  zipPartial: string;
  zipFailed: string;
  zipCancel: string;
  // Real stream parser
  streamRealBadge: string;
  streamLiveBlocked: string;
  streamNoSegments: string;
  streamDuration: string;
  streamSegmentsCount: string;
  // Page Watcher
  watchTitle: string;
  watchAddBtn: string;
  watchWatching: string;
  watchRemoveBtn: string;
  watchCheckNow: string;
  watchIntervalLabel: string;
  watchInterval15: string;
  watchInterval60: string;
  watchInterval360: string;
  watchInterval1440: string;
  watchEmpty: string;
  watchNewFilesToast: string;
  watchLastCheck: string;
  watchNeverChecked: string;
  watchHistoryTitle: string;
  watchNoDiff: string;
  watchEnabled: string;
}

export const STRINGS: Record<Lang, Strings> = {
  ar: {
    appName: 'PowerFast Downloader',
    navDownloads: 'التنزيلات',
    navTorrents: 'تورنت',
    navBrowser: 'المتصفح',
    navMore: 'المزيد',
    navMdm: 'MDM',
    actionBack: 'رجوع',
    actionClose: 'إغلاق',
    actionCancel: 'إلغاء',
    actionOk: 'موافق',
    actionSave: 'حفظ',
    actionDelete: 'حذف',
    actionPause: 'إيقاف مؤقت',
    actionResume: 'استئناف',
    actionRetry: 'إعادة المحاولة',
    actionOpen: 'فتح',
    actionDetails: 'التفاصيل',
    actionCopyLink: 'نسخ الرابط',
    actionSearch: 'بحث',
    actionClearSearch: 'مسح البحث',
    actionAddDownload: 'إضافة تنزيل',
    actionStartAll: 'بدء الكل',
    actionStopAll: 'إيقاف الكل',
    actionSelectAll: 'تحديد الكل',
    actionInvertSelection: 'عكس التحديد',
    actionExitSelection: 'إنهاء التحديد',
    actionCopyDetails: 'نسخ التفاصيل',
    actionMore: 'خيارات أخرى',
    actionStartNow: 'ابدأ الآن رغم ذلك',
    actionRemoveFromList: 'إزالة من القائمة',
    actionAddTorrent: 'إضافة تورنت',
    actionApply: 'تطبيق',
    actionReset: 'إعادة تعيين',
    listTitle: 'التنزيلات',
    listTotalSpeed: 'السرعة الكلية',
    listActiveCount: '%1 نشطة',
    tabQueue: 'قائمة الانتظار',
    tabFinished: 'المكتملة',
    tabAll: 'الكل',
    filterAll: 'الكل',
    filterActive: 'بدأت',
    filterPaused: 'متوقفة',
    filterFailed: 'فاشلة',
    searchHint: 'بحث في قائمة التنزيلات',
    emptyTitle: 'لا توجد تنزيلات بعد',
    emptyBody: 'ألصق رابطاً أو أضف رابطاً من المتصفح المدمج',
    emptyFiltered: 'لا شيء هنا',
    emptySearch: 'لا نتائج لـ «%1»',
    storageFree: 'مساحة المتصفح المتاحة (تقديرية): %1',
    selectedCount: 'المحدد: %1',
    rowProgressOf: '%1 من %2',
    rowUnknownSize: 'الحجم غير معروف',
    rowEta: 'متبقٍّ %1',
    rowStoppedAt: 'توقّف عند %1 من %2',
    rowWhy: 'لماذا؟',
    rowWhatToDo: 'ماذا أفعل؟',
    rowResumable: 'يدعم الاستئناف',
    rowNotResumable: 'لا يدعم الاستئناف',
    rowChecksumOk: 'البصمة مطابقة',
    rowMissing: 'الملف غير موجود',
    rowAverage: 'المتوسط %1',
    rowConnections: '%1 اتصالات',
    speedPerSecond: '%1/ث',
    timeSeconds: '%1 ث',
    timeMinutes: '%1 د',
    timeHours: '%1 س %2 د',
    timeDays: '%1 ي %2 س',
    demoBanner: 'تنزيل حقيقي عبر وسيط الويب (حتى 100 MB مع دعم Range للاستئناف) · المحاكاة فقط للبيانات التجريبية الاختيارية',
    linkCopied: 'نُسخ الرابط',
    completedToast: 'اكتمل · %1',
    stateQueued: 'في الانتظار',
    stateProbing: 'جلب تفاصيل الملف',
    stateRunning: 'يُنزَّل',
    statePaused: 'متوقف مؤقتاً',
    stateWaitingNetwork: 'ينتظر الشبكة',
    stateWaitingWifi: 'ينتظر Wi-Fi',
    stateScheduled: 'مجدول',
    stateRetrying: 'يعيد المحاولة',
    stateVerifying: 'يتحقق من البصمة',
    stateCompleted: 'اكتمل',
    stateFailed: 'فشل',
    stateCancelled: 'أُلغي',
    waitReasonNetwork: 'ينتظر عودة الشبكة ويستأنف وحده.',
    waitReasonWifi: 'قاعدة الشبكة لهذا التنزيل: Wi-Fi فقط. يبدأ عند الاتصال بـ Wi-Fi.',
    waitReasonScheduled: 'مجدول للبدء في وقت لاحق.',
    waitReasonScheduledAt: 'مجدول للبدء عند %1.',
    waitReasonQueued: 'ينتظر دوره: عدد التنزيلات المتزامنة في الإعدادات وصل إلى حده.',
    waitReasonRetrying: 'يعيد المحاولة تلقائياً — %1',
    waitReasonPortal: 'تطلب الشبكة تسجيل الدخول (صفحة بوابة) بدلاً من الملف. سجّل الدخول ثم يُستأنف التنزيل تلقائياً.',
    waitReasonLowSpace: 'أوقفه التطبيق مؤقتاً لأن المساحة الحرة أقل من الحد. يستأنف تلقائياً عند توفر المساحة.',
    waitReasonWindow: 'خارج نافذة التنزيل اليومية. يبدأ عند فتح النافذة.',
    waitReasonHostLimit: 'ينتظر لأن حد التنزيلات المتزامنة من هذا الموقع قد اكتمل.',
    waitReasonPausedEngine: 'أوقفه التطبيق مؤقتاً. يمكنك استئنافه.',
    waitOverrideOn: 'تم تفعيل «ابدأ الآن»: لا تُطبّق النافذة اليومية على هذا التنزيل حتى يتوقف.',
    waitWindowNote: 'خيار «ابدأ الآن» يتجاهل النافذة لهذا التنزيل فقط.',
    waitChangeRule: 'تغيير قاعدة الشبكة',
    waitRetryNow: 'أعد المحاولة الآن',
    ruleAny: 'أي شبكة',
    ruleWifi: 'Wi-Fi فقط',
    ruleUnmetered: 'الشبكات غير المحدودة فقط',
    addTitle: 'إضافة تنزيل',
    addUrlLabel: 'الرابط',
    addUrlHint: 'https://… أو magnet:? أو .m3u8',
    addPaste: 'لصق من الحافظة',
    addUrlInvalid: 'هذا ليس رابط http أو https أو magnet صالحاً',
    addNameLabel: 'الاسم',
    addKeepOriginal: 'الإبقاء على الاسم الأصلي',
    addFolderLabel: 'المجلد',
    addBeforeStart: 'قبل أن يبدأ',
    addProbing: 'جارٍ جلب تفاصيل الملف…',
    addProbeFailed: 'تعذّر جلب التفاصيل: %1',
    addSize: 'الحجم',
    addSizeVerified: 'الحجم تحقّق منه الخادم',
    addSizeUnknown: 'الخادم لم يذكر الحجم',
    addResumableYes: 'يدعم الاستئناف: نعم',
    addResumeWarning: 'تحذير: الخادم لا يدعم الاستئناف. إذا انقطع التنزيل يبدأ من جديد.',
    addFreeSpace: 'مساحة المتصفح المتاحة (تقديرية): %1',
    addNetworkRule: 'الشبكة لهذا التنزيل',
    addStartPaused: 'إضافة دون بدء (متوقف مؤقتاً)',
    addAdvanced: 'خيارات متقدمة',
    addConnections: 'عدد الأجزاء (الاتصالات): %1',
    addConnectionsNote: 'في الويب يعمل التنزيل الحقيقي عبر اتصال Range واحد قابل للاستئناف. تقسيم الأجزاء المتعدد مخصص للعميل الأصلي.',
    addSpeedLimit: 'حد السرعة لهذا التنزيل (KB/ث)',
    addSpeedLimitHint: 'فارغ = بلا حد',
    addHeaders: 'ترويسات هذا التنزيل',
    addHeadersNote: 'لا يمرّر وسيط الويب ترويسات Cookie/Referer/User-Agent عشوائية لحماية الخصوصية. متاح للعميل الأصلي فقط.',
    addReferer: 'المُحيل (Referer)',
    addCookie: 'ملفات تعريف الارتباط (Cookie)',
    addUserAgent: 'وكيل المستخدم (User-Agent)',
    addChecksum: 'التحقق من الملف',
    addChecksumNote: 'يُحسب للملف بعد اكتماله ويقارَن بما تلصقه',
    addChecksumAlgo: 'خوارزمية البصمة',
    addChecksumValue: 'البصمة المتوقعة (اختياري)',
    addChecksumInvalid: 'طول البصمة لا يناسب الخوارزمية',
    addStart: 'البدء',
    addStartNow: 'الآن',
    addSchedule: 'جدولة…',
    addConfirm: 'بدء التنزيل',
    addConfirmPaused: 'إضافة',
    addAdded: 'أُضيف: %1',
    addHtmlNote: 'ردّ هذا الرابط بصفحة ويب (HTML) بدلاً من ملف. يمكنك فتحه في المتصفح المدمج لالتقاط الملف الحقيقي.',
    addOpenInBrowser: 'فتح في المتصفح المدمج',
    addBatchEntry: 'إضافة عدة روابط أو أنماط…',
    addRemember: 'تذكّر هذه الإعدادات للتنزيلات الجديدة',
    dupTitle: 'الملف موجود',
    dupBody: 'هذا الرابط أو الملف موجود مسبقاً في القائمة',
    dupOpenExisting: 'فتح الملف الموجود',
    dupNewName: 'تنزيل مرة أخرى باسم جديد',
    dupReplace: 'استبدال الملف',
    dupAddAnyway: 'إضافة على أي حال',
    deleteTitleOne: 'حذف تنزيل واحد؟',
    deleteTitleMany: 'حذف %1 تنزيلات؟',
    deleteListOnly: 'من القائمة فقط',
    deleteWithFile: 'حذف الملفات نهائياً من التخزين أيضاً',
    deleteNote: 'لا يمكن التراجع عن حذف الملفات.',
    detailsTitle: 'تفاصيل التنزيل',
    detailsOverview: 'نظرة عامة',
    detailsWhy: 'لماذا؟',
    detailsStatus: 'الحالة',
    detailsName: 'الاسم',
    detailsPath: 'المسار',
    detailsLink: 'الرابط',
    detailsPercent: 'النسبة',
    detailsSize: 'الحجم',
    detailsDownloaded: 'المُنزَّل',
    detailsRemaining: 'المتبقي',
    detailsSpeed: 'السرعة',
    detailsTimeLeft: 'الوقت المتبقي',
    detailsDownloadTime: 'مدة التنزيل',
    detailsConnections: 'الاتصالات',
    detailsNetworkRule: 'قاعدة الشبكة',
    detailsQueuePosition: 'الترتيب في قائمة الانتظار',
    detailsResumable: 'الاستئناف',
    detailsAdded: 'وقت الإضافة',
    detailsFinished: 'وقت الانتهاء',
    detailsMime: 'النوع',
    detailsChecksum: 'البصمة',
    detailsChecksumNone: 'لم تُعطَ بصمة',
    detailsChecksumOk: 'مطابقة ✓',
    detailsChecksumBad: 'غير مطابقة ✗',
    detailsChecksumPending: 'يُتحقق منها بعد الاكتمال',
    detailsSegments: 'خريطة الأجزاء',
    detailsNoSegments: 'لا توجد أجزاء بعد',
    detailsNotFound: 'هذا التنزيل لم يعد موجوداً',
    propAverage: 'متوسط السرعة',
    propCategory: 'الفئة',
    propDefault: 'افتراضي',
    propMirrors: 'الروابط البديلة',
    propProxy: 'الوكيل',
    propScheduled: 'البدء المجدول',
    propSpeedLimit: 'حد السرعة',
    propStarted: 'وقت البدء',
    propUpload: 'سرعة الرفع',
    propUploadNone: 'تنزيلات HTTP لا ترفع بيانات',
    propUserAgent: 'وكيل المستخدم',
    valueYes: 'نعم',
    valueNo: 'لا',
    valueUnknown: 'غير معروف',
    valueNone: '—',
    errTitle: 'لماذا توقّف؟',
    errTried: 'ما جرّبه التطبيق',
    errTriedSaved: 'حفظ ما نُزّل سليماً عند %1.',
    errTech: 'التفاصيل التقنية',
    errNetworkTitle: 'انقطع الاتصال بالشبكة',
    errNetworkBody: 'ما نُزّل محفوظ. يستأنف التطبيق عند عودة الشبكة، أو اضغط «إعادة المحاولة» الآن.',
    errHttpTitle: 'رفض الخادم الطلب',
    errHttpBody: 'ردّ الخادم برسالة خطأ بدلاً من الملف. قد يكون الخادم مشغولاً أو الملف نُقل.',
    errExpiredTitle: 'انتهت صلاحية الرابط',
    errExpiredBody: 'بعض المواقع تعطي روابط تعمل لوقت محدود. حدّث الرابط؛ ما نُزّل محفوظ.',
    errSpaceTitle: 'لا توجد مساحة كافية',
    errSpaceBody: 'التخزين ممتلئ. أفرغ بعض المساحة ثم اضغط «إعادة المحاولة»؛ لن يضيع ما نُزّل.',
    errStorageTitle: 'لا يمكن الكتابة في المجلد',
    errStorageBody: 'لم يعد التطبيق يملك إذن الحفظ في هذا المجلد. اختر المجلد من جديد في الإعدادات.',
    errChecksumTitle: 'البصمة لا تطابق',
    errChecksumBody: 'الملف الذي وصل يختلف عمّا توقعته. قد يكون تالفاً أو مُعدَّلاً — لا تفتحه.',
    errSizeTitle: 'تغيّر الملف على الخادم',
    errSizeBody: 'حجم الملف أو نسخته على الخادم تغيّرا أثناء التنزيل، فلا يمكن إكمال الأجزاء القديمة بأمان. ابدأ من جديد.',
    errProxyTitle: 'تعذّر الاتصال عبر الوكيل',
    errProxyBody: 'توقف التنزيل ولم ينتقل إلى اتصال مباشر، حمايةً لخصوصيتك. تحقّق من إعداد الوكيل ثم أعد المحاولة.',
    errCancelledTitle: 'أُلغي التنزيل',
    errCancelledBody: 'أنت أوقفت هذا التنزيل. يمكنك تنزيله مرة أخرى.',
    errPortalTitle: 'وصلت صفحة دخول بدل الملف',
    errPortalBody: 'ردّت الشبكة أو الموقع بصفحة ويب بدلاً من الملف، فلم يُكتب شيء.',
    errProtectedTitle: 'محتوى محمي (DRM)',
    errProtectedBody: 'هذا المحتوى محمي بنظام إدارة الحقوق الرقمية. لا يتجاوز التطبيق الحماية.',
    errUnsupportedTitle: 'غير مدعوم في هذا الإصدار',
    errUnsupportedBody: 'تعرّف التطبيق على المورد لكن لا يوجد محرك لتنزيله في هذا الإصدار.',
    errUnknownTitle: 'حدث خطأ غير متوقع',
    errUnknownBody: 'لم نتمكن من معرفة السبب. أعد المحاولة؛ وإن تكرر انسخ التفاصيل.',
    errActionOpenPage: 'فتح صفحة الرابط',
    errActionSettings: 'فتح الإعدادات',
    errActionRedownload: 'تنزيل من جديد',
    menuForceStart: 'بدء قسري (تجاهل الحد)',
    menuRedownload: 'تنزيل من جديد',
    menuEdit: 'تعديل التنزيل',
    menuRefreshLink: 'تحديث الرابط',
    menuAddMirror: 'إضافة رابط بديل',
    menuHash: 'حساب البصمة',
    menuMoveTop: 'نقل إلى الأعلى',
    menuMoveUp: 'تحريك للأعلى',
    menuMoveDown: 'تحريك للأسفل',
    menuMoveBottom: 'نقل إلى الأسفل',
    menuSelect: 'تحديد',
    clearFinishedTitle: 'مسح المكتملة',
    clearFinishedBody: 'ستُزال التنزيلات المكتملة من القائمة فقط. تبقى الملفات في مكانها.',
    clearFinishedConfirm: 'مسح من القائمة',
    clearFinishedDone: 'أُزيل %1 من القائمة',
    deleteAllTitle: 'حذف الكل',
    deleteAllBody: 'سيُحذف %1 تنزيلات من القائمة.',
    changeAllTitle: 'تعديل %1 تنزيلات',
    changeAllBody: 'ما تتركه فارغاً لن يتغيّر. لا تُعدّل التنزيلات المكتملة.',
    editTitle: 'تعديل التنزيل',
    refreshTitle: 'تحديث الرابط',
    refreshBody: 'ألصق رابطاً جديداً لنفس الملف. يتحقق التطبيق أنه الملف ذاته ثم يُكمل من حيث توقّف.',
    refreshDone: 'تم تحديث الرابط',
    mirrorBody: 'رابط بديل لنفس الملف يُستخدم إذا توقّف الرابط الأول.',
    mirrorCurrent: 'الروابط البديلة الحالية',
    hashCompare: 'مقارنة مع الحافظة',
    hashMatch: 'مطابقة مع الحافظة ✓',
    hashMismatch: 'غير مطابقة مع الحافظة',
    hashNoClip: 'لا توجد بصمة في الحافظة',
    hashCalculating: 'جارٍ الحساب…',
    filterTitle: 'الفرز والتصفية',
    sortBy: 'الفرز حسب',
    sortDescending: 'تنازلي',
    sortQueue: 'ترتيب القائمة',
    sortName: 'الاسم',
    sortSize: 'الحجم',
    sortAdded: 'تاريخ الإضافة',
    sortProgress: 'التقدّم',
    sortType: 'النوع',
    sortApply: 'تطبيق هذا الترتيب على قائمة الانتظار',
    sortApplyNote: 'الفرز يغيّر العرض فقط. اضغط الزر لجعل القائمة تُنزَّل بهذا الترتيب.',
    filterType: 'نوع الملف',
    filterDate: 'تاريخ الإضافة',
    dateAny: 'أي وقت',
    dateToday: 'اليوم',
    dateWeek: 'آخر 7 أيام',
    dateMonth: 'آخر 30 يوماً',
    kindVideo: 'فيديو',
    kindAudio: 'صوت',
    kindImage: 'صور',
    kindDocument: 'مستندات',
    kindArchive: 'أرشيفات',
    kindApp: 'تطبيقات',
    kindOther: 'أخرى',
    quickTitle: 'خيارات سريعة',
    quickCard: 'معلومات الصف',
    quickUnits: 'السرعة والوحدات',
    quickBars: 'الأشرطة والأزرار',
    cardSpeed: 'السرعة',
    cardEta: 'الوقت المتبقي',
    cardBadges: 'الشارات (الشبكة، الاستئناف، البصمة)',
    cardSegments: 'شريط الأجزاء',
    cardStats: 'إحصائيات إضافية',
    unitsAverage: 'عرض متوسط السرعة',
    unitsBits: 'السرعة بالبت (Mbit/s)',
    barsFab: 'زر الإضافة العائم',
    barsButtons: 'أزرار «بدء الكل» و«إيقاف الكل»',
    graphCaption: 'الآن %1 · الذروة %2',
    batchTitle: 'إضافة عدة روابط',
    batchIntro: 'ألصق رابطاً في كل سطر، أو استخدم نمطاً مثل part*.zip أو [1-10].',
    batchLinksLabel: 'الروابط',
    batchCounts: 'صالحة: %1 · غير صالحة: %2 · مكرّرة: %3',
    batchPattern: 'توليد نمط',
    batchPatternNote: 'استخدم * مع مدى أرقام أو حروف، أو مدى مباشراً مثل [01-12] أو [a-f].',
    batchDedupe: 'إزالة المكرر',
    batchDropInvalid: 'إزالة غير الصالح',
    batchSort: 'فرز الروابط',
    batchImportFile: 'استيراد من ملف',
    batchAddBtn: 'إضافة (%1)',
    batchResult: 'أُضيف %1، تخطّي %2، فشل %3',
    batchInvalidTitle: 'أسطر غير صالحة:',
    settingsTitle: 'الإعدادات',
    settingsGroupDownloading: 'التنزيل',
    settingsParallel: 'التنزيلات المتزامنة',
    settingsConnections: 'الاتصالات لكل ملف',
    settingsConnectionsNote: 'أكثر من 8 قد يبطئ الحفظ على بعض الأجهزة.',
    settingsSpeedLimit: 'حد السرعة العام',
    settingsSpeedUnlimited: 'بلا حد',
    settingsAutoRetry: 'إعادة المحاولة تلقائياً',
    settingsAutoRetryNote: 'يحاول لمدة تصل إلى %1 دقيقة قبل أن يتوقف',
    settingsClipboard: 'لصق الرابط من الحافظة عند فتح الإضافة',
    settingsGroupNetwork: 'الشبكة',
    settingsNetworkRule: 'الشبكة المسموح بها',
    settingsProxy: 'الوكيل (Proxy)',
    settingsProxyNone: 'بدون',
    settingsProxyHint: 'socks5://host:port أو http://host:port',
    settingsProxyNote: 'إذا تعذّر الوكيل يتوقف التنزيل ولا ينتقل لاتصال مباشر.',
    settingsProxyInvalid: 'اكتب الوكيل بالشكل socks5://host:port أو http://host:port',
    settingsGroupStorage: 'التخزين',
    settingsDestination: 'مجلد التنزيلات',
    settingsGroupR1b: 'التورنت والمتصفح',
    settingsTorrent: 'إعدادات التورنت',
    settingsTorrentNote: 'البذر، الحدود، المتتبعات، الشبكة',
    settingsBrowser: 'المتصفح المدمج',
    settingsBrowserNote: 'فتح المتصفح لالتقاط الروابط والوسائط',
    settingsGroupInterface: 'الواجهة',
    settingsLanguage: 'اللغة',
    langSystem: 'لغة النظام',
    langAr: 'العربية',
    langEn: 'English (الإنجليزية)',
    settingsTheme: 'المظهر',
    themeSystem: 'حسب النظام',
    themeLight: 'فاتح',
    themeDark: 'داكن',
    settingsNumerals: 'أسلوب الأرقام',
    numeralsLatin: '123 (غربية)',
    numeralsArabic: '١٢٣ (عربية مشرقية)',
    settingsGroupRules: 'الروابط والملفات',
    settingsDuplicate: 'رابط موجود في القائمة',
    settingsFileExists: 'يوجد ملف بالاسم نفسه',
    policyAsk: 'اسأل',
    policyRename: 'استخدم اسماً جديداً',
    policyOverwrite: 'استبدل',
    policySkip: 'تخطَّ',
    settingsPerHost: 'التنزيلات المتزامنة لكل موقع',
    settingsNoLimit: 'بلا حد',
    settingsHostRules: 'الاتصالات لكل موقع',
    settingsHostRulesNote: 'قاعدة في كل سطر: example.com = 2',
    settingsLowSpace: 'إيقاف مؤقت عند انخفاض المساحة عن',
    settingsGroupSchedule: 'الجدولة',
    settingsWindow: 'نافذة التنزيل اليومية',
    settingsWindowOff: 'في أي وقت',
    settingsWindowNote: 'مثال: 01:00-07:00. اتركه فارغاً لأي وقت.',
    settingsWindowInvalid: 'اكتب النافذة بالشكل HH:MM-HH:MM',
    settingsGroupProxies: 'قائمة الوكلاء',
    settingsProxies: 'وكلاء بأسماء',
    settingsProxiesNote: 'وكيل في كل سطر: الاسم = socks5://host:port',
    settingsGroupAdvanced: 'خيارات المحرك المتقدمة',
    settingsSplitMode: 'وضع تقسيم الأجزاء',
    settingsPreallocate: 'حجز مساحة الملف مسبقاً',
    settingsAutoHash: 'حساب البصمة تلقائياً بعد الاكتمال',
    settingsTrickle: 'الوضع البطيء (اتصال واحد بدون مهلة انقطاع)',
    settingsMinTls: 'أدنى إصدار TLS',
    settingsBeautifyNames: 'تجميل أسماء الملفات',
    settingsCatalogByType: 'تصنيف الملفات تلقائياً في مجلدات حسب النوع',
    settingsOnComplete: 'الإجراء عند الاكتمال',
    settingsGroupData: 'الاستيراد والتصدير والتشخيص',
    settingsImport: 'استيراد روابط من ملف',
    settingsImportNote: 'نص أو CSV برابط في كل سطر، أو ملف JSON من PowerFast.',
    settingsExportJson: 'تصدير التنزيلات والإعدادات',
    settingsExportJsonNote: 'لا تُضمَّن كلمات المرور وملفات تعريف الارتباط.',
    settingsExportLinks: 'تصدير الروابط كنص',
    settingsDiagnostics: 'حفظ تقرير تشخيصي',
    settingsDiagnosticsNote: 'الأحداث الأخيرة دون روابط أو أسرار.',
    settingsImportDone: 'أُضيف %1، مكرّر %2، أسطر غير مقروءة %3',
    settingsExportDone: 'تم التنزيل',
    settingsGroupAbout: 'حول التطبيق',
    settingsVersion: 'الإصدار',
    settingsLicences: 'التراخيص',
    aboutTitle: 'حول التطبيق والتراخيص',
    aboutBody: 'PowerFast Downloader — مدير تنزيلات عربي أولاً مع قائمة انتظار مقسّمة، عميل تورنت، بث HLS/DASH، ومتصفح مدمج لالتقاط الوسائط. بلا إعلانات.',
    aboutOpenSource: 'مكوّنات مفتوحة المصدر',
    updateCheck: 'التحقق من التحديثات',
    updateUpToDate: 'أنت على أحدث إصدار (%1)',
    torrentsTitle: 'التورنت',
    torrentsEmpty: 'لا توجد ملفات تورنت بعد',
    torrentsEmptyBody: 'أضف رابط magnet أو افتح ملف ‎.torrent',
    torrentAddMagnet: 'إضافة رابط magnet',
    torrentOpenFile: 'فتح ملف تورنت',
    torrentMagnetLabel: 'رابط magnet',
    torrentMagnetInvalid: 'يجب أن يبدأ الرابط بـ magnet:?',
    torrentAdded: 'أُضيف التورنت',
    torrentDetailsTitle: 'تفاصيل التورنت',
    torrentSpeeds: 'تنزيل %1 · رفع %2',
    torrentTabInfo: 'معلومات',
    torrentTabFiles: 'الملفات',
    torrentTabPeers: 'الأقران',
    torrentTabTrackers: 'المتتبعات',
    torrentTabPieces: 'القطع',
    torrentSequential: 'تنزيل متسلسل',
    torrentForceRecheck: 'إعادة فحص',
    torrentAnnounce: 'إعادة إعلان',
    torrentSettingsTitle: 'إعدادات التورنت',
    torrentEnabled: 'تفعيل تنزيل التورنت',
    torrentSeeding: 'تفعيل البذر بعد الاكتمال',
    torrentRatioLimit: 'حد نسبة المشاركة',
    torrentTimeLimit: 'حد وقت البذر (دقائق)',
    torrentStopMetered: 'إيقاف البذر على الشبكات المحدودة',
    torrentDht: 'تفعيل DHT',
    torrentLsd: 'اكتشاف الأقران المحليين (LSD)',
    torrentPex: 'تبادل الأقران (PEX)',
    torrentUtp: 'بروتوكول uTP',
    torrentAnonymous: 'الوضع المجهول',
    torrentEncryption: 'التشفير',
    torrentPeers: 'أقران',
    torrentSeeds: 'باذرون',
    torrentRatio: 'النسبة',
    torrentStateFetching: 'جلب البيانات الوصفية',
    torrentStateChecking: 'جارٍ الفحص',
    torrentStateQueued: 'في الانتظار',
    torrentStateDownloading: 'يُنزَّل',
    torrentStatePaused: 'متوقف مؤقتاً',
    torrentStateSeeding: 'يبذر',
    torrentStateCompleted: 'مكتمل',
    torrentStateWaiting: 'ينتظر الشبكة',
    torrentStateError: 'خطأ',
    streamsTitle: 'البث (HLS / DASH)',
    streamStateQueued: 'في الانتظار',
    streamStateResolving: 'جارٍ تحليل البث',
    streamStateDownloading: 'جارٍ التنزيل',
    streamStatePaused: 'متوقف مؤقتاً',
    streamStateMerging: 'جارٍ الدمج',
    streamStateCompleted: 'اكتمل',
    streamStateFailed: 'فشل',
    streamStateCancelled: 'أُلغي',
    streamParts: '%1 من %2 جزء',
    streamQualityPicker: 'اختيار الجودة والمسارات',
    streamAudioTrack: 'مسار الصوت',
    streamSubtitles: 'الترجمة',
    streamDrmBlocked: 'المحتوى المحمي بنظام إدارة الحقوق (DRM) لا يُنزَّل.',
    streamStartDownload: 'بدء تنزيل البث',
    browserAddressHint: 'أدخل عنواناً أو كلمة بحث…',
    browserStartTitle: 'المتصفح المدمج لالتقاط الوسائط',
    browserStartSubtitle: 'صفحات تجريبية متاحة لفحص كاشف الوسائط (HLS / DASH / ملفات مباشرة / رفض DRM).',
    browserMediaFound: 'الوسائط المكتشفة (%1)',
    browserTabs: 'علامات التبويب',
    browserNewTab: 'علامة تبويب جديدة',
    browserIncognito: 'تصفح خفي',
    browserBookmarks: 'الإشارات المرجعية',
    browserHistory: 'السجل',
    browserAdblock: 'حظر الإعلانات',
    browserSites: 'أذونات المواقع',
    browserNetworkLog: 'سجل الشبكة',
    browserSettings: 'إعدادات المتصفح',
    browserClearHistory: 'مسح السجل',
    browserNewFolder: 'مجلد جديد',
    browserBlockedTotal: 'إجمالي الطلبات المحظورة: %1',
    browserRulesLoaded: 'القواعد المحمّلة: %1 نطاق',
    browserAdblockNote: 'تتم مطابقة النطاقات محلياً عبر قائمة hosts دون إرسال سجل التصفح لأي خادم.',
    browserSamplePages: 'صفحات اختبار الكشف والالتقاط',
    browserDownloadsPanel: 'التنزيلات المباشرة',
    browserHidePanel: 'إخفاء اللوحة',
    browserOpenAllDownloads: 'فتح القائمة الكاملة',
    browserNoActivePanel: 'لا توجد تنزيلات نشطة حالياً',
    browserSearchEngine: 'محرك البحث الافتراضي',
    browserBlockImages: 'حظر الصور لتوفير البيانات',
    browserBottomBar: 'شريط العنوان في الأسفل',
    browserCaptureMedia: 'التقاط روابط الوسائط تلقائياً',
    browserPopupBlocker: 'حظر النوافذ المنبثقة',
    browserSaveHistory: 'حفظ سجل التصفح',
    settingsTabGeneral: 'التنزيلات',
    settingsTabAppearance: 'العرض والواجهة',
    settingsTabNetwork: 'الشبكة والوكلاء',
    settingsTabBrowser: 'المتصفح والحماية',
    settingsTabTorrent: 'التورنت',
    settingsTabData: 'البيانات وحول',
    settingsOpenDisplayOptions: 'كل خيارات العرض والواجهة',
    sourcePageLabel: 'الصفحة المصدر',
    openSourcePage: 'فتح الصفحة المصدر في المتصفح',
    viewDetailsAction: 'عرض التفاصيل',
    inspectLoading: 'جارٍ فحص الرابط واستخراج الروابط العامة…',
    inspectLiveBadge: 'فحص مباشر',
    inspectStatusPublic: 'صفحة عامة قابلة للقراءة',
    inspectStatusDirect: 'ملف مباشر قابل للتنزيل',
    inspectStatusChallenge: 'يتطلب تحقق المتصفح / تحدي بوت',
    inspectStatusAuth: 'يتطلب تسجيل دخول أو صلاحية وصول',
    inspectStatusBlocked: 'رفض الخادم الوصول الآلي',
    inspectStatusNotFound: 'الرابط غير موجود (404)',
    inspectStatusError: 'خطأ في استجابة الخادم',
    inspectChallengeNote: 'ردّ هذا الموقع بتحدي تحقق (مثل Cloudflare). يحترم PowerFast حماية المواقع ولا يتجاوز التحقق أو الحماية.',
    inspectAuthNote: 'يطلب هذا الموقع تسجيل الدخول أو اشتراكاً للوصول إلى الملف. لا يتجاوز التطبيق قيود الوصول.',
    inspectBlockedNote: 'رفض الخادم الطلب الآلي. إن كان الملف متاحاً لك بشكل نظامي، افتحه في متصفحك المعتاد ثم الصق رابط الملف المباشر.',
    inspectNoMediaFound: 'تم تحميل الصفحة العامة بنجاح، لكن لم يُعثر على روابط مباشرة لملفات PDF أو فيديو أو صوت داخل كود HTML.',
    inspectIframeBlocked: 'يمنع الموقع تضمينه داخل إطار (iframe)',
    inspectIframeAllowed: 'يسمح بالتضمين',
    inspectPublicTests: 'روابط عامة حقيقية للتجربة',
    inspectPublicPdfLabel: 'ملف PDF مباشر (W3C)',
    inspectPublicArxivLabel: 'صفحة arXiv تحتوي على رابط PDF عام',
    inspectRescan: 'إعادة الفحص',
    inspectErrorTitle: 'تعذّر فحص الرابط',
    inspectTryDownloadDirect: 'إضافة الرابط يدوياً للتنزيل',
    engineModeTitle: 'وضع محرك التنزيل',
    engineModeNote: 'الوضع التلقائي يختار التنزيل المباشر الحقيقي للروابط العامة، والمحاكاة لروابط المعاينة، ويحيل صفحات الويب للمتصفح.',
    engineModeAuto: 'تلقائي (مُوصى به)',
    engineModeReal: 'تنزيل حقيقي فقط',
    engineModeSim: 'محاكاة للعرض فقط',
    modeBadgeReal: 'مباشر',
    modeBadgeSim: 'محاكاة',
    autoSwitchReal: 'تم الاختيار تلقائياً: تنزيل حقيقي مباشر مع فحص البصمة وحفظ الملف في جهازك.',
    autoSwitchSim: 'تم الاختيار تلقائياً: محاكاة للعرض (بسبب وضع المحاكاة).',
    autoSwitchSimPreview: 'تم الاختيار تلقائياً: رابط معاينة تجريبي (example.org) — محاكاة.',
    autoSwitchOverCap: 'حجم الملف يتجاوز حد الوسيط (100 MB). يمكنك تنزيله مباشرة من المتصفح.',
    autoSwitchBlocked: 'الخادم رفض الطلب أو طلب تحققاً — لن يتم تجاوز الحماية.',
    autoSwitchHashDetected: 'تم التعرّف تلقائياً على خوارزمية البصمة: %1',
    xrayOpenBtn: 'تحليل عميق',
    xrayTitle: 'محلّل الصفحة العميق (X-Ray)',
    xrayScanning: 'جارٍ تحليل محتوى الصفحة ومصادرها وترويساتها ونطاقاتها…',
    xrayTabOverview: 'نظرة عامة',
    xrayTabResources: 'المصادر والأصول',
    xrayTabHow: 'كيف تعمل',
    xrayTabNetwork: 'الشبكة والترويسات',
    xrayTabPrivacy: 'الخصوصية والنطاقات',
    xrayTabExport: 'تصدير / دفعة',
    xrayWords: 'كلمة',
    xrayHeadings: 'عناوين',
    xrayLinks: 'روابط',
    xrayImages: 'صور',
    xrayForms: 'نماذج',
    xrayScripts: 'سكربتات',
    xrayMetaTags: 'الوسوم الوصفية (Meta)',
    xrayRenderMode: 'نمط بناء الصفحة',
    xrayRenderStatic: 'HTML ثابت (سهل الالتقاط)',
    xrayRenderHybrid: 'هجين SSR + JS',
    xrayRenderSpa: 'تطبيق JS ديناميكي (قد تحتاج روابطه لتشغيل JS)',
    xrayTechStack: 'التقنيات المكتشفة',
    xrayApiEndpoints: 'نقاط النهاية (API) الظاهرة نصياً',
    xrayQueryParams: 'معاملات الرابط (محجوبة للأسرار)',
    xrayJsonLd: 'البيانات المهيكلة (JSON-LD)',
    xrayRedirectChain: 'سلسلة التحويلات والطلبات',
    xrayResponseHeaders: 'ترويسات الاستجابة الآمنة',
    xrayDomainsMap: 'خريطة النطاقات المرتبطة',
    xrayFirstParty: 'نطاق أساسي',
    xrayThirdParty: 'طرف ثالث',
    xrayTracker: 'متتبع / إعلان',
    xrayBlockHost: 'حظر',
    xrayAllowHost: 'سماح',
    xraySendSelected: 'تنزيل المحدد (%1)',
    xraySendAllBatch: 'إرسال الدفعة إلى التنزيلات (%1)',
    xrayDedupe: 'إزالة المكرر',
    xrayExportJson: 'تصدير تقرير JSON',
    xrayExportTxt: 'تصدير روابط TXT',
    xrayDiffLabel: 'مقارنة مع الفحص السابق',
    xrayAddedCount: '+%1 جديد',
    xrayRemovedCount: '-%1 محذوف',
    xrayFilterPlaceholder: 'ابحث بالاسم أو الرابط أو النطاق…',
    xrayNoResults: 'لا توجد عناصر مطابقة.',
    xrayProbeBtn: 'فحص',
    xrayEditName: 'تعديل الاسم',
    xrayCatAll: 'الكل',
    xrayCatFiles: 'ملفات / PDF',
    xrayCatMedia: 'فيديو / صوت',
    xrayCatStreams: 'بث',
    xrayCatImages: 'صور',
    xrayCatCode: 'سكربت / CSS',
    xrayCatLinks: 'روابط',
    xrayCopied: 'تم النسخ',
    folderPickTitle: 'مجلد الحفظ المباشر',
    folderPickBtn: 'اختيار مجلد',
    folderPickActive: 'يتم الحفظ في: %1',
    folderPickClear: 'إلغاء المجلد',
    folderPickUnsupported: 'المتصفح الحالي لا يدعم الكتابة المباشرة في المجلدات؛ سيتم الحفظ في التنزيلات المعتادة.',
    folderPickSaved: 'تم الحفظ في المجلد: %1',
    folderPickNote: 'يحفظ الملفات الحقيقية والأرشيفات (ZIP) والبث المدمج مباشرة داخل مجلد تختاره دون تراكم تنزيلات المتصفح.',
    zipDownloadBtn: 'تنزيل كملف ZIP (%1)',
    zipWorking: 'جارٍ تجهيز ZIP (%1/%2)…',
    zipDone: 'تم حفظ الأرشيف %1 (%2 ملف)',
    zipPartial: 'تم حفظ %1 (%2 نجح، %3 تعذّر)',
    zipFailed: 'تعذّر إنشاء ملف ZIP: %1',
    zipCancel: 'إلغاء الضغط',
    streamRealBadge: 'بث حقيقي',
    streamLiveBlocked: 'البث المباشر المستمر لا يمكن دمجه كملف واحد.',
    streamNoSegments: 'لم يُعثر على مقاطع قابلة للتنزيل المباشر داخل قائمة التشغيل.',
    streamDuration: 'المدة: %1',
    streamSegmentsCount: '%1 مقطع',
    watchTitle: 'مراقبة الصفحات',
    watchAddBtn: 'مراقبة الصفحة',
    watchWatching: 'قيد المراقبة',
    watchRemoveBtn: 'إيقاف المراقبة',
    watchCheckNow: 'فحص الآن',
    watchIntervalLabel: 'فترة الفحص',
    watchInterval15: 'كل 15 دقيقة',
    watchInterval60: 'كل ساعة',
    watchInterval360: 'كل 6 ساعات',
    watchInterval1440: 'يومياً',
    watchEmpty: 'لا توجد صفحات مراقَبة بعد. افتح أي صفحة عامة واضغط «تحليل عميق» ثم «مراقبة الصفحة».',
    watchNewFilesToast: 'تم رصد %1 رابط جديد في %2',
    watchLastCheck: 'آخر فحص: %1',
    watchNeverChecked: 'لم يُفحص بعد',
    watchHistoryTitle: 'سجل التغييرات المحفوظ',
    watchNoDiff: 'لا تغييرات عن الفحص السابق.',
    watchEnabled: 'مفعّلة',
  },
  en: {
    appName: 'PowerFast Downloader',
    navDownloads: 'Downloads',
    navTorrents: 'Torrents',
    navBrowser: 'Browser',
    navMore: 'More',
    navMdm: 'MDM',
    actionBack: 'Back',
    actionClose: 'Close',
    actionCancel: 'Cancel',
    actionOk: 'OK',
    actionSave: 'Save',
    actionDelete: 'Delete',
    actionPause: 'Pause',
    actionResume: 'Resume',
    actionRetry: 'Retry',
    actionOpen: 'Open',
    actionDetails: 'Details',
    actionCopyLink: 'Copy link',
    actionSearch: 'Search',
    actionClearSearch: 'Clear search',
    actionAddDownload: 'Add download',
    actionStartAll: 'Start all',
    actionStopAll: 'Stop all',
    actionSelectAll: 'Select all',
    actionInvertSelection: 'Invert selection',
    actionExitSelection: 'Exit selection',
    actionCopyDetails: 'Copy details',
    actionMore: 'More options',
    actionStartNow: 'Start now anyway',
    actionRemoveFromList: 'Remove from list',
    actionAddTorrent: 'Add torrent',
    actionApply: 'Apply',
    actionReset: 'Reset',
    listTitle: 'Downloads',
    listTotalSpeed: 'Total speed',
    listActiveCount: '%1 active',
    tabQueue: 'Queue',
    tabFinished: 'Finished',
    tabAll: 'All',
    filterAll: 'All',
    filterActive: 'Active',
    filterPaused: 'Paused',
    filterFailed: 'Failed',
    searchHint: 'Search downloads',
    emptyTitle: 'No downloads yet',
    emptyBody: 'Paste a link or capture one from the built-in browser',
    emptyFiltered: 'Nothing here',
    emptySearch: 'No results for “%1”',
    storageFree: 'Browser storage quota free (estimate): %1',
    selectedCount: '%1 selected',
    rowProgressOf: '%1 of %2',
    rowUnknownSize: 'size unknown',
    rowEta: '%1 left',
    rowStoppedAt: 'Stopped at %1 of %2',
    rowWhy: 'Why?',
    rowWhatToDo: 'What do I do?',
    rowResumable: 'Resumable',
    rowNotResumable: 'Not resumable',
    rowChecksumOk: 'Checksum matches',
    rowMissing: 'File is missing',
    rowAverage: 'avg %1',
    rowConnections: '%1 connections',
    speedPerSecond: '%1/s',
    timeSeconds: '%1 s',
    timeMinutes: '%1 min',
    timeHours: '%1 h %2 min',
    timeDays: '%1 d %2 h',
    demoBanner: 'Real HTTP proxy downloads (up to 100 MB with Range resume) · Simulation only for optional sample playground',
    linkCopied: 'Link copied',
    completedToast: 'Completed · %1',
    stateQueued: 'Queued',
    stateProbing: 'Fetching file details',
    stateRunning: 'Downloading',
    statePaused: 'Paused',
    stateWaitingNetwork: 'Waiting for network',
    stateWaitingWifi: 'Waiting for Wi-Fi',
    stateScheduled: 'Scheduled',
    stateRetrying: 'Retrying',
    stateVerifying: 'Verifying checksum',
    stateCompleted: 'Completed',
    stateFailed: 'Failed',
    stateCancelled: 'Cancelled',
    waitReasonNetwork: 'Waiting for the network to return; it resumes by itself.',
    waitReasonWifi: 'This download’s network rule is Wi-Fi only. It starts when Wi-Fi connects.',
    waitReasonScheduled: 'Scheduled to start later.',
    waitReasonScheduledAt: 'Scheduled to start at %1.',
    waitReasonQueued: 'Waiting its turn: the parallel-downloads limit in Settings is reached.',
    waitReasonRetrying: 'Retrying automatically — %1',
    waitReasonPortal: 'The network asks for a sign-in (a portal page) instead of the file. Sign in and it resumes.',
    waitReasonLowSpace: 'Paused because free space is under the threshold. Continues automatically when space returns.',
    waitReasonWindow: 'Outside the daily download window. It starts when the window opens.',
    waitReasonHostLimit: 'Waiting because the limit of simultaneous downloads from this site is reached.',
    waitReasonPausedEngine: 'Paused by the app for now. You can resume it.',
    waitOverrideOn: '“Start now” is on: the daily download window does not apply until it stops.',
    waitWindowNote: '“Start now” ignores the window for this download only.',
    waitChangeRule: 'Change the network rule',
    waitRetryNow: 'Try again now',
    ruleAny: 'Any network',
    ruleWifi: 'Wi-Fi only',
    ruleUnmetered: 'Unmetered networks only',
    addTitle: 'Add download',
    addUrlLabel: 'Link',
    addUrlHint: 'https://… or magnet:? or .m3u8',
    addPaste: 'Paste from clipboard',
    addUrlInvalid: 'Not a valid http, https, or magnet link',
    addNameLabel: 'Name',
    addKeepOriginal: 'Keep original name',
    addFolderLabel: 'Folder',
    addBeforeStart: 'Before it starts',
    addProbing: 'Fetching file details…',
    addProbeFailed: 'Could not fetch details: %1',
    addSize: 'Size',
    addSizeVerified: 'Size confirmed by the server',
    addSizeUnknown: 'The server did not give a size',
    addResumableYes: 'Resumable: yes',
    addResumeWarning: 'Warning: the server does not support resuming. If interrupted, it restarts from zero.',
    addFreeSpace: 'Browser storage quota free (estimate): %1',
    addNetworkRule: 'Network for this download',
    addStartPaused: 'Add without starting (paused)',
    addAdvanced: 'Advanced options',
    addConnections: 'Parts (connections): %1',
    addConnectionsNote: 'In the web app, real downloads use a single resumable Range connection. Multi-connection splitting is native companion only.',
    addSpeedLimit: 'Speed limit for this download (KB/s)',
    addSpeedLimitHint: 'Empty = no limit',
    addHeaders: 'Headers for this download',
    addHeadersNote: 'Arbitrary Cookie/Referer/User-Agent headers are not forwarded by the web proxy for security. Native companion only.',
    addReferer: 'Referer',
    addCookie: 'Cookie',
    addUserAgent: 'User-Agent',
    addChecksum: 'File check',
    addChecksumNote: 'Computed after completion and compared with what you paste',
    addChecksumAlgo: 'Hash algorithm',
    addChecksumValue: 'Expected hash (optional)',
    addChecksumInvalid: 'The hash length does not match the algorithm',
    addStart: 'Start',
    addStartNow: 'Now',
    addSchedule: 'Schedule…',
    addConfirm: 'Start download',
    addConfirmPaused: 'Add',
    addAdded: 'Added: %1',
    addHtmlNote: 'This link answered with a web page (HTML) instead of a file. Open it in the built-in browser to capture the media.',
    addOpenInBrowser: 'Open in built-in browser',
    addBatchEntry: 'Add multiple links or patterns…',
    addRemember: 'Remember these settings for new downloads',
    dupTitle: 'Already exists',
    dupBody: 'This link or file is already in your list',
    dupOpenExisting: 'Open the existing file',
    dupNewName: 'Download again with a new name',
    dupReplace: 'Replace the file',
    dupAddAnyway: 'Add anyway',
    deleteTitleOne: 'Delete 1 download?',
    deleteTitleMany: 'Delete %1 downloads?',
    deleteListOnly: 'From the list only',
    deleteWithFile: 'Also delete the files from storage permanently',
    deleteNote: 'Deleting files cannot be undone.',
    detailsTitle: 'Download details',
    detailsOverview: 'Overview',
    detailsWhy: 'Why?',
    detailsStatus: 'Status',
    detailsName: 'Name',
    detailsPath: 'Path',
    detailsLink: 'Link',
    detailsPercent: 'Percent',
    detailsSize: 'Size',
    detailsDownloaded: 'Downloaded',
    detailsRemaining: 'Remaining',
    detailsSpeed: 'Speed',
    detailsTimeLeft: 'Time left',
    detailsDownloadTime: 'Download time',
    detailsConnections: 'Connections',
    detailsNetworkRule: 'Network rule',
    detailsQueuePosition: 'Queue position',
    detailsResumable: 'Resuming',
    detailsAdded: 'Added',
    detailsFinished: 'Finished',
    detailsMime: 'Type',
    detailsChecksum: 'Checksum',
    detailsChecksumNone: 'No checksum given',
    detailsChecksumOk: 'Matches ✓',
    detailsChecksumBad: 'Does not match ✗',
    detailsChecksumPending: 'Checked after completion',
    detailsSegments: 'Segment map',
    detailsNoSegments: 'No parts yet',
    detailsNotFound: 'This download no longer exists',
    propAverage: 'Average speed',
    propCategory: 'Category',
    propDefault: 'Default',
    propMirrors: 'Mirrors',
    propProxy: 'Proxy',
    propScheduled: 'Scheduled start',
    propSpeedLimit: 'Speed limit',
    propStarted: 'Starting time',
    propUpload: 'Upload speed',
    propUploadNone: 'HTTP downloads do not upload',
    propUserAgent: 'User-Agent',
    valueYes: 'Yes',
    valueNo: 'No',
    valueUnknown: 'Unknown',
    valueNone: '—',
    errTitle: 'Why did it stop?',
    errTried: 'What the app tried',
    errTriedSaved: 'Kept the good part of the file at %1.',
    errTech: 'Technical details',
    errNetworkTitle: 'The network connection dropped',
    errNetworkBody: 'What was downloaded is kept. The app resumes when the network returns, or click Retry now.',
    errHttpTitle: 'The server refused the request',
    errHttpBody: 'The server answered with an error instead of the file. It may be busy or the file may have moved.',
    errExpiredTitle: 'The link has expired',
    errExpiredBody: 'Some sites give links that work for a limited time. Refresh the link; what was downloaded is kept.',
    errSpaceTitle: 'Not enough storage space',
    errSpaceBody: 'Storage is full. Free some space, then click Retry; nothing downloaded is lost.',
    errStorageTitle: 'Cannot write to the folder',
    errStorageBody: 'The app no longer has permission to save in this folder. Choose the folder again in Settings.',
    errChecksumTitle: 'The checksum does not match',
    errChecksumBody: 'The file that arrived differs from what you expected. It may be damaged or altered — do not open it.',
    errSizeTitle: 'The file changed on the server',
    errSizeBody: 'The file’s size or version changed during download, so old parts cannot be completed safely. Start again.',
    errProxyTitle: 'Could not connect through the proxy',
    errProxyBody: 'The download stopped instead of going direct, to protect your privacy. Check the proxy setting, then retry.',
    errCancelledTitle: 'The download was cancelled',
    errCancelledBody: 'You stopped this download. You can download it again.',
    errPortalTitle: 'A login page came back instead of the file',
    errPortalBody: 'The network or site answered with a web page instead of the file, so nothing was written.',
    errProtectedTitle: 'Protected content',
    errProtectedBody: 'This content is protected (for example by DRM). The app does not circumvent protection.',
    errUnsupportedTitle: 'Not supported in this version',
    errUnsupportedBody: 'The app recognised this resource but this version cannot download it.',
    errUnknownTitle: 'Something unexpected happened',
    errUnknownBody: 'We could not tell why. Retry or copy the technical details.',
    errActionOpenPage: 'Open the link’s page',
    errActionSettings: 'Open Settings',
    errActionRedownload: 'Download again',
    menuForceStart: 'Force start (ignore limit)',
    menuRedownload: 'Download again',
    menuEdit: 'Edit download',
    menuRefreshLink: 'Refresh link',
    menuAddMirror: 'Add a mirror link',
    menuHash: 'Calculate hash',
    menuMoveTop: 'Move to top',
    menuMoveUp: 'Move up',
    menuMoveDown: 'Move down',
    menuMoveBottom: 'Move to bottom',
    menuSelect: 'Select',
    clearFinishedTitle: 'Clear finished',
    clearFinishedBody: 'Finished downloads leave the list only. The files stay where they are.',
    clearFinishedConfirm: 'Clear from the list',
    clearFinishedDone: '%1 removed from the list',
    deleteAllTitle: 'Delete all',
    deleteAllBody: 'This will remove %1 downloads from the list.',
    changeAllTitle: 'Change %1 downloads',
    changeAllBody: 'What you leave empty does not change. Finished downloads are not touched.',
    editTitle: 'Edit download',
    refreshTitle: 'Refresh link',
    refreshBody: 'Paste a new link to the same file. The app verifies it matches before continuing.',
    refreshDone: 'Link refreshed',
    mirrorBody: 'Another link to the same file, used if the first link stops working.',
    mirrorCurrent: 'Current mirrors',
    hashCompare: 'Compare with clipboard',
    hashMatch: 'Matches the clipboard ✓',
    hashMismatch: 'Does not match the clipboard',
    hashNoClip: 'No hash on the clipboard',
    hashCalculating: 'Calculating…',
    filterTitle: 'Sort and filter',
    sortBy: 'Sort by',
    sortDescending: 'Descending',
    sortQueue: 'Queue order',
    sortName: 'Name',
    sortSize: 'Size',
    sortAdded: 'Date added',
    sortProgress: 'Progress',
    sortType: 'Type',
    sortApply: 'Apply this order to the queue',
    sortApplyNote: 'Sorting changes the view only. Click the button to make the queue download in this order.',
    filterType: 'File type',
    filterDate: 'Date added',
    dateAny: 'Any time',
    dateToday: 'Today',
    dateWeek: 'Last 7 days',
    dateMonth: 'Last 30 days',
    kindVideo: 'Video',
    kindAudio: 'Audio',
    kindImage: 'Images',
    kindDocument: 'Documents',
    kindArchive: 'Archives',
    kindApp: 'Apps',
    kindOther: 'Other',
    quickTitle: 'Quick options',
    quickCard: 'Row information',
    quickUnits: 'Speed and units',
    quickBars: 'Bars and buttons',
    cardSpeed: 'Speed',
    cardEta: 'Time left',
    cardBadges: 'Badges (network, resume, verified)',
    cardSegments: 'Parts bar',
    cardStats: 'Additional statistics',
    unitsAverage: 'Show average speed',
    unitsBits: 'Speed in bits (Mbit/s)',
    barsFab: 'Floating add button',
    barsButtons: '“Start all” and “Stop all” buttons',
    graphCaption: 'Now %1 · Peak %2',
    batchTitle: 'Batch add links',
    batchIntro: 'Paste one link per line, or use patterns like part*.zip or [1-10].',
    batchLinksLabel: 'Links',
    batchCounts: 'Valid: %1 · Invalid: %2 · Duplicates: %3',
    batchPattern: 'Expand pattern',
    batchPatternNote: 'Use * with a number or letter range, or inline ranges like [01-12] or [a-f].',
    batchDedupe: 'Remove duplicates',
    batchDropInvalid: 'Drop invalid',
    batchSort: 'Sort links',
    batchImportFile: 'Import from file',
    batchAddBtn: 'Add (%1)',
    batchResult: 'Added %1, skipped %2, failed %3',
    batchInvalidTitle: 'Invalid lines:',
    settingsTitle: 'Settings',
    settingsGroupDownloading: 'Downloading',
    settingsParallel: 'Parallel downloads',
    settingsConnections: 'Connections per file',
    settingsConnectionsNote: 'More than 8 can slow saving on some devices.',
    settingsSpeedLimit: 'Global speed limit',
    settingsSpeedUnlimited: 'No limit',
    settingsAutoRetry: 'Retry automatically',
    settingsAutoRetryNote: 'Keeps trying for up to %1 minutes before stopping',
    settingsClipboard: 'Paste the link from the clipboard when Add opens',
    settingsGroupNetwork: 'Network',
    settingsNetworkRule: 'Allowed network',
    settingsProxy: 'Proxy',
    settingsProxyNone: 'None',
    settingsProxyHint: 'socks5://host:port or http://host:port',
    settingsProxyNote: 'If the proxy fails, downloads stop and do not go direct.',
    settingsProxyInvalid: 'Write the proxy as socks5://host:port or http://host:port',
    settingsGroupStorage: 'Storage',
    settingsDestination: 'Download folder',
    settingsGroupR1b: 'Torrent and browser',
    settingsTorrent: 'Torrent settings',
    settingsTorrentNote: 'Seeding, limits, trackers, network',
    settingsBrowser: 'Built-in browser',
    settingsBrowserNote: 'Open the browser to catch links and media',
    settingsGroupInterface: 'Interface',
    settingsLanguage: 'Language',
    langSystem: 'System language',
    langAr: 'العربية (Arabic)',
    langEn: 'English',
    settingsTheme: 'Theme',
    themeSystem: 'Follow system',
    themeLight: 'Light',
    themeDark: 'Dark',
    settingsNumerals: 'Numeral style',
    numeralsLatin: '123 (Western)',
    numeralsArabic: '١٢٣ (Eastern Arabic)',
    settingsGroupRules: 'Links and files',
    settingsDuplicate: 'Link already in the list',
    settingsFileExists: 'File with the same name exists',
    policyAsk: 'Ask',
    policyRename: 'Use a new name',
    policyOverwrite: 'Replace',
    policySkip: 'Skip',
    settingsPerHost: 'Downloads at once per site',
    settingsNoLimit: 'No limit',
    settingsHostRules: 'Connections per site',
    settingsHostRulesNote: 'One rule per line: example.com = 2',
    settingsLowSpace: 'Pause when free space is below',
    settingsGroupSchedule: 'Schedule',
    settingsWindow: 'Daily download window',
    settingsWindowOff: 'Any time',
    settingsWindowNote: 'Example: 01:00-07:00. Leave empty for any time.',
    settingsWindowInvalid: 'Write the window as HH:MM-HH:MM',
    settingsGroupProxies: 'Proxy list',
    settingsProxies: 'Named proxies',
    settingsProxiesNote: 'One per line: name = socks5://host:port',
    settingsGroupAdvanced: 'Advanced engine options',
    settingsSplitMode: 'Split mode',
    settingsPreallocate: 'Preallocate file space',
    settingsAutoHash: 'Auto-hash after completion',
    settingsTrickle: 'Trickle mode (1 connection, no stall kills)',
    settingsMinTls: 'Minimum TLS version',
    settingsBeautifyNames: 'Beautify file names',
    settingsCatalogByType: 'Catalog finished files by type folder',
    settingsOnComplete: 'Action on completion',
    settingsGroupData: 'Import, export and diagnostics',
    settingsImport: 'Import links from a file',
    settingsImportNote: 'Text or CSV list, one link per line, or a PowerFast JSON export.',
    settingsExportJson: 'Export downloads and settings',
    settingsExportJsonNote: 'Passwords, cookies and logins are not included.',
    settingsExportLinks: 'Export links as text',
    settingsDiagnostics: 'Save a diagnostic report',
    settingsDiagnosticsNote: 'Recent events without links or secrets.',
    settingsImportDone: 'Added %1, already listed %2, unreadable lines %3',
    settingsExportDone: 'Downloaded',
    settingsGroupAbout: 'About',
    settingsVersion: 'Version',
    settingsLicences: 'Licences',
    aboutTitle: 'About and licences',
    aboutBody: 'PowerFast Downloader — an Arabic-first download manager with segmented queue, torrent client, HLS/DASH streams, and built-in media capture browser. No ads.',
    aboutOpenSource: 'Open-source components',
    updateCheck: 'Check for updates',
    updateUpToDate: 'You are on the latest version (%1)',
    torrentsTitle: 'Torrents',
    torrentsEmpty: 'No torrents yet',
    torrentsEmptyBody: 'Add a magnet link or open a .torrent file',
    torrentAddMagnet: 'Add magnet link',
    torrentOpenFile: 'Open .torrent file',
    torrentMagnetLabel: 'Magnet link',
    torrentMagnetInvalid: 'The link must start with magnet:?',
    torrentAdded: 'Torrent added',
    torrentDetailsTitle: 'Torrent details',
    torrentSpeeds: 'Down %1 · Up %2',
    torrentTabInfo: 'Info',
    torrentTabFiles: 'Files',
    torrentTabPeers: 'Peers',
    torrentTabTrackers: 'Trackers',
    torrentTabPieces: 'Pieces',
    torrentSequential: 'Sequential download',
    torrentForceRecheck: 'Force recheck',
    torrentAnnounce: 'Re-announce',
    torrentSettingsTitle: 'Torrent settings',
    torrentEnabled: 'Enable torrent downloads',
    torrentSeeding: 'Enable seeding after completion',
    torrentRatioLimit: 'Seed ratio limit',
    torrentTimeLimit: 'Seed time limit (minutes)',
    torrentStopMetered: 'Stop seeding on metered networks',
    torrentDht: 'Enable DHT',
    torrentLsd: 'Local Service Discovery (LSD)',
    torrentPex: 'Peer Exchange (PEX)',
    torrentUtp: 'uTP transport',
    torrentAnonymous: 'Anonymous mode',
    torrentEncryption: 'Encryption mode',
    torrentPeers: 'peers',
    torrentSeeds: 'seeds',
    torrentRatio: 'Ratio',
    torrentStateFetching: 'Fetching metadata',
    torrentStateChecking: 'Checking',
    torrentStateQueued: 'Queued',
    torrentStateDownloading: 'Downloading',
    torrentStatePaused: 'Paused',
    torrentStateSeeding: 'Seeding',
    torrentStateCompleted: 'Completed',
    torrentStateWaiting: 'Waiting for network',
    torrentStateError: 'Error',
    streamsTitle: 'Streams (HLS / DASH)',
    streamStateQueued: 'Queued',
    streamStateResolving: 'Reading the stream',
    streamStateDownloading: 'Downloading',
    streamStatePaused: 'Paused',
    streamStateMerging: 'Merging',
    streamStateCompleted: 'Completed',
    streamStateFailed: 'Failed',
    streamStateCancelled: 'Cancelled',
    streamParts: '%1 of %2 parts',
    streamQualityPicker: 'Select quality and tracks',
    streamAudioTrack: 'Audio track',
    streamSubtitles: 'Subtitles',
    streamDrmBlocked: 'Protected content (DRM) cannot be downloaded.',
    streamStartDownload: 'Download stream',
    browserAddressHint: 'Enter URL or search query…',
    browserStartTitle: 'Built-in media capture browser',
    browserStartSubtitle: 'Inspect sample pages to test media detection (HLS, DASH, direct files, DRM refusal).',
    browserMediaFound: 'Detected media (%1)',
    browserTabs: 'Tabs',
    browserNewTab: 'New tab',
    browserIncognito: 'Incognito tab',
    browserBookmarks: 'Bookmarks',
    browserHistory: 'History',
    browserAdblock: 'Ad blocking',
    browserSites: 'Site permissions',
    browserNetworkLog: 'Network log',
    browserSettings: 'Browser settings',
    browserClearHistory: 'Clear history',
    browserNewFolder: 'New folder',
    browserBlockedTotal: 'Total blocked requests: %1',
    browserRulesLoaded: 'Loaded rules: %1 hosts',
    browserAdblockNote: 'Hosts matching runs locally on-device with no browsing history sent externally.',
    browserSamplePages: 'Media capture test pages',
    browserDownloadsPanel: 'Live downloads',
    browserHidePanel: 'Hide panel',
    browserOpenAllDownloads: 'Open full list',
    browserNoActivePanel: 'No active downloads right now',
    browserSearchEngine: 'Default search engine',
    browserBlockImages: 'Block images to save data',
    browserBottomBar: 'Bottom address bar',
    browserCaptureMedia: 'Auto-capture media links',
    browserPopupBlocker: 'Block pop-ups',
    browserSaveHistory: 'Save browsing history',
    settingsTabGeneral: 'Downloads',
    settingsTabAppearance: 'Display & UI',
    settingsTabNetwork: 'Network & Proxy',
    settingsTabBrowser: 'Browser & Privacy',
    settingsTabTorrent: 'Torrents',
    settingsTabData: 'Data & About',
    settingsOpenDisplayOptions: 'All display & UI settings',
    sourcePageLabel: 'Source page',
    openSourcePage: 'Open source page in browser',
    viewDetailsAction: 'View details',
    inspectLoading: 'Scanning URL for public media and file links…',
    inspectLiveBadge: 'Live scan',
    inspectStatusPublic: 'Public page',
    inspectStatusDirect: 'Direct downloadable file',
    inspectStatusChallenge: 'Browser challenge / bot check',
    inspectStatusAuth: 'Sign-in or authorization required',
    inspectStatusBlocked: 'Server denied automated access',
    inspectStatusNotFound: 'Resource not found (404)',
    inspectStatusError: 'Server response error',
    inspectChallengeNote: 'This site returned a bot-verification challenge (such as Cloudflare). PowerFast respects site protections and does not bypass challenges or paywalls.',
    inspectAuthNote: 'This site requires sign-in or authorization to access the full file. PowerFast does not bypass access controls.',
    inspectBlockedNote: 'The server denied automated inspection. If you have legitimate access to the file, open it in your regular browser and paste the direct file URL.',
    inspectNoMediaFound: 'The public page loaded, but no direct PDF, video, audio, or stream links were found in its HTML.',
    inspectIframeBlocked: 'Embedding blocked by site headers',
    inspectIframeAllowed: 'Embedding allowed',
    inspectPublicTests: 'Real public test links',
    inspectPublicPdfLabel: 'Direct public PDF (W3C)',
    inspectPublicArxivLabel: 'arXiv page with public PDF link',
    inspectRescan: 'Rescan',
    inspectErrorTitle: 'Could not scan URL',
    inspectTryDownloadDirect: 'Add URL manually',
    engineModeTitle: 'Download engine mode',
    engineModeNote: 'Auto chooses real streaming for public files, preview simulation for sample URLs, and sends web pages to the browser scanner.',
    engineModeAuto: 'Auto (Recommended)',
    engineModeReal: 'Real downloads only',
    engineModeSim: 'Simulation only',
    modeBadgeReal: 'LIVE',
    modeBadgeSim: 'SIM',
    autoSwitchReal: 'Auto-switched: real streaming download with hash check and browser save.',
    autoSwitchSim: 'Auto-switched: simulation mode (offline preview).',
    autoSwitchSimPreview: 'Auto-switched: built-in preview URL (example.org) — simulated.',
    autoSwitchOverCap: 'File exceeds the 100 MB web proxy cap. Open it directly in your browser to save it.',
    autoSwitchBlocked: 'Server denied access or returned a challenge — protections will not be bypassed.',
    autoSwitchHashDetected: 'Auto-detected checksum algorithm: %1',
    xrayOpenBtn: 'Deep scan',
    xrayTitle: 'Page X-Ray Inspector',
    xrayScanning: 'Analyzing structure, resources, headers, tech stack, and domains…',
    xrayTabOverview: 'Overview',
    xrayTabResources: 'Resources',
    xrayTabHow: 'How it works',
    xrayTabNetwork: 'Network & Headers',
    xrayTabPrivacy: 'Privacy & Domains',
    xrayTabExport: 'Export / Batch',
    xrayWords: 'Words',
    xrayHeadings: 'Headings',
    xrayLinks: 'Links',
    xrayImages: 'Images',
    xrayForms: 'Forms',
    xrayScripts: 'Scripts',
    xrayMetaTags: 'Meta tags',
    xrayRenderMode: 'Rendering mode',
    xrayRenderStatic: 'Static HTML (direct links visible)',
    xrayRenderHybrid: 'Hybrid SSR + JS',
    xrayRenderSpa: 'JS-heavy SPA (some links load dynamically)',
    xrayTechStack: 'Detected technologies',
    xrayApiEndpoints: 'API paths found in page text',
    xrayQueryParams: 'URL query parameters (secrets masked)',
    xrayJsonLd: 'Structured data (JSON-LD)',
    xrayRedirectChain: 'Redirect & request chain',
    xrayResponseHeaders: 'Safe response headers',
    xrayDomainsMap: 'Connected domains map',
    xrayFirstParty: 'First-party',
    xrayThirdParty: 'Third-party',
    xrayTracker: 'Tracker / Ad',
    xrayBlockHost: 'Block',
    xrayAllowHost: 'Allow',
    xraySendSelected: 'Queue selected (%1)',
    xraySendAllBatch: 'Send batch to queue (%1)',
    xrayDedupe: 'Dedupe',
    xrayExportJson: 'Export JSON report',
    xrayExportTxt: 'Export TXT links',
    xrayDiffLabel: 'Compared to previous scan',
    xrayAddedCount: '+%1 added',
    xrayRemovedCount: '-%1 removed',
    xrayFilterPlaceholder: 'Filter by name, URL, or host…',
    xrayNoResults: 'No matching items.',
    xrayProbeBtn: 'Probe',
    xrayEditName: 'Edit name',
    xrayCatAll: 'All',
    xrayCatFiles: 'Files / PDF',
    xrayCatMedia: 'Video / Audio',
    xrayCatStreams: 'Streams',
    xrayCatImages: 'Images',
    xrayCatCode: 'JS / CSS',
    xrayCatLinks: 'Links',
    xrayCopied: 'Copied',
    folderPickTitle: 'Direct save folder',
    folderPickBtn: 'Choose folder',
    folderPickActive: 'Saving to: %1',
    folderPickClear: 'Clear folder',
    folderPickUnsupported: 'This browser does not support direct folder access; files will save to Downloads.',
    folderPickSaved: 'Saved to folder: %1',
    folderPickNote: 'Writes real downloads, ZIP archives, and merged streams directly into a folder you pick.',
    zipDownloadBtn: 'Download as ZIP (%1)',
    zipWorking: 'Building ZIP (%1/%2)…',
    zipDone: 'Saved %1 (%2 files)',
    zipPartial: 'Saved %1 (%2 ok, %3 failed)',
    zipFailed: 'ZIP export failed: %1',
    zipCancel: 'Cancel ZIP',
    streamRealBadge: 'LIVE STREAM',
    streamLiveBlocked: 'Live streams without a finite end cannot be merged into one file.',
    streamNoSegments: 'No directly downloadable segments were found in this manifest.',
    streamDuration: 'Duration: %1',
    streamSegmentsCount: '%1 segments',
    watchTitle: 'Page watchers',
    watchAddBtn: 'Watch page',
    watchWatching: 'Watching',
    watchRemoveBtn: 'Stop watching',
    watchCheckNow: 'Check now',
    watchIntervalLabel: 'Check interval',
    watchInterval15: 'Every 15 min',
    watchInterval60: 'Hourly',
    watchInterval360: 'Every 6 hours',
    watchInterval1440: 'Daily',
    watchEmpty: 'No watched pages yet. Open a public page, tap Deep scan, and click Watch page.',
    watchNewFilesToast: '%1 new links found on %2',
    watchLastCheck: 'Last check: %1',
    watchNeverChecked: 'Never checked',
    watchHistoryTitle: 'Saved diff history',
    watchNoDiff: 'No changes since previous scan.',
    watchEnabled: 'Active',
  },
};

export function fmt(template: string, ...args: (string | number)[]): string {
  let out = template;
  args.forEach((arg, idx) => {
    out = out.replace(`%${idx + 1}`, String(arg));
  });
  return out;
}
