import React, { useEffect } from 'react';
import {
  AlertCircle,
  ArrowDown,
  Ban,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  File,
  FileArchive,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  HelpCircle,
  Layers,
  Minus,
  PauseCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { DownloadState, FailureKind, FileKind, NetworkRule, SegmentView } from '../types/models';
import { formatBitsPerSec, formatBytes, formatSpeed, isRtlText, splitFileName } from '../logic/format';
import { fileKindOf } from '../logic/listLogic';
import { fmt, Strings } from '../i18n/strings';

export function stateLabelOf(state: DownloadState, s: Strings): string {
  switch (state) {
    case DownloadState.QUEUED:
      return s.stateQueued;
    case DownloadState.PROBING:
      return s.stateProbing;
    case DownloadState.RUNNING:
      return s.stateRunning;
    case DownloadState.PAUSED:
      return s.statePaused;
    case DownloadState.WAITING_NETWORK:
      return s.stateWaitingNetwork;
    case DownloadState.WAITING_WIFI:
      return s.stateWaitingWifi;
    case DownloadState.SCHEDULED:
      return s.stateScheduled;
    case DownloadState.RETRYING:
      return s.stateRetrying;
    case DownloadState.VERIFYING:
      return s.stateVerifying;
    case DownloadState.COMPLETED:
      return s.stateCompleted;
    case DownloadState.FAILED:
      return s.stateFailed;
    case DownloadState.CANCELLED:
      return s.stateCancelled;
  }
}

export function ruleLabelOf(rule: NetworkRule, s: Strings): string {
  switch (rule) {
    case NetworkRule.ANY:
      return s.ruleAny;
    case NetworkRule.WIFI_ONLY:
      return s.ruleWifi;
    case NetworkRule.UNMETERED_ONLY:
      return s.ruleUnmetered;
  }
}

export function failureInfoOf(kind: FailureKind | null, s: Strings): { title: string; body: string } {
  switch (kind) {
    case FailureKind.NETWORK:
      return { title: s.errNetworkTitle, body: s.errNetworkBody };
    case FailureKind.HTTP:
      return { title: s.errHttpTitle, body: s.errHttpBody };
    case FailureKind.LINK_EXPIRED:
      return { title: s.errExpiredTitle, body: s.errExpiredBody };
    case FailureKind.NO_SPACE:
      return { title: s.errSpaceTitle, body: s.errSpaceBody };
    case FailureKind.STORAGE_DENIED:
      return { title: s.errStorageTitle, body: s.errStorageBody };
    case FailureKind.CHECKSUM_MISMATCH:
      return { title: s.errChecksumTitle, body: s.errChecksumBody };
    case FailureKind.SIZE_CHANGED:
      return { title: s.errSizeTitle, body: s.errSizeBody };
    case FailureKind.PROXY_FAILED_CLOSED:
      return { title: s.errProxyTitle, body: s.errProxyBody };
    case FailureKind.CANCELLED_BY_USER:
      return { title: s.errCancelledTitle, body: s.errCancelledBody };
    case FailureKind.CAPTIVE_PORTAL:
      return { title: s.errPortalTitle, body: s.errPortalBody };
    case FailureKind.PROTECTED:
      return { title: s.errProtectedTitle, body: s.errProtectedBody };
    case FailureKind.UNSUPPORTED_RESOURCE:
      return { title: s.errUnsupportedTitle, body: s.errUnsupportedBody };
    default:
      return { title: s.errUnknownTitle, body: s.errUnknownBody };
  }
}

export function formatItemBytes(
  bytes: number,
  units: 'binary' | 'iec' | 'decimal',
  arabicDigits: boolean,
): string {
  return formatBytes(bytes, { sizeUnits: units, arabic: arabicDigits });
}

export function formatItemSpeed(
  bytesPerSec: number,
  speedInBits: boolean,
  units: 'binary' | 'iec' | 'decimal',
  arabicDigits: boolean,
  s: Strings,
): string {
  if (speedInBits) return formatSpeed(bytesPerSec, { sizeUnits: units, speedInBits: true, arabic: arabicDigits, perSecLabel: s.speedPerSecond });
  return formatSpeed(bytesPerSec, { sizeUnits: units, speedInBits: false, arabic: arabicDigits, perSecLabel: s.speedPerSecond });
}

export function FileNameText({
  name,
  className = '',
  singleLine = true,
}: {
  name: string;
  className?: string;
  singleLine?: boolean;
}) {
  const { base: stem, ext } = splitFileName(name);
  const rtl = isRtlText(name);
  return (
    <span
      dir={rtl ? 'rtl' : 'ltr'}
      className={`${singleLine ? 'inline-flex max-w-full items-baseline overflow-hidden' : 'break-all'} ${className}`}
      title={name}
    >
      <span className={singleLine ? 'truncate' : ''}>{stem}</span>
      {ext && <span className="shrink-0">{ext}</span>}
    </span>
  );
}

export function FileTypeIcon({ fileName, mimeType, className = 'w-10 h-10' }: { fileName: string; mimeType?: string | null; className?: string }) {
  const kind = fileKindOf(fileName, mimeType ?? null);
  const Icon =
    kind === FileKind.VIDEO
      ? FileVideo
      : kind === FileKind.AUDIO
        ? FileAudio
        : kind === FileKind.IMAGE
          ? FileImage
          : kind === FileKind.DOCUMENT
            ? FileText
            : kind === FileKind.ARCHIVE
              ? FileArchive
              : kind === FileKind.APP
                ? Smartphone
                : File;
  return (
    <div className={`${className} shrink-0 rounded-xl bg-surface-container flex items-center justify-center text-primary border border-outline-variant/60`}>
      <Icon className="w-5 h-5" strokeWidth={1.75} />
    </div>
  );
}

export function StateBadge({ state, s }: { state: DownloadState; s: Strings }) {
  let Icon = Clock;
  let tone = 'text-on-surface-variant bg-surface-container';
  if (state === DownloadState.RUNNING) {
    Icon = ArrowDown;
    tone = 'text-primary bg-primary-container';
  } else if (state === DownloadState.COMPLETED) {
    Icon = CheckCircle2;
    tone = 'text-success bg-success-container';
  } else if (state === DownloadState.FAILED) {
    Icon = AlertCircle;
    tone = 'text-error bg-error-container';
  } else if (state === DownloadState.CANCELLED) {
    Icon = Ban;
    tone = 'text-on-surface-variant bg-surface-container';
  } else if (state === DownloadState.PAUSED) {
    Icon = PauseCircle;
    tone = 'text-on-surface-variant bg-surface-container';
  } else if (state === DownloadState.WAITING_WIFI || state === DownloadState.WAITING_NETWORK) {
    Icon = WifiOff;
    tone = 'text-warning bg-warning-container';
  } else if (state === DownloadState.SCHEDULED) {
    Icon = CalendarClock;
    tone = 'text-warning bg-warning-container';
  } else if (state === DownloadState.RETRYING) {
    Icon = RefreshCw;
    tone = 'text-warning bg-warning-container';
  } else if (state === DownloadState.VERIFYING) {
    Icon = ShieldCheck;
    tone = 'text-primary bg-primary-container';
  } else if (state === DownloadState.PROBING) {
    Icon = HelpCircle;
    tone = 'text-primary bg-primary-container';
  } else if (state === DownloadState.QUEUED) {
    Icon = Layers;
    tone = 'text-on-surface-variant bg-surface-container';
  }
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${tone}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
      <span>{stateLabelOf(state, s)}</span>
    </span>
  );
}

export function SegmentMiniBar({
  segments,
  fraction,
  indeterminate = false,
  tone = 'primary',
}: {
  segments: SegmentView[];
  fraction: number | null;
  indeterminate?: boolean;
  tone?: 'primary' | 'success' | 'error' | 'warning' | 'muted';
}) {
  const fillClass =
    tone === 'success'
      ? 'bg-success'
      : tone === 'error'
        ? 'bg-error'
        : tone === 'warning'
          ? 'bg-warning'
          : tone === 'muted'
            ? 'bg-on-surface-variant/60'
            : 'bg-primary';

  if (indeterminate) {
    return (
      <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-surface-container-high">
        <div className={`absolute inset-y-0 w-1/3 rounded-full ${fillClass} animate-indeterminate`} />
      </div>
    );
  }

  if (segments.length > 1) {
    return (
      <div dir="ltr" className="flex h-1.5 w-full gap-[2px] overflow-hidden rounded-full">
        {segments.map((seg) => {
          const len = Math.max(1, seg.end - seg.start + 1);
          const pct = Math.max(0, Math.min(100, (seg.committed / len) * 100));
          return (
            <div key={seg.index} className="relative h-full flex-1 overflow-hidden rounded-[2px] bg-surface-container-high">
              <div className={`h-full ${fillClass} transition-[width] duration-300`} style={{ width: `${pct}%` }} />
            </div>
          );
        })}
      </div>
    );
  }

  const pct = Math.max(0, Math.min(100, (fraction ?? 0) * 100));
  return (
    <div dir="ltr" className="h-1.5 w-full overflow-hidden rounded-full bg-surface-container-high">
      <div className={`h-full rounded-full ${fillClass} transition-[width] duration-300`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function SegmentMap({
  segments,
  totalBytes,
  units,
  arabicDigits,
}: {
  segments: SegmentView[];
  totalBytes: number | null;
  units: 'binary' | 'iec' | 'decimal';
  arabicDigits: boolean;
}) {
  return (
    <div className="space-y-2.5">
      <div dir="ltr" className="flex h-7 w-full gap-[2px] overflow-hidden rounded-lg bg-surface-container p-1 border border-outline-variant/60">
        {segments.map((seg) => {
          const len = Math.max(1, seg.end - seg.start + 1);
          const pct = Math.max(0, Math.min(100, (seg.committed / len) * 100));
          const done = pct >= 99.9;
          return (
            <div
              key={seg.index}
              title={`#${seg.index + 1}: ${Math.round(pct)}% (${formatBytes(seg.committed, { sizeUnits: units, arabic: arabicDigits })} / ${formatBytes(len, { sizeUnits: units, arabic: arabicDigits })})`}
              className="relative h-full flex-1 overflow-hidden rounded-[3px] bg-surface-container-high"
            >
              <div
                className={`h-full transition-[width] duration-300 ${done ? 'bg-success' : 'bg-primary'}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between text-xs text-on-surface-variant tabular-nums">
        <span>{segments.length} parts</span>
        {totalBytes != null && <span>{formatBytes(totalBytes, { sizeUnits: units, arabic: arabicDigits })}</span>}
      </div>
    </div>
  );
}

export function SpeedGraph({
  samples,
  speedInBits,
  units,
  arabicDigits,
  s,
  height = 84,
}: {
  samples: number[];
  speedInBits: boolean;
  units: 'binary' | 'iec' | 'decimal';
  arabicDigits: boolean;
  s: Strings;
  height?: number;
}) {
  const max = Math.max(1_024, ...samples);
  const last = samples[samples.length - 1] ?? 0;
  const peak = Math.max(0, ...samples);
  const w = 320;
  const h = height;
  const pts = samples.map((v, i) => {
    const x = samples.length > 1 ? (i / (samples.length - 1)) * w : w;
    const y = h - 6 - (v / max) * (h - 14);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const line = pts.join(' ');
  const area = `0,${h} ${line} ${w},${h}`;

  return (
    <div className="space-y-2">
      <div className="overflow-hidden rounded-xl border border-outline-variant/60 bg-surface-container p-2">
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full" style={{ height }} preserveAspectRatio="none">
          <line x1="0" y1={h * 0.25} x2={w} y2={h * 0.25} stroke="currentColor" strokeOpacity="0.08" strokeWidth="1" />
          <line x1="0" y1={h * 0.55} x2={w} y2={h * 0.55} stroke="currentColor" strokeOpacity="0.08" strokeWidth="1" />
          <polygon points={area} fill="var(--color-primary)" fillOpacity="0.16" />
          <polyline points={line} fill="none" stroke="var(--color-primary)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        </svg>
      </div>
      <div className="text-xs text-on-surface-variant tabular-nums">
        {fmt(
          s.graphCaption,
          formatItemSpeed(last, speedInBits, units, arabicDigits, s),
          formatItemSpeed(peak, speedInBits, units, arabicDigits, s),
        )}
      </div>
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`w-full ${maxWidth} max-h-[90vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-surface-card text-on-surface border border-outline-variant shadow-xl`}>
        {title && (
          <div className="flex items-center justify-between gap-3 border-b border-outline-variant/60 px-5 py-3.5 shrink-0">
            <h2 className="text-base font-semibold tracking-tight">{title}</h2>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-1.5 text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-outline-variant/60 px-5 py-3 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function SwitchRow({
  title,
  note,
  checked,
  onChange,
  disabled = false,
}: {
  title: string;
  note?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className={`flex items-start justify-between gap-4 py-2.5 ${disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <div className="min-w-0">
        <div className="text-sm font-medium text-on-surface">{title}</div>
        {note && <div className="text-xs text-on-surface-variant mt-0.5 leading-relaxed">{note}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full border transition-colors cursor-pointer ${
          checked ? 'bg-primary border-primary' : 'bg-surface-container-high border-outline'
        }`}
      >
        <span
          className={`block h-4 w-4 rounded-full transition-transform ${
            checked ? 'bg-on-primary translate-x-5 rtl:-translate-x-5' : 'bg-on-surface-variant translate-x-1 rtl:-translate-x-1'
          }`}
        />
      </button>
    </label>
  );
}

export function StepperRow({
  title,
  note,
  value,
  min,
  max,
  step = 1,
  display,
  onChange,
}: {
  title: string;
  note?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  display?: string;
  onChange: (next: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <div className="min-w-0">
        <div className="text-sm font-medium text-on-surface">{title}</div>
        {note && <div className="text-xs text-on-surface-variant mt-0.5">{note}</div>}
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, value - step))}
          disabled={value <= min}
          className="h-8 w-8 rounded-lg border border-outline-variant bg-surface-container flex items-center justify-center hover:bg-surface-container-high disabled:opacity-40 cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <span className="min-w-[3.2rem] text-center text-sm font-semibold tabular-nums">{display ?? value}</span>
        <button
          type="button"
          onClick={() => onChange(Math.min(max, value + step))}
          disabled={value >= max}
          className="h-8 w-8 rounded-lg border border-outline-variant bg-surface-container flex items-center justify-center hover:bg-surface-container-high disabled:opacity-40 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

export function ValueRow({
  title,
  value,
  onClick,
  isRtl = false,
}: {
  title: string;
  value?: string;
  onClick?: () => void;
  isRtl?: boolean;
}) {
  const Chevron = isRtl ? ChevronLeft : ChevronRight;
  const content = (
    <>
      <div className="min-w-0 text-start">
        <div className="text-sm font-medium text-on-surface">{title}</div>
        {value && <div className="text-xs text-on-surface-variant mt-0.5 break-words">{value}</div>}
      </div>
      {onClick && <Chevron className="w-4 h-4 shrink-0 text-on-surface-variant" />}
    </>
  );
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full flex items-center justify-between gap-4 py-2.5 px-2 -mx-2 rounded-lg hover:bg-surface-container transition-colors cursor-pointer"
      >
        {content}
      </button>
    );
  }
  return <div className="flex items-center justify-between gap-4 py-2.5">{content}</div>;
}

export function ToastBar({
  text,
  actionLabel,
  onAction,
  onDismiss,
}: {
  text: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss: () => void;
}) {
  return (
    <div className="fixed bottom-20 md:bottom-6 inset-x-4 z-50 flex justify-center pointer-events-none">
      <div className="pointer-events-auto flex items-center gap-3 rounded-xl bg-on-surface text-surface px-4 py-2.5 shadow-lg max-w-md w-full sm:w-auto">
        <span className="text-sm flex-1">{text}</span>
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={() => {
              onAction();
              onDismiss();
            }}
            className="text-sm font-semibold text-primary-container hover:underline whitespace-nowrap cursor-pointer"
          >
            {actionLabel}
          </button>
        )}
        <button type="button" onClick={onDismiss} className="opacity-70 hover:opacity-100 cursor-pointer" aria-label="Dismiss">
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
