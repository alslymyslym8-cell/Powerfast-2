import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { md5Hex } from './md5';
import {
  applyRenameTemplate,
  autoCategoryTag,
  normalizeChecksumForMatch,
  parseChecksumSidecar,
} from './templatesAndHash';
import { sanitizeLocalFileName } from './saveTarget';
import { extractFileNameFromUrl, isHttpUrl } from './format';
import { expandBatchPattern, parseHostRules, parseLinkLines, parseProxies } from './listLogic';
import { parseTorrentBytes } from './bencodeParser';
import { BUILTIN_TRACKER_HOST_COUNT, BUILTIN_TRACKER_HOSTS, JS_DOM_COLLECTOR_BOOKMARKLET } from './trackerHosts';
import {
  BandwidthBudgetTracker,
  BoundedTtlCache,
  ConcurrencyGuard,
  SessionAuthVault,
  SlidingWindowLimiter,
  timingSafeEqualStr,
  verifyHmacSignature,
} from '../../server/security';
import { ShareBridge } from '../../server/shareBridge';
import { sanitizeMediaExt, sanitizeOutputBaseName } from '../../server/mediaMux';
import { decodeBencode, parseMagnetUri, parseTorrentBuffer } from '../../server/torrentEngine';
import {
  getConfiguredWebProviders,
  mergeAndRankSearchResults,
  normalizeBraveResults,
  normalizeGoogleCseResults,
  normalizeSerperResults,
  normalizeTavilyResults,
  runLiveSearch,
  sanitizePlainText,
  type LiveSearchResult,
  type LiveSearchSource,
} from '../../server/liveSearch';
import { extractPageReaderContent } from '../../server/pageReader';
import {
  buildExternalSearchUrl,
  buildSearchTabUrl,
  classifyAddressInput,
  parseSearchTabUrl,
} from './browserAddress';
import crypto from 'node:crypto';

function utf8(str: string): Uint8Array {
  return new TextEncoder().encode(str);
}

describe('md5Hex (RFC 1321 vectors)', () => {
  it('computes empty string', () => {
    assert.equal(md5Hex(utf8('')), 'd41d8cd98f00b204e9800998ecf8427e');
  });

  it('computes "abc"', () => {
    assert.equal(md5Hex(utf8('abc')), '900150983cd24fb0d6963f7d28e17f72');
  });

  it('computes "message digest"', () => {
    assert.equal(md5Hex(utf8('message digest')), 'f96b697d7cb7938d525a2f31aaf161d0');
  });
});

describe('templatesAndHash', () => {
  it('applies rename template tokens safely', () => {
    const out = applyRenameTemplate('{host}_{name}_{index}.{ext}', {
      url: 'https://cdn.example.org/files/report.pdf',
      originalName: 'report.pdf',
      index: 2,
    });
    assert.equal(out, 'cdn.example.org_report_03.pdf');
  });

  it('categorizes files by extension/mime', () => {
    assert.equal(autoCategoryTag('lecture.mp4'), 'Videos');
    assert.equal(autoCategoryTag('notes.pdf'), 'Documents');
    assert.equal(autoCategoryTag('backup.tar.gz'), 'Archives');
  });

  it('parses GNU and BSD checksum sidecar formats', () => {
    const sidecar = [
      'd41d8cd98f00b204e9800998ecf8427e  empty.bin',
      'SHA256 (release.iso) = e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      'da39a3ee5e6b4b0d3255bfef95601890afd80709 *old.dat',
    ].join('\n');
    const entries = parseChecksumSidecar(sidecar);
    assert.equal(entries.length, 3);
    assert.equal(entries[0].algo, 'md5');
    assert.equal(entries[0].fileName, 'empty.bin');
    assert.equal(entries[1].algo, 'sha256');
    assert.equal(entries[1].fileName, 'release.iso');
    assert.equal(entries[2].algo, 'sha1');
    assert.equal(entries[2].fileName, 'old.dat');
  });

  it('normalizes checksum prefixes for matching', () => {
    assert.equal(
      normalizeChecksumForMatch('SHA256: E3B0C44298FC1C149AFBF4C8996FB92427AE41E4649B934CA495991B7852B855'),
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
  });
});

describe('saveTarget & format & listLogic', () => {
  it('sanitizes unsafe local filenames', () => {
    const clean = sanitizeLocalFileName('../evil:file?.pdf');
    assert.ok(!clean.includes('..'));
    assert.ok(!clean.includes(':'));
    assert.ok(!clean.includes('?'));
    assert.ok(clean.endsWith('.pdf'));
    assert.equal(sanitizeLocalFileName('   '), 'download');
  });

  it('validates HTTP URLs and extracts filenames', () => {
    assert.equal(isHttpUrl('https://example.org/a/b/doc.pdf'), true);
    assert.equal(isHttpUrl('javascript:alert(1)'), false);
    assert.equal(extractFileNameFromUrl('https://example.org/files/my%20guide.pdf?token=1'), 'my guide.pdf');
  });

  it('parses batch link lines, patterns, proxies, and host rules', () => {
    const lines = parseLinkLines('https://example.org/a.zip\n# comment\nnot-a-url\nmagnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567');
    assert.equal(lines.filter((l) => l.kind === 'HTTP').length, 1);
    assert.equal(lines.filter((l) => l.kind === 'MAGNET').length, 1);
    assert.equal(lines.filter((l) => l.kind === 'INVALID').length, 2);

    assert.deepEqual(expandBatchPattern('https://example.org/ep-[01-03].mp4', '', '', ''), [
      'https://example.org/ep-01.mp4',
      'https://example.org/ep-02.mp4',
      'https://example.org/ep-03.mp4',
    ]);

    assert.deepEqual(parseProxies('home=socks5://127.0.0.1:1080\nwork=http://proxy.local:8080'), [
      { name: 'home', spec: 'socks5://127.0.0.1:1080' },
      { name: 'work', spec: 'http://proxy.local:8080' },
    ]);
    assert.equal(parseProxies('bad-line'), null);

    assert.deepEqual(parseHostRules('cdn.example.org=4'), [{ pattern: 'cdn.example.org', maxConnections: 4 }]);
    assert.equal(parseHostRules('cdn.example.org=99'), null);
  });
});

describe('bencodeParser', () => {
  it('parses a minimal valid single-file .torrent buffer', async () => {
    const pieces = new Uint8Array(20);
    const enc = new TextEncoder();
    const parts: Uint8Array[] = [
      enc.encode('d8:announce30:http://tracker.example.org/ann4:infod6:lengthi1024e4:name8:test.iso12:piece lengthi16384e6:pieces20:'),
      pieces,
      enc.encode('ee'),
    ];
    const totalLen = parts.reduce((acc, p) => acc + p.length, 0);
    const buf = new Uint8Array(totalLen);
    let offset = 0;
    for (const p of parts) {
      buf.set(p, offset);
      offset += p.length;
    }

    const { metadata, magnetUri } = await parseTorrentBytes(buf.buffer);
    assert.equal(metadata.name, 'test.iso');
    assert.equal(metadata.totalSize, 1024);
    assert.equal(metadata.pieceLength, 16384);
    assert.equal(metadata.pieceCount, 1);
    assert.equal(metadata.files.length, 1);
    assert.equal(metadata.trackers[0], 'http://tracker.example.org/ann');
    assert.match(metadata.infoHashV1 ?? '', /^[0-9a-f]{40}$/);
    assert.ok(magnetUri.startsWith('magnet:?xt=urn:btih:'));
  });
});

describe('server/security & ShareBridge', () => {
  it('enforces SlidingWindowLimiter per key and window', () => {
    const limiter = new SlidingWindowLimiter({ windowMs: 60_000, maxRequests: 2, label: 'test' });
    const r1 = limiter.check('1.2.3.4');
    assert.equal(r1.allowed, true);
    assert.equal(r1.remaining, 1);
    const r2 = limiter.check('1.2.3.4');
    assert.equal(r2.allowed, true);
    assert.equal(r2.remaining, 0);
    const r3 = limiter.check('1.2.3.4');
    assert.equal(r3.allowed, false);
    assert.ok(r3.retryAfterSec >= 1);
    // Different IP gets its own bucket
    assert.equal(limiter.check('5.6.7.8').allowed, true);
  });

  it('tracks daily BandwidthBudgetTracker per IP', () => {
    const budget = new BandwidthBudgetTracker(1000, 60_000);
    assert.equal(budget.canConsume('a').allowed, true);
    budget.record('a', 600);
    assert.equal(budget.canConsume('a').remainingBytes, 400);
    budget.record('a', 500);
    assert.equal(budget.canConsume('a').allowed, false);
    assert.equal(budget.canConsume('a').remainingBytes, 0);
    assert.equal(budget.canConsume('b').allowed, true);
  });

  it('enforces ConcurrencyGuard global, per-IP, and per-host caps and releases idempotently', () => {
    const guard = new ConcurrencyGuard(3, 2, 1);
    const a1 = guard.tryAcquire('ip1', 'cdn.example.org');
    assert.equal(a1.ok, true);
    // Per-host cap hit
    const a2 = guard.tryAcquire('ip2', 'CDN.EXAMPLE.ORG');
    assert.equal(a2.ok, false);
    // Second slot on different host for ip1 succeeds
    const a3 = guard.tryAcquire('ip1', 'files.example.org');
    assert.equal(a3.ok, true);
    // Per-IP cap hit for ip1
    const a4 = guard.tryAcquire('ip1', 'other.example.org');
    assert.equal(a4.ok, false);
    // Global cap test
    const a5 = guard.tryAcquire('ip2', 'other.example.org');
    assert.equal(a5.ok, true);
    const a6 = guard.tryAcquire('ip3', 'third.example.org');
    assert.equal(a6.ok, false);
    if (a1.ok) {
      a1.release();
      a1.release(); // idempotent
    }
    assert.equal(guard.stats().globalActive, 2);
  });

  it('BoundedTtlCache respects LRU eviction and size limit', () => {
    const cache = new BoundedTtlCache<string>(60_000, 2);
    cache.set('k1', 'v1');
    cache.set('k2', 'v2');
    assert.equal(cache.get('k1'), 'v1'); // refreshes k1
    cache.set('k3', 'v3'); // evicts k2
    assert.equal(cache.get('k2'), null);
    assert.equal(cache.get('k1'), 'v1');
    assert.equal(cache.get('k3'), 'v3');
    assert.equal(cache.size(), 2);
    cache.set('expired', 'x', -1);
    assert.equal(cache.get('expired'), null);
  });

  it('SessionAuthVault filters allowed headers, blocks localhost, and resolves subdomains', () => {
    const vault = new SessionAuthVault();
    const token = vault.createSession();
    assert.equal(vault.setEntry(token, 'localhost', { authorization: 'Bearer x' }), null);
    assert.equal(vault.setEntry(token, '127.0.0.1', { cookie: 'a=b' }), null);
    const entry = vault.setEntry(token, 'https://example.org/some/path', {
      Authorization: 'Bearer secret\r\nInjected: 1',
      'X-Evil-Header': 'nope',
    });
    assert.ok(entry);
    assert.equal(entry.host, 'example.org');
    assert.ok(!entry.headers.authorization.includes('\r'));
    assert.equal(entry.headers['x-evil-header'], undefined);
    const listed = vault.listHosts(token);
    assert.equal(listed.length, 1);
    assert.deepEqual(listed[0].headerNames, ['authorization']);
    assert.ok(vault.resolveHeaders(token, 'cdn.example.org').authorization);
    assert.deepEqual(vault.resolveHeaders(token, 'evil-example.org'), {});
    assert.equal(vault.deleteEntry(token, 'example.org'), true);
    assert.equal(vault.listHosts(token).length, 0);
  });

  it('timingSafeEqualStr and verifyHmacSignature work properly', () => {
    assert.equal(timingSafeEqualStr('abc', 'abc'), true);
    assert.equal(timingSafeEqualStr('abc', 'abd'), false);
    assert.equal(timingSafeEqualStr('abc', 'abcd'), false);
    const secret = 'test-secret-key-1234';
    const body = '{"url":"https://example.org/file.pdf"}';
    const sig = crypto.createHmac('sha256', secret).update(body, 'utf8').digest('hex');
    assert.equal(verifyHmacSignature(secret, body, sig), true);
    assert.equal(verifyHmacSignature(secret, body, `sha256=${sig}`), true);
    assert.equal(verifyHmacSignature(secret, body + ' ', sig), false);
    assert.equal(verifyHmacSignature('', body, sig), false);
  });

  it('ShareBridge authenticates with Bearer or HMAC, caps queue, and drains FIFO', () => {
    const bridge = new ShareBridge('super-secret-env-token-123456');
    const token = bridge.getToken();
    assert.equal(bridge.authorize(undefined, undefined, ''), false);
    assert.equal(bridge.authorize('Bearer wrong', undefined, ''), false);
    assert.equal(bridge.authorize(`Bearer ${token}`, undefined, ''), true);
    const payload = '{"url":"https://example.org/a.zip"}';
    const sig = crypto.createHmac('sha256', token).update(payload, 'utf8').digest('hex');
    assert.equal(bridge.authorize(undefined, `sha256=${sig}`, payload), true);

    bridge.enqueue({ url: 'https://example.org/1.zip', title: 'One' });
    bridge.enqueue({ url: 'https://example.org/2.zip', title: 'Two' });
    assert.equal(bridge.pendingCount(), 2);
    const drained = bridge.drain();
    assert.equal(drained.length, 2);
    assert.equal(drained[0].title, 'One');
    assert.equal(bridge.pendingCount(), 0);

    const rotated = bridge.rotateToken();
    assert.notEqual(rotated, token);
    assert.equal(bridge.authorize(`Bearer ${token}`, undefined, ''), false);
    assert.equal(bridge.authorize(`Bearer ${rotated}`, undefined, ''), true);
  });
});

describe('BUILTIN_TRACKER_HOSTS', () => {
  it('contains unique lowercase valid hostnames matching BUILTIN_TRACKER_HOST_COUNT', () => {
    assert.equal(BUILTIN_TRACKER_HOSTS.length, BUILTIN_TRACKER_HOST_COUNT);
    assert.ok(BUILTIN_TRACKER_HOST_COUNT > 0);
    const seen = new Set<string>();
    for (const host of BUILTIN_TRACKER_HOSTS) {
      assert.equal(host, host.toLowerCase().trim(), `Host not lowercase: ${host}`);
      assert.match(host, /^[a-z0-9.-]+\.[a-z]{2,}$/, `Invalid hostname: ${host}`);
      assert.equal(seen.has(host), false, `Duplicate host: ${host}`);
      seen.add(host);
    }
    assert.ok(JS_DOM_COLLECTOR_BOOKMARKLET.startsWith('javascript:'));
  });
});

describe('server/mediaMux & server/torrentEngine', () => {
  it('sanitizes media extensions and output base names safely', () => {
    assert.equal(sanitizeMediaExt('clip.ts', '.mp4'), '.ts');
    assert.equal(sanitizeMediaExt('evil.sh', '.mp4'), '.mp4');
    assert.equal(sanitizeOutputBaseName('../../my:video?.ts'), 'my_video_');
    assert.equal(sanitizeOutputBaseName(''), 'output');
  });

  it('decodes bencode, parses magnet URIs (hex & base32), and parses .torrent info_hash', () => {
    const decoded = decodeBencode(Buffer.from('d3:foo3:bar3:numi42ee')) as Record<string, unknown>;
    assert.equal((decoded.foo as Buffer).toString('utf8'), 'bar');
    assert.equal(decoded.num, 42);

    const mag = parseMagnetUri(
      'magnet:?xt=urn:btih:0123456789ABCDEF0123456789abcdef01234567&dn=Sample&tr=udp%3A%2F%2Ftracker.opentrackr.org%3A1337%2Fannounce',
    );
    assert.equal(mag.infoHashHex, '0123456789abcdef0123456789abcdef01234567');
    assert.equal(mag.name, 'Sample');
    assert.equal(mag.trackers.length, 1);

    const pieces = Buffer.alloc(20, 0xaa);
    const torrentBuf = Buffer.concat([
      Buffer.from('d8:announce27:http://tracker.org/announce4:infod6:lengthi512e4:name7:doc.pdf12:piece lengthi16384e6:pieces20:'),
      pieces,
      Buffer.from('ee'),
    ]);
    const meta = parseTorrentBuffer(torrentBuf);
    assert.equal(meta.name, 'doc.pdf');
    assert.equal(meta.totalBytes, 512);
    assert.equal(meta.pieceHashes.length, 1);
    assert.match(meta.infoHashHex, /^[0-9a-f]{40}$/);
  });
});

describe('browserAddress & liveSearch', () => {
  it('classifies full URLs, bare domains, search queries, and empty inputs', () => {
    assert.deepEqual(classifyAddressInput('   '), { kind: 'empty' });
    assert.deepEqual(classifyAddressInput('https://example.org/a.pdf'), {
      kind: 'url',
      url: 'https://example.org/a.pdf',
    });
    assert.deepEqual(classifyAddressInput('http://localhost:3000/test'), {
      kind: 'url',
      url: 'http://localhost:3000/test',
    });
    assert.deepEqual(classifyAddressInput('example.org'), {
      kind: 'url',
      url: 'https://example.org',
    });
    assert.deepEqual(classifyAddressInput('arxiv.org/abs/1706.03762'), {
      kind: 'url',
      url: 'https://arxiv.org/abs/1706.03762',
    });
    assert.deepEqual(classifyAddressInput('ubuntu'), {
      kind: 'search',
      query: 'ubuntu',
    });
    assert.deepEqual(classifyAddressInput('attention is all you need pdf'), {
      kind: 'search',
      query: 'attention is all you need pdf',
    });
    assert.deepEqual(classifyAddressInput('الذكاء الاصطناعي'), {
      kind: 'search',
      query: 'الذكاء الاصطناعي',
    });
    // Single filename must not be turned into https://report.pdf
    assert.deepEqual(classifyAddressInput('report.pdf'), {
      kind: 'search',
      query: 'report.pdf',
    });
  });

  it('builds and parses synthetic search tab URLs and external engine links', () => {
    const tabUrl = buildSearchTabUrl('الذكاء الاصطناعي', 'GOOGLE');
    assert.deepEqual(parseSearchTabUrl(tabUrl), { query: 'الذكاء الاصطناعي', engine: 'GOOGLE' });
    assert.equal(parseSearchTabUrl('https://example.org'), null);
    assert.equal(
      buildExternalSearchUrl('ubuntu linux', 'DUCKDUCKGO'),
      'https://duckduckgo.com/?q=ubuntu%20linux',
    );
  });

  it('strips HTML tags and decodes entities in sanitizePlainText', () => {
    const clean = sanitizePlainText('<span class="searchmatch">Ubuntu</span> &amp; &quot;Linux&quot; &#39;OS&#39;');
    assert.equal(clean, 'Ubuntu & "Linux" \'OS\'');
  });

  it('extractPageReaderContent strips scripts, resolves relative & downloadable links, and detects RTL', () => {
    const html = `
      <html lang="ar" dir="rtl">
        <head><title>مقال تجريبي</title><meta name="description" content="وصف قصير للمقال" /></head>
        <body>
          <main>
            <script>alert("xss")</script>
            <h1>عنوان رئيسي</h1>
            <p>هذه فقرة عربية طويلة بما يكفي للظهور داخل وضع القراءة السريع داخل التطبيق.</p>
            <a href="/files/book.pdf">تحميل الكتاب PDF</a>
            <a href="/about">صفحة حول</a>
            <a href="javascript:alert(1)">رابط غير آمن</a>
          </main>
        </body>
      </html>
    `;
    const out = extractPageReaderContent(html, 'https://example.org/post/1');
    assert.equal(out.title, 'مقال تجريبي');
    assert.equal(out.dir, 'rtl');
    assert.equal(out.description, 'وصف قصير للمقال');
    assert.ok(!out.blocks.some((b) => b.text.includes('alert')));
    assert.ok(out.blocks.some((b) => b.type === 'h1' && b.text === 'عنوان رئيسي'));
    assert.equal(out.links.length, 2);
    assert.equal(out.links[0].url, 'https://example.org/files/book.pdf');
    assert.equal(out.links[0].isDownloadable, true);
    assert.equal(out.links[1].url, 'https://example.org/about');
    assert.equal(out.links[1].isDownloadable, false);
  });

  it('detects configured web search providers without exposing keys', () => {
    assert.deepEqual(getConfiguredWebProviders({}), []);
    assert.deepEqual(getConfiguredWebProviders({ GOOGLE_CSE_API_KEY: 'only-key' }), []);
    assert.deepEqual(
      getConfiguredWebProviders({
        BRAVE_SEARCH_API_KEY: 'b',
        GOOGLE_CSE_API_KEY: 'g',
        GOOGLE_CSE_CX: 'cx',
        SERPER_API_KEY: 's',
        TAVILY_API_KEY: 't',
      }),
      ['brave', 'google', 'serper', 'tavily'],
    );
  });

  it('normalizes Brave, Google CSE, Serper, and Tavily responses safely and blocks non-HTTP URLs', () => {
    const brave = normalizeBraveResults({
      web: {
        results: [
          { title: '<b>Brave</b> Hit', url: 'https://example.org/brave', description: 'Safe &amp; fast' },
          { title: 'Bad', url: 'javascript:alert(1)', description: 'nope' },
        ],
      },
    });
    assert.equal(brave.length, 1);
    assert.equal(brave[0].source, 'brave');
    assert.equal(brave[0].title, 'Brave Hit');
    assert.equal(brave[0].snippet, 'Safe & fast');

    const google = normalizeGoogleCseResults({
      items: [
        { title: 'Google Hit', link: 'https://example.org/google', snippet: 'Result snippet' },
        { title: 'Skip', link: 'data:text/html,hi' },
      ],
    });
    assert.equal(google.length, 1);
    assert.equal(google[0].source, 'google');
    assert.equal(google[0].sourceLabel, 'Google');

    const serper = normalizeSerperResults({
      organic: [{ title: 'Serper Hit', link: 'https://example.org/serper', snippet: 'Organic snippet' }],
    });
    assert.equal(serper.length, 1);
    assert.equal(serper[0].source, 'serper');

    const tavily = normalizeTavilyResults({
      results: [{ title: 'Tavily Hit', url: 'https://example.org/tavily', content: 'Content text' }],
    });
    assert.equal(tavily.length, 1);
    assert.equal(tavily[0].source, 'tavily');
  });

  it('ranks full-web providers ahead of open sources and deduplicates normalized URLs', () => {
    const buckets = new Map<LiveSearchSource, LiveSearchResult[]>([
      [
        'wikipedia',
        [
          {
            id: 'w1',
            title: 'Wiki',
            url: 'https://example.org/shared/',
            displayUrl: 'example.org/shared',
            snippet: 'wiki',
            source: 'wikipedia',
            sourceLabel: 'Wikipedia',
            kind: 'wiki',
          },
        ],
      ],
      [
        'google',
        [
          {
            id: 'g1',
            title: 'Google Shared',
            url: 'https://example.org/shared',
            displayUrl: 'example.org/shared',
            snippet: 'google',
            source: 'google',
            sourceLabel: 'Google',
            kind: 'web',
          },
        ],
      ],
      [
        'brave',
        [
          {
            id: 'b1',
            title: 'Brave Unique',
            url: 'https://example.com/brave',
            displayUrl: 'example.com/brave',
            snippet: 'brave',
            source: 'brave',
            sourceLabel: 'Brave',
            kind: 'web',
          },
        ],
      ],
    ]);
    const merged = mergeAndRankSearchResults(buckets, 10);
    assert.equal(merged.length, 2);
    assert.equal(merged[0].source, 'google');
    assert.equal(merged[1].source, 'brave');
  });

  it('runs all configured web providers in parallel, handles partial failure, and never leaks keys', async () => {
    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('api.search.brave.com')) {
        assert.equal((init?.headers as Record<string, string>)['X-Subscription-Token'], 'SECRET_BRAVE');
        return new Response(
          JSON.stringify({ web: { results: [{ title: 'Brave OK', url: 'https://brave.example/1', description: 'b' }] } }),
          { status: 200 },
        );
      }
      if (url.includes('googleapis.com/customsearch')) {
        return new Response('boom', { status: 500 });
      }
      if (url.includes('google.serper.dev')) {
        assert.equal((init?.headers as Record<string, string>)['X-API-KEY'], 'SECRET_SERPER');
        return new Response(
          JSON.stringify({ organic: [{ title: 'Serper OK', link: 'https://serper.example/1', snippet: 's' }] }),
          { status: 200 },
        );
      }
      if (url.includes('api.tavily.com')) {
        assert.equal((init?.headers as Record<string, string>).Authorization, 'Bearer SECRET_TAVILY');
        return new Response(
          JSON.stringify({ results: [{ title: 'Tavily OK', url: 'https://tavily.example/1', content: 't' }] }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    const resp = await runLiveSearch('test query', {
      env: {
        BRAVE_SEARCH_API_KEY: 'SECRET_BRAVE',
        GOOGLE_CSE_API_KEY: 'SECRET_GOOGLE',
        GOOGLE_CSE_CX: 'SECRET_CX',
        SERPER_API_KEY: 'SECRET_SERPER',
        TAVILY_API_KEY: 'SECRET_TAVILY',
      },
      fetchImpl: mockFetch,
    });

    assert.deepEqual(resp.configuredWebProviders, ['brave', 'google', 'serper', 'tavily']);
    assert.deepEqual(resp.results.map((r) => r.source), ['brave', 'serper', 'tavily']);
    assert.ok(resp.sourcesUsed.includes('brave'));
    assert.ok(resp.sourcesUsed.includes('serper'));
    assert.ok(resp.sourcesUsed.includes('tavily'));
    const serialized = JSON.stringify(resp);
    for (const secret of ['SECRET_BRAVE', 'SECRET_GOOGLE', 'SECRET_CX', 'SECRET_SERPER', 'SECRET_TAVILY']) {
      assert.equal(serialized.includes(secret), false);
    }
  });
});

