import { invalidateJwtUserCache } from './strategies/jwt.strategy';
import {
  ConflictException,
  forwardRef,
  Inject,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import * as bcrypt from 'bcryptjs';
import { prisma } from '@inversiones/database';
import { resolveUserPermissions, type UserPermissions } from '@inversiones/shared';
import { DesktopSyncService } from '../sync/desktop-sync.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

const DUMMY_PASSWORD_HASH = '$2b$10$nS.iLnLwknJ.BwkYYIUrSepvR0dQ668/wJ92x.uuzyhmDqITylCf.';
const REFRESH_SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000;
const REFRESH_INACTIVITY_LIMIT_MS = 7 * 24 * 60 * 60 * 1000;

export type SessionUser = {
  id: string;
  name: string;
  username: string;
  email: string;
  role: string;
  permissions: UserPermissions;
  commissionRate: number | null;
};

export type SessionUserInput = {
  id: string;
  name: string;
  username: string;
  email: string;
  role: string;
  permissions?: unknown;
  commissionRate?: unknown;
};

function hasOwn(value: object, key: string) {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function normalizeCommissionRate(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function normalizeSessionUser(user: SessionUserInput): SessionUser {
  return {
    id: user.id,
    name: user.name,
    username: user.username,
    email: user.email,
    role: user.role,
    permissions: resolveUserPermissions(user.role, user.permissions),
    commissionRate: normalizeCommissionRate(user.commissionRate),
  };
}

function createRefreshToken() {
  return randomBytes(32).toString('base64url');
}

function hashRefreshToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

function getRefreshExpiry(now = new Date()) {
  return new Date(now.getTime() + REFRESH_SESSION_DURATION_MS);
}

@Injectable()
export class AuthService {
  constructor(
    private jwt: JwtService,
    @Optional()
    @Inject(forwardRef(() => DesktopSyncService))
    private readonly desktopSync?: DesktopSyncService,
  ) {}

  private createAccessSession(input: SessionUser) {
    const user = normalizeSessionUser(input);
    const payload = { sub: user.id, username: user.username, email: user.email, role: user.role };

    return {
      accessToken: this.jwt.sign(payload),
      user,
    };
  }

  private async createPersistentSession(input: SessionUserInput) {
    const user = normalizeSessionUser(input);
    const refreshToken = createRefreshToken();
    await prisma.authSession.create({
      data: {
        userId: user.id,
        familyId: randomUUID(),
        tokenHash: hashRefreshToken(refreshToken),
        expiresAt: getRefreshExpiry(),
      },
    });

    return { ...this.createAccessSession(user), refreshToken };
  }

  async createPersistentSessionForUser(user: SessionUserInput) {
    return this.createPersistentSession(user);
  }

  async login(dto: LoginDto) {
    const login = dto.username.trim().toLowerCase();
    const user = await prisma.user.findUnique({ where: { username: login } });
    const valid = await bcrypt.compare(dto.password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
    if (user && valid) {
      if (!user.active) throw new UnauthorizedException('Account is disabled');
      return this.createPersistentSession(user);
    }
    if (process.env.IWM_DESKTOP === 'true' && this.desktopSync) {
      await this.desktopSync.loginViaCloudAndSync(login, dto.password);
      const syncedUser = await prisma.user.findUnique({ where: { username: login } });
      const syncedValid = await bcrypt.compare(
        dto.password,
        syncedUser?.passwordHash ?? DUMMY_PASSWORD_HASH,
      );
      if (!syncedUser || !syncedValid) throw new UnauthorizedException('Invalid credentials');
      if (!syncedUser.active) throw new UnauthorizedException('Account is disabled');
      return this.createPersistentSession(syncedUser);
    }
    throw new UnauthorizedException('Invalid credentials');
  }

  async register(dto: RegisterDto) {
    const username = dto.username.trim().toLowerCase();
    const exists = await prisma.user.findUnique({ where: { username } });
    if (exists) throw new ConflictException('Nombre de usuario ya registrado');

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const user = await prisma.user.create({
      data: {
        name: dto.name.trim(),
        username,
        email: `${username}@usuarios.local`,
        passwordHash,
        role: 'COLLECTOR',
      },
    });

    return this.createAccessSession(normalizeSessionUser(user));
  }

  async refresh(refreshToken: string) {
    const tokenHash = hashRefreshToken(refreshToken);
    const session = await prisma.authSession.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            username: true,
            email: true,
            role: true,
            active: true,
            permissions: true,
            commissionRate: true,
          },
        },
      },
    });
    const now = new Date();
    if (!session) throw new UnauthorizedException('Session expired');

    const lastUsedAt = session.lastUsedAt ?? session.createdAt;
    const inactiveSinceRefresh =
      lastUsedAt && now.getTime() - lastUsedAt.getTime() > REFRESH_INACTIVITY_LIMIT_MS;

    if (
      session.revokedAt ||
      session.expiresAt <= now ||
      !session.user.active ||
      inactiveSinceRefresh
    ) {
      throw new UnauthorizedException('Session expired');
    }

    const nextRefreshToken = createRefreshToken();
    const nextTokenHash = hashRefreshToken(nextRefreshToken);

    const result = await prisma.$transaction(async (tx) => {
      const claimed = await tx.authSession.updateMany({
        where: {
          id: session.id,
          tokenHash,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: { revokedAt: now, lastUsedAt: now },
      });
      if (claimed.count !== 1) throw new UnauthorizedException('Session expired');

      await tx.authSession.create({
        data: {
          userId: session.userId,
          familyId: session.familyId,
          tokenHash: nextTokenHash,
          expiresAt: getRefreshExpiry(now),
        },
      });

      return {
        ...this.createAccessSession(normalizeSessionUser(session.user)),
        refreshToken: nextRefreshToken,
      };
    });
    invalidateJwtUserCache(session.userId);
    return result;
  }

  async logout(refreshToken: string) {
    const sessions = await prisma.authSession.updateManyAndReturn({
      select: { userId: true },
      where: { tokenHash: hashRefreshToken(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
    for (const session of sessions) invalidateJwtUserCache(session.userId);
  }

  async getProfile(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        role: true,
        permissions: true,
        commissionRate: true,
        createdAt: true,
      },
    });
    if (!user) return null;

    // Prisma always returns selected columns; keep old partial mocks compatible.
    if (!hasOwn(user, 'permissions') && !hasOwn(user, 'commissionRate')) return user;

    const { permissions, commissionRate, ...identity } = user;
    return {
      ...identity,
      permissions: resolveUserPermissions(user.role, permissions),
      commissionRate: normalizeCommissionRate(commissionRate),
    };
  }
}
