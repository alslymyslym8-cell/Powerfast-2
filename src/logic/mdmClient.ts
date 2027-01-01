// Browser side of /api/mdm (server/mdmRoutes.ts): the Mister Download Manager engine.
const KEY_STORE = 'powerfast.mdmAccessKey';

export class MdmApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

export function getMdmKey(): string {
  try {
    return localStorage.getItem(KEY_STORE) ?? '';
  } catch {
    return '';
  }
}

export function setMdmKey(key: string): void {
  try {
    if (key) localStorage.setItem(KEY_STORE, key);
    else localStorage.removeItem(KEY_STORE);
  } catch {
    // Private mode: the key lasts for this page only.
  }
}

export async function mdm<T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  const key = getMdmKey();
  if (key) headers['X-PowerFast-MDM-Key'] = key;
  let payload: BodyInit | undefined;
  if (body instanceof Blob) {
    headers['Content-Type'] = 'application/x-bittorrent';
    payload = body;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`/api/mdm${path}`, { method, headers, body: payload });
  const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
  if (!res.ok) throw new MdmApiError(data.error || `HTTP ${res.status}`, res.status, data.code);
  return data as T;
}

export interface MdmStatus {
  state: 'missing' | 'stopped' | 'starting' | 'running' | 'error';
  error: string | null;
  downloadsDir: string;
  remoteControl: boolean;
  runningJobs: number;
  log: string[];
}

export interface MdmDownload {
  id: number;
  file: string;
  url: string;
  status: 'Queued' | 'Downloading' | 'Stopped' | 'Complete' | 'Error' | string;
  size: number | null;
  downloaded: number;
  speed: number;
  left?: number | null;
  error?: string | null;
  kind?: string | null;
  category?: string;
  redownload?: boolean;
}

export interface MdmList {
  downloads: MdmDownload[];
  speed: number;
  queues: Array<{ name: string; running: boolean; ids: number[] }>;
  categories: Array<{ key: string; name: string }>;
  free: number | null;
}

export interface MdmJob {
  id: string;
  kind: string;
  label: string;
  state: 'running' | 'done' | 'failed' | 'cancelled';
  output: string[];
}

export interface MdmVideoAnswer {
  state: string;
  token?: string | null;
  title?: string | null;
  message?: string | null;
  reason?: string | null;
  notice?: { text: string } | null;
  choices?: Array<{ label: string; size?: number | null; approx?: boolean; audio?: boolean; silent?: boolean }>;
  subtitles?: Array<{ code: string; label: string; automatic: boolean }>;
  subs_only?: boolean;
  thumb_only?: boolean;
}

export interface MdmQueueSettings {
  name: string;
  files_at_once: number;
  schedule: {
    start_on_startup: boolean;
    start_at: [number, number, number] | null;
    stop_at: [number, number, number] | null;
    days: boolean[];
    retries: number | null;
  };
  remove?: boolean;
}

export interface MdmSettings {
  values: Record<string, unknown>;
  secrets: Record<string, boolean>;
  siteRules: Array<{
    site: string;
    user_agent: string;
    browser_like: boolean;
    headers: Array<[string, string | null]>;
    proxy?: string | null;
  }>;
  siteLogins: Array<{ site: string; user: string; hasPassword?: boolean; password?: string }>;
  debridAccounts: Array<{ id?: number; service: string; enabled: boolean; user?: string; state?: string; token?: string }>;
  categories: Array<{ id?: number; name: string; types: string; sites: string }>;
  queues: MdmQueueSettings[];
  rss: {
    minutes: number;
    feeds: Array<{ id?: number; url: string; title?: string; error?: string | null; articles?: Array<{ title: string }> }>;
    rules: Array<{
      id?: number;
      name: string;
      enabled: boolean;
      must: string;
      must_not: string;
      regex: boolean;
      episodes: string;
      feeds: number[];
      later: boolean;
    }>;
  };
}
