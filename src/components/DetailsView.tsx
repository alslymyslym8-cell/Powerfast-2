import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Eye,
  HardDrive,
  MoreVertical,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Settings,
  Trash2,
  Zap,
} from 'lucide-react';
import { isWritableFilePickerSupported } from '../logic/diskStream';
import { DownloadItem, DownloadState, FailureKind, NetworkRule } from '../types/models';
import { formatDateTime, formatDuration, formatNum } from '../logic/format';
import { averageSpeedOf, canPause, canResume, canRetry, canStartNow, fractionOf, percentOf, whyKindOf } from '../logic/listLogic';
import { usePowerFast } from '../store/usePowerFastStore';
import {
  failureInfoOf,
  FileNameText,
  FileTypeIcon,
  formatItemBytes,
  formatItemSpeed,
  ruleLabelOf,
  SegmentMap,
  SegmentMiniBar,
  StateBadge,
  stateLabelOf,
} from './Common';
import { fmt } from '../i18n/strings';

export function DetailsView({
  item,
  onBack,
  onOpenMenu,
  onRefreshLink,
  onDelete,
}: {
  item: DownloadItem | null;
  onBack?: () => void;
  onOpenMenu: (item: DownloadItem) => void;
  onRefreshLink: (item: DownloadItem) => void;
  onDelete: (item: DownloadItem) => void;
}) {
  const {
    s,
    lang,
    isRtl,
    arabicDigits,
    listPrefs,
    pauseDownload,
    resumeDownload,
    retryDownload,
    startNowDownload,
    redownload,
    updateDownloadRule,
    copyText,
    openInBrowser,
    openSettings,
    openPreview,
    startRealDownloadToDisk,
  } = usePowerFast();
  const [techOpen, setTechOpen] = useState(false);

  if (!item) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-center text-sm text-on-surface-variant">
        {s.detailsNotFound}
      </div>
    );
  }

  const BackIcon = isRtl ? ArrowRight : ArrowLeft;
  const pct = percentOf(item);
  const frac = fractionOf(item);
  const avg = averageSpeedOf(item, Date.now());
  const why = whyKindOf(item.state, item.waitReason);
  const isErrorCard = item.state === DownloadState.FAILED || item.state === DownloadState.CANCELLED || item.state === DownloadState.RETRYING;
  const errInfo = failureInfoOf(item.failure, s);

  const tone =
    item.state === DownloadState.COMPLETED
      ? 'success'
      : item.state === DownloadState.FAILED
        ? 'error'
        : item.state === DownloadState.WAITING_WIFI || item.state === DownloadState.WAITING_NETWORK || item.state === DownloadState.RETRYING || item.state === DownloadState.SCHEDULED
          ? 'warning'
          : item.state === DownloadState.PAUSED || item.state === DownloadState.CANCELLED
            ? 'muted'
            : 'primary';

  const durLabels = { sec: s.timeSeconds, min: s.timeMinutes, hr: s.timeHours, day: s.timeDays };

  const whyText = (() => {
    switch (why) {
      case 'NO_NETWORK':
        return s.waitReasonNetwork;
      case 'WAIT_WIFI':
        return s.waitReasonWifi;
      case 'SCHEDULED':
        return item.scheduledAtMillis ? fmt(s.waitReasonScheduledAt, formatDateTime(item.scheduledAtMillis, lang)) : s.waitReasonScheduled;
      case 'QUEUED':
        return s.waitReasonQueued;
      case 'RETRYING':
        return fmt(s.waitReasonRetrying, item.failureDetail ?? s.errNetworkTitle);
      case 'PORTAL':
        return s.waitReasonPortal;
      case 'LOW_SPACE':
        return s.waitReasonLowSpace;
      case 'OUTSIDE_WINDOW':
        return s.waitReasonWindow;
      case 'HOST_LIMIT':
        return s.waitReasonHostLimit;
      case 'PAUSED_OTHER':
        return s.waitReasonPausedEngine;
      default:
        return '';
    }
  })();

  const overviewRows: Array<{ label: string; value: string; mono?: boolean }> = [
    { label: s.detailsStatus, value: stateLabelOf(item.state, s) },
    { label: s.detailsName, value: item.fileName },
    { label: s.detailsPath, value: item.destinationLabel },
    { label: s.detailsLink, value: item.url, mono: true },
    { label: s.detailsPercent, value: pct != null ? `${formatNum(pct, arabicDigits)}%` : s.valueUnknown },
    { label: s.detailsSize, value: item.totalBytes != null ? formatItemBytes(item.totalBytes, listPrefs.sizeUnits, arabicDigits) : s.rowUnknownSize },
    { label: s.detailsDownloaded, value: formatItemBytes(item.downloadedBytes, listPrefs.sizeUnits, arabicDigits) },
    {
      label: s.detailsRemaining,
      value: item.totalBytes != null ? formatItemBytes(Math.max(0, item.totalBytes - item.downloadedBytes), listPrefs.sizeUnits, arabicDigits) : s.valueUnknown,
    },
    { label: s.detailsSpeed, value: item.bytesPerSecond > 0 ? formatItemSpeed(item.bytesPerSecond, listPrefs.speedInBits, listPrefs.sizeUnits, arabicDigits, s) : s.valueNone },
    { label: s.propAverage, value: avg != null ? formatItemSpeed(avg, listPrefs.speedInBits, listPrefs.sizeUnits, arabicDigits, s) : s.valueNone },
    { label: s.detailsTimeLeft, value: item.etaSeconds != null && item.state === DownloadState.RUNNING ? formatDuration(item.etaSeconds, durLabels, arabicDigits) : s.valueNone },
    { label: s.detailsConnections, value: formatNum(item.connections, arabicDigits) },
    { label: s.detailsNetworkRule, value: ruleLabelOf(item.networkRule, s) },
    { label: s.detailsQueuePosition, value: formatNum(item.queuePosition, arabicDigits) },
    { label: s.detailsResumable, value: item.resumable ? s.valueYes : s.valueNo },
    { label: s.detailsAdded, value: formatDateTime(item.createdAtMillis, lang) },
    { label: s.detailsFinished, value: item.completedAtMillis ? formatDateTime(item.completedAtMillis, lang) : s.valueNone },
    { label: s.detailsMime, value: item.mimeType ?? s.valueUnknown, mono: true },
    {
      label: s.detailsChecksum,
      value: !item.checksum
        ? s.detailsChecksumNone
        : item.checksumVerified === true
          ? s.detailsChecksumOk
          : item.checksumVerified === false
            ? s.detailsChecksumBad
            : s.detailsChecksumPending,
    },
    { label: s.propCategory, value: item.folder ?? s.propDefault },
    { label: s.propProxy, value: item.proxyName ?? s.settingsProxyNone },
    {
      label: s.propSpeedLimit,
      value: item.speedLimitBytesPerSecond ? formatItemSpeed(item.speedLimitBytesPerSecond, listPrefs.speedInBits, listPrefs.sizeUnits, arabicDigits, s) : s.settingsSpeedUnlimited,
    },
    { label: s.propMirrors, value: item.mirrors.length > 0 ? String(item.mirrors.length) : s.valueNone },
    { label: s.sourcePageLabel, value: item.pageUrl ?? s.valueNone, mono: Boolean(item.pageUrl) },
    { label: s.propUpload, value: s.propUploadNone },
  ];

  return (
    <div className="flex h-full flex-col bg-surface-card">
      <div className="flex items-center justify-between gap-2 border-b border-outline-variant/60 px-4 py-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="rounded-full p-1.5 hover:bg-surface-container cursor-pointer shrink-0"
              aria-label={s.actionBack}
            >
              <BackIcon className="w-5 h-5" />
            </button>
          )}
          <h2 className="text-base font-semibold truncate">{s.detailsTitle}</h2>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onDelete(item)}
            className="rounded-full p-2 text-on-surface-variant hover:bg-error-container hover:text-error cursor-pointer"
            aria-label={s.actionDelete}
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onOpenMenu(item)}
            className="rounded-full p-2 text-on-surface-variant hover:bg-surface-container cursor-pointer"
            aria-label={s.actionMore}
          >
            <MoreVertical className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-5">
        {/* Identity + progress */}
        <div className="space-y-3">
          <div className="flex items-start gap-3">
            <FileTypeIcon fileName={item.fileName} mimeType={item.mimeType} className="w-11 h-11" />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-base font-semibold leading-snug">
                <FileNameText name={item.fileName} singleLine={false} />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StateBadge state={item.state} s={s} />
                {item.startNowOverride && (
                  <span className="text-xs text-warning font-medium">{s.waitOverrideOn}</span>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <SegmentMiniBar
              segments={item.segments}
              fraction={frac}
              indeterminate={item.state === DownloadState.RUNNING && item.totalBytes == null}
              tone={tone}
            />
            <div className="flex items-center justify-between text-xs text-on-surface-variant tabular-nums">
              <span>
                {item.totalBytes != null
                  ? fmt(s.rowProgressOf, formatItemBytes(item.downloadedBytes, listPrefs.sizeUnits, arabicDigits), formatItemBytes(item.totalBytes, listPrefs.sizeUnits, arabicDigits))
                  : `${formatItemBytes(item.downloadedBytes, listPrefs.sizeUnits, arabicDigits)} · ${s.rowUnknownSize}`}
              </span>
              {pct != null && <span className="font-semibold text-on-surface">{formatNum(pct, arabicDigits)}%</span>}
            </div>
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap gap-2">
          {canPause(item.state) && (
            <button type="button" onClick={() => pauseDownload(item.id)} className="inline-flex items-center gap-1.5 rounded-xl bg-surface-container border border-outline-variant px-3.5 py-2 text-sm font-medium hover:bg-surface-container-high cursor-pointer">
              <Pause className="w-4 h-4" />
              <span>{s.actionPause}</span>
            </button>
          )}
          {canResume(item.state) && (
            <button type="button" onClick={() => resumeDownload(item.id)} className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-sm font-medium text-on-primary hover:opacity-90 cursor-pointer">
              <Play className="w-4 h-4" />
              <span>{s.actionResume}</span>
            </button>
          )}
          {canRetry(item.state) && (
            <button type="button" onClick={() => retryDownload(item.id)} className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-sm font-medium text-on-primary hover:opacity-90 cursor-pointer">
              <RotateCcw className="w-4 h-4" />
              <span>{s.actionRetry}</span>
            </button>
          )}
          {canStartNow(item.state) && (
            <button type="button" onClick={() => startNowDownload(item.id)} className="inline-flex items-center gap-1.5 rounded-xl border border-outline-variant px-3.5 py-2 text-sm font-medium hover:bg-surface-container cursor-pointer">
              <Zap className="w-4 h-4 text-warning" />
              <span>{s.actionStartNow}</span>
            </button>
          )}
          {item.failure === FailureKind.LINK_EXPIRED && (
            <button type="button" onClick={() => onRefreshLink(item)} className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-sm font-medium text-on-primary cursor-pointer">
              <RefreshCw className="w-4 h-4" />
              <span>{s.menuRefreshLink}</span>
            </button>
          )}
          <button type="button" onClick={() => copyText(item.url)} className="inline-flex items-center gap-1.5 rounded-xl border border-outline-variant px-3.5 py-2 text-sm font-medium hover:bg-surface-container cursor-pointer">
            <Copy className="w-4 h-4" />
            <span>{s.actionCopyLink}</span>
          </button>
          {item.state === DownloadState.COMPLETED && item.hasStoredPreview && (
            <button
              type="button"
              onClick={() => openPreview(item.id)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-sm font-medium text-on-primary hover:opacity-90 cursor-pointer"
            >
              <Eye className="w-4 h-4" />
              <span>{lang === 'ar' ? 'معاينة الملف' : 'Preview'}</span>
            </button>
          )}
          {item.isRealDownload &&
            item.state !== DownloadState.COMPLETED &&
            item.state !== DownloadState.RUNNING &&
            isWritableFilePickerSupported() && (
              <button
                type="button"
                onClick={() => void startRealDownloadToDisk(item.id)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-primary/40 bg-primary-container/40 px-3.5 py-2 text-sm font-medium text-primary hover:bg-primary-container cursor-pointer"
              >
                <HardDrive className="w-4 h-4" />
                <span>{lang === 'ar' ? 'حفظ مباشر للقرص' : 'Stream to disk'}</span>
              </button>
            )}
          <button
            type="button"
            onClick={() => openInBrowser(item.pageUrl || item.url)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-outline-variant px-3.5 py-2 text-sm font-medium hover:bg-surface-container cursor-pointer"
          >
            <ExternalLink className="w-4 h-4" />
            <span>{s.openSourcePage}</span>
          </button>
        </div>
        {item.persistedPartialBytes != null && item.persistedPartialBytes > 0 && item.state !== DownloadState.COMPLETED && (
          <div className="rounded-xl border border-outline-variant bg-surface-container-low px-3 py-2 text-xs text-on-surface-variant">
            {lang === 'ar'
              ? `تم حفظ ${formatItemBytes(item.persistedPartialBytes, listPrefs.sizeUnits, arabicDigits)} على القرص المحلي (${(item.persistedStorageKind ?? 'idb').toUpperCase()}) للاستئناف حتى بعد إعادة تحميل الصفحة.`
              : `Persisted ${formatItemBytes(item.persistedPartialBytes, listPrefs.sizeUnits, arabicDigits)} on local disk (${(item.persistedStorageKind ?? 'idb').toUpperCase()}) for resume across reloads.`}
          </div>
        )}

        {/* Why Card for waiting states */}
        {why !== 'PAUSED_OTHER' && !isErrorCard && whyText && (
          <div className="rounded-xl border border-outline-variant/60 bg-warning-container/45 p-3.5 space-y-2.5">
            <div className="text-xs font-semibold text-warning">{s.detailsWhy}</div>
            <p className="text-sm text-on-surface leading-relaxed">{whyText}</p>
            <div className="flex flex-wrap gap-2">
              {why === 'WAIT_WIFI' && (
                <button
                  type="button"
                  onClick={() => updateDownloadRule(item.id, NetworkRule.ANY)}
                  className="rounded-lg bg-surface-card border border-outline-variant px-3 py-1.5 text-xs font-medium hover:bg-surface-container cursor-pointer"
                >
                  {s.waitChangeRule}: {s.ruleAny}
                </button>
              )}
              {(why === 'QUEUED' || why === 'SCHEDULED' || why === 'OUTSIDE_WINDOW' || why === 'HOST_LIMIT') && (
                <button
                  type="button"
                  onClick={() => startNowDownload(item.id)}
                  className="rounded-lg bg-surface-card border border-outline-variant px-3 py-1.5 text-xs font-medium hover:bg-surface-container cursor-pointer"
                >
                  {s.actionStartNow}
                </button>
              )}
              {(why === 'NO_NETWORK' || why === 'PORTAL' || why === 'LOW_SPACE') && (
                <button
                  type="button"
                  onClick={() => retryDownload(item.id)}
                  className="rounded-lg bg-surface-card border border-outline-variant px-3 py-1.5 text-xs font-medium hover:bg-surface-container cursor-pointer"
                >
                  {s.waitRetryNow}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Error Explainer */}
        {isErrorCard && (
          <div className="rounded-xl border border-error/25 bg-error-container/50 p-4 space-y-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-error shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="text-sm font-semibold text-on-surface">{errInfo.title}</div>
                <p className="text-sm text-on-surface-variant leading-relaxed">{errInfo.body}</p>
              </div>
            </div>
            {item.downloadedBytes > 0 && item.failure !== FailureKind.SIZE_CHANGED && item.failure !== FailureKind.CHECKSUM_MISMATCH && (
              <div className="text-xs text-on-surface-variant">
                {fmt(s.errTriedSaved, formatItemBytes(item.downloadedBytes, listPrefs.sizeUnits, arabicDigits))}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {item.failure === FailureKind.PROXY_FAILED_CLOSED || item.failure === FailureKind.STORAGE_DENIED ? (
                <button
                  type="button"
                  onClick={() => openSettings(item.failure === FailureKind.PROXY_FAILED_CLOSED ? 'network' : 'general')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-surface-card border border-outline-variant px-3 py-1.5 text-xs font-medium hover:bg-surface-container cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>{s.errActionSettings}</span>
                </button>
              ) : null}
              {(item.failure === FailureKind.SIZE_CHANGED || item.failure === FailureKind.CHECKSUM_MISMATCH || item.failure === FailureKind.CANCELLED_BY_USER) && (
                <button
                  type="button"
                  onClick={() => redownload(item.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-surface-card border border-outline-variant px-3 py-1.5 text-xs font-medium hover:bg-surface-container cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{s.errActionRedownload}</span>
                </button>
              )}
              {(item.failure === FailureKind.CAPTIVE_PORTAL || item.failure === FailureKind.LINK_EXPIRED) && (
                <button
                  type="button"
                  onClick={() => openInBrowser(item.pageUrl || item.url)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-surface-card border border-outline-variant px-3 py-1.5 text-xs font-medium hover:bg-surface-container cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{s.errActionOpenPage}</span>
                </button>
              )}
            </div>
            {item.failureDetail && (
              <div className="pt-1 border-t border-error/15">
                <button
                  type="button"
                  onClick={() => setTechOpen((v) => !v)}
                  className="flex w-full items-center justify-between text-xs font-medium text-on-surface-variant cursor-pointer"
                >
                  <span>{s.errTech}</span>
                  {techOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
                {techOpen && (
                  <div className="mt-2 space-y-2">
                    <pre dir="ltr" className="rounded-lg bg-surface-card border border-outline-variant/60 p-2.5 text-xs font-mono whitespace-pre-wrap break-all text-on-surface">
                      {item.failureDetail}
                    </pre>
                    <button
                      type="button"
                      onClick={() => copyText(item.failureDetail ?? '', s.linkCopied)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{s.actionCopyDetails}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Segment map */}
        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">{s.detailsSegments}</h3>
          {item.segments.length > 0 ? (
            <SegmentMap
              segments={item.segments}
              totalBytes={item.totalBytes}
              units={listPrefs.sizeUnits}
              arabicDigits={arabicDigits}
            />
          ) : (
            <div className="text-sm text-on-surface-variant">{s.detailsNoSegments}</div>
          )}
        </div>

        {/* Overview properties */}
        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">{s.detailsOverview}</h3>
          <div className="divide-y divide-outline-variant/50 rounded-xl border border-outline-variant/60 bg-surface-container/40 px-3.5">
            {overviewRows.map((row) => (
              <div key={row.label} className="grid grid-cols-[minmax(110px,36%)_1fr] gap-3 py-2.5 text-xs">
                <span className="text-on-surface-variant">{row.label}</span>
                <span className={`text-on-surface break-all tabular-nums ${row.mono ? 'font-mono text-[11px]' : 'font-medium'}`} dir={row.mono ? 'ltr' : undefined}>
                  {row.value}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
