import { invalidateJwtUserCache, loadRolePermissionTemplates } from './strategies/jwt.strategy';
import {
  ConflictException,
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import * as bcrypt from 'bcryptjs';
import { hasPgPool, prisma } from '@inversiones/database';
import {
  resolveUserPermissions,
  type RolePermissionTemplates,
  type UserPermissions,
} from '@inversiones/shared';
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

function normalizeCommissionRate(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function normalizeSessionUser(
  user: SessionUserInput,
  roleTemplates?: RolePermissionTemplates,
): SessionUser {
  return {
    id: user.id,
    name: user.name,
    username: user.username,
    email: user.email,
    role: user.role,
    permissions: resolveUserPermissions(user.role, user.permissions, roleTemplates),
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
    const user = normalizeSessionUser(input, await loadRolePermissionTemplates());
    const refreshToken = createRefreshToken();
    const familyId = randomUUID();
    const tokenHash = hashRefreshToken(refreshToken);
    const expiresAt = getRefreshExpiry();
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      await prisma.$executeRaw`
        INSERT INTO auth_sessions (id, user_id, family_id, token_hash, expires_at)
        VALUES (${randomUUID()}, ${user.id}, ${familyId}, ${tokenHash}, ${expiresAt})
      `;
    } else {
      await prisma.authSession.create({
        data: {
          userId: user.id,
          familyId,
          tokenHash,
          expiresAt,
        },
      });
    }

    return { ...this.createAccessSession(user), refreshToken };
  }

  async createPersistentSessionForUser(user: SessionUserInput) {
    return this.createPersistentSession(user);
  }

  private async findUserByUsername(username: string) {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const rows = await prisma.$queryRaw<
        Array<{
          id: string;
          name: string;
          username: string;
          email: string;
          passwordHash: string;
          role: string;
          permissions: unknown;
          commissionRate: number | null;
          active: boolean;
        }>
      >`
        SELECT id, name, username, email, password_hash AS "passwordHash",
          role::text AS role, permissions, commission_rate::float8 AS "commissionRate", active
        FROM users
        WHERE username = ${username}
        LIMIT 1
      `;
      return rows[0] ?? null;
    }
    return prisma.user.findUnique({ where: { username } });
  }

  async login(dto: LoginDto) {
    const login = dto.username.trim().toLowerCase();
    const user = await this.findUserByUsername(login);
    const valid = await bcrypt.compare(dto.password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
    if (user && valid) {
      if (!user.active) throw new UnauthorizedException('Account is disabled');
      return this.createPersistentSession(user);
    }
    if (process.env.IWM_DESKTOP === 'true' && this.desktopSync) {
      await this.desktopSync.loginViaCloudAndSync(login, dto.password);
      const syncedUser = await this.findUserByUsername(login);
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

  async register(dto: RegisterDto, actor?: { id: string; role: string }) {
    if (dto.role === 'ADMIN' && actor?.role !== 'ADMIN')
      throw new ForbiddenException('Solo un administrador puede crear administradores');
    const username = dto.username.trim().toLowerCase();
    const exists = await this.findUserByUsername(username);
    if (exists) throw new ConflictException('Nombre de usuario ya registrado');

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const name = dto.name.trim();
    const email = `${username}@usuarios.local`;
    const user =
      typeof hasPgPool === 'function' && hasPgPool()
        ? await prisma.$queryRaw<
            Array<{
              id: string;
              name: string;
              username: string;
              email: string;
              role: string;
              permissions: unknown;
              commissionRate: number | null;
            }>
          >`
              INSERT INTO users (id, name, username, email, password_hash, role, updated_at)
              VALUES (${randomUUID()}, ${name}, ${username}, ${email}, ${passwordHash}, ${dto.role ?? 'COLLECTOR'}::"UserRole", ${new Date()})
              RETURNING id, name, username, email, role::text AS role, permissions, commission_rate::float8 AS "commissionRate"
            `.then((rows) => rows[0])
        : await prisma.user.create({
            data: {
              name,
              username,
              email,
              passwordHash,
              role: dto.role ?? 'COLLECTOR',
            },
          });

    return this.createAccessSession(
      normalizeSessionUser(user, await loadRolePermissionTemplates()),
    );
  }

  async refresh(refreshToken: string) {
    const tokenHash = hashRefreshToken(refreshToken);
    const useDirectSql = typeof hasPgPool === 'function' && hasPgPool();
    const session = useDirectSql
      ? await prisma.$queryRaw<
          Array<{
            id: string;
            userId: string;
            familyId: string;
            tokenHash: string;
            expiresAt: Date | string;
            revokedAt: Date | string | null;
            lastUsedAt: Date | string | null;
            createdAt: Date | string;
            userName: string;
            userUsername: string;
            userEmail: string;
            userRole: string;
            userActive: boolean;
            userPermissions: unknown;
            userCommissionRate: number | null;
          }>
        >`
            SELECT s.id, s.user_id AS "userId", s.family_id AS "familyId",
              s.token_hash AS "tokenHash", s.expires_at AS "expiresAt",
              s.revoked_at AS "revokedAt", s.last_used_at AS "lastUsedAt",
              s.created_at AS "createdAt",
              u.name AS "userName", u.username AS "userUsername",
              u.email AS "userEmail", u.role::text AS "userRole",
              u.active AS "userActive", u.permissions AS "userPermissions",
              u.commission_rate::float8 AS "userCommissionRate"
            FROM auth_sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.token_hash = ${tokenHash}
            LIMIT 1
          `.then((rows) => {
          const row = rows[0];
          if (!row) return null;
          return {
            id: row.id,
            userId: row.userId,
            familyId: row.familyId,
            tokenHash: row.tokenHash,
            expiresAt: new Date(row.expiresAt),
            revokedAt: row.revokedAt ? new Date(row.revokedAt) : null,
            lastUsedAt: row.lastUsedAt ? new Date(row.lastUsedAt) : null,
            createdAt: new Date(row.createdAt),
            user: {
              id: row.userId,
              name: row.userName,
              username: row.userUsername,
              email: row.userEmail,
              role: row.userRole,
              active: Boolean(row.userActive),
              permissions: row.userPermissions,
              commissionRate: row.userCommissionRate,
            },
          };
        })
      : await prisma.authSession.findUnique({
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

    const roleTemplates = await loadRolePermissionTemplates();
    const nextRefreshToken = createRefreshToken();
    const nextTokenHash = hashRefreshToken(nextRefreshToken);
    const nextExpiresAt = getRefreshExpiry(now);

    const result = useDirectSql
      ? await (async () => {
          const claimed = await prisma.$queryRaw<Array<{ id: string }>>`
            UPDATE auth_sessions
            SET revoked_at = ${now}, last_used_at = ${now}
            WHERE id = ${session.id}
              AND token_hash = ${tokenHash}
              AND revoked_at IS NULL
              AND expires_at > ${now}
            RETURNING id
          `;
          if (claimed.length !== 1) throw new UnauthorizedException('Session expired');

          await prisma.$executeRaw`
            INSERT INTO auth_sessions (id, user_id, family_id, token_hash, expires_at)
            VALUES (${randomUUID()}, ${session.userId}, ${session.familyId}, ${nextTokenHash}, ${nextExpiresAt})
          `;

          return {
            ...this.createAccessSession(normalizeSessionUser(session.user, roleTemplates)),
            refreshToken: nextRefreshToken,
          };
        })()
      : await prisma.$transaction(async (tx) => {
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
              expiresAt: nextExpiresAt,
            },
          });

          return {
            ...this.createAccessSession(normalizeSessionUser(session.user, roleTemplates)),
            refreshToken: nextRefreshToken,
          };
        });
    invalidateJwtUserCache(session.userId);
    return result;
  }

  async logout(refreshToken: string) {
    const tokenHash = hashRefreshToken(refreshToken);
    const now = new Date();
    const sessions =
      typeof hasPgPool === 'function' && hasPgPool()
        ? await prisma.$queryRaw<Array<{ userId: string }>>`
            UPDATE auth_sessions
            SET revoked_at = ${now}
            WHERE token_hash = ${tokenHash} AND revoked_at IS NULL
            RETURNING user_id AS "userId"
          `
        : await prisma.authSession.updateManyAndReturn({
            select: { userId: true },
            where: { tokenHash, revokedAt: null },
            data: { revokedAt: now },
          });
    for (const session of sessions) invalidateJwtUserCache(session.userId);
  }

  async getProfile(userId: string) {
    const user =
      typeof hasPgPool === 'function' && hasPgPool()
        ? await prisma.$queryRaw<
            Array<{
              id: string;
              name: string;
              username: string;
              email: string;
              role: string;
              permissions: unknown;
              commissionRate: number | null;
              createdAt: Date | string;
            }>
          >`
              SELECT id, name, username, email, role::text AS role,
                permissions, commission_rate::float8 AS "commissionRate",
                created_at AS "createdAt"
              FROM users
              WHERE id = ${userId}
              LIMIT 1
            `.then((rows) =>
            rows[0] ? { ...rows[0], createdAt: new Date(rows[0].createdAt) } : null,
          )
        : await prisma.user.findUnique({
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

    const { permissions, commissionRate, ...identity } = user;
    return {
      ...identity,
      permissions: resolveUserPermissions(
        user.role,
        permissions,
        await loadRolePermissionTemplates({ bypassCache: true }),
      ),
      commissionRate: normalizeCommissionRate(commissionRate),
    };
  }
}
