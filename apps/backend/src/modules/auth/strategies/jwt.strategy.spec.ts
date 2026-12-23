import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { prisma } from '@inversiones/database';
import { invalidateJwtUserCache, JwtStrategy } from './jwt.strategy';

jest.mock('@inversiones/database', () => ({ prisma: { user: { findUnique: jest.fn() } } }));

describe('JwtStrategy', () => {
  const strategy = new JwtStrategy(new ConfigService({ JWT_SECRET: 'test' }));
  const payload = { sub: 'u1', username: 'ana', email: 'ana@example.com', role: 'ADMIN' };
  const user = {
    id: 'u1',
    name: 'Ana',
    username: payload.username,
    email: payload.email,
    role: 'COLLECTOR',
    active: true,
  };
  const find = jest.mocked(prisma.user.findUnique);

  beforeEach(() => {
    jest.useFakeTimers();
    find.mockReset().mockResolvedValue(user as any);
  });

  afterEach(() => {
    invalidateJwtUserCache();
    jest.useRealTimers();
  });

  it('reuses only the validated database identity', async () => {
    await strategy.validate(payload);
    jest.advanceTimersByTime(59_999);
    expect(await strategy.validate(payload)).toEqual(user);
    expect(find).toHaveBeenCalledTimes(1);
  });

  it('queries again at the TTL boundary', async () => {
    await strategy.validate(payload);
    jest.advanceTimersByTime(60_000);
    await strategy.validate(payload);
    expect(find).toHaveBeenCalledTimes(2);
  });

  it('reloads an invalidated user', async () => {
    await strategy.validate(payload);
    invalidateJwtUserCache(payload.sub);
    await strategy.validate(payload);
    expect(find).toHaveBeenCalledTimes(2);
  });

  it('does not restore an entry invalidated during a read', async () => {
    const pending = strategy.validate(payload);
    invalidateJwtUserCache(payload.sub);
    await pending;
    await strategy.validate(payload);
    expect(find).toHaveBeenCalledTimes(2);
  });

  it.each([null, { ...user, active: false }])('rejects and never caches %p', async (record) => {
    find.mockResolvedValue(record as any);
    await expect(strategy.validate(payload)).rejects.toThrow(UnauthorizedException);
    await expect(strategy.validate(payload)).rejects.toThrow(UnauthorizedException);
    expect(find).toHaveBeenCalledTimes(2);
  });

  it('deduplicates concurrent lookups for the same user after cache expiry', async () => {
    let resolveUser!: (value: any) => void;
    find.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveUser = resolve;
        }) as any,
    );

    const calls = [
      strategy.validate(payload),
      strategy.validate(payload),
      strategy.validate(payload),
    ];
    resolveUser(user);
    const results = await Promise.all(calls);

    expect(results).toEqual([user, user, user]);
    expect(find).toHaveBeenCalledTimes(1);
    expect(results[0]).not.toBe(results[1]);
  });

  it('evicts the oldest of more than 500 users', async () => {
    await strategy.validate(payload);
    for (let i = 0; i < 500; i++) {
      await strategy.validate({ ...payload, sub: String(i) });
    }
    await strategy.validate(payload);
    expect(find).toHaveBeenCalledTimes(502);
  });
});
