import { cachedRead, invalidateReadCaches, scopeCacheKey } from './read-cache';

describe('read-cache', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    invalidateReadCaches();
  });

  afterEach(() => {
    invalidateReadCaches();
    jest.useRealTimers();
  });

  it('bypasses cache in test environment unless forceInTest is set', async () => {
    const loader = jest.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    expect(await cachedRead('k', 20_000, loader)).toBe(1);
    expect(await cachedRead('k', 20_000, loader)).toBe(2);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('caches values until TTL expires when enabled', async () => {
    const loader = jest
      .fn()
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 2 });
    const opts = { forceInTest: true };

    expect(await cachedRead('reports:overview:admin', 20_000, loader, opts)).toEqual({
      count: 1,
    });
    jest.advanceTimersByTime(19_999);
    expect(await cachedRead('reports:overview:admin', 20_000, loader, opts)).toEqual({
      count: 1,
    });
    expect(loader).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(1);
    expect(await cachedRead('reports:overview:admin', 20_000, loader, opts)).toEqual({
      count: 2,
    });
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('deduplicates concurrent in-flight calls for the same key', async () => {
    let resolveLoader!: (value: string) => void;
    const loader = jest.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveLoader = resolve;
        }),
    );
    const opts = { forceInTest: true };

    const p1 = cachedRead('cash:day:2026-12-23', 20_000, loader, opts);
    const p2 = cachedRead('cash:day:2026-12-23', 20_000, loader, opts);
    const p3 = cachedRead('cash:day:2026-12-23', 20_000, loader, opts);

    resolveLoader('ledger');
    expect(await Promise.all([p1, p2, p3])).toEqual(['ledger', 'ledger', 'ledger']);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('does not cache rejected promises', async () => {
    const loader = jest
      .fn()
      .mockRejectedValueOnce(new Error('db timeout'))
      .mockResolvedValueOnce('ok');
    const opts = { forceInTest: true };

    await expect(cachedRead('fail-key', 20_000, loader, opts)).rejects.toThrow('db timeout');
    await expect(cachedRead('fail-key', 20_000, loader, opts)).resolves.toBe('ok');
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('loads Worker cache misses independently and caches resolved values', async () => {
    const original = process.env.CLOUDFLARE_WORKER;
    process.env.CLOUDFLARE_WORKER = 'true';
    try {
      let finishFirst!: (value: string) => void;
      let finishSecond!: (value: string) => void;
      const loader = jest
        .fn()
        .mockImplementationOnce(() => new Promise((resolve) => (finishFirst = resolve)))
        .mockImplementationOnce(() => new Promise((resolve) => (finishSecond = resolve)));
      const opts = { forceInTest: true };
      const first = cachedRead('worker', 20_000, loader, opts);
      const second = cachedRead('worker', 20_000, loader, opts);
      expect(first).not.toBe(second);
      expect(loader).toHaveBeenCalledTimes(2);

      finishSecond('second');
      expect(await second).toBe('second');
      expect(await cachedRead('worker', 20_000, loader, opts)).toBe('second');
      expect(loader).toHaveBeenCalledTimes(2);
      finishFirst('first');
      expect(await first).toBe('first');
      expect(await cachedRead('worker', 20_000, loader, opts)).toBe('first');
    } finally {
      if (original === undefined) delete process.env.CLOUDFLARE_WORKER;
      else process.env.CLOUDFLARE_WORKER = original;
    }
  });

  it('does not allow an in-flight read started before invalidation to populate stale data', async () => {
    let resolveFirst!: (value: string) => void;
    const firstLoader = jest.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveFirst = resolve;
        }),
    );
    const secondLoader = jest.fn().mockResolvedValue('fresh');
    const opts = { forceInTest: true };

    const stalePromise = cachedRead('clients:stats:admin', 20_000, firstLoader, opts);
    invalidateReadCaches();

    const freshResult = await cachedRead('clients:stats:admin', 20_000, secondLoader, opts);
    expect(freshResult).toBe('fresh');

    resolveFirst('stale');
    expect(await stalePromise).toBe('stale');

    expect(await cachedRead('clients:stats:admin', 20_000, jest.fn(), opts)).toBe('fresh');
    expect(firstLoader).toHaveBeenCalledTimes(1);
    expect(secondLoader).toHaveBeenCalledTimes(1);
  });

  it('builds deterministic scope cache keys', () => {
    expect(scopeCacheKey({ userId: 'u1', isAdmin: true, portfolioIds: ['b', 'a'] })).toBe('admin');
    expect(scopeCacheKey({ userId: 'u1', isAdmin: false, portfolioIds: ['b', 'a'] })).toBe(
      'user:u1:a,b',
    );
    expect(scopeCacheKey({ userId: 'u1', isAdmin: false, portfolioIds: ['a', 'b'] })).toBe(
      'user:u1:a,b',
    );
    expect(scopeCacheKey({ userId: 'u1', isAdmin: false, portfolioIds: [] })).toBe('user:u1:');
    expect(
      scopeCacheKey({ userId: 'u1', isAdmin: false, unrestricted: true, portfolioIds: [] }),
    ).toBe('user:u1:all');
  });
});
