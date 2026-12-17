import { ConflictException } from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import { BackupService } from '../backup/backup.service';
import { SetupService } from './setup.service';

jest.mock('bcryptjs', () => ({
  hash: jest.fn().mockResolvedValue('hashed-password'),
}));

jest.mock('@inversiones/database', () => ({
  prisma: {
    user: { count: jest.fn() },
    systemSettings: { findUnique: jest.fn() },
    $transaction: jest.fn(),
  },
}));

import * as bcrypt from 'bcryptjs';
import { prisma } from '@inversiones/database';
import { InitializeSetupDto } from './dto/initialize-setup.dto';

describe('SetupService', () => {
  const auth = { createPersistentSessionForUser: jest.fn() };
  const backup = { restoreArchive: jest.fn() };
  let service: SetupService;
  const originalDesktop = process.env.IWM_DESKTOP;

  const tx = {
    user: { count: jest.fn(), create: jest.fn() },
    systemSettings: { upsert: jest.fn() },
    loanProduct: { count: jest.fn(), createMany: jest.fn() },
  };

  const adminUser = {
    id: 'user-1',
    name: 'Ana',
    username: 'admin',
    email: 'admin@local.iwm',
    role: 'ADMIN',
    active: true,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.IWM_DESKTOP = undefined;
    tx.user.count.mockResolvedValue(0);
    tx.user.create.mockResolvedValue(adminUser);
    tx.systemSettings.upsert.mockResolvedValue({ id: 1 });
    tx.loanProduct.count.mockResolvedValue(0);
    tx.loanProduct.createMany.mockResolvedValue({ count: 3 });
    (prisma.$transaction as unknown as jest.Mock).mockImplementation(
      async (callback: (client: unknown) => Promise<unknown>) => callback(tx),
    );
    service = new SetupService(auth as unknown as AuthService, backup as unknown as BackupService);
  });

  afterEach(() => {
    if (originalDesktop === undefined) delete process.env.IWM_DESKTOP;
    else process.env.IWM_DESKTOP = originalDesktop;
  });

  describe('getStatus', () => {
    it('reports needsSetup when there are no users', async () => {
      jest.mocked(prisma.user.count).mockResolvedValue(0);
      jest.mocked(prisma.systemSettings.findUnique).mockResolvedValue(null);

      await expect(service.getStatus()).resolves.toEqual({
        needsSetup: true,
        desktopMode: false,
        hasUsers: false,
        companyName: 'Inversiones Willians Marte',
      });
    });

    it('reports configured company and desktop mode', async () => {
      process.env.IWM_DESKTOP = 'true';
      jest.mocked(prisma.user.count).mockResolvedValue(2);
      jest.mocked(prisma.systemSettings.findUnique).mockResolvedValue({
        id: 1,
        companyName: 'Mi Oficina',
      } as never);

      await expect(service.getStatus()).resolves.toEqual({
        needsSetup: false,
        desktopMode: true,
        hasUsers: true,
        companyName: 'Mi Oficina',
      });
    });
  });

  describe('initialize', () => {
    const dto: InitializeSetupDto = {
      adminName: ' Ana ',
      adminUsername: ' Admin.User ',
      adminPassword: 'password123',
      companyName: 'Mi Oficina',
      companyPhone: '809-555-0101',
      companyAddress: 'Santo Domingo',
    };

    it('creates the admin, settings, default products and a persistent session', async () => {
      const session = { accessToken: 'token', refreshToken: 'refresh', user: adminUser };
      auth.createPersistentSessionForUser.mockResolvedValue(session);

      const result = await service.initialize(dto);

      expect(result).toBe(session);
      expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
        isolationLevel: 'Serializable',
      });
      expect(bcrypt.hash).toHaveBeenCalledWith('password123', 10);
      expect(tx.user.create).toHaveBeenCalledWith({
        data: {
          name: 'Ana',
          username: 'admin.user',
          email: 'admin.user@local.iwm',
          passwordHash: 'hashed-password',
          role: 'ADMIN',
        },
      });
      expect(tx.systemSettings.upsert).toHaveBeenCalledWith({
        where: { id: 1 },
        update: {
          companyName: 'Mi Oficina',
          companyPhone: '809-555-0101',
          companyAddress: 'Santo Domingo',
        },
        create: {
          id: 1,
          companyName: 'Mi Oficina',
          companyPhone: '809-555-0101',
          companyAddress: 'Santo Domingo',
        },
      });
      expect(tx.loanProduct.createMany).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({ name: 'Interés Fijo Mensual 5%', interestRate: 5 }),
          expect.objectContaining({ name: 'Diario Flat 10%', interestRate: 10 }),
          expect.objectContaining({ name: 'Comercial Sobre Saldo 18%', interestRate: 18 }),
        ]),
      });
      expect(tx.loanProduct.createMany.mock.calls[0][0].data).toHaveLength(3);
      expect(auth.createPersistentSessionForUser).toHaveBeenCalledWith(adminUser);
    });

    it('uses the default company name and skips products when requested', async () => {
      auth.createPersistentSessionForUser.mockResolvedValue({ accessToken: 'token' });

      await service.initialize({ ...dto, companyName: undefined, seedDefaultProducts: false });

      expect(tx.systemSettings.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({ companyName: 'Inversiones Willians Marte' }),
        }),
      );
      expect(tx.loanProduct.count).not.toHaveBeenCalled();
      expect(tx.loanProduct.createMany).not.toHaveBeenCalled();
    });

    it('rejects initialization with 409 Conflict when users already exist', async () => {
      tx.user.count.mockResolvedValue(1);

      await expect(service.initialize(dto)).rejects.toBeInstanceOf(ConflictException);
      expect(tx.user.create).not.toHaveBeenCalled();
      expect(auth.createPersistentSessionForUser).not.toHaveBeenCalled();
    });
  });

  describe('restoreInitialBackup', () => {
    it('delegates to BackupService when no users exist', async () => {
      jest.mocked(prisma.user.count).mockResolvedValue(0);
      backup.restoreArchive.mockResolvedValue({ restoredCounts: { users: 1 }, restoredFiles: 0 });
      const buffer = Buffer.from('backup');

      await expect(service.restoreInitialBackup(buffer)).resolves.toEqual({
        restoredCounts: { users: 1 },
        restoredFiles: 0,
      });
      expect(backup.restoreArchive).toHaveBeenCalledWith(buffer);
    });

    it('blocks restore with 409 Conflict when users already exist', async () => {
      jest.mocked(prisma.user.count).mockResolvedValue(1);

      await expect(service.restoreInitialBackup(Buffer.from('backup'))).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(backup.restoreArchive).not.toHaveBeenCalled();
    });
  });
});
