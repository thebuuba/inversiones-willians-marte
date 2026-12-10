import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

interface HeaderRequest {
  headers?: Record<string, string | string[] | undefined>;
  ips?: string[];
  ip?: string;
}

function firstHeaderValue(value: string | string[] | undefined): string | undefined {
  if (!value) return undefined;
  const raw = Array.isArray(value) ? value[0] : value;
  const first = raw?.split(',')[0]?.trim();
  return first || undefined;
}

@Injectable()
export class CloudflareThrottlerGuard extends ThrottlerGuard {
  protected override getTracker(req: Record<string, unknown>): Promise<string> {
    const request = req as HeaderRequest;
    const cfIp = firstHeaderValue(request.headers?.['cf-connecting-ip']);
    if (cfIp) return Promise.resolve(cfIp);

    const forwarded = firstHeaderValue(request.headers?.['x-forwarded-for']);
    if (forwarded) return Promise.resolve(forwarded);

    const fallback = request.ips?.[0] ?? request.ip ?? 'unknown';
    return Promise.resolve(fallback);
  }
}
