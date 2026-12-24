// Direct port of ListLogic, RowMenuLogic, States, WhyLogic, BatchPattern, and LinkLines

import {
  DateFilter,
  DownloadItem,
  DownloadState,
  FileKind,
  ListQuery,
  MoveTo,
  SortKey,
  WaitReason,
} from '../types/models';
import { isHttpUrl, isMagnetUrl, toLatinDigits } from './format';

export const PAUSABLE_STATES = new Set<DownloadState>([
  DownloadState.QUEUED,
  DownloadState.PROBING,
  DownloadState.RUNNING,
  DownloadState.WAITING_NETWORK,
  DownloadState.WAITING_WIFI,
  DownloadState.SCHEDULED,
  DownloadState.RETRYING,
]);

export const ACTIVE_STATES = new Set<DownloadState>([
  DownloadState.QUEUED,
  DownloadState.PROBING,
  DownloadState.RUNNING,
  DownloadState.VERIFYING,
  DownloadState.RETRYING,
]);

export const STOPPED_STATES = new Set<DownloadState>([
  DownloadState.PAUSED,
  DownloadState.WAITING_NETWORK,
  DownloadState.WAITING_WIFI,
  DownloadState.SCHEDULED,
]);

export const FAILED_STATES = new Set<DownloadState>([
  DownloadState.FAILED,
  DownloadState.CANCELLED,
]);

export const WAITING_STATES = new Set<DownloadState>([
  DownloadState.WAITING_NETWORK,
  DownloadState.WAITING_WIFI,
  DownloadState.SCHEDULED,
  DownloadState.QUEUED,
]);

export function canResume(state: DownloadState): boolean {
  return state === DownloadState.PAUSED;
}

export function canRetry(state: DownloadState): boolean {
  return state === DownloadState.FAILED || state === DownloadState.CANCELLED;
}

export function canPause(state: DownloadState): boolean {
  return PAUSABLE_STATES.has(state);
}

export function canStartNow(state: DownloadState): boolean {
  return (
    state === DownloadState.WAITING_NETWORK ||
    state === DownloadState.WAITING_WIFI ||
    state === DownloadState.SCHEDULED ||
    state === DownloadState.RETRYING ||
    state === DownloadState.QUEUED
  );
}

export function percentOf(item: DownloadItem): number | null {
  if (item.state === DownloadState.COMPLETED) return 100;
  if (item.totalBytes == null || item.totalBytes <= 0) return null;
  return Math.min(100, Math.max(0, Math.floor((item.downloadedBytes * 100) / item.totalBytes)));
}

export function fractionOf(item: DownloadItem): number | null {
  if (item.state === DownloadState.COMPLETED) return 1;
  if (item.totalBytes == null || item.totalBytes <= 0) return null;
  return Math.min(1, Math.max(0, item.downloadedBytes / item.totalBytes));
}

export function averageSpeedOf(item: DownloadItem, nowMillis: number): number | null {
  const start = item.startedAtMillis;
  if (!start) return null;
  const end = item.completedAtMillis ?? nowMillis;
  const seconds = Math.floor((end - start) / 1000);
  if (seconds <= 0 || item.downloadedBytes <= 0) return null;
  return Math.floor(item.downloadedBytes / seconds);
}

const KIND_EXT: Record<string, FileKind> = {};
function reg(kind: FileKind, exts: string[]) {
  for (const e of exts) KIND_EXT[e] = kind;
}
reg(FileKind.VIDEO, ['mp4', 'mkv', 'webm', 'avi', 'mov', 'flv', 'wmv', 'm4v', '3gp', 'ts', 'mpg', 'mpeg']);
reg(FileKind.AUDIO, ['mp3', 'm4a', 'aac', 'flac', 'ogg', 'opus', 'wav', 'wma', 'amr']);
reg(FileKind.IMAGE, ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'heic', 'avif', 'tif', 'tiff']);
reg(FileKind.DOCUMENT, ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'epub', 'odt', 'ods', 'odp', 'rtf', 'csv', 'mobi', 'djvu']);
reg(FileKind.ARCHIVE, ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'zst', 'iso', 'img', 'cab']);
reg(FileKind.APP, ['apk', 'apks', 'xapk', 'apkm', 'exe', 'msi', 'dmg', 'deb', 'rpm', 'jar']);

export function fileKindOf(fileName: string, mime: string | null): FileKind {
  const dot = fileName.lastIndexOf('.');
  if (dot > 0 && dot < fileName.length - 1) {
    const ext = fileName.slice(dot + 1).toLowerCase();
    if (KIND_EXT[ext]) return KIND_EXT[ext];
  }
  const m = mime?.split(';')[0].trim().toLowerCase() ?? '';
  if (m.startsWith('video/')) return FileKind.VIDEO;
  if (m.startsWith('audio/')) return FileKind.AUDIO;
  if (m.startsWith('image/')) return FileKind.IMAGE;
  if (m === 'application/pdf' || m.startsWith('text/')) return FileKind.DOCUMENT;
  if (['application/zip', 'application/x-7z-compressed', 'application/vnd.rar', 'application/gzip'].includes(m)) {
    return FileKind.ARCHIVE;
  }
  if (m === 'application/vnd.android.package-archive') return FileKind.APP;
  return FileKind.OTHER;
}

export const CATEGORY_FOLDERS = [
  { key: 'VIDEO', folder: 'Video' },
  { key: 'MUSIC', folder: 'Music' },
  { key: 'IMAGES', folder: 'Images' },
  { key: 'DOCUMENTS', folder: 'Documents' },
  { key: 'ARCHIVES', folder: 'Archives' },
  { key: 'APPS', folder: 'Apps' },
  { key: 'OTHER', folder: 'Other' },
] as const;

export function matchesDate(createdAtMillis: number, filter: DateFilter, nowMillis: number): boolean {
  if (filter === DateFilter.ANY) return true;
  const dayMs = 86_400_000;
  const startOfDay = (t: number) => {
    const d = new Date(t);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  };
  const age = Math.round((startOfDay(nowMillis) - startOfDay(createdAtMillis)) / dayMs);
  if (filter === DateFilter.TODAY) return age === 0;
  if (filter === DateFilter.WEEK) return age >= 0 && age <= 6;
  if (filter === DateFilter.MONTH) return age >= 0 && age <= 29;
  return true;
}

export function isQueryDefault(q: ListQuery): boolean {
  return q.sort === SortKey.QUEUE && !q.descending && q.kinds.length === 0 && q.date === DateFilter.ANY;
}

export function queryFilterCount(q: ListQuery): number {
  return (q.kinds.length > 0 ? 1 : 0) + (q.date !== DateFilter.ANY ? 1 : 0);
}

const KIND_ORDER = Object.values(FileKind);

export function applyListQuery(items: DownloadItem[], q: ListQuery, nowMillis: number): DownloadItem[] {
  const filtered = items.filter((i) => {
    const kindOk = q.kinds.length === 0 || q.kinds.includes(fileKindOf(i.fileName, i.mimeType));
    return kindOk && matchesDate(i.createdAtMillis, q.date, nowMillis);
  });
  const cmp = (a: DownloadItem, b: DownloadItem): number => {
    let r = 0;
    switch (q.sort) {
      case SortKey.QUEUE:
        r = a.queuePosition - b.queuePosition;
        break;
      case SortKey.NAME:
        r = a.fileName.localeCompare(b.fileName, undefined, { sensitivity: 'base' });
        break;
      case SortKey.SIZE:
        r = (a.totalBytes ?? -1) - (b.totalBytes ?? -1);
        break;
      case SortKey.ADDED:
        r = a.createdAtMillis - b.createdAtMillis;
        break;
      case SortKey.PROGRESS:
        r = (fractionOf(a) ?? 0) - (fractionOf(b) ?? 0);
        break;
      case SortKey.TYPE: {
        const ka = KIND_ORDER.indexOf(fileKindOf(a.fileName, a.mimeType));
        const kb = KIND_ORDER.indexOf(fileKindOf(b.fileName, b.mimeType));
        r = ka !== kb ? ka - kb : a.fileName.localeCompare(b.fileName, undefined, { sensitivity: 'base' });
        break;
      }
    }
    if (q.descending) r = -r;
    if (r !== 0) return r;
    if (a.queuePosition !== b.queuePosition) return a.queuePosition - b.queuePosition;
    return a.id - b.id;
  };
  return [...filtered].sort(cmp);
}

export function moveTargetIndex(orderedIds: number[], id: number, to: MoveTo): number | null {
  const i = orderedIds.indexOf(id);
  if (i < 0) return null;
  let target = i;
  if (to === MoveTo.TOP) target = 0;
  else if (to === MoveTo.UP) target = i - 1;
  else if (to === MoveTo.DOWN) target = i + 1;
  else if (to === MoveTo.BOTTOM) target = orderedIds.length - 1;
  if (target === i || target < 0 || target >= orderedIds.length) return null;
  return target;
}

export type WhyKind =
  | 'PORTAL'
  | 'NO_NETWORK'
  | 'WAIT_WIFI'
  | 'LOW_SPACE'
  | 'OUTSIDE_WINDOW'
  | 'SCHEDULED'
  | 'HOST_LIMIT'
  | 'RETRYING'
  | 'QUEUED'
  | 'PAUSED_OTHER';

export function whyKindOf(state: DownloadState, reason?: WaitReason | null): WhyKind {
  if (reason === WaitReason.CAPTIVE_PORTAL) return 'PORTAL';
  if (reason === WaitReason.LOW_SPACE) return 'LOW_SPACE';
  if (reason === WaitReason.OUTSIDE_WINDOW) return 'OUTSIDE_WINDOW';
  if (reason === WaitReason.HOST_LIMIT && state === DownloadState.QUEUED) return 'HOST_LIMIT';
  if (state === DownloadState.WAITING_NETWORK) return 'NO_NETWORK';
  if (state === DownloadState.WAITING_WIFI) return 'WAIT_WIFI';
  if (state === DownloadState.SCHEDULED) return 'SCHEDULED';
  if (state === DownloadState.RETRYING) return 'RETRYING';
  if (state === DownloadState.QUEUED) return 'QUEUED';
  return 'PAUSED_OTHER';
}

export type MenuAction =
  | 'OPEN'
  | 'PAUSE'
  | 'RESUME'
  | 'RETRY'
  | 'START_NOW'
  | 'FORCE_START'
  | 'REDOWNLOAD'
  | 'EDIT'
  | 'REFRESH_LINK'
  | 'ADD_MIRROR'
  | 'HASH'
  | 'COPY_LINK'
  | 'MOVE_TOP'
  | 'MOVE_UP'
  | 'MOVE_DOWN'
  | 'MOVE_BOTTOM'
  | 'SELECT'
  | 'PROPERTIES'
  | 'DELETE';

export function menuActionsFor(item: DownloadItem, queueIds: number[]): MenuAction[] {
  const actions: MenuAction[] = [];
  const done = item.state === DownloadState.COMPLETED;
  if (done && !item.fileMissing) {
    actions.push('OPEN', 'HASH');
  }
  if (PAUSABLE_STATES.has(item.state)) actions.push('PAUSE');
  if (item.state === DownloadState.PAUSED) actions.push('RESUME');
  if (FAILED_STATES.has(item.state)) actions.push('RETRY');
  if ([DownloadState.WAITING_NETWORK, DownloadState.WAITING_WIFI, DownloadState.SCHEDULED, DownloadState.RETRYING].includes(item.state)) {
    actions.push('START_NOW');
  }
  if (item.state === DownloadState.QUEUED) actions.push('FORCE_START');
  actions.push('REDOWNLOAD');
  if (!done) {
    actions.push('EDIT', 'REFRESH_LINK', 'ADD_MIRROR');
    if (moveTargetIndex(queueIds, item.id, MoveTo.UP) !== null) actions.push('MOVE_TOP', 'MOVE_UP');
    if (moveTargetIndex(queueIds, item.id, MoveTo.DOWN) !== null) actions.push('MOVE_DOWN', 'MOVE_BOTTOM');
  }
  actions.push('COPY_LINK', 'SELECT', 'PROPERTIES', 'DELETE');
  return actions;
}

// Header lines parser (Name: value)
export function parseHeaderLines(text: string): { headers: Record<string, string>; bad: string[] } {
  const headers: Record<string, string> = {};
  const bad: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const colon = line.indexOf(':');
    const name = colon > 0 ? line.slice(0, colon).trim() : '';
    const value = colon > 0 ? line.slice(colon + 1).trim() : '';
    if (!name || !value || /[\s\u007f-\uffff]/.test(name)) {
      bad.push(line);
    } else {
      headers[name] = value;
    }
  }
  return { headers, bad };
}

export function formatHeaderLines(headers: Record<string, string>): string {
  return Object.entries(headers)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');
}

// Batch link lines & pattern expander (B-0063, B-0110, B-0111)
export interface ParsedLinkLine {
  number: number;
  text: string;
  url: string | null;
  kind: 'HTTP' | 'MAGNET' | 'INVALID';
}

export function parseLinkLines(text: string): ParsedLinkLine[] {
  const out: ParsedLinkLine[] = [];
  const rawLines = text.split(/\r?\n/);
  rawLines.forEach((raw, idx) => {
    const line = raw.trim();
    if (!line) return;
    if (isMagnetUrl(line)) {
      out.push({ number: idx + 1, text: line, url: line, kind: 'MAGNET' });
    } else if (isHttpUrl(line)) {
      out.push({ number: idx + 1, text: line, url: line, kind: 'HTTP' });
    } else {
      out.push({ number: idx + 1, text: line, url: null, kind: 'INVALID' });
    }
  });
  return out;
}

export function dedupeLinkLines(lines: ParsedLinkLine[]): ParsedLinkLine[] {
  const seen = new Set<string>();
  return lines.filter((l) => {
    const key = l.url?.toLowerCase() ?? `raw:${l.text}`;
    if (l.kind !== 'INVALID') {
      if (seen.has(key)) return false;
      seen.add(key);
    }
    return true;
  });
}

export function expandBatchPattern(template: string, fromStr: string, toStr: string, widthStr: string): string[] {
  const MAX = 500;
  const t = template.trim();
  const inline = t.match(/\[(\d+)-(\d+)\]/) || t.match(/\[([a-zA-Z])-([a-zA-Z])\]/);
  if (inline) {
    const [, a, b] = inline;
    const isNum = /^\d+$/.test(a) && /^\d+$/.test(b);
    if (isNum) {
      const start = parseInt(a, 10);
      const end = parseInt(b, 10);
      const step = end >= start ? 1 : -1;
      const count = Math.abs(end - start) + 1;
      if (count > MAX) throw new Error('TOO_MANY');
      const pad = a.startsWith('0') && a.length > 1 ? a.length : 0;
      const out: string[] = [];
      for (let i = start; step > 0 ? i <= end : i >= end; i += step) {
        const token = pad > 0 ? String(i).padStart(pad, '0') : String(i);
        out.push(t.replace(inline[0], token));
      }
      return out;
    } else {
      const start = a.charCodeAt(0);
      const end = b.charCodeAt(0);
      const step = end >= start ? 1 : -1;
      const count = Math.abs(end - start) + 1;
      if (count > MAX) throw new Error('TOO_MANY');
      const out: string[] = [];
      for (let c = start; step > 0 ? c <= end : c >= end; c += step) {
        out.push(t.replace(inline[0], String.fromCharCode(c)));
      }
      return out;
    }
  }
  if (!t.includes('*')) throw new Error('INVALID');
  const a = toLatinDigits(fromStr.trim());
  const b = toLatinDigits(toStr.trim());
  if (a.length === 1 && b.length === 1 && /[a-zA-Z]/.test(a) && /[a-zA-Z]/.test(b)) {
    const start = a.charCodeAt(0);
    const end = b.charCodeAt(0);
    const step = end >= start ? 1 : -1;
    if (Math.abs(end - start) + 1 > MAX) throw new Error('TOO_MANY');
    const out: string[] = [];
    for (let c = start; step > 0 ? c <= end : c >= end; c += step) {
      out.push(t.replace('*', String.fromCharCode(c)));
    }
    return out;
  }
  const start = parseInt(a, 10);
  const end = parseInt(b, 10);
  if (Number.isNaN(start) || Number.isNaN(end)) throw new Error('INVALID');
  const step = end >= start ? 1 : -1;
  if (Math.abs(end - start) + 1 > MAX) throw new Error('TOO_MANY');
  const explicitWidth = parseInt(toLatinDigits(widthStr.trim()), 10);
  const width = !Number.isNaN(explicitWidth) && explicitWidth > 0 ? explicitWidth : a.startsWith('0') && a.length > 1 ? a.length : 0;
  const out: string[] = [];
  for (let i = start; step > 0 ? i <= end : i >= end; i += step) {
    const token = width > 0 ? String(i).padStart(width, '0') : String(i);
    out.push(t.replace('*', token));
  }
  return out;
}

export function parseProxies(text: string): { name: string; spec: string }[] | null {
  const re = /^(socks5|http):\/\/([^\s/@]+@)?[^\s:/@]+:\d{1,5}$/i;
  const out: { name: string; spec: string }[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) return null;
    const name = line.slice(0, eq).trim();
    const spec = line.slice(eq + 1).trim();
    if (!name || name.toLowerCase() === 'direct' || !re.test(spec) || out.some((x) => x.name.toLowerCase() === name.toLowerCase())) {
      return null;
    }
    out.push({ name, spec });
  }
  return out;
}

export function parseHostRules(text: string): { pattern: string; maxConnections: number }[] | null {
  const out: { pattern: string; maxConnections: number }[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) return null;
    const pattern = line.slice(0, eq).trim();
    const n = Number(line.slice(eq + 1).trim());
    if (!pattern || /\s/.test(pattern) || !Number.isInteger(n) || n < 1 || n > 16) return null;
    out.push({ pattern, maxConnections: n });
  }
  return out;
}
