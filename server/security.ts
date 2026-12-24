// Server-side rate limiting, outbound concurrency caps, daily IP byte budgets, and bounded TTL caching.
import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';

export interface RateLimitConfig {
  windowMs: number;
  maxRequests: number;
  label: string;
}

interface BucketEntry {
  count: number;
  resetAt: number;
}

export class SlidingWindowLimiter {
  private readonly buckets = new Map<string, BucketEntry>();
  private readonly maxEntries = 5000;

  constructor(private readonly config: RateLimitConfig) {}

  check(key: string): { allowed: boolean; remaining: number; retryAfterSec: number; resetAt: number } {
    const now = Date.now();
    this.pruneIfNeeded(now);
    const existing = this.buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      const next: BucketEntry = { count: 1, resetAt: now + this.config.windowMs };
      this.buckets.set(key, next);
      return {
        allowed: true,
        remaining: Math.max(0, this.config.maxRequests - 1),
        retryAfterSec: 0,
        resetAt: next.resetAt,
      };
    }
    if (existing.count >= this.config.maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
        resetAt: existing.resetAt,
      };
    }
    existing.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, this.config.maxRequests - existing.count),
      retryAfterSec: 0,
      resetAt: existing.resetAt,
    };
  }

  private pruneIfNeeded(now: number): void {
    if (this.buckets.size < this.maxEntries) return;
    for (const [k, v] of this.buckets) {
      if (v.resetAt <= now) this.buckets.delete(k);
    }
    if (this.buckets.size >= this.maxEntries) {
      const keys = Array.from(this.buckets.keys()).slice(0, Math.floor(this.maxEntries / 4));
      for (const k of keys) this.buckets.delete(k);
    }
  }
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim().slice(0, 80);
  }
  if (Array.isArray(fwd) && fwd[0]) {
    return fwd[0].trim().slice(0, 80);
  }
  return (req.socket.remoteAddress || 'unknown').slice(0, 80);
}

export function createRateLimitMiddleware(limiter: SlidingWindowLimiter, label: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = getClientIp(req);
    const result = limiter.check(ip);
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.floor(result.resetAt / 1000)));
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSec));
      res.status(429).json({
        error: `Rate limit exceeded for ${label}. Retry in ${result.retryAfterSec}s.`,
        retryAfterSec: result.retryAfterSec,
      });
      return;
    }
    next();
  };
}

interface ByteBudgetEntry {
  bytes: number;
  resetAt: number;
}

export class BandwidthBudgetTracker {
  private readonly usage = new Map<string, ByteBudgetEntry>();
  private readonly windowMs: number;
  readonly maxBytesPerIp: number;

  constructor(maxBytesPerIp = 2 * 1024 * 1024 * 1024, windowMs = 24 * 60 * 60 * 1000) {
    this.maxBytesPerIp = maxBytesPerIp;
    this.windowMs = windowMs;
  }

  private getOrCreate(ip: string): ByteBudgetEntry {
    const now = Date.now();
    const cur = this.usage.get(ip);
    if (!cur || cur.resetAt <= now) {
      const next: ByteBudgetEntry = { bytes: 0, resetAt: now + this.windowMs };
      this.usage.set(ip, next);
      return next;
    }
    return cur;
  }

  canConsume(ip: string): { allowed: boolean; remainingBytes: number; resetAt: number } {
    const entry = this.getOrCreate(ip);
    const remaining = Math.max(0, this.maxBytesPerIp - entry.bytes);
    return { allowed: entry.bytes < this.maxBytesPerIp, remainingBytes: remaining, resetAt: entry.resetAt };
  }

  record(ip: string, byteCount: number): void {
    if (byteCount <= 0) return;
    const entry = this.getOrCreate(ip);
    entry.bytes += byteCount;
    if (this.usage.size > 4000) {
      const now = Date.now();
      for (const [k, v] of this.usage) {
        if (v.resetAt <= now) this.usage.delete(k);
      }
    }
  }
}

export class ConcurrencyGuard {
  private globalActive = 0;
  private readonly perIp = new Map<string, number>();
  private readonly perHost = new Map<string, number>();

  constructor(
    readonly maxGlobal = 16,
    readonly maxPerIp = 4,
    readonly maxPerHost = 3,
  ) {}

  tryAcquire(ip: string, host: string): { ok: true; release: () => void } | { ok: false; reason: string } {
    const ipCount = this.perIp.get(ip) ?? 0;
    const hostKey = host.toLowerCase();
    const hostCount = this.perHost.get(hostKey) ?? 0;

    if (this.globalActive >= this.maxGlobal) {
      return { ok: false, reason: 'Server outbound download capacity reached. Please retry shortly.' };
    }
    if (ipCount >= this.maxPerIp) {
      return { ok: false, reason: `Too many concurrent downloads from your client (max ${this.maxPerIp}).` };
    }
    if (hostKey && hostCount >= this.maxPerHost) {
      return { ok: false, reason: `Per-host concurrency cap reached for ${hostKey} (max ${this.maxPerHost}).` };
    }

    this.globalActive += 1;
    this.perIp.set(ip, ipCount + 1);
    if (hostKey) this.perHost.set(hostKey, hostCount + 1);

    let released = false;
    return {
      ok: true,
      release: () => {
        if (released) return;
        released = true;
        this.globalActive = Math.max(0, this.globalActive - 1);
        const curIp = (this.perIp.get(ip) ?? 1) - 1;
        if (curIp <= 0) this.perIp.delete(ip);
        else this.perIp.set(ip, curIp);
        if (hostKey) {
          const curHost = (this.perHost.get(hostKey) ?? 1) - 1;
          if (curHost <= 0) this.perHost.delete(hostKey);
          else this.perHost.set(hostKey, curHost);
        }
      },
    };
  }

  stats() {
    return {
      globalActive: this.globalActive,
      maxGlobal: this.maxGlobal,
      maxPerIp: this.maxPerIp,
      maxPerHost: this.maxPerHost,
    };
  }
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class BoundedTtlCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();

  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries = 200,
  ) {}

  get(key: string): T | null {
    const hit = this.store.get(key);
    if (!hit) return null;
    if (hit.expiresAt <= Date.now()) {
      this.store.delete(key);
      return null;
    }
    // Refresh LRU order
    this.store.delete(key);
    this.store.set(key, hit);
    return hit.value;
  }

  set(key: string, value: T, customTtlMs?: number): void {
    const now = Date.now();
    if (this.store.has(key)) this.store.delete(key);
    this.store.set(key, { value, expiresAt: now + (customTtlMs ?? this.ttlMs) });
    while (this.store.size > this.maxEntries) {
      const oldest = this.store.keys().next().value;
      if (oldest === undefined) break;
      this.store.delete(oldest);
    }
  }

  size(): number {
    return this.store.size;
  }
}

// Ephemeral in-memory domain auth header vault (never written to disk or localStorage).
export interface VaultHeaderEntry {
  host: string;
  headers: Record<string, string>;
  expiresAt: number;
}

const ALLOWED_VAULT_HEADERS = new Set(['authorization', 'cookie', 'referer', 'user-agent', 'x-api-key']);

export class SessionAuthVault {
  private readonly sessions = new Map<string, Map<string, VaultHeaderEntry>>();
  private readonly ttlMs = 4 * 60 * 60 * 1000; // 4 hours max

  createSession(): string {
    const token = crypto.randomBytes(24).toString('hex');
    this.sessions.set(token, new Map());
    return token;
  }

  private sanitizeHost(raw: string): string | null {
    const trimmed = raw.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0].split(':')[0];
    if (!trimmed || !/^[a-z0-9.-]+$/.test(trimmed) || trimmed.length > 200) return null;
    if (trimmed === 'localhost' || trimmed === '127.0.0.1') return null;
    return trimmed;
  }

  setEntry(token: string, rawHost: string, rawHeaders: Record<string, unknown>): VaultHeaderEntry | null {
    const session = this.sessions.get(token);
    if (!session) return null;
    const host = this.sanitizeHost(rawHost);
    if (!host) return null;
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawHeaders)) {
      const lk = k.trim().toLowerCase();
      if (!ALLOWED_VAULT_HEADERS.has(lk)) continue;
      if (typeof v !== 'string') continue;
      const val = v.replace(/[\r\n]/g, '').trim().slice(0, 4096);
      if (val) headers[lk] = val;
    }
    if (Object.keys(headers).length === 0) return null;
    const entry: VaultHeaderEntry = { host, headers, expiresAt: Date.now() + this.ttlMs };
    session.set(host, entry);
    return entry;
  }

  deleteEntry(token: string, rawHost: string): boolean {
    const session = this.sessions.get(token);
    if (!session) return false;
    const host = this.sanitizeHost(rawHost);
    if (!host) return false;
    return session.delete(host);
  }

  clearSession(token: string): void {
    this.sessions.delete(token);
  }

  listHosts(token: string): Array<{ host: string; headerNames: string[]; expiresAt: number }> {
    const session = this.sessions.get(token);
    if (!session) return [];
    const now = Date.now();
    const out: Array<{ host: string; headerNames: string[]; expiresAt: number }> = [];
    for (const [h, entry] of session) {
      if (entry.expiresAt <= now) {
        session.delete(h);
        continue;
      }
      out.push({ host: entry.host, headerNames: Object.keys(entry.headers), expiresAt: entry.expiresAt });
    }
    return out;
  }

  resolveHeaders(token: string | undefined, hostname: string): Record<string, string> {
    if (!token) return {};
    const session = this.sessions.get(token);
    if (!session) return {};
    const now = Date.now();
    const lh = hostname.toLowerCase();
    for (const [h, entry] of session) {
      if (entry.expiresAt <= now) {
        session.delete(h);
        continue;
      }
      if (lh === h || lh.endsWith(`.${h}`)) {
        return { ...entry.headers };
      }
    }
    return {};
  }
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyHmacSignature(secret: string, bodyText: string, providedSig: string): boolean {
  if (!secret || !providedSig) return false;
  const normalized = providedSig.trim().replace(/^sha256=/i, '').toLowerCase();
  const expected = crypto.createHmac('sha256', secret).update(bodyText, 'utf8').digest('hex');
  return timingSafeEqualStr(normalized, expected);
}
