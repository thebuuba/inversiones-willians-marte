import { resolveUserPermissions } from '@inversiones/shared';
import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { hasPgPool, prisma } from '@inversiones/database';
import {
  invalidateJwtUserCache,
  invalidateRolePermissionTemplatesCache,
  loadRolePermissionTemplates,
  JwtStrategy,
} from './jwt.strategy';

jest.mock('@inversiones/database', () => ({
  hasPgPool: jest.fn().mockReturnValue(false),
  prisma: {
    $queryRaw: jest.fn(),
    systemSettings: { findUnique: jest.fn().mockResolvedValue(null) },
    user: { findUnique: jest.fn() },
  },
}));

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
    permissions: resolveUserPermissions('COLLECTOR'),
    commissionRate: null,
    portfolioIds: [],
  };
  const find = jest.mocked(prisma.user.findUnique);

  beforeEach(() => {
    jest.useFakeTimers();
    jest.mocked(hasPgPool).mockReturnValue(false);
    jest.mocked(prisma.systemSettings.findUnique).mockReset().mockResolvedValue(null);
    find.mockReset().mockResolvedValue(user as any);
  });

  afterEach(() => {
    invalidateRolePermissionTemplatesCache();
    jest.useRealTimers();
  });

  it('reuses only the validated database identity', async () => {
    await strategy.validate(payload);
    jest.advanceTimersByTime(29_999);
    expect(await strategy.validate(payload)).toEqual(user);
    expect(find).toHaveBeenCalledTimes(1);
  });

  it('queries again at the TTL boundary', async () => {
    await strategy.validate(payload);
    jest.advanceTimersByTime(30_000);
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
    await Promise.resolve();
    await Promise.resolve();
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

  it('loads Worker cache misses independently and reuses resolved identities', async () => {
    const original = process.env.CLOUDFLARE_WORKER;
    process.env.CLOUDFLARE_WORKER = 'true';
    try {
      let finishFirst!: (value: any) => void;
      let finishSecond!: (value: any) => void;
      find
        .mockImplementationOnce(() => new Promise((resolve) => (finishFirst = resolve)) as any)
        .mockImplementationOnce(() => new Promise((resolve) => (finishSecond = resolve)) as any);

      const first = strategy.validate(payload);
      const second = strategy.validate(payload);
      await Promise.resolve();
      await Promise.resolve();
      expect(find).toHaveBeenCalledTimes(2);

      // The second request can finish while the first request is still pending.
      finishSecond(user);
      expect(await second).toEqual(user);
      expect(await strategy.validate(payload)).toEqual(user);
      expect(find).toHaveBeenCalledTimes(2);
      finishFirst(user);
      expect(await first).toEqual(user);
    } finally {
      if (original === undefined) delete process.env.CLOUDFLARE_WORKER;
      else process.env.CLOUDFLARE_WORKER = original;
    }
  });
  it('resolves templates, honors overrides and invalidates cached users when templates change', async () => {
    find.mockResolvedValue({ ...user, permissions: { 'cash.view': false } } as any);
    jest.mocked(prisma.systemSettings.findUnique).mockResolvedValue({
      rolePermissionTemplates: { COLLECTOR: { 'cash.view': true, 'loans.create': true } },
    } as any);
    const first = await strategy.validate(payload);
    expect(first.permissions['loans.create']).toBe(true);
    expect(first.permissions['cash.view']).toBe(false);
    jest.mocked(prisma.systemSettings.findUnique).mockResolvedValue({
      rolePermissionTemplates: { COLLECTOR: { 'loans.create': false } },
    } as any);
    invalidateRolePermissionTemplatesCache();
    expect((await strategy.validate(payload)).permissions['loans.create']).toBe(false);
    expect(find).toHaveBeenCalledTimes(2);
  });

  it('uses a lightweight TTL for role templates', async () => {
    await loadRolePermissionTemplates();
    await loadRolePermissionTemplates();
    expect(prisma.systemSettings.findUnique).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(30_000);
    await loadRolePermissionTemplates();
    expect(prisma.systemSettings.findUnique).toHaveBeenCalledTimes(2);
  });

  it('loads templates and resolves JWT permissions through the raw SQL adapter', async () => {
    jest.mocked(hasPgPool).mockReturnValue(true);
    jest
      .mocked(prisma.$queryRaw)
      .mockResolvedValueOnce([
        {
          rolePermissionTemplates: { SECRETARIO: { 'loans.create': false, 'payments.void': true } },
        },
      ])
      .mockResolvedValueOnce([{ ...user, role: 'SECRETARIO', permissions: null }]);
    const result = await strategy.validate(payload);
    expect(result.permissions['loans.create']).toBe(false);
    expect(result.permissions['payments.void']).toBe(true);
    expect(result.permissions['scope.allPortfolios']).toBe(true);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
  });
});
