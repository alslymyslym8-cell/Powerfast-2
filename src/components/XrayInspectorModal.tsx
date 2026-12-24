import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Bell,
  BellOff,
  BookOpen,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  FileJson,
  FileText,
  Filter,
  Globe,
  HeartPulse,
  Layers,
  Lock,
  Network,
  Pencil,
  Printer,
  RotateCw,
  Rss,
  ScanSearch,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Table2,
  X,
} from 'lucide-react';
import {
  InspectAccessStatus,
  LinkHealthResult,
  ProbeResult,
  WatchIntervalMinutes,
  XrayReport,
  XrayResource,
  XrayResourceCategory,
  XrayTable,
} from '../types/models';
import { SampleBrowserPage } from '../data/seedData';
import { formatNum, isHttpUrl, isStreamUrl } from '../logic/format';
import { downloadAndExportZip, ZipProgress } from '../logic/zipExport';
import { usePowerFast } from '../store/usePowerFastStore';
import { fmt } from '../i18n/strings';
import { FileNameText, formatItemBytes } from './Common';
import { BUILTIN_TRACKER_HOST_COUNT, JS_DOM_COLLECTOR_BOOKMARKLET } from '../logic/trackerHosts';

type XrayTab = 'overview' | 'resources' | 'extract' | 'how' | 'network' | 'privacy' | 'export';
type CategoryFilter = 'ALL' | 'FILE' | 'MEDIA' | 'STREAM' | 'IMAGE' | 'CODE' | 'LINK';

function tableToCsv(table: XrayTable): string {
  const esc = (cell: string) => {
    const str = String(cell ?? '');
    if (/[",\r\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
    return str;
  };
  const lines: string[] = [];
  if (table.headers.length > 0) lines.push(table.headers.map(esc).join(','));
  for (const row of table.rows) lines.push(row.map(esc).join(','));
  return lines.join('\r\n');
}

function categoryMatches(cat: XrayResourceCategory, filter: CategoryFilter): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'FILE') return cat === 'FILE';
  if (filter === 'MEDIA') return cat === 'VIDEO' || cat === 'AUDIO';
  if (filter === 'STREAM') return cat === 'STREAM';
  if (filter === 'IMAGE') return cat === 'IMAGE';
  if (filter === 'CODE') return cat === 'SCRIPT' || cat === 'STYLE' || cat === 'FONT';
  if (filter === 'LINK') return cat === 'LINK';
  return true;
}

function getHost(raw: string): string {
  try {
    return new URL(raw).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function buildSampleXrayReport(sample: SampleBrowserPage, adblockEnabled: boolean): XrayReport {
  const pageHost = getHost(sample.url);
  const resources: XrayResource[] = sample.media.map((m) => {
    const host = getHost(m.url);
    const category: XrayResourceCategory =
      m.kind === 'HLS' || m.kind === 'DASH'
        ? 'STREAM'
        : m.kind === 'VIDEO'
          ? 'VIDEO'
          : m.kind === 'AUDIO'
            ? 'AUDIO'
            : 'FILE';
    return {
      id: `xr-${m.id}`,
      url: m.url,
      fileName: m.fileName,
      category,
      host,
      isThirdParty: Boolean(pageHost && host && host !== pageHost),
      blocked: false,
      mimeType: m.mimeType,
      sourceTag: m.kind === 'DRM' ? 'drm-sample' : 'sample-media',
    };
  });

  sample.network.forEach((n) => {
    if (resources.some((r) => r.url === n.url)) return;
    if (n.url === sample.url) return;
    const host = getHost(n.url);
    const category: XrayResourceCategory =
      n.kind === 'HLS' || n.kind === 'DASH'
        ? 'STREAM'
        : n.kind === 'VIDEO'
          ? 'VIDEO'
          : n.kind === 'AUDIO'
            ? 'AUDIO'
            : n.kind === 'FILE'
              ? 'FILE'
              : n.contentType.includes('javascript')
                ? 'SCRIPT'
                : 'LINK';
    resources.push({
      id: `xn-${n.id}`,
      url: n.url,
      fileName: n.url.split('/').pop() || host || 'resource',
      category,
      host,
      isThirdParty: Boolean(pageHost && host && host !== pageHost),
      blocked: adblockEnabled && n.blocked,
      mimeType: n.contentType,
      sourceTag: n.blocked ? 'network-blocked' : 'network-log',
    });
  });

  const domainMap = new Map<string, { isThirdParty: boolean; isTracker: boolean; count: number; cats: Set<string> }>();
  for (const r of resources) {
    if (!r.host) continue;
    const prev = domainMap.get(r.host) ?? {
      isThirdParty: r.isThirdParty,
      isTracker: r.blocked || r.host.includes('tracker') || r.host.includes('ads.'),
      count: 0,
      cats: new Set<string>(),
    };
    prev.count += 1;
    prev.cats.add(r.category);
    domainMap.set(r.host, prev);
  }

  return {
    scannedAtMillis: Date.now(),
    requestedUrl: sample.url,
    finalUrl: sample.url,
    title: sample.title,
    httpStatus: 200,
    accessStatus: 'PUBLIC',
    statusMessage: 'Built-in preview sample',
    contentType: 'text/html; charset=utf-8',
    contentLength: sample.network[0]?.contentLength ?? null,
    resumable: true,
    canEmbed: true,
    serverHint: 'preview-sample',
    overview: {
      description: sample.title,
      canonicalUrl: sample.url,
      lang: sample.url.includes('arabic') ? 'ar' : 'en',
      charset: 'utf-8',
      wordCount: 420,
      headingCount: 3,
      imageCount: 0,
      linkCount: resources.filter((r) => r.category !== 'SCRIPT').length,
      formCount: 0,
      scriptCount: resources.filter((r) => r.category === 'SCRIPT').length,
      styleCount: 0,
      metaTags: [
        { key: 'title', value: sample.title },
        { key: 'source', value: 'built-in-sample' },
      ],
      headings: [
        { level: 'h1', text: sample.title },
        { level: 'h2', text: 'Detected Media' },
      ],
      forms: [],
    },
    resources,
    howItWorks: {
      technologies: sample.media.some((m) => m.kind === 'HLS' || m.kind === 'DASH') ? ['HLS', 'DASH', 'HTML5 Media'] : ['HTML5 Media'],
      renderMode: 'STATIC_HTML',
      apiEndpoints: [],
      queryParams: [],
      jsonLdTypes: [],
    },
    network: {
      hops: sample.network,
      headers: [
        { name: 'content-type', value: 'text/html; charset=utf-8' },
        { name: 'cache-control', value: 'no-store' },
        { name: 'strict-transport-security', value: 'max-age=31536000' },
      ],
    },
    privacy: {
      https: sample.url.startsWith('https://'),
      hsts: true,
      csp: false,
      frameAncestorsBlocked: false,
      blockedCount: sample.network.filter((n) => n.blocked).length,
      domains: Array.from(domainMap.entries()).map(([host, info]) => ({
        host,
        isThirdParty: info.isThirdParty,
        isTracker: info.isTracker,
        resourceCount: info.count,
        categories: Array.from(info.cats),
      })),
    },
  };
}

function triggerBlobDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
}

function safeDownloadStem(rawUrl: string): string {
  const host = getHost(rawUrl) || 'page';
  return host.replace(/[^a-z0-9.-]+/gi, '_').slice(0, 48);
}

export function XrayInspectorModal({
  open,
  url,
  onClose,
  initialSample = null,
}: {
  open: boolean;
  url: string;
  onClose: () => void;
  initialSample?: SampleBrowserPage | null;
}) {
  const {
    s,
    isRtl,
    arabicDigits,
    listPrefs,
    browserSettings,
    sitePermissions,
    setActiveRoute,
    openAddModal,
    openStreamPicker,
    openInBrowser,
    addBatch,
    probe,
    toggleBlockedHost,
    recordBlockedForUrl,
    xraySnapshots,
    saveXraySnapshot,
    pageWatches,
    addPageWatch,
    removePageWatch,
    showToast,
  } = usePowerFast();

  const [tab, setTab] = useState<XrayTab>('overview');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<XrayReport | null>(null);
  const [diffUrls, setDiffUrls] = useState<{ added: string[]; removed: string[] } | null>(null);

  // Resources tab state
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<CategoryFilter>('ALL');
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [editedNames, setEditedNames] = useState<Record<string, string>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [probeLoading, setProbeLoading] = useState<Record<string, boolean>>({});
  const [probeResults, setProbeResults] = useState<Record<string, ProbeResult>>({});
  const [healthBusy, setHealthBusy] = useState(false);
  const [healthResults, setHealthResults] = useState<Record<string, LinkHealthResult>>({});
  const [scanRenderMode, setScanRenderMode] = useState<'static' | 'js'>('static');

  // Network tab filter
  const [headerQuery, setHeaderQuery] = useState('');

  // Export tab state
  const [batchText, setBatchText] = useState('');
  const [batchTouched, setBatchTouched] = useState(false);

  // ZIP batch export state
  const [zipBusy, setZipBusy] = useState(false);
  const [zipProgress, setZipProgress] = useState<ZipProgress | null>(null);
  const zipAbortRef = useRef<AbortController | null>(null);

  // Page Watcher interval choice
  const [watchInterval, setWatchInterval] = useState<WatchIntervalMinutes>(60);

  const prevSnapshotsRef = useRef<Record<string, XrayReport>>({});
  const xraySnapshotsRef = useRef(xraySnapshots);
  xraySnapshotsRef.current = xraySnapshots;
  const blockedHostsRef = useRef(browserSettings.blockedHosts ?? []);
  blockedHostsRef.current = browserSettings.blockedHosts ?? [];
  const abortRef = useRef<AbortController | null>(null);

  const activeWatch = useMemo(
    () => pageWatches.find((w) => w.url === (report?.finalUrl || url)),
    [pageWatches, report?.finalUrl, url],
  );

  const getSitePerm = useCallback(
    (host: string) => sitePermissions.find((p) => p.site.toLowerCase() === host.toLowerCase()),
    [sitePermissions],
  );

  const runScan = useCallback(
    async (targetUrl: string, isRescan = false) => {
      if (!targetUrl) return;
      if (abortRef.current) {
        abortRef.current.abort();
      }
      setError(null);

      const pageHost = getHost(targetUrl);
      const sitePerm = pageHost ? getSitePerm(pageHost) : undefined;
      const adblockForSite = sitePerm ? sitePerm.adblock : browserSettings.adblockEnabled;

      if (initialSample && initialSample.url === targetUrl) {
        const nextReport = buildSampleXrayReport(initialSample, adblockForSite);
        const prev = prevSnapshotsRef.current[targetUrl];
        if (prev && isRescan) {
          const prevSet = new Set(prev.resources.map((r) => r.url));
          const nextSet = new Set(nextReport.resources.map((r) => r.url));
          setDiffUrls({
            added: Array.from(nextSet).filter((u) => !prevSet.has(u)),
            removed: Array.from(prevSet).filter((u) => !nextSet.has(u)),
          });
        } else {
          setDiffUrls(null);
        }
        prevSnapshotsRef.current[targetUrl] = nextReport;
        setReport(nextReport);
        setLoading(false);
        setSelectedIds({});
        setEditedNames({});
        setEditingId(null);
        setProbeResults({});
        setBatchTouched(false);
        return;
      }

      if (!isHttpUrl(targetUrl)) {
        setReport(null);
        setError(s.addUrlInvalid);
        setLoading(false);
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);

      const blockedHosts = blockedHostsRef.current;

      try {
        const res = await fetch('/api/xray', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: targetUrl,
            adblockEnabled: adblockForSite,
            blockedHosts,
            renderMode: scanRenderMode,
          }),
          signal: controller.signal,
        });
        const data = (await res.json()) as XrayReport & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || `HTTP ${res.status}`);
        }
        const prevInMem = prevSnapshotsRef.current[targetUrl];
        const prevPersisted = xraySnapshotsRef.current[targetUrl] ?? xraySnapshotsRef.current[data.finalUrl];
        const prevUrls = prevInMem
          ? prevInMem.resources.map((r) => r.url)
          : prevPersisted?.resourceUrls ?? null;
        if (prevUrls && (isRescan || Boolean(prevPersisted))) {
          const prevSet = new Set(prevUrls);
          const nextSet = new Set(data.resources.map((r) => r.url));
          const added = Array.from(nextSet).filter((u) => !prevSet.has(u));
          const removed = Array.from(prevSet).filter((u) => !nextSet.has(u));
          if (isRescan || added.length > 0 || removed.length > 0) {
            setDiffUrls({ added, removed });
          } else {
            setDiffUrls(null);
          }
        } else {
          setDiffUrls(null);
        }
        prevSnapshotsRef.current[targetUrl] = data;
        saveXraySnapshot({
          url: data.finalUrl || targetUrl,
          scannedAtMillis: data.scannedAtMillis,
          title: data.title,
          httpStatus: data.httpStatus,
          resourceUrls: data.resources.map((r) => r.url),
        });
        setReport(data);
        setSelectedIds({});
        setEditedNames({});
        setEditingId(null);
        setProbeResults({});
        setHealthResults({});
        setBatchTouched(false);
        if (data.privacy.blockedCount > 0) {
          recordBlockedForUrl(data.finalUrl || targetUrl, data.privacy.blockedCount);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setReport(null);
        setError(err instanceof Error ? err.message : s.inspectErrorTitle);
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setLoading(false);
        }
      }
    },
    [browserSettings.adblockEnabled, getSitePerm, initialSample, recordBlockedForUrl, s.addUrlInvalid, s.inspectErrorTitle, saveXraySnapshot],
  );

  useEffect(() => {
    if (!open || !url) {
      if (abortRef.current) abortRef.current.abort();
      return;
    }
    setTab('overview');
    setSearch('');
    setCatFilter('ALL');
    setHeaderQuery('');
    void runScan(url, false);
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
    // Trigger only when modal opens or url changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, url]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const filteredResources = useMemo(() => {
    if (!report) return [];
    const q = search.trim().toLowerCase();
    return report.resources.filter((r) => {
      if (!categoryMatches(r.category, catFilter)) return false;
      if (!q) return true;
      const customName = editedNames[r.id] ?? '';
      return (
        r.fileName.toLowerCase().includes(q) ||
        customName.toLowerCase().includes(q) ||
        r.url.toLowerCase().includes(q) ||
        r.host.toLowerCase().includes(q) ||
        r.mimeType.toLowerCase().includes(q)
      );
    });
  }, [report, search, catFilter, editedNames]);

  const selectedResources = useMemo(() => {
    if (!report) return [];
    return report.resources.filter((r) => selectedIds[r.id]);
  }, [report, selectedIds]);

  const filteredHeaders = useMemo(() => {
    if (!report) return [];
    const q = headerQuery.trim().toLowerCase();
    if (!q) return report.network.headers;
    return report.network.headers.filter((h) => h.name.toLowerCase().includes(q) || h.value.toLowerCase().includes(q));
  }, [report, headerQuery]);

  // Keep export textarea synchronized with selected or filtered downloadable URLs until user edits manually
  useEffect(() => {
    if (!report || batchTouched) return;
    const source = selectedResources.length > 0 ? selectedResources : filteredResources;
    const urls = Array.from(new Set(source.filter((r) => isHttpUrl(r.url) && !r.blocked).map((r) => r.url)));
    setBatchText(urls.join('\n'));
  }, [report, selectedResources, filteredResources, batchTouched]);

  const copyText = (text: string) => {
    if (!text) return;
    navigator.clipboard?.writeText(text).catch(() => undefined);
    showToast(s.xrayCopied);
  };

  const handleQueueUrls = (urls: string[], fileNamesMap?: Record<string, string>) => {
    const clean = Array.from(new Set(urls.map((u) => u.trim()).filter((u) => isHttpUrl(u))));
    if (clean.length === 0) {
      showToast(s.addUrlInvalid);
      return;
    }
    const result = addBatch(clean, { fileNames: fileNamesMap });
    showToast(
      fmt(
        s.batchResult,
        formatNum(result.added, arabicDigits),
        formatNum(result.duplicatesSkipped, arabicDigits),
        formatNum(result.rejectedLines, arabicDigits),
      ),
      s.navDownloads,
      () => {
        onClose();
        setActiveRoute('downloads');
      },
    );
  };

  const handleZipExport = async (items: Array<{ url: string; fileName?: string }>) => {
    const clean = items.filter((it) => isHttpUrl(it.url));
    if (clean.length === 0) {
      showToast(s.addUrlInvalid);
      return;
    }
    const ctrl = new AbortController();
    zipAbortRef.current = ctrl;
    setZipBusy(true);
    setZipProgress({ done: 0, total: clean.length, bytes: 0, currentName: clean[0].fileName || '' });
    try {
      const archiveName = `powerfast-${safeDownloadStem(report?.finalUrl || url)}.zip`;
      const result = await downloadAndExportZip(clean, archiveName, {
        signal: ctrl.signal,
        onProgress: (p) => setZipProgress(p),
      });
      if (result.failed.length > 0) {
        showToast(fmt(s.zipPartial, result.archiveName, result.addedCount, result.failed.length));
      } else {
        showToast(fmt(s.zipDone, result.archiveName, result.addedCount));
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      showToast(fmt(s.zipFailed, err instanceof Error ? err.message : 'error'));
    } finally {
      setZipBusy(false);
      setZipProgress(null);
      zipAbortRef.current = null;
    }
  };

  const handleAddSingle = (r: XrayResource) => {
    if (!isHttpUrl(r.url)) {
      showToast(s.addUrlInvalid);
      return;
    }
    const sourcePage = report?.finalUrl || url || undefined;
    const customName = editedNames[r.id]?.trim() || undefined;
    if (r.category === 'STREAM' || isStreamUrl(r.url)) {
      onClose();
      openStreamPicker(r.url, sourcePage);
    } else {
      onClose();
      openAddModal(r.url, sourcePage, customName);
    }
  };

  const handleProbeResource = async (r: XrayResource) => {
    if (!isHttpUrl(r.url)) return;
    setProbeLoading((prev) => ({ ...prev, [r.id]: true }));
    try {
      const res = await probe(r.url);
      setProbeResults((prev) => ({ ...prev, [r.id]: res }));
    } finally {
      setProbeLoading((prev) => ({ ...prev, [r.id]: false }));
    }
  };

  const toggleSelectAllVisible = () => {
    const selectable = filteredResources.filter((r) => !r.blocked && isHttpUrl(r.url));
    const allSelected = selectable.length > 0 && selectable.every((r) => selectedIds[r.id]);
    setSelectedIds((prev) => {
      const next = { ...prev };
      for (const r of selectable) {
        if (allSelected) delete next[r.id];
        else next[r.id] = true;
      }
      return next;
    });
  };

  const eligibleHealthUrls = useMemo(
    () => Array.from(new Set(filteredResources.filter((r) => !r.blocked && isHttpUrl(r.url)).map((r) => r.url))),
    [filteredResources],
  );
  const checkedHealthCount = useMemo(
    () => eligibleHealthUrls.filter((u) => Boolean(healthResults[u])).length,
    [eligibleHealthUrls, healthResults],
  );
  const remainingHealthUrls = useMemo(
    () => eligibleHealthUrls.filter((u) => !healthResults[u]),
    [eligibleHealthUrls, healthResults],
  );

  const handleBatchHealthCheck = async (onlyUnchecked = false) => {
    const source = onlyUnchecked && remainingHealthUrls.length > 0 ? remainingHealthUrls : eligibleHealthUrls;
    const urls = source.slice(0, 20);
    if (urls.length === 0) return;
    setHealthBusy(true);
    try {
      const res = await fetch('/api/probe/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ urls }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { results?: LinkHealthResult[] };
      if (Array.isArray(data.results)) {
        const next: Record<string, LinkHealthResult> = {};
        for (const item of data.results) next[item.url] = item;
        setHealthResults((prev) => ({ ...prev, ...next }));
        const dead = data.results.filter((x) => x.verdict === 'DEAD' || x.verdict === 'ERROR').length;
        const left = Math.max(0, eligibleHealthUrls.length - (checkedHealthCount + data.results.filter((x) => !healthResults[x.url]).length));
        showToast(
          isRtl
            ? `تم فحص ${data.results.length} رابط (${dead} معطّل)${left > 0 ? ` — متبقٍ ${left}` : ''}`
            : `Checked ${data.results.length} links (${dead} dead/error)${left > 0 ? ` — ${left} remaining` : ''}`,
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Health check failed');
    } finally {
      setHealthBusy(false);
    }
  };

  const handleToggleHost = (host: string) => {
    if (!host) return;
    const added = toggleBlockedHost(host);
    showToast(`${added ? s.xrayBlockHost : s.xrayAllowHost}: ${host}`);
  };

  const accessBadge = (status: InspectAccessStatus) => {
    switch (status) {
      case 'DIRECT_FILE':
        return { label: s.inspectStatusDirect, cls: 'bg-success-container text-success', Icon: CheckCircle2, note: null };
      case 'PUBLIC':
        return { label: s.inspectStatusPublic, cls: 'bg-primary-container text-primary', Icon: CheckCircle2, note: null };
      case 'CHALLENGE':
        return { label: s.inspectStatusChallenge, cls: 'bg-warning-container text-warning', Icon: ShieldAlert, note: s.inspectChallengeNote };
      case 'AUTH_REQUIRED':
        return { label: s.inspectStatusAuth, cls: 'bg-warning-container text-warning', Icon: Lock, note: s.inspectAuthNote };
      case 'BLOCKED':
        return { label: s.inspectStatusBlocked, cls: 'bg-error-container text-error', Icon: ShieldAlert, note: s.inspectBlockedNote };
      case 'NOT_FOUND':
        return { label: s.inspectStatusNotFound, cls: 'bg-error-container text-error', Icon: AlertTriangle, note: null };
      default:
        return { label: s.inspectStatusError, cls: 'bg-error-container text-error', Icon: AlertTriangle, note: null };
    }
  };

  const renderModeLabel = (mode: XrayReport['howItWorks']['renderMode']) => {
    if (mode === 'STATIC_HTML') return { label: s.xrayRenderStatic, cls: 'bg-success-container text-success' };
    if (mode === 'HYBRID_SSR') return { label: s.xrayRenderHybrid, cls: 'bg-primary-container text-primary' };
    return { label: s.xrayRenderSpa, cls: 'bg-warning-container text-warning' };
  };

  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryFilter, number> = {
      ALL: 0,
      FILE: 0,
      MEDIA: 0,
      STREAM: 0,
      IMAGE: 0,
      CODE: 0,
      LINK: 0,
    };
    if (!report) return counts;
    counts.ALL = report.resources.length;
    for (const r of report.resources) {
      if (categoryMatches(r.category, 'FILE')) counts.FILE += 1;
      if (categoryMatches(r.category, 'MEDIA')) counts.MEDIA += 1;
      if (categoryMatches(r.category, 'STREAM')) counts.STREAM += 1;
      if (categoryMatches(r.category, 'IMAGE')) counts.IMAGE += 1;
      if (categoryMatches(r.category, 'CODE')) counts.CODE += 1;
      if (categoryMatches(r.category, 'LINK')) counts.LINK += 1;
    }
    return counts;
  }, [report]);

  const parsedBatchLines = useMemo(
    () =>
      batchText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => isHttpUrl(l)),
    [batchText],
  );

  if (!open) return null;

  const tabs: Array<{ id: XrayTab; label: string; Icon: React.FC<{ className?: string }> }> = [
    { id: 'overview', label: s.xrayTabOverview, Icon: Layers },
    { id: 'resources', label: `${s.xrayTabResources}${report ? ` (${formatNum(report.resources.length, arabicDigits)})` : ''}`, Icon: Download },
    { id: 'extract', label: isRtl ? 'البيانات والقارئ' : 'Data & Reader', Icon: BookOpen },
    { id: 'how', label: s.xrayTabHow, Icon: Code2 },
    { id: 'network', label: s.xrayTabNetwork, Icon: Network },
    { id: 'privacy', label: s.xrayTabPrivacy, Icon: Shield },
    { id: 'export', label: s.xrayTabExport, Icon: FileJson },
  ];

  const metaBadge = report ? accessBadge(report.accessStatus) : null;
  const MetaIcon = metaBadge?.Icon ?? CheckCircle2;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-5xl h-[92vh] sm:h-[86vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-surface-card text-on-surface border border-outline-variant shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-outline-variant/60 px-4 sm:px-5 py-3.5 shrink-0 bg-surface-card">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <ScanSearch className="w-4.5 h-4.5 text-primary shrink-0" />
              <h2 className="text-base font-bold tracking-tight">{s.xrayTitle}</h2>
              {report && metaBadge && (
                <>
                  <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${metaBadge.cls}`}>
                    <MetaIcon className="w-3 h-3" />
                    <span>{metaBadge.label}</span>
                  </span>
                  <span className="rounded-full border border-outline-variant px-2 py-0.5 text-[11px] font-mono tabular-nums">
                    HTTP {report.httpStatus}
                  </span>
                </>
              )}
              {diffUrls && (diffUrls.added.length > 0 || diffUrls.removed.length > 0) && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-container px-2 py-0.5 text-[11px] font-semibold tabular-nums">
                  <span className="text-success">{fmt(s.xrayAddedCount, formatNum(diffUrls.added.length, arabicDigits))}</span>
                  <span className="text-error">{fmt(s.xrayRemovedCount, formatNum(diffUrls.removed.length, arabicDigits))}</span>
                </span>
              )}
            </div>
            <div dir="ltr" className="text-xs font-mono text-on-surface-variant truncate">{report?.finalUrl || url}</div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
            {report && isHttpUrl(report.finalUrl) && !(initialSample && initialSample.url === url) && (
              activeWatch ? (
                <button
                  type="button"
                  onClick={() => removePageWatch(activeWatch.id)}
                  className="inline-flex items-center gap-1 rounded-xl border border-success/40 bg-success-container/40 px-2.5 py-1.5 text-[11px] font-semibold text-success cursor-pointer"
                  title={s.watchRemoveBtn}
                >
                  <BellOff className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">{s.watchWatching}</span>
                </button>
              ) : (
                <div className="hidden sm:inline-flex items-center rounded-xl border border-outline-variant bg-surface-container overflow-hidden">
                  <select
                    value={watchInterval}
                    onChange={(e) => setWatchInterval(Number(e.target.value) as WatchIntervalMinutes)}
                    className="bg-transparent px-2 py-1 text-[11px] outline-none cursor-pointer"
                  >
                    <option value={15}>{s.watchInterval15}</option>
                    <option value={60}>{s.watchInterval60}</option>
                    <option value={360}>{s.watchInterval360}</option>
                    <option value={1440}>{s.watchInterval1440}</option>
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      addPageWatch(
                        report.finalUrl,
                        report.title,
                        watchInterval,
                        report.resources.map((r) => r.url),
                      )
                    }
                    className="inline-flex items-center gap-1 border-s border-outline-variant bg-primary-container/50 px-2.5 py-1.5 text-[11px] font-semibold text-primary hover:bg-primary-container cursor-pointer"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    <span>{s.watchAddBtn}</span>
                  </button>
                </div>
              )
            )}
            <div className="hidden sm:flex items-center rounded-xl border border-outline-variant bg-surface-container overflow-hidden text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setScanRenderMode('static')}
                className={`px-2 py-1.5 cursor-pointer ${scanRenderMode === 'static' ? 'bg-primary text-on-primary' : 'text-on-surface-variant'}`}
              >
                {isRtl ? 'ثابت' : 'Static'}
              </button>
              <button
                type="button"
                onClick={() => setScanRenderMode('js')}
                className={`px-2 py-1.5 cursor-pointer ${scanRenderMode === 'js' ? 'bg-primary text-on-primary' : 'text-on-surface-variant'}`}
              >
                JS
              </button>
            </div>
            <button
              type="button"
              onClick={() => copyText(JS_DOM_COLLECTOR_BOOKMARKLET)}
              title={isRtl ? 'نسخ أداة جمع روابط JavaScript (Bookmarklet)' : 'Copy JS DOM Collector Bookmarklet'}
              className="hidden md:inline-flex items-center gap-1 rounded-xl border border-outline-variant bg-surface-container px-2.5 py-1.5 text-[11px] font-medium hover:bg-surface-container-high cursor-pointer"
            >
              {isRtl ? 'أداة JS' : 'JS Collector'}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void runScan(url, true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-outline-variant bg-surface-container px-3 py-1.5 text-xs font-medium hover:bg-surface-container-high disabled:opacity-50 cursor-pointer"
            >
              <RotateCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{s.inspectRescan}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-1.5 text-on-surface-variant hover:bg-surface-container hover:text-on-surface cursor-pointer"
              aria-label={s.actionClose}
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>
        </div>

        {/* 6-Tab Strip */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-outline-variant/60 bg-surface-container/40 px-3 sm:px-5 py-2 shrink-0">
          {tabs.map((t) => {
            const TabIcon = t.Icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                  active
                    ? 'bg-primary text-on-primary shadow-sm'
                    : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
                }`}
              >
                <TabIcon className="w-3.5 h-3.5 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {loading ? (
            <div className="py-16 text-center space-y-3">
              <RotateCw className="w-8 h-8 mx-auto text-primary animate-spin" />
              <div className="text-sm font-medium">{s.xrayScanning}</div>
              <div dir="ltr" className="text-xs font-mono text-on-surface-variant break-all max-w-xl mx-auto">{url}</div>
            </div>
          ) : error ? (
            <div className="max-w-lg mx-auto py-10 text-center space-y-3 rounded-2xl border border-outline-variant/60 bg-surface-container/40 p-6">
              <AlertTriangle className="w-8 h-8 mx-auto text-warning" />
              <div className="text-sm font-semibold">{s.inspectErrorTitle}</div>
              <div className="text-xs text-error leading-relaxed">{error}</div>
              <div className="flex justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => void runScan(url, true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-medium text-on-primary cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>{s.inspectRescan}</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-outline-variant px-4 py-2 text-xs font-medium cursor-pointer"
                >
                  {s.actionClose}
                </button>
              </div>
            </div>
          ) : report ? (
            <>
              {/* TAB 1: OVERVIEW */}
              {tab === 'overview' && (
                <div className="space-y-5">
                  {metaBadge?.note && (
                    <div className="rounded-2xl border border-warning/40 bg-warning-container/40 p-3.5 text-xs leading-relaxed text-on-surface flex items-start gap-2.5">
                      <ShieldAlert className="w-4 h-4 text-warning shrink-0 mt-0.5" />
                      <span>{metaBadge.note}</span>
                    </div>
                  )}

                  {/* KPI Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                    {[
                      { label: s.xrayWords, value: report.overview.wordCount },
                      { label: s.xrayHeadings, value: report.overview.headingCount },
                      { label: s.xrayLinks, value: report.overview.linkCount },
                      { label: s.xrayImages, value: report.overview.imageCount },
                      { label: s.xrayForms, value: report.overview.formCount },
                      { label: s.xrayScripts, value: report.overview.scriptCount },
                    ].map((kpi) => (
                      <div key={kpi.label} className="rounded-2xl border border-outline-variant/60 bg-surface-container/40 p-3 text-center">
                        <div className="text-xl font-bold tabular-nums text-on-surface">{formatNum(kpi.value, arabicDigits)}</div>
                        <div className="text-[11px] text-on-surface-variant mt-0.5">{kpi.label}</div>
                      </div>
                    ))}
                  </div>

                  {/* Page Metadata Summary */}
                  <div className="rounded-2xl border border-outline-variant/60 bg-surface-container/30 p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <h3 className="text-sm font-bold break-words">{report.title}</h3>
                        {report.overview.description && (
                          <p className="text-xs text-on-surface-variant leading-relaxed">{report.overview.description}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText(report.finalUrl)}
                        className="rounded-lg border border-outline-variant bg-surface-card p-1.5 hover:bg-surface-container cursor-pointer shrink-0"
                        title={s.actionCopyLink}
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-on-surface-variant tabular-nums pt-2 border-t border-outline-variant/40">
                      <span>{report.contentType}</span>
                      {report.contentLength != null && (
                        <span>{formatItemBytes(report.contentLength, listPrefs.sizeUnits, arabicDigits)}</span>
                      )}
                      <span>{report.resumable ? s.rowResumable : s.rowNotResumable}</span>
                      <span>{report.canEmbed ? s.inspectIframeAllowed : s.inspectIframeBlocked}</span>
                      {report.overview.lang && <span>lang: {report.overview.lang}</span>}
                      {report.overview.charset && <span>charset: {report.overview.charset}</span>}
                      {report.serverHint && <span dir="ltr" className="font-mono">{report.serverHint}</span>}
                    </div>
                    {report.overview.canonicalUrl && (
                      <button
                        type="button"
                        onClick={() => copyText(report.overview.canonicalUrl || '')}
                        className="inline-flex items-center gap-1.5 text-[11px] font-mono text-primary hover:underline cursor-pointer max-w-full"
                      >
                        <span className="truncate" dir="ltr">canonical: {report.overview.canonicalUrl}</span>
                        <Copy className="w-3 h-3 shrink-0" />
                      </button>
                    )}
                  </div>

                  {/* Headings & Meta Tags side by side */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="rounded-2xl border border-outline-variant/60 bg-surface-card overflow-hidden">
                      <div className="px-4 py-2.5 border-b border-outline-variant/60 bg-surface-container/40 text-xs font-semibold">
                        {s.xrayHeadings} ({formatNum(report.overview.headings.length, arabicDigits)})
                      </div>
                      <div className="divide-y divide-outline-variant/40 max-h-64 overflow-y-auto">
                        {report.overview.headings.length === 0 ? (
                          <div className="p-4 text-xs text-on-surface-variant">{s.xrayNoResults}</div>
                        ) : (
                          report.overview.headings.map((h, i) => (
                            <button
                              key={`${h.level}-${i}`}
                              type="button"
                              onClick={() => copyText(h.text)}
                              className="w-full flex items-start gap-2.5 px-4 py-2 text-start text-xs hover:bg-surface-container/60 cursor-pointer"
                            >
                              <span dir="ltr" className="rounded bg-primary-container px-1.5 py-0.5 text-[10px] font-bold uppercase text-primary shrink-0">
                                {h.level}
                              </span>
                              <span className="flex-1 break-words">{h.text}</span>
                            </button>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="rounded-2xl border border-outline-variant/60 bg-surface-card overflow-hidden">
                      <div className="px-4 py-2.5 border-b border-outline-variant/60 bg-surface-container/40 text-xs font-semibold">
                        {s.xrayMetaTags} ({formatNum(report.overview.metaTags.length, arabicDigits)})
                      </div>
                      <div className="divide-y divide-outline-variant/40 max-h-64 overflow-y-auto">
                        {report.overview.metaTags.length === 0 ? (
                          <div className="p-4 text-xs text-on-surface-variant">{s.xrayNoResults}</div>
                        ) : (
                          report.overview.metaTags.map((m, i) => (
                            <button
                              key={`${m.key}-${i}`}
                              type="button"
                              onClick={() => copyText(m.value)}
                              className="w-full flex flex-col gap-0.5 px-4 py-2 text-start text-xs hover:bg-surface-container/60 cursor-pointer"
                            >
                              <span dir="ltr" className="font-mono text-[11px] font-semibold text-primary break-all">{m.key}</span>
                              <span className="text-on-surface-variant break-words">{m.value}</span>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Forms */}
                  {report.overview.forms.length > 0 && (
                    <div className="rounded-2xl border border-outline-variant/60 bg-surface-card overflow-hidden">
                      <div className="px-4 py-2.5 border-b border-outline-variant/60 bg-surface-container/40 text-xs font-semibold">
                        {s.xrayForms} ({formatNum(report.overview.forms.length, arabicDigits)})
                      </div>
                      <div className="divide-y divide-outline-variant/40">
                        {report.overview.forms.map((f, idx) => (
                          <div key={`${f.action}-${idx}`} className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs">
                            <span dir="ltr" className="font-mono truncate">{f.method.toUpperCase()} {f.action || '(self)'}</span>
                            <span className="text-on-surface-variant tabular-nums shrink-0">{formatNum(f.inputCount, arabicDigits)} inputs</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: RESOURCES */}
              {tab === 'resources' && (
                <div className="space-y-3.5">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="flex flex-1 items-center gap-2 rounded-xl border border-outline-variant bg-surface-container/60 px-3 py-2">
                      <Search className="w-4 h-4 text-on-surface-variant shrink-0" />
                      <input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder={s.xrayFilterPlaceholder}
                        className="flex-1 bg-transparent text-xs outline-none"
                      />
                      {search && (
                        <button type="button" onClick={() => setSearch('')} className="text-on-surface-variant hover:text-on-surface cursor-pointer">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={healthBusy || eligibleHealthUrls.length === 0}
                      onClick={() => { void handleBatchHealthCheck(remainingHealthUrls.length > 0 && checkedHealthCount > 0); }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-primary/40 bg-primary-container/40 px-3 py-2 text-xs font-medium text-primary hover:bg-primary-container disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      <HeartPulse className={`w-3.5 h-3.5 ${healthBusy ? 'animate-pulse' : ''}`} />
                      <span>
                        {healthBusy
                          ? (isRtl ? 'جاري الفحص…' : 'Checking…')
                          : remainingHealthUrls.length > 0 && checkedHealthCount > 0
                            ? (isRtl ? `فحص الـ ${Math.min(20, remainingHealthUrls.length)} التالية` : `Check next ${Math.min(20, remainingHealthUrls.length)}`)
                            : (isRtl ? 'فحص صحة الروابط' : 'Check Health')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={toggleSelectAllVisible}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-outline-variant bg-surface-card px-3 py-2 text-xs font-medium hover:bg-surface-container cursor-pointer shrink-0"
                    >
                      <Filter className="w-3.5 h-3.5" />
                      <span>{s.actionSelectAll} ({formatNum(filteredResources.filter((r) => !r.blocked && isHttpUrl(r.url)).length, arabicDigits)})</span>
                    </button>
                  </div>
                  {(report?.jsRenderNote || (eligibleHealthUrls.length > 20 && remainingHealthUrls.length > 0)) && (
                    <div className="space-y-1.5">
                      {report?.jsRenderNote && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/40 bg-warning-container/40 px-3 py-2 text-[11px] text-on-surface">
                          <span>{report.jsRenderNote}</span>
                          <button
                            type="button"
                            onClick={() => copyText(JS_DOM_COLLECTOR_BOOKMARKLET)}
                            className="rounded-lg border border-outline-variant bg-surface-card px-2 py-1 font-semibold hover:bg-surface-container cursor-pointer shrink-0"
                          >
                            {isRtl ? 'نسخ أداة JS' : 'Copy JS Bookmarklet'}
                          </button>
                        </div>
                      )}
                      {eligibleHealthUrls.length > 0 && (checkedHealthCount > 0 || eligibleHealthUrls.length > 20) && (
                        <div className="rounded-xl border border-outline-variant bg-surface-container-low px-3 py-1.5 text-[11px] text-on-surface-variant">
                          {isRtl
                            ? `تم فحص ${checkedHealthCount} من أصل ${eligibleHealthUrls.length} رابط${remainingHealthUrls.length > 0 ? ` — متبقٍ ${remainingHealthUrls.length} غير مفحوص (يُفحص 20 في كل دفعة).` : ' — اكتمل الفحص.'} • قائمة الحظر المدمجة: ${BUILTIN_TRACKER_HOST_COUNT} نطاقاً.`
                            : `Checked ${checkedHealthCount} of ${eligibleHealthUrls.length} links${remainingHealthUrls.length > 0 ? ` — ${remainingHealthUrls.length} unchecked (max 20 per batch).` : ' — complete.'} • Built-in tracker list: ${BUILTIN_TRACKER_HOST_COUNT} domains.`}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Category Filter Chips */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {(
                      [
                        { id: 'ALL', label: s.xrayCatAll },
                        { id: 'FILE', label: s.xrayCatFiles },
                        { id: 'MEDIA', label: s.xrayCatMedia },
                        { id: 'STREAM', label: s.xrayCatStreams },
                        { id: 'IMAGE', label: s.xrayCatImages },
                        { id: 'CODE', label: s.xrayCatCode },
                        { id: 'LINK', label: s.xrayCatLinks },
                      ] as Array<{ id: CategoryFilter; label: string }>
                    ).map((c) => {
                      const active = catFilter === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setCatFilter(c.id)}
                          className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold whitespace-nowrap cursor-pointer border shrink-0 ${
                            active
                              ? 'border-primary bg-primary-container text-primary'
                              : 'border-outline-variant bg-surface-card text-on-surface-variant hover:bg-surface-container'
                          }`}
                        >
                          <span>{c.label}</span>
                          <span className="tabular-nums opacity-80">{formatNum(categoryCounts[c.id], arabicDigits)}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Resource list */}
                  <div className="space-y-2">
                    {filteredResources.length === 0 ? (
                      <div className="py-10 text-center text-xs text-on-surface-variant rounded-2xl border border-outline-variant/60 bg-surface-container/30">
                        {s.xrayNoResults}
                      </div>
                    ) : (
                      filteredResources.map((r) => {
                        const checked = Boolean(selectedIds[r.id]);
                        const displayName = editedNames[r.id] ?? r.fileName;
                        const probed = probeResults[r.id];
                        const probing = Boolean(probeLoading[r.id]);
                        const isEditing = editingId === r.id;
                        return (
                          <div
                            key={r.id}
                            className={`rounded-2xl border p-3.5 transition-colors space-y-2 ${
                              checked
                                ? 'border-primary bg-primary-container/15'
                                : 'border-outline-variant/60 bg-surface-card'
                            }`}
                          >
                            <div className="flex items-start gap-2.5">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) =>
                                  setSelectedIds((prev) => {
                                    const next = { ...prev };
                                    if (e.target.checked) next[r.id] = true;
                                    else delete next[r.id];
                                    return next;
                                  })
                                }
                                className="mt-1 accent-primary cursor-pointer shrink-0"
                              />
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <FileText className="w-3.5 h-3.5 text-primary shrink-0" />
                                  {isEditing ? (
                                    <div className="flex items-center gap-1.5 flex-1 min-w-[160px]">
                                      <input
                                        value={displayName}
                                        onChange={(e) => setEditedNames((prev) => ({ ...prev, [r.id]: e.target.value }))}
                                        className="flex-1 rounded-lg border border-primary bg-surface-card px-2 py-0.5 text-xs outline-none"
                                        autoFocus
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter' || e.key === 'Escape') setEditingId(null);
                                        }}
                                      />
                                      <button
                                        type="button"
                                        onClick={() => setEditingId(null)}
                                        className="rounded-lg bg-primary px-2 py-0.5 text-on-primary cursor-pointer"
                                      >
                                        <Check className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  ) : (
                                    <span className="text-xs font-semibold break-all">
                                      <FileNameText name={displayName} />
                                    </span>
                                  )}
                                  <span className="rounded-full bg-primary-container px-2 py-0.5 text-[10px] font-semibold text-primary">
                                    {r.category}
                                  </span>
                                  {r.blocked && (
                                    <span className="rounded-full bg-error-container px-2 py-0.5 text-[10px] font-semibold text-error">
                                      BLOCKED
                                    </span>
                                  )}
                                  {r.isThirdParty && (
                                    <span className="rounded-full border border-outline-variant px-2 py-0.5 text-[10px] text-on-surface-variant">
                                      {s.xrayThirdParty}
                                    </span>
                                  )}
                                </div>
                                <div dir="ltr" className="text-[11px] font-mono text-on-surface-variant break-all">{r.url}</div>
                                <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-on-surface-variant tabular-nums">
                                  <span>{r.host}</span>
                                  <span>{r.mimeType}</span>
                                  <span className="font-mono">{r.sourceTag}</span>
                                </div>
                                {healthResults[r.url] && (() => {
                                  const h = healthResults[r.url];
                                  const cls =
                                    h.verdict === 'OK'
                                      ? 'bg-success-container text-on-success-container'
                                      : h.verdict === 'REDIRECT' || h.verdict === 'EXPIRING'
                                        ? 'bg-warning-container text-on-warning-container'
                                        : 'bg-error-container text-on-error-container';
                                  return (
                                    <div className={`inline-flex flex-wrap items-center gap-2 rounded-lg px-2.5 py-1 text-[11px] font-medium tabular-nums ${cls}`}>
                                      <span>{h.verdict} · HTTP {h.status || '—'} · {h.elapsedMillis}ms</span>
                                      {h.totalBytes != null && <span>{formatItemBytes(h.totalBytes, listPrefs.sizeUnits, arabicDigits)}</span>}
                                      {h.expiringHint && <span>({h.expiringHint})</span>}
                                      {h.redirected && <span>→ {getHost(h.finalUrl)}</span>}
                                    </div>
                                  );
                                })()}
                                {probed && (
                                  <div
                                    className={`rounded-lg px-2.5 py-1 text-[11px] tabular-nums ${
                                      probed.error || probed.blockedReason
                                        ? 'bg-error-container/50 text-error'
                                        : 'bg-success-container/50 text-success'
                                    }`}
                                  >
                                    {probed.error || probed.blockedReason
                                      ? probed.error || probed.blockedReason
                                      : `${probed.mimeType ?? 'unknown'} · ${
                                          probed.totalBytes != null
                                            ? formatItemBytes(probed.totalBytes, listPrefs.sizeUnits, arabicDigits)
                                            : s.rowUnknownSize
                                        } · ${probed.resumable ? s.rowResumable : s.rowNotResumable}`}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1 border-t border-outline-variant/40">
                              <button
                                type="button"
                                onClick={() => setEditingId(isEditing ? null : r.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-outline-variant px-2.5 py-1 text-[11px] font-medium hover:bg-surface-container cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>{s.xrayEditName}</span>
                              </button>
                              <button
                                type="button"
                                disabled={probing || !isHttpUrl(r.url)}
                                onClick={() => void handleProbeResource(r)}
                                className="inline-flex items-center gap-1 rounded-lg border border-outline-variant px-2.5 py-1 text-[11px] font-medium hover:bg-surface-container disabled:opacity-50 cursor-pointer"
                              >
                                {probing ? <RotateCw className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                                <span>{s.xrayProbeBtn}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => copyText(r.url)}
                                className="inline-flex items-center gap-1 rounded-lg border border-outline-variant px-2.5 py-1 text-[11px] font-medium hover:bg-surface-container cursor-pointer"
                              >
                                <Copy className="w-3 h-3" />
                                <span>{s.actionCopyLink}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleAddSingle(r)}
                                className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-[11px] font-medium text-on-primary cursor-pointer"
                              >
                                <Download className="w-3 h-3" />
                                <span>{s.actionAddDownload}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: HOW IT WORKS */}
              {tab === 'how' && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-outline-variant/60 bg-surface-container/30 p-4 space-y-2.5">
                    <div className="text-xs font-semibold text-on-surface-variant">{s.xrayRenderMode}</div>
                    {(() => {
                      const modeMeta = renderModeLabel(report.howItWorks.renderMode);
                      return (
                        <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${modeMeta.cls}`}>
                          <Code2 className="w-3.5 h-3.5" />
                          <span>{modeMeta.label}</span>
                        </span>
                      );
                    })()}
                  </div>

                  <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-2.5">
                    <div className="text-xs font-semibold">{s.xrayTechStack}</div>
                    {report.howItWorks.technologies.length === 0 ? (
                      <div className="text-xs text-on-surface-variant">{s.xrayNoResults}</div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {report.howItWorks.technologies.map((tech) => (
                          <span key={tech} className="rounded-xl border border-primary/30 bg-primary-container/40 px-3 py-1 text-xs font-semibold text-primary">
                            {tech}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="rounded-2xl border border-outline-variant/60 bg-surface-card overflow-hidden">
                      <div className="px-4 py-2.5 border-b border-outline-variant/60 bg-surface-container/40 text-xs font-semibold">
                        {s.xrayApiEndpoints} ({formatNum(report.howItWorks.apiEndpoints.length, arabicDigits)})
                      </div>
                      <div className="divide-y divide-outline-variant/40 max-h-60 overflow-y-auto">
                        {report.howItWorks.apiEndpoints.length === 0 ? (
                          <div className="p-4 text-xs text-on-surface-variant">{s.xrayNoResults}</div>
                        ) : (
                          report.howItWorks.apiEndpoints.map((ep) => (
                            <button
                              key={ep}
                              type="button"
                              onClick={() => copyText(ep)}
                              className="w-full flex items-center justify-between gap-2 px-4 py-2 text-xs hover:bg-surface-container/60 cursor-pointer"
                            >
                              <span dir="ltr" className="font-mono truncate">{ep}</span>
                              <Copy className="w-3.5 h-3.5 text-on-surface-variant shrink-0" />
                            </button>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="rounded-2xl border border-outline-variant/60 bg-surface-card overflow-hidden">
                      <div className="px-4 py-2.5 border-b border-outline-variant/60 bg-surface-container/40 text-xs font-semibold">
                        {s.xrayQueryParams} ({formatNum(report.howItWorks.queryParams.length, arabicDigits)})
                      </div>
                      <div className="divide-y divide-outline-variant/40 max-h-60 overflow-y-auto">
                        {report.howItWorks.queryParams.length === 0 ? (
                          <div className="p-4 text-xs text-on-surface-variant">{s.xrayNoResults}</div>
                        ) : (
                          report.howItWorks.queryParams.map((qp, idx) => (
                            <div key={`${qp.key}-${idx}`} className="flex items-center justify-between gap-2 px-4 py-2 text-xs">
                              <span dir="ltr" className="font-mono font-semibold text-primary">{qp.key}</span>
                              <span dir="ltr" className="font-mono text-on-surface-variant truncate">
                                {qp.masked ? `${qp.value} (masked)` : qp.value}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>

                  {report.howItWorks.jsonLdTypes.length > 0 && (
                    <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-2">
                      <div className="text-xs font-semibold">{s.xrayJsonLd}</div>
                      <div className="flex flex-wrap gap-1.5">
                        {report.howItWorks.jsonLdTypes.map((t) => (
                          <span key={t} dir="ltr" className="rounded-lg border border-outline-variant bg-surface-container px-2.5 py-1 text-xs font-mono">
                            {t}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: NETWORK & HEADERS */}
              {tab === 'network' && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-outline-variant/60 bg-surface-card overflow-hidden">
                    <div className="px-4 py-2.5 border-b border-outline-variant/60 bg-surface-container/40 text-xs font-semibold">
                      {s.xrayRedirectChain} ({formatNum(report.network.hops.length, arabicDigits)})
                    </div>
                    <div className="divide-y divide-outline-variant/40">
                      {report.network.hops.length === 0 ? (
                        <div className="p-4 text-xs text-on-surface-variant">{s.xrayNoResults}</div>
                      ) : (
                        report.network.hops.map((hop, idx) => (
                          <div key={hop.id} className="flex items-start justify-between gap-3 px-4 py-3 text-xs">
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="rounded-full bg-surface-container px-2 py-0.5 font-mono font-bold tabular-nums">
                                  #{formatNum(idx + 1, arabicDigits)}
                                </span>
                                <span className={`rounded-full px-2 py-0.5 font-mono font-semibold tabular-nums ${
                                  hop.blocked
                                    ? 'bg-error-container text-error'
                                    : hop.status >= 400
                                      ? 'bg-error-container text-error'
                                      : hop.status >= 300
                                        ? 'bg-warning-container text-warning'
                                        : 'bg-success-container text-success'
                                }`}>
                                  {hop.blocked ? 'BLOCKED' : `HTTP ${hop.status}`}
                                </span>
                                <span className="font-mono text-on-surface-variant">{hop.method}</span>
                                <span className="text-on-surface-variant tabular-nums">{hop.elapsedMillis}ms</span>
                              </div>
                              <div dir="ltr" className="font-mono break-all text-on-surface">{hop.url}</div>
                              <div className="text-[11px] text-on-surface-variant tabular-nums">
                                {hop.contentType}
                                {hop.contentLength != null ? ` · ${formatItemBytes(hop.contentLength, listPrefs.sizeUnits, arabicDigits)}` : ''}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => copyText(hop.url)}
                              className="p-1.5 rounded-lg hover:bg-surface-container cursor-pointer shrink-0"
                            >
                              <Copy className="w-3.5 h-3.5 text-on-surface-variant" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-outline-variant/60 bg-surface-card overflow-hidden">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-2.5 border-b border-outline-variant/60 bg-surface-container/40">
                      <span className="text-xs font-semibold">
                        {s.xrayResponseHeaders} ({formatNum(filteredHeaders.length, arabicDigits)})
                      </span>
                      <div className="flex items-center gap-1.5 rounded-lg border border-outline-variant bg-surface-card px-2.5 py-1">
                        <Search className="w-3.5 h-3.5 text-on-surface-variant" />
                        <input
                          value={headerQuery}
                          onChange={(e) => setHeaderQuery(e.target.value)}
                          placeholder={s.xrayFilterPlaceholder}
                          className="bg-transparent text-xs outline-none w-40"
                        />
                      </div>
                    </div>
                    <div className="divide-y divide-outline-variant/40 max-h-72 overflow-y-auto">
                      {filteredHeaders.length === 0 ? (
                        <div className="p-4 text-xs text-on-surface-variant">{s.xrayNoResults}</div>
                      ) : (
                        filteredHeaders.map((h) => (
                          <button
                            key={h.name}
                            type="button"
                            onClick={() => copyText(`${h.name}: ${h.value}`)}
                            className="w-full flex flex-col sm:flex-row sm:items-start gap-1 sm:gap-4 px-4 py-2 text-start text-xs hover:bg-surface-container/60 cursor-pointer"
                          >
                            <span dir="ltr" className="font-mono font-semibold text-primary sm:w-52 shrink-0 break-all">{h.name}</span>
                            <span dir="ltr" className="font-mono text-on-surface-variant flex-1 break-all">{h.value}</span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 5: PRIVACY & DOMAINS */}
              {tab === 'privacy' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {[
                      { label: 'HTTPS', ok: report.privacy.https },
                      { label: 'HSTS', ok: report.privacy.hsts },
                      { label: 'CSP', ok: report.privacy.csp },
                      { label: 'iframe', ok: !report.privacy.frameAncestorsBlocked, customText: report.privacy.frameAncestorsBlocked ? s.inspectIframeBlocked : s.inspectIframeAllowed },
                    ].map((tile) => (
                      <div
                        key={tile.label}
                        className={`rounded-2xl border p-3 flex flex-col gap-1 ${
                          tile.ok ? 'border-success/40 bg-success-container/30' : 'border-warning/40 bg-warning-container/30'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span dir="ltr" className="text-xs font-bold font-mono">{tile.label}</span>
                          {tile.ok ? <ShieldCheck className="w-4 h-4 text-success" /> : <ShieldAlert className="w-4 h-4 text-warning" />}
                        </div>
                        <span className="text-[11px] text-on-surface-variant">
                          {tile.customText ?? (tile.ok ? s.valueYes : s.valueNo)}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-2xl border border-outline-variant/60 bg-surface-card overflow-hidden">
                    <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-outline-variant/60 bg-surface-container/40">
                      <span className="text-xs font-semibold">
                        {s.xrayDomainsMap} ({formatNum(report.privacy.domains.length, arabicDigits)})
                      </span>
                      <span className="text-[11px] text-on-surface-variant tabular-nums">
                        {fmt(s.browserBlockedTotal, formatNum(report.privacy.blockedCount, arabicDigits))}
                      </span>
                    </div>
                    <div className="divide-y divide-outline-variant/40">
                      {report.privacy.domains.length === 0 ? (
                        <div className="p-4 text-xs text-on-surface-variant">{s.xrayNoResults}</div>
                      ) : (
                        report.privacy.domains.map((d) => {
                          const cleanHost = d.host.toLowerCase().replace(/^www\./, '');
                          const isBlocked = (browserSettings.blockedHosts ?? []).includes(cleanHost);
                          return (
                            <div key={d.host} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                              <div className="min-w-0 space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <Globe className="w-3.5 h-3.5 text-primary shrink-0" />
                                  <span dir="ltr" className="font-mono font-semibold break-all">{d.host}</span>
                                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                    isBlocked
                                      ? 'bg-error-container text-on-error-container'
                                      : d.isTracker
                                        ? 'bg-error-container/70 text-error'
                                        : d.isThirdParty
                                          ? 'bg-warning-container text-on-warning-container'
                                          : 'bg-primary-container text-primary'
                                  }`}>
                                    {isBlocked ? (isRtl ? 'محظور' : 'BLOCKED') : d.isTracker ? s.xrayTracker : d.isThirdParty ? s.xrayThirdParty : s.xrayFirstParty}
                                  </span>
                                </div>
                                <div className="text-[11px] text-on-surface-variant tabular-nums">
                                  {formatNum(d.resourceCount, arabicDigits)} · {d.categories.join(', ')}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleToggleHost(d.host)}
                                className={`shrink-0 rounded-xl px-3 py-1.5 text-[11px] font-semibold cursor-pointer border ${
                                  isBlocked
                                    ? 'border-success/50 bg-success-container/40 text-success'
                                    : 'border-error/40 bg-error-container/30 text-error'
                                }`}
                              >
                                {isBlocked ? s.xrayAllowHost : s.xrayBlockHost}
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: DATA, FEEDS, DISCOVERY & READER */}
              {tab === 'extract' && (
                <div className="space-y-4">
                  {/* Structured HTML Tables */}
                  <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold flex items-center gap-1.5 text-primary">
                        <Table2 className="w-4 h-4" />
                        <span>{isRtl ? `الجداول المستخرجة (${report.tables?.length ?? 0})` : `Extracted HTML Tables (${report.tables?.length ?? 0})`}</span>
                      </h3>
                    </div>
                    {!report.tables || report.tables.length === 0 ? (
                      <p className="text-xs text-on-surface-variant">{isRtl ? 'لا توجد جداول بيانات في HTML لهذه الصفحة.' : 'No HTML data tables were found on this page.'}</p>
                    ) : (
                      <div className="space-y-3">
                        {report.tables.map((tbl) => (
                          <div key={tbl.id} className="rounded-xl border border-outline-variant/60 overflow-hidden">
                            <div className="flex items-center justify-between gap-2 px-3 py-2 bg-surface-container/60 border-b border-outline-variant/40 text-xs">
                              <span className="font-semibold truncate">{tbl.caption || tbl.id} ({tbl.rows.length})</span>
                              <button
                                type="button"
                                onClick={() => triggerBlobDownload(`${safeDownloadStem(report.finalUrl)}-${tbl.id}.csv`, tableToCsv(tbl), 'text/csv;charset=utf-8')}
                                className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-[11px] font-medium text-on-primary cursor-pointer shrink-0"
                              >
                                <Download className="w-3 h-3" />
                                <span>CSV</span>
                              </button>
                            </div>
                            <div className="overflow-x-auto max-h-56">
                              <table className="w-full text-xs">
                                {tbl.headers.length > 0 && (
                                  <thead className="bg-surface-container/40 border-b border-outline-variant/40">
                                    <tr>
                                      {tbl.headers.map((h, hi) => (
                                        <th key={hi} className="text-start px-3 py-2 font-semibold whitespace-nowrap">{h}</th>
                                      ))}
                                    </tr>
                                  </thead>
                                )}
                                <tbody className="divide-y divide-outline-variant/30">
                                  {tbl.rows.slice(0, 20).map((row, ri) => (
                                    <tr key={ri}>
                                      {row.map((cell, ci) => (
                                        <td key={ci} className="px-3 py-1.5 whitespace-nowrap max-w-[260px] truncate">{cell}</td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* RSS / Atom / JSON Feeds */}
                  <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-2.5">
                    <h3 className="text-xs font-semibold flex items-center gap-1.5 text-primary">
                      <Rss className="w-4 h-4" />
                      <span>{isRtl ? `الخلاصات (RSS / Atom / JSON) (${report.feeds?.length ?? 0})` : `Feeds (${report.feeds?.length ?? 0})`}</span>
                    </h3>
                    {!report.feeds || report.feeds.length === 0 ? (
                      <p className="text-xs text-on-surface-variant">{isRtl ? 'لم يتم العثور على خلاصات RSS أو Atom.' : 'No RSS, Atom, or JSON feeds detected.'}</p>
                    ) : (
                      <div className="space-y-1.5">
                        {report.feeds.map((f) => (
                          <div key={f.url} className="flex items-center justify-between gap-2 rounded-xl border border-outline-variant/60 bg-surface-container/40 px-3 py-2 text-xs">
                            <div className="min-w-0">
                              <div className="font-semibold truncate">{f.title || f.type}</div>
                              <div dir="ltr" className="text-[11px] font-mono text-on-surface-variant truncate">{f.url}</div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="rounded-full bg-primary-container px-2 py-0.5 text-[10px] font-semibold text-primary">{f.type}</span>
                              <button type="button" onClick={() => copyText(f.url)} className="rounded-lg border border-outline-variant px-2 py-1 text-[11px] cursor-pointer">
                                <Copy className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* robots.txt & sitemap.xml Discovery */}
                  <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-2.5">
                    <h3 className="text-xs font-semibold flex items-center gap-1.5 text-primary">
                      <Globe className="w-4 h-4" />
                      <span>{isRtl ? 'ملفات الاستكشاف (robots.txt & sitemap.xml)' : 'Discovery (robots.txt & sitemap.xml)'}</span>
                    </h3>
                    {!report.discovery ? (
                      <p className="text-xs text-on-surface-variant">{isRtl ? 'لا تتوفر بيانات استكشاف لهذه الصفحة.' : 'No discovery data available for this scan.'}</p>
                    ) : (
                      <div className="space-y-3 text-xs">
                        {report.discovery.robotsFound && (
                          <div className="space-y-1">
                            <div className="font-semibold" dir="ltr">{report.discovery.robotsUrl}</div>
                            <pre dir="ltr" className="rounded-xl bg-surface-container/70 border border-outline-variant/50 p-3 font-mono text-[11px] max-h-40 overflow-auto whitespace-pre-wrap break-words">{report.discovery.robotsPreview}</pre>
                          </div>
                        )}
                        {report.discovery.sitemapUrls.length > 0 && (
                          <div className="space-y-1">
                            <div className="font-semibold">{isRtl ? 'خرائط الموقع (Sitemaps):' : 'Sitemaps:'}</div>
                            <div className="flex flex-wrap gap-1.5">
                              {report.discovery.sitemapUrls.map((su) => (
                                <button key={su} type="button" onClick={() => openInBrowser(su)} dir="ltr" className="rounded-lg border border-outline-variant bg-surface-container px-2.5 py-1 text-[11px] font-mono hover:bg-surface-container-high cursor-pointer">
                                  {su}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                        {report.discovery.sitemapSampleUrls.length > 0 && (
                          <div className="space-y-1">
                            <div className="font-semibold">{isRtl ? `عينة روابط من خريطة الموقع (${report.discovery.sitemapSampleUrls.length}):` : `Sitemap Sample URLs (${report.discovery.sitemapSampleUrls.length}):`}</div>
                            <div className="max-h-44 overflow-y-auto divide-y divide-outline-variant/30 rounded-xl border border-outline-variant/50">
                              {report.discovery.sitemapSampleUrls.map((u) => (
                                <div key={u} className="flex items-center justify-between gap-2 px-3 py-1.5">
                                  <span dir="ltr" className="font-mono text-[11px] truncate">{u}</span>
                                  <button type="button" onClick={() => openInBrowser(u)} className="text-[11px] text-primary hover:underline shrink-0 cursor-pointer">
                                    {isRtl ? 'فتح' : 'Open'}
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                        {!report.discovery.robotsFound && report.discovery.sitemapUrls.length === 0 && (
                          <p className="text-xs text-on-surface-variant">{isRtl ? 'لم يتم العثور على robots.txt أو sitemap.xml عام.' : 'No public robots.txt or sitemap.xml found.'}</p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Clean Article Reader / Markdown Export */}
                  <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold flex items-center gap-1.5 text-primary">
                        <BookOpen className="w-4 h-4" />
                        <span>{isRtl ? 'وضع القراءة النظيف والتصدير (Markdown)' : 'Clean Reader & Markdown Export'}</span>
                      </h3>
                      {report.reader && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-on-surface-variant tabular-nums">
                            {formatNum(report.reader.wordCount, arabicDigits)} {isRtl ? 'كلمة' : 'words'} · {formatNum(report.reader.readingMinutes, arabicDigits)} min
                          </span>
                          <button type="button" onClick={() => copyText(report.reader!.markdown)} className="inline-flex items-center gap-1 rounded-lg border border-outline-variant px-2 py-1 text-[11px] cursor-pointer">
                            <Copy className="w-3 h-3" />
                            <span>MD</span>
                          </button>
                          <button type="button" onClick={() => triggerBlobDownload(`${safeDownloadStem(report.finalUrl)}.md`, report.reader!.markdown, 'text/markdown;charset=utf-8')} className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-[11px] text-on-primary cursor-pointer">
                            <Download className="w-3 h-3" />
                            <span>.md</span>
                          </button>
                          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1 rounded-lg border border-outline-variant px-2 py-1 text-[11px] cursor-pointer" title={isRtl ? 'طباعة' : 'Print'}>
                            <Printer className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                    {!report.reader ? (
                      <p className="text-xs text-on-surface-variant">{isRtl ? 'لا يتوفر نص مقال مستخرج لهذه الصفحة.' : 'No clean reader text was extracted for this page.'}</p>
                    ) : (
                      <pre className="rounded-xl bg-surface-container/60 border border-outline-variant/50 p-3 text-xs leading-relaxed max-h-64 overflow-y-auto whitespace-pre-wrap break-words font-sans">{report.reader.markdown}</pre>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 6: EXPORT / BATCH */}
              {tab === 'export' && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-xs font-semibold">{s.batchLinksLabel}</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const unique = Array.from(new Set(batchText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)));
                            setBatchText(unique.join('\n'));
                            setBatchTouched(true);
                          }}
                          className="rounded-lg border border-outline-variant bg-surface-container px-2.5 py-1 text-[11px] font-medium hover:bg-surface-container-high cursor-pointer"
                        >
                          {s.xrayDedupe}
                        </button>
                        <button
                          type="button"
                          onClick={() => copyText(batchText)}
                          className="inline-flex items-center gap-1 rounded-lg border border-outline-variant bg-surface-container px-2.5 py-1 text-[11px] font-medium hover:bg-surface-container-high cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                          <span>{s.actionCopyLink}</span>
                        </button>
                      </div>
                    </div>
                    <textarea
                      dir="ltr"
                      rows={9}
                      value={batchText}
                      onChange={(e) => {
                        setBatchText(e.target.value);
                        setBatchTouched(true);
                      }}
                      className="w-full rounded-xl border border-outline-variant bg-surface-container/50 p-3 font-mono text-xs outline-none focus:border-primary"
                    />
                    {Object.keys(editedNames).some((k) => editedNames[k]?.trim()) && (
                      <div className="rounded-xl border border-primary/30 bg-primary-container/20 px-3 py-2 text-[11px] space-y-1">
                        <div className="font-semibold text-primary">
                          {isRtl ? 'الأسماء المخصصة التي ستُطبّق عند الإضافة أو التصدير:' : 'Custom filenames applied on queue / ZIP export:'}
                        </div>
                        {report.resources
                          .filter((r) => editedNames[r.id]?.trim())
                          .map((r) => (
                            <div key={r.id} className="flex items-center gap-2 font-mono truncate">
                              <span className="font-semibold">{editedNames[r.id].trim()}</span>
                              <span className="text-on-surface-variant truncate" dir="ltr">← {r.url}</span>
                            </div>
                          ))}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={parsedBatchLines.length === 0}
                        onClick={() => {
                          const map: Record<string, string> = {};
                          report.resources.forEach((r) => {
                            if (editedNames[r.id]?.trim()) map[r.url] = editedNames[r.id].trim();
                          });
                          handleQueueUrls(parsedBatchLines, map);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-on-primary disabled:opacity-50 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{fmt(s.xraySendAllBatch, formatNum(parsedBatchLines.length, arabicDigits))}</span>
                      </button>
                      <button
                        type="button"
                        disabled={zipBusy || parsedBatchLines.length === 0}
                        onClick={() => {
                          const nameByUrl = new Map<string, string>();
                          report.resources.forEach((r) => {
                            nameByUrl.set(r.url, editedNames[r.id]?.trim() || r.fileName);
                          });
                          void handleZipExport(
                            parsedBatchLines.map((u) => ({ url: u, fileName: nameByUrl.get(u) })),
                          );
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-primary/40 bg-primary-container/50 px-3.5 py-2 text-xs font-semibold text-primary hover:bg-primary-container disabled:opacity-50 cursor-pointer"
                      >
                        <Archive className="w-3.5 h-3.5" />
                        <span>
                          {zipBusy && zipProgress
                            ? fmt(s.zipWorking, zipProgress.done, zipProgress.total)
                            : fmt(s.zipDownloadBtn, formatNum(Math.min(30, parsedBatchLines.length), arabicDigits))}
                        </span>
                      </button>
                      {zipBusy && (
                        <button
                          type="button"
                          onClick={() => zipAbortRef.current?.abort()}
                          className="rounded-xl border border-error/40 px-3 py-2 text-xs font-medium text-error cursor-pointer"
                        >
                          {s.zipCancel}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          triggerBlobDownload(
                            `xray-${safeDownloadStem(report.finalUrl)}.json`,
                            JSON.stringify(report, null, 2),
                            'application/json',
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-outline-variant bg-surface-card px-3.5 py-2 text-xs font-medium hover:bg-surface-container cursor-pointer"
                      >
                        <FileJson className="w-3.5 h-3.5" />
                        <span>{s.xrayExportJson}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          triggerBlobDownload(
                            `links-${safeDownloadStem(report.finalUrl)}.txt`,
                            batchText,
                            'text/plain;charset=utf-8',
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-outline-variant bg-surface-card px-3.5 py-2 text-xs font-medium hover:bg-surface-container cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>{s.xrayExportTxt}</span>
                      </button>
                    </div>
                  </div>

                  {/* Snapshot Diff */}
                  {diffUrls && (
                    <div className="rounded-2xl border border-outline-variant/60 bg-surface-card p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold">{s.xrayDiffLabel}</span>
                        <div className="flex items-center gap-2 text-xs font-semibold tabular-nums">
                          <span className="text-success">{fmt(s.xrayAddedCount, formatNum(diffUrls.added.length, arabicDigits))}</span>
                          <span className="text-error">{fmt(s.xrayRemovedCount, formatNum(diffUrls.removed.length, arabicDigits))}</span>
                        </div>
                      </div>
                      {(diffUrls.added.length > 0 || diffUrls.removed.length > 0) && (
                        <div className="space-y-1 max-h-40 overflow-y-auto text-[11px] font-mono">
                          {diffUrls.added.map((u) => (
                            <div key={`+${u}`} dir="ltr" className="text-success break-all">+ {u}</div>
                          ))}
                          {diffUrls.removed.map((u) => (
                            <div key={`-${u}`} dir="ltr" className="text-error break-all">- {u}</div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>

        {/* Sticky footer when items are selected in Resources tab */}
        {tab === 'resources' && selectedResources.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant/60 bg-surface-container/70 px-4 sm:px-5 py-3 shrink-0">
            <span className="text-xs font-semibold tabular-nums">
              {fmt(s.selectedCount, formatNum(selectedResources.length, arabicDigits))}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedIds({})}
                className="rounded-xl border border-outline-variant bg-surface-card px-3 py-1.5 text-xs font-medium cursor-pointer"
              >
                {s.actionExitSelection}
              </button>
              <button
                type="button"
                disabled={zipBusy}
                onClick={() =>
                  void handleZipExport(
                    selectedResources.map((r) => ({
                      url: r.url,
                      fileName: editedNames[r.id]?.trim() || r.fileName,
                    })),
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-primary/40 bg-primary-container/60 px-3 py-1.5 text-xs font-semibold text-primary cursor-pointer disabled:opacity-50"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>
                  {zipBusy && zipProgress
                    ? fmt(s.zipWorking, zipProgress.done, zipProgress.total)
                    : fmt(s.zipDownloadBtn, formatNum(Math.min(30, selectedResources.length), arabicDigits))}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const map: Record<string, string> = {};
                  selectedResources.forEach((r) => {
                    if (editedNames[r.id]?.trim()) map[r.url] = editedNames[r.id].trim();
                  });
                  handleQueueUrls(selectedResources.map((r) => r.url), map);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-on-primary cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{fmt(s.xraySendSelected, formatNum(selectedResources.length, arabicDigits))}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
