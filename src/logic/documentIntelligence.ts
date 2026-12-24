import { sanitizePlainText } from '../../server/liveSearch';

export type DocumentRenderingKind =
  | 'native-pdf'
  | 'pdfjs-viewer'
  | 'hybrid-html-image'
  | 'image-sequence'
  | 'canvas-viewer'
  | 'svg-viewer'
  | 'html-article'
  | 'office-viewer'
  | 'ebook-viewer'
  | 'unknown';

export type DocumentCompleteness = 'COMPLETE' | 'PARTIAL' | 'PREVIEW_ONLY' | 'UNKNOWN';

export interface DocumentExportCapability {
  format: 'ORIGINAL_PDF' | 'TXT' | 'MARKDOWN' | 'HTML' | 'JSON' | 'IMAGES';
  label: string;
  authorized: boolean;
  derived: boolean;
  reason?: string;
}

export interface DocumentPageSequenceInfo {
  patternHint: string | null;
  observedCount: number;
  minIndex: number | null;
  maxIndex: number | null;
  missingIndices: number[];
  sampleUrls: string[];
}

export interface DocumentIntelligenceReport {
  detected: boolean;
  title: string;
  sourceDomain: string;
  viewerFingerprint: string;
  renderingKind: DocumentRenderingKind;
  renderingLabel: string;
  originalPdfUrl: string | null;
  originalPdfDetected: boolean;
  declaredTotalPages: number | null;
  observedPages: number;
  availablePages: number;
  restrictedPages: number | null;
  coveragePercent: number | null;
  completeness: DocumentCompleteness;
  textLayerAvailable: boolean;
  pageOrderingVerified: boolean;
  fontCount: number;
  canvasCount: number;
  svgCount: number;
  imageCount: number;
  isProtectedOrPreviewOnly: boolean;
  protectionReason: string | null;
  language: string;
  dir: 'rtl' | 'ltr' | 'auto';
  pageSequence: DocumentPageSequenceInfo;
  exports: DocumentExportCapability[];
  isSyntheticReference?: boolean;
}

const VIEWER_SIGNATURES: Array<{ id: string; label: string; kind: DocumentRenderingKind; re: RegExp }> = [
  { id: 'pdfjs', label: 'PDF.js Web Viewer', kind: 'pdfjs-viewer', re: /pdfjs|pdf\.worker|pdfViewer|data-page-number=/i },
  { id: 'google-docs', label: 'Google Docs / Drive Viewer', kind: 'office-viewer', re: /docs\.google\.com\/(document|viewer)|drive\.google\.com\/file/i },
  { id: 'office-web', label: 'Office Web Viewer', kind: 'office-viewer', re: /view\.officeapps\.live\.com|onedrive\.live\.com/i },
  { id: 'flipbook', label: 'HTML5 Flipbook / Publication Viewer', kind: 'hybrid-html-image', re: /fliphtml5|anyflip|issuu|calameo|yumpu|turn\.js/i },
  { id: 'doc-platform', label: 'Document Hosting Viewer', kind: 'hybrid-html-image', re: /scribd|everand|studocu|coursehero|docsity|slideshare|speakerdeck|academia\.edu|researchgate/i },
  { id: 'arxiv', label: 'arXiv Academic Paper', kind: 'native-pdf', re: /arxiv\.org\/(abs|pdf)\//i },
];

const PDF_URL_RE = /["'`](https?:\/\/[^"'`\s>]+\.pdf(?:[?#][^"'`\s>]*)?)["'`]|href=["']([^"']+\.pdf(?:[?#][^"']*)?)["']/gi;
const FONT_URL_RE = /url\(["']?([^"')>]+\.(?:woff2?|ttf|otf))["']?\)|["']([^"']+\.(?:woff2?|ttf|otf)(?:\?[^"']*)?)["']/gi;
const IMG_SRC_RE = /<img\b[^>]+(?:src|data-src)=["']([^"']+)["']/gi;
const PAGE_NUM_RE = /(?:page|pg|p|slide|img)[_-]?(\d{1,4})\.(?:jpg|jpeg|png|webp|svg|avif)/i;
const DECLARED_PAGES_RE = /\b(\d{1,4})\s*(?:pages?|صفحة|صفحات)\b|"pageCount"\s*:\s*(\d{1,4})|"totalPages"\s*:\s*(\d{1,4})|"numPages"\s*:\s*(\d{1,4})/i;
const RESTRICTED_SIGNAL_RE = /preview only|subscribe to read|sign in to read|purchase to view|upgrade to view|locked page|paywall|معاينة فقط|اشترك لقراءة|مقيد/i;

function resolveUrlSafe(raw: string, baseUrl: string): string | null {
  try {
    const u = new URL(raw.trim(), baseUrl);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.toString();
  } catch {
    return null;
  }
}

export function detectPageSequence(imageUrls: string[]): DocumentPageSequenceInfo {
  const hits: Array<{ num: number; url: string; pattern: string }> = [];
  for (const url of imageUrls) {
    const m = url.match(PAGE_NUM_RE);
    if (!m) continue;
    const num = Number(m[1]);
    if (!Number.isFinite(num) || num <= 0 || num > 9999) continue;
    const pattern = m[0].replace(m[1], '{N}');
    hits.push({ num, url, pattern });
  }
  if (hits.length === 0) {
    return {
      patternHint: null,
      observedCount: 0,
      minIndex: null,
      maxIndex: null,
      missingIndices: [],
      sampleUrls: [],
    };
  }
  // Group by most common pattern
  const counts = new Map<string, number>();
  for (const h of hits) counts.set(h.pattern, (counts.get(h.pattern) ?? 0) + 1);
  let bestPattern = hits[0].pattern;
  let bestCount = 0;
  for (const [pat, cnt] of counts) {
    if (cnt > bestCount) {
      bestCount = cnt;
      bestPattern = pat;
    }
  }
  const filtered = hits.filter((h) => h.pattern === bestPattern);
  const uniqueNums = Array.from(new Set(filtered.map((h) => h.num))).sort((a, b) => a - b);
  const minIndex = uniqueNums[0];
  const maxIndex = uniqueNums[uniqueNums.length - 1];
  const numSet = new Set(uniqueNums);
  const missingIndices: number[] = [];
  for (let i = minIndex; i <= maxIndex && missingIndices.length < 30; i++) {
    if (!numSet.has(i)) missingIndices.push(i);
  }

  return {
    patternHint: bestPattern,
    observedCount: uniqueNums.length,
    minIndex,
    maxIndex,
    missingIndices,
    sampleUrls: filtered.slice(0, 6).map((f) => f.url),
  };
}

/**
 * Generic web-observable UDDRE document analyzer.
 * Strictly separates original files, rendered/derived exports, and restricted previews.
 */
export function analyzeDocumentFromHtml(input: {
  url: string;
  contentType: string;
  html: string;
  title?: string;
  dir?: 'rtl' | 'ltr' | 'auto';
  lang?: string;
  textBlockCount?: number;
}): DocumentIntelligenceReport {
  const { url, contentType, html } = input;
  let sourceDomain = url;
  try {
    sourceDomain = new URL(url).hostname.replace(/^www\./, '');
  } catch {
    // ignore
  }

  const ct = contentType.toLowerCase();
  const isDirectPdf = ct.includes('application/pdf') || /\.pdf(?:[?#]|$)/i.test(url);
  if (isDirectPdf) {
    return {
      detected: true,
      title: input.title || url.split('/').pop()?.split('?')[0] || 'PDF Document',
      sourceDomain,
      viewerFingerprint: 'Native Direct PDF',
      renderingKind: 'native-pdf',
      renderingLabel: 'Original PDF Stream',
      originalPdfUrl: url,
      originalPdfDetected: true,
      declaredTotalPages: null,
      observedPages: 1,
      availablePages: 1,
      restrictedPages: 0,
      coveragePercent: 100,
      completeness: 'COMPLETE',
      textLayerAvailable: true,
      pageOrderingVerified: true,
      fontCount: 0,
      canvasCount: 0,
      svgCount: 0,
      imageCount: 0,
      isProtectedOrPreviewOnly: false,
      protectionReason: null,
      language: input.lang || '',
      dir: input.dir || 'auto',
      pageSequence: { patternHint: null, observedCount: 0, minIndex: null, maxIndex: null, missingIndices: [], sampleUrls: [] },
      exports: [
        { format: 'ORIGINAL_PDF', label: 'Original PDF', authorized: true, derived: false },
      ],
    };
  }

  const limited = html.slice(0, 350_000);
  let viewerFingerprint = 'Standard HTML Page';
  let renderingKind: DocumentRenderingKind = 'html-article';
  let renderingLabel = 'HTML + Text';

  for (const sig of VIEWER_SIGNATURES) {
    if (sig.re.test(url) || sig.re.test(limited)) {
      viewerFingerprint = sig.label;
      renderingKind = sig.kind;
      break;
    }
  }

  // Extract PDF links
  let originalPdfUrl: string | null = null;
  let pm: RegExpExecArray | null;
  PDF_URL_RE.lastIndex = 0;
  while ((pm = PDF_URL_RE.exec(limited)) !== null) {
    const candidate = resolveUrlSafe(pm[1] || pm[2] || '', url);
    if (candidate) {
      originalPdfUrl = candidate;
      break;
    }
  }
  // arXiv abs → official public PDF link
  if (!originalPdfUrl && /arxiv\.org\/abs\/([0-9]+\.[0-9]+(?:v\d+)?)/i.test(url)) {
    const m = url.match(/arxiv\.org\/abs\/([0-9]+\.[0-9]+(?:v\d+)?)/i);
    if (m?.[1]) originalPdfUrl = `https://arxiv.org/pdf/${m[1]}.pdf`;
  }

  const canvasCount = (limited.match(/<canvas\b/gi) ?? []).length;
  const svgCount = (limited.match(/<svg\b/gi) ?? []).length;

  const fontUrls = new Set<string>();
  let fm: RegExpExecArray | null;
  FONT_URL_RE.lastIndex = 0;
  while ((fm = FONT_URL_RE.exec(limited)) !== null && fontUrls.size < 40) {
    const resolved = resolveUrlSafe(fm[1] || fm[2] || '', url);
    if (resolved) fontUrls.add(resolved);
  }

  const imgUrls: string[] = [];
  const seenImgs = new Set<string>();
  let im: RegExpExecArray | null;
  IMG_SRC_RE.lastIndex = 0;
  while ((im = IMG_SRC_RE.exec(limited)) !== null && imgUrls.length < 150) {
    const resolved = resolveUrlSafe(im[1] || '', url);
    if (!resolved || seenImgs.has(resolved)) continue;
    seenImgs.add(resolved);
    imgUrls.push(resolved);
  }

  const pageSequence = detectPageSequence(imgUrls);
  const declaredMatch = limited.match(DECLARED_PAGES_RE);
  const declaredTotalPages = declaredMatch
    ? Number(declaredMatch[1] || declaredMatch[2] || declaredMatch[3] || declaredMatch[4])
    : null;

  const textLayerAvailable = (input.textBlockCount ?? 0) > 0 || /<p\b|<article\b|<main\b/i.test(limited);
  const isProtectedOrPreviewOnly = RESTRICTED_SIGNAL_RE.test(limited);

  if (pageSequence.observedCount >= 2 && textLayerAvailable) {
    renderingKind = 'hybrid-html-image';
    renderingLabel = 'HTML + Images + Text Layers';
  } else if (pageSequence.observedCount >= 2) {
    renderingKind = 'image-sequence';
    renderingLabel = 'Page Image Sequence';
  } else if (canvasCount > 0 && renderingKind === 'html-article') {
    renderingKind = 'canvas-viewer';
    renderingLabel = 'Canvas Rendered';
  } else if (svgCount >= 3 && renderingKind === 'html-article') {
    renderingKind = 'svg-viewer';
    renderingLabel = 'SVG + HTML';
  } else if (renderingKind === 'pdfjs-viewer') {
    renderingLabel = 'PDF.js Canvas + Text Layer';
  } else if (originalPdfUrl) {
    renderingLabel = 'HTML Landing + Original PDF';
  }

  const observedPages = Math.max(pageSequence.observedCount, textLayerAvailable ? 1 : 0);
  const totalPages = declaredTotalPages && declaredTotalPages >= observedPages ? declaredTotalPages : null;
  const restrictedPages =
    totalPages !== null && isProtectedOrPreviewOnly
      ? Math.max(0, totalPages - observedPages)
      : isProtectedOrPreviewOnly
        ? null
        : 0;
  const coveragePercent =
    totalPages !== null && totalPages > 0
      ? Math.min(100, Math.round((observedPages / totalPages) * 1000) / 10)
      : originalPdfUrl
        ? 100
        : textLayerAvailable
          ? 100
          : null;

  const completeness: DocumentCompleteness = isProtectedOrPreviewOnly
    ? 'PREVIEW_ONLY'
    : totalPages !== null && observedPages < totalPages
      ? 'PARTIAL'
      : originalPdfUrl || textLayerAvailable
        ? 'COMPLETE'
        : 'UNKNOWN';

  const detected =
    Boolean(originalPdfUrl) ||
    pageSequence.observedCount >= 2 ||
    viewerFingerprint !== 'Standard HTML Page' ||
    canvasCount > 0 ||
    (input.textBlockCount ?? 0) >= 3;

  const exports: DocumentExportCapability[] = [
    {
      format: 'ORIGINAL_PDF',
      label: 'Original PDF',
      authorized: Boolean(originalPdfUrl) && !isProtectedOrPreviewOnly,
      derived: false,
      reason: !originalPdfUrl
        ? 'No direct PDF link detected.'
        : isProtectedOrPreviewOnly
          ? 'Restricted or preview-only page.'
          : undefined,
    },
    {
      format: 'TXT',
      label: 'Plain Text (.txt)',
      authorized: textLayerAvailable,
      derived: true,
    },
    {
      format: 'MARKDOWN',
      label: 'Markdown (.md)',
      authorized: textLayerAvailable,
      derived: true,
    },
    {
      format: 'HTML',
      label: 'Clean Reader (.html)',
      authorized: textLayerAvailable,
      derived: true,
    },
    {
      format: 'JSON',
      label: 'Structured Metadata (.json)',
      authorized: true,
      derived: true,
    },
    {
      format: 'IMAGES',
      label: 'Observed Page Images',
      authorized: pageSequence.observedCount > 0 && !isProtectedOrPreviewOnly,
      derived: true,
      reason: pageSequence.observedCount === 0 ? 'No sequential page images observed.' : undefined,
    },
  ];

  const pageOrderingVerified =
    pageSequence.observedCount >= 2 ? pageSequence.missingIndices.length === 0 : Boolean(originalPdfUrl || textLayerAvailable);

  return {
    detected,
    title: sanitizePlainText(input.title || sourceDomain, 160),
    sourceDomain,
    viewerFingerprint,
    renderingKind,
    renderingLabel,
    originalPdfUrl,
    originalPdfDetected: Boolean(originalPdfUrl),
    declaredTotalPages: totalPages,
    observedPages,
    availablePages: observedPages,
    restrictedPages,
    coveragePercent,
    completeness,
    textLayerAvailable,
    pageOrderingVerified,
    fontCount: fontUrls.size,
    canvasCount,
    svgCount,
    imageCount: imgUrls.length,
    isProtectedOrPreviewOnly,
    protectionReason: isProtectedOrPreviewOnly
      ? 'Page signals preview/login/subscription gating — PowerFast only exposes authorized observable content.'
      : null,
    language: input.lang || '',
    dir: input.dir || 'auto',
    pageSequence,
    exports,
  };
}

/**
 * Mandatory synthetic UI reference document from Directive §8 (labeled synthetic!).
 */
export function getSyntheticReferenceDocument(): DocumentIntelligenceReport {
  return {
    detected: true,
    title: 'Internal Medicine Review',
    sourceDomain: 'reference.powerfast.local',
    viewerFingerprint: 'Hybrid Document Viewer (Synthetic Reference)',
    renderingKind: 'hybrid-html-image',
    renderingLabel: 'HTML + Images + Text Layers',
    originalPdfUrl: null,
    originalPdfDetected: false,
    declaredTotalPages: 180,
    observedPages: 114,
    availablePages: 114,
    restrictedPages: 66,
    coveragePercent: 63.3,
    completeness: 'PARTIAL',
    textLayerAvailable: true,
    pageOrderingVerified: true,
    fontCount: 4,
    canvasCount: 0,
    svgCount: 2,
    imageCount: 114,
    isProtectedOrPreviewOnly: true,
    protectionReason: 'Synthetic reference fixture illustrating partial preview coverage (Directive §8).',
    language: 'en',
    dir: 'ltr',
    pageSequence: {
      patternHint: 'page-{N}.webp',
      observedCount: 114,
      minIndex: 1,
      maxIndex: 114,
      missingIndices: [],
      sampleUrls: [],
    },
    exports: [
      { format: 'ORIGINAL_PDF', label: 'Original PDF', authorized: false, derived: false, reason: 'Not detected.' },
      { format: 'TXT', label: 'Plain Text (.txt)', authorized: true, derived: true },
      { format: 'HTML', label: 'Clean Reader (.html)', authorized: true, derived: true },
      { format: 'IMAGES', label: 'Observed Page Images', authorized: true, derived: true },
    ],
    isSyntheticReference: true,
  };
}

export function serializeDocumentExport(
  format: 'TXT' | 'MARKDOWN' | 'HTML' | 'JSON',
  doc: {
    title: string;
    url: string;
    description?: string;
    dir?: 'rtl' | 'ltr' | 'auto';
    blocks: Array<{ type: string; text: string }>;
  },
): { content: string; mimeType: string; ext: string } {
  if (format === 'TXT') {
    const lines = [doc.title, doc.url, ''];
    if (doc.description) lines.push(doc.description, '');
    for (const b of doc.blocks) lines.push(b.type === 'li' ? `• ${b.text}` : b.text, '');
    return { content: lines.join('\n'), mimeType: 'text/plain;charset=utf-8', ext: 'txt' };
  }
  if (format === 'MARKDOWN') {
    const lines = [`# ${doc.title}`, '', `> Source: ${doc.url}`, ''];
    if (doc.description) lines.push(doc.description, '');
    for (const b of doc.blocks) {
      if (b.type === 'h1') lines.push(`## ${b.text}`, '');
      else if (b.type === 'h2') lines.push(`### ${b.text}`, '');
      else if (b.type === 'h3') lines.push(`#### ${b.text}`, '');
      else if (b.type === 'li') lines.push(`- ${b.text}`);
      else lines.push(b.text, '');
    }
    return { content: lines.join('\n'), mimeType: 'text/markdown;charset=utf-8', ext: 'md' };
  }
  if (format === 'HTML') {
    const esc = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const dir = doc.dir || 'auto';
    const body = doc.blocks
      .map((b) => {
        if (b.type === 'h1' || b.type === 'h2' || b.type === 'h3') return `<${b.type}>${esc(b.text)}</${b.type}>`;
        if (b.type === 'li') return `<p>• ${esc(b.text)}</p>`;
        return `<p>${esc(b.text)}</p>`;
      })
      .join('\n');
    const html = `<!doctype html><html dir="${dir}"><head><meta charset="utf-8"/><title>${esc(doc.title)}</title></head><body style="max-width:760px;margin:2rem auto;font-family:system-ui,sans-serif;line-height:1.7"><h1>${esc(doc.title)}</h1><p><small>${esc(doc.url)}</small></p>${doc.description ? `<p><em>${esc(doc.description)}</em></p>` : ''}${body}</body></html>`;
    return { content: html, mimeType: 'text/html;charset=utf-8', ext: 'html' };
  }
  return {
    content: JSON.stringify(doc, null, 2),
    mimeType: 'application/json;charset=utf-8',
    ext: 'json',
  };
}
