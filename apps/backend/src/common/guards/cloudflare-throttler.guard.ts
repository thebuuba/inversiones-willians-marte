import { Injectable } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerStorage } from '@nestjs/throttler';

interface ThrottleEntry {
  totalHits: number;
  expiresAt: number;
  blockedUntil: number;
}

/** Fixed TTL windows, with lazy expiry so no request-owned timers are retained. */
export class CloudflareThrottlerStorage implements ThrottlerStorage {
  private readonly entries = new Map<string, ThrottleEntry>();
  private readonly maxEntries = 2000;

  increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): ReturnType<ThrottlerStorage['increment']> {
    const now = Date.now();
    for (const [entryKey, entry] of this.entries) {
      // A block must survive even if its hit window has already expired.
      if (entry.expiresAt <= now && entry.blockedUntil <= now) {
        this.entries.delete(entryKey);
      }
    }

    const storageKey = JSON.stringify([throttlerName, key]);
    let entry = this.entries.get(storageKey);
    if (!entry || (entry.blockedUntil > 0 && entry.blockedUntil <= now)) {
      if (!entry && this.entries.size >= this.maxEntries) {
        const oldest = this.entries.keys().next();
        if (!oldest.done) this.entries.delete(oldest.value);
      }
      entry = { totalHits: 0, expiresAt: now + ttl, blockedUntil: 0 };
      this.entries.set(storageKey, entry);
    }

    if (entry.blockedUntil <= now) {
      entry.totalHits++;
      if (entry.totalHits > limit) entry.blockedUntil = now + blockDuration;
    }

    return Promise.resolve({
      totalHits: entry.totalHits,
      timeToExpire: Math.max(0, Math.ceil((entry.expiresAt - now) / 1000)),
      isBlocked: entry.blockedUntil > now,
      timeToBlockExpire: Math.max(0, Math.ceil((entry.blockedUntil - now) / 1000)),
    });
  }
}

interface HeaderRequest {
  headers?: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
  ips?: string[];
  ip?: string;
}

function firstHeaderValue(value: string | string[] | undefined): string | undefined {
  if (!value) return undefined;
  const raw = Array.isArray(value) ? value[0] : value;
  const first = raw?.split(',')[0]?.trim();
  return first || undefined;
}

function isTrustedProxyBoundary(): boolean {
  if (process.env.TRUST_PROXY === 'true' || process.env.CLOUDFLARE_WORKER === 'true') {
    return true;
  }
  return typeof (globalThis as { WebSocketPair?: unknown }).WebSocketPair !== 'undefined';
}

@Injectable()
export class CloudflareThrottlerGuard extends ThrottlerGuard {
  protected override getTracker(req: Record<string, unknown>): Promise<string> {
    const request = req as HeaderRequest;

    if (isTrustedProxyBoundary()) {
      const cfIp = firstHeaderValue(request.headers?.['cf-connecting-ip']);
      if (cfIp) return Promise.resolve(cfIp);

      const forwarded = firstHeaderValue(request.headers?.['x-forwarded-for']);
      if (forwarded) return Promise.resolve(forwarded);
    }

    const socketIp = request.ip ?? request.socket?.remoteAddress ?? 'unknown';
    return Promise.resolve(socketIp);
  }
}
