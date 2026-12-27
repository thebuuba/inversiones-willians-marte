interface ClientCacheEntry<T> {
  data: T;
  expiry: number;
  updatedAt: number;
}

interface ClientCacheResult<T> {
  data: T;
  stale: boolean;
}

export type CacheInvalidationEvent =
  | { type: 'key'; key: string }
  | { type: 'prefix'; prefix: string }
  | { type: 'clear' }
  | { type: 'revalidate' };

type CacheInvalidationListener = (event: CacheInvalidationEvent) => void;

const STORAGE_PREFIX = 'iwm:client-cache:v1:';
const PERSIST_DEBOUNCE_MS = 200;
const MAX_PERSISTED_BYTES = 4_500_000;
const MAX_ENTRY_BYTES = 1_200_000;

const cache = new Map<string, ClientCacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();
const listeners = new Set<CacheInvalidationListener>();

let activeUserId: string | null = null;
let persistTimer: ReturnType<typeof setTimeout> | undefined;
let lifecycleListenersRegistered = false;

function emitInvalidation(event: CacheInvalidationEvent) {
  for (const listener of listeners) {
    listener(event);
  }
}

export function subscribeClientCacheInvalidation(listener: CacheInvalidationListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function matchesInvalidationEvent(key: string, event: CacheInvalidationEvent): boolean {
  if (event.type === 'revalidate') return true;
  if (event.type === 'clear') return true;
  if (event.type === 'key') return key === event.key;
  return key.startsWith(event.prefix);
}

function flushPersist() {
  if (persistTimer !== undefined) clearTimeout(persistTimer);
  persistTimer = undefined;
  if (!activeUserId || typeof localStorage === 'undefined') return;

  const entries: Record<string, { data: unknown; updatedAt: number }> = {};
  const ordered = [...cache.entries()].sort((a, b) => b[1].updatedAt - a[1].updatedAt);
  let totalBytes = 0;

  for (const [key, entry] of ordered) {
    const value = { data: entry.data, updatedAt: entry.updatedAt };
    let entryJson: string;
    try {
      entryJson = JSON.stringify(value);
    } catch {
      continue;
    }
    if (entryJson.length > MAX_ENTRY_BYTES) continue;
    if (totalBytes + entryJson.length > MAX_PERSISTED_BYTES) break;
    entries[key] = value;
    totalBytes += entryJson.length;
  }

  try {
    localStorage.setItem(STORAGE_PREFIX + activeUserId, JSON.stringify({ entries }));
  } catch {
    // Ignore quota errors or restricted storage; the in-memory cache keeps working.
  }
}

export function flushClientCachePersistence(): void {
  if (persistTimer !== undefined) flushPersist();
}

function registerPersistenceLifecycleListeners() {
  if (lifecycleListenersRegistered
    || typeof window === 'undefined'
    || typeof window.addEventListener !== 'function') return;

  lifecycleListenersRegistered = true;
  window.addEventListener('pagehide', flushClientCachePersistence);
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushClientCachePersistence();
    });
  }
}

registerPersistenceLifecycleListeners();

function schedulePersist() {
  if (!activeUserId || typeof localStorage === 'undefined') return;
  if (persistTimer !== undefined) clearTimeout(persistTimer);
  persistTimer = setTimeout(flushPersist, PERSIST_DEBOUNCE_MS);
  (persistTimer as unknown as { unref?: () => void }).unref?.();
}

export function hydrateClientCache(userId: string | null | undefined): void {
  if (!userId || typeof localStorage === 'undefined') return;
  if (activeUserId === userId) return;

  if (activeUserId !== null && activeUserId !== userId) {
    if (persistTimer !== undefined) {
      clearTimeout(persistTimer);
      persistTimer = undefined;
    }
    cache.clear();
    inflight.clear();
  }

  activeUserId = userId;

  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + userId);
    if (!raw) return;
    const parsed = JSON.parse(raw) as {
      entries?: Record<string, { data?: unknown; updatedAt?: number }>;
    };
    if (!parsed?.entries || typeof parsed.entries !== 'object') return;
    for (const [key, entry] of Object.entries(parsed.entries)) {
      if (cache.has(key)) continue;
      if (!entry || typeof entry !== 'object') continue;
      cache.set(key, {
        data: entry.data,
        expiry: 0,
        updatedAt: typeof entry.updatedAt === 'number' ? entry.updatedAt : 0,
      });
    }
  } catch {
    // Ignore unavailable or corrupted storage; the live session stays in memory.
  }
}

export function readClientCache<T>(
  key: string,
  now = Date.now(),
): ClientCacheResult<T> | null {
  const cached = cache.get(key) as ClientCacheEntry<T> | undefined;
  if (!cached) return null;

  return {
    data: cached.data,
    stale: now >= cached.expiry,
  };
}

export function writeClientCache<T>(
  key: string,
  data: T,
  ttl: number,
  now = Date.now(),
) {
  cache.set(key, { data, expiry: now + ttl, updatedAt: now });
  schedulePersist();
}

export function fetchClientCache<T>(
  key: string,
  fetcher: () => Promise<T>,
  ttl: number,
): Promise<T> {
  const pending = inflight.get(key) as Promise<T> | undefined;
  if (pending) return pending;

  const request = Promise.resolve()
    .then(fetcher)
    .then((result) => {
      if (inflight.get(key) === request) {
        writeClientCache(key, result, ttl);
      }
      return result;
    })
    .finally(() => {
      if (inflight.get(key) === request) {
        inflight.delete(key);
      }
    });

  inflight.set(key, request);
  return request;
}

export function invalidateClientCache(key: string) {
  cache.delete(key);
  inflight.delete(key);
  schedulePersist();
  emitInvalidation({ type: 'key', key });
}

export function invalidateClientCachePrefix(prefix: string) {
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
  for (const key of inflight.keys()) {
    if (key.startsWith(prefix)) inflight.delete(key);
  }
  schedulePersist();
  emitInvalidation({ type: 'prefix', prefix });
}

export function revalidateClientCacheKey(key: string) {
  const entry = cache.get(key);
  if (entry) {
    entry.expiry = 0;
  }
  inflight.delete(key);
  emitInvalidation({ type: 'key', key });
}

export function revalidateClientCachePrefix(prefix: string) {
  for (const [key, entry] of cache) {
    if (key.startsWith(prefix)) entry.expiry = 0;
  }
  for (const key of inflight.keys()) {
    if (key.startsWith(prefix)) inflight.delete(key);
  }
  emitInvalidation({ type: 'prefix', prefix });
}

export function clearClientCache() {
  if (persistTimer !== undefined) {
    clearTimeout(persistTimer);
    persistTimer = undefined;
  }
  activeUserId = null;
  cache.clear();
  inflight.clear();
  try {
    if (typeof localStorage !== 'undefined') {
      const keys: string[] = [];
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        if (key && key.startsWith(STORAGE_PREFIX)) keys.push(key);
      }
      for (const key of keys) localStorage.removeItem(key);
    }
  } catch {
    // Ignore unavailable or restricted storage.
  }
  emitInvalidation({ type: 'clear' });
}

export function revalidateClientCache() {
  for (const entry of cache.values()) {
    entry.expiry = 0;
  }
  inflight.clear();
  emitInvalidation({ type: 'revalidate' });
}
