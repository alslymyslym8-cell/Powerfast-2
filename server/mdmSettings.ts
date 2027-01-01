// The Mister Download Manager settings that Powerfast shows, checked before they are written into
// the engine's own list file (`downloads.json`). Everything else in that file is left as it is.
type Json = Record<string, unknown>;

type Rule =
  | { type: 'bool' }
  | { type: 'int'; min: number; max: number }
  | { type: 'text'; max?: number; lines?: boolean }
  | { type: 'enum'; values: readonly (string | number)[] }
  | { type: 'texts' }
  | { type: 'secret'; lines?: boolean };

const bool: Rule = { type: 'bool' };
const text: Rule = { type: 'text' };
const int = (min: number, max: number): Rule => ({ type: 'int', min, max });
const pick = (...values: (string | number)[]): Rule => ({ type: 'enum', values });

/** Every plain setting that can be changed here, by the engine's own name for it. */
export const SETTING_RULES: Record<string, Rule> = {
  // Connections and speed
  max_connections: int(1, 128),
  many_connections: bool,
  retry_failed: int(0, 100),
  speed_limit_on: bool,
  speed_limit_kb: int(1, 100_000_000),
  limiter_on_startup: bool,
  global_limit_on: bool,
  global_limit_kb: int(1, 100_000_000),
  limits_on: bool,
  limits_mb: int(1, 100_000_000),
  limits_hours: int(1, 1000),
  duplicate_action: pick(0, 1, 2, 3),
  user_agent: text,
  ignore_mtime: bool,
  set_creation_date: bool,
  mark_downloads: bool,
  one_folder: bool,
  stats_record: bool,
  // Proxy, DNS, network adapter
  proxy_mode: pick(0, 1, 2, 3),
  proxy_script: text,
  proxy_kind: pick('http', 'https', 'socks5', 'socks4'),
  proxy_host: text,
  proxy_port: text,
  proxy_user: text,
  proxy_pass: { type: 'secret' },
  proxy_http: bool,
  proxy_https: bool,
  proxy_ftp: bool,
  proxy_remote_dns: bool,
  dns_mode: pick(0, 1, 2, 3),
  dns_provider: pick('cloudflare', 'google', 'quad9', 'adguard', 'nextdns', 'custom'),
  dns_servers: text,
  dns_tls_name: text,
  dns_doh_url: text,
  dns_nextdns_id: text,
  dns_fallback: bool,
  net_adapter: text,
  ftp_passive: bool,
  // Archives
  extract_auto: bool,
  extract_delete: bool,
  extract_subfolder: pick(0, 1, 2),
  test_archives: bool,
  test_archives_gb: int(1, 10_000),
  archive_passwords: { type: 'secret', lines: true },
  // Video
  video_container: pick('mp4', 'mkv'),
  video_chapters: bool,
  video_split_chapters: bool,
  video_cover: bool,
  video_sound_language: text,
  // Torrents
  torrent_keep_sharing: bool,
  torrent_upload_auto: bool,
  torrent_metered_pause: bool,
  torrent_incoming: bool,
  torrent_upnp: bool,
  torrent_port: int(0, 65_535),
  torrent_utp: bool,
  torrent_dht: bool,
  torrent_lsd: bool,
  torrent_proxy: bool,
  torrent_encryption: pick('disabled', 'prefer', 'require'),
  torrent_blocklist: text,
  torrent_public_trackers: bool,
  torrent_public_trackers_url: text,
  torrent_extra_trackers: { type: 'texts' },
  torrent_banned: { type: 'texts' },
  torrent_excluded: { type: 'texts' },
  torrent_upload_on: bool,
  torrent_upload_kb: int(1, 100_000_000),
  torrent_stop_ratio_on: bool,
  torrent_stop_ratio: int(1, 100_000),
  torrent_stop_minutes_on: bool,
  torrent_stop_minutes: int(1, 10_000_000),
  torrent_stop_seeds_on: bool,
  torrent_stop_seeds: int(1, 100_000),
  torrent_create_folder: bool,
  torrent_stop_idle: bool,
  // Debrid
  debrid_on: bool,
  debrid_torrents: bool,
};

export const DEBRID_SERVICES = ['RealDebrid', 'AllDebrid', 'Premiumize', 'TorBox', 'MegaDebrid', 'DebridLink'] as const;

export interface EditableSettings {
  values: Json;
  /** Secrets are never sent back: only whether one is kept. */
  secrets: Record<string, boolean>;
  siteRules: Json[];
  siteLogins: Array<{ site: string; user: string; hasPassword: boolean }>;
  debridAccounts: Array<{ id: number; service: string; enabled: boolean; user: string; state: string }>;
  categories: Json[];
  queues: Json[];
}

export class SettingsError extends Error {
  readonly status = 400;
}

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const objects = (v: unknown): Json[] => (Array.isArray(v) ? v.filter(isObject) : []);
const bad = (name: string): never => {
  throw new SettingsError(`Invalid value for ${name}.`);
};

function str(value: unknown, name: string, { max = 2000, lines = false } = {}): string {
  if (typeof value !== 'string' || value.length > max) return bad(name);
  // eslint-disable-next-line no-control-regex
  if ((lines ? /[\u0000-\u0009\u000b-\u001f]/ : /[\u0000-\u001f]/).test(value)) return bad(name);
  return value;
}

function secret(value: unknown, name: string, lines = false): string {
  const v = str(value, name, { max: 8000, lines });
  // The engine's own markers for a secret kept elsewhere.
  return /^(keychain|dpapi|plain):/.test(v) ? bad(name) : v;
}

function whole(value: unknown, name: string, min: number, max: number): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : bad(name);
}

function flag(value: unknown, name: string): boolean {
  return typeof value === 'boolean' ? value : bad(name);
}

function check(name: string, rule: Rule, value: unknown): unknown {
  switch (rule.type) {
    case 'bool':
      return flag(value, name);
    case 'int':
      return whole(value, name, rule.min, rule.max);
    case 'enum':
      return rule.values.includes(value as string | number) ? value : bad(name);
    case 'text':
      return str(value, name, { max: rule.max, lines: rule.lines }).trim();
    case 'texts':
      if (!Array.isArray(value) || value.length > 1000) return bad(name);
      return value.map((v) => str(v, name).trim()).filter(Boolean);
    case 'secret':
      return secret(value, name, rule.lines);
  }
}

function clock(value: unknown, name: string): [number, number, number] | null {
  if (value === null) return null;
  if (!Array.isArray(value) || value.length !== 3) return bad(name);
  return [whole(value[0], name, 0, 23), whole(value[1], name, 0, 59), whole(value[2], name, 0, 59)];
}

export function readSettings(file: Json): EditableSettings {
  const s = isObject(file.settings) ? file.settings : {};
  const values: Json = {};
  const secrets: Record<string, boolean> = {};
  for (const [name, rule] of Object.entries(SETTING_RULES)) {
    if (rule.type === 'secret') secrets[name] = Boolean(s[name]);
    else if (name in s) values[name] = s[name];
  }
  return {
    values,
    secrets,
    siteRules: objects(s.site_rules).map(({ proxy_pass: pass, headers, ...rest }) => ({
      ...rest,
      // A header can hold a sign-in: only its name is shown.
      headers: Array.isArray(headers) ? headers.map((h) => [String((h as unknown[])[0]), null]) : [],
      hasProxyPassword: Boolean(pass),
    })),
    siteLogins: (Array.isArray(s.site_logins) ? s.site_logins : [])
      .filter(Array.isArray)
      .map((l) => ({ site: String(l[0]), user: String(l[1]), hasPassword: Boolean(l[2]) })),
    debridAccounts: objects(s.debrid_accounts).map((a) => ({
      id: Number(a.id),
      service: String(a.service),
      enabled: a.enabled !== false,
      user: String(a.user ?? ''),
      state: String(a.state ?? ''),
    })),
    categories: objects(s.custom_categories),
    queues: objects(file.queues).map((q) => ({
      name: q.name,
      files_at_once: q.files_at_once,
      sync: q.sync,
      schedule: q.schedule,
    })),
  };
}

function siteRules(patch: unknown, old: Json[]): Json[] {
  if (!Array.isArray(patch) || patch.length > 200) return bad('siteRules');
  return patch.map((r) => {
    if (!isObject(r)) return bad('siteRules');
    const site = str(r.site, 'site').trim() || bad('site');
    const before = old.find((o) => o.site === site);
    const oldHeaders = (Array.isArray(before?.headers) ? before.headers : []) as [string, string][];
    if (!Array.isArray(r.headers)) return bad('headers');
    const headers = r.headers.map((h) => {
      if (!Array.isArray(h) || h.length !== 2) return bad('headers');
      const name = str(h[0], 'headers').trim();
      if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name)) return bad('headers');
      // null: the value shown as kept, unchanged.
      if (h[1] === null) return oldHeaders.find((o) => o[0] === name) ?? bad('headers');
      return [name, str(h[1], 'headers', { max: 8000 })];
    });
    const rule: Json = {
      ...before,
      site,
      user_agent: str(r.user_agent ?? '', 'user_agent').trim(),
      browser_like: flag(r.browser_like ?? false, 'browser_like'),
      headers,
    };
    if (r.proxy === null || r.proxy === undefined) delete rule.proxy;
    else rule.proxy = str(r.proxy, 'proxy').trim();
    return rule;
  });
}

function siteLogins(patch: unknown, old: unknown): unknown[] {
  if (!Array.isArray(patch) || patch.length > 500) return bad('siteLogins');
  const kept = (Array.isArray(old) ? old : []).filter(Array.isArray);
  return patch.map((l) => {
    if (!isObject(l)) return bad('siteLogins');
    const site = str(l.site, 'site').trim() || bad('site');
    const user = str(l.user, 'user');
    if (typeof l.password === 'string') return [site, user, secret(l.password, 'password')];
    return kept.find((o) => o[0] === site && o[1] === user) ?? bad('password');
  });
}

function debridAccounts(patch: unknown, old: Json[]): Json[] {
  if (!Array.isArray(patch) || patch.length > 20) return bad('debridAccounts');
  let next = Math.max(0, ...old.map((a) => Number(a.id) || 0)) + 1;
  return patch.map((a) => {
    if (!isObject(a)) return bad('debridAccounts');
    const enabled = flag(a.enabled ?? true, 'enabled');
    const before = old.find((o) => o.id === a.id);
    if (before) return { ...before, enabled };
    if (!(DEBRID_SERVICES as readonly unknown[]).includes(a.service)) return bad('service');
    const token = secret(a.token, 'token').trim() || bad('token');
    return {
      id: next++,
      service: a.service,
      enabled,
      user: '',
      state: '',
      secret: JSON.stringify({ kind: 'token', token }),
    };
  });
}

function categories(patch: unknown, old: Json[]): Json[] {
  if (!Array.isArray(patch) || patch.length > 100) return bad('categories');
  let next = Math.max(0, ...old.map((c) => Number(c.id) || 0)) + 1;
  return patch.map((c) => {
    if (!isObject(c)) return bad('categories');
    const before = old.find((o) => o.id === c.id);
    return {
      folder: null,
      ...before,
      id: before ? before.id : next++,
      name: str(c.name, 'name', { max: 100 }).trim() || bad('name'),
      types: str(c.types ?? '', 'types').trim(),
      sites: str(c.sites ?? '', 'sites').trim(),
    };
  });
}

function queues(patch: unknown, old: Json[]): Json[] {
  if (!Array.isArray(patch) || patch.length > 100) return bad('queues');
  const result = old.map((q) => ({ ...q }));
  for (const q of patch) {
    if (!isObject(q)) return bad('queues');
    const name = str(q.name, 'queue', { max: 100 }).trim() || bad('queue');
    let target: Json | undefined = result.find((o) => o.name === name);
    if (q.remove === true) {
      // The two built-in queues stay, and so does one that still holds downloads.
      const at = target ? result.indexOf(target) : -1;
      if (at < 0) continue;
      if (at < 2 || (Array.isArray(target?.items) && target.items.length > 0)) return bad('queue');
      result.splice(at, 1);
      continue;
    }
    if (!target) {
      target = { name, items: [], sync: false, running: false };
      result.push(target);
    }
    target.files_at_once = whole(q.files_at_once ?? target.files_at_once ?? 4, 'files_at_once', 1, 100);
    if (q.schedule !== undefined) {
      const s = isObject(q.schedule) ? q.schedule : bad('schedule');
      const days = s.days;
      if (!Array.isArray(days) || days.length !== 7 || days.some((d) => typeof d !== 'boolean')) return bad('days');
      // Shutting the computer down and opening files when done are left out on purpose.
      target.schedule = {
        ...(isObject(target.schedule) ? target.schedule : {}),
        start_on_startup: flag(s.start_on_startup ?? false, 'start_on_startup'),
        start_at: clock(s.start_at ?? null, 'start_at'),
        stop_at: clock(s.stop_at ?? null, 'stop_at'),
        days,
        retries: s.retries === null || s.retries === undefined ? null : whole(s.retries, 'retries', 0, 1000),
      };
    }
  }
  return result;
}

/** A copy of the list file with `patch` applied; throws, changing nothing, on a bad value. */
export function applySettings(file: Json, patch: unknown): Json {
  if (!isObject(patch)) return bad('settings');
  const settings: Json = { ...(isObject(file.settings) ? file.settings : {}) };
  const next: Json = { ...file, settings };
  if (patch.values !== undefined) {
    if (!isObject(patch.values)) return bad('values');
    for (const [name, value] of Object.entries(patch.values)) {
      const rule = Object.hasOwn(SETTING_RULES, name) ? SETTING_RULES[name] : undefined;
      if (!rule) return bad(name.slice(0, 60));
      settings[name] = check(name, rule, value);
    }
    if (patch.values.torrent_keep_sharing !== undefined) settings.torrent_share_asked = true;
  }
  if (patch.siteRules !== undefined) settings.site_rules = siteRules(patch.siteRules, objects(settings.site_rules));
  if (patch.siteLogins !== undefined) settings.site_logins = siteLogins(patch.siteLogins, settings.site_logins);
  if (patch.debridAccounts !== undefined) {
    settings.debrid_accounts = debridAccounts(patch.debridAccounts, objects(settings.debrid_accounts));
  }
  if (patch.categories !== undefined) settings.custom_categories = categories(patch.categories, objects(settings.custom_categories));
  if (patch.queues !== undefined) next.queues = queues(patch.queues, objects(file.queues));
  return next;
}
