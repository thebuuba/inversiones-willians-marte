import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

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
  if (process.env.TRUST_PROXY === 'true' || process.env.CLOUDFLARE_WORKERS === 'true') {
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
