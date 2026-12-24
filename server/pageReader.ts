import { sanitizePlainText } from './liveSearch';

export type ReaderBlock =
  | { type: 'h1' | 'h2' | 'h3'; text: string }
  | { type: 'p'; text: string }
  | { type: 'li'; text: string }
  | { type: 'link'; text: string; url: string; isDownloadable: boolean };

export interface PageReaderLink {
  text: string;
  url: string;
  isDownloadable: boolean;
}

export interface PageReaderResponse {
  url: string;
  finalUrl: string;
  title: string;
  description: string;
  siteName: string;
  lang: string;
  dir: 'rtl' | 'ltr' | 'auto';
  blocks: ReaderBlock[];
  links: PageReaderLink[];
}

const DOWNLOADABLE_EXT_RE =
  /\.(?:pdf|mp4|mkv|webm|mov|avi|mp3|m4a|wav|flac|ogg|zip|rar|7z|tar|gz|iso|exe|apk|dmg|msi|docx?|xlsx?|pptx?|epub|m3u8|mpd)(?:[?#]|$)/i;

function resolveSafeHttpUrl(rawHref: string, baseUrl: string): string | null {
  const trimmed = rawHref.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;
  if (/^(?:javascript|vbscript|data|mailto|tel|blob):/i.test(trimmed)) return null;
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') return null;
    return resolved.toString();
  } catch {
    return null;
  }
}

function stripNonContentElements(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|canvas|iframe|object|embed|form|template)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(nav|footer|aside)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
}

function extractMainContainer(html: string): string {
  const mainMatch = html.match(/<(?:main|article)\b[^>]*>([\s\S]*?)<\/(?:main|article)>/i);
  if (mainMatch && mainMatch[1] && mainMatch[1].length > 200) {
    return mainMatch[1];
  }
  const mwBody = html.match(/<div[^>]+id=["']mw-content-text["'][^>]*>([\s\S]*)/i);
  if (mwBody && mwBody[1]) {
    return mwBody[1].slice(0, 180_000);
  }
  const bodyMatch = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  return bodyMatch ? bodyMatch[1] : html;
}

function extractAttr(tag: string, name: string): string {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = tag.match(re);
  return (m?.[1] ?? m?.[2] ?? m?.[3] ?? '').trim();
}

export function extractPageReaderContent(rawHtml: string, finalUrl: string): PageReaderResponse {
  const limited = rawHtml.slice(0, 350_000);

  let host = finalUrl;
  try {
    host = new URL(finalUrl).hostname.replace(/^www\./, '');
  } catch {
    // ignore
  }

  // Metadata
  const titleMatch = limited.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = sanitizePlainText(titleMatch?.[1] ?? host, 180) || host;

  let description = '';
  const metaTags = limited.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of metaTags) {
    const key = (extractAttr(tag, 'name') || extractAttr(tag, 'property')).toLowerCase();
    if (key === 'description' || key === 'og:description') {
      const val = sanitizePlainText(extractAttr(tag, 'content'), 320);
      if (val) {
        description = val;
        break;
      }
    }
  }

  const htmlOpen = limited.match(/<html\b[^>]*>/i)?.[0] ?? '';
  const lang = extractAttr(htmlOpen, 'lang').toLowerCase().slice(0, 16);
  const rawDir = extractAttr(htmlOpen, 'dir').toLowerCase();
  const dir: 'rtl' | 'ltr' | 'auto' =
    rawDir === 'rtl' || lang.startsWith('ar') || lang.startsWith('he') || lang.startsWith('fa') || lang.startsWith('ur')
      ? 'rtl'
      : rawDir === 'ltr'
        ? 'ltr'
        : 'auto';

  const cleaned = stripNonContentElements(extractMainContainer(limited));

  // Extract ordered readable blocks (h1/h2/h3/p/li), skipping short sidebar list bullets before the article intro
  const blocks: ReaderBlock[] = [];
  const seenText = new Set<string>();
  let seenParagraph = false;
  const blockRe = /<(h1|h2|h3|p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let bm: RegExpExecArray | null;
  while ((bm = blockRe.exec(cleaned)) !== null && blocks.length < 90) {
    const tag = bm[1].toLowerCase() as 'h1' | 'h2' | 'h3' | 'p' | 'li';
    const text = sanitizePlainText(bm[2], 600);
    if (!text) continue;
    if (tag === 'p' && text.length < 18) continue;
    if (tag === 'li') {
      if (text.length < 8) continue;
      if (!seenParagraph && text.length < 48) continue;
    }
    if (seenText.has(text)) continue;
    if (tag === 'p') seenParagraph = true;
    seenText.add(text);
    blocks.push({ type: tag, text });
  }

  // Fallback: if page had no semantic blocks (e.g., plain text/div page)
  if (blocks.length === 0) {
    const fallbackText = sanitizePlainText(cleaned, 2000);
    if (fallbackText) {
      blocks.push({ type: 'p', text: fallbackText });
    }
  }

  // Extract clean clickable links for in-app navigation & direct file capture
  const links: PageReaderLink[] = [];
  const seenLinks = new Set<string>();
  const linkRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let lm: RegExpExecArray | null;
  while ((lm = linkRe.exec(cleaned)) !== null && links.length < 40) {
    const attrs = lm[1] ?? '';
    const href = extractAttr(attrs, 'href');
    const resolved = resolveSafeHttpUrl(href, finalUrl);
    if (!resolved) continue;
    const key = resolved.toLowerCase();
    if (seenLinks.has(key)) continue;
    const rawText = sanitizePlainText(lm[2] ?? '', 120);
    if (!rawText || rawText.length < 2) continue;
    if (/^(?:jump to|skip to|edit|login|sign in|log in|privacy|cookie)/i.test(rawText)) continue;
    seenLinks.add(key);
    links.push({
      text: rawText,
      url: resolved,
      isDownloadable: DOWNLOADABLE_EXT_RE.test(resolved),
    });
  }

  // Put downloadable links first, then top navigable links
  links.sort((a, b) => Number(b.isDownloadable) - Number(a.isDownloadable));

  return {
    url: finalUrl,
    finalUrl,
    title,
    description,
    siteName: host,
    lang,
    dir,
    blocks,
    links: links.slice(0, 32),
  };
}
