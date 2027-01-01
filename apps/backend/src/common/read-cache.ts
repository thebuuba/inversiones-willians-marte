import type { PortfolioScope } from './portfolio-scope';

const MAX_CACHE_ENTRIES = 200;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

interface InFlightEntry<T> {
  promise: Promise<T>;
  version: number;
}

const cache = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, InFlightEntry<unknown>>();
let generation = 0;

export function scopeCacheKey(scope: PortfolioScope): string {
  if (scope.isAdmin) return 'admin';
  if (scope.unrestricted) return `user:${scope.userId}:all`;
  const portfolios = [...scope.portfolioIds].sort().join(',');
  return `user:${scope.userId}:${portfolios}`;
}

export function invalidateReadCaches(): void {
  generation++;
  cache.clear();
  if (process.env.CLOUDFLARE_WORKER !== 'true') inFlight.clear();
}

export function cachedRead<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
  options?: { forceInTest?: boolean },
): Promise<T> {
  if (process.env.NODE_ENV === 'test' && !options?.forceInTest) {
    return loader();
  }

  const now = Date.now();
  const cached = cache.get(key);
  if (cached && cached.expiresAt > now) {
    return Promise.resolve(cached.value as T);
  }
  cache.delete(key);

  const isWorker = process.env.CLOUDFLARE_WORKER === 'true';
  if (!isWorker) {
    const existing = inFlight.get(key);
    if (existing && existing.version === generation) {
      return existing.promise as Promise<T>;
    }
  }

  const version = generation;
  const effectiveTtlMs = isWorker ? Math.min(ttlMs, 1_500) : ttlMs;
  const loaded = loader().then((value) => {
    if (version === generation) {
      cache.delete(key);
      if (cache.size >= MAX_CACHE_ENTRIES) {
        const oldest = cache.keys().next();
        if (!oldest.done) cache.delete(oldest.value);
      }
      cache.set(key, { value, expiresAt: Date.now() + effectiveTtlMs });
    }
    return value;
  });

  // Load in this request's I/O context; cache only the resolved value.
  if (isWorker) return loaded;

  const promise = loaded.finally(() => {
    if (inFlight.get(key)?.promise === promise) {
      inFlight.delete(key);
    }
  });

  inFlight.set(key, { promise, version });
  return promise;
}
