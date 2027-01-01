// Run: npx tsx server/mdm.test.ts
// The last group drives the real engine and is skipped when it is not built (MDM_BIN_DIR or npm run mdm:build).
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { MdmEngine, findMdmBinaries, gidOf, resolveInside } from './mdmEngine';
import { aria2Checksum, createMdmRouter, mayUseEngine } from './mdmRoutes';
import { applySettings, readSettings } from './mdmSettings';
import { applyRss, readRss } from './mdmRss';

const local = (headers: Record<string, string> = {}, remoteAddress = '127.0.0.1') => ({
  headers: { host: 'localhost:3000', ...headers },
  socket: { remoteAddress },
});

describe('who may use the engine', () => {
  it('lets this computer in and keeps others out', () => {
    assert.equal(mayUseEngine(local(), ''), true);
    assert.equal(mayUseEngine(local({}, '192.168.1.7'), ''), false);
    assert.equal(mayUseEngine(local({ host: 'evil.example' }), ''), false);
    assert.equal(mayUseEngine(local({ origin: 'http://evil.example' }), ''), false);
    assert.equal(mayUseEngine(local({ 'sec-fetch-site': 'cross-site' }), ''), false);
    assert.equal(mayUseEngine(local({ 'x-forwarded-for': '1.2.3.4' }), ''), false);
    assert.equal(mayUseEngine(local({ origin: 'http://localhost:3000', 'sec-fetch-site': 'same-origin' }), ''), true);
  });
  it('asks everyone for the key once one is set', () => {
    const key = 'k'.repeat(32);
    assert.equal(mayUseEngine(local(), key), false);
    assert.equal(mayUseEngine(local({ 'x-powerfast-mdm-key': 'wrong' }), key), false);
    assert.equal(mayUseEngine(local({ 'x-powerfast-mdm-key': key }, '192.168.1.7'), key), true);
  });
});

describe('small helpers', () => {
  it('writes checksums as aria2 does', () => {
    assert.equal(aria2Checksum(`sha256:${'AB'.repeat(32)}`), `sha-256=${'ab'.repeat(32)}`);
    assert.equal(aria2Checksum('a'.repeat(32)), `md5=${'a'.repeat(32)}`);
    assert.throws(() => aria2Checksum('crc32:deadbeef'));
  });
  it('makes a 16-digit GID from an id', () => {
    assert.match(gidOf(7), /^6d646d[0-9a-f]{10}$/);
    assert.notEqual(gidOf(7), gidOf(8));
  });
  it('keeps paths inside the downloads folder', async () => {
    const base = await fsp.mkdtemp(path.join(os.tmpdir(), 'pf-mdm-'));
    await fsp.writeFile(path.join(base, 'a.bin'), 'x');
    assert.equal(await resolveInside(base, 'a.bin'), path.join(await fsp.realpath(base), 'a.bin'));
    await assert.rejects(resolveInside(base, '../outside'));
    await assert.rejects(resolveInside(base, '/etc/passwd'));
    await fsp.rm(base, { recursive: true });
  });
});

describe('settings', () => {
  it('changes known settings and nothing else', () => {
    const file = { version: 1, items: [{ id: 1 }], settings: { max_connections: 8, other: 'kept' } };
    const next = applySettings(file, { values: { max_connections: 16 } }) as typeof file;
    assert.equal(next.settings.max_connections, 16);
    assert.equal(next.settings.other, 'kept');
    assert.deepEqual(next.items, file.items);
    assert.equal(file.settings.max_connections, 8);
  });
  it('refuses unknown names and bad values', () => {
    assert.throws(() => applySettings({}, { values: { not_a_setting: 1 } }));
    assert.throws(() => applySettings({}, { values: { __proto__: 1, constructor: 1 } }));
    assert.throws(() => applySettings({}, { values: { max_connections: 100000 } }));
    assert.throws(() => applySettings({}, { values: { max_connections: '8' } }));
    assert.throws(() => applySettings({}, { values: { torrent_encryption: 'off' } }));
  });
  it('never gives stored secrets back', () => {
    const view = readSettings({
      settings: {
        site_logins: [{ site: 'example.com', user: 'me', password: 'hunter2-secret' }],
        debrid_accounts: [{ id: 1, service: 'RealDebrid', enabled: true, token: 'tok-secret-value' }],
      },
    });
    const text = JSON.stringify(view);
    assert.ok(!text.includes('hunter2-secret'));
    assert.ok(!text.includes('tok-secret-value'));
  });
  it('reads and changes RSS', () => {
    assert.deepEqual(readRss({}).feeds, []);
    const next = applyRss({}, { feeds: [{ url: 'https://example.com/feed.xml' }] });
    assert.equal(readRss(next).feeds[0].url, 'https://example.com/feed.xml');
    assert.throws(() => applyRss({}, { feeds: [{ url: 'file:///etc/passwd' }] }));
  });
});

const root = path.resolve(import.meta.dirname, '..');
const built = findMdmBinaries(root) !== null;

describe('the real engine over /api/mdm', { skip: built ? false : 'engine not built' }, () => {
  let dir = '';
  let engine: MdmEngine;
  let app: http.Server;
  let files: http.Server;
  let base = '';
  let fileUrl = '';
  const payload = crypto.randomBytes(24 * 1024 * 1024);

  const call = async <T = Record<string, unknown>>(route: string, method = 'GET', body?: unknown): Promise<T> => {
    const res = await fetch(`${base}/api/mdm${route}`, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = (await res.json()) as T & { error?: string };
    if (!res.ok) throw new Error(`${res.status}: ${data.error}`);
    return data;
  };
  type Row = { id: number; status: string; downloaded: number; url: string };
  const rows = async () => (await call<{ downloads: Row[] }>('/list')).downloads;
  const until = async (test: (row: Row | undefined) => boolean, what: string) => {
    for (let i = 0; i < 300; i += 1) {
      const row = (await rows()).find((r) => r.url === fileUrl);
      if (test(row)) return row;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`Timed out waiting for: ${what}`);
  };

  before(async () => {
    dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'pf-mdm-live-'));
    // A slow file server with ranges, so that a pause lands mid-download.
    files = http.createServer((req, res) => {
      const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
      const start = range ? Number(range[1]) : 0;
      const end = range && range[2] ? Number(range[2]) : payload.length - 1;
      res.writeHead(range ? 206 : 200, {
        'Content-Length': end - start + 1,
        'Accept-Ranges': 'bytes',
        ETag: '"pf-test"',
        ...(range ? { 'Content-Range': `bytes ${start}-${end}/${payload.length}` } : {}),
      });
      if (req.method === 'HEAD') return void res.end();
      let at = start;
      const step = () => {
        if (res.destroyed) return;
        if (at > end) return void res.end();
        const next = Math.min(at + 256 * 1024, end + 1);
        res.write(payload.subarray(at, next));
        at = next;
        setTimeout(step, 15);
      };
      step();
    });
    await new Promise<void>((r) => files.listen(0, '127.0.0.1', r));
    fileUrl = `http://127.0.0.1:${(files.address() as AddressInfo).port}/sample.bin`;

    engine = new MdmEngine({ root, env: { ...process.env, MDM_DATA_DIR: path.join(dir, 'data'), MDM_DOWNLOADS: path.join(dir, 'downloads') } });
    const web = express();
    web.use('/api/mdm', express.json(), createMdmRouter({ engine, accessKey: '', checkUrl: async () => undefined }));
    app = http.createServer(web);
    await new Promise<void>((r) => app.listen(0, '127.0.0.1', r));
    base = `http://localhost:${(app.address() as AddressInfo).port}`;
  });

  after(async () => {
    await engine?.stop().catch(() => undefined);
    engine?.shutdown();
    app?.close();
    files?.closeAllConnections();
    files?.close();
    if (dir) await fsp.rm(dir, { recursive: true, force: true });
  });

  it('starts, downloads with a pause and a resume, and hands the file over intact', async () => {
    assert.equal((await call<{ state: string }>('/start', 'POST')).state, 'running');
    await call('/add', 'POST', { url: fileUrl });
    const part = await until((r) => !!r && r.downloaded > 1024 * 1024, 'the first megabyte');
    await call('/action', 'POST', { action: 'pause', ids: [part!.id] });
    const paused = await until((r) => r?.status === 'Stopped', 'the pause');
    assert.ok(paused!.downloaded < payload.length, 'the pause came before the end');
    await call('/action', 'POST', { action: 'start', ids: [part!.id] });
    const done = await until((r) => r?.status === 'Complete', 'the end');

    const { url } = await call<{ url: string }>(`/files/${done!.id}/ticket`, 'POST', {});
    const got = Buffer.from(await (await fetch(base + url)).arrayBuffer());
    const sha = (b: Buffer) => crypto.createHash('sha256').update(b).digest('hex');
    assert.equal(sha(got), sha(payload));
    assert.equal((await fetch(base + url)).status, 404, 'a ticket works once');
  });

  it('answers limits, settings, devices and jobs', async () => {
    await call('/limits', 'POST', { globalKb: 2048, atOnce: 4 });
    assert.deepEqual(await call('/limits'), { globalKb: 2048, atOnce: 4 });
    const settings = await call<{ values: Record<string, unknown>; queues: unknown[] }>('/settings');
    assert.equal(typeof settings.values, 'object');
    const devices = await call<{ paired: unknown[]; found: unknown[] }>('/devices');
    assert.ok(Array.isArray(devices.paired) && Array.isArray(devices.found));
    assert.ok(Array.isArray((await call<{ jobs: unknown[] }>('/jobs')).jobs));
    await assert.rejects(call('/add', 'POST', { url: 'file:///etc/passwd' }));
    await assert.rejects(call('/action', 'POST', { action: 'format-disk', ids: [1] }));
  });

  it('keeps a changed setting across the restart it needs', async () => {
    const next = await call<{ values: Record<string, unknown> }>('/settings', 'PUT', { values: { max_connections: 12 } });
    assert.equal(next.values.max_connections, 12);
    assert.equal((await call<{ state: string }>('/status')).state, 'running');
    assert.equal((await call<{ values: Record<string, unknown> }>('/settings')).values.max_connections, 12);
  });

  it('stops', async () => {
    assert.equal((await call<{ state: string }>('/stop', 'POST')).state, 'stopped');
  });
});
