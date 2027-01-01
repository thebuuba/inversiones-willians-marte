import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { hasPgPool, prisma } from '@inversiones/database';
import {
  resolveUserPermissions,
  type RolePermissionTemplates,
  type UserRole,
} from '@inversiones/shared';
import { getJwtSecret } from '../../../config/jwt-secret';

interface JwtPayload {
  sub: string;
  username: string;
  email: string;
  role: string;
}

function isCloudflareWorkerRuntime() {
  return process.env.CLOUDFLARE_WORKER === 'true';
}

type LoadedUserRow = {
  id: string;
  name: string;
  username: string;
  email: string;
  role: UserRole;
  active: boolean;
  permissions: unknown;
  commissionRate: unknown;
  portfolioIds: string[] | null;
};

const ROLE_TEMPLATE_TTL_MS = 30_000;
const WORKER_PERMISSION_TTL_MS = 1_500;
let roleTemplatesCache: { value: RolePermissionTemplates; expiresAt: number } | undefined;
let roleTemplatesGeneration = 0;

function activePermissionTtlMs() {
  return isCloudflareWorkerRuntime() ? WORKER_PERMISSION_TTL_MS : ROLE_TEMPLATE_TTL_MS;
}

export function invalidateRolePermissionTemplatesCache() {
  roleTemplatesGeneration++;
  roleTemplatesCache = undefined;
  invalidateJwtUserCache();
}

export async function loadRolePermissionTemplates(options?: {
  bypassCache?: boolean;
}): Promise<RolePermissionTemplates> {
  if (!options?.bypassCache && roleTemplatesCache && roleTemplatesCache.expiresAt > Date.now())
    return roleTemplatesCache.value;
  const version = roleTemplatesGeneration;
  const raw =
    typeof hasPgPool === 'function' && hasPgPool()
      ? (
          await prisma.$queryRaw<Array<{ rolePermissionTemplates: unknown }>>`
        SELECT role_permission_templates AS "rolePermissionTemplates" FROM system_settings WHERE id = 1
      `
        )[0]?.rolePermissionTemplates
      : (
          await prisma.systemSettings.findUnique({
            where: { id: 1 },
            select: { rolePermissionTemplates: true },
          })
        )?.rolePermissionTemplates;
  const value = (
    raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  ) as RolePermissionTemplates;
  if (version === roleTemplatesGeneration)
    roleTemplatesCache = { value, expiresAt: Date.now() + activePermissionTtlMs() };
  return value;
}

async function loadUser(id: string) {
  const roleTemplates = await loadRolePermissionTemplates();
  if (typeof hasPgPool === 'function' && hasPgPool()) {
    const rows = await prisma.$queryRaw<LoadedUserRow[]>`
      SELECT u.id, u.name, u.username, u.email, u.role::text AS role, u.active,
             u.permissions, u.commission_rate AS "commissionRate",
             COALESCE(
               ARRAY_AGG(up.portfolio_id) FILTER (WHERE up.portfolio_id IS NOT NULL),
               ARRAY[]::text[]
             ) AS "portfolioIds"
      FROM users u
      LEFT JOIN user_portfolios up ON up.user_id = u.id
      WHERE u.id = ${id}
      GROUP BY u.id
      LIMIT 1
    `;
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      username: row.username,
      email: row.email,
      role: row.role,
      active: row.active,
      permissions: resolveUserPermissions(row.role, row.permissions, roleTemplates),
      commissionRate: row.commissionRate != null ? Number(row.commissionRate) : null,
      portfolioIds: row.portfolioIds ?? [],
    };
  }

  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      username: true,
      email: true,
      role: true,
      active: true,
      permissions: true,
      commissionRate: true,
      portfolioAssignments: { select: { portfolioId: true } },
    },
  });
  if (!user) return null;
  const { portfolioAssignments, permissions, commissionRate, ...identity } = user;
  return {
    ...identity,
    permissions: resolveUserPermissions(user.role, permissions, roleTemplates),
    commissionRate: commissionRate != null ? Number(commissionRate) : null,
    portfolioIds: (portfolioAssignments ?? []).map((assignment) => assignment.portfolioId),
  };
}

type User = NonNullable<Awaited<ReturnType<typeof loadUser>>>;
const users = new Map<string, { user: User; expiresAt: number }>();
const inFlight = new Map<string, { promise: Promise<User>; version: number }>();
let generation = 0;

export function invalidateJwtUserCache(userId?: string) {
  // Prevent reads started before invalidation from restoring stale permissions.
  generation++;
  if (userId === undefined) {
    users.clear();
    if (!isCloudflareWorkerRuntime()) inFlight.clear();
  } else {
    users.delete(userId);
    if (!isCloudflareWorkerRuntime()) inFlight.delete(userId);
  }
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: getJwtSecret(config),
      algorithms: ['HS256'],
    });
  }

  async validate(payload: JwtPayload) {
    const id = payload.sub;
    const cached = users.get(id);
    if (cached && cached.expiresAt > Date.now()) return { ...cached.user };
    users.delete(id);

    const isWorker = isCloudflareWorkerRuntime();
    if (!isWorker) {
      const existing = inFlight.get(id);
      if (existing && existing.version === generation) {
        return { ...(await existing.promise) };
      }
    }

    const version = generation;
    const loaded = loadUser(id).then((user) => {
      if (!user || !user.active) throw new UnauthorizedException();
      if (version === generation) {
        users.delete(id);
        if (users.size >= 500) {
          const oldest = users.keys().next();
          if (!oldest.done) users.delete(oldest.value);
        }
        users.set(id, { user: { ...user }, expiresAt: Date.now() + activePermissionTtlMs() });
      }
      return user;
    });

    // Only resolved identities may cross Worker request boundaries.
    if (isWorker) return { ...(await loaded) };

    const promise = loaded.finally(() => {
      if (inFlight.get(id)?.promise === promise) inFlight.delete(id);
    });

    inFlight.set(id, { promise, version });
    return { ...(await promise) };
  }
}
