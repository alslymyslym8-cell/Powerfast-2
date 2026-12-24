// Batch rename templates, category auto-tagging, and checksum sidecar (.sha256sum/.sha1sum/.sha512sum) parser.

import { FileKind } from '../types/models';
import { fileKindOf } from './listLogic';
import { extractFileNameFromUrl } from './format';

export interface RenameTokenContext {
  url: string;
  originalName?: string;
  index: number;
  title?: string;
}

export function applyRenameTemplate(template: string, ctx: RenameTokenContext): string {
  const baseName = ctx.originalName?.trim() || extractFileNameFromUrl(ctx.url) || `file-${ctx.index + 1}`;
  if (!template.trim()) return baseName;

  let host = 'web';
  try {
    host = new URL(ctx.url).hostname.replace(/^www\./i, '');
  } catch {
    // keep fallback
  }
  const now = new Date();
  const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const dot = baseName.lastIndexOf('.');
  const stem = dot > 0 ? baseName.slice(0, dot) : baseName;
  const ext = dot > 0 ? baseName.slice(dot + 1) : '';
  const paddedIdx = String(ctx.index + 1).padStart(2, '0');
  const safeTitle = (ctx.title || stem).replace(/[\\/:*?"<>|]+/g, '_').trim().slice(0, 60) || stem;

  const rendered = template
    .replace(/\{host\}/gi, host)
    .replace(/\{date\}/gi, dateStr)
    .replace(/\{index\}/gi, paddedIdx)
    .replace(/\{title\}/gi, safeTitle)
    .replace(/\{name\}/gi, stem)
    .replace(/\{ext\}/gi, ext);

  const cleaned = rendered.replace(/[\\/:*?"<>|\u0000-\u001F]+/g, '_').trim();
  if (!cleaned) return baseName;
  // Preserve extension if template didn't include {ext} or an extension dot
  if (ext && !cleaned.includes('.') && !/\{ext\}/i.test(template)) {
    return `${cleaned}.${ext}`;
  }
  return cleaned;
}

export function autoCategoryTag(fileName: string, mimeType?: string | null): string {
  const kind = fileKindOf(fileName, mimeType ?? null);
  switch (kind) {
    case FileKind.VIDEO:
      return 'Videos';
    case FileKind.AUDIO:
      return 'Audio';
    case FileKind.IMAGE:
      return 'Images';
    case FileKind.DOCUMENT:
      return 'Documents';
    case FileKind.ARCHIVE:
      return 'Archives';
    case FileKind.APP:
      return 'Apps';
    default:
      return 'Other';
  }
}

export interface ParsedChecksumEntry {
  algo: 'sha1' | 'sha256' | 'sha512' | 'md5';
  hash: string;
  fileName: string;
  formatted: string;
}

/**
 * Parses standard GNU/BSD checksum sidecar files (.sha256sum, .sha1sum, .sha512sum, .md5sum).
 * Supports both "<hash>  <filename>" and "<ALGO> (<filename>) = <hash>" formats.
 */
export function parseChecksumSidecar(text: string): ParsedChecksumEntry[] {
  const out: ParsedChecksumEntry[] = [];
  const detectAlgo = (hex: string): ParsedChecksumEntry['algo'] | null => {
    if (hex.length === 32) return 'md5';
    if (hex.length === 40) return 'sha1';
    if (hex.length === 64) return 'sha256';
    if (hex.length === 128) return 'sha512';
    return null;
  };

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    // BSD format: SHA256 (file.iso) = <hex>
    const bsd = /^(MD5|SHA1|SHA256|SHA512)\s*\(([^)]+)\)\s*=\s*([0-9a-f]{32,128})$/i.exec(line);
    if (bsd) {
      const hex = bsd[3].toLowerCase();
      const algo = detectAlgo(hex);
      if (algo) {
        out.push({
          algo,
          hash: hex,
          fileName: bsd[2].trim().split('/').pop() || bsd[2].trim(),
          formatted: `${algo}:${hex}`,
        });
      }
      continue;
    }

    // GNU format: <hex>  [*]filename
    const gnu = /^([0-9a-f]{32,128})\s+\*?(.+)$/i.exec(line);
    if (gnu) {
      const hex = gnu[1].toLowerCase();
      const algo = detectAlgo(hex);
      if (algo) {
        const cleanFile = gnu[2].trim().split('/').pop() || gnu[2].trim();
        out.push({
          algo,
          hash: hex,
          fileName: cleanFile,
          formatted: `${algo}:${hex}`,
        });
      }
    }
  }
  return out;
}

export function normalizeChecksumForMatch(checksum: string | null | undefined): string {
  if (!checksum) return '';
  const trimmed = checksum.trim().toLowerCase();
  const colon = trimmed.indexOf(':');
  return colon > 0 ? trimmed.slice(colon + 1).trim() : trimmed;
}
