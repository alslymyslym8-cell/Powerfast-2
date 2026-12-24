import {
  type IdentificationVerdict,
  type ResourceCategory,
  identifyResourceMultiEvidence,
} from './formatRegistry';
import type { DocumentIntelligenceReport } from './documentIntelligence';

export type DiscoveryLevel = 'instant' | 'smart' | 'deep' | 'expert';

export type ResourceLifecycleState =
  | 'discovered'
  | 'identified'
  | 'verified'
  | 'available'
  | 'preview-only'
  | 'downloadable'
  | 'exportable'
  | 'streamable'
  | 'partial'
  | 'session-dependent'
  | 'temporary'
  | 'expired'
  | 'unsupported'
  | 'protected'
  | 'restricted'
  | 'unavailable'
  | 'failed'
  | 'unknown';

export type GraphNodeType =
  | 'page'
  | 'viewer'
  | 'document'
  | 'resource'
  | 'manifest'
  | 'track'
  | 'subtitle'
  | 'segment'
  | 'font'
  | 'image';

export type GraphEdgeRelation =
  | 'contains'
  | 'embeds'
  | 'references'
  | 'redirects-to'
  | 'variant-of'
  | 'segment-of'
  | 'page-of'
  | 'track-of'
  | 'subtitle-of'
  | 'thumbnail-of'
  | 'initialization-for'
  | 'derived-from'
  | 'belongs-to'
  | 'discovered-by';

export interface GraphNode {
  id: string;
  type: GraphNodeType;
  label: string;
  url?: string;
  category?: ResourceCategory;
  meta?: Record<string, string | number | boolean>;
}

export interface GraphEdge {
  from: string;
  to: string;
  relation: GraphEdgeRelation;
}

export interface LogicalResourceItem {
  id: string;
  title: string;
  url: string;
  domain: string;
  category: ResourceCategory;
  formatLabel: string;
  mimeType: string;
  extension: string;
  confidence: number;
  lifecycle: ResourceLifecycleState;
  sizeBytes?: number | null;
  duration?: string;
  resolution?: string;
  bitrate?: string;
  codec?: string;
  qualities?: string[];
  languages?: string[];
  subtitles?: string[];
  pageCount?: number | null;
  protectionSystem?: string | null;
  isTechnical: boolean;
  isDownloadable: boolean;
  isExportable: boolean;
  isStreamable: boolean;
  detector: string;
  provenance: string[];
  conflicts: string[];
  groupedSegmentCount?: number;
  isSyntheticFixture?: boolean;
}

export interface UniversalResourceGraph {
  pageUrl: string;
  pageTitle: string;
  discoveryLevel: DiscoveryLevel;
  generatedAt: number;
  nodes: GraphNode[];
  edges: GraphEdge[];
  resources: LogicalResourceItem[];
  document: DocumentIntelligenceReport | null;
  diagnostics: {
    totalRawInputs: number;
    deduplicatedCount: number;
    hiddenTechnicalCount: number;
    restrictedCount: number;
    engineCoverage: string[];
  };
}

export interface RawDiscoveredCandidate {
  url: string;
  title?: string;
  declaredMime?: string;
  sizeBytes?: number | null;
  detector: string;
  kindHint?: string;
  protectionSystem?: string | null;
  isSegment?: boolean;
  isTechnical?: boolean;
  isSyntheticFixture?: boolean;
  duration?: string;
  resolution?: string;
  bitrate?: string;
  codec?: string;
  qualities?: string[];
  subtitles?: string[];
  pageCount?: number | null;
}

function stableId(prefix: string, input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${prefix}-${(hash >>> 0).toString(36)}`;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'local';
  }
}

function isExpiringSignedUrl(url: string): boolean {
  return /(?:X-Amz-Signature|Expires|Signature|Policy|token|sv=|sig=)/i.test(url);
}

function resolveLifecycle(
  verdict: IdentificationVerdict,
  cand: RawDiscoveredCandidate,
): ResourceLifecycleState {
  if (cand.protectionSystem || cand.kindHint === 'DRM') return 'protected';
  if (isExpiringSignedUrl(cand.url)) return 'temporary';
  if (cand.kindHint === 'HLS' || cand.kindHint === 'DASH' || verdict.category === 'live') return 'streamable';
  if (verdict.status === 'verified') return 'verified';
  if (verdict.capabilities.canDirectDownload && verdict.category !== 'unknown' && verdict.category !== 'technical') {
    return 'downloadable';
  }
  if (verdict.status === 'unknown') return 'unknown';
  return 'identified';
}

export function buildUniversalResourceGraph(input: {
  pageUrl: string;
  pageTitle: string;
  candidates: RawDiscoveredCandidate[];
  document: DocumentIntelligenceReport | null;
  discoveryLevel: DiscoveryLevel;
}): UniversalResourceGraph {
  const pageNodeId = stableId('page', input.pageUrl);
  const nodes: GraphNode[] = [
    {
      id: pageNodeId,
      type: 'page',
      label: input.pageTitle || hostOf(input.pageUrl),
      url: input.pageUrl,
    },
  ];
  const edges: GraphEdge[] = [];
  const resourcesByKey = new Map<string, LogicalResourceItem>();
  let hiddenTechnicalCount = 0;
  let restrictedCount = 0;
  let segmentCount = 0;
  const engines = new Set<string>(['network', 'dom', 'format-registry', 'lifecycle']);

  if (input.document?.detected) {
    engines.add('document-uddre');
    const docNodeId = stableId('doc', input.pageUrl);
    nodes.push({
      id: docNodeId,
      type: 'document',
      label: input.document.title,
      url: input.document.originalPdfUrl ?? input.pageUrl,
      category: 'document',
      meta: {
        completeness: input.document.completeness,
        observedPages: input.document.observedPages,
        rendering: input.document.renderingLabel,
      },
    });
    edges.push({ from: pageNodeId, to: docNodeId, relation: 'contains' });

    if (input.document.originalPdfUrl) {
      const exists = input.candidates.some((c) => c.url === input.document!.originalPdfUrl);
      if (!exists) {
        input.candidates = [
          {
            url: input.document.originalPdfUrl,
            title: input.document.title.endsWith('.pdf') ? input.document.title : `${input.document.title}.pdf`,
            declaredMime: 'application/pdf',
            detector: 'uddre-pdf-extractor',
            kindHint: 'FILE',
          },
          ...input.candidates,
        ];
      }
    }
  }

  for (const cand of input.candidates) {
    const cleanUrl = cand.url.trim();
    if (!cleanUrl) continue;

    // Group raw video segments under one logical streaming node instead of spamming the Explorer
    if (cand.isSegment || /\.(?:m4s)(?:[?#]|$)/i.test(cleanUrl)) {
      segmentCount += 1;
      continue;
    }

    const dedupKey = cleanUrl.toLowerCase();
    if (resourcesByKey.has(dedupKey)) {
      const existing = resourcesByKey.get(dedupKey)!;
      if (!existing.provenance.includes(cand.detector)) existing.provenance.push(cand.detector);
      continue;
    }

    const verdict = identifyResourceMultiEvidence({
      url: cleanUrl,
      fileName: cand.title,
      declaredMime: cand.declaredMime,
    });

    const category: ResourceCategory =
      cand.protectionSystem || cand.kindHint === 'DRM'
        ? 'restricted'
        : cand.kindHint === 'HLS' || cand.kindHint === 'DASH'
          ? 'live'
          : cand.kindHint === 'SUBTITLE'
            ? 'subtitle'
            : cand.kindHint === 'TORRENT'
              ? 'torrent'
              : cand.kindHint === 'IMAGE'
                ? 'image'
                : cand.kindHint === 'AUDIO'
                  ? 'audio'
                  : cand.kindHint === 'VIDEO'
                    ? 'video'
                    : cand.kindHint === 'FILE' && verdict.category === 'unknown'
                      ? 'file'
                      : verdict.category;

    const isTechnical = Boolean(cand.isTechnical || category === 'technical');
    if (isTechnical) hiddenTechnicalCount += 1;
    if (category === 'restricted') restrictedCount += 1;
    if (category === 'live' || category === 'video') engines.add('streaming-media');
    if (category === 'audio') engines.add('audio');
    if (category === 'image') engines.add('image');
    if (category === 'torrent') engines.add('torrent');

    const lifecycle = resolveLifecycle(verdict, cand);
    const title =
      cand.title?.trim() ||
      cleanUrl.split(/[?#]/)[0].split('/').pop() ||
      hostOf(cleanUrl);

    const item: LogicalResourceItem = {
      id: stableId('res', cleanUrl),
      title,
      url: cleanUrl,
      domain: hostOf(cleanUrl),
      category,
      formatLabel: verdict.label,
      mimeType: verdict.mimeType,
      extension: verdict.extension,
      confidence: verdict.confidence,
      lifecycle,
      sizeBytes: cand.sizeBytes ?? null,
      duration: cand.duration,
      resolution: cand.resolution,
      bitrate: cand.bitrate,
      codec: cand.codec,
      qualities: cand.qualities,
      subtitles: cand.subtitles,
      pageCount: cand.pageCount ?? null,
      protectionSystem: cand.protectionSystem ?? null,
      isTechnical,
      isDownloadable: category !== 'restricted' && verdict.capabilities.canDirectDownload,
      isExportable: category === 'document' || category === 'subtitle',
      isStreamable: category === 'live' || verdict.capabilities.canStreamRemux,
      detector: cand.detector,
      provenance: [cand.detector, ...verdict.evidenceSources],
      conflicts: verdict.conflicts,
      isSyntheticFixture: cand.isSyntheticFixture,
    };

    resourcesByKey.set(dedupKey, item);

    const nodeType: GraphNodeType =
      category === 'live'
        ? 'manifest'
        : category === 'subtitle'
          ? 'subtitle'
          : category === 'image'
            ? 'image'
            : category === 'document'
              ? 'document'
              : category === 'technical' && verdict.formatId === 'font'
                ? 'font'
                : 'resource';

    nodes.push({
      id: item.id,
      type: nodeType,
      label: item.title,
      url: item.url,
      category: item.category,
      meta: {
        confidence: item.confidence,
        lifecycle: item.lifecycle,
        format: item.formatLabel,
      },
    });
    edges.push({
      from: pageNodeId,
      to: item.id,
      relation:
        category === 'subtitle'
          ? 'subtitle-of'
          : category === 'live'
            ? 'contains'
            : category === 'document'
              ? 'references'
              : 'discovered-by',
    });
  }

  // Attach rolled-up segment count onto the first streaming manifest node if any segments existed
  const resources = Array.from(resourcesByKey.values());
  if (segmentCount > 0) {
    const manifest = resources.find((r) => r.category === 'live' || r.category === 'video');
    if (manifest) manifest.groupedSegmentCount = segmentCount;
  }

  return {
    pageUrl: input.pageUrl,
    pageTitle: input.pageTitle,
    discoveryLevel: input.discoveryLevel,
    generatedAt: Date.now(),
    nodes,
    edges,
    resources,
    document: input.document,
    diagnostics: {
      totalRawInputs: input.candidates.length,
      deduplicatedCount: resources.length,
      hiddenTechnicalCount,
      restrictedCount,
      engineCoverage: Array.from(engines),
    },
  };
}

export function filterResourcesByLevelAndCategory(
  resources: LogicalResourceItem[],
  level: DiscoveryLevel,
  category: 'all' | ResourceCategory,
): LogicalResourceItem[] {
  return resources.filter((item) => {
    if (level !== 'expert' && item.isTechnical && category !== 'technical') return false;
    if (category === 'all') return true;
    return item.category === category;
  });
}

/**
 * Controlled synthetic reference resources from Directive §16 (clearly flagged synthetic).
 */
export function getSyntheticReferenceResources(): LogicalResourceItem[] {
  return [
    {
      id: 'ref-video-mp4',
      title: 'Systems Engineering Lecture 04',
      url: 'https://reference.powerfast.local/media/lecture-04.mp4',
      domain: 'reference.powerfast.local',
      category: 'video',
      formatLabel: 'MP4 Video',
      mimeType: 'video/mp4',
      extension: 'mp4',
      confidence: 99,
      lifecycle: 'verified',
      sizeBytes: 248 * 1024 * 1024,
      duration: '24:18',
      resolution: '1080p',
      codec: 'H.264 / AAC',
      qualities: ['1080p', '720p', '480p', '360p'],
      subtitles: ['English (VTT)'],
      isTechnical: false,
      isDownloadable: true,
      isExportable: false,
      isStreamable: true,
      detector: 'synthetic-reference-lab',
      provenance: ['synthetic-reference-lab', 'directive-section-16'],
      conflicts: [],
      isSyntheticFixture: true,
    },
    {
      id: 'ref-live-hls',
      title: 'HLS Live Broadcast Stream',
      url: 'https://reference.powerfast.local/live/master.m3u8',
      domain: 'reference.powerfast.local',
      category: 'live',
      formatLabel: 'HLS Playlist',
      mimeType: 'application/vnd.apple.mpegurl',
      extension: 'm3u8',
      confidence: 97,
      lifecycle: 'streamable',
      resolution: 'Adaptive',
      qualities: ['1080p60', '720p', '480p'],
      isTechnical: false,
      isDownloadable: false,
      isExportable: false,
      isStreamable: true,
      detector: 'synthetic-reference-lab',
      provenance: ['synthetic-reference-lab', 'directive-section-16'],
      conflicts: [],
      groupedSegmentCount: 142,
      isSyntheticFixture: true,
    },
    {
      id: 'ref-audio-m4a',
      title: 'Clinical Pharmacology Audio Lecture',
      url: 'https://reference.powerfast.local/audio/lecture-pharma.m4a',
      domain: 'reference.powerfast.local',
      category: 'audio',
      formatLabel: 'AAC / M4A Audio',
      mimeType: 'audio/mp4',
      extension: 'm4a',
      confidence: 98,
      lifecycle: 'downloadable',
      bitrate: '128 kbps',
      codec: 'AAC-LC',
      isTechnical: false,
      isDownloadable: true,
      isExportable: false,
      isStreamable: false,
      detector: 'synthetic-reference-lab',
      provenance: ['synthetic-reference-lab', 'directive-section-16'],
      conflicts: [],
      isSyntheticFixture: true,
    },
    {
      id: 'ref-doc-pdf',
      title: 'Open Research Compendium.pdf',
      url: 'https://reference.powerfast.local/docs/compendium.pdf',
      domain: 'reference.powerfast.local',
      category: 'document',
      formatLabel: 'PDF Document',
      mimeType: 'application/pdf',
      extension: 'pdf',
      confidence: 99,
      lifecycle: 'verified',
      sizeBytes: Math.round(12.6 * 1024 * 1024),
      pageCount: 84,
      isTechnical: false,
      isDownloadable: true,
      isExportable: true,
      isStreamable: false,
      detector: 'synthetic-reference-lab',
      provenance: ['synthetic-reference-lab', 'directive-section-16'],
      conflicts: [],
      isSyntheticFixture: true,
    },
    {
      id: 'ref-image-webp',
      title: 'High-Resolution Diagram.webp',
      url: 'https://reference.powerfast.local/images/diagram-4k.webp',
      domain: 'reference.powerfast.local',
      category: 'image',
      formatLabel: 'WebP Image',
      mimeType: 'image/webp',
      extension: 'webp',
      confidence: 99,
      lifecycle: 'downloadable',
      resolution: '3840×2160',
      isTechnical: false,
      isDownloadable: true,
      isExportable: false,
      isStreamable: false,
      detector: 'synthetic-reference-lab',
      provenance: ['synthetic-reference-lab', 'directive-section-16'],
      conflicts: [],
      isSyntheticFixture: true,
    },
    {
      id: 'ref-sub-vtt',
      title: 'English Subtitles.vtt',
      url: 'https://reference.powerfast.local/subs/lecture-04-en.vtt',
      domain: 'reference.powerfast.local',
      category: 'subtitle',
      formatLabel: 'WebVTT Subtitles',
      mimeType: 'text/vtt',
      extension: 'vtt',
      confidence: 98,
      lifecycle: 'exportable',
      languages: ['en'],
      isTechnical: false,
      isDownloadable: true,
      isExportable: true,
      isStreamable: false,
      detector: 'synthetic-reference-lab',
      provenance: ['synthetic-reference-lab', 'directive-section-16'],
      conflicts: [],
      isSyntheticFixture: true,
    },
  ];
}
