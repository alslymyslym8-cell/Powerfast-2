import React, { useCallback, useEffect, useState } from 'react';
import {
  Download,
  Film,
  Layers,
  Magnet,
  Pause,
  Play,
  RefreshCw,
  Trash2,
  Upload,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { usePowerFast } from '../store/usePowerFastStore';
import { formatBytes } from '../logic/format';

interface EngineStatus {
  ffmpegAvailable: boolean;
  ffprobeAvailable: boolean;
  ffmpegVersion: string | null;
  parallelRangeAvailable: boolean;
  torrentEngineAvailable: boolean;
  activeTorrents: number;
}

interface TorrentPeerSample {
  ip: string;
  port: number;
  source: string;
  connected: boolean;
  handshaked: boolean;
  clientId: string;
  unchoked: boolean;
  downloadedBytes: number;
}

interface TorrentSessionView {
  id: string;
  infoHash: string;
  name: string;
  state: 'announcing' | 'active' | 'paused' | 'completed' | 'error';
  totalBytes: number;
  downloadedBytes: number;
  downloadSpeedBps: number;
  pieceCount: number;
  verifiedPieces: number;
  trackers: Array<{
    url: string;
    protocol: string;
    status: string;
    seeders: number;
    leechers: number;
    peersFound: number;
    error?: string;
  }>;
  peersTotal: number;
  peersHandshaked: number;
  peersSample: TorrentPeerSample[];
  hasOutputFile: boolean;
  lastError: string | null;
}

interface ProbeSummary {
  format: string;
  durationSec: number | null;
  sizeBytes: number;
  streams: Array<{
    codecType: string;
    codecName: string;
    width?: number;
    height?: number;
    channels?: number;
  }>;
}

export const ServerEnginesPanel: React.FC = () => {
  const { lang, isRtl, arabicDigits, showToast } = usePowerFast();
  const [status, setStatus] = useState<EngineStatus | null>(null);

  // FFmpeg muxer state
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [subtitleFile, setSubtitleFile] = useState<File | null>(null);
  const [outputFormat, setOutputFormat] = useState<'mp4' | 'mkv'>('mp4');
  const [muxBusy, setMuxBusy] = useState(false);
  const [muxResult, setMuxResult] = useState<string | null>(null);
  const [muxError, setMuxError] = useState<string | null>(null);
  const [probeInfo, setProbeInfo] = useState<ProbeSummary | null>(null);

  // Parallel Range TCP downloader state
  const [segUrl, setSegUrl] = useState('');
  const [segParts, setSegParts] = useState(8);
  const [segBusy, setSegBusy] = useState(false);
  const [segSummary, setSegSummary] = useState<string | null>(null);
  const [segError, setSegError] = useState<string | null>(null);

  // Real BitTorrent P2P client state
  const [magnetInput, setMagnetInput] = useState('');
  const [btBusy, setBtBusy] = useState(false);
  const [btError, setBtError] = useState<string | null>(null);
  const [btSessions, setBtSessions] = useState<TorrentSessionView[]>([]);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/status');
      if (res.ok) {
        const d = (await res.json()) as EngineStatus;
        setStatus(d);
      }
    } catch {
      // ignore
    }
  }, []);

  const loadTorrents = useCallback(async () => {
    try {
      const res = await fetch('/api/torrent/list');
      if (res.ok) {
        const d = (await res.json()) as { sessions?: TorrentSessionView[] };
        setBtSessions(d.sessions ?? []);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void loadStatus();
    void loadTorrents();
  }, [loadStatus, loadTorrents]);

  useEffect(() => {
    const hasLive = btSessions.some((s) => s.state === 'announcing' || s.state === 'active');
    if (!hasLive) return;
    const timer = window.setInterval(() => {
      void loadTorrents();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [btSessions, loadTorrents]);

  const handleMuxSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!videoFile && !audioFile) {
      setMuxError(lang === 'ar' ? 'اختر ملف فيديو أو صوت على الأقل.' : 'Select at least a video or audio file.');
      return;
    }
    setMuxBusy(true);
    setMuxError(null);
    setMuxResult(null);
    setProbeInfo(null);
    try {
      const sessRes = await fetch('/api/media/session', { method: 'POST' });
      const sessData = (await sessRes.json()) as { id?: string; error?: string };
      if (!sessRes.ok || !sessData.id) throw new Error(sessData.error || 'Could not create FFmpeg session.');
      const sid = sessData.id;

      const uploadTrack = async (role: 'video' | 'audio' | 'subtitle', file: File) => {
        const qs = new URLSearchParams({ role, name: file.name });
        const upRes = await fetch(`/api/media/session/${sid}/track?${qs.toString()}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: await file.arrayBuffer(),
        });
        const upData = (await upRes.json()) as { ok?: boolean; error?: string; probe?: ProbeSummary | null };
        if (!upRes.ok) throw new Error(upData.error || `Failed to upload ${role} track.`);
        if (role === 'video' && upData.probe) setProbeInfo(upData.probe);
      };

      if (videoFile) await uploadTrack('video', videoFile);
      if (audioFile) await uploadTrack('audio', audioFile);
      if (subtitleFile) await uploadTrack('subtitle', subtitleFile);

      const baseName = (videoFile || audioFile)!.name.replace(/\.[^.]+$/, '') + '_muxed';
      const muxRes = await fetch(`/api/media/session/${sid}/remux`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ outputFormat, outputBaseName: baseName }),
      });
      if (!muxRes.ok) {
        const errJson = (await muxRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || `FFmpeg failed (HTTP ${muxRes.status})`);
      }
      const summary = muxRes.headers.get('X-PowerFast-Mux-Summary') || `Remuxed → .${outputFormat}`;
      const blob = await muxRes.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${baseName}.${outputFormat}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);

      const msg = `${summary} • ${formatBytes(blob.size, { sizeUnits: 'binary', arabic: arabicDigits })}`;
      setMuxResult(msg);
      showToast(lang === 'ar' ? 'اكتمل دمج/تحويل الملف عبر FFmpeg.' : 'FFmpeg mux/remux completed.');
    } catch (err) {
      setMuxError(err instanceof Error ? err.message : 'Muxing failed.');
    } finally {
      setMuxBusy(false);
    }
  };

  const handleParallelDownload = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = segUrl.trim();
    if (!/^https?:\/\//i.test(target)) {
      setSegError(lang === 'ar' ? 'أدخل رابط HTTP/HTTPS صحيحاً.' : 'Enter a valid http:// or https:// URL.');
      return;
    }
    setSegBusy(true);
    setSegError(null);
    setSegSummary(null);
    try {
      const qs = new URLSearchParams({ url: target, parts: String(segParts) });
      const res = await fetch(`/api/download/segmented?${qs.toString()}`);
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || `HTTP ${res.status}`);
      }
      const partsUsed = res.headers.get('X-PowerFast-Parts-Used') || '1';
      const parallelUsed = res.headers.get('X-PowerFast-Parallel') === 'true';
      const durationMs = Number(res.headers.get('X-PowerFast-Duration-Ms') || 0);
      const speedBps = Number(res.headers.get('X-PowerFast-Speed-Bps') || 0);
      const disp = res.headers.get('Content-Disposition') || '';
      const fnMatch = disp.match(/filename="?([^";]+)"?/i);
      const fileName = fnMatch?.[1] || 'download.bin';

      const blob = await res.blob();
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = dlUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(dlUrl), 5000);

      setSegSummary(
        lang === 'ar'
          ? `${parallelUsed ? `تم عبر ${partsUsed} اتصالات TCP متوازية` : 'اتصال واحد (الخادم لا يدعم Range)'} • ${formatBytes(blob.size, { arabic: arabicDigits })} • ${(durationMs / 1000).toFixed(2)}ث • ${formatBytes(speedBps, { arabic: arabicDigits })}/ث`
          : `${parallelUsed ? `Downloaded with ${partsUsed} parallel TCP sockets` : 'Single stream (origin does not support Range)'} • ${formatBytes(blob.size, { arabic: arabicDigits })} • ${(durationMs / 1000).toFixed(2)}s • ${formatBytes(speedBps, { arabic: arabicDigits })}/s`,
      );
      showToast(lang === 'ar' ? `اكتمل التنزيل المتوازي: ${fileName}` : `Parallel download finished: ${fileName}`);
    } catch (err) {
      setSegError(err instanceof Error ? err.message : 'Parallel download failed.');
    } finally {
      setSegBusy(false);
    }
  };

  const handleStartMagnet = async (e: React.FormEvent) => {
    e.preventDefault();
    const uri = magnetInput.trim();
    if (!uri.startsWith('magnet:?')) {
      setBtError(lang === 'ar' ? 'أدخل رابط magnet:? صحيحاً.' : 'Enter a valid magnet:? URI.');
      return;
    }
    setBtBusy(true);
    setBtError(null);
    try {
      const res = await fetch('/api/torrent/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ magnetUri: uri }),
      });
      const data = (await res.json()) as { session?: TorrentSessionView; error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to start torrent.');
      setMagnetInput('');
      await loadTorrents();
      showToast(lang === 'ar' ? 'بدأ الاتصال الحقيقي بالمتتبعات والأقران.' : 'Started live tracker & peer swarm connection.');
    } catch (err) {
      setBtError(err instanceof Error ? err.message : 'Could not start torrent.');
    } finally {
      setBtBusy(false);
    }
  };

  const handleStartTorrentFile = async (file: File) => {
    setBtBusy(true);
    setBtError(null);
    try {
      const res = await fetch('/api/torrent/start-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: await file.arrayBuffer(),
      });
      const data = (await res.json()) as { session?: TorrentSessionView; error?: string };
      if (!res.ok) throw new Error(data.error || 'Invalid .torrent file.');
      await loadTorrents();
      showToast(lang === 'ar' ? `تم تشغيل ملف التورنت: ${data.session?.name}` : `Started .torrent: ${data.session?.name}`);
    } catch (err) {
      setBtError(err instanceof Error ? err.message : 'Could not start .torrent file.');
    } finally {
      setBtBusy(false);
    }
  };

  const controlTorrent = async (id: string, action: 'pause' | 'resume' | 'remove') => {
    if (action === 'remove') {
      await fetch(`/api/torrent/${id}`, { method: 'DELETE' });
    } else {
      await fetch(`/api/torrent/${id}/${action}`, { method: 'POST' });
    }
    await loadTorrents();
  };

  return (
    <div className="space-y-4" dir={isRtl ? 'rtl' : 'ltr'}>
      {/* Live Engine Capability Banner */}
      <section className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-primary">
            {lang === 'ar' ? 'المحركات الحقيقية المفعّلة على الخادم' : 'Live Built-In Server Engines'}
          </h2>
          <button
            type="button"
            onClick={() => {
              void loadStatus();
              void loadTorrents();
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-outline-variant px-2 py-1 text-[11px] hover:bg-surface-container cursor-pointer"
          >
            <RefreshCw className="h-3 w-3" />
            <span>{lang === 'ar' ? 'تحديث' : 'Refresh'}</span>
          </button>
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          <div className="rounded-xl border border-outline-variant/60 bg-surface-container/30 p-2.5 flex items-start gap-2">
            {status?.ffmpegAvailable ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-success mt-0.5" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-warning mt-0.5" />
            )}
            <div className="min-w-0">
              <div className="font-semibold">FFmpeg Remux & Mux</div>
              <div className="text-[11px] text-on-surface-variant truncate" dir="ltr">
                {status?.ffmpegAvailable ? `v${status.ffmpegVersion || 'ready'}` : 'Checking...'}
              </div>
            </div>
          </div>
          <div className="rounded-xl border border-outline-variant/60 bg-surface-container/30 p-2.5 flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-success mt-0.5" />
            <div className="min-w-0">
              <div className="font-semibold">{lang === 'ar' ? 'TCP متوازي 1–16' : '1–16 Parallel TCP'}</div>
              <div className="text-[11px] text-on-surface-variant">
                {lang === 'ar' ? 'نشط (تقسيم Range على القرص)' : 'Active (Range disk assembly)'}
              </div>
            </div>
          </div>
          <div className="rounded-xl border border-outline-variant/60 bg-surface-container/30 p-2.5 flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-success mt-0.5" />
            <div className="min-w-0">
              <div className="font-semibold">{lang === 'ar' ? 'تورنت P2P مباشر' : 'Live BitTorrent P2P'}</div>
              <div className="text-[11px] text-on-surface-variant">
                {lang === 'ar'
                  ? `HTTP/UDP Trackers · ${status?.activeTorrents ?? 0} نشط`
                  : `HTTP/UDP Trackers · ${status?.activeTorrents ?? 0} active`}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 1. FFmpeg Remux & Track Muxer */}
      <section className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-3 text-xs">
        <div className="flex items-center gap-2">
          <Film className="h-4 w-4 text-primary" />
          <h3 className="text-sm font-semibold">
            {lang === 'ar' ? 'دمج المسارات وتحويل TS → MP4 (FFmpeg الحقيقي)' : 'FFmpeg Track Muxer & TS → MP4 Remuxer'}
          </h3>
        </div>
        <p className="text-[11px] text-on-surface-variant">
          {lang === 'ar'
            ? 'اختر ملف فيديو (.ts/.mp4/.mkv) وأضف مسار صوت أو ترجمة منفصلة لدمجها فعلياً بـ FFmpeg دون فقدان الجودة (stream copy متى أمكن).'
            : 'Pick a video file (.ts/.mp4/.mkv) plus optional separate audio and subtitle tracks to mux/remux with real server FFmpeg (stream copy when compatible).'}
        </p>
        <form onSubmit={(e) => void handleMuxSubmit(e)} className="space-y-2.5">
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="rounded-xl border border-dashed border-outline-variant p-2.5 cursor-pointer hover:bg-surface-container/40">
              <div className="font-semibold mb-1">{lang === 'ar' ? 'فيديو (.ts / .mp4 / .mkv)' : 'Video (.ts/.mp4/.mkv)'}</div>
              <input
                type="file"
                accept=".ts,.m2ts,.mp4,.mkv,.webm,.mov,.m4s,.m4v"
                onChange={(e) => setVideoFile(e.target.files?.[0] ?? null)}
                className="w-full text-[11px]"
              />
            </label>
            <label className="rounded-xl border border-dashed border-outline-variant p-2.5 cursor-pointer hover:bg-surface-container/40">
              <div className="font-semibold mb-1">{lang === 'ar' ? 'صوت منفصل (اختياري)' : 'Audio Track (optional)'}</div>
              <input
                type="file"
                accept=".m4a,.mp3,.aac,.opus,.ogg,.wav"
                onChange={(e) => setAudioFile(e.target.files?.[0] ?? null)}
                className="w-full text-[11px]"
              />
            </label>
            <label className="rounded-xl border border-dashed border-outline-variant p-2.5 cursor-pointer hover:bg-surface-container/40">
              <div className="font-semibold mb-1">{lang === 'ar' ? 'ترجمة .vtt/.srt (اختياري)' : 'Subtitle .vtt/.srt'}</div>
              <input
                type="file"
                accept=".vtt,.srt,.ass"
                onChange={(e) => setSubtitleFile(e.target.files?.[0] ?? null)}
                className="w-full text-[11px]"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={outputFormat}
              onChange={(e) => setOutputFormat(e.target.value === 'mkv' ? 'mkv' : 'mp4')}
              className="rounded-xl border border-outline-variant bg-surface-container px-3 py-1.5 text-xs"
            >
              <option value="mp4">MP4 (+faststart)</option>
              <option value="mkv">MKV</option>
            </select>
            <button
              type="submit"
              disabled={muxBusy || (!videoFile && !audioFile)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-1.5 text-xs font-semibold text-on-primary hover:opacity-95 disabled:opacity-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{muxBusy ? (lang === 'ar' ? 'جاري المعالجة...' : 'Muxing...') : (lang === 'ar' ? 'دمج وتحويل بـ FFmpeg' : 'Mux / Remux with FFmpeg')}</span>
            </button>
          </div>
        </form>
        {probeInfo && (
          <div className="rounded-xl border border-outline-variant/60 bg-surface-container/40 px-3 py-2 font-mono text-[11px]" dir="ltr">
            ffprobe: {probeInfo.format} · {probeInfo.durationSec ? `${probeInfo.durationSec.toFixed(1)}s` : 'n/a'} ·{' '}
            {probeInfo.streams.map((st) => `${st.codecType}:${st.codecName}${st.width ? `(${st.width}x${st.height})` : ''}`).join(', ')}
          </div>
        )}
        {muxResult && <p className="text-xs text-success font-medium">{muxResult}</p>}
        {muxError && <p className="text-xs text-error">{muxError}</p>}
      </section>

      {/* 2. Real 1–16 Parallel Range TCP Downloader */}
      <section className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-3 text-xs">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-primary" />
          <h3 className="text-sm font-semibold">
            {lang === 'ar' ? 'التنزيل المتوازي (1–16 اتصال TCP Range)' : 'Multi-Connection Parallel TCP Downloader (1–16 Parts)'}
          </h3>
        </div>
        <form onSubmit={(e) => void handleParallelDownload(e)} className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="url"
              dir="ltr"
              value={segUrl}
              onChange={(e) => setSegUrl(e.target.value)}
              placeholder="https://example.org/archive.zip"
              className="min-w-0 flex-1 rounded-xl border border-outline-variant bg-surface-container px-3 py-1.5 font-mono text-xs outline-none focus:border-primary"
            />
            <select
              value={segParts}
              onChange={(e) => setSegParts(Number(e.target.value))}
              className="rounded-xl border border-outline-variant bg-surface-container px-2.5 py-1.5 text-xs"
            >
              {[1, 2, 4, 8, 12, 16].map((n) => (
                <option key={n} value={n}>
                  {n} {lang === 'ar' ? 'اتصالات' : 'TCP parts'}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={segBusy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-1.5 text-xs font-semibold text-on-primary hover:opacity-95 disabled:opacity-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{segBusy ? (lang === 'ar' ? 'جاري التنزيل...' : 'Downloading...') : (lang === 'ar' ? 'تنزيل متوازي' : 'Download')}</span>
            </button>
          </div>
        </form>
        {segSummary && <p className="text-xs text-success font-medium">{segSummary}</p>}
        {segError && <p className="text-xs text-error">{segError}</p>}
      </section>

      {/* 3. Real Node.js BitTorrent P2P Client */}
      <section className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-3 text-xs">
        <div className="flex items-center gap-2">
          <Magnet className="h-4 w-4 text-primary" />
          <h3 className="text-sm font-semibold">
            {lang === 'ar' ? 'محرك تورنت P2P المباشر (HTTP/UDP Trackers + TCP Peers)' : 'Live BitTorrent P2P Engine (Trackers + TCP Peers)'}
          </h3>
        </div>
        <p className="text-[11px] text-on-surface-variant">
          {lang === 'ar'
            ? 'يتصل مباشرة بالمتتبعات العامة والأقران عبر مقابس TCP/UDP على الخادم مع تحقق SHA-1 من القطع وحظر العناوين الخاصة.'
            : 'Announces directly to public HTTP/HTTPS/UDP trackers and performs real TCP peer wire handshakes & SHA-1 piece verification on the server.'}
        </p>
        <form onSubmit={(e) => void handleStartMagnet(e)} className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            dir="ltr"
            value={magnetInput}
            onChange={(e) => setMagnetInput(e.target.value)}
            placeholder="magnet:?xt=urn:btih:..."
            className="min-w-0 flex-1 rounded-xl border border-outline-variant bg-surface-container px-3 py-1.5 font-mono text-xs outline-none focus:border-primary"
          />
          <button
            type="submit"
            disabled={btBusy}
            className="rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-on-primary hover:opacity-95 disabled:opacity-50 cursor-pointer"
          >
            {lang === 'ar' ? 'اتصال بالشبكة' : 'Connect Swarm'}
          </button>
          <label className="inline-flex items-center gap-1 rounded-xl border border-outline-variant bg-surface-container px-3 py-1.5 text-xs font-medium hover:bg-surface-container-high cursor-pointer">
            <Upload className="h-3.5 w-3.5" />
            <span>.torrent</span>
            <input
              type="file"
              accept=".torrent"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleStartTorrentFile(f);
                e.target.value = '';
              }}
            />
          </label>
        </form>
        {btError && <p className="text-xs text-error">{btError}</p>}

        {btSessions.length === 0 ? (
          <p className="text-[11px] text-on-surface-variant">
            {lang === 'ar' ? 'لا توجد جلسات تورنت حقيقية نشطة حالياً.' : 'No active live torrent sessions yet.'}
          </p>
        ) : (
          <div className="space-y-2">
            {btSessions.map((sess) => (
              <div key={sess.id} className="rounded-xl border border-outline-variant/70 bg-surface-container/30 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{sess.name}</div>
                    <div className="font-mono text-[10px] text-on-surface-variant" dir="ltr">
                      {sess.infoHash.slice(0, 16)}… · {sess.state} · peers {sess.peersHandshaked}/{sess.peersTotal} · pieces {sess.verifiedPieces}/{sess.pieceCount}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {sess.state === 'active' || sess.state === 'announcing' ? (
                      <button
                        type="button"
                        onClick={() => void controlTorrent(sess.id, 'pause')}
                        className="rounded-lg border border-outline-variant p-1.5 hover:bg-surface-container-high cursor-pointer"
                        aria-label="Pause"
                      >
                        <Pause className="h-3.5 w-3.5" />
                      </button>
                    ) : sess.state === 'paused' ? (
                      <button
                        type="button"
                        onClick={() => void controlTorrent(sess.id, 'resume')}
                        className="rounded-lg border border-outline-variant p-1.5 hover:bg-surface-container-high cursor-pointer"
                        aria-label="Resume"
                      >
                        <Play className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                    {sess.hasOutputFile && (
                      <a
                        href={`/api/torrent/${sess.id}/file`}
                        className="rounded-lg bg-primary px-2.5 py-1 text-[11px] font-semibold text-on-primary"
                      >
                        {lang === 'ar' ? 'حفظ' : 'Save'}
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => void controlTorrent(sess.id, 'remove')}
                      className="rounded-lg border border-outline-variant p-1.5 text-error hover:bg-surface-container-high cursor-pointer"
                      aria-label="Remove"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[10px]" dir="ltr">
                  {sess.trackers.slice(0, 6).map((tr) => (
                    <span
                      key={tr.url}
                      className={`rounded-md border px-1.5 py-0.5 font-mono ${
                        tr.status === 'ok'
                          ? 'border-success/40 text-success'
                          : tr.status === 'error'
                            ? 'border-error/40 text-error'
                            : 'border-outline-variant text-on-surface-variant'
                      }`}
                    >
                      {tr.protocol.toUpperCase()} {tr.status === 'ok' ? `S:${tr.seeders} L:${tr.leechers} P:${tr.peersFound}` : tr.status}
                    </span>
                  ))}
                </div>
                {sess.lastError && <p className="text-[11px] text-warning">{sess.lastError}</p>}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
