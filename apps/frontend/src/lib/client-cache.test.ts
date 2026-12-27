import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearClientCache,
  fetchClientCache,
  flushClientCachePersistence,
  hydrateClientCache,
  invalidateClientCache,
  invalidateClientCachePrefix,
  matchesInvalidationEvent,
  readClientCache,
  revalidateClientCache,
  revalidateClientCacheKey,
  revalidateClientCachePrefix,
  subscribeClientCacheInvalidation,
  writeClientCache,
  type CacheInvalidationEvent,
} from './client-cache.ts';

function installStorage(entries: Record<string, string> = {}) {
  const storage = new Map(Object.entries(entries));
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      get length() {
        return storage.size;
      },
      key: (index: number) => [...storage.keys()][index] ?? null,
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
      },
      removeItem: (key: string) => {
        storage.delete(key);
      },
    },
  });
  return {
    storage,
    restore: () => {
      if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
      else delete (globalThis as { localStorage?: unknown }).localStorage;
    },
  };
}

test('returns expired cached data as stale while it is revalidated', () => {
  clearClientCache();
  writeClientCache('clients', ['cached client'], 1_000, 10_000);

  assert.deepEqual(readClientCache('clients', 11_001), {
    data: ['cached client'],
    stale: true,
  });
});

test('returns cached data as fresh before its ttl expires', () => {
  clearClientCache();
  writeClientCache('clients', ['cached client'], 1_000, 10_000);

  assert.deepEqual(readClientCache('clients', 10_999), {
    data: ['cached client'],
    stale: false,
  });
});

test('deduplicates in-flight requests for the same key', async () => {
  clearClientCache();
  let calls = 0;

  const [first, second] = await Promise.all([
    fetchClientCache('loans', async () => {
      calls += 1;
      return ['fresh loan'];
    }, 1_000),
    fetchClientCache('loans', async () => {
      calls += 1;
      return ['duplicate loan'];
    }, 1_000),
  ]);

  assert.equal(calls, 1);
  assert.deepEqual(first, ['fresh loan']);
  assert.deepEqual(second, ['fresh loan']);
});

test('does not write an invalidated in-flight result back into cache', async () => {
  clearClientCache();
  let resolveRequest: (value: string[]) => void = () => undefined;
  const request = fetchClientCache(
    'loans',
    () => new Promise<string[]>((resolve) => {
      resolveRequest = resolve;
    }),
    1_000,
  );

  await Promise.resolve();
  invalidateClientCache('loans');
  resolveRequest(['stale loan']);
  assert.deepEqual(await request, ['stale loan']);
  assert.equal(readClientCache('loans'), null);
});

test('invalidates all cache variants with a prefix', () => {
  clearClientCache();
  writeClientCache('clients::0', ['page 1'], 1_000);
  writeClientCache('clients:ana:0', ['search'], 1_000);
  writeClientCache('loans::0', ['loan'], 1_000);

  invalidateClientCachePrefix('clients:');

  assert.equal(readClientCache('clients::0'), null);
  assert.equal(readClientCache('clients:ana:0'), null);
  assert.deepEqual(readClientCache('loans::0')?.data, ['loan']);
});

test('revalidation marks cached entries stale without dropping their painted data', () => {
  clearClientCache();
  writeClientCache('clients', ['cached client'], 60_000, 10_000);
  assert.equal(readClientCache('clients', 10_001)?.stale, false);

  revalidateClientCache();

  assert.deepEqual(readClientCache('clients', 10_001), {
    data: ['cached client'],
    stale: true,
  });
});

test('revalidation clears in-flight requests so a post-sync refetch starts fresh', async () => {
  clearClientCache();
  let calls = 0;
  let resolveFirst: (value: string[]) => void = () => undefined;
  const first = fetchClientCache(
    'loans',
    () => new Promise<string[]>((resolve) => {
      calls += 1;
      resolveFirst = resolve;
    }),
    1_000,
  );

  await Promise.resolve();
  revalidateClientCache();
  const second = fetchClientCache('loans', async () => {
    calls += 1;
    return ['fresh loan'];
  }, 1_000);

  resolveFirst(['stale loan']);

  assert.deepEqual(await first, ['stale loan']);
  assert.deepEqual(await second, ['fresh loan']);
  assert.equal(calls, 2);
  assert.deepEqual(readClientCache('loans')?.data, ['fresh loan']);
});

test('revalidation notifies subscribers with an event that matches every key', () => {
  clearClientCache();
  const events: CacheInvalidationEvent[] = [];
  const unsubscribe = subscribeClientCacheInvalidation((event) => {
    events.push(event);
  });

  revalidateClientCache();
  unsubscribe();

  assert.deepEqual(events, [{ type: 'revalidate' }]);
  assert.equal(matchesInvalidationEvent('clients::0', { type: 'revalidate' }), true);
  assert.equal(matchesInvalidationEvent('dashboard-overview', { type: 'revalidate' }), true);
});

test('revalidateClientCacheKey marks one key stale, keeps its data, and notifies subscribers', () => {
  clearClientCache();
  const events: CacheInvalidationEvent[] = [];
  const unsubscribe = subscribeClientCacheInvalidation((event) => {
    events.push(event);
  });
  writeClientCache('client:7', { id: 7 }, 60_000, 10_000);
  writeClientCache('clients::ALL:0:10', { data: [] }, 60_000, 10_000);

  revalidateClientCacheKey('client:7');
  unsubscribe();

  assert.deepEqual(readClientCache('client:7', 10_001), {
    data: { id: 7 },
    stale: true,
  });
  assert.equal(readClientCache('clients::ALL:0:10', 10_001)?.stale, false);
  assert.deepEqual(events, [{ type: 'key', key: 'client:7' }]);
});

test('revalidateClientCacheKey cancels matching in-flight deduplication', async () => {
  clearClientCache();
  let calls = 0;
  let resolveFirst: (value: string[]) => void = () => undefined;
  const first = fetchClientCache(
    'client:7',
    () => new Promise<string[]>((resolve) => {
      calls += 1;
      resolveFirst = resolve;
    }),
    1_000,
  );

  await Promise.resolve();
  revalidateClientCacheKey('client:7');
  const second = fetchClientCache('client:7', async () => {
    calls += 1;
    return ['fresh client'];
  }, 1_000);

  resolveFirst(['stale client']);

  assert.deepEqual(await first, ['stale client']);
  assert.deepEqual(await second, ['fresh client']);
  assert.equal(calls, 2);
  assert.deepEqual(readClientCache('client:7')?.data, ['fresh client']);
});

test('revalidateClientCachePrefix marks every matching key stale, keeps data, and cancels in-flight dedup', async () => {
  clearClientCache();
  const events: CacheInvalidationEvent[] = [];
  const unsubscribe = subscribeClientCacheInvalidation((event) => {
    events.push(event);
  });
  writeClientCache('clients::ALL:0:10', ['fresh list'], 60_000, 10_000);
  writeClientCache('client:7', { id: 7 }, 60_000, 10_000);
  writeClientCache('loans::recent:0', { data: [] }, 60_000, 10_000);

  let calls = 0;
  let resolveFirst: (value: string[]) => void = () => undefined;
  const first = fetchClientCache(
    'clients::ALL:0:10:inflight',
    () => new Promise<string[]>((resolve) => {
      calls += 1;
      resolveFirst = resolve;
    }),
    1_000,
  );
  await Promise.resolve();

  revalidateClientCachePrefix('clients:');
  const second = fetchClientCache('clients::ALL:0:10:inflight', async () => {
    calls += 1;
    return ['fresh page'];
  }, 1_000);
  resolveFirst(['stale page']);
  await Promise.all([first, second]);
  unsubscribe();

  assert.deepEqual(calls, 2);
  assert.deepEqual(readClientCache('clients::ALL:0:10', 10_001), {
    data: ['fresh list'],
    stale: true,
  });
  assert.equal(readClientCache('client:7', 10_001)?.stale, false);
  assert.equal(readClientCache('loans::recent:0', 10_001)?.stale, false);
  assert.deepEqual(events, [{ type: 'prefix', prefix: 'clients:' }]);
});

test('hydrateClientCache loads persisted entries as stale with their data preserved', () => {
  clearClientCache();
  const { restore } = installStorage({
    'iwm:client-cache:v1:user-a': JSON.stringify({
      entries: {
        clients: { data: ['persisted client'], updatedAt: 5_000 },
        'dashboard-overview': { data: { dashboard: { activeLoans: 3 } }, updatedAt: 4_000 },
      },
    }),
  });
  try {
    hydrateClientCache('user-a');

    assert.deepEqual(readClientCache('clients', 1), {
      data: ['persisted client'],
      stale: true,
    });
    assert.equal(
      readClientCache<{ dashboard: { activeLoans: number } }>('dashboard-overview', 1)?.data
        .dashboard.activeLoans,
      3,
    );
  } finally {
    clearClientCache();
    restore();
  }
});

test('hydrateClientCache does not overwrite fresher in-memory entries', () => {
  clearClientCache();
  const { restore } = installStorage({
    'iwm:client-cache:v1:user-a': JSON.stringify({
      entries: {
        clients: { data: ['persisted client'], updatedAt: 5_000 },
      },
    }),
  });
  try {
    writeClientCache('clients', ['fresh ram client'], 60_000, 10_000);
    hydrateClientCache('user-a');

    assert.deepEqual(readClientCache('clients', 10_001), {
      data: ['fresh ram client'],
      stale: false,
    });
  } finally {
    clearClientCache();
    restore();
  }
});

test('flushClientCachePersistence immediately persists and re-hydrates pending cache data', () => {
  clearClientCache();
  const { storage, restore } = installStorage();
  try {
    hydrateClientCache('user-a');
    writeClientCache('clients', ['rapid reload client'], 60_000, 10_000);

    flushClientCachePersistence();

    const persisted = JSON.parse(storage.get('iwm:client-cache:v1:user-a') ?? '{}') as {
      entries?: Record<string, { data?: unknown }>;
    };
    assert.deepEqual(persisted.entries?.clients?.data, ['rapid reload client']);

    hydrateClientCache('user-b');
    hydrateClientCache('user-a');
    assert.deepEqual(readClientCache('clients')?.data, ['rapid reload client']);
    assert.equal(readClientCache('clients')?.stale, true);
  } finally {
    clearClientCache();
    restore();
  }
});

test('hydrateClientCache isolates cached data between different users', () => {
  clearClientCache();
  const { restore } = installStorage({
    'iwm:client-cache:v1:user-a': JSON.stringify({
      entries: { clients: { data: ['user A'], updatedAt: 1 } },
    }),
    'iwm:client-cache:v1:user-b': JSON.stringify({
      entries: { clients: { data: ['user B'], updatedAt: 2 } },
    }),
  });
  try {
    hydrateClientCache('user-a');
    assert.deepEqual(readClientCache('clients')?.data, ['user A']);

    hydrateClientCache('user-b');
    assert.deepEqual(readClientCache('clients')?.data, ['user B']);

    hydrateClientCache('user-a');
    assert.deepEqual(readClientCache('clients')?.data, ['user A']);
  } finally {
    clearClientCache();
    restore();
  }
});

test('clearClientCache removes every persisted user namespace but keeps unrelated storage', () => {
  clearClientCache();
  const { storage, restore } = installStorage({
    'iwm:client-cache:v1:user-a': '{}',
    'iwm:client-cache:v1:user-b': '{}',
    auth: '{"token":"token"}',
  });
  try {
    hydrateClientCache('user-a');
    clearClientCache();

    assert.equal(storage.has('iwm:client-cache:v1:user-a'), false);
    assert.equal(storage.has('iwm:client-cache:v1:user-b'), false);
    assert.equal(storage.get('auth'), '{"token":"token"}');
  } finally {
    restore();
  }
});
