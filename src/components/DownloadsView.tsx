import React, { useMemo, useState } from 'react';
import {
  CheckSquare,
  ListPlus,
  MoreVertical,
  Pause,
  Play,
  Plus,
  Radio,
  Search,
  SlidersHorizontal,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { DateFilter, DownloadItem, DownloadState, FileKind, SortKey, StreamJobState } from '../types/models';
import { formatDuration, formatNum, searchKey } from '../logic/format';
import {
  ACTIVE_STATES,
  applyListQuery,
  averageSpeedOf,
  canPause,
  canResume,
  canRetry,
  FAILED_STATES,
  isQueryDefault,
  PAUSABLE_STATES,
  queryFilterCount,
} from '../logic/listLogic';
import { usePowerFast } from '../store/usePowerFastStore';
import {
  FileNameText,
  FileTypeIcon,
  formatItemBytes,
  formatItemSpeed,
  Modal,
  ruleLabelOf,
  SegmentMiniBar,
  SpeedGraph,
  StateBadge,
  SwitchRow,
} from './Common';
import { DetailsView } from './DetailsView';
import {
  AddMirrorDialog,
  ChangeAllDialog,
  ClearFinishedDialog,
  DeleteConfirmDialog,
  EditDialog,
  HashDialog,
  RefreshLinkDialog,
  RowActionMenu,
} from './RowMenuAndDialogs';
import { fmt } from '../i18n/strings';

type ListTab = 'queue' | 'finished' | 'all';
type StatusChip = 'all' | 'active' | 'paused' | 'failed';

export function DownloadsView({ twoPane }: { twoPane: boolean }) {
  const {
    s,
    arabicDigits,
    freeSpaceBytes,
    downloads,
    streams,
    listPrefs,
    speedHistory,
    selectedDownloadId,
    setSelectedDownloadId,
    openAddModal,
    openSettings,
    setBatchModalOpen,
    pauseDownload,
    resumeDownload,
    retryDownload,
    pauseAllDownloads,
    resumeAllDownloads,
    updateListPrefs,
    applyQueueOrder,
    pauseStream,
    resumeStream,
    removeStream,
    isRtl,
  } = usePowerFast();

  const [tab, setTab] = useState<ListTab>('queue');
  const [chip, setChip] = useState<StatusChip>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [filterOpen, setFilterOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [overflowOpen, setOverflowOpen] = useState(false);
  const [clearFinishedOpen, setClearFinishedOpen] = useState(false);
  const [deleteIds, setDeleteIds] = useState<number[] | null>(null);
  const [changeAllOpen, setChangeAllOpen] = useState(false);

  const [menuItem, setMenuItem] = useState<DownloadItem | null>(null);
  const [editItem, setEditItem] = useState<DownloadItem | null>(null);
  const [refreshItem, setRefreshItem] = useState<DownloadItem | null>(null);
  const [mirrorItem, setMirrorItem] = useState<DownloadItem | null>(null);
  const [hashItem, setHashItem] = useState<DownloadItem | null>(null);

  const totalSpeed = useMemo(() => downloads.reduce((a, d) => a + (d.state === DownloadState.RUNNING ? d.bytesPerSecond : 0), 0), [downloads]);
  const activeCount = useMemo(() => downloads.filter((d) => ACTIVE_STATES.has(d.state)).length, [downloads]);
  const queueCount = useMemo(() => downloads.filter((d) => d.state !== DownloadState.COMPLETED).length, [downloads]);
  const finishedCount = useMemo(() => downloads.filter((d) => d.state === DownloadState.COMPLETED).length, [downloads]);

  const filtered = useMemo(() => {
    const byTab = downloads.filter((d) => {
      if (tab === 'queue') return d.state !== DownloadState.COMPLETED;
      if (tab === 'finished') return d.state === DownloadState.COMPLETED;
      return true;
    });
    const byChip = byTab.filter((d) => {
      if (chip === 'active') return ACTIVE_STATES.has(d.state);
      if (chip === 'paused') return d.state === DownloadState.PAUSED;
      if (chip === 'failed') return FAILED_STATES.has(d.state);
      return true;
    });
    const qk = searchKey(searchQuery.trim());
    const bySearch = qk
      ? byChip.filter((d) => searchKey(d.fileName).includes(qk) || searchKey(d.url).includes(qk))
      : byChip;
    return applyListQuery(bySearch, listPrefs.query, Date.now());
  }, [downloads, tab, chip, listPrefs.query, searchQuery]);

  const selectedItem = useMemo(() => downloads.find((d) => d.id === selectedDownloadId) ?? null, [downloads, selectedDownloadId]);
  const filterCount = queryFilterCount(listPrefs.query);

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const exitSelection = () => {
    setSelectionMode(false);
    setSelectedIds([]);
  };

  const handleRowPrimaryAction = (item: DownloadItem, e: React.MouseEvent) => {
    e.stopPropagation();
    if (canPause(item.state)) pauseDownload(item.id);
    else if (canResume(item.state)) resumeDownload(item.id);
    else if (canRetry(item.state)) retryDownload(item.id);
  };

  const listPane = (
    <div className="flex h-full flex-col bg-bg relative">
      {/* Demo banner */}
      <div className="border-b border-outline-variant/60 bg-primary-container/50 px-4 py-1.5 text-xs text-on-surface-variant flex items-center justify-between gap-2 shrink-0">
        <span className="leading-snug">{s.demoBanner}</span>
      </div>

      {/* Header */}
      <header className="px-4 sm:px-5 pt-4 pb-3 border-b border-outline-variant/60 bg-surface-card shrink-0 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-on-surface">{s.listTitle}</h1>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-on-surface-variant mt-0.5 tabular-nums">
              <span>{s.listTotalSpeed}: <strong className="text-on-surface font-semibold">{formatItemSpeed(totalSpeed, listPrefs.speedInBits, listPrefs.sizeUnits, arabicDigits, s)}</strong></span>
              <span>·</span>
              <span>{fmt(s.listActiveCount, formatNum(activeCount, arabicDigits))}</span>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => { setSearchOpen((v) => !v); if (searchOpen) setSearchQuery(''); }}
              className={`rounded-full p-2 transition-colors cursor-pointer ${searchOpen ? 'bg-primary-container text-primary' : 'text-on-surface-variant hover:bg-surface-container'}`}
              title={s.actionSearch}
              aria-label={s.actionSearch}
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setFilterOpen(true)}
              className={`relative rounded-full p-2 transition-colors cursor-pointer ${!isQueryDefault(listPrefs.query) ? 'bg-primary-container text-primary' : 'text-on-surface-variant hover:bg-surface-container'}`}
              title={s.filterTitle}
              aria-label={s.filterTitle}
            >
              <SlidersHorizontal className="w-4 h-4" />
              {filterCount > 0 && (
                <span className="absolute top-1 end-1 h-2 w-2 rounded-full bg-primary" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setBatchModalOpen(true)}
              className="rounded-full p-2 text-on-surface-variant hover:bg-surface-container cursor-pointer hidden sm:flex"
              title={s.batchTitle}
              aria-label={s.batchTitle}
            >
              <ListPlus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setOverflowOpen(true)}
              className="rounded-full p-2 text-on-surface-variant hover:bg-surface-container cursor-pointer"
              title={s.actionMore}
              aria-label={s.actionMore}
            >
              <MoreVertical className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Inline search bar */}
        {searchOpen && (
          <div className="flex items-center gap-2 rounded-xl border border-outline-variant bg-surface-container px-3 py-2">
            <Search className="w-4 h-4 text-on-surface-variant shrink-0" />
            <input
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={s.searchHint}
              className="flex-1 bg-transparent text-sm outline-none"
            />
            {searchQuery && (
              <button type="button" onClick={() => setSearchQuery('')} className="text-on-surface-variant hover:text-on-surface cursor-pointer" aria-label={s.actionClearSearch}>
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {/* Quick actions row */}
        {listPrefs.showHeaderButtons && !selectionMode && (
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={resumeAllDownloads}
                className="inline-flex items-center gap-1.5 rounded-lg border border-outline-variant bg-surface-container px-3 py-1.5 text-xs font-medium hover:bg-surface-container-high cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 text-primary" />
                <span>{s.actionStartAll}</span>
              </button>
              <button
                type="button"
                onClick={pauseAllDownloads}
                className="inline-flex items-center gap-1.5 rounded-lg border border-outline-variant bg-surface-container px-3 py-1.5 text-xs font-medium hover:bg-surface-container-high cursor-pointer"
              >
                <Pause className="w-3.5 h-3.5 text-on-surface-variant" />
                <span>{s.actionStopAll}</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => openAddModal()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-on-primary hover:opacity-90 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{s.actionAddDownload}</span>
            </button>
          </div>
        )}

        {/* Selection bar */}
        {selectionMode && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-primary-container/70 px-3 py-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-primary">
              <span>{fmt(s.selectedCount, formatNum(selectedIds.length, arabicDigits))}</span>
              <button type="button" onClick={() => setSelectedIds(filtered.map((d) => d.id))} className="underline cursor-pointer">{s.actionSelectAll}</button>
              <button type="button" onClick={() => setSelectedIds(filtered.filter((d) => !selectedIds.includes(d.id)).map((d) => d.id))} className="underline cursor-pointer">{s.actionInvertSelection}</button>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={selectedIds.length === 0}
                onClick={() => selectedIds.forEach((id) => pauseDownload(id))}
                className="rounded-lg bg-surface-card px-2.5 py-1 text-xs font-medium border border-outline-variant disabled:opacity-40 cursor-pointer"
              >
                {s.actionPause}
              </button>
              <button
                type="button"
                disabled={selectedIds.length === 0}
                onClick={() => selectedIds.forEach((id) => resumeDownload(id))}
                className="rounded-lg bg-surface-card px-2.5 py-1 text-xs font-medium border border-outline-variant disabled:opacity-40 cursor-pointer"
              >
                {s.actionResume}
              </button>
              <button
                type="button"
                disabled={selectedIds.length === 0}
                onClick={() => setChangeAllOpen(true)}
                className="rounded-lg bg-surface-card px-2.5 py-1 text-xs font-medium border border-outline-variant disabled:opacity-40 cursor-pointer"
              >
                {s.menuEdit}
              </button>
              <button
                type="button"
                disabled={selectedIds.length === 0}
                onClick={() => setDeleteIds(selectedIds)}
                className="rounded-lg bg-error text-on-error px-2.5 py-1 text-xs font-medium disabled:opacity-40 cursor-pointer"
              >
                {s.actionDelete}
              </button>
              <button type="button" onClick={exitSelection} className="p-1 text-on-surface-variant hover:text-on-surface cursor-pointer" aria-label={s.actionExitSelection}>
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Active Streams strip */}
        {streams.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-on-surface-variant">
              <Radio className="w-3.5 h-3.5 text-primary" />
              <span>{s.streamsTitle}</span>
            </div>
            <div className="space-y-1.5">
              {streams.map((st) => {
                const frac = st.partsTotal > 0 ? st.partsDone / st.partsTotal : 0;
                const stateLabel =
                  st.state === StreamJobState.DOWNLOADING
                    ? s.streamStateDownloading
                    : st.state === StreamJobState.PAUSED
                      ? s.streamStatePaused
                      : st.state === StreamJobState.MERGING
                        ? s.streamStateMerging
                        : st.state === StreamJobState.COMPLETED
                          ? s.streamStateCompleted
                          : st.state === StreamJobState.FAILED
                            ? s.streamStateFailed
                            : s.streamStateQueued;
                return (
                  <div key={st.id} className="rounded-xl border border-outline-variant/60 bg-surface-container/60 px-3 py-2 flex items-center gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <FileNameText name={st.fileName} className="font-medium text-on-surface" />
                        <span className="shrink-0 text-on-surface-variant tabular-nums">{st.protocol} · {st.qualityLabel}</span>
                      </div>
                      <SegmentMiniBar segments={[]} fraction={frac} tone={st.state === StreamJobState.COMPLETED ? 'success' : st.state === StreamJobState.PAUSED ? 'muted' : 'primary'} />
                      <div className="flex items-center justify-between text-[11px] text-on-surface-variant tabular-nums">
                        <span>{stateLabel} · {fmt(s.streamParts, formatNum(st.partsDone, arabicDigits), formatNum(st.partsTotal, arabicDigits))}</span>
                        <span>{st.bytesPerSecond > 0 ? formatItemSpeed(st.bytesPerSecond, listPrefs.speedInBits, listPrefs.sizeUnits, arabicDigits, s) : formatItemBytes(st.bytes, listPrefs.sizeUnits, arabicDigits)}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {st.state === StreamJobState.DOWNLOADING && (
                        <button type="button" onClick={() => pauseStream(st.id)} className="rounded-full p-1.5 hover:bg-surface-container-high cursor-pointer" aria-label={s.actionPause}>
                          <Pause className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {st.state === StreamJobState.PAUSED && (
                        <button type="button" onClick={() => resumeStream(st.id)} className="rounded-full p-1.5 hover:bg-surface-container-high cursor-pointer" aria-label={s.actionResume}>
                          <Play className="w-3.5 h-3.5 text-primary" />
                        </button>
                      )}
                      <button type="button" onClick={() => removeStream(st.id)} className="rounded-full p-1.5 hover:bg-error-container hover:text-error cursor-pointer" aria-label={s.actionDelete}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Tabs */}
        <div className="flex items-center justify-between gap-3 flex-wrap pt-0.5">
          <div className="flex items-center gap-1 border-b border-transparent">
            {(
              [
                ['queue', s.tabQueue, queueCount],
                ['finished', s.tabFinished, finishedCount],
                ['all', s.tabAll, downloads.length],
              ] as const
            ).map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  tab === key ? 'bg-primary text-on-primary' : 'text-on-surface-variant hover:bg-surface-container'
                }`}
              >
                {label} <span className="opacity-80 tabular-nums">({formatNum(count, arabicDigits)})</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 overflow-x-auto">
            {(
              [
                ['all', s.filterAll],
                ['active', s.filterActive],
                ['paused', s.filterPaused],
                ['failed', s.filterFailed],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setChip(key)}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                  chip === key ? 'border-primary bg-primary-container text-primary' : 'border-outline-variant/70 text-on-surface-variant hover:bg-surface-container'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Rows */}
      <div className="flex-1 overflow-y-auto px-3 sm:px-4 py-3 space-y-2 pb-24 md:pb-8">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center px-6 space-y-2">
            <div className="text-base font-semibold text-on-surface">
              {searchQuery ? fmt(s.emptySearch, searchQuery) : downloads.length === 0 ? s.emptyTitle : s.emptyFiltered}
            </div>
            <p className="text-sm text-on-surface-variant max-w-sm">{s.emptyBody}</p>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => openAddModal()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-on-primary cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{s.actionAddDownload}</span>
              </button>
            </div>
            {downloads.length === 0 && (
              <p className="pt-1 text-[11px] text-on-surface-variant">
                {isRtl
                  ? 'التنزيلات الحقيقية مفعّلة افتراضياً وتُحفظ محلياً في IndexedDB / OPFS.'
                  : 'Real engine is active by default with persistent IndexedDB / OPFS storage.'}
              </p>
            )}
          </div>
        ) : (
          filtered.map((item) => {
            const isSelected = selectedDownloadId === item.id;
            const isChecked = selectedIds.includes(item.id);
            const frac = item.totalBytes != null && item.totalBytes > 0 ? Math.min(1, item.downloadedBytes / item.totalBytes) : null;
            const pct = frac != null ? Math.round(frac * 100) : null;
            const avg = listPrefs.averageSpeed ? averageSpeedOf(item, Date.now()) : null;
            const tone =
              item.state === DownloadState.COMPLETED
                ? 'success'
                : item.state === DownloadState.FAILED
                  ? 'error'
                  : item.state === DownloadState.WAITING_WIFI || item.state === DownloadState.WAITING_NETWORK || item.state === DownloadState.RETRYING || item.state === DownloadState.SCHEDULED
                    ? 'warning'
                    : item.state === DownloadState.PAUSED || item.state === DownloadState.CANCELLED
                      ? 'muted'
                      : 'primary';

            return (
              <div
                key={item.id}
                onClick={() => {
                  if (selectionMode) toggleSelect(item.id);
                  else setSelectedDownloadId(item.id);
                }}
                className={`group rounded-2xl border p-3.5 transition-colors cursor-pointer ${
                  isSelected && twoPane
                    ? 'border-primary bg-primary-container/25'
                    : 'border-outline-variant/60 bg-surface-card hover:border-outline'
                }`}
              >
                <div className="flex items-start gap-3">
                  {selectionMode ? (
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); toggleSelect(item.id); }}
                      className="mt-2 text-primary cursor-pointer shrink-0"
                    >
                      {isChecked ? <CheckSquare className="w-5 h-5" /> : <Square className="w-5 h-5 text-on-surface-variant" />}
                    </button>
                  ) : (
                    <FileTypeIcon fileName={item.fileName} mimeType={item.mimeType} />
                  )}

                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-on-surface leading-snug">
                          <FileNameText name={item.fileName} />
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1">
                          <StateBadge state={item.state} s={s} />
                          {listPrefs.showBadges && (
                            <>
                              <span
                                className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                                  item.isRealDownload
                                    ? 'bg-success-container text-success'
                                    : 'bg-surface-container-high text-on-surface-variant'
                                }`}
                              >
                                {item.isRealDownload ? s.modeBadgeReal : s.modeBadgeSim}
                              </span>
                              <span className="text-[11px] text-on-surface-variant">
                                {ruleLabelOf(item.networkRule, s)} · {item.resumable ? s.rowResumable : s.rowNotResumable}
                                {item.checksumVerified ? ` · ${s.rowChecksumOk}` : ''}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {(canPause(item.state) || canResume(item.state) || canRetry(item.state)) && (
                          <button
                            type="button"
                            onClick={(e) => handleRowPrimaryAction(item, e)}
                            className="rounded-full p-2 text-on-surface-variant hover:bg-surface-container hover:text-primary cursor-pointer"
                            aria-label={canPause(item.state) ? s.actionPause : s.actionResume}
                          >
                            {canPause(item.state) ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 text-primary" />}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setMenuItem(item); }}
                          className="rounded-full p-2 text-on-surface-variant hover:bg-surface-container cursor-pointer"
                          aria-label={s.actionMore}
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <SegmentMiniBar
                      segments={listPrefs.showSegments ? item.segments : []}
                      fraction={frac}
                      indeterminate={item.state === DownloadState.RUNNING && item.totalBytes == null}
                      tone={tone}
                    />

                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-on-surface-variant tabular-nums">
                      <span>
                        {item.totalBytes != null
                          ? fmt(
                              s.rowProgressOf,
                              formatItemBytes(item.downloadedBytes, listPrefs.sizeUnits, arabicDigits),
                              formatItemBytes(item.totalBytes, listPrefs.sizeUnits, arabicDigits),
                            )
                          : `${formatItemBytes(item.downloadedBytes, listPrefs.sizeUnits, arabicDigits)} · ${s.rowUnknownSize}`}
                        {pct != null && ` (${formatNum(pct, arabicDigits)}%)`}
                      </span>
                      <div className="flex items-center gap-2">
                        {listPrefs.showSpeed && item.bytesPerSecond > 0 && (
                          <span className="font-semibold text-on-surface">
                            {formatItemSpeed(item.bytesPerSecond, listPrefs.speedInBits, listPrefs.sizeUnits, arabicDigits, s)}
                          </span>
                        )}
                        {listPrefs.showEta && item.etaSeconds != null && item.state === DownloadState.RUNNING && (
                          <span>· {fmt(s.rowEta, formatDuration(item.etaSeconds, { sec: s.timeSeconds, min: s.timeMinutes, hr: s.timeHours, day: s.timeDays }, arabicDigits))}</span>
                        )}
                        {avg != null && item.state !== DownloadState.RUNNING && (
                          <span>{fmt(s.rowAverage, formatItemSpeed(avg, listPrefs.speedInBits, listPrefs.sizeUnits, arabicDigits, s))}</span>
                        )}
                        {listPrefs.showStats && (
                          <span>· {fmt(s.rowConnections, formatNum(item.connections, arabicDigits))}</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}

        {freeSpaceBytes != null && (
          <div className="pt-2 text-center text-xs text-on-surface-variant tabular-nums">
            {fmt(s.storageFree, formatItemBytes(freeSpaceBytes, listPrefs.sizeUnits, arabicDigits))}
          </div>
        )}
      </div>

      {/* FAB */}
      {listPrefs.showFab && !twoPane && (
        <button
          type="button"
          onClick={() => openAddModal()}
          className="fixed bottom-20 end-4 z-30 flex h-13 w-13 items-center justify-center rounded-2xl bg-primary text-on-primary shadow-lg hover:opacity-95 transition-opacity cursor-pointer"
          aria-label={s.actionAddDownload}
        >
          <Plus className="w-6 h-6" />
        </button>
      )}
    </div>
  );

  return (
    <div className="flex h-full w-full overflow-hidden">
      {twoPane ? (
        <>
          <div className="w-[46%] min-w-[360px] max-w-[540px] border-e border-outline-variant/60 h-full overflow-hidden">
            {listPane}
          </div>
          <div className="flex-1 h-full overflow-hidden">
            {selectedItem ? (
              <DetailsView
                item={selectedItem}
                onOpenMenu={(it) => setMenuItem(it)}
                onRefreshLink={(it) => setRefreshItem(it)}
                onDelete={(it) => setDeleteIds([it.id])}
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center p-10 text-center space-y-4 bg-bg">
                <div className="w-full max-w-sm space-y-2">
                  <SpeedGraph
                    samples={speedHistory}
                    speedInBits={listPrefs.speedInBits}
                    units={listPrefs.sizeUnits}
                    arabicDigits={arabicDigits}
                    s={s}
                    height={96}
                  />
                </div>
                <p className="text-sm text-on-surface-variant">{s.detailsTitle} — {s.emptyBody}</p>
              </div>
            )}
          </div>
        </>
      ) : selectedItem ? (
        <div className="w-full h-full">
          <DetailsView
            item={selectedItem}
            onBack={() => setSelectedDownloadId(null)}
            onOpenMenu={(it) => setMenuItem(it)}
            onRefreshLink={(it) => setRefreshItem(it)}
            onDelete={(it) => setDeleteIds([it.id])}
          />
        </div>
      ) : (
        <div className="w-full h-full">{listPane}</div>
      )}

      {/* Overflow menu */}
      <Modal open={overflowOpen} onClose={() => setOverflowOpen(false)} title={s.actionMore} maxWidth="max-w-sm">
        <div className="space-y-1">
          <button type="button" onClick={() => { setOverflowOpen(false); setQuickOpen(true); }} className="w-full text-start rounded-xl px-3 py-2.5 text-sm hover:bg-surface-container cursor-pointer">
            {s.quickTitle}
          </button>
          <button type="button" onClick={() => { setOverflowOpen(false); setBatchModalOpen(true); }} className="w-full text-start rounded-xl px-3 py-2.5 text-sm hover:bg-surface-container cursor-pointer">
            {s.batchTitle}
          </button>
          <button type="button" onClick={() => { setOverflowOpen(false); setSelectionMode(true); }} className="w-full text-start rounded-xl px-3 py-2.5 text-sm hover:bg-surface-container cursor-pointer">
            {s.menuSelect}
          </button>
          <button type="button" onClick={() => { setOverflowOpen(false); setClearFinishedOpen(true); }} className="w-full text-start rounded-xl px-3 py-2.5 text-sm hover:bg-surface-container cursor-pointer">
            {s.clearFinishedTitle}
          </button>
          <button
            type="button"
            disabled={downloads.length === 0}
            onClick={() => { setOverflowOpen(false); setDeleteIds(downloads.map((d) => d.id)); }}
            className="w-full text-start rounded-xl px-3 py-2.5 text-sm text-error hover:bg-error-container/60 disabled:opacity-40 cursor-pointer"
          >
            {s.deleteAllTitle}
          </button>
        </div>
      </Modal>

      {/* Filter & Sort modal */}
      <Modal
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        title={s.filterTitle}
        footer={
          <>
            <button
              type="button"
              onClick={() => updateListPrefs({ query: { sort: SortKey.QUEUE, descending: false, kinds: [], date: DateFilter.ANY } })}
              className="rounded-xl px-4 py-2 text-sm font-medium hover:bg-surface-container cursor-pointer"
            >
              {s.actionReset}
            </button>
            <button type="button" onClick={() => setFilterOpen(false)} className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-on-primary cursor-pointer">
              {s.actionClose}
            </button>
          </>
        }
      >
        <div className="space-y-5">
          <div className="space-y-2">
            <div className="text-xs font-semibold text-on-surface-variant">{s.sortBy}</div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  [SortKey.QUEUE, s.sortQueue],
                  [SortKey.NAME, s.sortName],
                  [SortKey.SIZE, s.sortSize],
                  [SortKey.ADDED, s.sortAdded],
                  [SortKey.PROGRESS, s.sortProgress],
                  [SortKey.TYPE, s.sortType],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => updateListPrefs({ query: { ...listPrefs.query, sort: key } })}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                    listPrefs.query.sort === key ? 'bg-primary text-on-primary border-primary' : 'border-outline-variant bg-surface-container'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <SwitchRow
              title={s.sortDescending}
              checked={listPrefs.query.descending}
              onChange={(v) => updateListPrefs({ query: { ...listPrefs.query, descending: v } })}
            />
            <button
              type="button"
              onClick={() => {
                applyQueueOrder(filtered.map((d) => d.id));
                setFilterOpen(false);
              }}
              className="w-full rounded-xl border border-outline-variant bg-surface-container py-2 text-xs font-medium hover:bg-surface-container-high cursor-pointer"
            >
              {s.sortApply}
            </button>
            <p className="text-[11px] text-on-surface-variant">{s.sortApplyNote}</p>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-on-surface-variant">{s.filterType}</div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  [FileKind.VIDEO, s.kindVideo],
                  [FileKind.AUDIO, s.kindAudio],
                  [FileKind.IMAGE, s.kindImage],
                  [FileKind.DOCUMENT, s.kindDocument],
                  [FileKind.ARCHIVE, s.kindArchive],
                  [FileKind.APP, s.kindApp],
                  [FileKind.OTHER, s.kindOther],
                ] as const
              ).map(([k, label]) => {
                const active = listPrefs.query.kinds.includes(k);
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() =>
                      updateListPrefs({
                        query: {
                          ...listPrefs.query,
                          kinds: active ? listPrefs.query.kinds.filter((x) => x !== k) : [...listPrefs.query.kinds, k],
                        },
                      })
                    }
                    className={`rounded-full border px-3 py-1 text-xs font-medium cursor-pointer ${
                      active ? 'bg-primary text-on-primary border-primary' : 'border-outline-variant bg-surface-container'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-on-surface-variant">{s.filterDate}</div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  [DateFilter.ANY, s.dateAny],
                  [DateFilter.TODAY, s.dateToday],
                  [DateFilter.WEEK, s.dateWeek],
                  [DateFilter.MONTH, s.dateMonth],
                ] as const
              ).map(([d, label]) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => updateListPrefs({ query: { ...listPrefs.query, date: d } })}
                  className={`rounded-full border px-3 py-1 text-xs font-medium cursor-pointer ${
                    listPrefs.query.date === d ? 'bg-primary text-on-primary border-primary' : 'border-outline-variant bg-surface-container'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </Modal>

      {/* Quick Options modal with live SpeedGraph */}
      <Modal open={quickOpen} onClose={() => setQuickOpen(false)} title={s.quickTitle}>
        <div className="space-y-4">
          <SpeedGraph samples={speedHistory} speedInBits={listPrefs.speedInBits} units={listPrefs.sizeUnits} arabicDigits={arabicDigits} s={s} />
          <div className="divide-y divide-outline-variant/50">
            <div className="pb-2">
              <div className="text-xs font-semibold text-on-surface-variant mb-1">{s.quickCard}</div>
              <SwitchRow title={s.cardSpeed} checked={listPrefs.showSpeed} onChange={(v) => updateListPrefs({ showSpeed: v })} />
              <SwitchRow title={s.cardEta} checked={listPrefs.showEta} onChange={(v) => updateListPrefs({ showEta: v })} />
              <SwitchRow title={s.cardBadges} checked={listPrefs.showBadges} onChange={(v) => updateListPrefs({ showBadges: v })} />
              <SwitchRow title={s.cardSegments} checked={listPrefs.showSegments} onChange={(v) => updateListPrefs({ showSegments: v })} />
              <SwitchRow title={s.cardStats} checked={listPrefs.showStats} onChange={(v) => updateListPrefs({ showStats: v })} />
            </div>
            <div className="py-2">
              <div className="text-xs font-semibold text-on-surface-variant mb-1">{s.quickUnits}</div>
              <SwitchRow title={s.unitsAverage} checked={listPrefs.averageSpeed} onChange={(v) => updateListPrefs({ averageSpeed: v })} />
              <SwitchRow title={s.unitsBits} checked={listPrefs.speedInBits} onChange={(v) => updateListPrefs({ speedInBits: v })} />
            </div>
            <div className="pt-2">
              <div className="text-xs font-semibold text-on-surface-variant mb-1">{s.quickBars}</div>
              <SwitchRow title={s.barsFab} checked={listPrefs.showFab} onChange={(v) => updateListPrefs({ showFab: v })} />
              <SwitchRow title={s.barsButtons} checked={listPrefs.showHeaderButtons} onChange={(v) => updateListPrefs({ showHeaderButtons: v })} />
            </div>
            <div className="pt-3">
              <button
                type="button"
                onClick={() => {
                  setQuickOpen(false);
                  openSettings('appearance');
                }}
                className="w-full rounded-xl border border-outline-variant bg-surface-container py-2 text-xs font-medium text-primary hover:bg-surface-container-high cursor-pointer"
              >
                {s.settingsOpenDisplayOptions}
              </button>
            </div>
          </div>
        </div>
      </Modal>

      {/* Row action menu + dialogs */}
      <RowActionMenu
        item={menuItem}
        open={menuItem != null}
        onClose={() => setMenuItem(null)}
        onEdit={(it) => setEditItem(it)}
        onRefreshLink={(it) => setRefreshItem(it)}
        onAddMirror={(it) => setMirrorItem(it)}
        onHash={(it) => setHashItem(it)}
        onSelect={(it) => { setSelectionMode(true); setSelectedIds([it.id]); }}
        onDelete={(it) => setDeleteIds([it.id])}
      />
      <EditDialog item={editItem} open={editItem != null} onClose={() => setEditItem(null)} />
      <RefreshLinkDialog item={refreshItem} open={refreshItem != null} onClose={() => setRefreshItem(null)} />
      <AddMirrorDialog item={mirrorItem} open={mirrorItem != null} onClose={() => setMirrorItem(null)} />
      <HashDialog item={hashItem} open={hashItem != null} onClose={() => setHashItem(null)} />
      <ChangeAllDialog ids={selectedIds} open={changeAllOpen} onClose={() => { setChangeAllOpen(false); exitSelection(); }} />
      <DeleteConfirmDialog
        ids={deleteIds ?? []}
        open={deleteIds != null}
        onClose={() => setDeleteIds(null)}
        onDeleted={() => { if (selectionMode) exitSelection(); }}
      />
      <ClearFinishedDialog open={clearFinishedOpen} onClose={() => setClearFinishedOpen(false)} />
    </div>
  );
}

export { PAUSABLE_STATES };
