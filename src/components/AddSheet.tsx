import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  ExternalLink,
  ListPlus,
  Loader2,
  Radio,
  Upload,
} from 'lucide-react';
import { ConflictPolicy, NetworkRule, ProbeResult } from '../types/models';
import { checksumExpectedLength, isHttpUrl, isMagnetUrl, isStreamUrl, isValidChecksum } from '../logic/format';
import { normalizeChecksumForMatch, parseChecksumSidecar } from '../logic/templatesAndHash';
import { usePowerFast } from '../store/usePowerFastStore';
import { formatItemBytes, Modal, ruleLabelOf, SwitchRow } from './Common';
import { fmt } from '../i18n/strings';

export function AddSheet() {
  const {
    s,
    isRtl,
    arabicDigits,
    freeSpaceBytes,
    downloads,
    settings,
    engineOptions,
    listPrefs,
    addModalOpen,
    addModalUrl,
    addModalPageUrl,
    addModalSuggestedName,
    closeAddModal,
    probe,
    addDownload,
    openStreamPicker,
    openTorrentAdd,
    setBatchModalOpen,
    openInBrowser,
    openDownloadDetails,
    setSelectedDownloadId,
    updateSettings,
    showToast,
    verifiedHashes,
    openAuthVault,
    vaultHosts,
  } = usePowerFast();

  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [keepOriginal, setKeepOriginal] = useState(true);
  const [folder, setFolder] = useState('');
  const [rule, setRule] = useState<NetworkRule>(settings.networkRule);
  const [startPaused, setStartPaused] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [connections, setConnections] = useState(settings.defaultConnections);
  const [speedLimitKb, setSpeedLimitKb] = useState('');
  const [referer, setReferer] = useState('');
  const [cookie, setCookie] = useState('');
  const [userAgent, setUserAgent] = useState('');
  const [checksumAlgo, setChecksumAlgo] = useState('sha256');
  const [checksumValue, setChecksumValue] = useState('');
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [scheduleValue, setScheduleValue] = useState('');
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState('');
  const [probing, setProbing] = useState(false);
  const [probeRes, setProbeRes] = useState<ProbeResult | null>(null);
  const [duplicateId, setDuplicateId] = useState<number | null>(null);
  const checksumFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (addModalOpen) {
      setUrl(addModalUrl ?? '');
      setName(addModalSuggestedName ?? '');
      setKeepOriginal(!addModalSuggestedName);
      setFolder(engineOptions.defaultFolder);
      setRule(settings.networkRule);
      setStartPaused(false);
      setAdvancedOpen(false);
      setConnections(settings.defaultConnections);
      setSpeedLimitKb('');
      setReferer('');
      setCookie('');
      setUserAgent('');
      setChecksumAlgo('sha256');
      setChecksumValue('');
      setScheduleEnabled(false);
      setScheduleValue('');
      setRemember(false);
      setError('');
      setProbeRes(null);
      setDuplicateId(null);
    }
  }, [addModalOpen, addModalUrl, addModalSuggestedName, engineOptions.defaultFolder, settings.defaultConnections, settings.networkRule]);

  useEffect(() => {
    if (!addModalOpen) return;
    const trimmed = url.trim();
    if (!isHttpUrl(trimmed) || isStreamUrl(trimmed)) {
      setProbeRes(null);
      setProbing(false);
      return;
    }
    let cancelled = false;
    setProbing(true);
    const t = window.setTimeout(() => {
      probe(trimmed).then((res) => {
        if (cancelled) return;
        setProbeRes(res);
        setProbing(false);
        if (keepOriginal && res.fileName) setName(res.fileName);
      });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [url, addModalOpen, probe, keepOriginal]);

  const handlePaste = async () => {
    if (navigator.clipboard?.readText) {
      try {
        const text = await navigator.clipboard.readText();
        if (text) setUrl(text.trim());
      } catch {
        // ignore clipboard permission errors
      }
    }
  };

  const trimmed = url.trim();
  const isMag = isMagnetUrl(trimmed);
  const isStr = isStreamUrl(trimmed);
  const isHtml = probeRes?.mimeType?.includes('text/html');
  const isFixture = (() => {
    try {
      const host = new URL(trimmed).hostname.toLowerCase();
      return host === 'example.org' || host.endsWith('.example.org');
    } catch {
      return false;
    }
  })();
  const engineMode = settings.engineMode ?? 'auto';
  const overProxyCap = probeRes?.totalBytes != null && probeRes.totalBytes > 100 * 1024 * 1024;
  const blockedOrChallenge = probeRes?.supportStatus === 'CHALLENGE' || probeRes?.supportStatus === 'BLOCKED';
  const willUseSimulation = engineMode === 'simulation' || (engineMode === 'auto' && isFixture);
  const algoKey = checksumAlgo.toUpperCase() as 'MD5' | 'SHA1' | 'SHA256' | 'SHA512';
  const checksumBad = checksumValue.trim().length > 0 && !isValidChecksum(algoKey, checksumValue);

  const handleChecksumChange = (val: string) => {
    setChecksumValue(val);
    const cleaned = val.trim().toLowerCase().replace(/^(md5|sha1|sha256|sha512):/, '');
    if (/^[0-9a-f]{32}$/.test(cleaned)) setChecksumAlgo('md5');
    else if (/^[0-9a-f]{40}$/.test(cleaned)) setChecksumAlgo('sha1');
    else if (/^[0-9a-f]{64}$/.test(cleaned)) setChecksumAlgo('sha256');
    else if (/^[0-9a-f]{128}$/.test(cleaned)) setChecksumAlgo('sha512');
  };

  const duplicateByHash = useMemo(() => {
    const norm = normalizeChecksumForMatch(checksumValue);
    if (!norm || norm.length < 32) return null;
    const live = downloads.find((d) => normalizeChecksumForMatch(d.checksum) === norm);
    if (live) return { fileName: live.fileName, id: live.id, fromCatalog: false };
    const archived = verifiedHashes.find((h) => h.hex.toLowerCase() === norm.toLowerCase());
    if (archived) return { fileName: archived.fileName, id: null, fromCatalog: true };
    return null;
  }, [checksumValue, downloads, verifiedHashes]);

  const handleSidecarFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      const entries = parseChecksumSidecar(String(reader.result ?? ''));
      if (entries.length === 0) {
        showToast(isRtl ? 'لم يتم العثور على بصمة صالحة في الملف' : 'No valid checksum found in file');
        return;
      }
      const targetName = (name.trim() || probeRes?.fileName || '').toLowerCase();
      const matched = targetName
        ? entries.find((en) => en.fileName && targetName.includes(en.fileName.toLowerCase())) ?? entries[0]
        : entries[0];
      setChecksumAlgo(matched.algo.toLowerCase());
      setChecksumValue(matched.hash);
      showToast(
        isRtl
          ? `تم استيراد بصمة ${matched.algo}${matched.fileName ? ` لـ ${matched.fileName}` : ''}`
          : `Imported ${matched.algo} checksum${matched.fileName ? ` for ${matched.fileName}` : ''}`,
      );
    };
    reader.readAsText(f);
    e.target.value = '';
  };

  const submit = (onDuplicate?: ConflictPolicy) => {
    setError('');
    if (isMag) {
      closeAddModal();
      openTorrentAdd({ magnet: trimmed });
      return;
    }
    if (isStr) {
      closeAddModal();
      openStreamPicker(trimmed);
      return;
    }
    if (!isHttpUrl(trimmed)) {
      setError(s.addUrlInvalid);
      return;
    }
    if (checksumBad) {
      setError(s.addChecksumInvalid);
      return;
    }

    const headers: Record<string, string> = {};
    if (referer.trim()) headers.Referer = referer.trim();
    if (cookie.trim()) headers.Cookie = cookie.trim();
    if (userAgent.trim()) headers['User-Agent'] = userAgent.trim();

    const parsedLimit = speedLimitKb.trim() ? Math.max(0, Number(speedLimitKb) * 1024) : null;
    const schedMillis = scheduleEnabled && scheduleValue ? new Date(scheduleValue).getTime() : null;

    if (remember) {
      updateSettings({ defaultConnections: connections, networkRule: rule });
    }

    const res = addDownload({
      url: trimmed,
      fileName: keepOriginal ? probeRes?.fileName || null : name.trim() || null,
      headers,
      connections,
      networkRule: rule,
      startPaused,
      scheduledAtMillis: schedMillis && Number.isFinite(schedMillis) ? schedMillis : null,
      checksum: checksumValue.trim() ? `${checksumAlgo}:${checksumValue.trim()}` : null,
      speedLimitBytesPerSecond: parsedLimit && Number.isFinite(parsedLimit) ? parsedLimit : null,
      folder: folder.trim() || null,
      pageUrl: addModalPageUrl,
      onDuplicate: onDuplicate ?? settings.duplicatePolicy,
      totalBytes: probeRes ? probeRes.totalBytes : undefined,
      mimeType: probeRes ? probeRes.mimeType : undefined,
      resumable: probeRes ? probeRes.resumable : undefined,
    });

    if (res.duplicateOf != null) {
      setDuplicateId(res.duplicateOf);
      return;
    }
    if (!res.ok) {
      setError(res.error ?? s.addUrlInvalid);
      return;
    }
    const addedId = res.id;
    showToast(
      fmt(s.addAdded, (keepOriginal ? probeRes?.fileName : name) || trimmed),
      addedId != null ? s.viewDetailsAction : undefined,
      addedId != null ? () => openDownloadDetails(addedId) : undefined,
    );
    closeAddModal();
  };

  return (
    <>
      <Modal
        open={addModalOpen}
        onClose={closeAddModal}
        title={s.addTitle}
        maxWidth="max-w-xl"
        footer={
          <div className="flex w-full items-center justify-between gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => {
                closeAddModal();
                setBatchModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-primary hover:bg-primary-container/50 cursor-pointer"
            >
              <ListPlus className="w-4 h-4" />
              <span>{s.addBatchEntry}</span>
            </button>
            <div className="flex items-center gap-2">
              <button type="button" onClick={closeAddModal} className="rounded-xl px-4 py-2 text-sm font-medium hover:bg-surface-container cursor-pointer">
                {s.actionCancel}
              </button>
              <button
                type="button"
                onClick={() => submit()}
                className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:opacity-90 cursor-pointer"
              >
                {isStr ? s.streamQualityPicker : isMag ? s.actionAddTorrent : startPaused ? s.addConfirmPaused : s.addConfirm}
              </button>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          {/* URL field */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-on-surface-variant">{s.addUrlLabel}</label>
            <div className="flex gap-2">
              <input
                autoFocus
                dir="ltr"
                value={url}
                onChange={(e) => { setUrl(e.target.value); setError(''); }}
                placeholder={s.addUrlHint}
                className="flex-1 rounded-xl border border-outline-variant bg-surface-container px-3 py-2.5 text-sm font-mono outline-none focus:border-primary"
              />
              <button
                type="button"
                onClick={handlePaste}
                title={s.addPaste}
                className="rounded-xl border border-outline-variant bg-surface-container px-3 py-2 hover:bg-surface-container-high cursor-pointer shrink-0"
              >
                <ClipboardPaste className="w-4 h-4 text-on-surface-variant" />
              </button>
            </div>
            {error && <p className="text-xs text-error">{error}</p>}
            {isStr && (
              <div className="flex items-center gap-2 rounded-xl bg-primary-container/60 px-3 py-2 text-xs text-primary">
                <Radio className="w-4 h-4 shrink-0" />
                <span>{s.streamQualityPicker} — {s.addConfirm}</span>
              </div>
            )}
          </div>

          {/* Before it starts probe card */}
          {(probing || probeRes) && !isMag && !isStr && (
            <div className="rounded-xl border border-outline-variant/60 bg-surface-container/60 p-3.5 space-y-2">
              <div className="text-xs font-semibold text-on-surface-variant">{s.addBeforeStart}</div>
              {probing ? (
                <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{s.addProbing}</span>
                </div>
              ) : probeRes ? (
                <div className="space-y-1.5 text-xs">
                  {/* Auto-switch mode indicator */}
                  {!isHtml && !blockedOrChallenge && !overProxyCap && (
                    <div
                      className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${
                        willUseSimulation
                          ? 'bg-surface-card border border-outline-variant/60 text-on-surface-variant'
                          : 'bg-success-container/70 text-success'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {willUseSimulation
                          ? engineMode === 'simulation'
                            ? s.autoSwitchSim
                            : s.autoSwitchSimPreview
                          : s.autoSwitchReal}
                      </span>
                    </div>
                  )}
                  {blockedOrChallenge && (
                    <div className="flex items-start gap-2 rounded-lg bg-error-container/70 p-2.5 text-error">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{s.autoSwitchBlocked}{probeRes.error ? ` (${probeRes.error})` : ''}</span>
                    </div>
                  )}
                  {overProxyCap && !willUseSimulation && (
                    <div className="flex items-start gap-2 rounded-lg bg-warning-container/70 p-2.5 text-on-surface">
                      <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
                      <span>{s.autoSwitchOverCap}</span>
                    </div>
                  )}
                  {isHtml && (
                    <div className="flex flex-col gap-2 rounded-lg bg-warning-container/70 p-2.5 text-on-surface">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
                        <span>{s.addHtmlNote}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          closeAddModal();
                          openInBrowser(trimmed);
                        }}
                        className="self-start inline-flex items-center gap-1 rounded-lg border border-outline-variant bg-surface-card px-2.5 py-1 text-xs font-medium cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{s.addOpenInBrowser}</span>
                      </button>
                    </div>
                  )}
                  <div className="flex items-center justify-between tabular-nums">
                    <span className="text-on-surface-variant">{s.addSize}</span>
                    <span className="font-medium">
                      {probeRes.totalBytes != null
                        ? `${formatItemBytes(probeRes.totalBytes, listPrefs.sizeUnits, arabicDigits)} · ${s.addSizeVerified}`
                        : s.addSizeUnknown}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {probeRes.resumable ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-success shrink-0" />
                        <span className="text-success font-medium">{s.addResumableYes}</span>
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="w-3.5 h-3.5 text-warning shrink-0" />
                        <span className="text-warning">{s.addResumeWarning}</span>
                      </>
                    )}
                  </div>
                  {freeSpaceBytes != null && (
                    <div className="text-on-surface-variant tabular-nums">
                      {fmt(s.addFreeSpace, formatItemBytes(freeSpaceBytes, listPrefs.sizeUnits, arabicDigits))}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          )}

          {!isMag && !isStr && (
            <>
              {/* Name & Folder */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-on-surface-variant">{s.addNameLabel}</label>
                    <label className="flex items-center gap-1 text-[11px] text-on-surface-variant cursor-pointer">
                      <input type="checkbox" checked={keepOriginal} onChange={(e) => setKeepOriginal(e.target.checked)} className="accent-primary" />
                      <span>{s.addKeepOriginal}</span>
                    </label>
                  </div>
                  <input
                    value={name}
                    disabled={keepOriginal}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={probeRes?.fileName || 'file.zip'}
                    className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-sm outline-none focus:border-primary disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-on-surface-variant mb-1">{s.addFolderLabel}</label>
                  <input
                    list="pf-add-folders"
                    value={folder}
                    onChange={(e) => setFolder(e.target.value)}
                    placeholder={settings.destinationLabel}
                    className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-sm outline-none focus:border-primary"
                  />
                  <datalist id="pf-add-folders">
                    {engineOptions.recentFolders.map((f) => <option key={f} value={f} />)}
                  </datalist>
                </div>
              </div>

              {/* Network rule chips */}
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-on-surface-variant">{s.addNetworkRule}</label>
                <div className="flex flex-wrap gap-2">
                  {[NetworkRule.ANY, NetworkRule.WIFI_ONLY, NetworkRule.UNMETERED_ONLY].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRule(r)}
                      className={`rounded-full border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                        rule === r ? 'bg-primary text-on-primary border-primary' : 'border-outline-variant bg-surface-container hover:bg-surface-container-high'
                      }`}
                    >
                      {ruleLabelOf(r, s)}
                    </button>
                  ))}
                </div>
              </div>

              <SwitchRow title={s.addStartPaused} checked={startPaused} onChange={setStartPaused} />

              {/* Collapsible advanced options */}
              <div className="rounded-xl border border-outline-variant/60 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setAdvancedOpen((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-2.5 text-sm font-medium bg-surface-container/40 hover:bg-surface-container cursor-pointer"
                >
                  <span>{s.addAdvanced}</span>
                  {advancedOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
                {advancedOpen && (
                  <div className="p-4 space-y-4 border-t border-outline-variant/60">
                    <div className={willUseSimulation ? '' : 'opacity-65'}>
                      <div className="flex justify-between text-xs font-medium text-on-surface-variant mb-1">
                        <span>{fmt(s.addConnections, willUseSimulation ? connections : 1)}</span>
                        {!willUseSimulation && (
                          <span className="text-[10px] font-semibold text-warning">
                            {isRtl ? 'التطبيق المرافق فقط' : 'Companion app only'}
                          </span>
                        )}
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={16}
                        value={willUseSimulation ? connections : 1}
                        disabled={!willUseSimulation}
                        onChange={(e) => setConnections(Number(e.target.value))}
                        className="w-full accent-primary disabled:cursor-not-allowed"
                      />
                      <p className="text-[11px] text-on-surface-variant mt-0.5">
                        {willUseSimulation
                          ? s.addConnectionsNote
                          : (isRtl
                              ? 'تعدد الاتصالات (1–16) متاح فقط في التطبيق المرافق؛ وضع الويب يستخدم تدفق HTTP واحد قابل للاستئناف.'
                              : 'Multi-part splitting (1–16) requires the native companion app; web mode uses a single resumable HTTP stream.')}
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-on-surface-variant mb-1">{s.addSpeedLimit}</label>
                      <input
                        type="number"
                        min={0}
                        value={speedLimitKb}
                        onChange={(e) => setSpeedLimitKb(e.target.value)}
                        placeholder={s.addSpeedLimitHint}
                        className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-sm tabular-nums"
                      />
                    </div>

                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-semibold text-on-surface-variant">{s.addHeaders}</div>
                        <button
                          type="button"
                          onClick={openAuthVault}
                          className="inline-flex items-center gap-1 rounded-lg border border-primary/40 bg-primary-container/50 px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-primary-container cursor-pointer"
                        >
                          {isRtl
                            ? `فتح خزنة المصادقة (${vaultHosts.length})`
                            : `Open Auth Vault (${vaultHosts.length})`}
                        </button>
                      </div>
                      <input
                        dir="ltr"
                        disabled={!willUseSimulation}
                        value={referer}
                        onChange={(e) => setReferer(e.target.value)}
                        placeholder={s.addReferer}
                        className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-xs font-mono disabled:opacity-50 disabled:cursor-not-allowed"
                      />
                      <input
                        dir="ltr"
                        disabled={!willUseSimulation}
                        value={cookie}
                        onChange={(e) => setCookie(e.target.value)}
                        placeholder={s.addCookie}
                        className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-xs font-mono disabled:opacity-50 disabled:cursor-not-allowed"
                      />
                      <input
                        dir="ltr"
                        disabled={!willUseSimulation}
                        value={userAgent}
                        onChange={(e) => setUserAgent(e.target.value)}
                        placeholder={s.addUserAgent}
                        className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-xs font-mono disabled:opacity-50 disabled:cursor-not-allowed"
                      />
                      <p className="text-[11px] text-on-surface-variant">
                        {isRtl
                          ? 'تجنباً لتخزين الأسرار في المتصفح، أضف ترويسات المصادقة المؤقتة لكل نطاق عبر خزنة المصادقة أعلاه.'
                          : 'To avoid saving secrets in browser storage, store per-domain headers in the ephemeral Session Auth Vault above.'}
                      </p>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-semibold text-on-surface-variant">{s.addChecksum}</div>
                        <button
                          type="button"
                          onClick={() => checksumFileRef.current?.click()}
                          className="inline-flex items-center gap-1 rounded-lg border border-outline-variant bg-surface-container px-2 py-1 text-[11px] font-medium hover:bg-surface-container-high cursor-pointer"
                        >
                          <Upload className="w-3 h-3" />
                          <span>{isRtl ? 'استيراد .sha256sum' : 'Import .sha256sum'}</span>
                        </button>
                        <input
                          ref={checksumFileRef}
                          type="file"
                          accept=".sha256sum,.sha1sum,.sha512sum,.md5sum,.sha256,.txt"
                          onChange={handleSidecarFile}
                          className="hidden"
                        />
                      </div>
                      <div className="flex gap-2">
                        <select value={checksumAlgo} onChange={(e) => setChecksumAlgo(e.target.value)} className="rounded-xl border border-outline-variant bg-surface-container px-2.5 py-2 text-xs">
                          <option value="md5">MD5</option>
                          <option value="sha1">SHA-1</option>
                          <option value="sha256">SHA-256</option>
                          <option value="sha512">SHA-512</option>
                        </select>
                        <input
                          dir="ltr"
                          value={checksumValue}
                          onChange={(e) => handleChecksumChange(e.target.value)}
                          placeholder={`${checksumExpectedLength(algoKey) || 64} hex chars`}
                          className="flex-1 rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-xs font-mono"
                        />
                      </div>
                      {checksumValue.trim().length > 0 && !checksumBad && (
                        <p className="text-[11px] text-success">{fmt(s.autoSwitchHashDetected, algoKey)}</p>
                      )}
                      {duplicateByHash && (
                        <div className="flex items-start justify-between gap-2 rounded-lg bg-warning-container/70 p-2.5 text-xs text-on-surface">
                          <div className="flex items-start gap-2 min-w-0">
                            <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
                            <span className="truncate">
                              {duplicateByHash.fromCatalog
                                ? (isRtl
                                    ? `تم تنزيل هذا الملف والتحقق منه سابقاً: ${duplicateByHash.fileName}`
                                    : `Already verified in hash catalog: ${duplicateByHash.fileName}`)
                                : (isRtl
                                    ? `تطابق بالبصمة مع ملف موجود: ${duplicateByHash.fileName}`
                                    : `Duplicate hash matches existing item: ${duplicateByHash.fileName}`)}
                            </span>
                          </div>
                          {duplicateByHash.id != null && (
                            <button
                              type="button"
                              onClick={() => {
                                closeAddModal();
                                openDownloadDetails(duplicateByHash.id!);
                              }}
                              className="shrink-0 rounded-lg border border-outline-variant bg-surface-card px-2 py-0.5 text-[11px] font-medium cursor-pointer"
                            >
                              {isRtl ? 'فتح' : 'Open'}
                            </button>
                          )}
                        </div>
                      )}
                      {checksumBad && <p className="text-xs text-error">{s.addChecksumInvalid}</p>}
                      <p className="text-[11px] text-on-surface-variant">{s.addChecksumNote}</p>
                    </div>

                    <div className="space-y-2">
                      <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                        <input type="checkbox" checked={scheduleEnabled} onChange={(e) => setScheduleEnabled(e.target.checked)} className="accent-primary" />
                        <CalendarClock className="w-3.5 h-3.5 text-on-surface-variant" />
                        <span>{s.addSchedule}</span>
                      </label>
                      {scheduleEnabled && (
                        <input
                          type="datetime-local"
                          value={scheduleValue}
                          onChange={(e) => setScheduleValue(e.target.value)}
                          className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-sm"
                        />
                      )}
                    </div>

                    <SwitchRow title={s.addRemember} checked={remember} onChange={setRemember} />
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </Modal>

      {/* Duplicate link dialog */}
      <Modal open={duplicateId != null} onClose={() => setDuplicateId(null)} title={s.dupTitle} maxWidth="max-w-sm">
        <div className="space-y-3">
          <p className="text-sm text-on-surface-variant">{s.dupBody}</p>
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => {
                if (duplicateId != null) setSelectedDownloadId(duplicateId);
                setDuplicateId(null);
                closeAddModal();
              }}
              className="w-full rounded-xl border border-outline-variant px-3 py-2 text-sm font-medium text-start hover:bg-surface-container cursor-pointer"
            >
              {s.dupOpenExisting}
            </button>
            <button
              type="button"
              onClick={() => {
                setDuplicateId(null);
                submit(ConflictPolicy.RENAME);
              }}
              className="w-full rounded-xl border border-outline-variant px-3 py-2 text-sm font-medium text-start hover:bg-surface-container cursor-pointer"
            >
              {s.dupNewName}
            </button>
            <button
              type="button"
              onClick={() => {
                setDuplicateId(null);
                submit(ConflictPolicy.OVERWRITE);
              }}
              className="w-full rounded-xl border border-outline-variant px-3 py-2 text-sm font-medium text-start hover:bg-surface-container cursor-pointer"
            >
              {s.dupReplace}
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
