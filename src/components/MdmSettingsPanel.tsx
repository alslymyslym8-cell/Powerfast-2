import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import { usePowerFast } from '../store/usePowerFastStore';
import { mdm, type MdmQueueSettings, type MdmSettings } from '../logic/mdmClient';

type Field =
  | { key: string; kind: 'bool'; ar: string; en: string }
  | { key: string; kind: 'int'; ar: string; en: string }
  | { key: string; kind: 'text'; ar: string; en: string }
  | { key: string; kind: 'lines'; ar: string; en: string }
  | { key: string; kind: 'secret'; ar: string; en: string }
  | { key: string; kind: 'select'; ar: string; en: string; options: Array<[string | number, string, string]> };

const b = (key: string, ar: string, en: string): Field => ({ key, kind: 'bool', ar, en });
const n = (key: string, ar: string, en: string): Field => ({ key, kind: 'int', ar, en });
const t = (key: string, ar: string, en: string): Field => ({ key, kind: 'text', ar, en });

const GROUPS: Array<{ ar: string; en: string; fields: Field[] }> = [
  {
    ar: 'الاتصالات والسرعة',
    en: 'Connections and speed',
    fields: [
      n('max_connections', 'عدد الاتصالات لكل تنزيل', 'Connections per download'),
      b('many_connections', 'السماح بأكثر من 32 اتصالًا', 'Allow more than 32 connections'),
      n('retry_failed', 'إعادة المحاولة التلقائية عند الفشل (مرات)', 'Automatic retries of a failed download'),
      b('speed_limit_on', 'تحديد سرعة كل ملف', 'Limit each file’s speed'),
      n('speed_limit_kb', 'أقصى سرعة للملف (ك.بايت/ث)', 'Per-file limit (KB/s)'),
      b('limiter_on_startup', 'تشغيل محدّد السرعة عند البدء', 'Turn the limiter on at start'),
      b('limits_on', 'حدّ كمية التنزيل', 'Download quota'),
      n('limits_mb', 'الحد (ميغابايت)', 'Quota (MB)'),
      n('limits_hours', 'خلال (ساعات)', 'Per (hours)'),
      {
        key: 'duplicate_action',
        kind: 'select',
        ar: 'عند إضافة رابط مكرر',
        en: 'When a link is added twice',
        options: [
          [1, 'اسم مرقّم جديد', 'Numbered name'],
          [2, 'استبدال الملف', 'Overwrite'],
          [3, 'استكمال الموجود', 'Resume the existing one'],
          [0, 'إضافة دون سؤال', 'Add without asking'],
        ],
      },
      t('user_agent', 'User-Agent (فارغ = تلقائي)', 'User-Agent (empty: automatic)'),
      b('ignore_mtime', 'تجاهل تغيّر تاريخ الملف عند الاستكمال', 'Ignore a changed file date when resuming'),
      b('set_creation_date', 'إبقاء تاريخ الخادم على الملف', 'Keep the server’s date on files'),
      b('one_folder', 'حفظ كل شيء في مجلد واحد', 'Save everything in one folder'),
    ],
  },
  {
    ar: 'البروكسي و DNS',
    en: 'Proxy and DNS',
    fields: [
      {
        key: 'proxy_mode',
        kind: 'select',
        ar: 'البروكسي',
        en: 'Proxy',
        options: [
          [0, 'بدون', 'None'],
          [1, 'إعدادات النظام', 'System settings'],
          [2, 'سكربت تلقائي (PAC)', 'Automatic script (PAC)'],
          [3, 'يدوي', 'Manual'],
        ],
      },
      t('proxy_script', 'عنوان سكربت PAC', 'PAC script address'),
      {
        key: 'proxy_kind',
        kind: 'select',
        ar: 'نوع البروكسي اليدوي',
        en: 'Manual proxy type',
        options: [
          ['http', 'HTTP', 'HTTP'],
          ['https', 'HTTPS', 'HTTPS'],
          ['socks5', 'SOCKS5', 'SOCKS5'],
          ['socks4', 'SOCKS4', 'SOCKS4'],
        ],
      },
      t('proxy_host', 'الخادم', 'Host'),
      t('proxy_port', 'المنفذ', 'Port'),
      t('proxy_user', 'اسم المستخدم', 'User'),
      { key: 'proxy_pass', kind: 'secret', ar: 'كلمة المرور', en: 'Password' },
      b('proxy_remote_dns', 'حلّ الأسماء عبر البروكسي', 'Look names up through the proxy'),
      {
        key: 'dns_mode',
        kind: 'select',
        ar: 'DNS',
        en: 'DNS',
        options: [
          [0, 'النظام', 'System'],
          [1, 'DNS عادي', 'Plain DNS'],
          [2, 'DNS عبر TLS', 'DNS over TLS'],
          [3, 'DNS عبر HTTPS', 'DNS over HTTPS'],
        ],
      },
      {
        key: 'dns_provider',
        kind: 'select',
        ar: 'مزوّد DNS',
        en: 'DNS service',
        options: ['cloudflare', 'google', 'quad9', 'adguard', 'nextdns', 'custom'].map((v) => [v, v, v] as [string, string, string]),
      },
      t('dns_servers', 'خوادم DNS المخصّصة', 'Custom DNS servers'),
      t('dns_doh_url', 'عنوان DoH المخصّص', 'Custom DoH address'),
      b('dns_fallback', 'الرجوع إلى DNS النظام عند التعذّر', 'Fall back to the system’s DNS'),
      t('net_adapter', 'بطاقة الشبكة (مثل واجهة VPN)', 'Network adapter (a VPN’s, say)'),
      b('ftp_passive', 'FTP بالوضع السلبي', 'Passive FTP'),
    ],
  },
  {
    ar: 'الفيديو',
    en: 'Video',
    fields: [
      {
        key: 'video_container',
        kind: 'select',
        ar: 'صيغة الفيديو',
        en: 'Video file type',
        options: [
          ['mp4', 'MP4', 'MP4'],
          ['mkv', 'MKV', 'MKV'],
        ],
      },
      b('video_chapters', 'تضمين الفصول', 'Embed chapters'),
      b('video_split_chapters', 'تقسيم الفيديو حسب الفصول', 'Split into chapters'),
      b('video_cover', 'صورة الغلاف للملفات الصوتية', 'Cover picture for audio'),
      t('video_sound_language', 'لغة الصوت المفضّلة (مثل ar)', 'Preferred sound language (e.g. ar)'),
    ],
  },
  {
    ar: 'الأرشيفات',
    en: 'Archives',
    fields: [
      b('extract_auto', 'فك الضغط تلقائيًا بعد التنزيل', 'Extract archives when done'),
      b('extract_delete', 'نقل الأرشيف إلى السلة بعد الفك', 'Move the archive to the bin after'),
      b('test_archives', 'فحص سلامة الأرشيف بعد التنزيل', 'Test archives when done'),
      n('test_archives_gb', 'افحص حتى حجم (غيغابايت)', 'Test up to (GB)'),
      { key: 'archive_passwords', kind: 'secret', ar: 'كلمات مرور الأرشيفات (سطر لكل واحدة)', en: 'Archive passwords (one a line)' },
    ],
  },
  {
    ar: 'التورنت',
    en: 'Torrents',
    fields: [
      b('torrent_keep_sharing', 'متابعة المشاركة بعد الاكتمال', 'Keep sharing after finishing'),
      b('torrent_stop_ratio_on', 'إيقاف المشاركة عند نسبة', 'Stop sharing at a ratio'),
      n('torrent_stop_ratio', 'النسبة ×100 (100 = 1.00)', 'Ratio ×100 (100 = 1.00)'),
      b('torrent_stop_minutes_on', 'إيقاف المشاركة بعد مدة', 'Stop sharing after a time'),
      n('torrent_stop_minutes', 'الدقائق', 'Minutes'),
      b('torrent_upload_on', 'تحديد سرعة الرفع', 'Limit upload speed'),
      n('torrent_upload_kb', 'الرفع (ك.بايت/ث)', 'Upload (KB/s)'),
      b('torrent_upload_auto', 'استخدام نصف سرعة الرفع كحد أقصى', 'Use at most half my upload'),
      b('torrent_metered_pause', 'إيقاف المشاركة على الشبكات المحدودة', 'Pause sharing on metered networks'),
      b('torrent_incoming', 'قبول الاتصالات الواردة', 'Accept incoming connections'),
      b('torrent_upnp', 'فتح المنفذ عبر UPnP', 'Map the port with UPnP'),
      n('torrent_port', 'المنفذ (0 = تلقائي)', 'Port (0: any)'),
      b('torrent_utp', 'uTP', 'uTP'),
      b('torrent_dht', 'DHT', 'DHT'),
      b('torrent_lsd', 'اكتشاف الأقران المحليين', 'Local peer discovery'),
      {
        key: 'torrent_encryption',
        kind: 'select',
        ar: 'التشفير',
        en: 'Encryption',
        options: [
          ['prefer', 'مفضّل', 'Prefer'],
          ['require', 'إلزامي', 'Require'],
          ['disabled', 'معطّل', 'Off'],
        ],
      },
      b('torrent_proxy', 'التورنت عبر بروكسي SOCKS5', 'Torrents through the SOCKS5 proxy'),
      t('torrent_blocklist', 'عنوان قائمة الحظر', 'Blocklist address'),
      b('torrent_public_trackers', 'إضافة متتبعات عامة', 'Add public trackers'),
      { key: 'torrent_extra_trackers', kind: 'lines', ar: 'متتبعاتي (سطر لكل واحد)', en: 'My trackers (one a line)' },
      { key: 'torrent_banned', kind: 'lines', ar: 'الأقران المحظورون', en: 'Banned peers' },
      { key: 'torrent_excluded', kind: 'lines', ar: 'أسماء ملفات مستثناة (مثل ‎*.exe)', en: 'Excluded file names (*.exe)' },
      b('torrent_create_folder', 'إنشاء مجلد لكل تورنت', 'A folder for each torrent'),
    ],
  },
  {
    ar: 'حسابات Debrid',
    en: 'Debrid accounts',
    fields: [
      b('debrid_on', 'تنزيل روابط الاستضافة عبر الحسابات', 'Download file-host links through the accounts'),
      b('debrid_torrents', 'إرسال التورنت إلى الحساب', 'Send torrents to the account'),
    ],
  },
];

const DEBRID = ['RealDebrid', 'AllDebrid', 'Premiumize', 'TorBox', 'MegaDebrid', 'DebridLink'];
const DAYS_AR = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
const DAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const KEPT = '••••';

const input = 'h-9 w-full rounded-lg border border-outline-variant bg-surface px-2.5 text-xs outline-none focus:border-primary';
const card = 'rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-3';
const ghost = 'inline-flex h-8 items-center gap-1 rounded-lg border border-outline-variant px-2.5 text-xs hover:bg-surface-container-high cursor-pointer';

const clockText = (c: [number, number, number] | null) => (c ? `${String(c[0]).padStart(2, '0')}:${String(c[1]).padStart(2, '0')}` : '');
const clockOf = (v: string): [number, number, number] | null => {
  const m = /^(\d\d):(\d\d)$/.exec(v);
  return m ? [Number(m[1]), Number(m[2]), 0] : null;
};

export const MdmSettingsPanel: React.FC = () => {
  const { lang, showToast } = usePowerFast();
  const ar = lang === 'ar';
  const L = (a: string, e: string) => (ar ? a : e);
  const [data, setData] = useState<MdmSettings | null>(null);
  const [changed, setChanged] = useState<Record<string, unknown>>({});
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await mdm<MdmSettings>('/settings'));
      setChanged({});
      setDirty(new Set());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => void load(), [load]);

  if (!data) return <p className="p-4 text-xs text-on-surface-variant">{error ?? L('جارٍ التحميل…', 'Loading…')}</p>;

  const edit = <K extends 'siteRules' | 'siteLogins' | 'debridAccounts' | 'categories' | 'queues' | 'rss'>(key: K, value: MdmSettings[K]) => {
    setData({ ...data, [key]: value });
    setDirty(new Set(dirty).add(key));
  };
  const valueOf = (key: string) => (key in changed ? changed[key] : data.values[key]);
  const set = (key: string, value: unknown) => setChanged({ ...changed, [key]: value });
  const pending = Object.keys(changed).length + dirty.size;

  const save = async () => {
    setBusy(true);
    try {
      const patch: Record<string, unknown> = {};
      if (Object.keys(changed).length) patch.values = changed;
      for (const key of dirty) patch[key] = data[key as keyof MdmSettings];
      setData(await mdm<MdmSettings>('/settings', 'PUT', patch));
      setChanged({});
      setDirty(new Set());
      setError(null);
      showToast(L('تم الحفظ وأُعيد تشغيل المحرك.', 'Saved; the engine was restarted.'));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const renderField = (f: Field) => {
    const label = L(f.ar, f.en);
    const v = valueOf(f.key);
    if (f.kind === 'bool') {
      return (
        <label key={f.key} className="flex items-center justify-between gap-3 text-xs">
          <span>{label}</span>
          <input type="checkbox" className="h-4 w-4 accent-primary" checked={v === true} onChange={(e) => set(f.key, e.target.checked)} />
        </label>
      );
    }
    let control: React.ReactNode;
    if (f.kind === 'int') {
      control = <input type="number" dir="ltr" className={input} value={typeof v === 'number' ? v : ''} onChange={(e) => set(f.key, Math.trunc(Number(e.target.value)))} />;
    } else if (f.kind === 'select') {
      control = (
        <select className={input} value={String(v ?? '')} onChange={(e) => set(f.key, f.options.find((o) => String(o[0]) === e.target.value)?.[0])}>
          {f.options.map((o) => (
            <option key={String(o[0])} value={String(o[0])}>
              {L(o[1], o[2])}
            </option>
          ))}
        </select>
      );
    } else if (f.kind === 'lines') {
      control = (
        <textarea dir="ltr" rows={3} className={`${input} h-auto py-2 font-mono`} value={Array.isArray(v) ? v.join('\n') : ''} onChange={(e) => set(f.key, e.target.value.split('\n'))} />
      );
    } else if (f.kind === 'secret') {
      control = (
        <input
          type="password"
          dir="ltr"
          autoComplete="new-password"
          className={input}
          placeholder={data.secrets[f.key] ? L('محفوظة، اكتب لتغييرها', 'Kept; type to change') : ''}
          value={typeof changed[f.key] === 'string' ? (changed[f.key] as string) : ''}
          onChange={(e) => set(f.key, e.target.value)}
        />
      );
    } else {
      control = <input dir="ltr" className={input} value={typeof v === 'string' ? v : ''} onChange={(e) => set(f.key, e.target.value)} />;
    }
    return (
      <label key={f.key} className="block space-y-1 text-xs">
        <span className="text-on-surface-variant">{label}</span>
        {control}
      </label>
    );
  };

  const queuePatch = (i: number, patch: Partial<MdmQueueSettings>) => edit('queues', data.queues.map((q, k) => (k === i ? { ...q, ...patch } : q)));
  const schedulePatch = (i: number, patch: Partial<MdmQueueSettings['schedule']>) => queuePatch(i, { schedule: { ...data.queues[i].schedule, ...patch } });
  const remove = <T,>(list: T[], i: number) => list.filter((_, k) => k !== i);
  const patchAt = <T,>(list: T[], i: number, patch: Partial<T>) => list.map((x, k) => (k === i ? { ...x, ...patch } : x));

  return (
    <div className="space-y-3">
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-outline-variant bg-surface-card p-3">
        <p className="text-xs text-on-surface-variant">
          {L('الحفظ يوقف المحرك ثوانيَ ثم يعيد تشغيله ويستكمل التنزيلات.', 'Saving stops the engine for a few seconds, then restarts it and resumes downloads.')}
        </p>
        <button type="button" disabled={busy || pending === 0} onClick={() => void save()} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-on-primary disabled:opacity-50 cursor-pointer">
          <Save className="h-3.5 w-3.5" />
          {busy ? L('جارٍ الحفظ…', 'Saving…') : L('حفظ', 'Save')}
        </button>
        {error && <p className="w-full text-xs text-error" dir="auto">{error}</p>}
      </div>

      {GROUPS.map((g) => (
        <section key={g.en} className={card}>
          <h3 className="text-xs font-semibold text-primary">{L(g.ar, g.en)}</h3>
          <div className="grid gap-3 sm:grid-cols-2">{g.fields.map(renderField)}</div>
          {g.en === 'Debrid accounts' && (
            <div className="space-y-2">
              {data.debridAccounts.map((a, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2 text-xs">
                  <input type="checkbox" className="h-4 w-4 accent-primary" checked={a.enabled} onChange={(e) => edit('debridAccounts', patchAt(data.debridAccounts, i, { enabled: e.target.checked }))} />
                  {a.id !== undefined ? (
                    <span className="flex-1" dir="ltr">{a.service} {a.user} {a.state}</span>
                  ) : (
                    <>
                      <select className={`${input} w-36`} value={a.service} onChange={(e) => edit('debridAccounts', patchAt(data.debridAccounts, i, { service: e.target.value }))}>
                        {DEBRID.map((s) => <option key={s}>{s}</option>)}
                      </select>
                      <input type="password" dir="ltr" autoComplete="new-password" className={`${input} flex-1`} placeholder="API token" value={a.token ?? ''} onChange={(e) => edit('debridAccounts', patchAt(data.debridAccounts, i, { token: e.target.value }))} />
                    </>
                  )}
                  <button type="button" className={ghost} onClick={() => edit('debridAccounts', remove(data.debridAccounts, i))}><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              ))}
              <button type="button" className={ghost} onClick={() => edit('debridAccounts', [...data.debridAccounts, { service: DEBRID[0], enabled: true, token: '' }])}>
                <Plus className="h-3.5 w-3.5" />{L('حساب برمز API', 'Account by API token')}
              </button>
            </div>
          )}
        </section>
      ))}

      <section className={card}>
        <h3 className="text-xs font-semibold text-primary">{L('الطوابير والجدولة', 'Queues and the scheduler')}</h3>
        {data.queues.map((q, i) => (
          <div key={q.name + i} className="space-y-2 rounded-xl border border-outline-variant/60 p-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <input className={`${input} flex-1`} dir="auto" value={q.name} disabled={i < 2 || !q.remove && data.queues.length > i && !dirty.has(`new:${i}`) && false} readOnly={i < 2} onChange={(e) => queuePatch(i, { name: e.target.value })} />
              <label className="flex items-center gap-1">{L('ملفات معًا', 'At once')}
                <input type="number" min={1} max={100} dir="ltr" className={`${input} w-16`} value={q.files_at_once} onChange={(e) => queuePatch(i, { files_at_once: Math.trunc(Number(e.target.value)) })} />
              </label>
              {i >= 2 && <button type="button" className={ghost} onClick={() => queuePatch(i, { remove: !q.remove })}>{q.remove ? L('تراجع', 'Undo') : <Trash2 className="h-3.5 w-3.5" />}</button>}
            </div>
            {!q.remove && (
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-1">{L('يبدأ', 'Start')}<input type="time" dir="ltr" className={`${input} w-28`} value={clockText(q.schedule.start_at)} onChange={(e) => schedulePatch(i, { start_at: clockOf(e.target.value) })} /></label>
                <label className="flex items-center gap-1">{L('يتوقف', 'Stop')}<input type="time" dir="ltr" className={`${input} w-28`} value={clockText(q.schedule.stop_at)} onChange={(e) => schedulePatch(i, { stop_at: clockOf(e.target.value) })} /></label>
                <label className="flex items-center gap-1"><input type="checkbox" className="accent-primary" checked={q.schedule.start_on_startup} onChange={(e) => schedulePatch(i, { start_on_startup: e.target.checked })} />{L('عند بدء التشغيل', 'On startup')}</label>
                <span className="flex flex-wrap gap-1">
                  {q.schedule.days.map((on, d) => (
                    <button key={d} type="button" onClick={() => schedulePatch(i, { days: q.schedule.days.map((x, k) => (k === d ? !x : x)) })} className={`rounded-full px-2 py-0.5 cursor-pointer ${on ? 'bg-primary text-on-primary' : 'bg-surface-container text-on-surface-variant'}`}>
                      {(ar ? DAYS_AR : DAYS_EN)[d]}
                    </button>
                  ))}
                </span>
              </div>
            )}
          </div>
        ))}
        <button type="button" className={ghost} onClick={() => edit('queues', [...data.queues, { name: L('طابور جديد', 'New queue'), files_at_once: 4, schedule: { start_on_startup: false, start_at: null, stop_at: null, days: Array(7).fill(true), retries: null } }])}>
          <Plus className="h-3.5 w-3.5" />{L('طابور', 'Queue')}
        </button>
      </section>

      <section className={card}>
        <h3 className="text-xs font-semibold text-primary">{L('الفئات المخصّصة', 'Custom categories')}</h3>
        {data.categories.map((c, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
            <input className={input} dir="auto" placeholder={L('الاسم', 'Name')} value={c.name} onChange={(e) => edit('categories', patchAt(data.categories, i, { name: e.target.value }))} />
            <input className={input} dir="ltr" placeholder="ISO ZIP MKV" value={c.types} onChange={(e) => edit('categories', patchAt(data.categories, i, { types: e.target.value }))} />
            <input className={input} dir="ltr" placeholder="example.com *.example.com" value={c.sites} onChange={(e) => edit('categories', patchAt(data.categories, i, { sites: e.target.value }))} />
            <button type="button" className={ghost} onClick={() => edit('categories', remove(data.categories, i))}><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        ))}
        <button type="button" className={ghost} onClick={() => edit('categories', [...data.categories, { name: '', types: '', sites: '' }])}><Plus className="h-3.5 w-3.5" />{L('فئة', 'Category')}</button>
      </section>

      <section className={card}>
        <h3 className="text-xs font-semibold text-primary">{L('قواعد المواقع', 'Site rules')}</h3>
        {data.siteRules.map((r, i) => (
          <div key={i} className="space-y-2 rounded-xl border border-outline-variant/60 p-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <input className={input} dir="ltr" placeholder="*.example.com" value={r.site} onChange={(e) => edit('siteRules', patchAt(data.siteRules, i, { site: e.target.value }))} />
              <input className={input} dir="ltr" placeholder="User-Agent" value={r.user_agent} onChange={(e) => edit('siteRules', patchAt(data.siteRules, i, { user_agent: e.target.value }))} />
              <input className={input} dir="ltr" placeholder={L('بروكسي خاص (فارغ = كالإعدادات)', 'Own proxy (empty: as in settings)')} value={r.proxy ?? ''} onChange={(e) => edit('siteRules', patchAt(data.siteRules, i, { proxy: e.target.value || null }))} />
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" className="accent-primary" checked={r.browser_like} onChange={(e) => edit('siteRules', patchAt(data.siteRules, i, { browser_like: e.target.checked }))} />{L('الاتصال كمتصفح دائمًا', 'Always connect as a browser')}</label>
            </div>
            <textarea
              dir="ltr"
              rows={2}
              className={`${input} h-auto py-2 font-mono`}
              placeholder="Header-Name: value"
              value={r.headers.map(([k, v]) => `${k}: ${v ?? KEPT}`).join('\n')}
              onChange={(e) =>
                edit('siteRules', patchAt(data.siteRules, i, {
                  headers: e.target.value.split('\n').filter((l) => l.includes(':')).map((l) => {
                    const at = l.indexOf(':');
                    const value = l.slice(at + 1).trim();
                    return [l.slice(0, at).trim(), value === KEPT ? null : value] as [string, string | null];
                  }),
                }))
              }
            />
            <button type="button" className={ghost} onClick={() => edit('siteRules', remove(data.siteRules, i))}><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        ))}
        <button type="button" className={ghost} onClick={() => edit('siteRules', [...data.siteRules, { site: '', user_agent: '', browser_like: false, headers: [] }])}><Plus className="h-3.5 w-3.5" />{L('قاعدة', 'Rule')}</button>
      </section>

      <section className={card}>
        <h3 className="text-xs font-semibold text-primary">{L('تسجيلات دخول المواقع', 'Site logins')}</h3>
        {data.siteLogins.map((l, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
            <input className={input} dir="ltr" placeholder="example.com/path" value={l.site} onChange={(e) => edit('siteLogins', patchAt(data.siteLogins, i, { site: e.target.value }))} />
            <input className={input} dir="ltr" placeholder={L('المستخدم', 'User')} value={l.user} onChange={(e) => edit('siteLogins', patchAt(data.siteLogins, i, { user: e.target.value }))} />
            <input type="password" autoComplete="new-password" className={input} dir="ltr" placeholder={l.hasPassword ? L('محفوظة', 'Kept') : L('كلمة المرور', 'Password')} value={l.password ?? ''} onChange={(e) => edit('siteLogins', patchAt(data.siteLogins, i, { password: e.target.value || undefined }))} />
            <button type="button" className={ghost} onClick={() => edit('siteLogins', remove(data.siteLogins, i))}><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        ))}
        <button type="button" className={ghost} onClick={() => edit('siteLogins', [...data.siteLogins, { site: '', user: '', password: '' }])}><Plus className="h-3.5 w-3.5" />{L('تسجيل دخول', 'Login')}</button>
      </section>

      <section className={card}>
        <h3 className="text-xs font-semibold text-primary">{L('خلاصات RSS للتورنت', 'RSS feeds for torrents')}</h3>
        <label className="flex items-center gap-2 text-xs">{L('التحديث كل (دقائق)', 'Fetch every (minutes)')}
          <input type="number" min={5} dir="ltr" className={`${input} w-20`} value={data.rss.minutes} onChange={(e) => edit('rss', { ...data.rss, minutes: Math.trunc(Number(e.target.value)) })} />
        </label>
        {data.rss.feeds.map((f, i) => (
          <div key={i} className="space-y-1">
            <div className="flex gap-2">
              <input className={`${input} flex-1`} dir="ltr" placeholder="https://…/rss" value={f.url} onChange={(e) => edit('rss', { ...data.rss, feeds: patchAt(data.rss.feeds, i, { url: e.target.value, id: undefined }) })} />
              <button type="button" className={ghost} onClick={() => edit('rss', { ...data.rss, feeds: remove(data.rss.feeds, i) })}><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
            {(f.title || f.error) && <p className="text-[11px] text-on-surface-variant" dir="auto">{f.title} {f.error && <span className="text-error">{f.error}</span>} {f.articles?.length ? `(${f.articles.length})` : ''}</p>}
          </div>
        ))}
        <button type="button" className={ghost} onClick={() => edit('rss', { ...data.rss, feeds: [...data.rss.feeds, { url: '' }] })}><Plus className="h-3.5 w-3.5" />{L('خلاصة', 'Feed')}</button>
        {data.rss.rules.map((r, i) => {
          const patch = (p: Partial<MdmSettings['rss']['rules'][number]>) => edit('rss', { ...data.rss, rules: patchAt(data.rss.rules, i, p) });
          return (
            <div key={i} className="grid gap-2 rounded-xl border border-outline-variant/60 p-3 sm:grid-cols-2">
              <input className={input} dir="auto" placeholder={L('اسم القاعدة', 'Rule name')} value={r.name} onChange={(e) => patch({ name: e.target.value })} />
              <input className={input} dir="ltr" placeholder={L('الحلقات مثل 1x2;2x1-', 'Episodes, e.g. 1x2;2x1-')} value={r.episodes} onChange={(e) => patch({ episodes: e.target.value })} />
              <input className={input} dir="auto" placeholder={L('يجب أن يحتوي العنوان', 'Title must contain')} value={r.must} onChange={(e) => patch({ must: e.target.value })} />
              <input className={input} dir="auto" placeholder={L('يجب ألا يحتوي', 'Must not contain')} value={r.must_not} onChange={(e) => patch({ must_not: e.target.value })} />
              <div className="flex flex-wrap items-center gap-3 text-xs sm:col-span-2">
                <label className="flex items-center gap-1"><input type="checkbox" className="accent-primary" checked={r.enabled} onChange={(e) => patch({ enabled: e.target.checked })} />{L('مفعّلة', 'Enabled')}</label>
                <label className="flex items-center gap-1"><input type="checkbox" className="accent-primary" checked={r.regex} onChange={(e) => patch({ regex: e.target.checked })} />Regex</label>
                <label className="flex items-center gap-1"><input type="checkbox" className="accent-primary" checked={r.later} onChange={(e) => patch({ later: e.target.checked })} />{L('إضافة دون بدء', 'Add without starting')}</label>
                <button type="button" className={ghost} onClick={() => edit('rss', { ...data.rss, rules: remove(data.rss.rules, i) })}><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            </div>
          );
        })}
        <button type="button" className={ghost} onClick={() => edit('rss', { ...data.rss, rules: [...data.rss.rules, { name: '', enabled: true, must: '', must_not: '', regex: false, episodes: '', feeds: [], later: false }] })}><Plus className="h-3.5 w-3.5" />{L('قاعدة تنزيل تلقائي', 'Auto-download rule')}</button>
      </section>
    </div>
  );
};
