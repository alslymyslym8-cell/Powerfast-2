// The engine's RSS feeds for torrents (`rss.json` in its data folder), checked before writing.
import { SettingsError } from './mdmSettings';

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const objects = (v: unknown): Json[] => (Array.isArray(v) ? v.filter(isObject) : []);
const bad = (name: string): never => {
  throw new SettingsError(`Invalid value for ${name}.`);
};

export interface RssView {
  minutes: number;
  feeds: Array<{ id: number; url: string; title: string; error: string | null; articles: Array<{ title: string; torrent: string }> }>;
  rules: Json[];
}

export function readRss(file: Json): RssView {
  return {
    minutes: typeof file.minutes === 'number' ? file.minutes : 30,
    feeds: objects(file.feeds).map((f) => ({
      id: Number(f.id),
      url: String(f.url),
      title: String(f.title ?? ''),
      error: typeof f.error === 'string' ? f.error : null,
      articles: objects(f.articles)
        .slice(0, 30)
        .map((a) => ({ title: String(a.title), torrent: String(a.torrent ?? '') })),
    })),
    rules: objects(file.rules).map(({ id, name, enabled, must, must_not, regex, episodes, feeds, later }) => ({
      id, name, enabled, must, must_not, regex, episodes, feeds, later,
    })),
  };
}

const short = (v: unknown, name: string): string =>
  typeof v === 'string' && v.length <= 1000 && !/[\r\n\0]/.test(v) ? v.trim() : bad(name);
const flag = (v: unknown, name: string): boolean => (typeof v === 'boolean' ? v : bad(name));

/** A copy of `rss.json` with the feeds and rules of `patch`; what the engine learnt is kept. */
export function applyRss(file: Json, patch: unknown): Json {
  if (!isObject(patch)) return bad('rss');
  const oldFeeds = objects(file.feeds);
  const oldRules = objects(file.rules);
  let next = Math.max(Number(file.next_id) || 1, ...[...oldFeeds, ...oldRules].map((x) => (Number(x.id) || 0) + 1));
  const result: Json = { ...file };
  if (patch.minutes !== undefined) {
    const m = patch.minutes;
    result.minutes = typeof m === 'number' && Number.isInteger(m) && m >= 5 && m <= 10_080 ? m : bad('minutes');
  }
  if (patch.feeds !== undefined) {
    if (!Array.isArray(patch.feeds) || patch.feeds.length > 200) return bad('feeds');
    result.feeds = patch.feeds.map((f) => {
      if (!isObject(f)) return bad('feeds');
      const url = short(f.url, 'feed url');
      if (!/^https?:\/\//i.test(url) || !URL.canParse(url)) return bad('feed url');
      return oldFeeds.find((o) => o.id === f.id && o.url === url) ?? { id: next++, url };
    });
  }
  const feedIds = new Set(objects(result.feeds).map((f) => f.id));
  if (patch.rules !== undefined) {
    if (!Array.isArray(patch.rules) || patch.rules.length > 200) return bad('rules');
    result.rules = patch.rules.map((r) => {
      if (!isObject(r)) return bad('rules');
      const before = oldRules.find((o) => o.id === r.id);
      return {
        ...before,
        id: before ? before.id : next++,
        name: short(r.name, 'rule name') || bad('rule name'),
        enabled: flag(r.enabled ?? true, 'enabled'),
        must: short(r.must ?? '', 'must'),
        must_not: short(r.must_not ?? '', 'must_not'),
        regex: flag(r.regex ?? false, 'regex'),
        episodes: short(r.episodes ?? '', 'episodes'),
        feeds: Array.isArray(r.feeds) ? r.feeds : [],
        later: flag(r.later ?? false, 'later'),
      };
    });
  }
  // A rule whose feeds are all gone is turned off: with none named it would watch every feed.
  result.rules = objects(result.rules).map((r) => {
    const named = Array.isArray(r.feeds) ? r.feeds : [];
    const left = named.filter((id) => feedIds.has(id));
    return named.length > 0 && left.length === 0 ? { ...r, feeds: [], enabled: false, feeds_gone: true } : { ...r, feeds: left };
  });
  result.next_id = next;
  return result;
}
