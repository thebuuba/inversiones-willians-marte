import { CloudflareThrottlerStorage } from './cloudflare-throttler.guard';

describe('CloudflareThrottlerStorage', () => {
  let storage: CloudflareThrottlerStorage;
  let now: number;

  beforeEach(() => {
    now = 1_700_000_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    storage = new CloudflareThrottlerStorage();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('counts hits within the TTL and rounds remaining seconds up', async () => {
    expect(await storage.increment('ip', 60_000, 3, 60_000, 'default')).toEqual({
      totalHits: 1,
      timeToExpire: 60,
      isBlocked: false,
      timeToBlockExpire: 0,
    });
    now += 1001;
    expect(await storage.increment('ip', 60_000, 3, 60_000, 'default')).toEqual({
      totalHits: 2,
      timeToExpire: 59,
      isBlocked: false,
      timeToBlockExpire: 0,
    });
  });

  it('resets hits at the TTL boundary', async () => {
    await storage.increment('ip', 60_000, 3, 60_000, 'default');
    now += 60_000;
    expect(await storage.increment('ip', 60_000, 3, 60_000, 'default')).toEqual({
      totalHits: 1,
      timeToExpire: 60,
      isBlocked: false,
      timeToBlockExpire: 0,
    });
  });

  it('blocks only after exceeding the limit and preserves a block beyond the TTL', async () => {
    await storage.increment('ip', 1000, 1, 5000, 'default');
    expect(await storage.increment('ip', 1000, 1, 5000, 'default')).toEqual({
      totalHits: 2,
      timeToExpire: 1,
      isBlocked: true,
      timeToBlockExpire: 5,
    });
    now += 1001;
    expect(await storage.increment('ip', 1000, 1, 5000, 'default')).toEqual({
      totalHits: 2,
      timeToExpire: 0,
      isBlocked: true,
      timeToBlockExpire: 4,
    });
    now += 3999;
    expect(await storage.increment('ip', 1000, 1, 5000, 'default')).toEqual({
      totalHits: 1,
      timeToExpire: 1,
      isBlocked: false,
      timeToBlockExpire: 0,
    });
  });

  it('resets after a shorter block without waiting for the hit TTL', async () => {
    await storage.increment('ip', 60_000, 1, 2000, 'default');
    await storage.increment('ip', 60_000, 1, 2000, 'default');
    now += 2000;
    expect(await storage.increment('ip', 60_000, 1, 2000, 'default')).toEqual({
      totalHits: 1,
      timeToExpire: 60,
      isBlocked: false,
      timeToBlockExpire: 0,
    });
  });

  it('keeps keys and named throttlers independent', async () => {
    await storage.increment('ip', 60_000, 1, 60_000, 'default');
    await storage.increment('ip', 60_000, 1, 60_000, 'default');
    expect(await storage.increment('ip', 60_000, 1, 60_000, 'other')).toEqual(
      expect.objectContaining({ totalHits: 1, isBlocked: false }),
    );
    expect(await storage.increment('other', 60_000, 1, 60_000, 'default')).toEqual(
      expect.objectContaining({ totalHits: 1, isBlocked: false }),
    );
  });

  it('bounds storage and evicts expired entries without timers', async () => {
    const timeout = jest.spyOn(global, 'setTimeout');
    const interval = jest.spyOn(global, 'setInterval');
    await storage.increment('oldest', 60_000, 10, 60_000, 'default');
    for (let i = 0; i < 2000; i++) {
      await storage.increment(String(i), 60_000, 10, 60_000, 'default');
    }
    expect(storage['entries'].size).toBe(2000);
    expect(await storage.increment('oldest', 60_000, 10, 60_000, 'default')).toEqual(
      expect.objectContaining({ totalHits: 1 }),
    );
    now += 60_000;
    await storage.increment('new', 60_000, 10, 60_000, 'default');
    expect(storage['entries'].size).toBe(1);
    expect(timeout).not.toHaveBeenCalled();
    expect(interval).not.toHaveBeenCalled();
  });
});
