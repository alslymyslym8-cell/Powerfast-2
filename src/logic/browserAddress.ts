export type SearchEngineId = 'DUCKDUCKGO' | 'GOOGLE' | 'STARTPAGE' | 'BRAVE';

export const EXTERNAL_SEARCH_URLS: Record<SearchEngineId, string> = {
  DUCKDUCKGO: 'https://duckduckgo.com/?q=',
  GOOGLE: 'https://www.google.com/search?q=',
  STARTPAGE: 'https://www.startpage.com/sp/search?query=',
  BRAVE: 'https://search.brave.com/search?q=',
};

export const SEARCH_ENGINE_LABELS: Record<SearchEngineId, string> = {
  DUCKDUCKGO: 'DuckDuckGo',
  GOOGLE: 'Google',
  STARTPAGE: 'Startpage',
  BRAVE: 'Brave',
};

export type ClassifiedAddress =
  | { kind: 'empty' }
  | { kind: 'url'; url: string }
  | { kind: 'search'; query: string };

const BARE_HOST_RE =
  /^(?:localhost(?::\d{1,5})?|(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}(?::\d{1,5})?)(?:[/?#]\S*)?$/i;

const FILE_EXT_ONLY_RE =
  /^[a-z0-9_-]+\.(?:pdf|mp4|mkv|mp3|zip|rar|7z|tar|gz|iso|exe|apk|dmg|docx?|xlsx?|pptx?|txt|csv|json|png|jpe?g|webp|gif|svg)$/i;

export function classifyAddressInput(raw: string): ClassifiedAddress {
  const trimmed = raw.trim();
  if (!trimmed) return { kind: 'empty' };

  if (/^https?:\/\//i.test(trimmed)) {
    return { kind: 'url', url: trimmed };
  }

  // Avoid turning single filenames like "report.pdf" or multi-word queries into fake domains
  if (!/\s/.test(trimmed) && BARE_HOST_RE.test(trimmed) && !FILE_EXT_ONLY_RE.test(trimmed)) {
    return { kind: 'url', url: `https://${trimmed}` };
  }

  return { kind: 'search', query: trimmed };
}

export function normalizeEngineId(engine?: string): SearchEngineId {
  const upper = (engine || '').toUpperCase();
  if (upper === 'GOOGLE' || upper === 'STARTPAGE' || upper === 'BRAVE' || upper === 'DUCKDUCKGO') {
    return upper;
  }
  return 'DUCKDUCKGO';
}

export function buildExternalSearchUrl(query: string, engine?: string): string {
  const id = normalizeEngineId(engine);
  return `${EXTERNAL_SEARCH_URLS[id]}${encodeURIComponent(query.trim())}`;
}

export function buildSearchTabUrl(query: string, engine?: string): string {
  const id = normalizeEngineId(engine);
  return `pf-search://${id.toLowerCase()}?q=${encodeURIComponent(query.trim())}`;
}

export function parseSearchTabUrl(url: string): { query: string; engine: SearchEngineId } | null {
  if (!url.startsWith('pf-search://')) return null;
  try {
    const parsed = new URL(url);
    const engine = normalizeEngineId(parsed.hostname);
    const query = (parsed.searchParams.get('q') || '').trim();
    if (!query) return null;
    return { query, engine };
  } catch {
    return null;
  }
}

export function isSearchTabUrl(url: string): boolean {
  return url.startsWith('pf-search://');
}
