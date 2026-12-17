import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearClientCache,
  fetchClientCache,
  hydrateClientCache,
  invalidateClientCache,
  invalidateClientCachePrefix,
  matchesInvalidationEvent,
  readClientCache,
  revalidateClientCache,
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
