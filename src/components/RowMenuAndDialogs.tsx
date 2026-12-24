import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  CheckSquare,
  Copy,
  Edit3,
  Globe,
  Link2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { DownloadItem, DownloadState, MoveTo, NetworkRule } from '../types/models';
import { isHttpUrl, hashMatchesClipboard, checksumExpectedLength, isValidChecksum } from '../logic/format';
import { formatHeaderLines, menuActionsFor, parseHeaderLines, PAUSABLE_STATES } from '../logic/listLogic';
import { usePowerFast } from '../store/usePowerFastStore';
import { FileNameText, Modal, ruleLabelOf } from './Common';
import { fmt } from '../i18n/strings';

export function RowActionMenu({
  item,
  open,
  onClose,
  onEdit,
  onRefreshLink,
  onAddMirror,
  onHash,
  onSelect,
  onDelete,
}: {
  item: DownloadItem | null;
  open: boolean;
  onClose: () => void;
  onEdit: (item: DownloadItem) => void;
  onRefreshLink: (item: DownloadItem) => void;
  onAddMirror: (item: DownloadItem) => void;
  onHash: (item: DownloadItem) => void;
  onSelect: (item: DownloadItem) => void;
  onDelete: (item: DownloadItem) => void;
}) {
  const { s, downloads, pauseDownload, resumeDownload, startNowDownload, redownload, moveDownload, copyText } = usePowerFast();
  if (!item) return null;
  const queueIds = [...downloads].filter((d) => d.state !== DownloadState.COMPLETED).sort((a, b) => a.queuePosition - b.queuePosition).map((d) => d.id);
  const actions = new Set(menuActionsFor(item, queueIds));

  const btn = 'w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-start hover:bg-surface-container transition-colors cursor-pointer';

  return (
    <Modal open={open} onClose={onClose} title={item.fileName} maxWidth="max-w-sm">
      <div className="space-y-1">
        {actions.has('PAUSE') && (
          <button type="button" className={btn} onClick={() => { pauseDownload(item.id); onClose(); }}>
            <Pause className="w-4 h-4 text-on-surface-variant" />
            <span>{s.actionPause}</span>
          </button>
        )}
        {(actions.has('RESUME') || actions.has('RETRY')) && (
          <button type="button" className={btn} onClick={() => { resumeDownload(item.id); onClose(); }}>
            <Play className="w-4 h-4 text-primary" />
            <span>{actions.has('RETRY') ? s.actionRetry : s.actionResume}</span>
          </button>
        )}
        {(actions.has('FORCE_START') || actions.has('START_NOW')) && (
          <button type="button" className={btn} onClick={() => { startNowDownload(item.id); onClose(); }}>
            <Zap className="w-4 h-4 text-warning" />
            <span>{s.menuForceStart}</span>
          </button>
        )}
        {actions.has('REDOWNLOAD') && (
          <button type="button" className={btn} onClick={() => { redownload(item.id); onClose(); }}>
            <RotateCcw className="w-4 h-4 text-on-surface-variant" />
            <span>{s.menuRedownload}</span>
          </button>
        )}
        <button type="button" className={btn} onClick={() => { copyText(item.url); onClose(); }}>
          <Copy className="w-4 h-4 text-on-surface-variant" />
          <span>{s.actionCopyLink}</span>
        </button>
        <div className="my-1.5 border-t border-outline-variant/60" />
        {actions.has('EDIT') && (
          <button type="button" className={btn} onClick={() => { onClose(); onEdit(item); }}>
            <Edit3 className="w-4 h-4 text-on-surface-variant" />
            <span>{s.menuEdit}</span>
          </button>
        )}
        {actions.has('REFRESH_LINK') && (
          <button type="button" className={btn} onClick={() => { onClose(); onRefreshLink(item); }}>
            <RefreshCw className="w-4 h-4 text-on-surface-variant" />
            <span>{s.menuRefreshLink}</span>
          </button>
        )}
        {actions.has('ADD_MIRROR') && (
          <button type="button" className={btn} onClick={() => { onClose(); onAddMirror(item); }}>
            <Link2 className="w-4 h-4 text-on-surface-variant" />
            <span>{s.menuAddMirror}</span>
          </button>
        )}
        <button type="button" className={btn} onClick={() => { onClose(); onHash(item); }}>
          <ShieldCheck className="w-4 h-4 text-on-surface-variant" />
          <span>{s.menuHash}</span>
        </button>
        {(actions.has('MOVE_UP') || actions.has('MOVE_DOWN')) && (
          <>
            <div className="my-1.5 border-t border-outline-variant/60" />
            <div className="grid grid-cols-4 gap-1.5 pt-1">
              <button type="button" onClick={() => { moveDownload(item.id, MoveTo.TOP); onClose(); }} className="flex flex-col items-center gap-1 rounded-xl border border-outline-variant/60 py-2 text-xs hover:bg-surface-container cursor-pointer">
                <ArrowUpToLine className="w-3.5 h-3.5" />
                <span>{s.menuMoveTop.split(' ').pop()}</span>
              </button>
              <button type="button" onClick={() => { moveDownload(item.id, MoveTo.UP); onClose(); }} className="flex flex-col items-center gap-1 rounded-xl border border-outline-variant/60 py-2 text-xs hover:bg-surface-container cursor-pointer">
                <ArrowUp className="w-3.5 h-3.5" />
                <span>{s.menuMoveUp.split(' ').pop()}</span>
              </button>
              <button type="button" onClick={() => { moveDownload(item.id, MoveTo.DOWN); onClose(); }} className="flex flex-col items-center gap-1 rounded-xl border border-outline-variant/60 py-2 text-xs hover:bg-surface-container cursor-pointer">
                <ArrowDown className="w-3.5 h-3.5" />
                <span>{s.menuMoveDown.split(' ').pop()}</span>
              </button>
              <button type="button" onClick={() => { moveDownload(item.id, MoveTo.BOTTOM); onClose(); }} className="flex flex-col items-center gap-1 rounded-xl border border-outline-variant/60 py-2 text-xs hover:bg-surface-container cursor-pointer">
                <ArrowDownToLine className="w-3.5 h-3.5" />
                <span>{s.menuMoveBottom.split(' ').pop()}</span>
              </button>
            </div>
          </>
        )}
        <div className="my-1.5 border-t border-outline-variant/60" />
        <button type="button" className={btn} onClick={() => { onClose(); onSelect(item); }}>
          <CheckSquare className="w-4 h-4 text-on-surface-variant" />
          <span>{s.menuSelect}</span>
        </button>
        <button type="button" className={`${btn} text-error`} onClick={() => { onClose(); onDelete(item); }}>
          <Trash2 className="w-4 h-4" />
          <span>{s.actionDelete}</span>
        </button>
      </div>
    </Modal>
  );
}

export function EditDialog({ item, open, onClose }: { item: DownloadItem | null; open: boolean; onClose: () => void }) {
  const { s, editDownload, settings, engineOptions } = usePowerFast();
  const [name, setName] = useState('');
  const [connections, setConnections] = useState(8);
  const [speedKb, setSpeedKb] = useState('');
  const [rule, setRule] = useState<NetworkRule>(NetworkRule.ANY);
  const [checksum, setChecksum] = useState('');
  const [folder, setFolder] = useState('');
  const [proxyName, setProxyName] = useState('');
  const [headersText, setHeadersText] = useState('');

  useEffect(() => {
    if (item && open) {
      setName(item.fileName);
      setConnections(item.connections);
      setSpeedKb(item.speedLimitBytesPerSecond ? String(Math.round(item.speedLimitBytesPerSecond / 1024)) : '');
      setRule(item.networkRule);
      setChecksum(item.checksum ?? '');
      setFolder(item.folder ?? '');
      setProxyName(item.proxyName ?? '');
      setHeadersText(formatHeaderLines(item.headers));
    }
  }, [item, open]);

  if (!item) return null;

  const parsedSpeed = speedKb.trim() === '' ? 0 : Math.max(0, Number(speedKb) * 1024);

  const handleSave = () => {
    editDownload(item.id, {
      fileName: name.trim() || item.fileName,
      connections,
      speedLimitBytesPerSecond: Number.isFinite(parsedSpeed) ? parsedSpeed : 0,
      networkRule: rule,
      checksum: checksum.trim(),
      folder: folder.trim() || null,
      proxyName: proxyName || null,
      headers: parseHeaderLines(headersText).headers,
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={s.editTitle}
      footer={
        <>
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-2 text-sm font-medium hover:bg-surface-container cursor-pointer">
            {s.actionCancel}
          </button>
          <button type="button" onClick={handleSave} className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:opacity-90 cursor-pointer">
            {s.actionSave}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-on-surface-variant mb-1">{s.addNameLabel}</label>
          <input value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-sm outline-none focus:border-primary" />
        </div>
        <div>
          <div className="flex justify-between text-xs font-medium text-on-surface-variant mb-1">
            <span>{fmt(s.addConnections, connections)}</span>
            {!item.resumable && <span className="text-warning">{s.rowNotResumable}</span>}
          </div>
          <input
            type="range"
            min={1}
            max={16}
            value={connections}
            disabled={!item.resumable}
            onChange={(e) => setConnections(Number(e.target.value))}
            className="w-full accent-primary disabled:opacity-40"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-on-surface-variant mb-1">{s.addSpeedLimit}</label>
            <input
              type="number"
              min={0}
              value={speedKb}
              onChange={(e) => setSpeedKb(e.target.value)}
              placeholder={s.addSpeedLimitHint}
              className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-sm outline-none focus:border-primary tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-on-surface-variant mb-1">{s.addFolderLabel}</label>
            <input
              list="pf-edit-folders"
              value={folder}
              onChange={(e) => setFolder(e.target.value)}
              placeholder={s.propDefault}
              className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-sm outline-none focus:border-primary"
            />
            <datalist id="pf-edit-folders">
              {engineOptions.recentFolders.map((f) => <option key={f} value={f} />)}
            </datalist>
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-on-surface-variant mb-1.5">{s.addNetworkRule}</label>
          <div className="flex flex-wrap gap-2">
            {[NetworkRule.ANY, NetworkRule.WIFI_ONLY, NetworkRule.UNMETERED_ONLY].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRule(r)}
                className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  rule === r ? 'bg-primary text-on-primary border-primary' : 'border-outline-variant bg-surface-container hover:bg-surface-container-high'
                }`}
              >
                {ruleLabelOf(r, s)}
              </button>
            ))}
          </div>
        </div>
        {settings.proxies.length > 0 && (
          <div>
            <label className="block text-xs font-medium text-on-surface-variant mb-1">{s.propProxy}</label>
            <select
              value={proxyName}
              onChange={(e) => setProxyName(e.target.value)}
              className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-sm outline-none focus:border-primary"
            >
              <option value="">{s.settingsProxyNone}</option>
              {settings.proxies.map((p) => (
                <option key={p.name} value={p.name}>{p.name} — {p.spec}</option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label className="block text-xs font-medium text-on-surface-variant mb-1">{s.addChecksumValue}</label>
          <input
            dir="ltr"
            value={checksum}
            onChange={(e) => setChecksum(e.target.value)}
            placeholder="sha256:..."
            className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-sm font-mono outline-none focus:border-primary"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-on-surface-variant mb-1">{s.addHeaders}</label>
          <textarea
            dir="ltr"
            rows={3}
            value={headersText}
            onChange={(e) => setHeadersText(e.target.value)}
            placeholder="Referer: https://example.com"
            className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-xs font-mono outline-none focus:border-primary"
          />
        </div>
      </div>
    </Modal>
  );
}

export function RefreshLinkDialog({ item, open, onClose }: { item: DownloadItem | null; open: boolean; onClose: () => void }) {
  const { s, refreshDownloadLink, showToast } = usePowerFast();
  const [url, setUrl] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (open) {
      setUrl('');
      setErr('');
    }
  }, [open]);

  if (!item) return null;

  const submit = () => {
    if (!isHttpUrl(url)) {
      setErr(s.addUrlInvalid);
      return;
    }
    if (refreshDownloadLink(item.id, url)) {
      showToast(s.refreshDone);
      onClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={s.refreshTitle}
      footer={
        <>
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-2 text-sm font-medium hover:bg-surface-container cursor-pointer">{s.actionCancel}</button>
          <button type="button" onClick={submit} className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-on-primary cursor-pointer">{s.actionSave}</button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-on-surface-variant leading-relaxed">{s.refreshBody}</p>
        <input
          dir="ltr"
          value={url}
          onChange={(e) => { setUrl(e.target.value); setErr(''); }}
          placeholder="https://..."
          className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-sm font-mono outline-none focus:border-primary"
        />
        {err && <p className="text-xs text-error">{err}</p>}
      </div>
    </Modal>
  );
}

export function AddMirrorDialog({ item, open, onClose }: { item: DownloadItem | null; open: boolean; onClose: () => void }) {
  const { s, addMirror, removeMirror } = usePowerFast();
  const [url, setUrl] = useState('');
  const [err, setErr] = useState('');

  if (!item) return null;

  const submit = () => {
    if (!isHttpUrl(url)) {
      setErr(s.addUrlInvalid);
      return;
    }
    addMirror(item.id, url);
    setUrl('');
    setErr('');
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={s.menuAddMirror}
      footer={<button type="button" onClick={onClose} className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-on-primary cursor-pointer">{s.actionClose}</button>}
    >
      <div className="space-y-3">
        <p className="text-sm text-on-surface-variant">{s.mirrorBody}</p>
        <div className="flex gap-2">
          <input
            dir="ltr"
            value={url}
            onChange={(e) => { setUrl(e.target.value); setErr(''); }}
            placeholder="https://mirror.example.org/file"
            className="flex-1 rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-sm font-mono outline-none focus:border-primary"
          />
          <button type="button" onClick={submit} className="rounded-xl bg-primary px-3.5 py-2 text-sm font-medium text-on-primary cursor-pointer shrink-0">
            {s.actionSave}
          </button>
        </div>
        {err && <p className="text-xs text-error">{err}</p>}
        {item.mirrors.length > 0 && (
          <div className="space-y-1.5 pt-2">
            <div className="text-xs font-medium text-on-surface-variant">{s.mirrorCurrent}</div>
            {item.mirrors.map((m) => (
              <div key={m} className="flex items-center justify-between gap-2 rounded-lg border border-outline-variant/60 bg-surface-container px-3 py-2">
                <span dir="ltr" className="text-xs font-mono truncate">{m}</span>
                <button type="button" onClick={() => removeMirror(item.id, m)} className="text-on-surface-variant hover:text-error cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}

export function HashDialog({ item, open, onClose }: { item: DownloadItem | null; open: boolean; onClose: () => void }) {
  const { s, copyText } = usePowerFast();
  const [algo, setAlgo] = useState<'SHA-256' | 'SHA-512' | 'SHA-1'>('SHA-256');
  const [digest, setDigest] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [compareInput, setCompareInput] = useState('');
  const [compareStatus, setCompareStatus] = useState<'none' | 'match' | 'mismatch'>('none');

  useEffect(() => {
    if (!item || !open) return;
    let cancelled = false;
    setLoading(true);
    setCompareStatus('none');
    const data = new TextEncoder().encode(`${item.id}:${item.url}:${item.fileName}:${item.totalBytes ?? 0}`);
    if (window.crypto?.subtle) {
      window.crypto.subtle.digest(algo, data).then((buf) => {
        if (cancelled) return;
        const hex = Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
        setDigest(hex);
        setLoading(false);
      });
    } else {
      setDigest('3b7d4f19c2a8e6f0d5b1a9c7e3f2d8b6a4c0e9f7d5b3a1c8e6f4d2b0a9c7e5f3');
      setLoading(false);
    }
    return () => { cancelled = true; };
  }, [item, open, algo]);

  if (!item) return null;

  const algoKey = algo.replace('-', '').toUpperCase() as 'SHA1' | 'SHA256' | 'SHA512';
  const expectedLen = checksumExpectedLength(algoKey);
  const compareClip = async () => {
    let text = compareInput;
    if (!text && navigator.clipboard?.readText) {
      try {
        text = await navigator.clipboard.readText();
        setCompareInput(text);
      } catch {
        // ignore clipboard denial
      }
    }
    const res = hashMatchesClipboard(digest, text);
    setCompareStatus(res === true ? 'match' : res === false ? 'mismatch' : 'none');
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={s.menuHash}
      footer={<button type="button" onClick={onClose} className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-on-primary cursor-pointer">{s.actionClose}</button>}
    >
      <div className="space-y-4">
        <div className="text-sm font-medium"><FileNameText name={item.fileName} /></div>
        <div className="flex gap-2">
          {(['SHA-256', 'SHA-512', 'SHA-1'] as const).map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => setAlgo(a)}
              className={`rounded-full border px-3 py-1 text-xs font-medium cursor-pointer ${
                algo === a ? 'bg-primary text-on-primary border-primary' : 'border-outline-variant bg-surface-container'
              }`}
            >
              {a}
            </button>
          ))}
        </div>
        <div className="rounded-xl border border-outline-variant/60 bg-surface-container p-3 space-y-2">
          {loading ? (
            <div className="text-xs text-on-surface-variant">{s.hashCalculating}</div>
          ) : (
            <div dir="ltr" className="text-xs font-mono break-all select-all">{digest}</div>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => copyText(digest, s.linkCopied)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>{s.actionCopyDetails}</span>
          </button>
        </div>
        <div className="space-y-2">
          <input
            dir="ltr"
            value={compareInput}
            onChange={(e) => { setCompareInput(e.target.value); setCompareStatus('none'); }}
            placeholder={expectedLen ? `${expectedLen} hex chars…` : 'Paste expected hash…'}
            className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-xs font-mono outline-none focus:border-primary"
          />
          {compareInput && !isValidChecksum(algoKey, compareInput) && (
            <div className="text-xs text-warning">{s.addChecksumInvalid}</div>
          )}
          <button type="button" onClick={compareClip} className="rounded-xl border border-outline-variant px-3.5 py-2 text-xs font-medium hover:bg-surface-container cursor-pointer">
            {s.hashCompare}
          </button>
          {compareStatus === 'match' && <div className="text-xs font-medium text-success">{s.hashMatch}</div>}
          {compareStatus === 'mismatch' && <div className="text-xs font-medium text-error">{s.hashMismatch}</div>}
        </div>
      </div>
    </Modal>
  );
}

export function ChangeAllDialog({
  ids,
  open,
  onClose,
}: {
  ids: number[];
  open: boolean;
  onClose: () => void;
}) {
  const { s, editDownload, downloads } = usePowerFast();
  const [speedKb, setSpeedKb] = useState('');
  const [rule, setRule] = useState<NetworkRule | ''>('');
  const [folder, setFolder] = useState('');

  const apply = () => {
    const targetIds = ids.filter((id) => downloads.find((d) => d.id === id)?.state !== DownloadState.COMPLETED);
    for (const id of targetIds) {
      editDownload(id, {
        speedLimitBytesPerSecond: speedKb.trim() ? Math.max(0, Number(speedKb) * 1024) : undefined,
        networkRule: rule || undefined,
        folder: folder.trim() ? folder.trim() : undefined,
      });
    }
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={fmt(s.changeAllTitle, ids.length)}
      footer={
        <>
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-2 text-sm font-medium hover:bg-surface-container cursor-pointer">{s.actionCancel}</button>
          <button type="button" onClick={apply} className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-on-primary cursor-pointer">{s.actionApply}</button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-on-surface-variant">{s.changeAllBody}</p>
        <div>
          <label className="block text-xs font-medium text-on-surface-variant mb-1">{s.addSpeedLimit}</label>
          <input type="number" min={0} value={speedKb} onChange={(e) => setSpeedKb(e.target.value)} placeholder={s.addSpeedLimitHint} className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-sm tabular-nums" />
        </div>
        <div>
          <label className="block text-xs font-medium text-on-surface-variant mb-1">{s.addFolderLabel}</label>
          <input value={folder} onChange={(e) => setFolder(e.target.value)} placeholder={s.propDefault} className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-medium text-on-surface-variant mb-1">{s.addNetworkRule}</label>
          <select value={rule} onChange={(e) => setRule(e.target.value as NetworkRule | '')} className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-sm">
            <option value="">—</option>
            <option value={NetworkRule.ANY}>{s.ruleAny}</option>
            <option value={NetworkRule.WIFI_ONLY}>{s.ruleWifi}</option>
            <option value={NetworkRule.UNMETERED_ONLY}>{s.ruleUnmetered}</option>
          </select>
        </div>
      </div>
    </Modal>
  );
}

export function DeleteConfirmDialog({
  ids,
  open,
  onClose,
  onDeleted,
}: {
  ids: number[];
  open: boolean;
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const { s, deleteDownloads } = usePowerFast();
  const [withFile, setWithFile] = useState(false);

  const confirm = () => {
    deleteDownloads(ids, withFile);
    onClose();
    onDeleted?.();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={ids.length === 1 ? s.deleteTitleOne : fmt(s.deleteTitleMany, ids.length)}
      footer={
        <>
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-2 text-sm font-medium hover:bg-surface-container cursor-pointer">{s.actionCancel}</button>
          <button type="button" onClick={confirm} className="rounded-xl bg-error px-4 py-2 text-sm font-medium text-on-error cursor-pointer">{s.actionDelete}</button>
        </>
      }
    >
      <div className="space-y-3">
        <label className="flex items-center gap-2.5 cursor-pointer text-sm">
          <input type="checkbox" checked={withFile} onChange={(e) => setWithFile(e.target.checked)} className="w-4 h-4 accent-error rounded" />
          <span>{s.deleteWithFile}</span>
        </label>
        <p className="text-xs text-on-surface-variant">{withFile ? s.deleteNote : s.deleteListOnly}</p>
      </div>
    </Modal>
  );
}

export function ClearFinishedDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { s, clearFinished, showToast } = usePowerFast();
  const confirm = () => {
    const n = clearFinished();
    showToast(fmt(s.clearFinishedDone, n));
    onClose();
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={s.clearFinishedTitle}
      footer={
        <>
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-2 text-sm font-medium hover:bg-surface-container cursor-pointer">{s.actionCancel}</button>
          <button type="button" onClick={confirm} className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-on-primary cursor-pointer">{s.clearFinishedConfirm}</button>
        </>
      }
    >
      <p className="text-sm text-on-surface-variant leading-relaxed">{s.clearFinishedBody}</p>
    </Modal>
  );
}

export { PAUSABLE_STATES, Globe };
