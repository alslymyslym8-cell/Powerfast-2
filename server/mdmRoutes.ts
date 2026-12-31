// /api/mdm: the Mister Download Manager engine behind Powerfast's own server (server/mdmEngine.ts).
import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import path from 'node:path';
import express from 'express';
import { MdmEngine, MdmError, gidOf, resolveInside } from './mdmEngine';

type Json = Record<string, unknown>;

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
const TICKET_MS = 60_000;

function sameText(a: string, b: string): boolean {
  const hash = (t: string) => crypto.createHash('sha256').update(t).digest();
  return crypto.timingSafeEqual(hash(a), hash(b));
}

/**
 * The engine writes files and sees every download, so it answers only this computer's own browser,
 * or a caller with MDM_ACCESS_KEY. A page of another site gets neither: the Host must be local
 * (DNS rebinding) and a browser's Origin must be ours.
 */
export function mayUseEngine(
  req: { headers: express.Request['headers']; socket: { remoteAddress?: string } },
  accessKey: string,
): boolean {
  const given = req.headers['x-powerfast-mdm-key'];
  if (accessKey) return typeof given === 'string' && sameText(given, accessKey);
  const host = req.headers.host || '';
  if (!LOOPBACK.has(req.socket.remoteAddress || '') || !LOCAL_HOST.test(host)) return false;
  // Behind a proxy on this computer, everyone would look local.
  if (req.headers['x-forwarded-for'] || req.headers.forwarded) return false;
  const site = req.headers['sec-fetch-site'];
  if (site !== undefined && site !== 'same-origin' && site !== 'none') return false;
  const origin = req.headers.origin;
  return origin === undefined || origin === `http://${host}`;
}

const body = (req: express.Request): Json =>
  req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body) ? (req.body as Json) : {};

function optional(value: unknown, name: string, max = 4000): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  // eslint-disable-next-line no-control-regex
  if (typeof value !== 'string' || value.length > max || /[\u0000-\u001f]/.test(value)) {
    throw new MdmError(`Invalid value for ${name}.`);
  }
  return value.trim() || undefined;
}

function count(value: unknown, name: string, min: number, max: number): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new MdmError(`Invalid value for ${name}.`);
  }
  return value;
}

function fileName(value: unknown): string | undefined {
  const name = optional(value, 'name', 200);
  if (name && (/[\\/]/.test(name) || name === '.' || name === '..')) throw new MdmError('Invalid value for name.');
  return name;
}

function idsOf(value: unknown): number[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 5000 || !value.every((v) => Number.isSafeInteger(v) && v >= 0)) {
    throw new MdmError('Invalid value for ids.');
  }
  return value as number[];
}

const HASH = /^((md5|sha-?1|sha-?256|sha-?512|crc32):)?[0-9a-f]{8,128}$/i;
const SELECTOR = /^[\w:[\]<>=^+/*.,!?~$ -]{1,300}$/;
const LANGS = /^[\w.,-]{1,200}$/;

export interface MdmRouteOptions {
  engine: MdmEngine;
  accessKey: string;
  /** Throws for an address the app may not fetch (private networks). */
  checkUrl: (url: string) => Promise<void>;
}

export function createMdmRouter({ engine, accessKey, checkUrl }: MdmRouteOptions): express.Router {
  const router = express.Router();
  const tickets = new Map<string, { file: string; until: number }>();

  /** A web, FTP or magnet address, checked; never something a program could read as an option. */
  async function address(value: unknown, { magnet = false } = {}): Promise<string> {
    const url = optional(value, 'url', 16_000);
    if (!url) throw new MdmError('An address is needed.');
    if (/^magnet:\?/i.test(url)) {
      if (magnet) return url;
      throw new MdmError('A magnet link is not accepted here.');
    }
    if (!URL.canParse(url)) throw new MdmError('Not a valid address.');
    const parsed = new URL(url);
    if (!['http:', 'https:', 'ftp:', 'ftps:'].includes(parsed.protocol)) throw new MdmError('Not a supported address.');
    // The check knows web addresses only; an FTP one is checked by its host.
    await checkUrl(parsed.protocol.startsWith('ftp') ? `http://${parsed.host.replace(/:\d+$/, '')}/` : url);
    return parsed.href;
  }

  const answer =
    (work: (req: express.Request) => Promise<unknown>): express.RequestHandler =>
    async (req, res) => {
      try {
        res.json(await work(req));
      } catch (err) {
        const status = typeof (err as { status?: unknown }).status === 'number' ? (err as { status: number }).status : 400;
        res.status(status).json({ error: err instanceof Error ? err.message : 'The request failed.' });
      }
    };

  // A ticket, taken with the caller's right to the engine, lets the browser save one file itself.
  router.get('/file/:ticket', async (req, res) => {
    const ticket = tickets.get(req.params.ticket);
    tickets.delete(req.params.ticket);
    if (!ticket || ticket.until < Date.now()) {
      res.status(404).json({ error: 'This link has expired.' });
      return;
    }
    res.download(ticket.file, path.basename(ticket.file), { dotfiles: 'allow' }, (err) => {
      if (err && !res.headersSent) res.status(404).json({ error: 'The file is not there any more.' });
    });
  });

  router.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    if (mayUseEngine(req, accessKey)) next();
    else res.status(accessKey ? 401 : 403).json({ code: accessKey ? 'key-needed' : 'local-only', error: 'The engine is not open to this caller.' });
  });

  router.get('/status', answer(async () => engine.status()));
  router.post('/start', answer(async () => (await engine.start(), engine.status())));
  router.post('/stop', answer(async () => (await engine.stop(), engine.status())));
  router.get('/list', answer(() => engine.list()));

  router.post(
    '/add',
    answer(async (req) => {
      const b = body(req);
      const url = await address(b.url, { magnet: true });
      const name = fileName(b.name);
      const checksum = optional(b.checksum, 'checksum');
      if (checksum && !HASH.test(checksum)) throw new MdmError('Invalid value for checksum.');
      const connections = count(b.connections, 'connections', 1, 128);
      const limitKb = count(b.limitKb, 'limitKb', 1, 100_000_000);
      const proxy = optional(b.proxy, 'proxy');
      const headers = Array.isArray(b.headers) ? b.headers.map((h) => optional(h, 'headers', 8000)).filter(Boolean) : [];
      const common = {
        referer: optional(b.referer, 'referer'),
        userAgent: optional(b.userAgent, 'userAgent'),
        cookie: optional(b.cookie, 'cookie', 16_000),
      };
      if (/^magnet:/i.test(url) || connections || limitKb || proxy || headers.length) {
        // Per-download options are taken by the engine's aria2 interface.
        if (b.category || b.queue) throw new MdmError('A category or queue cannot be combined with a magnet link, connections, limit, proxy or headers.');
        const options: Json = { pause: b.later === true ? 'true' : 'false' };
        if (name) options.out = name;
        if (connections) Object.assign(options, { split: String(connections), 'max-connection-per-server': String(connections) });
        if (limitKb) options['max-download-limit'] = `${limitKb}K`;
        if (proxy) options['all-proxy'] = proxy;
        if (common.referer) options.referer = common.referer;
        if (common.userAgent) options['user-agent'] = common.userAgent;
        const lines = common.cookie ? [...headers, `Cookie: ${common.cookie}`] : headers;
        if (lines.length) options.header = lines;
        if (checksum) options.checksum = aria2Checksum(checksum);
        return { ok: true, gid: await engine.aria2('aria2.addUri', [url], options) };
      }
      return engine.ipc({
        url,
        name,
        checksum,
        silent: true,
        later: b.later === true,
        category: optional(b.category, 'category'),
        queue: optional(b.queue, 'queue'),
        referer: common.referer,
        user_agent: common.userAgent,
        cookies: common.cookie,
        id: crypto.randomUUID(),
      });
    }),
  );

  router.post(
    '/torrent-file',
    express.raw({ type: 'application/x-bittorrent', limit: '10mb' }),
    answer(async (req) => {
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) throw new MdmError('An empty .torrent file.');
      const files = typeof req.query.files === 'string' ? req.query.files : '';
      if (files && !/^\d+(-\d+)?(,\d+(-\d+)?)*$/.test(files)) throw new MdmError('Invalid value for files.');
      const options = files ? { 'select-file': files } : {};
      return { ok: true, gid: await engine.aria2('aria2.addTorrent', req.body.toString('base64'), [], options) };
    }),
  );

  router.post(
    '/action',
    answer(async (req) => {
      const b = body(req);
      switch (b.action) {
        case 'pause':
        case 'start':
        case 'remove':
        case 'delete':
          return engine.ipc({ action: b.action, ids: idsOf(b.ids) });
        case 'redownload':
          return engine.ipc({ recent_act: { act: 'redownload', id: idsOf(b.ids)[0] } });
        case 'clear-done':
          return engine.ipc({ recent_act: { act: 'clear-done', id: 0 } });
        case 'start_queue':
        case 'stop_queue':
          return engine.ipc({ action: b.action, queue: optional(b.queue, 'queue') });
        default:
          throw new MdmError('Unknown action.');
      }
    }),
  );

  // Limits that apply at once, without a restart. 0: no limit.
  router.get(
    '/limits',
    answer(async () => {
      const o = await engine.aria2<Record<string, string>>('aria2.getGlobalOption');
      return {
        globalKb: Math.round(Number(o['max-overall-download-limit'] || 0) / 1024),
        atOnce: Number(o['max-concurrent-downloads'] || 0),
      };
    }),
  );
  router.post(
    '/limits',
    answer(async (req) => {
      const b = body(req);
      const id = count(b.id, 'id', 0, Number.MAX_SAFE_INTEGER);
      const options: Record<string, string> = {};
      if (id !== undefined) {
        const kb = count(b.limitKb, 'limitKb', 0, 100_000_000);
        const connections = count(b.connections, 'connections', 1, 128);
        if (kb !== undefined) options['max-download-limit'] = `${kb}K`;
        if (connections) Object.assign(options, { split: String(connections), 'max-connection-per-server': String(connections) });
        const item = await engine.download(id);
        await engine.aria2('aria2.changeOption', await gidFor(item.id, item.path, item.url), options);
      } else {
        const kb = count(b.globalKb, 'globalKb', 0, 100_000_000);
        const atOnce = count(b.atOnce, 'atOnce', 1, 100);
        if (kb !== undefined) options['max-overall-download-limit'] = `${kb}K`;
        if (atOnce) options['max-concurrent-downloads'] = String(atOnce);
        await engine.aria2('aria2.changeGlobalOption', options);
      }
      return { ok: true };
    }),
  );

  /** A download added over aria2's interface keeps the GID it got there; others are made from the id. */
  async function gidFor(id: number, file: string, url: string): Promise<string> {
    const own = gidOf(id);
    try {
      await engine.aria2('aria2.tellStatus', own, ['gid']);
      return own;
    } catch {
      const keys = ['gid', 'files'];
      type Row = { gid: string; files?: Array<{ path?: string; uris?: Array<{ uri?: string }> }> };
      const rows = (
        await Promise.all([
          engine.aria2<Row[]>('aria2.tellActive', keys),
          engine.aria2<Row[]>('aria2.tellWaiting', 0, 1000, keys),
          engine.aria2<Row[]>('aria2.tellStopped', 0, 1000, keys),
        ])
      ).flat();
      const same = rows.filter((r) => r.files?.some((f) => f.path === file || (f.path?.startsWith(file + path.sep) ?? false)));
      const exact = same.length > 1 ? same.filter((r) => r.files?.some((f) => f.uris?.some((u) => u.uri === url))) : same;
      if (exact.length !== 1) throw new MdmError('This download could not be told apart from another.', 409);
      return exact[0].gid;
    }
  }

  // ---- Videos: qualities, subtitles, thumbnail ----
  router.post(
    '/video/lookup',
    answer(async (req) => {
      const b = body(req);
      const page = await address(b.url);
      return engine.ipc({ video_lookup: { address: page, silent: true }, referer: page, cookies: optional(b.cookie, 'cookie', 16_000) });
    }),
  );
  router.get('/video/:token', answer((req) => engine.ipc({ video_poll: String(req.params.token) })));
  router.post(
    '/video/pick',
    answer(async (req) => {
      const b = body(req);
      const token = optional(b.token, 'token', 200);
      const choice = count(b.choice, 'choice', 0, 100_000);
      return engine.ipc({
        video_pick: {
          token,
          choice: choice ?? 0,
          sub_lang: optional(b.subLang, 'subLang', 100),
          sub_auto: typeof b.subAuto === 'boolean' ? b.subAuto : undefined,
          subs_only: b.only === 'subs',
          thumb_only: b.only === 'thumb',
        },
      });
    }),
  );

  // ---- Work the engine's command line does: each is a job with its own output ----
  router.get('/jobs', answer(async () => ({ jobs: engine.listJobs() })));
  router.delete('/jobs/:id', answer(async (req) => (engine.endJob(String(req.params.id)), { ok: true })));
  router.post(
    '/jobs',
    answer(async (req) => {
      const b = body(req);
      const kind = String(b.kind);
      const out = ['-o', engine.downloadsDir];
      const url = () => address(b.url);
      const videoArgs = () => {
        const args: string[] = [];
        const quality = optional(b.quality, 'quality', 300);
        const subs = optional(b.subs, 'subs', 200);
        const template = optional(b.nameTemplate, 'nameTemplate', 200);
        if (quality) {
          if (!SELECTOR.test(quality) || quality.startsWith('-')) throw new MdmError('Invalid value for quality.');
          args.push('-f', quality);
        }
        if (subs) {
          if (!LANGS.test(subs) || subs.startsWith('-')) throw new MdmError('Invalid value for subs.');
          args.push('--subs', subs);
        }
        if (b.autoSubs === true) args.push('--auto-subs');
        if (b.embedSubs === true) args.push('--embed-subs');
        if (b.splitChapters === true) args.push('--split-chapters');
        if (b.container === 'mkv') args.push('--container', 'mkv');
        if (template) {
          if (template.startsWith('-') || /[\\/]/.test(template)) throw new MdmError('Invalid value for nameTemplate.');
          args.push('--name-template', template);
        }
        return args;
      };
      const range = () => {
        const from = count(b.from, 'from', 1, 1_000_000);
        const n = count(b.count, 'count', 1, 100_000);
        return [...(from ? ['--from', String(from)] : []), ...(n ? ['--count', String(n)] : [])];
      };
      await fsp.mkdir(engine.downloadsDir, { recursive: true });
      switch (kind) {
        case 'video-info': {
          const page = await url();
          return engine.startJob(kind, page, ['video-info', page]);
        }
        case 'video-get': {
          const page = await url();
          return engine.startJob(kind, page, ['video-get', page, ...videoArgs(), ...out]);
        }
        case 'playlist-info': {
          const page = await url();
          return engine.startJob(kind, page, ['playlist-info', page, ...range()]);
        }
        case 'playlist-get': {
          const page = await url();
          return engine.startJob(kind, page, ['playlist-get', page, ...videoArgs(), ...range(), ...out]);
        }
        case 'gallery-get': {
          const page = await url();
          const limit = count(b.count, 'count', 1, 100_000);
          return engine.startJob(kind, page, ['gallery-get', page, ...(limit ? ['--limit', String(limit)] : []), ...out]);
        }
        case 'mirrors-get': {
          const file = await url();
          const mirrors = Array.isArray(b.mirrors) ? b.mirrors.slice(0, 20) : [];
          const args = ['get', file, ...out];
          for (const m of mirrors) args.push('--mirror', await address(m));
          const checksum = optional(b.checksum, 'checksum');
          if (checksum) {
            if (!HASH.test(checksum)) throw new MdmError('Invalid value for checksum.');
            args.push('--checksum', checksum);
          }
          return engine.startJob(kind, file, args);
        }
        case 'torrent-info': {
          const source = await address(b.url, { magnet: true });
          if (!/^magnet:/i.test(source)) throw new MdmError('A magnet link is needed.');
          return engine.startJob(kind, source.slice(0, 200), ['torrent-info', source]);
        }
        case 'torrent-get': {
          const source = await address(b.url, { magnet: true });
          if (!/^magnet:/i.test(source)) throw new MdmError('A magnet link is needed.');
          const files = optional(b.files, 'files', 2000);
          if (files && !/^\d+(,\d+)*$/.test(files)) throw new MdmError('Invalid value for files.');
          return engine.startJob(kind, source.slice(0, 200), ['torrent-get', source, ...(files ? ['--files', files] : []), ...out]);
        }
        case 'torrent-create': {
          const source = await resolveInside(engine.downloadsDir, optional(b.path, 'path') || '.');
          const base = await fsp.realpath(engine.downloadsDir);
          if (source === base) throw new MdmError('Choose a file or folder inside the downloads folder.');
          return engine.startJob(kind, path.relative(base, source), ['torrent-create', source, '-o', path.join(base, `${path.basename(source)}.torrent`)]);
        }
        case 'install-ytdlp':
        case 'install-ffmpeg':
        case 'install-gallery-dl':
        case 'install-js-runtime':
        case 'update-helpers':
          return engine.startJob(kind, kind, [kind]);
        default:
          throw new MdmError('Unknown job.');
      }
    }),
  );

  // ---- Files on the server ----
  async function filesOf(id: number): Promise<string[]> {
    const item = await engine.download(id);
    if (item.status !== 'Complete') throw new MdmError('The download is not complete yet.', 409);
    const real = await resolveInside(engine.downloadsDir, item.path).catch((err: unknown) => {
      throw err instanceof MdmError ? err : new MdmError('The file is not there any more.', 404);
    });
    if ((await fsp.stat(real)).isFile()) return [real];
    const entries = await fsp.readdir(real, { recursive: true, withFileTypes: true });
    return entries
      .filter((e) => e.isFile())
      .map((e) => path.join(e.parentPath, e.name))
      .sort()
      .slice(0, 5000);
  }
  router.get(
    '/files/:id',
    answer(async (req) => {
      const files = await filesOf(Number(req.params.id));
      const base = await fsp.realpath(engine.downloadsDir);
      return { files: files.map((f) => path.relative(base, f)) };
    }),
  );
  router.post(
    '/files/:id/ticket',
    answer(async (req) => {
      const files = await filesOf(Number(req.params.id));
      const file = files[count(body(req).index, 'index', 0, 5000) ?? 0];
      if (!file) throw new MdmError('No such file.', 404);
      for (const [key, t] of tickets) if (t.until < Date.now()) tickets.delete(key);
      const ticket = crypto.randomBytes(24).toString('base64url');
      tickets.set(ticket, { file, until: Date.now() + TICKET_MS });
      return { url: `/api/mdm/file/${ticket}` };
    }),
  );

  // ---- Settings, and other devices ----
  router.get('/settings', answer(() => engine.settings()));
  router.put(
    '/settings',
    answer((req) => engine.updateSettings(body(req))),
  );
  router.post('/pair', answer(() => engine.ipc({ pair: true })));
  router.get('/devices', answer(() => engine.ipc({ send_to: { do: 'devices' } })));
  router.post(
    '/devices',
    answer(async (req) => {
      const b = body(req);
      const device = optional(b.device, 'device', 200);
      if (b.action === 'pair') {
        const where = optional(b.address, 'address', 300);
        const code = optional(b.code, 'code', 30);
        if (!where || !code) throw new MdmError('The device address and its code are needed.');
        return engine.ipc({ send_to: { do: 'pair', address: where, code } });
      }
      if (!device) throw new MdmError('A device is needed.');
      if (b.action === 'send') {
        const url = b.url ? await address(b.url, { magnet: true }) : undefined;
        return engine.ipc({ send_to: { do: 'send', device, ids: url ? [] : idsOf(b.ids), url } });
      }
      if (b.action === 'forget') return engine.ipc({ send_to: { do: 'forget', device } });
      throw new MdmError('Unknown action.');
    }),
  );

  return router;
}

/** `sha256:…` or a bare value as aria2 writes it: `sha-256=…`. */
export function aria2Checksum(value: string): string {
  const byLength: Record<number, string> = { 32: 'md5', 40: 'sha-1', 64: 'sha-256', 128: 'sha-512' };
  const digest = value.slice(value.indexOf(':') + 1);
  const type = byLength[digest.length];
  if (!type) throw new MdmError('This checksum type cannot be combined with these options.');
  return `${type}=${digest.toLowerCase()}`;
}
