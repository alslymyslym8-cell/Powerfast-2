// The Mister Download Manager engine's screen: downloads, video and media, torrents, tools, devices, settings.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Pause, Play, Power, RefreshCw, Send, Trash2, X } from 'lucide-react';
import { usePowerFast } from '../store/usePowerFastStore';
import {
  mdm,
  getMdmKey,
  setMdmKey,
  MdmApiError,
  type MdmDownload,
  type MdmJob,
  type MdmList,
  type MdmStatus,
  type MdmVideoAnswer,
} from '../logic/mdmClient';
import { MdmSettingsPanel } from './MdmSettingsPanel';

type Tab = 'list' | 'media' | 'torrent' | 'tools' | 'devices' | 'settings';

interface Device {
  id: string;
  name: string;
  url: string;
  edition: string;
}
interface Devices {
  paired: Device[];
  found: Device[];
  pairing?: string;
  sending: number;
}
interface PairCode {
  code: string;
  minutes: number;
  urls: string[];
}

const input = 'h-9 w-full rounded-lg border border-outline-variant bg-surface px-2.5 text-xs outline-none focus:border-primary';
const narrow = input.replace('w-full ', '');
const card = 'rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-3';
const button = 'inline-flex h-9 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold cursor-pointer disabled:opacity-50';
const primary = `${button} bg-primary text-on-primary`;
const quiet = `${button} border border-outline-variant text-on-surface hover:bg-surface-container`;
const icon = 'flex h-8 w-8 items-center justify-center rounded-lg text-on-surface-variant hover:bg-surface-container cursor-pointer disabled:opacity-40';

export function mdmBytes(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '?';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = n;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${unit === 0 ? value : value.toFixed(value < 10 ? 2 : 1)} ${units[unit]}`;
}

export function mdmTime(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return '';
  const s = Math.round(seconds);
  const pad = (v: number) => String(v).padStart(2, '0');
  const h = Math.floor(s / 3600);
  return h > 0 ? `${h}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

const isActive = (d: MdmDownload) => d.status === 'Downloading' || d.status === 'Queued';

export const MdmView: React.FC = () => {
  const { lang, showToast } = usePowerFast();
  const L = useCallback((a: string, e: string) => (lang === 'ar' ? a : e), [lang]);
  const [tab, setTab] = useState<Tab>('list');
  const [status, setStatus] = useState<MdmStatus | null>(null);
  const [list, setList] = useState<MdmList | null>(null);
  const [problem, setProblem] = useState<{ text: string; code?: string } | null>(null);
  const [key, setKey] = useState(getMdmKey());
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [filter, setFilter] = useState('');
  const [category, setCategory] = useState('');
  const [limits, setLimits] = useState<{ globalKb: number; atOnce: number } | null>(null);
  const [jobs, setJobs] = useState<MdmJob[]>([]);
  const [devices, setDevices] = useState<Devices | null>(null);
  const [pairCode, setPairCode] = useState<PairCode | null>(null);
  const [files, setFiles] = useState<{ id: number; names: string[] } | null>(null);

  // Add form
  const [url, setUrl] = useState('');
  const [more, setMore] = useState(false);
  const [opt, setOpt] = useState({ name: '', checksum: '', connections: '', limitKb: '', proxy: '', referer: '', userAgent: '', cookie: '', headers: '', category: '', queue: '', later: false });

  // Media form
  const [page, setPage] = useState('');
  const [video, setVideo] = useState<MdmVideoAnswer | null>(null);
  const [choice, setChoice] = useState(0);
  const [subLang, setSubLang] = useState('');
  const [mediaOpt, setMediaOpt] = useState({ quality: '', subs: '', autoSubs: false, embedSubs: false, splitChapters: false, mkv: false, nameTemplate: '', from: '', count: '' });

  // Torrent and tools forms
  const [magnet, setMagnet] = useState('');
  const [torrentFiles, setTorrentFiles] = useState('');
  const [createPath, setCreatePath] = useState('');
  const [mirrorUrl, setMirrorUrl] = useState('');
  const [mirrors, setMirrors] = useState('');
  const [mirrorSum, setMirrorSum] = useState('');
  const [pair, setPair] = useState({ address: '', code: '' });
  const torrentInput = useRef<HTMLInputElement>(null);

  const fail = useCallback(
    (err: unknown) => {
      const text = err instanceof Error ? err.message : String(err);
      showToast(text);
    },
    [showToast],
  );

  const refresh = useCallback(async () => {
    try {
      const st = await mdm<MdmStatus>('/status');
      setStatus(st);
      setProblem(null);
      if (st.state === 'running') {
        setList(await mdm<MdmList>('/list'));
        setJobs((await mdm<{ jobs: MdmJob[] }>('/jobs')).jobs);
      } else {
        setList(null);
      }
    } catch (err) {
      setProblem({ text: err instanceof Error ? err.message : String(err), code: err instanceof MdmApiError ? err.code : undefined });
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 1500);
    return () => clearInterval(timer);
  }, [refresh]);

  const running = status?.state === 'running';

  useEffect(() => {
    if (!running) return;
    if (tab === 'list') mdm<{ globalKb: number; atOnce: number }>('/limits').then(setLimits, () => undefined);
    if (tab === 'devices') mdm<Devices>('/devices').then(setDevices, () => setDevices(null));
  }, [tab, running]);

  const run = async (work: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try {
      await work();
      if (done) showToast(done);
      await refresh();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const num = (text: string) => (text.trim() === '' ? undefined : Number(text));

  const add = () =>
    run(async () => {
      await mdm('/add', 'POST', {
        url: url.trim(),
        name: opt.name,
        checksum: opt.checksum.trim(),
        connections: num(opt.connections),
        limitKb: num(opt.limitKb),
        proxy: opt.proxy.trim(),
        referer: opt.referer.trim(),
        userAgent: opt.userAgent.trim(),
        cookie: opt.cookie.trim(),
        headers: opt.headers.split('\n').map((h) => h.trim()).filter(Boolean),
        category: opt.category,
        queue: opt.queue,
        later: opt.later,
      });
      setUrl('');
    }, L('أُضيف التنزيل', 'Download added'));

  const act = (action: string, ids: number[]) => run(() => mdm('/action', 'POST', { action, ids }));

  const saveFile = async (id: number, index = 0) => {
    try {
      const { url: link } = await mdm<{ url: string }>(`/files/${id}/ticket`, 'POST', { index });
      const a = document.createElement('a');
      a.href = link;
      a.download = '';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      fail(err);
    }
  };

  const openFiles = async (id: number) => {
    try {
      const { files: names } = await mdm<{ files: string[] }>(`/files/${id}`);
      if (names.length === 1) await saveFile(id, 0);
      else setFiles({ id, names });
    } catch (err) {
      fail(err);
    }
  };

  const job = (kind: string, extra: Record<string, unknown> = {}) =>
    run(() => mdm('/jobs', 'POST', { kind, ...extra }), L('بدأت المهمة، تابعها في الأسفل', 'Job started; see it below'));

  const mediaBody = () => ({
    url: page.trim(),
    quality: mediaOpt.quality.trim(),
    subs: mediaOpt.subs.trim(),
    autoSubs: mediaOpt.autoSubs,
    embedSubs: mediaOpt.embedSubs,
    splitChapters: mediaOpt.splitChapters,
    container: mediaOpt.mkv ? 'mkv' : undefined,
    nameTemplate: mediaOpt.nameTemplate.trim(),
    from: num(mediaOpt.from),
    count: num(mediaOpt.count),
  });

  const lookup = async () => {
    setBusy(true);
    setVideo(null);
    try {
      let answer = await mdm<MdmVideoAnswer>('/video/lookup', 'POST', { url: page.trim() });
      const token = answer.token;
      for (let i = 0; token && answer.state === 'pending' && i < 120; i += 1) {
        await new Promise((r) => setTimeout(r, 1000));
        answer = { ...(await mdm<MdmVideoAnswer>(`/video/${encodeURIComponent(token)}`)), token };
      }
      setVideo(answer);
      setChoice(0);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const pick = (only?: 'subs' | 'thumb') =>
    run(async () => {
      await mdm('/video/pick', 'POST', { token: video?.token, choice, subLang, only });
      setVideo(null);
      setTab('list');
    }, L('أُضيف إلى التنزيلات', 'Added to downloads'));

  const visible = (list?.downloads ?? []).filter(
    (d) => (!category || d.category === category) && (!filter || `${d.file} ${d.url}`.toLowerCase().includes(filter.toLowerCase())),
  );
  const chosen = [...selected].filter((id) => list?.downloads.some((d) => d.id === id));

  const tabs: Array<[Tab, string]> = [
    ['list', L('التنزيلات', 'Downloads')],
    ['media', L('فيديو ووسائط', 'Video & media')],
    ['torrent', L('تورنت', 'Torrents')],
    ['tools', L('أدوات', 'Tools')],
    ['devices', L('الأجهزة', 'Devices')],
    ['settings', L('الإعدادات', 'Settings')],
  ];

  const check = (label: string, value: boolean, set: (v: boolean) => void) => (
    <label className="inline-flex items-center gap-1.5 text-xs">
      <input type="checkbox" checked={value} onChange={(e) => set(e.target.checked)} />
      {label}
    </label>
  );

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-outline-variant/60 bg-surface-card px-4 py-3">
        <h1 className="text-sm font-semibold">{L('محرك MDM', 'MDM engine')}</h1>
        <span className={`rounded-full px-2 py-0.5 text-[11px] ${running ? 'bg-primary-container text-primary' : 'bg-surface-container text-on-surface-variant'}`}>
          {status == null
            ? '…'
            : {
                missing: L('غير مثبّت', 'Not installed'),
                stopped: L('متوقف', 'Stopped'),
                starting: L('يبدأ…', 'Starting…'),
                running: L('يعمل', 'Running'),
                error: L('خطأ', 'Error'),
              }[status.state]}
        </span>
        {running && list && (
          <span className="text-[11px] text-on-surface-variant" dir="ltr">
            {mdmBytes(list.speed)}/s{list.free != null ? ` · ${L('المتاح', 'free')} ${mdmBytes(list.free)}` : ''}
          </span>
        )}
        <div className="ms-auto flex gap-2">
          {status && status.state !== 'missing' && (
            <button type="button" disabled={busy || status.state === 'starting'} className={quiet} onClick={() => void run(() => mdm(running ? '/stop' : '/start', 'POST'))}>
              <Power className="h-3.5 w-3.5" />
              {running ? L('إيقاف المحرك', 'Stop engine') : L('تشغيل المحرك', 'Start engine')}
            </button>
          )}
        </div>
        <nav className="flex w-full gap-1 overflow-x-auto">
          {tabs.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs cursor-pointer ${tab === id ? 'bg-primary-container font-semibold text-primary' : 'text-on-surface-variant hover:bg-surface-container'}`}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {problem && (
          <section className={card}>
            <p className="text-xs text-error" dir="auto">
              {problem.code === 'key-needed'
                ? L('هذا الخادم يطلب مفتاح الوصول (MDM_ACCESS_KEY).', 'This server asks for the access key (MDM_ACCESS_KEY).')
                : problem.code === 'local-only'
                  ? L('المحرك يُفتح من هذا الحاسوب فقط. للوصول من جهاز آخر اضبط MDM_ACCESS_KEY على الخادم.', 'The engine opens from this computer only. For another device, set MDM_ACCESS_KEY on the server.')
                  : problem.text}
            </p>
            {problem.code === 'key-needed' && (
              <div className="flex gap-2">
                <input className={input} dir="ltr" type="password" value={key} onChange={(e) => setKey(e.target.value)} />
                <button type="button" className={primary} onClick={() => (setMdmKey(key.trim()), void refresh())}>
                  {L('حفظ', 'Save')}
                </button>
              </div>
            )}
          </section>
        )}

        {status?.state === 'missing' && (
          <section className={card}>
            <p className="text-xs" dir="auto">
              {L('ملفات المحرك غير موجودة. نفّذ أحد الأمرين في مجلد التطبيق ثم أعد تشغيله:', 'The engine’s programs are not there. Run one of these in the app’s folder, then restart it:')}
            </p>
            <pre className="rounded-lg bg-surface-container p-2 text-[11px]" dir="ltr">
              npm run mdm:build{'\n'}npm run mdm:install
            </pre>
          </section>
        )}
        {status?.state === 'error' && status.error && (
          <section className={card}>
            <p className="text-xs text-error" dir="auto">{status.error}</p>
            <pre className="max-h-40 overflow-auto rounded-lg bg-surface-container p-2 text-[11px]" dir="ltr">{status.log.join('\n')}</pre>
          </section>
        )}

        {running && tab === 'list' && (
          <>
            <section className={card}>
              <div className="flex gap-2">
                <input className={input} dir="ltr" placeholder={L('رابط http أو ftp أو magnet', 'An http, ftp or magnet link')} value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && url.trim() && void add()} />
                <button type="button" className={primary} disabled={busy || !url.trim()} onClick={() => void add()}>
                  <Download className="h-3.5 w-3.5" />
                  {L('تنزيل', 'Download')}
                </button>
                <button type="button" className={quiet} onClick={() => setMore(!more)}>
                  {L('خيارات', 'Options')}
                </button>
              </div>
              {more && (
                <div className="grid gap-2 sm:grid-cols-2">
                  <input className={input} dir="auto" placeholder={L('اسم الملف', 'File name')} value={opt.name} onChange={(e) => setOpt({ ...opt, name: e.target.value })} />
                  <input className={input} dir="ltr" placeholder={L('بصمة التحقق، مثل sha256:…', 'Checksum, such as sha256:…')} value={opt.checksum} onChange={(e) => setOpt({ ...opt, checksum: e.target.value })} />
                  <input className={input} dir="ltr" type="number" min={1} max={128} placeholder={L('عدد الاتصالات', 'Connections')} value={opt.connections} onChange={(e) => setOpt({ ...opt, connections: e.target.value })} />
                  <input className={input} dir="ltr" type="number" min={1} placeholder={L('حد السرعة (ك.بايت/ث)', 'Speed limit (KB/s)')} value={opt.limitKb} onChange={(e) => setOpt({ ...opt, limitKb: e.target.value })} />
                  <input className={input} dir="ltr" placeholder={L('بروكسي لهذا التنزيل', 'Proxy for this download')} value={opt.proxy} onChange={(e) => setOpt({ ...opt, proxy: e.target.value })} />
                  <input className={input} dir="ltr" placeholder="Referer" value={opt.referer} onChange={(e) => setOpt({ ...opt, referer: e.target.value })} />
                  <input className={input} dir="ltr" placeholder="User-Agent" value={opt.userAgent} onChange={(e) => setOpt({ ...opt, userAgent: e.target.value })} />
                  <input className={input} dir="ltr" placeholder="Cookie" value={opt.cookie} onChange={(e) => setOpt({ ...opt, cookie: e.target.value })} />
                  <textarea className={`${input} h-16 py-1.5 sm:col-span-2`} dir="ltr" placeholder={L('ترويسات إضافية، واحدة في كل سطر', 'Extra headers, one per line')} value={opt.headers} onChange={(e) => setOpt({ ...opt, headers: e.target.value })} />
                  <select className={input} value={opt.category} onChange={(e) => setOpt({ ...opt, category: e.target.value })}>
                    <option value="">{L('التصنيف: تلقائي', 'Category: automatic')}</option>
                    {list?.categories.map((c) => (
                      <option key={c.key} value={c.key}>{c.name}</option>
                    ))}
                  </select>
                  <select className={input} value={opt.queue} onChange={(e) => setOpt({ ...opt, queue: e.target.value })}>
                    <option value="">{L('الطابور: الرئيسي', 'Queue: main')}</option>
                    {list?.queues.map((q) => (
                      <option key={q.name} value={q.name}>{q.name}</option>
                    ))}
                  </select>
                  {check(L('أضف دون بدء (لاحقًا)', 'Add without starting (later)'), opt.later, (v) => setOpt({ ...opt, later: v }))}
                  <p className="text-[11px] text-on-surface-variant sm:col-span-2">
                    {L('الاتصالات وحد السرعة والبروكسي والترويسات لا تُجمع مع تصنيف أو طابور.', 'Connections, speed limit, proxy and headers cannot be combined with a category or queue.')}
                  </p>
                </div>
              )}
            </section>

            <section className={card}>
              <div className="flex flex-wrap items-center gap-2">
                <input className={`${narrow} w-full sm:w-56`} dir="auto" placeholder={L('بحث', 'Search')} value={filter} onChange={(e) => setFilter(e.target.value)} />
                <select className={`${narrow} w-40`} value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="">{L('كل التصنيفات', 'All categories')}</option>
                  {list?.categories.map((c) => (
                    <option key={c.key} value={c.key}>{c.name}</option>
                  ))}
                </select>
                <button type="button" className={quiet} disabled={busy || chosen.length === 0} onClick={() => void act('start', chosen)}>
                  <Play className="h-3.5 w-3.5" />
                  {L('بدء', 'Start')}
                </button>
                <button type="button" className={quiet} disabled={busy || chosen.length === 0} onClick={() => void act('pause', chosen)}>
                  <Pause className="h-3.5 w-3.5" />
                  {L('إيقاف مؤقت', 'Pause')}
                </button>
                <button type="button" className={quiet} disabled={busy || chosen.length === 0} onClick={() => void act('remove', chosen)}>
                  <X className="h-3.5 w-3.5" />
                  {L('إزالة من القائمة', 'Remove from list')}
                </button>
                <button type="button" className={quiet} disabled={busy} onClick={() => void run(() => mdm('/action', 'POST', { action: 'clear-done' }))}>
                  {L('مسح المكتملة', 'Clear finished')}
                </button>
              </div>
              {limits && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-on-surface-variant">{L('حد السرعة الكلي (ك.بايت/ث، 0 = بلا حد)', 'Overall speed limit (KB/s, 0: none)')}</span>
                  <input className={`${narrow} w-24`} dir="ltr" type="number" min={0} value={limits.globalKb} onChange={(e) => setLimits({ ...limits, globalKb: Number(e.target.value) })} />
                  <span className="text-on-surface-variant">{L('تنزيلات في وقت واحد', 'Downloads at once')}</span>
                  <input className={`${narrow} w-16`} dir="ltr" type="number" min={1} max={100} value={limits.atOnce} onChange={(e) => setLimits({ ...limits, atOnce: Number(e.target.value) })} />
                  <button type="button" className={quiet} disabled={busy} onClick={() => void run(() => mdm('/limits', 'POST', { globalKb: limits.globalKb, atOnce: limits.atOnce || undefined }), L('طُبّق', 'Applied'))}>
                    {L('تطبيق', 'Apply')}
                  </button>
                </div>
              )}
              {list && list.queues.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {list.queues.map((q) => (
                    <button key={q.name} type="button" className={quiet} disabled={busy} onClick={() => void run(() => mdm('/action', 'POST', { action: q.running ? 'stop_queue' : 'start_queue', queue: q.name }))}>
                      {q.running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      <span dir="auto">{q.name}</span>
                      <span className="text-on-surface-variant">({q.ids.length})</span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {visible.length === 0 ? (
              <p className="py-8 text-center text-xs text-on-surface-variant">{L('لا توجد تنزيلات.', 'No downloads.')}</p>
            ) : (
              <ul className="space-y-2">
                {visible.map((d) => {
                  const percent = d.size ? Math.min(100, (d.downloaded / d.size) * 100) : d.status === 'Complete' ? 100 : 0;
                  return (
                    <li key={d.id} className="rounded-2xl border border-outline-variant/60 bg-surface-card p-3">
                      <div className="flex items-start gap-2">
                        <input
                          type="checkbox"
                          className="mt-1"
                          checked={selected.has(d.id)}
                          onChange={(e) => {
                            const next = new Set(selected);
                            if (e.target.checked) next.add(d.id);
                            else next.delete(d.id);
                            setSelected(next);
                          }}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold" dir="auto" title={d.url}>{d.file || d.url}</p>
                          <p className="text-[11px] text-on-surface-variant" dir="ltr">
                            {mdmBytes(d.downloaded)} / {mdmBytes(d.size)} · {d.status}
                            {d.status === 'Downloading' ? ` · ${mdmBytes(d.speed)}/s${d.left != null ? ` · ${mdmTime(d.left)}` : ''}` : ''}
                            {d.kind ? ` · ${d.kind}` : ''}
                          </p>
                          {d.error && <p className="text-[11px] text-error" dir="auto">{d.error}</p>}
                          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-container">
                            <div className={`h-full ${d.status === 'Error' ? 'bg-error' : 'bg-primary'}`} style={{ width: `${percent}%` }} />
                          </div>
                        </div>
                        <div className="flex shrink-0">
                          {isActive(d) ? (
                            <button type="button" className={icon} title={L('إيقاف مؤقت', 'Pause')} onClick={() => void act('pause', [d.id])}><Pause className="h-4 w-4" /></button>
                          ) : d.status !== 'Complete' ? (
                            <button type="button" className={icon} title={L('استكمال', 'Resume')} onClick={() => void act('start', [d.id])}><Play className="h-4 w-4" /></button>
                          ) : (
                            <button type="button" className={icon} title={L('حفظ على هذا الجهاز', 'Save to this device')} onClick={() => void openFiles(d.id)}><Download className="h-4 w-4" /></button>
                          )}
                          <button type="button" className={icon} title={L('إعادة التنزيل', 'Download again')} onClick={() => void act('redownload', [d.id])}><RefreshCw className="h-4 w-4" /></button>
                          <button
                            type="button"
                            className={icon}
                            title={L('حذف مع الملف', 'Delete with its file')}
                            onClick={() => window.confirm(L('حذف التنزيل وملفه من القرص؟', 'Delete the download and its file from disk?')) && void act('delete', [d.id])}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                      {files?.id === d.id && (
                        <ul className="mt-2 max-h-48 space-y-1 overflow-auto border-t border-outline-variant/60 pt-2">
                          {files.names.map((name, i) => (
                            <li key={name}>
                              <button type="button" className="text-start text-[11px] text-primary hover:underline cursor-pointer" dir="auto" onClick={() => void saveFile(d.id, i)}>{name}</button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}

        {running && tab === 'media' && (
          <>
            <section className={card}>
              <h3 className="text-xs font-semibold text-primary">{L('فيديو أو قائمة تشغيل أو معرض صور', 'A video, playlist or gallery')}</h3>
              <input className={input} dir="ltr" placeholder={L('رابط الصفحة', 'Page address')} value={page} onChange={(e) => setPage(e.target.value)} />
              <div className="flex flex-wrap gap-2">
                <button type="button" className={primary} disabled={busy || !page.trim()} onClick={() => void lookup()}>{L('عرض الجودات', 'Show qualities')}</button>
                <button type="button" className={quiet} disabled={busy || !page.trim()} onClick={() => void job('video-get', mediaBody())}>{L('تنزيل الفيديو بالخيارات', 'Get video with options')}</button>
                <button type="button" className={quiet} disabled={busy || !page.trim()} onClick={() => void job('video-info', { url: page.trim() })}>{L('معلومات الفيديو', 'Video info')}</button>
                <button type="button" className={quiet} disabled={busy || !page.trim()} onClick={() => void job('playlist-info', mediaBody())}>{L('محتوى القائمة', 'Playlist contents')}</button>
                <button type="button" className={quiet} disabled={busy || !page.trim()} onClick={() => void job('playlist-get', mediaBody())}>{L('تنزيل القائمة', 'Get playlist')}</button>
                <button type="button" className={quiet} disabled={busy || !page.trim()} onClick={() => void job('gallery-get', { url: page.trim(), count: num(mediaOpt.count) })}>{L('تنزيل المعرض', 'Get gallery')}</button>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <input className={input} dir="ltr" placeholder={L('الجودة، مثل bestvideo[height<=1080]+bestaudio', 'Quality, such as bestvideo[height<=1080]+bestaudio')} value={mediaOpt.quality} onChange={(e) => setMediaOpt({ ...mediaOpt, quality: e.target.value })} />
                <input className={input} dir="ltr" placeholder={L('لغات الترجمة، مثل ar,en', 'Subtitle languages, such as ar,en')} value={mediaOpt.subs} onChange={(e) => setMediaOpt({ ...mediaOpt, subs: e.target.value })} />
                <input className={input} dir="ltr" placeholder={L('قالب الاسم', 'Name template')} value={mediaOpt.nameTemplate} onChange={(e) => setMediaOpt({ ...mediaOpt, nameTemplate: e.target.value })} />
                <div className="flex gap-2">
                  <input className={input} dir="ltr" type="number" min={1} placeholder={L('من العنصر رقم', 'From item')} value={mediaOpt.from} onChange={(e) => setMediaOpt({ ...mediaOpt, from: e.target.value })} />
                  <input className={input} dir="ltr" type="number" min={1} placeholder={L('العدد', 'Count')} value={mediaOpt.count} onChange={(e) => setMediaOpt({ ...mediaOpt, count: e.target.value })} />
                </div>
              </div>
              <div className="flex flex-wrap gap-4">
                {check(L('ترجمة تلقائية', 'Automatic subtitles'), mediaOpt.autoSubs, (v) => setMediaOpt({ ...mediaOpt, autoSubs: v }))}
                {check(L('تضمين الترجمة في الملف', 'Embed subtitles'), mediaOpt.embedSubs, (v) => setMediaOpt({ ...mediaOpt, embedSubs: v }))}
                {check(L('تقسيم حسب الفصول', 'Split by chapters'), mediaOpt.splitChapters, (v) => setMediaOpt({ ...mediaOpt, splitChapters: v }))}
                {check('MKV', mediaOpt.mkv, (v) => setMediaOpt({ ...mediaOpt, mkv: v }))}
              </div>
            </section>
            {video && (
              <section className={card}>
                <p className="text-xs font-semibold" dir="auto">{video.title || video.message || video.reason || video.state}</p>
                {video.notice && <p className="text-[11px] text-on-surface-variant" dir="auto">{video.notice.text}</p>}
                {video.choices && video.choices.length > 0 && (
                  <>
                    <select className={input} dir="ltr" value={choice} onChange={(e) => setChoice(Number(e.target.value))}>
                      {video.choices.map((c, i) => (
                        <option key={i} value={i}>
                          {c.label}
                          {c.size != null ? ` (${c.approx ? '~' : ''}${mdmBytes(c.size)})` : ''}
                        </option>
                      ))}
                    </select>
                    {video.subtitles && video.subtitles.length > 0 && (
                      <select className={input} value={subLang} onChange={(e) => setSubLang(e.target.value)}>
                        <option value="">{L('بدون ترجمة', 'No subtitles')}</option>
                        {video.subtitles.map((sub) => (
                          <option key={`${sub.code}-${sub.automatic}`} value={sub.code}>
                            {sub.label}
                            {sub.automatic ? L(' (تلقائية)', ' (automatic)') : ''}
                          </option>
                        ))}
                      </select>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className={primary} disabled={busy} onClick={() => void pick()}>{L('تنزيل', 'Download')}</button>
                      <button type="button" className={quiet} disabled={busy || !subLang} onClick={() => void pick('subs')}>{L('الترجمة فقط', 'Subtitles only')}</button>
                      <button type="button" className={quiet} disabled={busy} onClick={() => void pick('thumb')}>{L('الصورة المصغرة فقط', 'Thumbnail only')}</button>
                    </div>
                  </>
                )}
              </section>
            )}
          </>
        )}

        {running && tab === 'torrent' && (
          <>
            <section className={card}>
              <h3 className="text-xs font-semibold text-primary">{L('رابط magnet', 'Magnet link')}</h3>
              <input className={input} dir="ltr" placeholder="magnet:?xt=urn:btih:…" value={magnet} onChange={(e) => setMagnet(e.target.value)} />
              <input className={input} dir="ltr" placeholder={L('أرقام الملفات المطلوبة، مثل 1,3 (فارغ = الكل)', 'File numbers wanted, such as 1,3 (empty: all)')} value={torrentFiles} onChange={(e) => setTorrentFiles(e.target.value)} />
              <div className="flex flex-wrap gap-2">
                <button type="button" className={primary} disabled={busy || !magnet.trim()} onClick={() => void run(() => (torrentFiles.trim() ? mdm('/jobs', 'POST', { kind: 'torrent-get', url: magnet.trim(), files: torrentFiles.trim() }) : mdm('/add', 'POST', { url: magnet.trim() })), L('أُضيف التورنت', 'Torrent added'))}>{L('تنزيل', 'Download')}</button>
                <button type="button" className={quiet} disabled={busy || !magnet.trim()} onClick={() => void job('torrent-info', { url: magnet.trim() })}>{L('عرض الملفات', 'Show files')}</button>
              </div>
            </section>
            <section className={card}>
              <h3 className="text-xs font-semibold text-primary">{L('ملف .torrent', 'A .torrent file')}</h3>
              <input ref={torrentInput} type="file" accept=".torrent,application/x-bittorrent" className="text-xs" />
              <button
                type="button"
                className={primary}
                disabled={busy}
                onClick={() => {
                  const file = torrentInput.current?.files?.[0];
                  if (!file) return;
                  const wanted = torrentFiles.trim();
                  void run(() => mdm(`/torrent-file${wanted ? `?files=${encodeURIComponent(wanted)}` : ''}`, 'POST', file), L('أُضيف التورنت', 'Torrent added'));
                }}
              >
                {L('إضافة', 'Add')}
              </button>
            </section>
            <section className={card}>
              <h3 className="text-xs font-semibold text-primary">{L('إنشاء تورنت من ملف أو مجلد في مجلد التنزيلات', 'Create a torrent from a file or folder in the downloads folder')}</h3>
              <input className={input} dir="ltr" placeholder={L('المسار داخل مجلد التنزيلات', 'Path inside the downloads folder')} value={createPath} onChange={(e) => setCreatePath(e.target.value)} />
              <button type="button" className={quiet} disabled={busy || !createPath.trim()} onClick={() => void job('torrent-create', { path: createPath.trim() })}>{L('إنشاء', 'Create')}</button>
            </section>
          </>
        )}

        {running && tab === 'tools' && (
          <>
            <section className={card}>
              <h3 className="text-xs font-semibold text-primary">{L('تنزيل من عدة مرايا', 'Download from several mirrors')}</h3>
              <input className={input} dir="ltr" placeholder={L('الرابط الأساسي', 'Main address')} value={mirrorUrl} onChange={(e) => setMirrorUrl(e.target.value)} />
              <textarea className={`${input} h-20 py-1.5`} dir="ltr" placeholder={L('روابط المرايا، واحد في كل سطر', 'Mirror addresses, one per line')} value={mirrors} onChange={(e) => setMirrors(e.target.value)} />
              <input className={input} dir="ltr" placeholder={L('بصمة التحقق (اختياري)', 'Checksum (optional)')} value={mirrorSum} onChange={(e) => setMirrorSum(e.target.value)} />
              <button type="button" className={primary} disabled={busy || !mirrorUrl.trim()} onClick={() => void job('mirrors-get', { url: mirrorUrl.trim(), mirrors: mirrors.split('\n').map((m) => m.trim()).filter(Boolean), checksum: mirrorSum.trim() })}>{L('تنزيل', 'Download')}</button>
            </section>
            <section className={card}>
              <h3 className="text-xs font-semibold text-primary">{L('الأدوات المساعدة', 'Helper programs')}</h3>
              <p className="text-[11px] text-on-surface-variant">{L('الفيديو يحتاج yt-dlp و ffmpeg، والمعارض تحتاج gallery-dl.', 'Videos need yt-dlp and ffmpeg; galleries need gallery-dl.')}</p>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['install-ytdlp', 'yt-dlp'],
                    ['install-ffmpeg', 'ffmpeg'],
                    ['install-gallery-dl', 'gallery-dl'],
                    ['install-js-runtime', L('مشغّل JavaScript', 'JavaScript runtime')],
                    ['update-helpers', L('تحديث الكل', 'Update all')],
                  ] as const
                ).map(([kind, label]) => (
                  <button key={kind} type="button" className={quiet} disabled={busy} onClick={() => void job(kind)}>{label}</button>
                ))}
              </div>
            </section>
          </>
        )}

        {running && tab === 'devices' && (
          <>
            <section className={card}>
              <h3 className="text-xs font-semibold text-primary">{L('التحكم من الهاتف', 'Control from a phone')}</h3>
              {status?.remoteControl ? (
                <>
                  <button type="button" className={quiet} disabled={busy} onClick={() => void mdm<PairCode>('/pair', 'POST').then(setPairCode, fail)}>{L('رمز اقتران جديد', 'New pairing code')}</button>
                  {pairCode && (
                    <div className="text-xs" dir="ltr">
                      <p className="text-lg font-bold tracking-widest">{pairCode.code}</p>
                      <p className="text-on-surface-variant">{pairCode.minutes} min</p>
                      {pairCode.urls.map((u) => (
                        <p key={u}>{u}</p>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <p className="text-xs text-on-surface-variant">{L('التحكم عن بعد متوقف. شغّل الخادم مع MDM_REMOTE=1 لتفعيله.', 'Remote control is off. Start the server with MDM_REMOTE=1 to turn it on.')}</p>
              )}
            </section>
            <section className={card}>
              <h3 className="text-xs font-semibold text-primary">{L('الإرسال إلى جهاز آخر', 'Send to another device')}</h3>
              {devices?.pairing && <p className="text-xs" dir="auto">{devices.pairing}</p>}
              {[...(devices?.paired ?? []).map((d) => ({ ...d, paired: true })), ...(devices?.found ?? []).map((d) => ({ ...d, paired: false }))].map((d) => (
                <div key={`${d.id}-${d.paired}`} className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold" dir="auto">{d.name}</span>
                  <span className="text-on-surface-variant" dir="ltr">{d.url}</span>
                  {d.paired ? (
                    <>
                      <button type="button" className={quiet} disabled={busy || chosen.length === 0} onClick={() => void run(() => mdm('/devices', 'POST', { action: 'send', device: d.id, ids: chosen }), L('بدأ الإرسال', 'Sending'))}>
                        <Send className="h-3.5 w-3.5" />
                        {L(`إرسال المحدد (${chosen.length})`, `Send selected (${chosen.length})`)}
                      </button>
                      <button type="button" className={quiet} disabled={busy} onClick={() => void run(async () => setDevices(await mdm<Devices>('/devices', 'POST', { action: 'forget', device: d.id })))}>{L('إلغاء الاقتران', 'Unpair')}</button>
                    </>
                  ) : (
                    <button type="button" className={quiet} onClick={() => setPair({ ...pair, address: d.url })}>{L('اقتران', 'Pair')}</button>
                  )}
                </div>
              ))}
              {devices && devices.paired.length + devices.found.length === 0 && <p className="text-xs text-on-surface-variant">{L('لا توجد أجهزة بعد.', 'No devices yet.')}</p>}
              <div className="grid gap-2 sm:grid-cols-3">
                <input className={input} dir="ltr" placeholder={L('عنوان الجهاز', 'Device address')} value={pair.address} onChange={(e) => setPair({ ...pair, address: e.target.value })} />
                <input className={input} dir="ltr" placeholder={L('الرمز الظاهر عليه', 'The code it shows')} value={pair.code} onChange={(e) => setPair({ ...pair, code: e.target.value })} />
                <button type="button" className={primary} disabled={busy || !pair.address.trim() || !pair.code.trim()} onClick={() => void run(async () => setDevices(await mdm<Devices>('/devices', 'POST', { action: 'pair', address: pair.address.trim(), code: pair.code.trim() })))}>{L('اقتران', 'Pair')}</button>
              </div>
              <button type="button" className={quiet} onClick={() => void mdm<Devices>('/devices').then(setDevices, fail)}>
                <RefreshCw className="h-3.5 w-3.5" />
                {L('تحديث', 'Refresh')}
              </button>
            </section>
          </>
        )}

        {running && tab === 'settings' && <MdmSettingsPanel />}

        {running && jobs.length > 0 && tab !== 'settings' && tab !== 'list' && (
          <section className={card}>
            <h3 className="text-xs font-semibold text-primary">{L('المهام', 'Jobs')}</h3>
            {jobs.map((j) => (
              <div key={j.id} className="space-y-1">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold">{j.kind}</span>
                  <span className="min-w-0 flex-1 truncate text-on-surface-variant" dir="ltr">{j.label}</span>
                  <span>{{ running: L('تعمل', 'running'), done: L('انتهت', 'done'), failed: L('فشلت', 'failed'), cancelled: L('أُلغيت', 'cancelled') }[j.state]}</span>
                  <button type="button" className={icon} title={j.state === 'running' ? L('إلغاء', 'Cancel') : L('إخفاء', 'Dismiss')} onClick={() => void run(() => mdm(`/jobs/${encodeURIComponent(j.id)}`, 'DELETE'))}><X className="h-4 w-4" /></button>
                </div>
                {j.output.length > 0 && <pre className="max-h-48 overflow-auto rounded-lg bg-surface-container p-2 text-[11px]" dir="ltr">{j.output.slice(-200).join('\n')}</pre>}
              </div>
            ))}
          </section>
        )}
      </div>
    </div>
  );
};
