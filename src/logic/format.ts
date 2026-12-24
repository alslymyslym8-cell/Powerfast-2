// Direct port of Fmt and UnitFormat from Format.kt and ListLogic.kt

const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

export function localizeDigits(text: string, arabic: boolean): string {
  if (!arabic) return text;
  return text.replace(/[0-9]/g, (d) => ARABIC_DIGITS[Number(d)]);
}

export function toLatinDigits(text: string): string {
  return text.replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)));
}

export function formatNum(n: number, arabic = false): string {
  return localizeDigits(String(Math.round(n)), arabic);
}

export function formatBytes(
  value: number,
  options?: { sizeUnits?: 'binary' | 'iec' | 'decimal'; arabic?: boolean },
): string {
  const b = Math.max(0, Math.floor(value));
  const mode = options?.sizeUnits ?? 'binary';
  const decimal = mode === 'decimal';
  const iec = mode === 'iec';
  const k = decimal ? 1000 : 1024;
  const units = decimal
    ? ['B', 'kB', 'MB', 'GB', 'TB']
    : iec
      ? ['B', 'KiB', 'MiB', 'GiB', 'TiB']
      : ['B', 'KB', 'MB', 'GB', 'TB'];

  let v = b;
  let i = 0;
  while (v >= k && i < units.length - 1) {
    v /= k;
    i++;
  }
  let raw: string;
  if (i === 0) raw = `${b} ${units[0]}`;
  else if (i === 1) raw = `${Math.floor(v)} ${units[i]}`;
  else if (v < 100) raw = `${v.toFixed(1)} ${units[i]}`;
  else raw = `${v.toFixed(0)} ${units[i]}`;

  return localizeDigits(raw, options?.arabic ?? false);
}

export function formatBitsPerSec(bytesPerSecond: number, arabic = false): string {
  const bits = Math.max(0, bytesPerSecond) * 8;
  let raw: string;
  if (bits < 1000) raw = `${Math.round(bits)} bit`;
  else if (bits < 1_000_000) raw = `${(bits / 1000).toFixed(0)} kbit`;
  else if (bits < 1_000_000_000) raw = `${(bits / 1_000_000).toFixed(1)} Mbit`;
  else raw = `${(bits / 1_000_000_000).toFixed(2)} Gbit`;
  return localizeDigits(raw, arabic);
}

export function formatSpeed(
  bytesPerSecond: number,
  options: {
    sizeUnits?: 'binary' | 'iec' | 'decimal';
    speedInBits?: boolean;
    arabic?: boolean;
    perSecLabel: string;
  },
): string {
  const amount = options.speedInBits
    ? formatBitsPerSec(bytesPerSecond, options.arabic)
    : formatBytes(bytesPerSecond, { sizeUnits: options.sizeUnits, arabic: options.arabic });
  return options.perSecLabel.replace('%1', amount);
}

export function formatDuration(
  seconds: number,
  labels: { sec: string; min: string; hr: string; day: string },
  arabic = false,
): string {
  const s = Math.max(0, Math.floor(seconds));
  if (s < 60) return labels.sec.replace('%1', formatNum(s, arabic));
  if (s < 3600) return labels.min.replace('%1', formatNum(Math.floor((s + 59) / 60), arabic));
  if (s < 86_400) {
    return labels.hr
      .replace('%1', formatNum(Math.floor(s / 3600), arabic))
      .replace('%2', formatNum(Math.floor((s % 3600) / 60), arabic));
  }
  return labels.day
    .replace('%1', formatNum(Math.floor(s / 86_400), arabic))
    .replace('%2', formatNum(Math.floor((s % 86_400) / 3600), arabic));
}

export function formatDateTime(millis: number, lang: 'ar' | 'en'): string {
  try {
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(millis));
  } catch {
    return new Date(millis).toLocaleString();
  }
}

export function isRtlText(text: string): boolean {
  for (const ch of text) {
    if (/[\u0591-\u07FF\uFB1D-\uFDFD\uFE70-\uFEFC]/.test(ch)) return true;
    if (/[A-Za-z]/.test(ch)) return false;
  }
  return false;
}

export function splitFileName(name: string): { base: string; ext: string } {
  const dot = name.lastIndexOf('.');
  if (dot > 0 && name.length - dot >= 2 && name.length - dot <= 9) {
    return { base: name.slice(0, dot), ext: name.slice(dot) };
  }
  return { base: name, ext: '' };
}

/** Unicode first-strong isolate for embedding LTR names/sizes in Arabic prose. */
export function isolate(text: string): string {
  return `\u2068${text}\u2069`;
}

/** Arabic-normalized, accent-insensitive search key (Fmt.searchKey). */
const ARABIC_MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
export function searchKey(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(ARABIC_MARKS, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي');
}

export function guessMimeType(name: string): string | null {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  const map: Record<string, string> = {
    mp4: 'video/mp4',
    mkv: 'video/x-matroska',
    webm: 'video/webm',
    avi: 'video/x-msvideo',
    mov: 'video/quicktime',
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    aac: 'audio/aac',
    flac: 'audio/flac',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    pdf: 'application/pdf',
    zip: 'application/zip',
    rar: 'application/vnd.rar',
    '7z': 'application/x-7z-compressed',
    tar: 'application/x-tar',
    gz: 'application/gzip',
    iso: 'application/x-iso9660-image',
    apk: 'application/vnd.android.package-archive',
    exe: 'application/vnd.microsoft.portable-executable',
    bin: 'application/octet-stream',
    csv: 'text/csv',
    txt: 'text/plain',
    json: 'application/json',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    svg: 'image/svg+xml',
    m3u8: 'application/vnd.apple.mpegurl',
    mpd: 'application/dash+xml',
  };
  return map[ext] ?? null;
}

export function isHttpUrl(url: string): boolean {
  try {
    const u = new URL(url.trim());
    return (u.protocol === 'http:' || u.protocol === 'https:') && Boolean(u.host);
  } catch {
    return false;
  }
}

export function isMagnetUrl(url: string): boolean {
  return url.trim().toLowerCase().startsWith('magnet:?');
}

export function isStreamUrl(url: string): boolean {
  const clean = url.trim().toLowerCase().split('?')[0];
  return clean.endsWith('.m3u8') || clean.endsWith('.mpd');
}

export function extractFileNameFromUrl(url: string): string {
  try {
    const u = new URL(url.trim());
    const seg = u.pathname.split('/').filter(Boolean).pop();
    if (seg && seg.includes('.')) return decodeURIComponent(seg);
  } catch {
    // ignore
  }
  return 'download.bin';
}

export function checksumExpectedLength(algo: 'NONE' | 'MD5' | 'SHA1' | 'SHA256' | 'SHA512'): number {
  switch (algo) {
    case 'MD5':
      return 32;
    case 'SHA1':
      return 40;
    case 'SHA256':
      return 64;
    case 'SHA512':
      return 128;
    default:
      return 0;
  }
}

export function isValidChecksum(algo: 'NONE' | 'MD5' | 'SHA1' | 'SHA256' | 'SHA512', value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || algo === 'NONE') return true;
  const expected = checksumExpectedLength(algo);
  return trimmed.length === expected && /^[0-9a-fA-F]+$/.test(trimmed);
}

export function proxyValid(spec: string): boolean {
  const s = spec.trim();
  if (!s) return true;
  return /^(socks5|http):\/\/([^\s/@]+@)?[^\s:/@]+:\d{1,5}$/i.test(s);
}

export function windowValid(spec: string): boolean {
  const s = spec.trim();
  if (!s) return true;
  return /^\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2}$/.test(s);
}

export function hashMatchesClipboard(computedHex: string, clipboardText: string | null): boolean | null {
  if (!clipboardText) return null;
  const clip = clipboardText.trim().toLowerCase();
  if (!clip) return null;
  const runs = clip.match(/[0-9a-f]{32,128}/g);
  if (!runs || runs.length === 0) return null;
  return runs.includes(computedHex.toLowerCase());
}

/** Generate unique filename when duplicate exists (e.g. file (1).zip). */
export function makeUniqueName(name: string, existingNames: Set<string>): string {
  if (!existingNames.has(name.toLowerCase())) return name;
  const { base, ext } = splitFileName(name);
  let i = 1;
  while (existingNames.has(`${base} (${i})${ext}`.toLowerCase())) {
    i++;
  }
  return `${base} (${i})${ext}`;
}
