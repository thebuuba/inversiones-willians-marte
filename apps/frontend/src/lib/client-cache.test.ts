import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearClientCache,
  fetchClientCache,
  invalidateClientCache,
  invalidateClientCachePrefix,
  matchesInvalidationEvent,
  readClientCache,
  revalidateClientCache,
  subscribeClientCacheInvalidation,
  writeClientCache,
  type CacheInvalidationEvent,
} from './client-cache.ts';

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
