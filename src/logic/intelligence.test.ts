import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  UNIVERSAL_FORMAT_REGISTRY,
  detectMagicBytes,
  extractExtension,
  identifyResourceMultiEvidence,
} from './formatRegistry';
import {
  analyzeDocumentFromHtml,
  detectPageSequence,
  getSyntheticReferenceDocument,
  serializeDocumentExport,
} from './documentIntelligence';
import {
  buildUniversalResourceGraph,
  filterResourcesByLevelAndCategory,
  getSyntheticReferenceResources,
} from './resourceGraph';
import { INTELLIGENCE_RTM, computeRtmSummary } from '../data/intelligenceRtm';

describe('formatRegistry (binary signatures & multi-evidence)', () => {
  it('detects PDF, PNG, JPEG, WebP, MP4 ftyp, WebM EBML, ZIP/DOCX/APK, RAR5, 7Z, GZIP, WASM, SQLite, ELF, WOFF2, GLB, and HLS', () => {
    const enc = new TextEncoder();
    assert.equal(detectMagicBytes(enc.encode('%PDF-1.7\n'))?.formatId, 'pdf');
    assert.equal(detectMagicBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))?.formatId, 'png');
    assert.equal(detectMagicBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))?.formatId, 'jpeg');
    assert.equal(detectMagicBytes(enc.encode('RIFF\x00\x00\x00\x00WEBP'))?.formatId, 'webp');
    assert.equal(detectMagicBytes(enc.encode('\x00\x00\x00\x18ftypisom'))?.formatId, 'mp4');
    assert.equal(detectMagicBytes(enc.encode('\x00\x00\x00\x18ftypavif'))?.formatId, 'avif');
    assert.equal(detectMagicBytes(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x00, 0x77, 0x65, 0x62, 0x6d]))?.formatId, 'webm');
    assert.equal(detectMagicBytes(new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...enc.encode('word/document.xml')]))?.extension, 'docx');
    assert.equal(detectMagicBytes(new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...enc.encode('AndroidManifest.xml')]))?.formatId, 'apk');
    assert.equal(detectMagicBytes(new Uint8Array([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x01, 0x00]))?.label, 'RAR5 Archive');
    assert.equal(detectMagicBytes(new Uint8Array([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]))?.formatId, '7z');
    assert.equal(detectMagicBytes(new Uint8Array([0x1f, 0x8b, 0x08, 0x00]))?.extension, 'gz');
    assert.equal(detectMagicBytes(new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00]))?.formatId, 'wasm');
    assert.equal(detectMagicBytes(enc.encode('SQLite format 3\x00'))?.category, 'data');
    assert.equal(detectMagicBytes(new Uint8Array([0x7f, 0x45, 0x4c, 0x46]))?.formatId, 'exe');
    assert.equal(detectMagicBytes(enc.encode('wOF2\x00\x01'))?.extension, 'woff2');
    assert.equal(detectMagicBytes(enc.encode('glTF\x02\x00'))?.category, '3d');
    assert.equal(detectMagicBytes(enc.encode('#EXTM3U\n#EXT-X-VERSION:3'))?.formatId, 'hls');
    assert.equal(detectMagicBytes(enc.encode('WEBVTT\n\n00:00:01.000 --> 00:00:02.000'))?.category, 'subtitle');
  });

  it('surfaces conflict when HTML captive portal masquerades as .mp4', () => {
    const verdict = identifyResourceMultiEvidence({
      url: 'https://cdn.example.org/video/lecture.mp4',
      declaredMime: 'video/mp4',
      magicBytes: new TextEncoder().encode('<!DOCTYPE html><html><body>Login required</body></html>'),
    });
    assert.equal(verdict.formatId, 'html');
    assert.equal(verdict.status, 'ambiguous');
    assert.ok(verdict.conflicts.length >= 1);
  });

  it('extracts extensions safely and covers 14+ categories', () => {
    assert.equal(extractExtension('https://example.org/docs/report.PDF?token=123#top'), 'pdf');
    assert.equal(extractExtension('https://example.org/download/no-ext'), '');
    const categories = new Set(UNIVERSAL_FORMAT_REGISTRY.map((f) => f.category));
    assert.ok(categories.size >= 14);
  });
});

describe('documentIntelligence (UDDRE)', () => {
  it('detects sequential page images and missing indices', () => {
    const seq = detectPageSequence([
      'https://cdn.example.org/doc/page-1.webp',
      'https://cdn.example.org/doc/page-2.webp',
      'https://cdn.example.org/doc/page-4.webp',
    ]);
    assert.equal(seq.observedCount, 3);
    assert.equal(seq.minIndex, 1);
    assert.equal(seq.maxIndex, 4);
    assert.deepEqual(seq.missingIndices, [3]);
  });

  it('analyzes hybrid/preview-only documents honestly and resolves authorized exports', () => {
    const html = `
      <html><head><title>Sample Study Guide</title></head><body>
        <p>Preview only — subscribe to read all 10 pages.</p>
        <img src="https://cdn.example.org/p1.webp" />
        <img src="https://cdn.example.org/p2.webp" />
        <canvas></canvas>
      </body></html>
    `;
    const report = analyzeDocumentFromHtml({
      url: 'https://docs.example.org/guide',
      contentType: 'text/html',
      html,
      title: 'Sample Study Guide',
      textBlockCount: 3,
    });
    assert.equal(report.detected, true);
    assert.equal(report.isProtectedOrPreviewOnly, true);
    assert.equal(report.completeness, 'PREVIEW_ONLY');
    assert.equal(report.declaredTotalPages, 10);
    assert.equal(report.canvasCount, 1);
    const pdfExp = report.exports.find((e) => e.format === 'ORIGINAL_PDF');
    assert.equal(pdfExp?.authorized, false);
  });

  it('serializes TXT, MARKDOWN, HTML (escaped), and JSON exports cleanly', () => {
    const payload = {
      title: 'Test <Doc>',
      url: 'https://example.org/doc',
      dir: 'rtl' as const,
      blocks: [
        { type: 'h1', text: 'عنوان' },
        { type: 'p', text: 'فقرة <script>alert(1)</script>' },
      ],
    };
    assert.ok(serializeDocumentExport('TXT', payload).content.includes('عنوان'));
    assert.ok(serializeDocumentExport('MARKDOWN', payload).content.includes('## عنوان'));
    const htmlOut = serializeDocumentExport('HTML', payload).content;
    assert.ok(!htmlOut.includes('<script>'));
    assert.ok(htmlOut.includes('&lt;script&gt;'));
    assert.equal(JSON.parse(serializeDocumentExport('JSON', payload).content).title, 'Test <Doc>');
  });

  it('matches mandatory Directive §8 synthetic reference values', () => {
    const ref = getSyntheticReferenceDocument();
    assert.equal(ref.isSyntheticReference, true);
    assert.equal(ref.title, 'Internal Medicine Review');
    assert.equal(ref.declaredTotalPages, 180);
    assert.equal(ref.availablePages, 114);
    assert.equal(ref.restrictedPages, 66);
    assert.equal(ref.coveragePercent, 63.3);
  });
});

describe('resourceGraph & intelligenceRtm', () => {
  it('groups video segments, hides technical assets outside expert mode, and deduplicates URLs', () => {
    const graph = buildUniversalResourceGraph({
      pageUrl: 'https://example.org/watch',
      pageTitle: 'Lecture Page',
      discoveryLevel: 'smart',
      document: null,
      candidates: [
        { url: 'https://cdn.example.org/stream/master.m3u8', detector: 'manifest', kindHint: 'HLS' },
        { url: 'https://cdn.example.org/stream/seg01.m4s', detector: 'network', isSegment: true },
        { url: 'https://cdn.example.org/stream/seg02.m4s', detector: 'network', isSegment: true },
        { url: 'https://cdn.example.org/assets/app.js', detector: 'dom', isTechnical: true },
        { url: 'https://cdn.example.org/docs/slides.pdf', detector: 'dom' },
        { url: 'https://cdn.example.org/docs/slides.pdf', detector: 'uddre' },
      ],
    });
    assert.equal(graph.resources.length, 3);
    const manifest = graph.resources.find((r) => r.category === 'live');
    assert.equal(manifest?.groupedSegmentCount, 2);
    assert.equal(filterResourcesByLevelAndCategory(graph.resources, 'smart', 'all').length, 2);
    assert.equal(filterResourcesByLevelAndCategory(graph.resources, 'expert', 'all').length, 3);
    assert.equal(getSyntheticReferenceResources().length, 6);
  });

  it('maintains unique RTM IDs and never marks Android-native requirements as VERIFIED', () => {
    const ids = new Set(INTELLIGENCE_RTM.map((r) => r.id));
    assert.equal(ids.size, INTELLIGENCE_RTM.length);
    for (const row of INTELLIGENCE_RTM) {
      if (row.runtime === 'android-native') {
        assert.notEqual(row.status, 'VERIFIED', `Android-native item cannot be VERIFIED in web container: ${row.id}`);
      }
    }
    const summary = computeRtmSummary(INTELLIGENCE_RTM);
    assert.equal(summary.total, INTELLIGENCE_RTM.length);
    assert.ok(summary.blocked >= 3);
  });
});
