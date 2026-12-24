import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Cpu,
  Download,
  FileCode2,
  FileJson,
  FileText,
  FlaskConical,
  Globe,
  Loader2,
  Network,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  type DiscoveryLevel,
  type LogicalResourceItem,
  type UniversalResourceGraph,
  filterResourcesByLevelAndCategory,
  getSyntheticReferenceResources,
} from '../logic/resourceGraph';
import type { ResourceCategory, IdentificationVerdict } from '../logic/formatRegistry';
import {
  getSyntheticReferenceDocument,
  serializeDocumentExport,
} from '../logic/documentIntelligence';
import { INTELLIGENCE_RTM, computeRtmSummary } from '../data/intelligenceRtm';
import { usePowerFast } from '../store/usePowerFastStore';
import { formatNum, isHttpUrl } from '../logic/format';
import { formatItemBytes } from './Common';

type ExplorerTab = 'resources' | 'graph' | 'reference' | 'rtm';

interface AnalyzeResponse {
  graph: UniversalResourceGraph;
  readerBlocks: Array<{ type: string; text: string }>;
  readerDescription: string;
  httpStatus: number;
  contentType: string;
  runtimeLimits: {
    mode: string;
    supportsMagicProbe: boolean;
    supportsAuthorizedTextExport: boolean;
    supportsNativeAndroidWebView: boolean;
    supportsDrmBypass: boolean;
  };
}

interface MagicProbeResponse {
  url: string;
  finalUrl: string;
  httpStatus: number;
  bytesInspected: number;
  contentLength: number | null;
  declaredMime: string;
  verdict: IdentificationVerdict;
}

const DISCOVERY_LEVELS: Array<{ id: DiscoveryLevel; ar: string; en: string }> = [
  { id: 'instant', ar: 'فوري', en: 'Instant' },
  { id: 'smart', ar: 'ذكي', en: 'Smart' },
  { id: 'deep', ar: 'فحص عميق', en: 'Deep Scan' },
  { id: 'expert', ar: 'خبير', en: 'Expert' },
];

const CATEGORY_CHIPS: Array<{ id: 'all' | ResourceCategory; ar: string; en: string }> = [
  { id: 'all', ar: 'الكل', en: 'All' },
  { id: 'video', ar: 'فيديو', en: 'Video' },
  { id: 'audio', ar: 'صوت', en: 'Audio' },
  { id: 'image', ar: 'صور', en: 'Images' },
  { id: 'document', ar: 'مستندات', en: 'Documents' },
  { id: 'ebook', ar: 'كتب', en: 'Ebooks' },
  { id: 'archive', ar: 'أرشيف', en: 'Archives' },
  { id: 'application', ar: 'تطبيقات', en: 'Apps' },
  { id: 'torrent', ar: 'تورنت', en: 'Torrents' },
  { id: 'subtitle', ar: 'ترجمات', en: 'Subtitles' },
  { id: 'live', ar: 'بث مباشر', en: 'Live' },
  { id: '3d', ar: '3D', en: '3D' },
  { id: 'data', ar: 'بيانات', en: 'Data' },
  { id: 'scientific', ar: 'علمي', en: 'Scientific' },
  { id: 'file', ar: 'ملفات', en: 'Files' },
  { id: 'restricted', ar: 'مقيد/DRM', en: 'Restricted' },
  { id: 'unknown', ar: 'غير معروف', en: 'Unknown' },
  { id: 'technical', ar: 'تقني', en: 'Technical' },
];

function triggerBlobDownload(content: string, mimeType: string, fileName: string) {
  const blob = new Blob([content], { type: mimeType });
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = fileName;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
}

function safeBaseName(title: string): string {
  const cleaned = title.replace(/[^a-zA-Z0-9\u0600-\u06FF._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 64);
  return cleaned || 'powerfast-document';
}

export function ResourceExplorerModal({
  open,
  url,
  onClose,
}: {
  open: boolean;
  url: string;
  onClose: () => void;
}) {
  const { isRtl, arabicDigits, listPrefs, openAddModal, openStreamPicker } = usePowerFast();
  const [tab, setTab] = useState<ExplorerTab>('resources');
  const [level, setLevel] = useState<DiscoveryLevel>('smart');
  const [category, setCategory] = useState<'all' | ResourceCategory>('all');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<AnalyzeResponse | null>(null);
  const [magicResults, setMagicResults] = useState<Record<string, MagicProbeResponse>>({});
  const [probingUrl, setProbingUrl] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const canAnalyzeUrl = isHttpUrl(url);

  const runAnalyze = useCallback(async (targetUrl: string, targetLevel: DiscoveryLevel) => {
    if (!isHttpUrl(targetUrl)) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/intelligence/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: targetUrl, discoveryLevel: targetLevel }),
      });
      const json = (await res.json()) as AnalyzeResponse & { error?: string };
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze page.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    if (canAnalyzeUrl) {
      setTab('resources');
      void runAnalyze(url, level);
    } else {
      setTab('reference');
      setData(null);
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, url]);

  const runMagicProbe = useCallback(async (item: LogicalResourceItem) => {
    if (!isHttpUrl(item.url) || item.isSyntheticFixture) return;
    setProbingUrl(item.url);
    try {
      const res = await fetch('/api/probe/magic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: item.url, fileName: item.title }),
      });
      const json = (await res.json()) as MagicProbeResponse & { error?: string };
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setMagicResults((prev) => ({ ...prev, [item.url]: json }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Magic probe failed.');
    } finally {
      setProbingUrl((curr) => (curr === item.url ? null : curr));
    }
  }, []);

  const filteredResources = useMemo(() => {
    const raw = data?.graph.resources ?? [];
    return filterResourcesByLevelAndCategory(raw, level, category);
  }, [data, level, category]);

  const refResources = useMemo(() => getSyntheticReferenceResources(), []);
  const refDoc = useMemo(() => getSyntheticReferenceDocument(), []);
  const rtmSummary = useMemo(() => computeRtmSummary(INTELLIGENCE_RTM), []);

  const handleCopy = (id: string, value: string) => {
    void navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1400);
  };

  const handleQueue = (item: LogicalResourceItem) => {
    if (item.category === 'restricted') return;
    if (item.category === 'live') {
      openStreamPicker(item.url, item.title);
      onClose();
      return;
    }
    openAddModal(item.url);
    onClose();
  };

  const handleExportDocument = (format: 'TXT' | 'MARKDOWN' | 'HTML' | 'JSON') => {
    const docTitle = data?.graph.document?.title || data?.graph.pageTitle || 'document';
    const blocks = data?.readerBlocks ?? [];
    const out = serializeDocumentExport(format, {
      title: docTitle,
      url: data?.graph.pageUrl || url,
      description: data?.readerDescription,
      dir: data?.graph.document?.dir || 'auto',
      blocks,
    });
    triggerBlobDownload(out.content, out.mimeType, `${safeBaseName(docTitle)}.${out.ext}`);
  };

  const handleExportDiagnostics = () => {
    if (!data) return;
    const content = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        runtimeLimits: data.runtimeLimits,
        diagnostics: data.graph.diagnostics,
        document: data.graph.document,
        nodes: data.graph.nodes,
        edges: data.graph.edges,
        magicProbes: magicResults,
      },
      null,
      2,
    );
    triggerBlobDownload(content, 'application/json;charset=utf-8', `powerfast-diagnostics-${Date.now()}.json`);
  };

  if (!open) return null;

  const doc = data?.graph.document;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isRtl ? 'مستكشف الموارد والذكاء الشامل' : 'Universal Resource Explorer'}
    >
      <div className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-outline-variant bg-bg shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-outline-variant/60 bg-surface-card px-4 py-3 sm:px-5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-primary-container text-primary shrink-0">
              <Sparkles className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold truncate">
                {isRtl ? 'مستكشف الموارد والذكاء الشامل (UDDRE)' : 'Universal Resource Explorer & UDDRE'}
              </h2>
              <p dir="ltr" className="text-[11px] text-on-surface-variant truncate">
                {canAnalyzeUrl ? url : isRtl ? 'وضع المرجع والتغطية (لا يوجد رابط نشط)' : 'Reference & RTM mode (no active URL)'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {canAnalyzeUrl && (
              <button
                type="button"
                onClick={() => void runAnalyze(url, level)}
                className="inline-flex items-center gap-1 rounded-full border border-outline-variant bg-surface-container px-2.5 py-1.5 text-xs font-medium hover:bg-surface-container/70 cursor-pointer"
                title={isRtl ? 'إعادة التحليل' : 'Re-analyze'}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">{isRtl ? 'إعادة الفحص' : 'Refresh'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={isRtl ? 'إغلاق' : 'Close'}
              className="rounded-full p-2 hover:bg-surface-container cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Discovery level strip + Main tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/60 bg-surface-card/70 px-4 py-2 shrink-0">
          <div className="flex items-center gap-1 overflow-x-auto">
            {(
              [
                { id: 'resources', label: isRtl ? 'الموارد والمستندات' : 'Resources', icon: Sparkles },
                { id: 'graph', label: isRtl ? 'رسم الموارد والتشخيص' : 'Resource Graph', icon: Network },
                {
                  id: 'reference',
                  label: isRtl ? (
                    <>
                      مختبر المرجع <span dir="ltr">(§8/§16)</span>
                    </>
                  ) : (
                    'Reference Lab'
                  ),
                  icon: FlaskConical,
                },
                { id: 'rtm', label: isRtl ? 'مصفوفة التغطية RTM' : 'RTM Audit', icon: ClipboardCheck },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                    tab === t.id
                      ? 'bg-primary text-on-primary'
                      : 'text-on-surface-variant hover:bg-surface-container'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {tab === 'resources' && (
            <div className="flex items-center gap-1 overflow-x-auto">
              {DISCOVERY_LEVELS.map((lv) => (
                <button
                  key={lv.id}
                  type="button"
                  onClick={() => {
                    setLevel(lv.id);
                    if (canAnalyzeUrl && lv.id === 'deep') {
                      filteredResources.slice(0, 3).forEach((item) => {
                        if (item.isDownloadable && !magicResults[item.url]) {
                          void runMagicProbe(item);
                        }
                      });
                    }
                  }}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                    level === lv.id
                      ? 'bg-primary-container text-primary border border-primary/40'
                      : 'border border-outline-variant/60 text-on-surface-variant hover:bg-surface-container'
                  }`}
                >
                  {isRtl ? lv.ar : lv.en}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {tab === 'resources' && (
            <>
              {loading && (
                <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-10 text-center space-y-2.5">
                  <Loader2 className="w-7 h-7 mx-auto text-primary animate-spin" />
                  <p className="text-sm font-medium">
                    {isRtl ? 'جارٍ تشغيل محركات الاكتشاف والتصنيف...' : 'Running resource & document intelligence engines...'}
                  </p>
                </div>
              )}

              {error && (
                <div className="rounded-2xl border border-error/40 bg-error-container/30 p-4 text-xs text-error flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {!loading && data && doc?.detected && (
                <div className="rounded-2xl border border-primary/35 bg-surface-card p-4 space-y-3 shadow-sm">
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span dir="ltr" className="rounded-full bg-primary-container px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                          UDDRE · {doc.renderingLabel}
                        </span>
                        <span
                          dir="ltr"
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            doc.completeness === 'COMPLETE'
                              ? 'bg-success-container text-success'
                              : doc.completeness === 'PARTIAL'
                                ? 'bg-warning-container text-warning'
                                : 'bg-error-container text-error'
                          }`}
                        >
                          {doc.completeness}
                          {doc.coveragePercent !== null ? ` · ${doc.coveragePercent}%` : ''}
                        </span>
                      </div>
                      <h3 dir="auto" className="text-base font-bold break-words">{doc.title}</h3>
                      <p className="text-xs text-on-surface-variant">
                        {doc.viewerFingerprint} · {isRtl ? 'الصفحات المرصودة:' : 'Observed pages:'}{' '}
                        {formatNum(doc.observedPages, arabicDigits)}
                        {doc.declaredTotalPages ? ` / ${formatNum(doc.declaredTotalPages, arabicDigits)}` : ''} ·{' '}
                        {isRtl ? 'طبقة النص:' : 'Text layer:'}{' '}
                        {doc.textLayerAvailable ? (isRtl ? 'متاحة' : 'Available') : isRtl ? 'غير متاحة' : 'Unavailable'} ·{' '}
                        PDF {isRtl ? 'الأصلي:' : 'Original:'}{' '}
                        {doc.originalPdfDetected ? (isRtl ? 'متوفر' : 'Detected') : isRtl ? 'غير مرصود' : 'Not detected'}
                      </p>
                    </div>
                  </div>

                  {doc.protectionReason && (
                    <div className="rounded-xl border border-warning/40 bg-warning-container/25 px-3 py-2 text-[11px] text-on-surface">
                      <ShieldAlert className="w-3.5 h-3.5 inline me-1 text-warning" />
                      {doc.protectionReason}
                    </div>
                  )}

                  <div className="flex items-center gap-1.5 flex-wrap pt-1">
                    {doc.originalPdfUrl && !doc.isProtectedOrPreviewOnly && (
                      <button
                        type="button"
                        onClick={() => {
                          openAddModal(doc.originalPdfUrl!);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{isRtl ? 'تنزيل PDF الأصلي' : 'Download Original PDF'}</span>
                      </button>
                    )}
                    {doc.textLayerAvailable && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleExportDocument('TXT')}
                          className="inline-flex items-center gap-1 rounded-xl border border-outline-variant bg-surface-container px-2.5 py-1.5 text-xs font-medium hover:border-primary cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>TXT</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportDocument('MARKDOWN')}
                          className="inline-flex items-center gap-1 rounded-xl border border-outline-variant bg-surface-container px-2.5 py-1.5 text-xs font-medium hover:border-primary cursor-pointer"
                        >
                          <FileCode2 className="w-3.5 h-3.5" />
                          <span>MD</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportDocument('HTML')}
                          className="inline-flex items-center gap-1 rounded-xl border border-outline-variant bg-surface-container px-2.5 py-1.5 text-xs font-medium hover:border-primary cursor-pointer"
                        >
                          <Globe className="w-3.5 h-3.5" />
                          <span>HTML</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportDocument('JSON')}
                          className="inline-flex items-center gap-1 rounded-xl border border-outline-variant bg-surface-container px-2.5 py-1.5 text-xs font-medium hover:border-primary cursor-pointer"
                        >
                          <FileJson className="w-3.5 h-3.5" />
                          <span>JSON</span>
                        </button>
                      </>
                    )}
                    <span dir="ltr" className="text-[11px] text-on-surface-variant ms-auto">
                      Canvas: {doc.canvasCount} · SVG: {doc.svgCount} · Fonts: {doc.fontCount}
                    </span>
                  </div>
                </div>
              )}

              {!loading && data && (
                <>
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {CATEGORY_CHIPS.map((chip) => {
                      const levelItems = filterResourcesByLevelAndCategory(data.graph.resources, level, 'all');
                      const count =
                        chip.id === 'all'
                          ? levelItems.length
                          : chip.id === 'technical'
                            ? data.graph.resources.filter((r) => r.isTechnical).length
                            : levelItems.filter((r) => r.category === chip.id).length;
                      if (chip.id !== 'all' && count === 0) return null;
                      return (
                        <button
                          key={chip.id}
                          type="button"
                          onClick={() => setCategory(chip.id)}
                          className={`rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                            category === chip.id
                              ? 'bg-primary text-on-primary'
                              : 'border border-outline-variant bg-surface-card text-on-surface-variant hover:bg-surface-container'
                          }`}
                        >
                          {isRtl ? chip.ar : chip.en} ({formatNum(count, arabicDigits)})
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-2.5">
                    {filteredResources.length === 0 ? (
                      <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-8 text-center text-xs text-on-surface-variant">
                        {isRtl
                          ? 'لا توجد موارد ضمن هذا التصنيف. جرّب مستوى «خبير» لإظهار الأصول التقنية.'
                          : 'No resources in this category. Try Expert level to inspect technical assets.'}
                      </div>
                    ) : (
                      filteredResources.map((item) => {
                        const probed = magicResults[item.url];
                        const displayFormat = probed ? probed.verdict.label : item.formatLabel;
                        const displayConf = probed ? probed.verdict.confidence : item.confidence;
                        const conflicts = probed?.verdict.conflicts ?? item.conflicts;

                        return (
                          <div
                            key={item.id}
                            className="rounded-2xl border border-outline-variant/60 bg-surface-card p-3.5 sm:p-4 space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2 flex-wrap">
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-semibold uppercase">
                                    {displayFormat}
                                  </span>
                                  <span className="rounded-full bg-primary-container/60 text-primary px-2 py-0.5 text-[10px] font-semibold">
                                    {probed ? 'Verified' : item.lifecycle} · {displayConf}%
                                  </span>
                                  {item.sizeBytes ? (
                                    <span className="text-[11px] text-on-surface-variant tabular-nums">
                                      {formatItemBytes(item.sizeBytes, listPrefs.sizeUnits, arabicDigits)}
                                    </span>
                                  ) : null}
                                  {probed && (
                                    <span className="text-[10px] text-success font-medium inline-flex items-center gap-0.5">
                                      <ShieldCheck className="w-3 h-3" />
                                      {probed.bytesInspected} B magic
                                    </span>
                                  )}
                                </div>
                                <div dir="auto" className="text-sm font-semibold break-words">
                                  {item.title}
                                </div>
                                <div dir="ltr" className="text-[11px] text-on-surface-variant truncate">
                                  {item.domain} · {item.mimeType}
                                </div>
                                {conflicts.length > 0 && (
                                  <div className="text-[11px] text-warning flex items-center gap-1 pt-0.5">
                                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                    <span>{conflicts[0]}</span>
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                {item.isDownloadable && !item.isSyntheticFixture && (
                                  <button
                                    type="button"
                                    onClick={() => void runMagicProbe(item)}
                                    disabled={probingUrl === item.url}
                                    className="inline-flex items-center gap-1 rounded-xl border border-outline-variant bg-surface-container px-2.5 py-1.5 text-[11px] font-medium hover:border-primary cursor-pointer"
                                    title={isRtl ? 'فحص التوقيع الثنائي (أول 8 KB)' : 'Verify magic bytes (first 8 KB)'}
                                  >
                                    {probingUrl === item.url ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Cpu className="w-3.5 h-3.5" />
                                    )}
                                    <span>{isRtl ? 'تحقق 8KB' : 'Magic'}</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleCopy(item.id, item.url)}
                                  className="rounded-xl border border-outline-variant p-1.5 hover:bg-surface-container cursor-pointer"
                                  title={isRtl ? 'نسخ الرابط' : 'Copy URL'}
                                >
                                  {copiedId === item.id ? (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-success" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                {item.category !== 'restricted' && (
                                  <button
                                    type="button"
                                    onClick={() => handleQueue(item)}
                                    className="inline-flex items-center gap-1 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary cursor-pointer"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    <span>{isRtl ? 'تنزيل' : 'Queue'}</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              )}
            </>
          )}

          {tab === 'graph' && (
            <div className="space-y-4">
              {!data ? (
                <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-8 text-center text-xs text-on-surface-variant">
                  {isRtl ? 'افتح صفحة ويب عامة ثم شغّل التحليل لعرض رسم الموارد والتشخيص.' : 'Open a public webpage to inspect its Resource Graph & diagnostics.'}
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-3.5">
                      <div className="text-[11px] text-on-surface-variant">{isRtl ? 'العُقد (Nodes)' : 'Graph Nodes'}</div>
                      <div className="text-xl font-bold tabular-nums">{data.graph.nodes.length}</div>
                    </div>
                    <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-3.5">
                      <div className="text-[11px] text-on-surface-variant">{isRtl ? 'العلاقات (Edges)' : 'Relationships'}</div>
                      <div className="text-xl font-bold tabular-nums">{data.graph.edges.length}</div>
                    </div>
                    <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-3.5">
                      <div className="text-[11px] text-on-surface-variant">{isRtl ? 'تقنية مخفية افتراضياً' : 'Hidden Technical'}</div>
                      <div className="text-xl font-bold tabular-nums">{data.graph.diagnostics.hiddenTechnicalCount}</div>
                    </div>
                    <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-3.5">
                      <div className="text-[11px] text-on-surface-variant">{isRtl ? 'المحركات النشطة' : 'Active Engines'}</div>
                      <div className="text-xl font-bold tabular-nums">{data.graph.diagnostics.engineCoverage.length}</div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {data.graph.diagnostics.engineCoverage.map((eng) => (
                        <span key={eng} className="rounded-full bg-primary-container/60 text-primary px-2.5 py-0.5 text-[11px] font-medium">
                          {eng}
                        </span>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={handleExportDiagnostics}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-outline-variant bg-surface-card px-3 py-1.5 text-xs font-medium hover:border-primary cursor-pointer"
                    >
                      <FileJson className="w-3.5 h-3.5" />
                      <span>{isRtl ? 'تصدير التشخيص JSON' : 'Export Diagnostics JSON'}</span>
                    </button>
                  </div>

                  <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-2">
                    <h4 className="text-xs font-bold flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5 text-primary" />
                      <span>{isRtl ? 'خريطة العلاقات الموحدة' : 'Unified Resource Graph Edges'}</span>
                    </h4>
                    <div className="max-h-72 overflow-y-auto space-y-1.5">
                      {data.graph.edges.slice(0, 80).map((e, i) => {
                        const target = data.graph.nodes.find((n) => n.id === e.to);
                        return (
                          <div key={i} className="flex items-center justify-between gap-2 rounded-lg bg-surface-container/60 px-2.5 py-1.5 text-[11px]">
                            <span className="font-mono text-primary shrink-0">{e.relation}</span>
                            <span dir="auto" className="truncate flex-1 text-end">
                              {target?.label || e.to}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {tab === 'reference' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-warning/40 bg-warning-container/25 px-3 py-2 text-xs text-on-surface">
                {isRtl ? (
                  <>
                    هذه عينات مرجعية اصطناعية فقط لعرض حالات التصميم <span dir="ltr">(§8 &amp; §16)</span> ولا تمثل تنزيلات حقيقية.
                  </>
                ) : (
                  'Synthetic reference fixtures only (Directive §8 & §16) — clearly separated from live network discoveries.'
                )}
              </div>

              {/* Mandatory §8 Document Reference Card */}
              <div className="rounded-2xl border border-primary/40 bg-surface-card p-4 space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="rounded-full bg-primary-container px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                    {isRtl ? (
                      <>
                        مرجع مستند <span dir="ltr">(§8)</span>
                      </>
                    ) : (
                      'Document Reference (§8)'
                    )}
                  </span>
                  <span dir="ltr" className="rounded-full bg-warning-container px-2.5 py-0.5 text-[11px] font-semibold text-warning">
                    {refDoc.completeness} · {refDoc.coveragePercent}%
                  </span>
                </div>
                <h3 dir="ltr" className="text-base font-bold text-start">{refDoc.title} — Document detected</h3>
                <p dir="ltr" className="text-xs text-on-surface-variant text-start">
                  Rendering: {refDoc.renderingLabel} · Total declared pages: {refDoc.declaredTotalPages} · Available:{' '}
                  {refDoc.availablePages} · Restricted/unavailable: {refDoc.restrictedPages} · Original PDF: Not detected · Text layer: Available · Page ordering: Verified · Potential authorized exports: PDF / TXT / Images
                </p>
              </div>

              {/* §16 Reference Resources */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {refResources.map((item) => (
                  <div key={item.id} className="rounded-2xl border border-outline-variant/60 bg-surface-card p-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span dir="ltr" className="rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-semibold uppercase">
                        {item.formatLabel}
                      </span>
                      <span dir="ltr" className="text-[10px] text-primary font-semibold">
                        {item.confidence}% · {item.lifecycle}
                      </span>
                    </div>
                    <div dir="ltr" className="text-sm font-semibold text-start">{item.title}</div>
                    <div dir="ltr" className="text-[11px] text-on-surface-variant flex flex-wrap gap-x-2 text-start">
                      {item.duration && <span>{item.duration}</span>}
                      {item.sizeBytes ? <span>{formatItemBytes(item.sizeBytes, listPrefs.sizeUnits, arabicDigits)}</span> : null}
                      {item.resolution && <span>{item.resolution}</span>}
                      {item.bitrate && <span>{item.bitrate}</span>}
                      {item.qualities && <span>{item.qualities.join(' / ')}</span>}
                      {item.groupedSegmentCount && <span>{item.groupedSegmentCount} segments grouped</span>}
                      {item.pageCount && <span>{item.pageCount} pages</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'rtm' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-3">
                  <div className="text-[11px] text-on-surface-variant">{isRtl ? 'الإجمالي' : 'Total'}</div>
                  <div className="text-xl font-bold tabular-nums">{rtmSummary.total}</div>
                </div>
                <div className="rounded-2xl border border-success/40 bg-success-container/25 p-3">
                  <div className="text-[11px] text-success">{isRtl ? 'متحقق' : 'Verified'}</div>
                  <div className="text-xl font-bold tabular-nums text-success">{rtmSummary.verified}</div>
                </div>
                <div className="rounded-2xl border border-primary/40 bg-primary-container/25 p-3">
                  <div className="text-[11px] text-primary">{isRtl ? 'جزئي' : 'Partial'}</div>
                  <div className="text-xl font-bold tabular-nums text-primary">{rtmSummary.partiallyVerified}</div>
                </div>
                <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-3">
                  <div className="text-[11px] text-on-surface-variant">{isRtl ? 'منفذ' : 'Implemented'}</div>
                  <div className="text-xl font-bold tabular-nums">{rtmSummary.implemented}</div>
                </div>
                <div className="rounded-2xl border border-warning/40 bg-warning-container/25 p-3">
                  <div className="text-[11px] text-warning">{isRtl ? 'موقوف/غير مدعوم' : 'Blocked / Unsup.'}</div>
                  <div className="text-xl font-bold tabular-nums text-warning">{rtmSummary.blocked + rtmSummary.unsupported}</div>
                </div>
              </div>

              <div className="space-y-2">
                {INTELLIGENCE_RTM.map((row) => (
                  <div key={row.id} className="rounded-2xl border border-outline-variant/60 bg-surface-card p-3 flex items-start justify-between gap-3 flex-wrap">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[11px] text-on-surface-variant">{row.id}</span>
                        <span className="text-xs font-bold">{row.name}</span>
                        <span className="text-[10px] rounded-full bg-surface-container px-2 py-0.5">{row.runtime}</span>
                      </div>
                      <p dir="ltr" className="text-[11px] text-on-surface-variant text-start">{row.evidence}</p>
                      {row.limitation && <p dir="ltr" className="text-[11px] text-warning text-start">{row.limitation}</p>}
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold shrink-0 ${
                        row.status === 'VERIFIED'
                          ? 'bg-success-container text-success'
                          : row.status === 'PARTIALLY_VERIFIED'
                            ? 'bg-primary-container text-primary'
                            : row.status === 'BLOCKED' || row.status === 'UNSUPPORTED'
                              ? 'bg-warning-container text-warning'
                              : 'bg-surface-container text-on-surface-variant'
                      }`}
                    >
                      {row.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
