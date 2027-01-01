// Runs the Mister Download Manager engine kept in engine/mdm (GPL-3.0-or-later, from
// https://github.com/anefzaoui/misterdownloadmanager) without its window and talks to it through
// its own interfaces:
//   - the automation API (one JSON line over 127.0.0.1, docs/automation-api.schema.json)
//   - its aria2-compatible JSON-RPC (per-download options, .torrent uploads, global limits)
//   - its command-line tool, for playlists, galleries, mirrors, torrent files and helpers
// See docs/MDM.md.
import { type ChildProcess, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { applyRss, readRss, type RssView } from './mdmRss';
import { applySettings, readSettings, type EditableSettings } from './mdmSettings';

const EXE = process.platform === 'win32' ? '.exe' : '';
const APP_NAME = `misterdownloadmanager${EXE}`;
const CLI_NAME = `misterdownloadmanager-cli${EXE}`;
const MAX_ANSWER_BYTES = 32 * 1024 * 1024;
const MAX_JOB_LINES = 400;
const MAX_JOBS = 40;
const MAX_RUNNING_JOBS = 3;

export type MdmState = 'missing' | 'stopped' | 'starting' | 'running' | 'error';

export interface MdmPaths {
  app: string;
  cli: string;
}

export interface MdmDownload {
  id: number;
  file: string;
  url: string;
  path: string;
  status: string;
  size: number | null;
  downloaded: number;
  speed: number;
  [key: string]: unknown;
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
  exitCode: number | null;
  startedAt: number;
  finishedAt: number | null;
  output: string[];
}

export class MdmError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

/** Where the two programs are: MDM_BIN_DIR, this repository's build, `npm run mdm:install`'s folder, a desktop install, PATH. */
export function findMdmBinaries(root: string, env: NodeJS.ProcessEnv = process.env): MdmPaths | null {
  // The copy built from this repository's own source (engine/mdm) comes first.
  const dirs = env.MDM_BIN_DIR
    ? [env.MDM_BIN_DIR]
    : [
        path.join(root, 'engine', 'mdm', 'target', 'release'),
        path.join(root, 'engine', 'mdm', 'target', 'debug'),
        path.join(root, '.powerfast', 'mdm-bin'),
      ];
  if (!env.MDM_BIN_DIR) {
    if (process.platform === 'win32') {
      if (env.LOCALAPPDATA) dirs.push(path.join(env.LOCALAPPDATA, 'Programs', 'Mister Download Manager'));
      if (env.ProgramFiles) dirs.push(path.join(env.ProgramFiles, 'Mister Download Manager'));
    } else if (process.platform === 'darwin') {
      dirs.push('/Applications/Mister Download Manager.app/Contents/MacOS');
    }
    dirs.push(...(env.PATH || '').split(path.delimiter).filter(Boolean));
  }
  for (const dir of dirs) {
    const app = path.join(dir, APP_NAME);
    const cli = path.join(dir, CLI_NAME);
    if (fs.existsSync(app) && fs.existsSync(cli)) return { app, cli };
  }
  return null;
}

/** The GID the engine's aria2 interface gives a download of its list that has none of its own. */
export function gidOf(id: number): string {
  return `6d646d${id.toString(16).padStart(10, '0')}`;
}

/** Resolves `candidate` inside `base`, following symlinks; throws when it leads outside. */
export async function resolveInside(base: string, candidate: string): Promise<string> {
  const realBase = await fsp.realpath(base);
  const real = await fsp.realpath(path.resolve(realBase, candidate));
  if (real !== realBase && !real.startsWith(realBase + path.sep)) {
    throw new MdmError('The path is outside the downloads folder.', 403);
  }
  return real;
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface MdmEngineOptions {
  root: string;
  env?: NodeJS.ProcessEnv;
}

export class MdmEngine {
  readonly dataDir: string;
  readonly downloadsDir: string;
  private readonly root: string;
  private readonly env: NodeJS.ProcessEnv;
  private child: ChildProcess | null = null;
  private starting: Promise<void> | null = null;
  private changing: Promise<unknown> = Promise.resolve();
  private lastError: string | null = null;
  private ariaPort = 0;
  private ariaSecret = '';
  private log: string[] = [];
  private readonly jobs = new Map<string, { job: MdmJob; child: ChildProcess }>();

  constructor(opts: MdmEngineOptions) {
    this.root = opts.root;
    this.env = opts.env ?? process.env;
    this.dataDir = path.resolve(this.env.MDM_DATA_DIR || path.join(opts.root, '.powerfast', 'mdm-data'));
    this.downloadsDir = path.resolve(this.env.MDM_DOWNLOADS || path.join(os.homedir(), 'Downloads', 'PowerFast'));
  }

  private binaries(): MdmPaths {
    const found = findMdmBinaries(this.root, this.env);
    if (!found) throw new MdmError('The download engine is not built yet. Run: npm run mdm:build', 503);
    return found;
  }

  private alive(): boolean {
    return this.child !== null && this.child.exitCode === null && this.child.signalCode === null;
  }

  state(): MdmState {
    if (this.starting) return 'starting';
    if (this.alive()) return 'running';
    if (!findMdmBinaries(this.root, this.env)) return 'missing';
    return this.lastError ? 'error' : 'stopped';
  }

  status() {
    return {
      state: this.state(),
      error: this.lastError,
      downloadsDir: this.downloadsDir,
      remoteControl: this.remoteOn(),
      runningJobs: [...this.jobs.values()].filter((j) => j.job.state === 'running').length,
      log: this.log.slice(-20),
    };
  }

  private remoteOn(): boolean {
    return (this.env.MDM_REMOTE || '').toLowerCase() === 'on';
  }

  start(): Promise<void> {
    if (this.starting) return this.starting;
    if (this.alive()) return Promise.resolve();
    this.lastError = null;
    this.starting = this.launch()
      .catch((err: unknown) => {
        this.lastError = err instanceof Error ? err.message : String(err);
        this.child?.kill();
        throw err;
      })
      .finally(() => {
        this.starting = null;
      });
    return this.starting;
  }

  private childEnv(): NodeJS.ProcessEnv {
    // Powerfast's own API keys are none of the engine's business.
    const env: NodeJS.ProcessEnv = {};
    for (const [key, value] of Object.entries(this.env)) {
      if (!/(_API_KEY|_TOKEN|_SECRET|GOOGLE_CSE_CX|MDM_ACCESS_KEY)$/.test(key)) env[key] = value;
    }
    env.MDM_DATA_DIR = this.dataDir;
    return env;
  }

  private async launch(): Promise<void> {
    const { app } = this.binaries();
    await fsp.mkdir(this.dataDir, { recursive: true, mode: 0o700 });
    await fsp.mkdir(this.downloadsDir, { recursive: true });
    const ipcFile = path.join(this.dataDir, 'ipc.json');
    await fsp.rm(ipcFile, { force: true });
    this.ariaPort = await freePort();
    this.ariaSecret = crypto.randomBytes(32).toString('hex');
    this.log = [];

    const child = spawn(
      app,
      ['--headless', '--data', this.dataDir, '--downloads', this.downloadsDir, '--aria2', 'on', '--aria2-port', String(this.ariaPort)],
      {
        cwd: this.dataDir,
        env: { ...this.childEnv(), MDM_REMOTE: this.remoteOn() ? 'on' : 'off', MDM_ARIA2_SECRET: this.ariaSecret },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      },
    );
    this.child = child;
    let spawnError: Error | null = null;
    child.once('error', (err) => {
      spawnError = err;
    });
    const keep = (chunk: Buffer) => {
      this.log.push(...chunk.toString('utf8').split(/\r?\n/).filter((l) => l.trim()));
      this.log = this.log.slice(-60);
    };
    child.stdout?.on('data', keep);
    child.stderr?.on('data', keep);

    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      if (spawnError) throw new MdmError(`The engine could not start: ${(spawnError as Error).message}`, 503);
      if (child.exitCode !== null || child.signalCode !== null) {
        throw new MdmError(`The engine stopped at start: ${this.log.slice(-3).join(' ') || `code ${child.exitCode}`}`, 503);
      }
      if (fs.existsSync(ipcFile)) {
        try {
          await this.ipc({ api: true });
          await this.ipc({ query: 'list' });
          await this.aria2('aria2.getVersion');
          return;
        } catch {
          // Not listening yet.
        }
      }
      await sleep(150);
    }
    throw new MdmError('The engine did not answer within 30 seconds.', 503);
  }

  async stop(): Promise<void> {
    if (this.starting) await this.starting.catch(() => undefined);
    const child = this.child;
    if (!child || !this.alive()) return;
    const exited = new Promise<boolean>((resolve) => child.once('exit', () => resolve(true)));
    // "exit" saves the list first, on Windows too, where a signal would not.
    await this.ipc({ exit: true }).catch(() => undefined);
    if (!(await Promise.race([exited, sleep(10_000).then(() => false)]))) {
      child.kill();
      await Promise.race([exited, sleep(3000)]);
    }
  }

  /** For the server's own exit: ends what this server started. */
  shutdown(): void {
    for (const { child, job } of this.jobs.values()) if (job.state === 'running') child.kill();
    if (this.alive()) this.child?.kill();
  }

  // ---- The engine's interfaces -------------------------------------------------------------

  async ipc<T = unknown>(fields: Record<string, unknown>): Promise<T> {
    let endpoint: { port: number; token: string };
    try {
      endpoint = JSON.parse(await fsp.readFile(path.join(this.dataDir, 'ipc.json'), 'utf8'));
    } catch {
      throw new MdmError('The engine is not running.', 503);
    }
    const line = await new Promise<string>((resolve, reject) => {
      const socket = net.connect(endpoint.port, '127.0.0.1');
      const chunks: Buffer[] = [];
      let size = 0;
      socket.setTimeout(20_000, () => socket.destroy(new Error('The engine did not answer in time.')));
      socket.on('connect', () => socket.write(`${JSON.stringify({ ...fields, token: endpoint.token })}\n`));
      socket.on('data', (chunk: Buffer) => {
        chunks.push(chunk);
        size += chunk.length;
        if (size > MAX_ANSWER_BYTES) socket.destroy(new Error('The engine sent too large an answer.'));
        else if (chunk.includes(10)) {
          resolve(Buffer.concat(chunks).toString('utf8').split('\n')[0]);
          socket.destroy();
        }
      });
      socket.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      socket.on('close', () => reject(new Error('The engine closed the connection.')));
      socket.on('error', (err) => reject(new MdmError(err.message, 503)));
    });
    const text = line.trim();
    if (text === 'ok') return { ok: true } as T;
    if (text === 'busy') throw new MdmError('The engine is busy; try again.', 503);
    if (text === 'denied' || !text) throw new MdmError('The engine refused the request.', 502);
    const answer = JSON.parse(text) as { error?: unknown };
    if (typeof answer.error === 'string') throw new MdmError(answer.error);
    return answer as T;
  }

  async aria2<T = unknown>(method: string, ...params: unknown[]): Promise<T> {
    const res = await fetch(`http://127.0.0.1:${this.ariaPort}/jsonrpc`, {
      method: 'POST',
      body: JSON.stringify({ jsonrpc: '2.0', id: '1', method, params: [`token:${this.ariaSecret}`, ...params] }),
      signal: AbortSignal.timeout(20_000),
    });
    const answer = (await res.json()) as { result?: T; error?: { message?: string } };
    if (answer.error) throw new MdmError(answer.error.message || 'The engine refused the request.');
    return answer.result as T;
  }

  list(): Promise<MdmList> {
    return this.ipc<MdmList>({ query: 'list' });
  }

  async download(id: number): Promise<MdmDownload> {
    const found = (await this.list()).downloads.find((d) => d.id === id);
    if (!found) throw new MdmError('No such download.', 404);
    return found;
  }

  // ---- Settings: kept by the engine in its own file, which it only reads when it starts ------

  async settings(): Promise<EditableSettings & { rss: RssView }> {
    const [list, rss] = await Promise.all([this.readFile('downloads.json'), this.readFile('rss.json')]);
    return { ...readSettings(list), rss: readRss(rss) };
  }

  private async readFile(name: string): Promise<Record<string, unknown>> {
    try {
      return JSON.parse(await fsp.readFile(path.join(this.dataDir, name), 'utf8')) as Record<string, unknown>;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return {};
      throw new MdmError('The engine settings file could not be read; it was left unchanged.', 500);
    }
  }

  private async writeFile(name: string, value: Record<string, unknown>): Promise<void> {
    const file = path.join(this.dataDir, name);
    const tmp = `${file}.powerfast-tmp`;
    await fsp.writeFile(tmp, JSON.stringify(value), { mode: 0o600 });
    await fsp.rename(tmp, file);
  }

  /** Stops the engine (its list saved), changes the settings, and starts it again. */
  updateSettings(patch: { rss?: unknown; [key: string]: unknown }): Promise<EditableSettings & { rss: RssView }> {
    const apply = async () => {
      const { rss, ...rest } = patch;
      return {
        list: Object.keys(rest).length ? applySettings(await this.readFile('downloads.json'), rest) : null,
        rss: rss === undefined ? null : applyRss(await this.readFile('rss.json'), rss),
      };
    };
    const run = async () => {
      await apply(); // refuses a bad value before anything stops
      const wasRunning = this.alive();
      const active = wasRunning
        ? (await this.list()).downloads.filter((d) => d.status === 'Downloading').map((d) => d.id)
        : [];
      await this.stop();
      if (this.alive()) throw new MdmError('The engine did not stop, so its settings were not changed.', 503);
      try {
        const next = await apply();
        await fsp.mkdir(this.dataDir, { recursive: true, mode: 0o700 });
        if (next.list) await this.writeFile('downloads.json', next.list);
        if (next.rss) await this.writeFile('rss.json', next.rss);
      } finally {
        if (wasRunning) {
          await this.start();
          if (active.length) await this.ipc({ action: 'start', ids: active });
        }
      }
      return this.settings();
    };
    const result = this.changing.then(run, run);
    this.changing = result.catch(() => undefined);
    return result;
  }

  // ---- Command-line jobs -----------------------------------------------------------------

  startJob(kind: string, label: string, args: string[]): MdmJob {
    const { cli } = this.binaries();
    const running = [...this.jobs.values()].filter((j) => j.job.state === 'running').length;
    if (running >= MAX_RUNNING_JOBS) throw new MdmError('Three jobs are already running; wait for one to finish.', 429);
    const job: MdmJob = {
      id: crypto.randomUUID(),
      kind,
      label,
      state: 'running',
      exitCode: null,
      startedAt: Date.now(),
      finishedAt: null,
      output: [],
    };
    const child = spawn(cli, args, {
      cwd: this.downloadsDir,
      env: this.childEnv(),
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    const feed = () => {
      let rest = '';
      return (chunk: Buffer) => {
        const parts = (rest + chunk.toString('utf8')).split(/\r\n|\n|\r/);
        rest = parts.pop() ?? '';
        job.output.push(...parts.filter((l) => l.trim()).map((l) => l.slice(0, 2000)));
        if (job.output.length > MAX_JOB_LINES) job.output.splice(0, job.output.length - MAX_JOB_LINES);
      };
    };
    child.stdout?.on('data', feed());
    child.stderr?.on('data', feed());
    const end = (code: number | null, why?: string) => {
      if (job.finishedAt !== null) return;
      if (why) job.output.push(why);
      job.exitCode = code;
      job.finishedAt = Date.now();
      if (job.state === 'running') job.state = code === 0 ? 'done' : 'failed';
    };
    child.once('error', (err) => end(null, err.message));
    child.once('close', (code) => end(code));
    this.jobs.set(job.id, { job, child });
    for (const [id, old] of this.jobs) {
      if (this.jobs.size <= MAX_JOBS) break;
      if (old.job.state !== 'running') this.jobs.delete(id);
    }
    return job;
  }

  listJobs(): MdmJob[] {
    return [...this.jobs.values()].map((j) => j.job).reverse();
  }

  /** Cancels a running job, or takes a finished one off the list. */
  endJob(id: string): void {
    const entry = this.jobs.get(id);
    if (!entry) throw new MdmError('No such job.', 404);
    if (entry.job.state === 'running') {
      entry.job.state = 'cancelled';
      entry.child.kill('SIGINT');
    } else {
      this.jobs.delete(id);
    }
  }
}
