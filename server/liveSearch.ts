export type WebSearchProvider = 'brave' | 'google' | 'serper' | 'tavily';
export type OpenSearchSource = 'duckduckgo' | 'wikipedia' | 'archive' | 'github';
export type LiveSearchSource = WebSearchProvider | OpenSearchSource;

export interface LiveSearchResult {
  id: string;
  title: string;
  url: string;
  displayUrl: string;
  snippet: string;
  source: LiveSearchSource;
  sourceLabel: string;
  kind: 'web' | 'wiki' | 'archive' | 'repo';
  mediaType?: string;
}

export interface LiveSearchResponse {
  query: string;
  engine: string;
  externalSearchUrl: string;
  results: LiveSearchResult[];
  sourcesUsed: LiveSearchSource[];
  configuredWebProviders: WebSearchProvider[];
  note?: string;
}

const EXTERNAL_SEARCH_BASE: Record<string, string> = {
  DUCKDUCKGO: 'https://duckduckgo.com/?q=',
  GOOGLE: 'https://www.google.com/search?q=',
  STARTPAGE: 'https://www.startpage.com/sp/search?query=',
  BRAVE: 'https://search.brave.com/search?q=',
};

const USER_AGENT = 'PowerFastDownloader/1.0 (+https://example.org)';

export function sanitizePlainText(input: string, maxLen = 280): string {
  const withoutTags = input.replace(/<[^>]*>/g, ' ');
  const decoded = withoutTags
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number(n);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
    });
  const collapsed = decoded.replace(/\s+/g, ' ').trim();
  if (collapsed.length <= maxLen) return collapsed;
  return `${collapsed.slice(0, maxLen - 1).trimEnd()}…`;
}

function safeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u.toString();
  } catch {
    return null;
  }
}

function formatDisplayUrl(raw: string): string {
  try {
    const u = new URL(raw);
    let path = u.pathname === '/' ? '' : u.pathname;
    try {
      path = decodeURIComponent(path);
    } catch {
      // keep raw encoded path if malformed
    }
    const text = `${u.hostname}${path}`;
    return text.length > 72 ? `${text.slice(0, 71)}…` : text;
  } catch {
    return raw.slice(0, 72);
  }
}

function hasArabicText(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

function buildExternalUrl(query: string, engine?: string): string {
  const key = (engine || 'DUCKDUCKGO').toUpperCase();
  const base = EXTERNAL_SEARCH_BASE[key] ?? EXTERNAL_SEARCH_BASE.DUCKDUCKGO;
  return `${base}${encodeURIComponent(query)}`;
}

function readEnvTrimmed(env: Record<string, string | undefined>, key: string): string {
  const val = env[key];
  return typeof val === 'string' ? val.trim() : '';
}

export function getConfiguredWebProviders(
  env: Record<string, string | undefined> = process.env,
): WebSearchProvider[] {
  const providers: WebSearchProvider[] = [];
  if (readEnvTrimmed(env, 'BRAVE_SEARCH_API_KEY')) providers.push('brave');
  if (readEnvTrimmed(env, 'GOOGLE_CSE_API_KEY') && readEnvTrimmed(env, 'GOOGLE_CSE_CX')) {
    providers.push('google');
  }
  if (readEnvTrimmed(env, 'SERPER_API_KEY')) providers.push('serper');
  if (readEnvTrimmed(env, 'TAVILY_API_KEY')) providers.push('tavily');
  return providers;
}

export function normalizeBraveResults(payload: unknown, limit = 10): LiveSearchResult[] {
  const data = payload as {
    web?: {
      results?: Array<{
        title?: unknown;
        url?: unknown;
        description?: unknown;
        extra_snippets?: unknown;
      }>;
    };
  };
  const items = Array.isArray(data?.web?.results) ? data.web!.results! : [];
  const out: LiveSearchResult[] = [];
  for (const item of items) {
    if (out.length >= limit) break;
    const url = safeHttpUrl(item?.url);
    if (!url) continue;
    const title = typeof item.title === 'string' ? sanitizePlainText(item.title, 140) : '';
    const extra =
      Array.isArray(item.extra_snippets) && typeof item.extra_snippets[0] === 'string'
        ? item.extra_snippets[0]
        : '';
    const rawSnippet = typeof item.description === 'string' && item.description.trim() ? item.description : extra;
    out.push({
      id: `brave-${out.length}`,
      title: title || formatDisplayUrl(url),
      url,
      displayUrl: formatDisplayUrl(url),
      snippet: sanitizePlainText(rawSnippet, 280),
      source: 'brave',
      sourceLabel: 'Brave',
      kind: 'web',
    });
  }
  return out;
}

export function normalizeGoogleCseResults(payload: unknown, limit = 10): LiveSearchResult[] {
  const data = payload as {
    items?: Array<{
      title?: unknown;
      link?: unknown;
      snippet?: unknown;
    }>;
  };
  const items = Array.isArray(data?.items) ? data.items : [];
  const out: LiveSearchResult[] = [];
  for (const item of items) {
    if (out.length >= limit) break;
    const url = safeHttpUrl(item?.link);
    if (!url) continue;
    const title = typeof item.title === 'string' ? sanitizePlainText(item.title, 140) : '';
    const snippet = typeof item.snippet === 'string' ? sanitizePlainText(item.snippet, 280) : '';
    out.push({
      id: `google-${out.length}`,
      title: title || formatDisplayUrl(url),
      url,
      displayUrl: formatDisplayUrl(url),
      snippet,
      source: 'google',
      sourceLabel: 'Google',
      kind: 'web',
    });
  }
  return out;
}

export function normalizeSerperResults(payload: unknown, limit = 10): LiveSearchResult[] {
  const data = payload as {
    organic?: Array<{
      title?: unknown;
      link?: unknown;
      snippet?: unknown;
    }>;
  };
  const items = Array.isArray(data?.organic) ? data.organic : [];
  const out: LiveSearchResult[] = [];
  for (const item of items) {
    if (out.length >= limit) break;
    const url = safeHttpUrl(item?.link);
    if (!url) continue;
    const title = typeof item.title === 'string' ? sanitizePlainText(item.title, 140) : '';
    const snippet = typeof item.snippet === 'string' ? sanitizePlainText(item.snippet, 280) : '';
    out.push({
      id: `serper-${out.length}`,
      title: title || formatDisplayUrl(url),
      url,
      displayUrl: formatDisplayUrl(url),
      snippet,
      source: 'serper',
      sourceLabel: 'Serper',
      kind: 'web',
    });
  }
  return out;
}

export function normalizeTavilyResults(payload: unknown, limit = 10): LiveSearchResult[] {
  const data = payload as {
    results?: Array<{
      title?: unknown;
      url?: unknown;
      content?: unknown;
    }>;
  };
  const items = Array.isArray(data?.results) ? data.results : [];
  const out: LiveSearchResult[] = [];
  for (const item of items) {
    if (out.length >= limit) break;
    const url = safeHttpUrl(item?.url);
    if (!url) continue;
    const title = typeof item.title === 'string' ? sanitizePlainText(item.title, 140) : '';
    const snippet = typeof item.content === 'string' ? sanitizePlainText(item.content, 280) : '';
    out.push({
      id: `tavily-${out.length}`,
      title: title || formatDisplayUrl(url),
      url,
      displayUrl: formatDisplayUrl(url),
      snippet,
      source: 'tavily',
      sourceLabel: 'Tavily',
      kind: 'web',
    });
  }
  return out;
}

export function mergeAndRankSearchResults(
  buckets: Map<LiveSearchSource, LiveSearchResult[]>,
  maxResults = 36,
): LiveSearchResult[] {
  const seen = new Set<string>();
  const ordered: LiveSearchResult[] = [];
  const pushItem = (item: LiveSearchResult) => {
    if (ordered.length >= maxResults) return;
    const key = item.url.replace(/\/+$/, '').toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    ordered.push(item);
  };

  // Interleave top results from full-web providers first so live web links always lead
  const google = buckets.get('google') ?? [];
  const brave = buckets.get('brave') ?? [];
  const serper = buckets.get('serper') ?? [];
  const tavily = buckets.get('tavily') ?? [];
  const webBuckets = [google, brave, serper, tavily].filter((arr) => arr.length > 0);
  const maxWebLen = webBuckets.reduce((m, arr) => Math.max(m, arr.length), 0);
  for (let i = 0; i < maxWebLen; i++) {
    for (const arr of webBuckets) {
      if (arr[i]) pushItem(arr[i]);
    }
  }

  // Open public sources follow (or lead automatically when no web API keys are set)
  const ddg = buckets.get('duckduckgo') ?? [];
  const wiki = buckets.get('wikipedia') ?? [];
  const archive = buckets.get('archive') ?? [];
  const gh = buckets.get('github') ?? [];

  if (ddg[0]) pushItem(ddg[0]);
  wiki.slice(0, 3).forEach(pushItem);
  archive.slice(0, 3).forEach(pushItem);
  ddg.slice(1, 4).forEach(pushItem);
  wiki.slice(3).forEach(pushItem);
  gh.forEach(pushItem);
  archive.slice(3).forEach(pushItem);
  ddg.slice(4).forEach(pushItem);

  return ordered;
}

type FetchLike = typeof fetch;

async function fetchJson(
  fetchImpl: FetchLike,
  url: string,
  init?: RequestInit,
  timeoutMs = 4000,
): Promise<unknown> {
  const res = await fetchImpl(url, {
    ...init,
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
      ...(init?.headers ?? {}),
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return res.json();
}

async function searchBrave(
  fetchImpl: FetchLike,
  apiKey: string,
  query: string,
  preferArabic: boolean,
  limit = 10,
): Promise<LiveSearchResult[]> {
  const params = new URLSearchParams({
    q: query,
    count: String(limit),
  });
  if (preferArabic) params.set('search_lang', 'ar');
  const url = `https://api.search.brave.com/res/v1/web/search?${params.toString()}`;
  const data = await fetchJson(
    fetchImpl,
    url,
    {
      headers: {
        'X-Subscription-Token': apiKey,
      },
    },
    4500,
  );
  return normalizeBraveResults(data, limit);
}

async function searchGoogleCse(
  fetchImpl: FetchLike,
  apiKey: string,
  cx: string,
  query: string,
  preferArabic: boolean,
  limit = 10,
): Promise<LiveSearchResult[]> {
  const params = new URLSearchParams({
    key: apiKey,
    cx,
    q: query,
    num: String(Math.min(10, Math.max(1, limit))),
    hl: preferArabic ? 'ar' : 'en',
  });
  const url = `https://www.googleapis.com/customsearch/v1?${params.toString()}`;
  const data = await fetchJson(fetchImpl, url, undefined, 4500);
  return normalizeGoogleCseResults(data, limit);
}

async function searchSerper(
  fetchImpl: FetchLike,
  apiKey: string,
  query: string,
  preferArabic: boolean,
  limit = 10,
): Promise<LiveSearchResult[]> {
  const data = await fetchJson(
    fetchImpl,
    'https://google.serper.dev/search',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-KEY': apiKey,
      },
      body: JSON.stringify({
        q: query,
        num: limit,
        hl: preferArabic ? 'ar' : 'en',
      }),
    },
    4500,
  );
  return normalizeSerperResults(data, limit);
}

async function searchTavily(
  fetchImpl: FetchLike,
  apiKey: string,
  query: string,
  limit = 10,
): Promise<LiveSearchResult[]> {
  const data = await fetchJson(
    fetchImpl,
    'https://api.tavily.com/search',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        query,
        max_results: limit,
        search_depth: 'basic',
        include_answer: false,
      }),
    },
    4500,
  );
  return normalizeTavilyResults(data, limit);
}

async function searchDuckDuckGo(fetchImpl: FetchLike, query: string): Promise<LiveSearchResult[]> {
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
  const data = (await fetchJson(fetchImpl, url, undefined, 3200)) as Record<string, unknown>;
  const out: LiveSearchResult[] = [];

  const abstractUrl = safeHttpUrl(data.AbstractURL);
  const abstractText = typeof data.AbstractText === 'string' ? sanitizePlainText(data.AbstractText, 320) : '';
  const heading = typeof data.Heading === 'string' ? sanitizePlainText(data.Heading, 120) : '';
  if (abstractUrl && abstractText) {
    out.push({
      id: `ddg-abs`,
      title: heading || query,
      url: abstractUrl,
      displayUrl: formatDisplayUrl(abstractUrl),
      snippet: abstractText,
      source: 'duckduckgo',
      sourceLabel: 'DuckDuckGo',
      kind: 'web',
    });
  }

  const pushTopic = (topic: unknown) => {
    if (!topic || typeof topic !== 'object') return;
    const obj = topic as Record<string, unknown>;
    if (Array.isArray(obj.Topics)) {
      for (const nested of obj.Topics) {
        if (out.length >= 6) break;
        pushTopic(nested);
      }
      return;
    }
    const firstUrl = safeHttpUrl(obj.FirstURL);
    const text = typeof obj.Text === 'string' ? sanitizePlainText(obj.Text, 240) : '';
    if (!firstUrl || !text) return;
    const splitIdx = text.indexOf(' - ');
    const title = splitIdx > 0 && splitIdx < 90 ? text.slice(0, splitIdx).trim() : text.slice(0, 72).trim();
    out.push({
      id: `ddg-${out.length}`,
      title: title || formatDisplayUrl(firstUrl),
      url: firstUrl,
      displayUrl: formatDisplayUrl(firstUrl),
      snippet: text,
      source: 'duckduckgo',
      sourceLabel: 'DuckDuckGo',
      kind: 'web',
    });
  };

  if (Array.isArray(data.RelatedTopics)) {
    for (const topic of data.RelatedTopics) {
      if (out.length >= 6) break;
      pushTopic(topic);
    }
  }
  return out;
}

async function searchWikipedia(
  fetchImpl: FetchLike,
  query: string,
  wikiLang: 'ar' | 'en',
  limit = 5,
): Promise<LiveSearchResult[]> {
  const url = `https://${wikiLang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=${limit}&utf8=1&format=json`;
  const data = (await fetchJson(fetchImpl, url, undefined, 3500)) as {
    query?: { search?: Array<{ title?: string; snippet?: string; pageid?: number }> };
  };
  const items = Array.isArray(data?.query?.search) ? data.query!.search! : [];
  const label = wikiLang === 'ar' ? 'ويكيبيديا' : 'Wikipedia';
  const out: LiveSearchResult[] = [];
  for (const item of items) {
    if (typeof item.title !== 'string' || !item.title.trim()) continue;
    const pageUrl = `https://${wikiLang}.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, '_'))}`;
    out.push({
      id: `wiki-${wikiLang}-${item.pageid ?? out.length}`,
      title: sanitizePlainText(item.title, 120),
      url: pageUrl,
      displayUrl: formatDisplayUrl(pageUrl),
      snippet: typeof item.snippet === 'string' ? sanitizePlainText(item.snippet, 260) : '',
      source: 'wikipedia',
      sourceLabel: label,
      kind: 'wiki',
    });
  }
  return out;
}

async function searchArchive(fetchImpl: FetchLike, query: string, limit = 5): Promise<LiveSearchResult[]> {
  const url = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(query)}&fl[]=identifier&fl[]=title&fl[]=description&fl[]=mediatype&rows=${limit}&output=json`;
  const data = (await fetchJson(fetchImpl, url, undefined, 3500)) as {
    response?: { docs?: Array<{ identifier?: string; title?: unknown; description?: unknown; mediatype?: unknown }> };
  };
  const docs = Array.isArray(data?.response?.docs) ? data.response!.docs! : [];
  const out: LiveSearchResult[] = [];
  for (const doc of docs) {
    if (typeof doc.identifier !== 'string' || !doc.identifier.trim()) continue;
    const pageUrl = `https://archive.org/details/${encodeURIComponent(doc.identifier.trim())}`;
    const rawTitle = Array.isArray(doc.title) ? String(doc.title[0] ?? '') : typeof doc.title === 'string' ? doc.title : doc.identifier;
    const rawDesc = Array.isArray(doc.description)
      ? String(doc.description[0] ?? '')
      : typeof doc.description === 'string'
        ? doc.description
        : '';
    const mediaType = typeof doc.mediatype === 'string' ? doc.mediatype : undefined;
    out.push({
      id: `archive-${doc.identifier}`,
      title: sanitizePlainText(rawTitle || doc.identifier, 120),
      url: pageUrl,
      displayUrl: formatDisplayUrl(pageUrl),
      snippet: sanitizePlainText(rawDesc || (mediaType ? `Internet Archive · ${mediaType}` : 'Internet Archive item'), 240),
      source: 'archive',
      sourceLabel: 'Archive.org',
      kind: 'archive',
      mediaType,
    });
  }
  return out;
}

async function searchGitHub(fetchImpl: FetchLike, query: string, limit = 3): Promise<LiveSearchResult[]> {
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&per_page=${limit}`;
  const data = (await fetchJson(fetchImpl, url, undefined, 3500)) as {
    items?: Array<{ id?: number; full_name?: string; html_url?: string; description?: string | null; stargazers_count?: number }>;
  };
  const items = Array.isArray(data?.items) ? data.items : [];
  const out: LiveSearchResult[] = [];
  for (const item of items) {
    const repoUrl = safeHttpUrl(item.html_url);
    if (!repoUrl || !item.full_name) continue;
    const stars = typeof item.stargazers_count === 'number' ? `★ ${item.stargazers_count.toLocaleString('en-US')} · ` : '';
    out.push({
      id: `gh-${item.id ?? out.length}`,
      title: sanitizePlainText(item.full_name, 100),
      url: repoUrl,
      displayUrl: formatDisplayUrl(repoUrl),
      snippet: `${stars}${sanitizePlainText(item.description || 'GitHub repository', 200)}`,
      source: 'github',
      sourceLabel: 'GitHub',
      kind: 'repo',
    });
  }
  return out;
}

const inFlightSearches = new Map<string, Promise<LiveSearchResponse>>();

export async function runLiveSearch(
  rawQuery: string,
  opts?: {
    lang?: string;
    engine?: string;
    env?: Record<string, string | undefined>;
    fetchImpl?: FetchLike;
  },
): Promise<LiveSearchResponse> {
  const query = rawQuery.trim().slice(0, 200);
  if (!query) {
    throw new Error('Search query is required.');
  }
  const env = opts?.env ?? process.env;
  const fetchImpl = opts?.fetchImpl ?? fetch;
  const engine = (opts?.engine || 'DUCKDUCKGO').toUpperCase();
  const queryIsArabic = hasArabicText(query);
  const preferArabic = queryIsArabic || opts?.lang === 'ar';

  const useDedup = !opts?.fetchImpl && !opts?.env;
  const dedupKey = `${preferArabic ? 'ar' : 'en'}|${engine}|${query.toLowerCase()}`;
  if (useDedup) {
    const existing = inFlightSearches.get(dedupKey);
    if (existing) return existing;
  }

  const job = (async (): Promise<LiveSearchResponse> => {
    const externalSearchUrl = buildExternalUrl(query, engine);
    const primaryWiki: 'ar' | 'en' = preferArabic ? 'ar' : 'en';
    const secondaryWiki: 'ar' | 'en' = primaryWiki === 'ar' ? 'en' : 'ar';

    const configuredWebProviders = getConfiguredWebProviders(env);
    const tasks: Array<{ source: LiveSearchSource; promise: Promise<LiveSearchResult[]> }> = [];

    // Full-web search APIs (all configured providers run in parallel on the server)
    const braveKey = readEnvTrimmed(env, 'BRAVE_SEARCH_API_KEY');
    if (braveKey) {
      tasks.push({ source: 'brave', promise: searchBrave(fetchImpl, braveKey, query, preferArabic, 10) });
    }
    const googleKey = readEnvTrimmed(env, 'GOOGLE_CSE_API_KEY');
    const googleCx = readEnvTrimmed(env, 'GOOGLE_CSE_CX');
    if (googleKey && googleCx) {
      tasks.push({ source: 'google', promise: searchGoogleCse(fetchImpl, googleKey, googleCx, query, preferArabic, 10) });
    }
    const serperKey = readEnvTrimmed(env, 'SERPER_API_KEY');
    if (serperKey) {
      tasks.push({ source: 'serper', promise: searchSerper(fetchImpl, serperKey, query, preferArabic, 10) });
    }
    const tavilyKey = readEnvTrimmed(env, 'TAVILY_API_KEY');
    if (tavilyKey) {
      tasks.push({ source: 'tavily', promise: searchTavily(fetchImpl, tavilyKey, query, 10) });
    }

    // Open public sources always complement full-web providers and keep search working out of the box
    tasks.push(
      { source: 'duckduckgo', promise: searchDuckDuckGo(fetchImpl, query) },
      { source: 'wikipedia', promise: searchWikipedia(fetchImpl, query, primaryWiki, 5) },
      { source: 'archive', promise: searchArchive(fetchImpl, query, 5) },
    );
    if (!queryIsArabic) {
      tasks.push({ source: 'github', promise: searchGitHub(fetchImpl, query, 3) });
    } else {
      tasks.push({ source: 'wikipedia', promise: searchWikipedia(fetchImpl, query, secondaryWiki, 2) });
    }

    const settled = await Promise.allSettled(tasks.map((t) => t.promise));
    const buckets = new Map<LiveSearchSource, LiveSearchResult[]>();
    const sourcesUsed = new Set<LiveSearchSource>();

    settled.forEach((res, idx) => {
      const src = tasks[idx].source;
      if (res.status === 'fulfilled' && res.value.length > 0) {
        sourcesUsed.add(src);
        const existing = buckets.get(src) ?? [];
        buckets.set(src, existing.concat(res.value));
      }
    });

    const maxResults = configuredWebProviders.length > 0 ? 36 : 18;
    const results = mergeAndRankSearchResults(buckets, maxResults);

    return {
      query,
      engine,
      externalSearchUrl,
      results,
      sourcesUsed: Array.from(sourcesUsed),
      configuredWebProviders,
      note:
        results.length === 0
          ? 'No results matched right now. Try shorter keywords or enter a website domain directly.'
          : undefined,
    };
  })();

  if (useDedup) {
    inFlightSearches.set(dedupKey, job);
  }
  try {
    return await job;
  } finally {
    if (useDedup && inFlightSearches.get(dedupKey) === job) {
      inFlightSearches.delete(dedupKey);
    }
  }
}
