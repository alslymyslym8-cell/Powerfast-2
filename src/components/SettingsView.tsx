import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Database,
  Download,
  FileText,
  FolderOpen,
  Globe,
  Info,
  KeyRound,
  Magnet,
  Palette,
  Puzzle,
  RefreshCw,
  RotateCcw,
  Shield,
  Sliders,
  Smartphone,
  Trash2,
  Upload,
  Wifi,
} from 'lucide-react';
import {
  CompletionAction,
  ConflictPolicy,
  EncryptionMode,
  NetworkRule,
  SeedLimitAction,
  SplitMode,
  TrickleMode,
} from '../types/models';
import { OPEN_SOURCE_COMPONENTS } from '../data/seedData';
import { formatNum, proxyValid, windowValid } from '../logic/format';
import { parseHostRules, parseProxies } from '../logic/listLogic';
import { downloadCompanionExtensionZip } from '../logic/extensionPack';
import { SettingsSection, usePowerFast } from '../store/usePowerFastStore';
import { PWAInstallButton } from './PWAInstallButton';
import { CompanionBridgePanel } from './CompanionBridgePanel';
import { CloudSyncPanel } from './CloudSyncPanel';
import { BUILTIN_TRACKER_HOST_COUNT } from '../logic/trackerHosts';
import { ruleLabelOf, SpeedGraph, StepperRow, SwitchRow, ValueRow } from './Common';
import { fmt } from '../i18n/strings';

export function SettingsView() {
  const {
    s,
    arabicDigits,
    settings,
    engineOptions,
    listPrefs,
    torrentSettings,
    browserSettings,
    adblockSources,
    sitePermissions,
    speedHistory,
    settingsSection,
    openSettings,
    updateSettings,
    updateEngineOptions,
    updateListPrefs,
    updateTorrentSettings,
    updateBrowserSettings,
    addAdblockSource,
    toggleAdblockSource,
    removeAdblockSource,
    refreshAdblockSources,
    updateSitePermission,
    deleteSitePermission,
    importFromText,
    exportJson,
    exportLinks,
    exportDiagnostics,
    resetDemoData,
    loadSamplePlayground,
    toggleBlockedHost,
    storageUsageBytes,
    storageWarning,
    folderPickerSupported,
    saveFolderName,
    chooseSaveFolder,
    clearSaveFolder,
    trashedDownloads,
    restoreDownloadFromTrash,
    emptyTrash,
    isRtl,
    showToast,
    enableBuiltinTrackers,
    persistedStorageBackend,
    verifiedHashes,
    removeVerifiedHashEntry,
    openAuthVault,
    vaultHosts,
  } = usePowerFast();
  const [serverStatus, setServerStatus] = useState<{
    maxDownloadBytes: number;
    dailyIpBudgetBytes: number;
    remainingIpBudgetBytes: number;
    jsRenderAvailable: boolean;
    concurrency: { globalActive: number; maxGlobal: number; maxPerIp: number; maxPerHost: number };
  } | null>(null);

  useEffect(() => {
    if (settingsSection !== 'data') return;
    let active = true;
    fetch('/api/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && d && d.ok) setServerStatus(d);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [settingsSection]);

  const [proxyDraft, setProxyDraft] = useState(settings.proxy ?? '');
  const [windowDraft, setWindowDraft] = useState(settings.dailyWindow ?? '');
  const [hostRulesDraft, setHostRulesDraft] = useState(settings.hostRules.map((r) => `${r.pattern} = ${r.maxConnections}`).join('\n'));
  const [proxiesDraft, setProxiesDraft] = useState(settings.proxies.map((p) => `${p.name} = ${p.spec}`).join('\n'));
  const [speedDraft, setSpeedDraft] = useState(settings.globalSpeedLimitBytesPerSecond ? String(Math.round(settings.globalSpeedLimitBytesPerSecond / 1024)) : '');
  const [newAdName, setNewAdName] = useState('');
  const [newAdUrl, setNewAdUrl] = useState('');
  const [newBlockedHost, setNewBlockedHost] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const proxyBad = proxyDraft.trim().length > 0 && !proxyValid(proxyDraft);
  const winBad = windowDraft.trim().length > 0 && !windowValid(windowDraft);
  const totalRules = useMemo(
    () => adblockSources.filter((src) => src.enabled).reduce((a, src) => a + src.hostCount, 0),
    [adblockSources],
  );

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = importFromText(String(reader.result ?? ''));
      showToast(fmt(s.settingsImportDone, res.added, res.duplicatesSkipped, res.rejectedLines));
    };
    reader.readAsText(f);
    e.target.value = '';
  };

  const tabs: Array<{ id: SettingsSection; label: string; icon: typeof Sliders }> = [
    { id: 'general', label: s.settingsTabGeneral, icon: Sliders },
    { id: 'appearance', label: s.settingsTabAppearance, icon: Palette },
    { id: 'network', label: s.settingsTabNetwork, icon: Wifi },
    { id: 'browser', label: s.settingsTabBrowser, icon: Globe },
    { id: 'companion', label: isRtl ? 'التطبيق المرافق' : 'Companion App', icon: Smartphone },
    { id: 'torrent', label: s.settingsTabTorrent, icon: Magnet },
    { id: 'data', label: s.settingsTabData, icon: Database },
  ];

  return (
    <div className="flex h-full flex-col bg-bg">
      <header className="px-4 sm:px-5 pt-4 pb-3 border-b border-outline-variant/60 bg-surface-card shrink-0 space-y-3">
        <h1 className="text-xl font-bold tracking-tight">{s.settingsTitle}</h1>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = settingsSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => openSettings(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-3 sm:p-5 pb-24 md:pb-8">
        <div className="max-w-2xl space-y-5">
          {/* GENERAL / DOWNLOADS */}
          {settingsSection === 'general' && (
            <>
              <section className="rounded-2xl border border-outline-variant/60 bg-surface-card px-4 py-3 space-y-1 divide-y divide-outline-variant/40">
                <h2 className="text-xs font-semibold text-primary pb-2">{s.settingsGroupDownloading}</h2>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{s.engineModeTitle}</div>
                    <p className="text-xs text-on-surface-variant leading-relaxed">{s.engineModeNote}</p>
                  </div>
                  <select
                    value={settings.engineMode ?? 'auto'}
                    onChange={(e) => updateSettings({ engineMode: e.target.value as 'auto' | 'real' | 'simulation' })}
                    className="rounded-xl border border-outline-variant bg-surface-container px-2.5 py-1.5 text-xs shrink-0"
                  >
                    <option value="auto">{s.engineModeAuto}</option>
                    <option value="real">{s.engineModeReal}</option>
                    <option value="simulation">{s.engineModeSim}</option>
                  </select>
                </div>
                <StepperRow
                  title={s.settingsParallel}
                  value={settings.maxParallelDownloads}
                  min={1}
                  max={8}
                  display={formatNum(settings.maxParallelDownloads, arabicDigits)}
                  onChange={(v) => updateSettings({ maxParallelDownloads: v })}
                />
                <StepperRow
                  title={s.settingsConnections}
                  note={s.settingsConnectionsNote}
                  value={settings.defaultConnections}
                  min={1}
                  max={16}
                  display={formatNum(settings.defaultConnections, arabicDigits)}
                  onChange={(v) => updateSettings({ defaultConnections: v })}
                />
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{s.settingsSpeedLimit} (KB/s)</div>
                    <p className="text-[11px] text-on-surface-variant">
                      {isRtl ? 'يُطبَّق فعلياً على سرعة التنزيل المباشر.' : 'Actively throttles real proxied downloads.'}
                    </p>
                  </div>
                  <input
                    type="number"
                    min={0}
                    value={speedDraft}
                    onChange={(e) => {
                      setSpeedDraft(e.target.value);
                      const n = Number(e.target.value);
                      updateSettings({ globalSpeedLimitBytesPerSecond: !e.target.value || n <= 0 ? null : n * 1024 });
                    }}
                    placeholder={s.settingsSpeedUnlimited}
                    className="w-32 rounded-xl border border-outline-variant bg-surface-container px-2.5 py-1.5 text-sm text-end tabular-nums"
                  />
                </div>
                <SwitchRow
                  title={s.settingsAutoRetry}
                  note={fmt(s.settingsAutoRetryNote, formatNum(settings.retryBudgetMinutes, arabicDigits))}
                  checked={settings.autoRetry}
                  onChange={(v) => updateSettings({ autoRetry: v })}
                />
                <SwitchRow
                  title={s.settingsClipboard}
                  checked={settings.clipboardOnOpen}
                  onChange={(v) => updateSettings({ clipboardOnOpen: v })}
                />
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <div className="text-sm font-medium flex items-center gap-1.5">
                      <FolderOpen className="w-4 h-4 text-primary" />
                      <span>{s.folderPickTitle}</span>
                    </div>
                    <p className="text-xs text-on-surface-variant leading-relaxed">
                      {saveFolderName
                        ? fmt(s.folderPickActive, saveFolderName)
                        : folderPickerSupported
                          ? (isRtl ? 'احفظ الملفات مباشرة في مجلد تختاره دون تراكم في Downloads.' : 'Save downloaded files directly into a chosen folder instead of piling up browser downloads.')
                          : s.folderPickUnsupported}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {saveFolderName && (
                      <button
                        type="button"
                        onClick={clearSaveFolder}
                        className="rounded-xl border border-outline-variant px-2.5 py-1.5 text-xs font-medium hover:bg-surface-container cursor-pointer"
                      >
                        {s.folderPickClear}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!folderPickerSupported}
                      onClick={() => { void chooseSaveFolder(); }}
                      className="rounded-xl bg-primary px-3 py-1.5 text-xs font-medium text-on-primary disabled:opacity-50 cursor-pointer"
                    >
                      {s.folderPickBtn}
                    </button>
                  </div>
                </div>
              </section>

              <section className="rounded-2xl border border-outline-variant/60 bg-surface-card px-4 py-3 divide-y divide-outline-variant/40">
                <h2 className="text-xs font-semibold text-primary pb-2">{s.settingsGroupRules}</h2>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-sm font-medium">{s.settingsDuplicate}</span>
                  <select
                    value={settings.duplicatePolicy}
                    onChange={(e) => updateSettings({ duplicatePolicy: e.target.value as ConflictPolicy })}
                    className="rounded-xl border border-outline-variant bg-surface-container px-2.5 py-1.5 text-xs"
                  >
                    <option value={ConflictPolicy.ASK}>{s.policyAsk}</option>
                    <option value={ConflictPolicy.RENAME}>{s.policyRename}</option>
                    <option value={ConflictPolicy.OVERWRITE}>{s.policyOverwrite}</option>
                    <option value={ConflictPolicy.SKIP}>{s.policySkip}</option>
                  </select>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-sm font-medium">{s.settingsFileExists}</span>
                  <select
                    value={settings.fileExistsPolicy}
                    onChange={(e) => updateSettings({ fileExistsPolicy: e.target.value as ConflictPolicy })}
                    className="rounded-xl border border-outline-variant bg-surface-container px-2.5 py-1.5 text-xs"
                  >
                    <option value={ConflictPolicy.ASK}>{s.policyAsk}</option>
                    <option value={ConflictPolicy.RENAME}>{s.policyRename}</option>
                    <option value={ConflictPolicy.OVERWRITE}>{s.policyOverwrite}</option>
                    <option value={ConflictPolicy.SKIP}>{s.policySkip}</option>
                  </select>
                </div>
              </section>

              <section className="rounded-2xl border border-outline-variant/60 bg-surface-card px-4 py-3 divide-y divide-outline-variant/40">
                <div className="flex items-center justify-between gap-2 pb-2">
                  <h2 className="text-xs font-semibold text-primary">{s.settingsGroupAdvanced}</h2>
                  <span className="rounded-full bg-warning-container px-2 py-0.5 text-[10px] font-semibold text-on-warning-container">
                    {isRtl ? 'تطبيق Android / أصلي فقط' : 'Native Companion Only'}
                  </span>
                </div>
                <p className="py-2 text-[11px] text-on-surface-variant">
                  {isRtl
                    ? 'تُحفظ هذه الخيارات للنسخة الأصلية والتصدير؛ أما متصفح الويب فيدعم الاستئناف بـ Range وتحديد السرعة وتحقق MD5/SHA.'
                    : 'Saved for export & native Android companion. On the web, HTTP Range resume, speed throttling, and MD5/SHA verification are enforced directly.'}
                </p>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-sm font-medium">{s.settingsSplitMode}</span>
                  <select
                    value={engineOptions.splitMode}
                    onChange={(e) => updateEngineOptions({ splitMode: e.target.value as SplitMode })}
                    className="rounded-xl border border-outline-variant bg-surface-container px-2.5 py-1.5 text-xs"
                  >
                    <option value={SplitMode.SMART}>Smart</option>
                    <option value={SplitMode.CLASSIC}>Classic</option>
                  </select>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-sm font-medium">{s.settingsTrickle}</span>
                  <select
                    value={engineOptions.trickle}
                    onChange={(e) => updateEngineOptions({ trickle: e.target.value as TrickleMode })}
                    className="rounded-xl border border-outline-variant bg-surface-container px-2.5 py-1.5 text-xs"
                  >
                    <option value={TrickleMode.AUTO}>Auto</option>
                    <option value={TrickleMode.ON}>On</option>
                    <option value={TrickleMode.OFF}>Off</option>
                  </select>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-sm font-medium">{s.settingsMinTls}</span>
                  <select
                    value={engineOptions.minTls}
                    onChange={(e) => updateEngineOptions({ minTls: e.target.value as '1.2' | '1.3' })}
                    className="rounded-xl border border-outline-variant bg-surface-container px-2.5 py-1.5 text-xs"
                  >
                    <option value="1.2">TLS 1.2</option>
                    <option value="1.3">TLS 1.3</option>
                  </select>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-sm font-medium">{s.settingsOnComplete}</span>
                  <select
                    value={engineOptions.onComplete}
                    onChange={(e) => updateEngineOptions({ onComplete: e.target.value as CompletionAction })}
                    className="rounded-xl border border-outline-variant bg-surface-container px-2.5 py-1.5 text-xs"
                  >
                    <option value={CompletionAction.NONE}>{s.valueNone}</option>
                    <option value={CompletionAction.OPEN_FILE}>Open file</option>
                    <option value={CompletionAction.OPEN_FOLDER}>Open folder</option>
                    <option value={CompletionAction.REMOVE_FROM_LIST}>Remove from list</option>
                  </select>
                </div>
                <SwitchRow title={s.settingsPreallocate} checked={engineOptions.preallocate} onChange={(v) => updateEngineOptions({ preallocate: v })} />
                <SwitchRow title={s.settingsBeautifyNames} checked={engineOptions.beautifyNames} onChange={(v) => updateEngineOptions({ beautifyNames: v })} />
                <SwitchRow title={s.settingsCatalogByType} checked={engineOptions.catalogByType} onChange={(v) => updateEngineOptions({ catalogByType: v })} />
              </section>
            </>
          )}

          {/* APPEARANCE & DISPLAY OPTIONS (unified listPrefs!) */}
          {settingsSection === 'appearance' && (
            <>
              <section className="rounded-2xl border border-outline-variant/60 bg-surface-card px-4 py-3 divide-y divide-outline-variant/40">
                <h2 className="text-xs font-semibold text-primary pb-2">{s.settingsGroupInterface}</h2>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-sm font-medium">{s.settingsLanguage}</span>
                  <select
                    value={settings.language}
                    onChange={(e) => updateSettings({ language: e.target.value as 'system' | 'ar' | 'en' })}
                    className="rounded-xl border border-outline-variant bg-surface-container px-2.5 py-1.5 text-xs"
                  >
                    <option value="system">{s.langSystem}</option>
                    <option value="ar">{s.langAr}</option>
                    <option value="en">{s.langEn}</option>
                  </select>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-sm font-medium">{s.settingsTheme}</span>
                  <select
                    value={settings.theme}
                    onChange={(e) => updateSettings({ theme: e.target.value as 'system' | 'light' | 'dark' })}
                    className="rounded-xl border border-outline-variant bg-surface-container px-2.5 py-1.5 text-xs"
                  >
                    <option value="system">{s.themeSystem}</option>
                    <option value="light">{s.themeLight}</option>
                    <option value="dark">{s.themeDark}</option>
                  </select>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-sm font-medium">{s.settingsNumerals}</span>
                  <select
                    value={engineOptions.numerals}
                    onChange={(e) => updateEngineOptions({ numerals: e.target.value as 'latin' | 'arabic' })}
                    className="rounded-xl border border-outline-variant bg-surface-container px-2.5 py-1.5 text-xs"
                  >
                    <option value="latin">{s.numeralsLatin}</option>
                    <option value="arabic">{s.numeralsArabic}</option>
                  </select>
                </div>
              </section>

              <section className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-3">
                <h2 className="text-xs font-semibold text-primary">{s.quickTitle}</h2>
                <SpeedGraph samples={speedHistory} speedInBits={listPrefs.speedInBits} units={listPrefs.sizeUnits} arabicDigits={arabicDigits} s={s} />
                <div className="divide-y divide-outline-variant/40">
                  <div className="pb-2">
                    <div className="text-xs font-semibold text-on-surface-variant mb-1">{s.quickCard}</div>
                    <SwitchRow title={s.cardSpeed} checked={listPrefs.showSpeed} onChange={(v) => updateListPrefs({ showSpeed: v })} />
                    <SwitchRow title={s.cardEta} checked={listPrefs.showEta} onChange={(v) => updateListPrefs({ showEta: v })} />
                    <SwitchRow title={s.cardBadges} checked={listPrefs.showBadges} onChange={(v) => updateListPrefs({ showBadges: v })} />
                    <SwitchRow title={s.cardSegments} checked={listPrefs.showSegments} onChange={(v) => updateListPrefs({ showSegments: v })} />
                    <SwitchRow title={s.cardStats} checked={listPrefs.showStats} onChange={(v) => updateListPrefs({ showStats: v })} />
                  </div>
                  <div className="py-2">
                    <div className="text-xs font-semibold text-on-surface-variant mb-1">{s.quickUnits}</div>
                    <SwitchRow title={s.unitsAverage} checked={listPrefs.averageSpeed} onChange={(v) => updateListPrefs({ averageSpeed: v })} />
                    <SwitchRow title={s.unitsBits} checked={listPrefs.speedInBits} onChange={(v) => updateListPrefs({ speedInBits: v })} />
                    <div className="flex items-center justify-between gap-3 py-2.5">
                      <span className="text-sm font-medium">{s.detailsSize}</span>
                      <select
                        value={listPrefs.sizeUnits}
                        onChange={(e) => updateListPrefs({ sizeUnits: e.target.value as 'binary' | 'iec' | 'decimal' })}
                        className="rounded-xl border border-outline-variant bg-surface-container px-2.5 py-1.5 text-xs"
                      >
                        <option value="binary">KB / MB (1024)</option>
                        <option value="iec">KiB / MiB (IEC)</option>
                        <option value="decimal">kB / MB (1000)</option>
                      </select>
                    </div>
                  </div>
                  <div className="pt-2">
                    <div className="text-xs font-semibold text-on-surface-variant mb-1">{s.quickBars}</div>
                    <SwitchRow title={s.barsFab} checked={listPrefs.showFab} onChange={(v) => updateListPrefs({ showFab: v })} />
                    <SwitchRow title={s.barsButtons} checked={listPrefs.showHeaderButtons} onChange={(v) => updateListPrefs({ showHeaderButtons: v })} />
                  </div>
                </div>
              </section>
            </>
          )}

          {/* NETWORK & PROXIES */}
          {settingsSection === 'network' && (
            <>
              <section className="rounded-2xl border border-outline-variant/60 bg-surface-card px-4 py-3 space-y-2 divide-y divide-outline-variant/40">
                <div className="flex items-center justify-between gap-2 pb-1">
                  <h2 className="text-xs font-semibold text-primary">{s.settingsGroupNetwork}</h2>
                  <span className="rounded-full bg-warning-container px-2 py-0.5 text-[10px] font-semibold text-on-warning-container">
                    {isRtl ? 'معاينة / Android فقط' : 'Planned / Native Only'}
                  </span>
                </div>
                <p className="py-1.5 text-[11px] text-on-surface-variant">
                  {isRtl
                    ? 'المتصفح لا يدعم SOCKS5 أو فرض Wi-Fi خاماً لتنزيلات الويب؛ تُحفظ هذه القواعد للتكوين والتطبيق الأصلي.'
                    : 'Web browsers cannot open raw SOCKS5 TCP sockets or force Wi-Fi routing; these rules are stored for config export and the native app.'}
                </p>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-sm font-medium">{s.settingsNetworkRule}</span>
                  <select
                    value={settings.networkRule}
                    onChange={(e) => updateSettings({ networkRule: e.target.value as NetworkRule })}
                    className="rounded-xl border border-outline-variant bg-surface-container px-2.5 py-1.5 text-xs"
                  >
                    <option value={NetworkRule.ANY}>{ruleLabelOf(NetworkRule.ANY, s)}</option>
                    <option value={NetworkRule.WIFI_ONLY}>{ruleLabelOf(NetworkRule.WIFI_ONLY, s)}</option>
                    <option value={NetworkRule.UNMETERED_ONLY}>{ruleLabelOf(NetworkRule.UNMETERED_ONLY, s)}</option>
                  </select>
                </div>
                <div className="py-2.5 space-y-1.5">
                  <div className="text-sm font-medium">{s.settingsProxy}</div>
                  <input
                    dir="ltr"
                    value={proxyDraft}
                    onChange={(e) => {
                      const val = e.target.value;
                      setProxyDraft(val);
                      if (!val.trim() || proxyValid(val)) {
                        updateSettings({ proxy: val.trim() || null });
                      }
                    }}
                    placeholder={s.settingsProxyHint}
                    className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-xs font-mono"
                  />
                  <p className={`text-[11px] ${proxyBad ? 'text-error' : 'text-on-surface-variant'}`}>
                    {proxyBad ? s.settingsProxyInvalid : s.settingsProxyNote}
                  </p>
                </div>
              </section>

              <section className="rounded-2xl border border-outline-variant/60 bg-surface-card px-4 py-3 divide-y divide-outline-variant/40">
                <h2 className="text-xs font-semibold text-primary pb-2">{s.settingsGroupSchedule}</h2>
                <div className="py-2.5 space-y-1.5">
                  <div className="text-sm font-medium">{s.settingsWindow}</div>
                  <input
                    dir="ltr"
                    value={windowDraft}
                    onChange={(e) => {
                      setWindowDraft(e.target.value);
                      if (!e.target.value.trim() || windowValid(e.target.value)) {
                        updateSettings({ dailyWindow: e.target.value.trim() || null });
                      }
                    }}
                    placeholder={s.settingsWindowOff}
                    className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-xs font-mono"
                  />
                  <p className={`text-[11px] ${winBad ? 'text-error' : 'text-on-surface-variant'}`}>
                    {winBad ? s.settingsWindowInvalid : s.settingsWindowNote}
                  </p>
                </div>
                <div className="py-2.5 space-y-1.5">
                  <div className="text-sm font-medium">{s.settingsHostRules}</div>
                  <textarea
                    dir="ltr"
                    rows={2}
                    value={hostRulesDraft}
                    onChange={(e) => {
                      setHostRulesDraft(e.target.value);
                      const parsed = parseHostRules(e.target.value);
                      if (parsed) updateSettings({ hostRules: parsed });
                    }}
                    placeholder="example.com = 2"
                    className="w-full rounded-xl border border-outline-variant bg-surface-container p-2.5 text-xs font-mono"
                  />
                  <p className="text-[11px] text-on-surface-variant">{s.settingsHostRulesNote}</p>
                </div>
                <div className="py-2.5 space-y-1.5">
                  <div className="text-sm font-medium">{s.settingsProxies}</div>
                  <textarea
                    dir="ltr"
                    rows={2}
                    value={proxiesDraft}
                    onChange={(e) => {
                      setProxiesDraft(e.target.value);
                      const parsed = parseProxies(e.target.value);
                      if (parsed) updateSettings({ proxies: parsed });
                    }}
                    placeholder="home = socks5://127.0.0.1:1080"
                    className="w-full rounded-xl border border-outline-variant bg-surface-container p-2.5 text-xs font-mono"
                  />
                  <p className="text-[11px] text-on-surface-variant">{s.settingsProxiesNote}</p>
                </div>
              </section>
            </>
          )}

          {/* BROWSER & PRIVACY (single source of truth!) */}
          {settingsSection === 'browser' && (
            <>
              <section className="rounded-2xl border border-outline-variant/60 bg-surface-card px-4 py-3 divide-y divide-outline-variant/40">
                <h2 className="text-xs font-semibold text-primary pb-2">{s.browserSettings}</h2>
                <SwitchRow title={s.browserBottomBar} checked={browserSettings.bottomAddressBar} onChange={(v) => updateBrowserSettings({ bottomAddressBar: v })} />
                <SwitchRow title={s.browserCaptureMedia} checked={browserSettings.captureMedia} onChange={(v) => updateBrowserSettings({ captureMedia: v })} />
                <SwitchRow title="JavaScript" checked={browserSettings.javascript} onChange={(v) => updateBrowserSettings({ javascript: v })} />
                <SwitchRow title={s.browserBlockImages} checked={browserSettings.blockImages} onChange={(v) => updateBrowserSettings({ blockImages: v })} />
                <SwitchRow title={s.browserPopupBlocker} checked={browserSettings.popupBlocker} onChange={(v) => updateBrowserSettings({ popupBlocker: v })} />
                <SwitchRow title={s.browserSaveHistory} checked={browserSettings.historyEnabled} onChange={(v) => updateBrowserSettings({ historyEnabled: v })} />
                <SwitchRow
                  title={isRtl ? 'تذكّر التبويبات المفتوحة' : 'Remember open tabs'}
                  checked={browserSettings.rememberTabs}
                  onChange={(v) => updateBrowserSettings({ rememberTabs: v })}
                />
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-sm font-medium">{s.browserSearchEngine}</span>
                  <select
                    value={browserSettings.searchEngine}
                    onChange={(e) => updateBrowserSettings({ searchEngine: e.target.value as 'DUCKDUCKGO' | 'GOOGLE' | 'STARTPAGE' | 'BRAVE' })}
                    className="rounded-xl border border-outline-variant bg-surface-container px-2.5 py-1.5 text-xs"
                  >
                    <option value="DUCKDUCKGO">DuckDuckGo</option>
                    <option value="STARTPAGE">Startpage</option>
                    <option value="BRAVE">Brave Search</option>
                    <option value="GOOGLE">Google</option>
                  </select>
                </div>
              </section>

              <section className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-semibold text-primary flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5" />
                    <span>{s.browserAdblock}</span>
                  </h2>
                  <button type="button" onClick={() => { refreshAdblockSources(); showToast(s.actionOk); }} className="rounded-lg border border-outline-variant px-2.5 py-1 text-[11px] font-medium hover:bg-surface-container cursor-pointer">
                    Update lists
                  </button>
                </div>
                <SwitchRow title={s.browserAdblock} checked={browserSettings.adblockEnabled} onChange={(v) => updateBrowserSettings({ adblockEnabled: v })} />
                <div className="text-xs text-on-surface-variant tabular-nums">
                  {fmt(s.browserBlockedTotal, formatNum(browserSettings.blockedTotal, arabicDigits))} · {fmt(s.browserRulesLoaded, formatNum(totalRules, arabicDigits))}
                </div>
                <p className="text-xs text-on-surface-variant leading-relaxed">{s.browserAdblockNote}</p>
                <div className="space-y-1.5">
                  {adblockSources.map((src) => (
                    <div key={src.id} className="rounded-xl border border-outline-variant/60 bg-surface-container/50 px-3 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{src.name}</div>
                        <div className="text-[11px] text-on-surface-variant tabular-nums">
                          {formatNum(src.hostCount, arabicDigits)} hosts {src.licence ? `· ${src.licence}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <input type="checkbox" checked={src.enabled} onChange={() => toggleAdblockSource(src.id)} className="w-4 h-4 accent-primary cursor-pointer" />
                        {!src.builtIn && (
                          <button type="button" onClick={() => removeAdblockSource(src.id)} className="p-1 text-on-surface-variant hover:text-error cursor-pointer">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <input value={newAdName} onChange={(e) => setNewAdName(e.target.value)} placeholder="List name" className="rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-xs flex-1" />
                  <input dir="ltr" value={newAdUrl} onChange={(e) => setNewAdUrl(e.target.value)} placeholder="https://.../hosts" className="rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-xs font-mono flex-1" />
                  <button
                    type="button"
                    onClick={() => {
                      if (newAdName.trim() && newAdUrl.startsWith('https://')) {
                        addAdblockSource(newAdName.trim(), newAdUrl.trim());
                        setNewAdName('');
                        setNewAdUrl('');
                      }
                    }}
                    className="rounded-xl bg-primary px-3.5 py-2 text-xs font-medium text-on-primary cursor-pointer shrink-0"
                  >
                    {s.actionSave}
                  </button>
                </div>
              </section>

              <section className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xs font-semibold text-primary">
                    {isRtl ? `النطاقات المحظورة عالمياً (${(browserSettings.blockedHosts ?? []).length})` : `Global Blocked Hosts (${(browserSettings.blockedHosts ?? []).length})`}
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      const added = enableBuiltinTrackers();
                      showToast(
                        isRtl
                          ? `تم تفعيل ${added} نطاق جديد من القائمة المدمجة (${BUILTIN_TRACKER_HOST_COUNT} إجمالاً).`
                          : `Added ${added} domain(s) from built-in tracker list (${BUILTIN_TRACKER_HOST_COUNT} total).`,
                      );
                    }}
                    className="rounded-lg border border-primary/40 bg-primary-container/50 px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-primary-container cursor-pointer"
                  >
                    {isRtl
                      ? `تفعيل قائمة المتعقّبات (${BUILTIN_TRACKER_HOST_COUNT})`
                      : `Enable tracker list (${BUILTIN_TRACKER_HOST_COUNT})`}
                  </button>
                </div>
                <p className="text-[11px] text-on-surface-variant">
                  {isRtl
                    ? `قائمة فعلية تُطبّق أثناء فحص المتصفح وX-Ray ومراقب الصفحات (${BUILTIN_TRACKER_HOST_COUNT} نطاقاً مدمجاً قابلاً للتفعيل).`
                    : `Real enforced list filtered out of live scans, X-Ray, and Page Watchers (${BUILTIN_TRACKER_HOST_COUNT} built-in domains available).`}
                </p>
                <div className="flex gap-2">
                  <input
                    dir="ltr"
                    value={newBlockedHost}
                    onChange={(e) => setNewBlockedHost(e.target.value)}
                    placeholder="ads.example.com"
                    className="flex-1 rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const clean = newBlockedHost.trim().toLowerCase().replace(/^www\./, '');
                      if (clean && !(browserSettings.blockedHosts ?? []).includes(clean)) {
                        toggleBlockedHost(clean);
                        setNewBlockedHost('');
                      }
                    }}
                    className="rounded-xl bg-primary px-3.5 py-2 text-xs font-medium text-on-primary cursor-pointer"
                  >
                    {s.xrayBlockHost}
                  </button>
                </div>
                {(browserSettings.blockedHosts ?? []).length === 0 ? (
                  <p className="text-xs text-on-surface-variant">{isRtl ? 'لا توجد نطاقات محظورة يدوياً.' : 'No manually blocked hosts yet.'}</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {(browserSettings.blockedHosts ?? []).map((host) => (
                      <span key={host} dir="ltr" className="inline-flex items-center gap-1.5 rounded-full border border-outline-variant bg-surface-container px-2.5 py-1 text-[11px] font-mono">
                        <span>{host}</span>
                        <button
                          type="button"
                          onClick={() => toggleBlockedHost(host)}
                          aria-label={`Remove ${host}`}
                          className="text-error hover:opacity-80 cursor-pointer"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-2.5">
                <h2 className="text-xs font-semibold text-primary">{s.browserSites}</h2>
                {sitePermissions.length === 0 ? (
                  <p className="text-xs text-on-surface-variant">{s.emptyFiltered}</p>
                ) : (
                  <div className="space-y-2">
                    {sitePermissions.map((sp) => (
                      <div key={sp.site} className="rounded-xl border border-outline-variant/60 bg-surface-container/40 p-3 space-y-1">
                        <div className="flex items-center justify-between">
                          <span dir="ltr" className="text-xs font-mono font-semibold">{sp.site}</span>
                          <button type="button" onClick={() => deleteSitePermission(sp.site)} className="text-xs text-error cursor-pointer">{s.actionDelete}</button>
                        </div>
                        <div className="grid grid-cols-2 gap-x-4 text-xs">
                          <SwitchRow title="JS" checked={sp.javascript} onChange={(v) => updateSitePermission(sp.site, { javascript: v })} />
                          <SwitchRow title="Images" checked={sp.images} onChange={(v) => updateSitePermission(sp.site, { images: v })} />
                          <SwitchRow title="Adblock" checked={sp.adblock} onChange={(v) => updateSitePermission(sp.site, { adblock: v })} />
                          <SwitchRow title="Desktop" checked={sp.desktopMode} onChange={(v) => updateSitePermission(sp.site, { desktopMode: v })} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}

          {/* COMPANION APP & SHARE BRIDGE */}
          {settingsSection === 'companion' && (
            <>
              <CompanionBridgePanel />
              <section className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-2.5 text-xs">
                <h2 className="font-semibold text-primary">
                  {isRtl ? 'ميزات تتطلب التطبيق المرافق الأصلي (Android / Desktop)' : 'Features Requiring the Native Companion App'}
                </h2>
                <p className="text-on-surface-variant leading-relaxed">
                  {isRtl
                    ? 'لأسباب أمنية في المتصفحات، لا تعمل هذه القدرات مباشرة داخل تطبيق الويب وتُنفّذ فقط في التطبيق المرافق الأصلي:'
                    : 'Due to browser sandbox limits, these capabilities are executed by the native companion app rather than the web proxy:'}
                </p>
                <ul className="list-disc space-y-1 ps-5 text-on-surface-variant">
                  <li>{isRtl ? 'اتصالات التورنت P2P المباشرة (DHT / uTP / PEX / Seeds).' : 'Direct P2P torrent swarming (DHT / uTP / PEX / seeding).'}</li>
                  <li>{isRtl ? 'تقسيم الملف الواحد على 1–16 اتصال TCP متوازي وملفات أكبر من حد البروكسي.' : 'Multi-connection TCP splitting (1–16 parts) and files beyond the web proxy cap.'}</li>
                  <li>{isRtl ? 'دمج المسارات الصوتية/الترجمات وتحويل TS→MP4 عبر FFmpeg.' : 'Remuxing HLS .ts to MP4 and muxing separate audio/subtitle tracks via FFmpeg.'}</li>
                  <li>{isRtl ? 'قواعد الواي-فاي/الشبكة غير المحدودة، ساعات الهدوء، وبروكسي SOCKS5.' : 'Wi-Fi/unmetered network rules, quiet hours, and SOCKS5 proxy routing.'}</li>
                </ul>
              </section>
            </>
          )}

          {/* TORRENT (single source of truth!) */}
          {settingsSection === 'torrent' && (
            <>
              <section className="rounded-2xl border border-outline-variant/60 bg-surface-card px-4 py-3 divide-y divide-outline-variant/40">
                <div className="flex items-center justify-between gap-2 pb-2">
                  <h2 className="text-xs font-semibold text-primary">{s.torrentSettingsTitle}</h2>
                  <span className="rounded-full bg-warning-container px-2 py-0.5 text-[10px] font-semibold text-on-warning-container">
                    {isRtl ? 'معاينة محاكاة / P2P غير مدعوم بالويب' : 'Metadata Real · P2P Native Only'}
                  </span>
                </div>
                <p className="py-2 text-[11px] text-on-surface-variant">
                  {isRtl
                    ? 'قراءة ملفات .torrent وتحليل bencode حقيقية؛ أما اتصالات DHT/uTP/P2P فتتطلب التطبيق الأصلي.'
                    : 'Reading .torrent files (bencode parser) is real; live DHT/uTP/P2P peer swarms require the native app.'}
                </p>
                <SwitchRow title={s.torrentEnabled} checked={torrentSettings.enabled} onChange={(v) => updateTorrentSettings({ enabled: v })} />
                <SwitchRow title={s.torrentSequential} checked={torrentSettings.sequentialByDefault} onChange={(v) => updateTorrentSettings({ sequentialByDefault: v })} />
                <SwitchRow title={s.torrentSeeding} checked={torrentSettings.seedingEnabled} onChange={(v) => updateTorrentSettings({ seedingEnabled: v })} />
                <SwitchRow title={s.torrentStopMetered} checked={torrentSettings.stopSeedingOnMeteredNetwork} onChange={(v) => updateTorrentSettings({ stopSeedingOnMeteredNetwork: v })} />
                <StepperRow
                  title={s.torrentRatioLimit}
                  value={Math.round((torrentSettings.seedRatioLimit ?? 0) * 10)}
                  min={0}
                  max={100}
                  step={5}
                  display={torrentSettings.seedRatioLimit != null ? torrentSettings.seedRatioLimit.toFixed(1) : s.settingsNoLimit}
                  onChange={(v) => updateTorrentSettings({ seedRatioLimit: v === 0 ? null : v / 10 })}
                />
                <StepperRow
                  title={s.torrentTimeLimit}
                  value={torrentSettings.seedTimeLimitMinutes ?? 0}
                  min={0}
                  max={600}
                  step={15}
                  display={torrentSettings.seedTimeLimitMinutes != null ? String(torrentSettings.seedTimeLimitMinutes) : s.settingsNoLimit}
                  onChange={(v) => updateTorrentSettings({ seedTimeLimitMinutes: v === 0 ? null : v })}
                />
                <div className="flex items-center justify-between py-2.5 gap-3">
                  <span className="text-sm font-medium">{s.settingsOnComplete}</span>
                  <select
                    value={torrentSettings.seedLimitAction}
                    onChange={(e) => updateTorrentSettings({ seedLimitAction: e.target.value as SeedLimitAction })}
                    className="rounded-xl border border-outline-variant bg-surface-container px-2.5 py-1.5 text-xs"
                  >
                    <option value={SeedLimitAction.STOP}>Stop</option>
                    <option value={SeedLimitAction.REMOVE}>Remove</option>
                    <option value={SeedLimitAction.REMOVE_WITH_DATA}>Remove + data</option>
                  </select>
                </div>
              </section>

              <section className="rounded-2xl border border-outline-variant/60 bg-surface-card px-4 py-3 divide-y divide-outline-variant/40">
                <h2 className="text-xs font-semibold text-primary pb-2">{s.settingsGroupNetwork}</h2>
                <SwitchRow title={s.torrentDht} checked={torrentSettings.dht} onChange={(v) => updateTorrentSettings({ dht: v })} />
                <SwitchRow title={s.torrentLsd} checked={torrentSettings.lsd} onChange={(v) => updateTorrentSettings({ lsd: v })} />
                <SwitchRow title={s.torrentPex} checked={torrentSettings.pex} onChange={(v) => updateTorrentSettings({ pex: v })} />
                <SwitchRow title={s.torrentUtp} checked={torrentSettings.utp} onChange={(v) => updateTorrentSettings({ utp: v })} />
                <SwitchRow title={s.torrentAnonymous} checked={torrentSettings.anonymousMode} onChange={(v) => updateTorrentSettings({ anonymousMode: v })} />
                <div className="flex items-center justify-between py-2.5 gap-3">
                  <span className="text-sm font-medium">{s.torrentEncryption}</span>
                  <select
                    value={torrentSettings.encryption}
                    onChange={(e) => updateTorrentSettings({ encryption: e.target.value as EncryptionMode })}
                    className="rounded-xl border border-outline-variant bg-surface-container px-2.5 py-1.5 text-xs"
                  >
                    <option value={EncryptionMode.PREFER}>Prefer</option>
                    <option value={EncryptionMode.REQUIRE}>Require</option>
                    <option value={EncryptionMode.DISABLE}>Disable</option>
                  </select>
                </div>
                <div className="flex items-center justify-between py-2.5 gap-3">
                  <span className="text-sm font-medium">{s.settingsNetworkRule}</span>
                  <select
                    value={torrentSettings.networkRule}
                    onChange={(e) => updateTorrentSettings({ networkRule: e.target.value as NetworkRule })}
                    className="rounded-xl border border-outline-variant bg-surface-container px-2.5 py-1.5 text-xs"
                  >
                    <option value={NetworkRule.ANY}>{ruleLabelOf(NetworkRule.ANY, s)}</option>
                    <option value={NetworkRule.WIFI_ONLY}>{ruleLabelOf(NetworkRule.WIFI_ONLY, s)}</option>
                    <option value={NetworkRule.UNMETERED_ONLY}>{ruleLabelOf(NetworkRule.UNMETERED_ONLY, s)}</option>
                  </select>
                </div>
              </section>
            </>
          )}

          {/* DATA & ABOUT */}
          {settingsSection === 'data' && (
            <>
              <section className="rounded-2xl border border-outline-variant/60 bg-surface-card px-4 py-3 space-y-2">
                <h2 className="text-xs font-semibold text-primary pb-1">{s.settingsGroupData}</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button type="button" onClick={() => fileRef.current?.click()} className="flex items-center gap-2 rounded-xl border border-outline-variant bg-surface-container px-3 py-2.5 text-xs font-medium hover:bg-surface-container-high cursor-pointer">
                    <Upload className="w-4 h-4 text-primary" />
                    <span>{s.settingsImport}</span>
                  </button>
                  <input ref={fileRef} type="file" accept=".txt,.csv,.json" onChange={handleImport} className="hidden" />
                  <button type="button" onClick={exportJson} className="flex items-center gap-2 rounded-xl border border-outline-variant bg-surface-container px-3 py-2.5 text-xs font-medium hover:bg-surface-container-high cursor-pointer">
                    <Download className="w-4 h-4 text-primary" />
                    <span>{s.settingsExportJson}</span>
                  </button>
                  <button type="button" onClick={exportLinks} className="flex items-center gap-2 rounded-xl border border-outline-variant bg-surface-container px-3 py-2.5 text-xs font-medium hover:bg-surface-container-high cursor-pointer">
                    <FileText className="w-4 h-4 text-on-surface-variant" />
                    <span>{s.settingsExportLinks}</span>
                  </button>
                  <button type="button" onClick={exportDiagnostics} className="flex items-center gap-2 rounded-xl border border-outline-variant bg-surface-container px-3 py-2.5 text-xs font-medium hover:bg-surface-container-high cursor-pointer">
                    <Info className="w-4 h-4 text-on-surface-variant" />
                    <span>{s.settingsDiagnostics}</span>
                  </button>
                </div>
                <div className={`rounded-xl border px-3 py-2 text-xs flex items-center justify-between gap-2 ${
                  storageWarning
                    ? 'border-error/50 bg-error-container/40 text-error'
                    : 'border-outline-variant/60 bg-surface-container/40 text-on-surface-variant'
                }`}>
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span>{isRtl ? `تخزين IndexedDB المستخدم (${persistedStorageBackend.toUpperCase()} للأجزاء):` : `IndexedDB state (${persistedStorageBackend.toUpperCase()} partials):`}</span>
                    <span dir="ltr" className="font-mono tabular-nums">
                      {(storageUsageBytes / 1024).toFixed(1)} KB
                    </span>
                  </span>
                  {storageWarning && (
                    <span className="font-semibold">{isRtl ? 'مرتفع!' : 'High!'}</span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={openAuthVault}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-primary/40 bg-primary-container/40 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary-container cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>
                      {isRtl
                        ? `خزنة المصادقة المؤقتة (${vaultHosts.length})`
                        : `Session Auth Vault (${vaultHosts.length})`}
                    </span>
                  </button>
                  <button type="button" onClick={resetDemoData} className="text-xs text-error hover:underline cursor-pointer">
                    {isRtl ? 'مسح كل البيانات (بداية نظيفة)' : 'Clear workspace data'}
                  </button>
                </div>
              </section>

              {/* Firebase Cloud Sync & Cross-Device Handoff */}
              <CloudSyncPanel />

              {/* Verified Hash Catalog */}
              <section className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-2.5">
                <h2 className="text-xs font-semibold text-primary">
                  {isRtl ? `سجل البصمات المتحقَّق منها (${verifiedHashes.length})` : `Verified Hash Catalog (${verifiedHashes.length})`}
                </h2>
                <p className="text-[11px] text-on-surface-variant">
                  {isRtl
                    ? 'يُحتفظ بالبصمات في IndexedDB لكشف الملفات المكررة تلقائياً حتى بعد حذفها من القائمة.'
                    : 'Stored persistently in IndexedDB to detect duplicate downloads across sessions even after clearing the queue.'}
                </p>
                {verifiedHashes.length === 0 ? (
                  <p className="text-xs text-on-surface-variant">
                    {isRtl ? 'لم يتم التحقق من أي ملف ببصمة بعد.' : 'No verified file hashes recorded yet.'}
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {verifiedHashes.map((h) => (
                      <div key={h.key} className="flex items-center justify-between gap-2 rounded-xl border border-outline-variant/60 bg-surface-container/40 px-3 py-2 text-xs">
                        <div className="min-w-0">
                          <div className="truncate font-medium">{h.fileName}</div>
                          <div dir="ltr" className="truncate font-mono text-[10px] text-on-surface-variant">
                            {h.algo.toUpperCase()}: {h.hex.slice(0, 20)}…
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeVerifiedHashEntry(h.key)}
                          className="p-1 text-on-surface-variant hover:text-error cursor-pointer"
                          aria-label={s.actionDelete}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Isolated Sandbox */}
              <section className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-2">
                <h2 className="text-xs font-semibold text-warning">
                  {isRtl ? 'بيئة تجريبية معزولة (Sandbox)' : 'Isolated Sandbox Playground'}
                </h2>
                <p className="text-[11px] text-on-surface-variant">
                  {isRtl
                    ? 'اختبر واجهة القوائم والتفاصيل بعناصر تجريبية وهمية معزولة تماماً عن المحرك الحقيقي.'
                    : 'Preview list and details UI with synthetic sample fixtures isolated from the real download engine.'}
                </p>
                <button
                  type="button"
                  onClick={loadSamplePlayground}
                  className="rounded-xl border border-outline-variant bg-surface-container px-3 py-1.5 text-xs font-medium hover:bg-surface-container-high cursor-pointer"
                >
                  {isRtl ? 'تحميل بيانات تجريبية للمعاينة' : 'Load sample playground'}
                </button>
              </section>

              {/* PWA & Companion Browser Extension */}
              <section className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-3">
                <h2 className="text-xs font-semibold text-primary">
                  {isRtl ? 'التثبيت والإضافة للمتصفح' : 'App Install & Browser Extension'}
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <PWAInstallButton />
                  <button
                    type="button"
                    onClick={() => {
                      void downloadCompanionExtensionZip(window.location.origin).then((res) => {
                        showToast(
                          isRtl
                            ? `تم تنزيل إضافة المتصفح (${res.fileName})`
                            : `Downloaded companion extension (${res.fileName})`,
                        );
                      });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-outline-variant bg-surface-container px-3.5 py-2 text-xs font-medium hover:bg-surface-container-high cursor-pointer"
                  >
                    <Puzzle className="w-4 h-4 text-primary" />
                    <span>{isRtl ? 'تنزيل إضافة "إرسال إلى PowerFast" (.zip)' : 'Download "Send to PowerFast" Extension (.zip)'}</span>
                  </button>
                </div>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  {isRtl
                    ? 'يدعم التطبيق التثبيت كـ PWA مع هدف المشاركة (Share Target). فك ضغط الإضافة وحمّلها في Chrome/Edge عبر Developer Mode → Load unpacked.'
                    : 'Supports installing as a PWA with Share Target. Unzip the companion extension and load it in Chrome/Edge via Developer Mode → Load unpacked.'}
                </p>
              </section>

              {/* Trash & Restore */}
              <section className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-semibold text-primary">
                    {isRtl ? `سلة المحذوفات (${trashedDownloads.length})` : `Trash (${trashedDownloads.length})`}
                  </h2>
                  {trashedDownloads.length > 0 && (
                    <button
                      type="button"
                      onClick={emptyTrash}
                      className="text-xs text-error hover:underline cursor-pointer"
                    >
                      {isRtl ? 'إفراغ السلة' : 'Empty trash'}
                    </button>
                  )}
                </div>
                {trashedDownloads.length === 0 ? (
                  <p className="text-xs text-on-surface-variant">
                    {isRtl ? 'لا توجد عناصر محذوفة.' : 'No deleted downloads in Trash.'}
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {trashedDownloads.map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-2 rounded-xl border border-outline-variant/60 bg-surface-container/40 px-3 py-2 text-xs">
                        <span className="truncate font-medium">{item.fileName}</span>
                        <button
                          type="button"
                          onClick={() => restoreDownloadFromTrash(item.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-outline-variant bg-surface-card px-2 py-1 text-[11px] font-medium hover:bg-surface-container shrink-0 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>{isRtl ? 'استعادة' : 'Restore'}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-outline-variant/60 bg-surface-card p-5 space-y-3">
                <div className="text-lg font-bold text-primary">PowerFast Downloader</div>
                <div className="text-xs text-on-surface-variant tabular-nums">{s.settingsVersion}: 0.4.0-r1a.3 (Web)</div>
                <p className="text-sm text-on-surface-variant leading-relaxed">{s.aboutBody}</p>
                <button
                  type="button"
                  onClick={() => showToast(fmt(s.updateUpToDate, '0.4.0-r1a.3'))}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-outline-variant px-3.5 py-2 text-xs font-medium hover:bg-surface-container cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{s.updateCheck}</span>
                </button>
                <div className="pt-2 border-t border-outline-variant/50 space-y-2 text-xs">
                  <div className="font-semibold text-on-surface-variant">
                    {isRtl ? 'الاستخدام المقبول وحدود الخادم الحية' : 'Acceptable Use & Live Proxy Limits'}
                  </div>
                  <p className="text-on-surface-variant leading-relaxed">
                    {isRtl
                      ? 'يدعم البروكسي تنزيل الملفات العامة والمصرح لك بها فقط، مع فرض حدود معدل الطلبات وحجم الملفات للحفاظ على استقرار الخدمة.'
                      : 'This web proxy serves public and authorized downloads only, with active rate limits, concurrency caps, and daily IP budgets.'}
                  </p>
                  {serverStatus && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 rounded-xl border border-outline-variant/60 bg-surface-container/40 p-2.5 font-mono text-[11px]" dir="ltr">
                      <div>Max file: {Math.round(serverStatus.maxDownloadBytes / (1024 * 1024))} MiB</div>
                      <div>Daily IP budget: {(serverStatus.remainingIpBudgetBytes / (1024 * 1024)).toFixed(0)} / {(serverStatus.dailyIpBudgetBytes / (1024 * 1024)).toFixed(0)} MiB</div>
                      <div>Concurrency: {serverStatus.concurrency.globalActive}/{serverStatus.concurrency.maxGlobal} (IP {serverStatus.concurrency.maxPerIp}, host {serverStatus.concurrency.maxPerHost})</div>
                      <div>JS Render: {serverStatus.jsRenderAvailable ? 'Enabled' : 'Not configured (static HTML + bookmarklet)'}</div>
                    </div>
                  )}
                  <a
                    href="/robots.txt"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block text-primary hover:underline font-mono text-[11px]"
                    dir="ltr"
                  >
                    /robots.txt
                  </a>
                </div>
                <div className="pt-2 border-t border-outline-variant/50 divide-y divide-outline-variant/40">
                  <div className="text-xs font-semibold text-on-surface-variant pb-2">{s.aboutOpenSource}</div>
                  {OPEN_SOURCE_COMPONENTS.map((c) => (
                    <ValueRow key={c.name} title={c.name} value={c.licence} />
                  ))}
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
