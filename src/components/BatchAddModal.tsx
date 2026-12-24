import React, { useMemo, useRef, useState } from 'react';
import { Archive, ClipboardPaste, FileUp, Sparkles } from 'lucide-react';
import { NetworkRule } from '../types/models';
import { dedupeLinkLines, expandBatchPattern, parseHeaderLines, parseLinkLines } from '../logic/listLogic';
import { applyRenameTemplate, autoCategoryTag } from '../logic/templatesAndHash';
import { downloadAndExportZip } from '../logic/zipExport';
import { usePowerFast } from '../store/usePowerFastStore';
import { Modal, ruleLabelOf, SwitchRow } from './Common';
import { fmt } from '../i18n/strings';

export function BatchAddModal() {
  const { s, isRtl, settings, batchModalOpen, setBatchModalOpen, addBatch, showToast } = usePowerFast();
  const [text, setText] = useState('');
  const [folder, setFolder] = useState('');
  const [renameTemplate, setRenameTemplate] = useState('');
  const [autoTagCategory, setAutoTagCategory] = useState(false);
  const [rule, setRule] = useState<NetworkRule>(settings.networkRule);
  const [startPaused, setStartPaused] = useState(false);
  const [force, setForce] = useState(false);
  const [headersText, setHeadersText] = useState('');
  const [proxyName, setProxyName] = useState('');
  const [patternOpen, setPatternOpen] = useState(false);
  const [pattern, setPattern] = useState('https://files.example.org/part[01-05].zip');
  const [patFrom, setPatFrom] = useState('1');
  const [patTo, setPatTo] = useState('5');
  const [patWidth, setPatWidth] = useState('2');
  const [zipBusy, setZipBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const lines = useMemo(() => parseLinkLines(text), [text]);
  const stats = useMemo(() => {
    const seen = new Set<string>();
    const valid: string[] = [];
    const invalid: string[] = [];
    let dup = 0;
    for (const ln of lines) {
      if (ln.kind === 'INVALID' || !ln.url) {
        invalid.push(ln.text);
      } else if (seen.has(ln.url)) {
        dup++;
      } else {
        seen.add(ln.url);
        valid.push(ln.url);
      }
    }
    return { valid, invalid, dup };
  }, [lines]);

  const computedNames = useMemo(() => {
    const map: Record<string, string> = {};
    stats.valid.forEach((u, i) => {
      if (renameTemplate.trim()) {
        map[u] = applyRenameTemplate(renameTemplate, { url: u, index: i });
      }
    });
    return map;
  }, [renameTemplate, stats.valid]);

  const previewFirst = useMemo(() => {
    if (stats.valid.length === 0) return '';
    return applyRenameTemplate(renameTemplate, { url: stats.valid[0], index: 0 });
  }, [renameTemplate, stats.valid]);

  const handlePaste = async () => {
    if (navigator.clipboard?.readText) {
      try {
        const clip = await navigator.clipboard.readText();
        if (clip) setText((prev) => (prev ? `${prev}\n${clip}` : clip));
      } catch {
        // ignore
      }
    }
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '');
      setText((prev) => (prev ? `${prev}\n${content}` : content));
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const applyPattern = () => {
    try {
      const expanded = expandBatchPattern(pattern, patFrom, patTo, patWidth);
      if (expanded.length > 0) {
        setText((prev) => (prev ? `${prev}\n${expanded.join('\n')}` : expanded.join('\n')));
      }
    } catch {
      // ignore invalid pattern
    }
    setPatternOpen(false);
  };

  const submit = () => {
    if (stats.valid.length === 0) return;
    const resolvedFolder = folder.trim() || (autoTagCategory ? autoCategoryTag(previewFirst || stats.valid[0]) : undefined);
    const res = addBatch(stats.valid, {
      folder: resolvedFolder,
      networkRule: rule,
      startPaused,
      force,
      headers: parseHeaderLines(headersText).headers,
      proxyName: proxyName || null,
      fileNames: renameTemplate.trim() ? computedNames : undefined,
    });
    showToast(fmt(s.batchResult, res.added, res.duplicatesSkipped, res.rejectedLines));
    setText('');
    setBatchModalOpen(false);
  };

  const exportBatchAsZip = async () => {
    if (stats.valid.length === 0) return;
    setZipBusy(true);
    try {
      const entries = stats.valid.map((u) => ({ url: u, fileName: computedNames[u] }));
      const res = await downloadAndExportZip(entries, `powerfast-batch-${Date.now()}.zip`);
      if (res.failed.length > 0) {
        showToast(fmt(s.zipPartial, res.archiveName, res.addedCount, res.failed.length));
      } else {
        showToast(fmt(s.zipDone, res.archiveName, res.addedCount));
      }
    } catch (err) {
      showToast(fmt(s.zipFailed, err instanceof Error ? err.message : 'error'));
    } finally {
      setZipBusy(false);
    }
  };

  return (
    <>
      <Modal
        open={batchModalOpen}
        onClose={() => setBatchModalOpen(false)}
        title={s.batchTitle}
        maxWidth="max-w-2xl"
        footer={
          <>
            <button type="button" onClick={() => setBatchModalOpen(false)} className="rounded-xl px-4 py-2 text-sm font-medium hover:bg-surface-container cursor-pointer">
              {s.actionCancel}
            </button>
            <button
              type="button"
              disabled={zipBusy || stats.valid.length === 0}
              onClick={() => void exportBatchAsZip()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-primary/40 bg-primary-container/50 px-3.5 py-2 text-sm font-medium text-primary disabled:opacity-40 cursor-pointer"
            >
              <Archive className="w-4 h-4" />
              <span>{zipBusy ? '...' : fmt(s.zipDownloadBtn, Math.min(30, stats.valid.length))}</span>
            </button>
            <button
              type="button"
              disabled={stats.valid.length === 0}
              onClick={submit}
              className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-on-primary disabled:opacity-40 cursor-pointer"
            >
              {fmt(s.batchAddBtn, stats.valid.length)}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-on-surface-variant">{s.batchIntro}</p>

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={handlePaste} className="inline-flex items-center gap-1.5 rounded-lg border border-outline-variant bg-surface-container px-2.5 py-1.5 text-xs font-medium hover:bg-surface-container-high cursor-pointer">
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>{s.addPaste}</span>
            </button>
            <button type="button" onClick={() => setPatternOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-outline-variant bg-surface-container px-2.5 py-1.5 text-xs font-medium hover:bg-surface-container-high cursor-pointer">
              <Sparkles className="w-3.5 h-3.5 text-primary" />
              <span>{s.batchPattern}</span>
            </button>
            <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-lg border border-outline-variant bg-surface-container px-2.5 py-1.5 text-xs font-medium hover:bg-surface-container-high cursor-pointer">
              <FileUp className="w-3.5 h-3.5" />
              <span>{s.batchImportFile}</span>
            </button>
            <input ref={fileRef} type="file" accept=".txt,.csv" onChange={handleImportFile} className="hidden" />
            <button type="button" onClick={() => setText(dedupeLinkLines(lines).map((l) => l.text).join('\n'))} className="rounded-lg border border-outline-variant px-2.5 py-1.5 text-xs font-medium hover:bg-surface-container cursor-pointer">
              {s.batchDedupe}
            </button>
            <button type="button" onClick={() => setText(lines.filter((l) => l.kind !== 'INVALID').map((l) => l.text).join('\n'))} className="rounded-lg border border-outline-variant px-2.5 py-1.5 text-xs font-medium hover:bg-surface-container cursor-pointer">
              {s.batchDropInvalid}
            </button>
            <button type="button" onClick={() => setText(lines.map((l) => l.text).sort().join('\n'))} className="rounded-lg border border-outline-variant px-2.5 py-1.5 text-xs font-medium hover:bg-surface-container cursor-pointer">
              {s.batchSort}
            </button>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs text-on-surface-variant">
              <span>{s.batchLinksLabel}</span>
              <span className="tabular-nums">{fmt(s.batchCounts, stats.valid.length, stats.invalid.length, stats.dup)}</span>
            </div>
            <textarea
              dir="ltr"
              rows={7}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={'https://example.org/file1.zip\nhttps://example.org/file2.zip'}
              className="w-full rounded-xl border border-outline-variant bg-surface-container p-3 text-xs font-mono outline-none focus:border-primary"
            />
          </div>

          {/* Batch Rename Template */}
          <div className="space-y-1.5 rounded-xl border border-outline-variant/60 bg-surface-container/40 p-3">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-on-surface">
                {isRtl ? 'قالب إعادة التسمية التلقائية (اختياري)' : 'Batch rename template (optional)'}
              </label>
              <span dir="ltr" className="text-[10px] font-mono text-on-surface-variant">
                {'{host} {date} {index} {name} {ext}'}
              </span>
            </div>
            <input
              dir="ltr"
              value={renameTemplate}
              onChange={(e) => setRenameTemplate(e.target.value)}
              placeholder="{host}_{date}_{index}_{name}.{ext}"
              className="w-full rounded-lg border border-outline-variant bg-surface-card px-3 py-1.5 text-xs font-mono outline-none focus:border-primary"
            />
            {renameTemplate.trim() && previewFirst && (
              <div dir="ltr" className="text-[11px] font-mono text-primary truncate">
                → {previewFirst}
              </div>
            )}
          </div>

          {stats.invalid.length > 0 && (
            <div className="rounded-xl bg-error-container/50 p-3 space-y-1">
              <div className="text-xs font-semibold text-error">{s.batchInvalidTitle}</div>
              <div dir="ltr" className="text-[11px] font-mono text-on-surface-variant max-h-20 overflow-y-auto space-y-0.5">
                {stats.invalid.slice(0, 8).map((l, i) => <div key={i} className="truncate">{l}</div>)}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-on-surface-variant mb-1">{s.addFolderLabel}</label>
              <input value={folder} onChange={(e) => setFolder(e.target.value)} placeholder={settings.destinationLabel} className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-on-surface-variant mb-1">{s.addNetworkRule}</label>
              <select value={rule} onChange={(e) => setRule(e.target.value as NetworkRule)} className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-sm">
                <option value={NetworkRule.ANY}>{ruleLabelOf(NetworkRule.ANY, s)}</option>
                <option value={NetworkRule.WIFI_ONLY}>{ruleLabelOf(NetworkRule.WIFI_ONLY, s)}</option>
                <option value={NetworkRule.UNMETERED_ONLY}>{ruleLabelOf(NetworkRule.UNMETERED_ONLY, s)}</option>
              </select>
            </div>
          </div>

          {settings.proxies.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-on-surface-variant mb-1">{s.propProxy}</label>
              <select value={proxyName} onChange={(e) => setProxyName(e.target.value)} className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-sm">
                <option value="">{s.settingsProxyNone}</option>
                {settings.proxies.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-on-surface-variant mb-1">{s.addHeaders}</label>
            <textarea dir="ltr" rows={2} value={headersText} onChange={(e) => setHeadersText(e.target.value)} placeholder="Referer: https://example.org" className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-xs font-mono" />
          </div>

          <div className="space-y-1">
            <SwitchRow
              title={isRtl ? 'وسم وتصنيف المجلد تلقائياً حسب نوع الملف' : 'Auto-tag folder by file category'}
              checked={autoTagCategory}
              onChange={setAutoTagCategory}
            />
            <SwitchRow title={s.addStartPaused} checked={startPaused} onChange={setStartPaused} />
            <SwitchRow title={s.menuForceStart} checked={force} onChange={setForce} />
          </div>
        </div>
      </Modal>

      <Modal
        open={patternOpen}
        onClose={() => setPatternOpen(false)}
        title={s.batchPattern}
        maxWidth="max-w-md"
        footer={
          <>
            <button type="button" onClick={() => setPatternOpen(false)} className="rounded-xl px-4 py-2 text-sm font-medium hover:bg-surface-container cursor-pointer">{s.actionCancel}</button>
            <button type="button" onClick={applyPattern} className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-on-primary cursor-pointer">{s.actionApply}</button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-xs text-on-surface-variant">{s.batchPatternNote}</p>
          <input dir="ltr" value={pattern} onChange={(e) => setPattern(e.target.value)} className="w-full rounded-xl border border-outline-variant bg-surface-container px-3 py-2 text-xs font-mono" />
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] text-on-surface-variant mb-1">From</label>
              <input value={patFrom} onChange={(e) => setPatFrom(e.target.value)} className="w-full rounded-lg border border-outline-variant bg-surface-container px-2.5 py-1.5 text-sm" />
            </div>
            <div>
              <label className="block text-[11px] text-on-surface-variant mb-1">To</label>
              <input value={patTo} onChange={(e) => setPatTo(e.target.value)} className="w-full rounded-lg border border-outline-variant bg-surface-container px-2.5 py-1.5 text-sm" />
            </div>
            <div>
              <label className="block text-[11px] text-on-surface-variant mb-1">Pad</label>
              <input type="number" min={1} max={6} value={patWidth} onChange={(e) => setPatWidth(e.target.value)} className="w-full rounded-lg border border-outline-variant bg-surface-container px-2.5 py-1.5 text-sm" />
            </div>
          </div>
        </div>
      </Modal>
    </>
  );
}
