export type RtmStatus =
  | 'NOT_STARTED'
  | 'RESEARCHING'
  | 'DESIGNED'
  | 'IMPLEMENTING'
  | 'IMPLEMENTED'
  | 'PARTIALLY_VERIFIED'
  | 'VERIFIED'
  | 'FAILED'
  | 'BLOCKED'
  | 'UNSUPPORTED'
  | 'NOT_APPLICABLE';

export interface RtmRequirement {
  id: string;
  name: string;
  category:
    | 'Primary Engine'
    | 'Supporting Engine'
    | 'UDDRE Module'
    | 'Format & Signature'
    | 'Streaming'
    | 'Security & Access'
    | 'UI & UX'
    | 'Android Native';
  status: RtmStatus;
  runtime: 'web+server' | 'server' | 'android-native';
  evidence: string;
  limitation?: string;
}

/**
 * Honest machine-readable Requirements Traceability Matrix (Directive §19 & §22).
 * Zero fabricated VERIFIED statuses for Android-native or device-only requirements.
 */
export const INTELLIGENCE_RTM: RtmRequirement[] = [
  // 8 Primary Engines (§3)
  { id: 'ENG-01', name: 'Video Intelligence', category: 'Primary Engine', status: 'PARTIALLY_VERIFIED', runtime: 'web+server', evidence: 'formatRegistry + /api/inspect + StreamPickerModal + server/mediaMux.ts', limitation: 'No DRM decryption; live DVR/WebRTC recording outside web proxy scope.' },
  { id: 'ENG-02', name: 'Document Intelligence (UDDRE)', category: 'Primary Engine', status: 'PARTIALLY_VERIFIED', runtime: 'web+server', evidence: 'documentIntelligence.ts + /api/page-reader + /api/intelligence/analyze + ResourceExplorerModal' },
  { id: 'ENG-03', name: 'Audio Intelligence', category: 'Primary Engine', status: 'PARTIALLY_VERIFIED', runtime: 'web+server', evidence: 'formatRegistry audio rules + StreamPickerModal + /api/inspect' },
  { id: 'ENG-04', name: 'Image Intelligence', category: 'Primary Engine', status: 'PARTIALLY_VERIFIED', runtime: 'web+server', evidence: 'formatRegistry magic bytes + detectPageSequence + reader extraction', limitation: 'Deep-zoom tile pyramid stitching not yet implemented.' },
  { id: 'ENG-05', name: 'File Intelligence', category: 'Primary Engine', status: 'PARTIALLY_VERIFIED', runtime: 'web+server', evidence: 'formatRegistry binary signatures + /api/probe/magic (8 KB Range cap)' },
  { id: 'ENG-06', name: 'Network Intelligence', category: 'Primary Engine', status: 'PARTIALLY_VERIFIED', runtime: 'server', evidence: 'server.ts compressed fetch dedup + /api/inspect + /api/probe/magic', limitation: 'Cannot observe cross-origin JS runtime requests without native WebView or browser extension.' },
  { id: 'ENG-07', name: 'Rendering Intelligence (Canvas/SVG/WebGL/WASM)', category: 'Primary Engine', status: 'IMPLEMENTED', runtime: 'web+server', evidence: 'Detects <canvas>, <svg>, and WASM magic bytes in analyzed pages/files', limitation: 'Cannot read cross-origin GPU/WebGL framebuffers.' },
  { id: 'ENG-08', name: 'Torrent Intelligence', category: 'Primary Engine', status: 'PARTIALLY_VERIFIED', runtime: 'server', evidence: 'server/torrentEngine.ts + src/logic/bencodeParser.ts + TorrentsView', limitation: 'Browser tab cannot open raw UDP/TCP BitTorrent sockets directly; runs via server engine.' },

  // 6 Supporting Engines (§3)
  { id: 'SUP-09', name: 'Browser Intelligence', category: 'Supporting Engine', status: 'PARTIALLY_VERIFIED', runtime: 'web+server', evidence: 'BrowserView Chrome-style tabs, history stack, reader, search, prefetch', limitation: 'Sandboxed iframe limits apply to cross-origin sites.' },
  { id: 'SUP-10', name: 'Resource Intelligence', category: 'Supporting Engine', status: 'VERIFIED', runtime: 'web+server', evidence: 'resourceGraph.ts unit tested (grouping, dedup, provenance, confidence)' },
  { id: 'SUP-11', name: 'Adaptive Discovery Intelligence', category: 'Supporting Engine', status: 'IMPLEMENTED', runtime: 'web+server', evidence: '4 discovery levels (Instant, Smart, Deep Scan, Expert Diagnostics)' },
  { id: 'SUP-12', name: 'Metadata Intelligence', category: 'Supporting Engine', status: 'PARTIALLY_VERIFIED', runtime: 'web+server', evidence: 'Title, description, lang/dir, Content-Type, Content-Length, HTTP status, Range support' },
  { id: 'SUP-13', name: 'Security & Access Intelligence', category: 'Supporting Engine', status: 'VERIFIED', runtime: 'server', evidence: 'server/security.ts + SSRF IP validation + rate limits + bandwidth budget + SessionAuthVault + unit tests' },
  { id: 'SUP-14', name: 'Resource Lifecycle Intelligence', category: 'Supporting Engine', status: 'PARTIALLY_VERIFIED', runtime: 'web+server', evidence: '18 lifecycle states + signed/expiring URL classifier + partial resume persistence in IndexedDB' },

  // Format Registry & Multi-Evidence (§4, §7)
  { id: 'FMT-01', name: 'Universal Format Registry (14+ categories)', category: 'Format & Signature', status: 'VERIFIED', runtime: 'web+server', evidence: 'src/logic/formatRegistry.ts unit tested' },
  { id: 'FMT-02', name: 'Bounded Binary Magic-Byte Probe (8 KB Range)', category: 'Format & Signature', status: 'PARTIALLY_VERIFIED', runtime: 'server', evidence: 'POST /api/probe/magic + detectMagicBytes() unit tested' },
  { id: 'FMT-03', name: 'MIME vs Extension vs Content Conflict Detection', category: 'Format & Signature', status: 'VERIFIED', runtime: 'web+server', evidence: 'identifyResourceMultiEvidence() unit tested' },
  { id: 'FMT-04', name: 'OOXML/ODF/EPUB/APK Central Directory Parsing', category: 'Format & Signature', status: 'IMPLEMENTED', runtime: 'web+server', evidence: 'Local-entry peek inside first 8 KB for ZIP family', limitation: 'Full ZIP64 central directory parsing pending for large files.' },

  // UDDRE (§8)
  { id: 'DOC-01', name: 'Viewer Fingerprinting (PDF.js/Docs/Office/Flipbooks)', category: 'UDDRE Module', status: 'VERIFIED', runtime: 'web+server', evidence: 'documentIntelligence.ts unit tested' },
  { id: 'DOC-02', name: 'Page Sequence & Missing-Index Analyzer', category: 'UDDRE Module', status: 'VERIFIED', runtime: 'web+server', evidence: 'detectPageSequence() unit tested' },
  { id: 'DOC-03', name: 'Authorized Derived Exports (TXT/MD/HTML/JSON)', category: 'UDDRE Module', status: 'VERIFIED', runtime: 'web+server', evidence: 'serializeDocumentExport() unit tested + live Blob export in Explorer UI' },
  { id: 'DOC-04', name: 'OCR & Searchable PDF Generation', category: 'UDDRE Module', status: 'UNSUPPORTED', runtime: 'android-native', evidence: 'Not bundled in web runtime', limitation: 'Requires Tesseract / ML Kit / server OCR worker.' },
  { id: 'DOC-05', name: 'Preview/Paywall/DRM Respect (No Bypass)', category: 'UDDRE Module', status: 'VERIFIED', runtime: 'web+server', evidence: 'Marks preview-only/restricted documents and refuses unauthorized export' },

  // Streaming (§9)
  { id: 'STR-01', name: 'HLS / DASH Manifest Discovery & Selection', category: 'Streaming', status: 'PARTIALLY_VERIFIED', runtime: 'web+server', evidence: 'XrayInspectorModal + StreamPickerModal + server /api/inspect' },
  { id: 'STR-02', name: 'Server-Side FFmpeg Track Remuxing', category: 'Streaming', status: 'PARTIALLY_VERIFIED', runtime: 'server', evidence: 'server/mediaMux.ts + unit tested sanitizers', limitation: 'Depends on ffmpeg binary availability in deployment image.' },
  { id: 'STR-03', name: 'WebRTC / RTSP / RTMP / SRT Live Capture', category: 'Streaming', status: 'UNSUPPORTED', runtime: 'android-native', evidence: 'Outside browser HTTP proxy capabilities', limitation: 'Requires native companion runtime.' },

  // Security (§17)
  { id: 'SEC-01', name: 'SSRF Blocklist & DNS Rebinding Protection', category: 'Security & Access', status: 'VERIFIED', runtime: 'server', evidence: 'parsePublicHttpUrl + resolveSafeTarget used on all outbound endpoints' },
  { id: 'SEC-02', name: 'Rate Limits, Concurrency & Daily Bandwidth Budget', category: 'Security & Access', status: 'VERIFIED', runtime: 'server', evidence: 'server/security.ts unit tests passing' },
  { id: 'SEC-03', name: 'XSS-Safe Rendering & URL Scheme Filtering', category: 'Security & Access', status: 'VERIFIED', runtime: 'web+server', evidence: 'React escaped rendering + sanitizePlainText + safeHttpUrl' },

  // UI/UX (§16)
  { id: 'UI-01', name: 'Universal Resource Explorer + Category Filters', category: 'UI & UX', status: 'PARTIALLY_VERIFIED', runtime: 'web+server', evidence: 'ResourceExplorerModal integrated into BrowserView toolbar' },
  { id: 'UI-02', name: 'Synthetic Reference Fixtures (§8 & §16)', category: 'UI & UX', status: 'PARTIALLY_VERIFIED', runtime: 'web+server', evidence: 'Labeled clearly in Reference Lab tab inside Explorer' },

  // Android Native (Explicitly Honest — no fake completion!)
  { id: 'AND-01', name: 'Android WebView / GeckoView / Custom Chromium Adapter', category: 'Android Native', status: 'BLOCKED', runtime: 'android-native', evidence: 'No Gradle/Kotlin/Android project exists in this web container', limitation: 'Requires Android repository build & physical device test lab.' },
  { id: 'AND-02', name: 'Android Background Notifications & Wi-Fi Rules', category: 'Android Native', status: 'BLOCKED', runtime: 'android-native', evidence: 'Web runtime cannot enforce OS Wi-Fi/foreground service policies', limitation: 'Documented in Companion App tab.' },
  { id: 'AND-03', name: 'Physical Android Device Verification & TalkBack Audit', category: 'Android Native', status: 'BLOCKED', runtime: 'android-native', evidence: 'Headless Chromium used in this container; no physical Android device attached', limitation: 'Do not report emulator/Chromium checks as physical-device evidence.' },
];

export function computeRtmSummary(items: RtmRequirement[] = INTELLIGENCE_RTM) {
  const counts: Record<RtmStatus, number> = {
    NOT_STARTED: 0,
    RESEARCHING: 0,
    DESIGNED: 0,
    IMPLEMENTING: 0,
    IMPLEMENTED: 0,
    PARTIALLY_VERIFIED: 0,
    VERIFIED: 0,
    FAILED: 0,
    BLOCKED: 0,
    UNSUPPORTED: 0,
    NOT_APPLICABLE: 0,
  };
  for (const item of items) counts[item.status] += 1;
  return {
    total: items.length,
    counts,
    verified: counts.VERIFIED,
    partiallyVerified: counts.PARTIALLY_VERIFIED,
    implemented: counts.IMPLEMENTED,
    blocked: counts.BLOCKED,
    unsupported: counts.UNSUPPORTED,
  };
}
