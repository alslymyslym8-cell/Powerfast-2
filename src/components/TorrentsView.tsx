import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  FileUp,
  Magnet,
  Pause,
  Play,
  RefreshCw,
  Settings,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  FilePriority,
  TorrentItem,
  TorrentMetadata,
  TorrentState,
} from '../types/models';
import { formatDuration, formatNum, isMagnetUrl } from '../logic/format';
import { parseTorrentBytes } from '../logic/bencodeParser';
import { usePowerFast } from '../store/usePowerFastStore';
import {
  FileNameText,
  formatItemBytes,
  formatItemSpeed,
  Modal,
  SegmentMiniBar,
  SwitchRow,
} from './Common';
import { fmt } from '../i18n/strings';

function torrentStateLabel(state: TorrentState, s: ReturnType<typeof usePowerFast>['s']): string {
  switch (state) {
    case TorrentState.FETCHING_METADATA:
      return s.torrentStateFetching;
    case TorrentState.CHECKING:
      return s.torrentStateChecking;
    case TorrentState.QUEUED:
      return s.torrentStateQueued;
    case TorrentState.DOWNLOADING:
      return s.torrentStateDownloading;
    case TorrentState.PAUSED:
      return s.torrentStatePaused;
    case TorrentState.SEEDING:
      return s.torrentStateSeeding;
    case TorrentState.COMPLETED:
      return s.torrentStateCompleted;
    case TorrentState.WAITING_NETWORK:
      return s.torrentStateWaiting;
    case TorrentState.ERROR:
      return s.torrentStateError;
  }
}

function parseMagnetFields(magnet?: string): { hash: string; name: string; trackers: string[] } {
  if (!magnet) return { hash: '', name: '', trackers: [] };
  const hashMatch = magnet.match(/[?&]xt=urn:btih:([a-zA-Z0-9]+)/i);
  const nameMatch = magnet.match(/[?&]dn=([^&]+)/i);
  const trackers: string[] = [];
  const trRegex = /[?&]tr=([^&]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = trRegex.exec(magnet)) !== null) {
    try {
      trackers.push(decodeURIComponent(m[1].replace(/\+/g, ' ')));
    } catch {
      trackers.push(m[1]);
    }
  }
  let decodedName = '';
  if (nameMatch) {
    try {
      decodedName = decodeURIComponent(nameMatch[1].replace(/\+/g, ' '));
    } catch {
      decodedName = nameMatch[1];
    }
  }
  return {
    hash: hashMatch ? hashMatch[1].toLowerCase() : '',
    name: decodedName,
    trackers,
  };
}

export function TorrentAddDialog() {
  const { s, isRtl, torrentAddInput, closeTorrentAdd, addTorrent, torrentSettings, setActiveRoute } = usePowerFast();
  const [name, setName] = useState('');
  const [sequential, setSequential] = useState(torrentSettings.sequentialByDefault);
  const [priorities, setPriorities] = useState<Record<number, FilePriority>>({});

  const parsedMagnet = useMemo(() => parseMagnetFields(torrentAddInput?.magnet), [torrentAddInput?.magnet]);
  const realMeta = torrentAddInput?.metadata;

  const defaultName = useMemo(() => {
    if (!torrentAddInput) return '';
    if (realMeta?.name) return realMeta.name;
    if (torrentAddInput.fileName) return torrentAddInput.fileName.replace(/\.torrent$/i, '');
    if (parsedMagnet.name) return parsedMagnet.name;
    if (parsedMagnet.hash) return parsedMagnet.hash.slice(0, 12);
    return 'torrent';
  }, [torrentAddInput, realMeta?.name, parsedMagnet.name, parsedMagnet.hash]);

  const finalName = name.trim() || defaultName || 'torrent';
  const finalHash = realMeta?.infoHashV1 || parsedMagnet.hash || `local-${Date.now()}`;

  const confirm = () => {
    const filePriorities = realMeta?.files.map((f) => priorities[f.index] ?? f.priority);
    addTorrent({
      name: finalName,
      hash: finalHash,
      sequential,
      filePriorities,
      metadata: realMeta,
      trackers: parsedMagnet.trackers,
    });
    setName('');
    setPriorities({});
    closeTorrentAdd();
    setActiveRoute('torrents');
  };

  return (
    <Modal
      open={torrentAddInput != null}
      onClose={closeTorrentAdd}
      title={s.actionAddTorrent}
      footer={
        <>
          <button type="button" onClick={closeTorrentAdd} className="rounded-xl px-4 py-2 text-sm font-medium hover:bg-surface-container cursor-pointer">{s.actionCancel}</button>
          <button type="button" onClick={confirm} className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-on-primary cursor-pointer">{s.addConfirm}</button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-on-surface-variant mb-1">{s.addNameLabel}</label>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={defaultName} className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-sm" />
        </div>
        {finalHash && (
          <div className="rounded-xl border border-outline-variant/60 bg-surface-container/50 px-3 py-2 text-xs">
            <div className="text-[11px] text-on-surface-variant mb-0.5">{isRtl ? 'بصمة التجزئة (Info Hash)' : 'Info Hash'}</div>
            <div dir="ltr" className="font-mono break-all">{finalHash}</div>
          </div>
        )}
        <SwitchRow title={s.torrentSequential} checked={sequential} onChange={setSequential} />
        {realMeta && realMeta.files.length > 0 ? (
          <div className="space-y-2">
            <div className="text-xs font-semibold text-on-surface-variant">
              {s.torrentTabFiles} ({realMeta.files.length})
            </div>
            <div className="max-h-52 overflow-y-auto space-y-1.5">
              {realMeta.files.slice(0, 100).map((f) => (
                <div key={f.index} className="flex items-center justify-between gap-2 rounded-xl border border-outline-variant/60 bg-surface-container/50 px-3 py-2">
                  <span dir="ltr" className="text-xs truncate">{f.path}</span>
                  <select
                    value={priorities[f.index] ?? f.priority}
                    onChange={(e) => setPriorities((p) => ({ ...p, [f.index]: e.target.value as FilePriority }))}
                    className="rounded-lg border border-outline-variant bg-surface-card px-2 py-1 text-xs shrink-0"
                  >
                    <option value={FilePriority.SKIP}>{isRtl ? 'تخطي' : 'Skip'}</option>
                    <option value={FilePriority.LOW}>{isRtl ? 'منخفضة' : 'Low'}</option>
                    <option value={FilePriority.NORMAL}>{isRtl ? 'عادية' : 'Normal'}</option>
                    <option value={FilePriority.HIGH}>{isRtl ? 'عالية' : 'High'}</option>
                  </select>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-xs text-on-surface-variant rounded-xl border border-outline-variant/60 bg-surface-container/40 px-3 py-2">
            {isRtl
              ? 'رابط Magnet يُحفظ محلياً فقط بدون جلب قائمة الملفات أو الأقران؛ يتطلب التنزيل الفعلي عميل تورنت أصلياً.'
              : 'Magnet link is saved locally without fetching peers or file lists. Real P2P downloading requires a native torrent client.'}
          </p>
        )}
      </div>
    </Modal>
  );
}

export function TorrentsView() {
  const {
    s,
    isRtl,
    arabicDigits,
    listPrefs,
    torrents,
    openTorrentAdd,
    openSettings,
    pauseTorrent,
    resumeTorrent,
    recheckTorrent,
    reannounceTorrent,
    removeTorrent,
    setTorrentFilePriority,
    setTorrentSequential,
    copyText,
    showToast,
  } = usePowerFast();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'info' | 'files' | 'peers' | 'trackers' | 'pieces'>('info');
  const [magnetOpen, setMagnetOpen] = useState(false);
  const [magnetValue, setMagnetValue] = useState('');
  const [magnetError, setMagnetError] = useState('');
  const [parsedTorrent, setParsedTorrent] = useState<{ fileName: string; metadata: TorrentMetadata; magnetUri: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleOpenTorrentFile = async (f: File) => {
    try {
      const buf = await f.arrayBuffer();
      const { metadata, magnetUri } = await parseTorrentBytes(buf);
      setParsedTorrent({ fileName: f.name, metadata, magnetUri });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to parse .torrent file';
      showToast(isRtl ? `تعذّر قراءة ملف التورنت: ${msg}` : `Failed to parse .torrent: ${msg}`);
    }
  };

  const selected: TorrentItem | null = useMemo(() => torrents.find((t) => t.id === selectedId) ?? null, [torrents, selectedId]);
  const BackIcon = isRtl ? ArrowRight : ArrowLeft;

  const submitMagnet = () => {
    if (!isMagnetUrl(magnetValue)) {
      setMagnetError(s.torrentMagnetInvalid);
      return;
    }
    const m = magnetValue.trim();
    setMagnetValue('');
    setMagnetError('');
    setMagnetOpen(false);
    openTorrentAdd({ magnet: m });
  };

  if (selected) {
    return (
      <div className="flex h-full flex-col bg-bg">
        <header className="flex items-center justify-between gap-2 border-b border-outline-variant/60 bg-surface-card px-4 py-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button type="button" onClick={() => setSelectedId(null)} className="rounded-full p-1.5 hover:bg-surface-container cursor-pointer shrink-0">
              <BackIcon className="w-5 h-5" />
            </button>
            <h1 className="text-base font-semibold truncate">{selected.name}</h1>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {selected.state === TorrentState.PAUSED ? (
              <button type="button" onClick={() => resumeTorrent(selected.id)} className="rounded-full p-2 hover:bg-surface-container text-primary cursor-pointer" aria-label={s.actionResume}>
                <Play className="w-4 h-4" />
              </button>
            ) : (
              <button type="button" onClick={() => pauseTorrent(selected.id)} className="rounded-full p-2 hover:bg-surface-container cursor-pointer" aria-label={s.actionPause}>
                <Pause className="w-4 h-4" />
              </button>
            )}
            <button type="button" onClick={() => { removeTorrent(selected.id); setSelectedId(null); }} className="rounded-full p-2 hover:bg-error-container hover:text-error cursor-pointer" aria-label={s.actionDelete}>
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </header>

        <div className="px-4 sm:px-5 pt-3 pb-2 border-b border-outline-variant/60 bg-surface-card flex items-center gap-1.5 overflow-x-auto shrink-0">
          {(
            [
              ['info', s.torrentTabInfo],
              ['files', s.torrentTabFiles],
              ['peers', s.torrentTabPeers],
              ['trackers', s.torrentTabTrackers],
              ['pieces', s.torrentTabPieces],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setDetailTab(key)}
              className={`rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                detailTab === key ? 'bg-primary text-on-primary' : 'text-on-surface-variant hover:bg-surface-container'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {detailTab === 'info' && (
            <div className="space-y-4 max-w-2xl">
              <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-3">
                <div className="flex items-center justify-between text-sm font-medium">
                  <span>{torrentStateLabel(selected.state, s)}</span>
                  <span className="tabular-nums">{formatNum(Math.round(selected.progress * 100), arabicDigits)}%</span>
                </div>
                <SegmentMiniBar segments={[]} fraction={selected.progress} tone={selected.state === TorrentState.SEEDING ? 'success' : selected.state === TorrentState.PAUSED ? 'muted' : 'primary'} />
                <div className="text-xs text-on-surface-variant tabular-nums">
                  {fmt(
                    s.torrentSpeeds,
                    formatItemSpeed(selected.downloadRate, listPrefs.speedInBits, listPrefs.sizeUnits, arabicDigits, s),
                    formatItemSpeed(selected.uploadRate, listPrefs.speedInBits, listPrefs.sizeUnits, arabicDigits, s),
                  )}
                  {selected.etaSeconds != null && ` · ${fmt(s.rowEta, formatDuration(selected.etaSeconds, { sec: s.timeSeconds, min: s.timeMinutes, hr: s.timeHours, day: s.timeDays }, arabicDigits))}`}
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button type="button" onClick={() => recheckTorrent(selected.id)} className="inline-flex items-center gap-1.5 rounded-lg border border-outline-variant px-3 py-1.5 text-xs font-medium hover:bg-surface-container cursor-pointer">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{s.torrentForceRecheck}</span>
                  </button>
                  <button type="button" onClick={() => reannounceTorrent(selected.id)} className="inline-flex items-center gap-1.5 rounded-lg border border-outline-variant px-3 py-1.5 text-xs font-medium hover:bg-surface-container cursor-pointer">
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{s.torrentAnnounce}</span>
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-outline-variant/60 bg-surface-card px-4 py-1 divide-y divide-outline-variant/50 text-xs">
                <SwitchRow title={s.torrentSequential} checked={selected.sequential} onChange={(v) => setTorrentSequential(selected.id, v)} />
                {[
                  [isRtl ? 'بصمة Info Hash v1' : 'Info Hash v1', selected.metadata.infoHashV1 ?? '—'],
                  [s.detailsSize, formatItemBytes(selected.totalWanted, listPrefs.sizeUnits, arabicDigits)],
                  [s.torrentPeers, `${selected.peers} / ${selected.seeds} ${s.torrentSeeds}`],
                  [s.torrentRatio, selected.ratio.toFixed(2)],
                  [isRtl ? 'حجم القطعة' : 'Piece length', formatItemBytes(selected.metadata.pieceLength, listPrefs.sizeUnits, arabicDigits)],
                  [isRtl ? 'عدد القطع' : 'Pieces', String(selected.metadata.pieceCount)],
                  [isRtl ? 'التعليق' : 'Comment', selected.metadata.comment ?? '—'],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="text-on-surface-variant">{k}</span>
                    <span dir="ltr" className="font-mono text-on-surface truncate max-w-[60%]">{v}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {detailTab === 'files' && (
            <div className="space-y-2 max-w-2xl">
              {selected.files.map((f) => {
                const frac = f.size > 0 ? Math.min(1, f.doneBytes / f.size) : 0;
                return (
                  <div key={f.index} className="rounded-xl border border-outline-variant/60 bg-surface-card p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span dir="ltr" className="text-xs font-medium truncate">{f.path}</span>
                      <select
                        value={f.priority}
                        onChange={(e) => setTorrentFilePriority(selected.id, f.index, e.target.value as FilePriority)}
                        className="rounded-lg border border-outline-variant bg-surface-container px-2 py-1 text-[11px] shrink-0"
                      >
                        <option value={FilePriority.SKIP}>{isRtl ? 'تخطي' : 'Skip'}</option>
                        <option value={FilePriority.LOW}>{isRtl ? 'منخفضة' : 'Low'}</option>
                        <option value={FilePriority.NORMAL}>{isRtl ? 'عادية' : 'Normal'}</option>
                        <option value={FilePriority.HIGH}>{isRtl ? 'عالية' : 'High'}</option>
                      </select>
                    </div>
                    <SegmentMiniBar segments={[]} fraction={frac} tone={f.priority === FilePriority.SKIP ? 'muted' : frac >= 1 ? 'success' : 'primary'} />
                    <div className="text-[11px] text-on-surface-variant tabular-nums">
                      {formatItemBytes(f.doneBytes, listPrefs.sizeUnits, arabicDigits)} / {formatItemBytes(f.size, listPrefs.sizeUnits, arabicDigits)} ({Math.round(frac * 100)}%)
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {detailTab === 'peers' && (
            <div className="overflow-x-auto rounded-2xl border border-outline-variant/60 bg-surface-card">
              <table className="w-full text-xs text-start">
                <thead className="border-b border-outline-variant/60 bg-surface-container/50 text-on-surface-variant">
                  <tr>
                    <th className="px-3 py-2 text-start font-medium">{isRtl ? 'العنوان' : 'Address'}</th>
                    <th className="px-3 py-2 text-start font-medium">{isRtl ? 'العميل' : 'Client'}</th>
                    <th className="px-3 py-2 text-start font-medium">{isRtl ? 'تنزيل' : 'Down'}</th>
                    <th className="px-3 py-2 text-start font-medium">{isRtl ? 'رفع' : 'Up'}</th>
                    <th className="px-3 py-2 text-start font-medium">{isRtl ? 'التقدم' : 'Prog'}</th>
                    <th className="px-3 py-2 text-start font-medium">{isRtl ? 'البروتوكول' : 'Proto'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/40 tabular-nums">
                  {selected.peerList.map((p) => (
                    <tr key={p.address}>
                      <td dir="ltr" className="px-3 py-2 font-mono">{p.address}</td>
                      <td className="px-3 py-2">{p.client}</td>
                      <td className="px-3 py-2">{formatItemSpeed(p.downloadRate, listPrefs.speedInBits, listPrefs.sizeUnits, arabicDigits, s)}</td>
                      <td className="px-3 py-2">{formatItemSpeed(p.uploadRate, listPrefs.speedInBits, listPrefs.sizeUnits, arabicDigits, s)}</td>
                      <td className="px-3 py-2">{Math.round(p.progress * 100)}%</td>
                      <td className="px-3 py-2">{p.transport}{p.encrypted ? ' · Enc' : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {detailTab === 'trackers' && (
            <div className="space-y-2 max-w-2xl">
              {selected.trackers.map((tr) => (
                <div key={tr.url} className="rounded-xl border border-outline-variant/60 bg-surface-card p-3 space-y-1">
                  <div dir="ltr" className="text-xs font-mono break-all">{tr.url}</div>
                  <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
                    <span>{isRtl ? `المستوى ${tr.tier}` : `Tier ${tr.tier}`} · {tr.working ? (isRtl ? 'يعمل' : 'Working') : (isRtl ? 'خامل' : 'Idle')}</span>
                    <span>{tr.message ?? '—'}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {detailTab === 'pieces' && (
            <div className="space-y-3 max-w-2xl">
              <div className="grid grid-cols-8 sm:grid-cols-16 gap-1 rounded-2xl border border-outline-variant/60 bg-surface-card p-3" dir="ltr">
                {selected.pieces.map((val, idx) => (
                  <div
                    key={idx}
                    title={`Piece #${idx}: ${Math.round(val * 100)}%`}
                    className={`aspect-square rounded-[3px] ${
                      val >= 1 ? 'bg-success' : val > 0 ? 'bg-primary' : 'bg-surface-container-high'
                    }`}
                  />
                ))}
              </div>
              <div className="text-xs text-on-surface-variant tabular-nums">
                {isRtl
                  ? `التوفر: ${selected.availability.toFixed(1)} · عدد القطع: ${selected.metadata.pieceCount}`
                  : `Availability: ${selected.availability.toFixed(1)} · Pieces: ${selected.metadata.pieceCount}`}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-bg">
      <header className="px-4 sm:px-5 pt-4 pb-3 border-b border-outline-variant/60 bg-surface-card flex items-center justify-between gap-3 shrink-0">
        <h1 className="text-xl font-bold tracking-tight">{s.torrentsTitle}</h1>
        <div className="flex items-center gap-1.5 shrink-0">
          <button type="button" onClick={() => setMagnetOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-on-primary cursor-pointer">
            <Magnet className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{s.torrentAddMagnet}</span>
          </button>
          <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-lg border border-outline-variant bg-surface-container px-3 py-1.5 text-xs font-medium hover:bg-surface-container-high cursor-pointer">
            <FileUp className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{s.torrentOpenFile}</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".torrent"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleOpenTorrentFile(f);
              e.target.value = '';
            }}
            className="hidden"
          />
          <button type="button" onClick={() => openSettings('torrent')} className="rounded-full p-2 text-on-surface-variant hover:bg-surface-container cursor-pointer" aria-label={s.torrentSettingsTitle}>
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      <div className="border-b border-outline-variant/60 bg-warning-container/35 px-4 py-1.5 text-xs text-on-surface-variant shrink-0">
        {isRtl
          ? 'تحليل ملفات .torrent وحفظ روابط Magnet حقيقي ومحلي. تنزيل P2P الفعلي (DHT/Trackers/Peers) يتطلب عميل تورنت أصلياً.'
          : 'Real local .torrent parsing and magnet inspection. Live P2P downloading (DHT/Trackers/Peers) requires a native torrent client.'}
      </div>

      <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2.5 pb-24 md:pb-8 max-w-4xl">
        {torrents.length === 0 ? (
          <div className="py-20 text-center space-y-2">
            <div className="text-base font-semibold">{s.torrentsEmpty}</div>
            <p className="text-sm text-on-surface-variant">{s.torrentsEmptyBody}</p>
          </div>
        ) : (
          torrents.map((t) => (
            <div
              key={t.id}
              onClick={() => setSelectedId(t.id)}
              className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-2.5 hover:border-outline transition-colors cursor-pointer"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-semibold"><FileNameText name={t.name} /></div>
                  <div className="text-xs text-on-surface-variant mt-0.5 tabular-nums">
                    {torrentStateLabel(t.state, s)} · {t.peers} {s.torrentPeers} · {t.seeds} {s.torrentSeeds} · {s.torrentRatio} {t.ratio.toFixed(2)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (t.state === TorrentState.PAUSED) resumeTorrent(t.id);
                    else pauseTorrent(t.id);
                  }}
                  className="rounded-full p-2 hover:bg-surface-container shrink-0 cursor-pointer"
                >
                  {t.state === TorrentState.PAUSED ? <Play className="w-4 h-4 text-primary" /> : <Pause className="w-4 h-4" />}
                </button>
              </div>
              <SegmentMiniBar segments={[]} fraction={t.progress} tone={t.state === TorrentState.SEEDING ? 'success' : t.state === TorrentState.PAUSED ? 'muted' : 'primary'} />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-on-surface-variant tabular-nums">
                <span>
                  {formatItemBytes(t.doneBytes, listPrefs.sizeUnits, arabicDigits)} / {formatItemBytes(t.totalWanted, listPrefs.sizeUnits, arabicDigits)} ({formatNum(Math.round(t.progress * 100), arabicDigits)}%)
                </span>
                <span>
                  {fmt(
                    s.torrentSpeeds,
                    formatItemSpeed(t.downloadRate, listPrefs.speedInBits, listPrefs.sizeUnits, arabicDigits, s),
                    formatItemSpeed(t.uploadRate, listPrefs.speedInBits, listPrefs.sizeUnits, arabicDigits, s),
                  )}
                </span>
              </div>
            </div>
          ))
        )}
      </div>

      <Modal
        open={magnetOpen}
        onClose={() => setMagnetOpen(false)}
        title={s.torrentAddMagnet}
        footer={
          <>
            <button type="button" onClick={() => setMagnetOpen(false)} className="rounded-xl px-4 py-2 text-sm font-medium hover:bg-surface-container cursor-pointer">{s.actionCancel}</button>
            <button type="button" onClick={submitMagnet} className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-on-primary cursor-pointer">{s.actionAddTorrent}</button>
          </>
        }
      >
        <div className="space-y-2">
          <label className="block text-xs font-medium text-on-surface-variant">{s.torrentMagnetLabel}</label>
          <textarea
            dir="ltr"
            rows={3}
            value={magnetValue}
            onChange={(e) => { setMagnetValue(e.target.value); setMagnetError(''); }}
            placeholder="magnet:?xt=urn:btih:...&dn=ubuntu-iso"
            className="w-full rounded-xl border border-outline-variant bg-surface-container p-3 text-xs font-mono outline-none focus:border-primary"
          />
          {magnetError && <p className="text-xs text-error">{magnetError}</p>}
        </div>
      </Modal>

      <Modal
        open={parsedTorrent != null}
        onClose={() => setParsedTorrent(null)}
        title={isRtl ? 'محلل ملف .torrent (قراءة فقط)' : '.torrent Metadata Inspector (Read-only)'}
        maxWidth="max-w-xl"
        footer={
          parsedTorrent ? (
            <>
              <button
                type="button"
                onClick={() => copyText(parsedTorrent.magnetUri, isRtl ? 'تم نسخ رابط Magnet' : 'Magnet link copied')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-outline-variant px-3.5 py-2 text-xs font-medium hover:bg-surface-container cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{isRtl ? 'نسخ Magnet' : 'Copy Magnet'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = parsedTorrent;
                  setParsedTorrent(null);
                  openTorrentAdd({ fileName: target.fileName, magnet: target.magnetUri, metadata: target.metadata });
                }}
                className="rounded-xl bg-primary px-4 py-2 text-xs font-medium text-on-primary cursor-pointer"
              >
                {s.actionAddTorrent}
              </button>
            </>
          ) : undefined
        }
      >
        {parsedTorrent && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-outline-variant/60 bg-surface-container/60 p-3 space-y-1.5">
              <div className="font-semibold text-sm truncate" dir="ltr">{parsedTorrent.metadata.name || parsedTorrent.fileName}</div>
              <div className="flex flex-wrap justify-between gap-2 text-on-surface-variant tabular-nums">
                <span>{formatItemBytes(parsedTorrent.metadata.totalSize, listPrefs.sizeUnits, arabicDigits)}</span>
                <span>{parsedTorrent.metadata.files.length} {isRtl ? 'ملفات' : 'files'} · {parsedTorrent.metadata.pieceCount} {isRtl ? 'قطعة' : 'pieces'}</span>
                <span>{parsedTorrent.metadata.isPrivate ? (isRtl ? 'خاص' : 'Private') : (isRtl ? 'عام' : 'Public')}</span>
              </div>
              {parsedTorrent.metadata.infoHashV1 && (
                <div className="pt-1">
                  <div className="text-[11px] text-on-surface-variant mb-0.5">Info-Hash v1 (SHA-1)</div>
                  <div dir="ltr" className="rounded-lg bg-surface-card border border-outline-variant/60 px-2.5 py-1.5 font-mono text-[11px] break-all select-all">
                    {parsedTorrent.metadata.infoHashV1}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="font-semibold text-on-surface-variant">{s.torrentTabFiles} ({parsedTorrent.metadata.files.length})</div>
              <div className="max-h-44 overflow-y-auto rounded-xl border border-outline-variant/60 divide-y divide-outline-variant/40">
                {parsedTorrent.metadata.files.slice(0, 100).map((f) => (
                  <div key={f.index} className="flex items-center justify-between gap-2 px-3 py-2">
                    <span dir="ltr" className="font-mono truncate">{f.path}</span>
                    <span className="text-on-surface-variant shrink-0 tabular-nums">{formatItemBytes(f.size, listPrefs.sizeUnits, arabicDigits)}</span>
                  </div>
                ))}
              </div>
            </div>

            {parsedTorrent.metadata.trackers.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-semibold text-on-surface-variant">{s.torrentTabTrackers} ({parsedTorrent.metadata.trackers.length})</div>
                <div className="max-h-28 overflow-y-auto rounded-xl border border-outline-variant/60 divide-y divide-outline-variant/40">
                  {parsedTorrent.metadata.trackers.map((tr) => (
                    <div key={tr} dir="ltr" className="px-3 py-1.5 font-mono text-[11px] break-all">{tr}</div>
                  ))}
                </div>
              </div>
            )}

            <p className="text-[11px] text-on-surface-variant">
              {isRtl
                ? 'تم تحليل البيانات الوصفية محليًا داخل المتصفح دون اتصالات P2P. يمكنك نسخ رابط Magnet لاستخدامه في عميل تورنت أصلي.'
                : 'Metadata parsed locally in your browser without P2P sockets. Copy the magnet link to open it in a native torrent client.'}
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
