import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { hasPgPool, prisma, runPgTransaction } from '@inversiones/database';
import { invalidateRolePermissionTemplatesCache } from '../auth/strategies/jwt.strategy';
import { UsersService } from './users.service';
import * as bcrypt from 'bcryptjs';

jest.mock('bcryptjs', () => ({ hash: jest.fn().mockResolvedValue('hashed-password') }));
jest.mock('@inversiones/database', () => ({
  hasPgPool: jest.fn().mockReturnValue(false),
  runPgTransaction: jest.fn(),
  Prisma: {
    DbNull: null,
    sql: (strings: TemplateStringsArray, ...values: unknown[]) => ({ strings, values }),
    join: (values: unknown[]) => ({ values }),
  },
  prisma: {
    user: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      count: jest.fn(),
    },
    systemSettings: { findUnique: jest.fn(), upsert: jest.fn() },
    portfolio: { findMany: jest.fn() },
    userPortfolio: { findMany: jest.fn(), deleteMany: jest.fn(), createMany: jest.fn() },
    auditLog: { create: jest.fn() },
    authSession: { updateMany: jest.fn() },
    $queryRaw: jest.fn(),
    $executeRaw: jest.fn(),
    $transaction: jest.fn(),
  },
}));

const admin = { id: 'admin', role: 'ADMIN' };
const office = { id: 'office', role: 'SECRETARIA' };
const record = {
  id: 'u1',
  name: 'Ana',
  username: 'ana',
  email: 'ana@usuarios.local',
  role: 'COLLECTOR',
  active: true,
  permissions: null,
  commissionRate: null,
  createdAt: new Date('2026-01-01'),
  portfolioAssignments: [{ portfolioId: 'p1' }],
};
const dto = {
  name: ' Ana ',
  username: ' ANA ',
  password: 'Secret12345',
  role: 'SECRETARIA' as const,
};

function rawText(call: unknown[]) {
  const query = call[0] as TemplateStringsArray | { strings: TemplateStringsArray };
  return Array.isArray(query)
    ? query.join('?')
    : (query as { strings: TemplateStringsArray }).strings.join('?');
}

describe('UsersService RBAC', () => {
  const service = new UsersService();
  beforeEach(() => {
    jest.clearAllMocks();
    invalidateRolePermissionTemplatesCache();
    jest.mocked(hasPgPool).mockReturnValue(false);
    jest
      .mocked(prisma.$transaction)
      .mockImplementation((callback: any) =>
        typeof callback === 'function'
          ? (callback as (tx: typeof prisma) => Promise<any>)(prisma)
          : Promise.all(callback as Promise<unknown>[]),
      );
    jest
      .mocked(runPgTransaction)
      .mockImplementation((callback: any) =>
        (callback as (tx: typeof prisma) => Promise<any>)(prisma),
      );
    jest.mocked(prisma.systemSettings.findUnique).mockResolvedValue(null);
    jest.mocked(prisma.user.findUnique).mockResolvedValue(record as any);
    jest.mocked(prisma.user.findMany).mockResolvedValue([]);
    jest.mocked(prisma.user.update).mockResolvedValue(record as any);
    jest.mocked(prisma.userPortfolio.findMany).mockResolvedValue([]);
  });

  it('returns only the directory columns', async () => {
    jest
      .mocked(prisma.user.findMany)
      .mockResolvedValue([{ id: 'u1', name: 'Ana', role: 'COLLECTOR', active: true }] as any);
    const result = await service.directory();
    expect(result[0]).not.toHaveProperty('email');
    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ select: { id: true, name: true, role: true, active: true } }),
    );
  });

  it('resolves list permissions from role templates and overrides with metadata', async () => {
    jest
      .mocked(prisma.systemSettings.findUnique)
      .mockResolvedValue({ rolePermissionTemplates: { COLLECTOR: { 'cash.view': true } } } as any);
    jest
      .mocked(prisma.user.findMany)
      .mockResolvedValue([{ ...record, permissions: { canVoidPayments: true } }] as any);
    const [user] = await service.findAll();
    expect(user.permissions['cash.view']).toBe(true);
    expect(user.rawPermissions).toEqual({ 'payments.void': true });
    expect(user.isCustomized).toBe(true);
    expect(user.portfolioIds).toEqual(['p1']);
    expect(user.totalPermissionsCount).toBe(51);
    expect(user.activePermissionsCount).toBeGreaterThan(0);
  });

  it('creates office users, normalizes overrides and assigns portfolios atomically', async () => {
    jest.mocked(prisma.user.findUnique).mockResolvedValue(null);
    jest.mocked(prisma.user.create).mockResolvedValue({ ...record, role: 'SECRETARIA' } as any);
    jest.mocked(prisma.portfolio.findMany).mockResolvedValue([{ id: 'p1' }] as any);
    await service.create(
      { ...dto, permissions: { canCloseCash: true, invalid: true }, portfolioIds: ['p1', 'p1'] },
      office,
    );
    expect(bcrypt.hash).toHaveBeenCalledWith(dto.password, 10);
    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          username: 'ana',
          role: 'SECRETARIA',
          permissions: { 'cash.closeSession': true },
        }),
      }),
    );
    expect(prisma.userPortfolio.createMany).toHaveBeenCalledWith({
      data: [{ userId: 'u1', portfolioId: 'p1' }],
    });
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'USER_CREATED' }),
    });
  });

  it('only allows ADMIN actors to create ADMIN users', async () => {
    await expect(service.create({ ...dto, role: 'ADMIN' }, office)).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('only allows ADMIN actors to modify or deactivate ADMIN users or promote users', async () => {
    jest.mocked(prisma.user.findUnique).mockResolvedValue({ ...record, role: 'ADMIN' } as any);
    await expect(service.update('u1', { name: 'Changed' }, office)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.toggleActive('u1', office)).rejects.toThrow(ForbiddenException);
    jest.mocked(prisma.user.findUnique).mockResolvedValue(record as any);
    await expect(service.update('u1', { role: 'ADMIN' }, office)).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it.each(['demote', 'deactivate'])(
    'protects the last active administrator: %s',
    async (operation) => {
      jest.mocked(prisma.user.findUnique).mockResolvedValue({ ...record, role: 'ADMIN' } as any);
      jest.mocked(prisma.user.count).mockResolvedValue(1);
      await expect(
        operation === 'demote'
          ? service.update('u1', { role: 'SECRETARIO' }, admin)
          : service.toggleActive('u1', admin),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
        isolationLevel: 'Serializable',
      });
    },
  );

  it('retries serialization conflicts when protecting administrators', async () => {
    jest.mocked(prisma.$transaction).mockRejectedValueOnce({ code: 'P2034' });
    jest.mocked(prisma.user.findUnique).mockResolvedValue({ ...record, role: 'ADMIN' } as any);
    jest.mocked(prisma.user.count).mockResolvedValue(1);
    await expect(service.toggleActive('u1', admin)).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
  });

  it('changes passwords with cost 10 and revokes sessions without logging secrets', async () => {
    await service.update('u1', { password: 'NewPassword123' }, admin);
    expect(bcrypt.hash).toHaveBeenCalledWith('NewPassword123', 10);
    expect(prisma.authSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'u1', revokedAt: null } }),
    );
    const audit = JSON.stringify(jest.mocked(prisma.auditLog.create).mock.calls);
    expect(audit).not.toContain('NewPassword123');
    expect(audit).not.toContain('hashed-password');
    await expect(service.update('u1', { password: 'short' }, admin)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('revokes sessions and audits the exact role change', async () => {
    jest.mocked(prisma.user.update).mockResolvedValue({ ...record, role: 'SECRETARIO' } as any);
    await service.update('u1', { role: 'SECRETARIO' }, admin);
    expect(prisma.authSession.updateMany).toHaveBeenCalled();
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'USER_ROLE_CHANGED',
        oldValues: { role: 'COLLECTOR' },
        newValues: { role: 'SECRETARIO' },
      }),
    });
  });

  it('audits only changed permission overrides', async () => {
    jest.mocked(prisma.user.findUnique).mockResolvedValue({
      ...record,
      permissions: { 'cash.view': false, 'payments.void': true },
    } as any);
    jest.mocked(prisma.user.update).mockResolvedValue({
      ...record,
      permissions: { 'cash.view': true, 'payments.void': true },
    } as any);
    await service.update(
      'u1',
      { permissions: { 'cash.view': true, 'payments.void': true } },
      admin,
    );
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'USER_PERMISSIONS_UPDATED',
        oldValues: { 'cash.view': false },
        newValues: { 'cash.view': true },
      }),
    });
  });

  it('resets overrides to the role and deactivates with revocation', async () => {
    await service.update('u1', { resetPermissionsToRole: true }, admin);
    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { permissions: null } }),
    );
    await service.toggleActive('u1', admin);
    expect(prisma.authSession.updateMany).toHaveBeenCalled();
  });

  it.each(['SECRETARIA', 'SECRETARIO', 'COLLECTOR'])('allows assignments for %s', async (role) => {
    jest.mocked(prisma.user.findUnique).mockResolvedValue({ ...record, role } as any);
    await expect(service.getPortfolioAssignments('u1')).resolves.toEqual({ portfolioIds: [] });
  });

  it('rejects assignments for ADMIN users', async () => {
    jest.mocked(prisma.user.findUnique).mockResolvedValue({ ...record, role: 'ADMIN' } as any);
    await expect(service.getPortfolioAssignments('u1')).rejects.toThrow(BadRequestException);
    await expect(service.updatePortfolioAssignments('u1', [], admin.id)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('clears overrides equal to the previous template so unmodified users inherit future changes', async () => {
    jest.mocked(prisma.user.findMany).mockResolvedValue([
      { id: 'unchanged', permissions: { 'cash.view': true } },
      { id: 'custom', permissions: { 'payments.void': true } },
    ] as any);
    await service.updateRoleTemplate('SECRETARIA', { permissions: { 'cash.view': false } }, admin);
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['unchanged'] } },
      data: { permissions: null },
    });
  });

  it('updates templates without clearing overrides by default; reset mode clears only the selected role', async () => {
    await service.updateRoleTemplate('SECRETARIA', { permissions: { 'cash.view': false } }, admin);
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
    await service.updateRoleTemplate(
      'SECRETARIO',
      { permissions: { 'cash.view': true }, applyMode: 'reset_all_role_users' },
      admin,
    );
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { role: 'SECRETARIO' },
      data: { permissions: null },
    });
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'ROLE_TEMPLATE_UPDATED' }),
    });
    await expect(service.updateRoleTemplate('ADMIN', { permissions: {} }, admin)).rejects.toThrow(
      BadRequestException,
    );
  });

  describe('raw SQL adapter', () => {
    beforeEach(() => {
      jest.mocked(hasPgPool).mockReturnValue(true);
      jest.mocked(prisma.$queryRaw).mockReset();
    });

    it('lists users with full resolved permissions and returns a lightweight directory', async () => {
      jest
        .mocked(prisma.$queryRaw)
        .mockResolvedValueOnce([{ rolePermissionTemplates: { COLLECTOR: { 'cash.view': true } } }])
        .mockResolvedValueOnce([{ ...record, portfolioIds: ['p1'] }])
        .mockResolvedValueOnce([{ id: 'u1', name: 'Ana', role: 'COLLECTOR', active: true }]);
      const [user] = await service.findAll();
      expect(user.permissions['cash.view']).toBe(true);
      expect(user.portfolioIds).toEqual(['p1']);
      const directory = await service.directory();
      expect(directory[0]).not.toHaveProperty('permissions');
      expect(rawText(jest.mocked(prisma.$queryRaw).mock.calls[2])).not.toContain('email');
    });

    it('creates a SECRETARIO with normalized overrides via a serializable transaction', async () => {
      jest
        .mocked(prisma.$queryRaw)
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ ...record, role: 'SECRETARIO' }]);
      await service.create(
        { ...dto, role: 'SECRETARIO', permissions: { canCloseCash: true } },
        admin,
      );
      expect(runPgTransaction).toHaveBeenCalledWith(expect.any(Function), {
        isolationLevel: 'Serializable',
      });
      expect(rawText(jest.mocked(prisma.$queryRaw).mock.calls[2])).toContain('INSERT INTO users');
      expect(jest.mocked(prisma.$queryRaw).mock.calls[2]).toContain('{"cash.closeSession":true}');
    });

    it.each(['demote', 'deactivate'])('protects last ADMIN in raw SQL: %s', async (operation) => {
      if (operation === 'demote') jest.mocked(prisma.$queryRaw).mockResolvedValueOnce([]);
      jest
        .mocked(prisma.$queryRaw)
        .mockResolvedValueOnce([{ ...record, role: 'ADMIN' }])
        .mockResolvedValueOnce([{ count: 1 }]);
      await expect(
        operation === 'demote'
          ? service.update('u1', { role: 'SECRETARIO' }, admin)
          : service.toggleActive('u1', admin),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.$executeRaw).not.toHaveBeenCalled();
    });

    it('revokes sessions after role changes using raw SQL', async () => {
      jest
        .mocked(prisma.$queryRaw)
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([record])
        .mockResolvedValueOnce([{ ...record, role: 'SECRETARIO' }]);
      await service.update('u1', { role: 'SECRETARIO', password: 'NewPassword123' }, admin);
      expect(
        jest
          .mocked(prisma.$executeRaw)
          .mock.calls.some((c) => rawText(c).includes('UPDATE auth_sessions')),
      ).toBe(true);
      expect(
        jest.mocked(prisma.$executeRaw).mock.calls.some((c) => c.includes('USER_ROLE_CHANGED')),
      ).toBe(true);
    });

    it('persists templates and resets only the selected role using raw SQL', async () => {
      jest
        .mocked(prisma.$queryRaw)
        .mockResolvedValueOnce([{ rolePermissionTemplates: { COLLECTOR: { 'cash.view': false } } }])
        .mockResolvedValueOnce([]);
      await service.updateRoleTemplate(
        'SECRETARIO',
        { permissions: { 'cash.view': true }, applyMode: 'reset_all_role_users' },
        admin,
      );
      const calls = jest.mocked(prisma.$executeRaw).mock.calls;
      expect(rawText(calls[0])).toContain('ON CONFLICT');
      expect(rawText(calls[1])).toContain('WHERE role =');
      expect(calls[1]).toContain('SECRETARIO');
      expect(calls[2]).toContain('ROLE_TEMPLATE_UPDATED');
    });
  });
});
