// Authenticated Share Bridge queue connecting browser extensions / companion shortcuts to the PowerFast web queue.
import crypto from 'node:crypto';
import { timingSafeEqualStr, verifyHmacSignature } from './security';

export interface BridgeQueueItem {
  id: string;
  url: string;
  title?: string;
  pageUrl?: string;
  source: string;
  receivedAt: number;
}

export class ShareBridge {
  private readonly items: BridgeQueueItem[] = [];
  private readonly maxItems = 100;
  private token: string;

  constructor(envToken?: string) {
    // Prefer configured env token; otherwise generate an ephemeral in-memory token.
    this.token = envToken && envToken.trim().length >= 16 ? envToken.trim() : crypto.randomBytes(24).toString('hex');
  }

  getToken(): string {
    return this.token;
  }

  rotateToken(): string {
    this.token = crypto.randomBytes(24).toString('hex');
    return this.token;
  }

  authorize(authHeader: string | undefined, signatureHeader: string | undefined, rawBody: string): boolean {
    if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
      const candidate = authHeader.slice(7).trim();
      if (candidate && timingSafeEqualStr(candidate, this.token)) return true;
    }
    if (signatureHeader && verifyHmacSignature(this.token, rawBody, signatureHeader)) {
      return true;
    }
    return false;
  }

  enqueue(input: { url: string; title?: string; pageUrl?: string; source?: string }): BridgeQueueItem {
    const item: BridgeQueueItem = {
      id: crypto.randomUUID(),
      url: input.url,
      title: input.title?.slice(0, 240),
      pageUrl: input.pageUrl?.slice(0, 1024),
      source: (input.source || 'extension').slice(0, 60),
      receivedAt: Date.now(),
    };
    this.items.push(item);
    while (this.items.length > this.maxItems) {
      this.items.shift();
    }
    return item;
  }

  drain(): BridgeQueueItem[] {
    if (this.items.length === 0) return [];
    const copy = [...this.items];
    this.items.length = 0;
    return copy;
  }

  pendingCount(): number {
    return this.items.length;
  }
}
