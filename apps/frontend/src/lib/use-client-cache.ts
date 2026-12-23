'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchClientCache,
  invalidateClientCache,
  matchesInvalidationEvent,
  readClientCache,
  revalidateClientCacheKey,
  revalidateClientCachePrefix,
  subscribeClientCacheInvalidation,
} from './client-cache';
import { emitNetworkEvent, STALE_DATA_EVENT } from './network-status';

const defaultTTL = 300_000;

interface ClientCacheState<T> {
  key: string;
  data: T | null;
  loading: boolean;
  error: string;
}

export function useClientCache<T>(
  key: string,
  fetcher: () => Promise<T>,
  ttl = defaultTTL,
  errorMessage = 'Error al cargar datos',
  keepPreviousData = false,
): { data: T | null; loading: boolean; error: string; retry: () => void } {
  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<ClientCacheState<T>>(() => {
    const cached = readClientCache<T>(key);
    return {
      key,
      data: cached?.data ?? null,
      loading: !cached,
      error: '',
    };
  });

  const retry = useCallback(() => {
    const existing = readClientCache<T>(key);
    invalidateClientCache(key);
    setState((prev) => {
      const keptData = prev.key === key ? prev.data : (existing?.data ?? null);
      return {
        key,
        data: keptData,
        loading: keptData === null,
        error: '',
      };
    });
    setAttempt((n) => n + 1);
  }, [key]);

  useEffect(() => {
    return subscribeClientCacheInvalidation((event) => {
      if (event.type === 'clear') return;
      if (matchesInvalidationEvent(key, event)) {
        setAttempt((n) => n + 1);
      }
    });
  }, [key]);

  useEffect(() => {
    let cancelled = false;
    const cached = readClientCache<T>(key);

    if (cached && !cached.stale) {
      queueMicrotask(() => {
        if (cancelled) return;
        setState((prev) =>
          prev.key === key && prev.data === cached.data && !prev.loading && !prev.error
            ? prev
            : { key, data: cached.data, loading: false, error: '' },
        );
      });
      return () => {
        cancelled = true;
      };
    }

    fetchClientCache(key, () => fetcherRef.current(), ttl)
      .then((result) => {
        if (cancelled) return;
        setState({ key, data: result, loading: false, error: '' });
      })
      .catch(() => {
        if (cancelled) return;
        if (cached) emitNetworkEvent(STALE_DATA_EVENT);
        setState((prev) => {
          const fallbackData = cached?.data ?? (prev.key === key ? prev.data : null);
          return {
            key,
            data: fallbackData,
            loading: false,
            error: errorMessage,
          };
        });
      });

    return () => {
      cancelled = true;
    };
  }, [attempt, errorMessage, key, ttl]);

  if (state.key === key) {
    return { ...state, retry };
  }

  const cached = readClientCache<T>(key);
  const resolvedData = cached?.data ?? (keepPreviousData ? state.data : null);
  return {
    data: resolvedData,
    loading: resolvedData === null,
    error: '',
    retry,
  };
}

export function useCacheRevalidationVersion(keys: string | readonly string[]): number {
  const keySignature = typeof keys === 'string' ? keys : keys.join('\0');
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const keyList = keySignature ? keySignature.split('\0') : [];
    if (keyList.length === 0) return undefined;
    return subscribeClientCacheInvalidation((event) => {
      if (event.type === 'clear') return;
      if (keyList.some((key) => matchesInvalidationEvent(key, event))) {
        setVersion((n) => n + 1);
      }
    });
  }, [keySignature]);

  return version;
}

export function invalidateCache(key: string) {
  revalidateClientCacheKey(key);
}

export function invalidateCachePrefix(prefix: string) {
  revalidateClientCachePrefix(prefix);
}
