import { invalidateRolePermissionTemplatesCache } from './strategies/jwt.strategy';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { DesktopSyncService } from '../sync/desktop-sync.service';
import { AuthService } from './auth.service';

jest.mock('bcryptjs', () => ({
  compare: jest.fn(),
  hash: jest.fn().mockResolvedValue('hashed-password'),
}));

jest.mock('@inversiones/database', () => ({
  prisma: {
    systemSettings: { findUnique: jest.fn().mockResolvedValue(null) },
    user: {
      findFirst: jest.fn(),
      create: jest.fn(),
      findUnique: jest.fn(),
    },
    authSession: {
      create: jest.fn(),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
      updateManyAndReturn: jest.fn(),
    },
    $transaction: jest.fn(),
  },
}));

import * as bcrypt from 'bcryptjs';
import { prisma } from '@inversiones/database';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

describe('AuthService', () => {
  let service: AuthService;
  const desktopSync = { loginViaCloudAndSync: jest.fn() };
  const originalDesktop = process.env.IWM_DESKTOP;

  const mockUser = {
    id: '1',
    name: 'Test User',
    username: 'testuser',
    email: 'testuser@usuarios.local',
    role: 'ADMIN',
    active: true,
  };

  beforeEach(async () => {
    delete process.env.IWM_DESKTOP;
    invalidateRolePermissionTemplatesCache();
    jest.mocked(prisma.systemSettings.findUnique).mockResolvedValue(null);
    desktopSync.loginViaCloudAndSync.mockReset().mockResolvedValue(undefined);
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(prisma));
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: DesktopSyncService, useValue: desktopSync },
        {
          provide: JwtService,
          useValue: { sign: jest.fn().mockReturnValue('mock-token') },
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  afterEach(() => {
    if (originalDesktop === undefined) delete process.env.IWM_DESKTOP;
    else process.env.IWM_DESKTOP = originalDesktop;
    jest.clearAllMocks();
  });

  describe('login', () => {
    it('syncs an empty desktop before creating a persistent login session', async () => {
      process.env.IWM_DESKTOP = 'true';
      jest
        .mocked(prisma.user.findUnique)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(mockUser as any);
      jest
        .mocked(bcrypt.compare)
        .mockResolvedValueOnce(false as never)
        .mockResolvedValueOnce(true as never);
      const result = await service.login({ username: ' TestUser ', password: 'secret' });
      expect(desktopSync.loginViaCloudAndSync).toHaveBeenCalledWith('testuser', 'secret');
      expect(result.accessToken).toBe('mock-token');
      expect(result.refreshToken).toEqual(expect.any(String));
      expect(prisma.authSession.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ userId: mockUser.id }),
      });
    });

    it('uses matching local desktop credentials without cloud access', async () => {
      process.env.IWM_DESKTOP = 'true';
      jest.mocked(prisma.user.findUnique).mockResolvedValue(mockUser as any);
      jest.mocked(bcrypt.compare).mockResolvedValue(true as never);
      await service.login({ username: 'testuser', password: 'secret' });
      expect(desktopSync.loginViaCloudAndSync).not.toHaveBeenCalled();
    });

    it('never attempts cloud login on the web', async () => {
      jest.mocked(prisma.user.findUnique).mockResolvedValue(null);
      jest.mocked(bcrypt.compare).mockResolvedValue(false as never);
      await expect(service.login({ username: 'testuser', password: 'secret' })).rejects.toThrow(
        UnauthorizedException,
      );
      expect(desktopSync.loginViaCloudAndSync).not.toHaveBeenCalled();
    });

    it('should return token and user on valid credentials', async () => {
      jest.mocked(prisma.user.findUnique).mockResolvedValue(mockUser as any);
      jest.mocked(bcrypt.compare).mockResolvedValue(true as never);

      const dto: LoginDto = { username: 'testuser', password: 'password123' };
      const result = await service.login(dto);

      expect(result.accessToken).toBe('mock-token');
      expect(result.refreshToken).toEqual(expect.any(String));
      expect(result.user.email).toBe('testuser@usuarios.local');
      expect(prisma.authSession.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: mockUser.id,
          familyId: expect.any(String),
          tokenHash: expect.stringMatching(/^[a-f0-9]{64}$/),
          expiresAt: expect.any(Date),
        }),
      });
    });

    it('should throw UnauthorizedException on invalid password', async () => {
      jest.mocked(prisma.user.findUnique).mockResolvedValue(mockUser as any);
      jest.mocked(bcrypt.compare).mockResolvedValue(false as never);

      const dto: LoginDto = { username: 'testuser', password: 'wrong' };
      await expect(service.login(dto)).rejects.toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException when user not found', async () => {
      jest.mocked(prisma.user.findUnique).mockResolvedValue(null);
      jest.mocked(bcrypt.compare).mockResolvedValue(false as never);

      const dto: LoginDto = { username: 'nobody', password: 'password123' };
      await expect(service.login(dto)).rejects.toThrow(UnauthorizedException);
      expect(bcrypt.compare).toHaveBeenCalledWith(
        'password123',
        expect.stringMatching(/^\$2b\$10\$/),
      );
    });

    it('should throw UnauthorizedException when account is disabled', async () => {
      jest.mocked(prisma.user.findUnique).mockResolvedValue({ ...mockUser, active: false } as any);
      jest.mocked(bcrypt.compare).mockResolvedValue(true as never);

      const dto: LoginDto = { username: 'testuser', password: 'password123' };
      await expect(service.login(dto)).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('refresh', () => {
    it('rotates a valid refresh token and extends the active session', async () => {
      jest.mocked(prisma.authSession.findUnique).mockResolvedValue({
        id: 'session-1',
        userId: mockUser.id,
        familyId: '11111111-1111-4111-8111-111111111111',
        tokenHash: 'old-hash',
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: null,
        user: mockUser,
      } as any);
      jest.mocked(prisma.authSession.updateMany).mockResolvedValue({ count: 1 });

      const result = await service.refresh('a'.repeat(43));

      expect(result.accessToken).toBe('mock-token');
      expect(result.refreshToken).not.toBe('a'.repeat(43));
      expect(prisma.authSession.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ revokedAt: expect.any(Date) }) }),
      );
      expect(prisma.authSession.create).toHaveBeenLastCalledWith({
        data: expect.objectContaining({
          userId: mockUser.id,
          familyId: '11111111-1111-4111-8111-111111111111',
          tokenHash: expect.stringMatching(/^[a-f0-9]{64}$/),
          expiresAt: expect.any(Date),
        }),
      });
    });

    it('rejects expired or revoked refresh sessions', async () => {
      jest.mocked(prisma.authSession.findUnique).mockResolvedValue({
        expiresAt: new Date(Date.now() - 1),
        revokedAt: null,
        user: mockUser,
      } as any);

      await expect(service.refresh('b'.repeat(43))).rejects.toThrow(UnauthorizedException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rejects refresh sessions inactive for more than 7 days', async () => {
      jest.mocked(prisma.authSession.findUnique).mockResolvedValue({
        id: 'session-1',
        userId: mockUser.id,
        familyId: '11111111-1111-4111-8111-111111111111',
        tokenHash: 'old-hash',
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: null,
        lastUsedAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
        user: mockUser,
      } as any);

      await expect(service.refresh('e'.repeat(43))).rejects.toThrow(UnauthorizedException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rejects a token that loses the rotation race', async () => {
      jest.mocked(prisma.authSession.findUnique).mockResolvedValue({
        id: 'session-1',
        userId: mockUser.id,
        familyId: '11111111-1111-4111-8111-111111111111',
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: null,
        user: mockUser,
      } as any);
      jest.mocked(prisma.authSession.updateMany).mockResolvedValue({ count: 0 });

      await expect(service.refresh('c'.repeat(43))).rejects.toThrow(UnauthorizedException);
      expect(prisma.authSession.create).not.toHaveBeenCalled();
    });
  });

  describe('logout', () => {
    it('revokes the persisted refresh session', async () => {
      jest
        .mocked(prisma.authSession.updateManyAndReturn)
        .mockResolvedValue([{ userId: 'user-1' }] as any);

      await service.logout('d'.repeat(43));

      expect(prisma.authSession.updateManyAndReturn).toHaveBeenCalledWith({
        select: { userId: true },
        where: {
          tokenHash: expect.stringMatching(/^[a-f0-9]{64}$/),
          revokedAt: null,
        },
        data: { revokedAt: expect.any(Date) },
      });
    });
  });

  describe('register', () => {
    it('should register a new user and return session', async () => {
      jest.mocked(prisma.user.findUnique).mockResolvedValue(null);
      jest.mocked(prisma.user.create).mockResolvedValue(mockUser as any);

      const dto: RegisterDto = { name: 'Test User', username: 'testuser', password: 'password123' };
      const result = await service.register(dto);

      expect(result.accessToken).toBe('mock-token');
      expect(prisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ username: 'testuser' }),
        }),
      );
    });

    it('should throw ConflictException when username exists', async () => {
      jest.mocked(prisma.user.findUnique).mockResolvedValue(mockUser as any);

      const dto: RegisterDto = { name: 'Test User', username: 'testuser', password: 'password123' };
      await expect(service.register(dto)).rejects.toThrow(ConflictException);
    });
  });

  describe('getProfile', () => {
    it('should return user profile without sensitive fields', async () => {
      const profile = {
        id: '1',
        name: 'Test User',
        username: 'testuser',
        email: 'test@test.com',
        role: 'ADMIN',
        createdAt: new Date(),
      };
      jest.mocked(prisma.user.findUnique).mockResolvedValue(profile as any);

      const result = await service.getProfile('1');
      expect(result).toEqual(expect.objectContaining(profile));
      expect(result?.permissions['users.manage']).toBe(true);
    });
  });
  it('resolves the current template during refresh', async () => {
    jest.mocked(prisma.systemSettings.findUnique).mockResolvedValue({
      rolePermissionTemplates: { COLLECTOR: { 'loans.create': true } },
    } as any);
    jest.mocked(prisma.authSession.findUnique).mockResolvedValue({
      id: 'session',
      userId: '1',
      familyId: 'family',
      tokenHash: 'old',
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
      user: { ...mockUser, role: 'COLLECTOR', permissions: { 'payments.void': false } },
    } as any);
    jest.mocked(prisma.authSession.updateMany).mockResolvedValue({ count: 1 });
    const result = await service.refresh('a'.repeat(43));
    expect(result.user.permissions['loans.create']).toBe(true);
    expect(result.user.permissions['payments.void']).toBe(false);
  });

  it('returns fully resolved template permissions in login and profile responses', async () => {
    jest.mocked(prisma.systemSettings.findUnique).mockResolvedValue({
      rolePermissionTemplates: { SECRETARIA: { 'payments.void': true, 'loans.create': false } },
    } as any);
    jest.mocked(prisma.user.findUnique).mockResolvedValue({
      ...mockUser,
      role: 'SECRETARIA',
      permissions: { 'cash.view': false },
      passwordHash: 'hash',
    } as any);
    jest.mocked(bcrypt.compare).mockResolvedValue(true as never);
    const login = await service.login({ username: 'testuser', password: 'Secret12345' });
    const profile = await service.getProfile('1');
    for (const user of [login.user, profile!]) {
      expect(user.permissions['payments.void']).toBe(true);
      expect(user.permissions['loans.create']).toBe(false);
      expect(user.permissions['cash.view']).toBe(false);
      expect(Object.keys(user.permissions)).toHaveLength(58);
    }
  });
});
