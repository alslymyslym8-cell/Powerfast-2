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
