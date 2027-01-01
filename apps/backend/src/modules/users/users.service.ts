import {
  invalidateJwtUserCache,
  invalidateRolePermissionTemplatesCache,
  loadRolePermissionTemplates,
} from '../auth/strategies/jwt.strategy';
import {
  Injectable,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { hasPgPool, prisma, Prisma, runPgTransaction } from '@inversiones/database';
import {
  resolveUserPermissions,
  normalizePermissionOverrides,
  countActivePermissions,
  diffPermissionsFromTemplate,
  sanitizeRolePermissionTemplates,
  DEFAULT_ROLE_PERMISSIONS,
  EDITABLE_USER_ROLES,
  USER_ROLES,
  type UserRole,
  type RolePermissionTemplates,
} from '@inversiones/shared';
import { cachedRead, invalidateReadCaches } from '../../common/read-cache';
import { invalidateSyncHeadCache } from '../sync/desktop-sync.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateRoleTemplateDto } from './dto/update-role-template.dto';

type Actor = { id: string; role: string };
const directSql = () => typeof hasPgPool === 'function' && hasPgPool();
const userSelect = {
  id: true,
  name: true,
  username: true,
  email: true,
  role: true,
  active: true,
  permissions: true,
  commissionRate: true,
  createdAt: true,
  portfolioAssignments: { select: { portfolioId: true } },
} satisfies Prisma.UserSelect;
type SelectedUser = Prisma.UserGetPayload<{ select: typeof userSelect }> & {
  portfolioIds?: string[];
};

function serializeUser(user: SelectedUser, templates: RolePermissionTemplates) {
  const { portfolioAssignments, permissions: raw, ...identity } = user;
  const permissions = resolveUserPermissions(user.role, raw, templates);
  const count = countActivePermissions(permissions);
  return {
    ...identity,
    permissions,
    rawPermissions: normalizePermissionOverrides(raw),
    commissionRate: user.commissionRate != null ? Number(user.commissionRate) : null,
    portfolioIds: user.portfolioIds ?? (portfolioAssignments ?? []).map((a) => a.portfolioId),
    isCustomized: diffPermissionsFromTemplate(user.role, raw, templates).isCustomized,
    activePermissionsCount: count.active,
    totalPermissionsCount: count.total,
  };
}

async function transaction<T>(operation: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  if (directSql())
    return runPgTransaction((tx) => operation(tx as unknown as Prisma.TransactionClient), {
      isolationLevel: 'Serializable',
    });
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(operation, { isolationLevel: 'Serializable' });
    } catch (error: unknown) {
      if (
        attempt >= 3 ||
        !(error && typeof error === 'object' && 'code' in error && error.code === 'P2034')
      )
        throw error;
    }
  }
}

@Injectable()
export class UsersService {
  private async readUser(id: string, tx: Prisma.TransactionClient = prisma): Promise<SelectedUser> {
    const user = directSql()
      ? (
          await tx.$queryRaw<
            SelectedUser[]
          >`SELECT u.id, u.name, u.username, u.email, u.role::text AS role,
          u.active, u.permissions, u.commission_rate AS "commissionRate", u.created_at AS "createdAt",
          ARRAY(SELECT portfolio_id FROM user_portfolios WHERE user_id = u.id) AS "portfolioIds"
          FROM users u WHERE u.id = ${id}`
        )[0]
      : await tx.user.findUnique({ where: { id }, select: userSelect });
    if (!user) throw new NotFoundException('Usuario no encontrado');
    return user;
  }

  private async actor(input?: Actor | string): Promise<Actor | undefined> {
    if (typeof input !== 'string') return input;
    const user = await this.readUser(input);
    return { id: user.id, role: user.role };
  }

  private assertAdminAccess(actor: Actor | undefined, currentRole?: string, nextRole?: string) {
    if ((currentRole === 'ADMIN' || nextRole === 'ADMIN') && actor?.role !== 'ADMIN') {
      throw new ForbiddenException('Solo un administrador puede crear o modificar administradores');
    }
  }

  private async protectLastAdmin(
    tx: Prisma.TransactionClient,
    existing: SelectedUser,
    removesAdmin: boolean,
  ) {
    if (!removesAdmin || existing.role !== 'ADMIN' || !existing.active) return;
    const count = directSql()
      ? Number(
          (
            await tx.$queryRaw<
              Array<{ count: number }>
            >`SELECT COUNT(*)::int AS count FROM users WHERE role = 'ADMIN' AND active = TRUE`
          )[0].count,
        )
      : await tx.user.count({ where: { role: 'ADMIN', active: true } });
    if (count <= 1)
      throw new BadRequestException(
        'No se puede degradar ni desactivar al último administrador activo',
      );
  }

  private async audit(
    tx: Prisma.TransactionClient,
    actor: Actor | undefined,
    action: string,
    entityId: string,
    oldValues: Prisma.InputJsonObject,
    newValues: Prisma.InputJsonObject,
    entityType = 'User',
  ) {
    if (!actor) return;
    if (directSql()) {
      await tx.$executeRaw`INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, old_values, new_values, created_at)
        VALUES (${randomUUID()}, ${actor.id}, ${action}, ${entityType}, ${entityId}, ${JSON.stringify(oldValues)}::jsonb, ${JSON.stringify(newValues)}::jsonb, NOW())`;
    } else {
      await tx.auditLog.create({
        data: { userId: actor.id, action, entityType, entityId, oldValues, newValues },
      });
    }
  }

  private async revokeSessions(tx: Prisma.TransactionClient, id: string) {
    if (directSql())
      await tx.$executeRaw`UPDATE auth_sessions SET revoked_at = NOW() WHERE user_id = ${id} AND revoked_at IS NULL`;
    else
      await tx.authSession.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
  }

  private async setPortfolios(tx: Prisma.TransactionClient, id: string, portfolioIds: string[]) {
    const ids = [...new Set(portfolioIds)];
    if (ids.length) {
      const found = directSql()
        ? await tx.$queryRaw<Array<{ id: string }>>(
            Prisma.sql`SELECT id FROM portfolios WHERE id IN (${Prisma.join(ids)})`,
          )
        : await tx.portfolio.findMany({ where: { id: { in: ids } }, select: { id: true } });
      if (found.length !== ids.length) throw new NotFoundException('Alguna cartera no existe');
    }
    if (directSql()) {
      await tx.$executeRaw`DELETE FROM user_portfolios WHERE user_id = ${id}`;
      for (const portfolioId of ids)
        await tx.$executeRaw`INSERT INTO user_portfolios (user_id, portfolio_id, assigned_at) VALUES (${id}, ${portfolioId}, NOW())`;
    } else {
      await tx.userPortfolio.deleteMany({ where: { userId: id } });
      if (ids.length)
        await tx.userPortfolio.createMany({
          data: ids.map((portfolioId) => ({ userId: id, portfolioId })),
        });
    }
  }

  async directory() {
    return directSql()
      ? prisma.$queryRaw<
          Array<{ id: string; name: string; role: UserRole; active: boolean }>
        >`SELECT id, name, role::text AS role, active FROM users ORDER BY name, id`
      : prisma.user.findMany({
          select: { id: true, name: true, role: true, active: true },
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
        });
  }

  async findAll() {
    const templates = await loadRolePermissionTemplates();
    const users = directSql()
      ? await prisma.$queryRaw<
          SelectedUser[]
        >`SELECT u.id, u.name, u.username, u.email, u.role::text AS role,
          u.active, u.permissions, u.commission_rate AS "commissionRate", u.created_at AS "createdAt",
          ARRAY(SELECT portfolio_id FROM user_portfolios WHERE user_id = u.id) AS "portfolioIds"
          FROM users u ORDER BY u.created_at DESC`
      : await prisma.user.findMany({ select: userSelect, orderBy: { createdAt: 'desc' } });
    return users.map((user) => serializeUser(user, templates));
  }

  async findOne(id: string) {
    return serializeUser(await this.readUser(id), await loadRolePermissionTemplates());
  }

  async create(dto: CreateUserDto, actorInput?: Actor | string) {
    const actor = await this.actor(actorInput);
    this.assertAdminAccess(actor, undefined, dto.role);
    if (!USER_ROLES.includes(dto.role)) throw new BadRequestException('Rol inválido');
    if (typeof dto.password !== 'string' || dto.password.length < 10)
      throw new BadRequestException('La contraseña debe tener al menos 10 caracteres');
    if (dto.role === 'ADMIN' && dto.portfolioIds?.length)
      throw new BadRequestException('Los administradores no necesitan carteras asignadas');
    const username = dto.username.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(dto.password, 10);
    const overrides =
      dto.permissions == null ? null : normalizePermissionOverrides(dto.permissions);
    const templates = await loadRolePermissionTemplates();
    let result: SelectedUser;
    try {
      result = await transaction(async (tx) => {
        const exists = directSql()
          ? (
              await tx.$queryRaw<
                Array<{ id: string }>
              >`SELECT id FROM users WHERE username = ${username}`
            )[0]
          : await tx.user.findUnique({ where: { username } });
        if (exists) throw new ConflictException('Nombre de usuario ya registrado');
        const user = directSql()
          ? (
              await tx.$queryRaw<
                SelectedUser[]
              >`INSERT INTO users (id, name, username, email, password_hash, role, permissions, commission_rate, active, created_at, updated_at)
              VALUES (${randomUUID()}, ${dto.name.trim()}, ${username}, ${`${username}@usuarios.local`}, ${passwordHash}, ${dto.role}::"UserRole",
                ${overrides === null ? null : JSON.stringify(overrides)}::jsonb, ${dto.commissionRate ?? null}, TRUE, NOW(), NOW())
              RETURNING id, name, username, email, role::text AS role, active, permissions, commission_rate AS "commissionRate", created_at AS "createdAt"`
            )[0]
          : await tx.user.create({
              data: {
                name: dto.name.trim(),
                username,
                email: `${username}@usuarios.local`,
                passwordHash,
                role: dto.role,
                permissions: overrides ?? Prisma.DbNull,
                commissionRate: dto.commissionRate ?? null,
              },
              select: userSelect,
            });
        if (dto.portfolioIds?.length) await this.setPortfolios(tx, user.id, dto.portfolioIds);
        await this.audit(
          tx,
          actor,
          'USER_CREATED',
          user.id,
          {},
          {
            name: user.name,
            username,
            role: user.role,
            permissions: overrides,
            commissionRate: dto.commissionRate ?? null,
            portfolioIds: dto.portfolioIds ?? [],
          },
        );
        return { ...user, portfolioIds: [...new Set(dto.portfolioIds ?? [])] };
      });
    } catch (error: unknown) {
      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        (error.code === '23505' || error.code === 'P2002')
      )
        throw new ConflictException('Nombre de usuario ya registrado');
      throw error;
    }
    invalidateReadCaches();
    invalidateSyncHeadCache();
    return serializeUser(result, templates);
  }

  async update(id: string, dto: UpdateUserDto, actorInput?: Actor | string) {
    const actor = await this.actor(actorInput);
    if (dto.role !== undefined && !USER_ROLES.includes(dto.role))
      throw new BadRequestException('Rol inválido');
    if (
      dto.password !== undefined &&
      (typeof dto.password !== 'string' || dto.password.length < 10)
    )
      throw new BadRequestException('La contraseña debe tener al menos 10 caracteres');
    const passwordHash =
      dto.password === undefined ? undefined : await bcrypt.hash(dto.password, 10);
    const templates = await loadRolePermissionTemplates();
    const updated = await transaction(async (tx) => {
      const existing = await this.readUser(id, tx);
      this.assertAdminAccess(actor, existing.role, dto.role);
      const roleChanged = dto.role !== undefined && dto.role !== existing.role;
      await this.protectLastAdmin(tx, existing, roleChanged && dto.role !== 'ADMIN');
      const reset = dto.resetPermissionsToRole === true;
      const permissionsChanged = reset || dto.permissions !== undefined;
      const overrides = reset ? null : normalizePermissionOverrides(dto.permissions);
      let user: SelectedUser;
      if (directSql()) {
        const sets: Prisma.Sql[] = [Prisma.sql`updated_at = NOW()`];
        if (dto.name !== undefined) sets.push(Prisma.sql`name = ${dto.name.trim()}`);
        if (dto.role !== undefined) sets.push(Prisma.sql`role = ${dto.role}::"UserRole"`);
        if (permissionsChanged)
          sets.push(
            Prisma.sql`permissions = ${overrides === null ? null : JSON.stringify(overrides)}::jsonb`,
          );
        if (dto.commissionRate !== undefined)
          sets.push(Prisma.sql`commission_rate = ${dto.commissionRate}`);
        if (passwordHash !== undefined) sets.push(Prisma.sql`password_hash = ${passwordHash}`);
        await tx.$executeRaw(
          Prisma.sql`UPDATE users SET ${Prisma.join(sets, ', ')} WHERE id = ${id}`,
        );
        user = await this.readUser(id, tx);
      } else {
        user = await tx.user.update({
          where: { id },
          data: {
            ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
            ...(dto.role !== undefined ? { role: dto.role } : {}),
            ...(permissionsChanged ? { permissions: overrides ?? Prisma.DbNull } : {}),
            ...(dto.commissionRate !== undefined ? { commissionRate: dto.commissionRate } : {}),
            ...(passwordHash !== undefined ? { passwordHash } : {}),
          },
          select: userSelect,
        });
      }
      if (roleChanged && user.role === 'ADMIN') await this.setPortfolios(tx, id, []);
      if (passwordHash !== undefined || roleChanged) await this.revokeSessions(tx, id);
      if (roleChanged)
        await this.audit(
          tx,
          actor,
          'USER_ROLE_CHANGED',
          id,
          { role: existing.role },
          { role: user.role },
        );
      if (permissionsChanged) {
        const oldRaw = normalizePermissionOverrides(existing.permissions);
        const newRaw = normalizePermissionOverrides(user.permissions);
        const keys = [...new Set([...Object.keys(oldRaw), ...Object.keys(newRaw)])];
        const oldValues: Record<string, Prisma.InputJsonValue | null> = {},
          newValues: Record<string, Prisma.InputJsonValue | null> = {};
        for (const key of keys) {
          const before = oldRaw[key as keyof typeof oldRaw] ?? null;
          const after = newRaw[key as keyof typeof newRaw] ?? null;
          if (before !== after) {
            oldValues[key] = before;
            newValues[key] = after;
          }
        }
        if (reset) {
          oldValues.rawPermissions = existing.permissions ?? null;
          newValues.rawPermissions = null;
        }
        await this.audit(tx, actor, 'USER_PERMISSIONS_UPDATED', id, oldValues, newValues);
      }
      const oldValues: Record<string, Prisma.InputJsonValue | null> = {},
        newValues: Record<string, Prisma.InputJsonValue | null> = {};
      if (existing.name !== user.name) {
        oldValues.name = existing.name;
        newValues.name = user.name;
      }
      if (
        Number(existing.commissionRate) !== Number(user.commissionRate) ||
        (existing.commissionRate == null) !== (user.commissionRate == null)
      ) {
        oldValues.commissionRate =
          existing.commissionRate == null ? null : Number(existing.commissionRate);
        newValues.commissionRate = user.commissionRate == null ? null : Number(user.commissionRate);
      }
      if (passwordHash !== undefined) {
        oldValues.passwordChanged = false;
        newValues.passwordChanged = true;
      }
      if (Object.keys(newValues).length)
        await this.audit(tx, actor, 'USER_UPDATED', id, oldValues, newValues);
      return { ...user, ...(user.role === 'ADMIN' ? { portfolioIds: [] } : {}) };
    });
    invalidateJwtUserCache(id);
    invalidateReadCaches();
    invalidateSyncHeadCache();
    return serializeUser(updated, templates);
  }

  async toggleActive(id: string, actorInput?: Actor | string) {
    const actor = await this.actor(actorInput);
    const updated = await transaction(async (tx) => {
      const existing = await this.readUser(id, tx);
      this.assertAdminAccess(actor, existing.role);
      await this.protectLastAdmin(tx, existing, existing.active);
      const active = !existing.active;
      if (directSql())
        await tx.$executeRaw`UPDATE users SET active = ${active}, updated_at = NOW() WHERE id = ${id}`;
      else await tx.user.update({ where: { id }, data: { active } });
      if (!active) await this.revokeSessions(tx, id);
      await this.audit(tx, actor, 'USER_UPDATED', id, { active: existing.active }, { active });
      return { ...existing, active };
    });
    invalidateJwtUserCache(id);
    invalidateReadCaches();
    invalidateSyncHeadCache();
    return serializeUser(updated, await loadRolePermissionTemplates());
  }

  async getRoleTemplates() {
    return {
      templates: sanitizeRolePermissionTemplates(await loadRolePermissionTemplates()),
      defaults: DEFAULT_ROLE_PERMISSIONS,
    };
  }

  async updateRoleTemplate(role: string, dto: UpdateRoleTemplateDto, actorInput?: Actor | string) {
    if (!(EDITABLE_USER_ROLES as readonly string[]).includes(role))
      throw new BadRequestException(
        'Solo se pueden editar plantillas de Secretaria, Secretario y Cobrador',
      );
    const actor = await this.actor(actorInput);
    if (
      !dto.permissions ||
      typeof dto.permissions !== 'object' ||
      Array.isArray(dto.permissions) ||
      Object.values(dto.permissions).some((value) => typeof value !== 'boolean')
    ) {
      throw new BadRequestException('Los permisos deben ser valores booleanos');
    }
    const permissions = normalizePermissionOverrides(dto.permissions);
    const mode = dto.applyMode ?? 'future_and_unmodified';
    if (!['future_and_unmodified', 'reset_all_role_users'].includes(mode))
      throw new BadRequestException('Modo de aplicación inválido');
    await transaction(async (tx) => {
      const previous = directSql()
        ? (
            await tx.$queryRaw<
              Array<{ rolePermissionTemplates: unknown }>
            >`SELECT role_permission_templates AS "rolePermissionTemplates" FROM system_settings WHERE id = 1`
          )[0]?.rolePermissionTemplates
        : (
            await tx.systemSettings.findUnique({
              where: { id: 1 },
              select: { rolePermissionTemplates: true },
            })
          )?.rolePermissionTemplates;
      const templates = {
        ...(previous && typeof previous === 'object' && !Array.isArray(previous) ? previous : {}),
        [role]: permissions,
      };
      // Explicit overrides equal to the previous template are unmodified users too.
      if (mode === 'future_and_unmodified') {
        const roleUsers = directSql()
          ? await tx.$queryRaw<
              Array<{ id: string; permissions: unknown }>
            >`SELECT id, permissions FROM users WHERE role = ${role}::"UserRole" AND permissions IS NOT NULL`
          : await tx.user.findMany({
              where: { role: role as UserRole },
              select: { id: true, permissions: true },
            });
        const unmodifiedIds = roleUsers
          .filter(
            (user) =>
              user.permissions != null &&
              !diffPermissionsFromTemplate(role as UserRole, user.permissions, previous)
                .isCustomized,
          )
          .map((user) => user.id);
        if (unmodifiedIds.length) {
          if (directSql())
            await tx.$executeRaw(
              Prisma.sql`UPDATE users SET permissions = NULL, updated_at = NOW() WHERE id IN (${Prisma.join(unmodifiedIds)})`,
            );
          else
            await tx.user.updateMany({
              where: { id: { in: unmodifiedIds } },
              data: { permissions: Prisma.DbNull },
            });
        }
      }

      if (directSql()) {
        await tx.$executeRaw`INSERT INTO system_settings (id, role_permission_templates, updated_at) VALUES (1, ${JSON.stringify(templates)}::jsonb, NOW())
          ON CONFLICT (id) DO UPDATE SET role_permission_templates = EXCLUDED.role_permission_templates, updated_at = NOW()`;
        if (mode === 'reset_all_role_users')
          await tx.$executeRaw`UPDATE users SET permissions = NULL, updated_at = NOW() WHERE role = ${role}::"UserRole"`;
      } else {
        await tx.systemSettings.upsert({
          where: { id: 1 },
          create: { id: 1, rolePermissionTemplates: templates },
          update: { rolePermissionTemplates: templates },
        });
        if (mode === 'reset_all_role_users')
          await tx.user.updateMany({
            where: { role: role as UserRole },
            data: { permissions: Prisma.DbNull },
          });
      }
      await this.audit(
        tx,
        actor,
        'ROLE_TEMPLATE_UPDATED',
        role,
        {
          permissions:
            sanitizeRolePermissionTemplates(previous)[role as keyof RolePermissionTemplates],
        },
        {
          permissions:
            sanitizeRolePermissionTemplates(templates)[role as keyof RolePermissionTemplates],
          applyMode: mode,
        },
        'RolePermissionTemplate',
      );
    });
    invalidateRolePermissionTemplatesCache();
    invalidateReadCaches();
    invalidateSyncHeadCache();
    return this.getRoleTemplates();
  }
  async getPortfolioAssignments(userId: string) {
    return cachedRead(`users:portfolios:${userId}`, 30_000, async () => {
      if (typeof hasPgPool === 'function' && hasPgPool()) {
        const users = await prisma.$queryRaw<Array<{ id: string; role: string }>>(Prisma.sql`
          SELECT id, role::text AS role FROM users WHERE id = ${userId} LIMIT 1
        `);
        if (!users[0]) throw new NotFoundException('User not found');
        if (users[0].role === 'ADMIN')
          throw new BadRequestException('Los administradores no necesitan carteras asignadas');
        const assignments = await prisma.$queryRaw<Array<{ portfolioId: string }>>(Prisma.sql`
          SELECT portfolio_id AS "portfolioId"
          FROM user_portfolios
          WHERE user_id = ${userId}
        `);
        return { portfolioIds: assignments.map((assignment) => assignment.portfolioId) };
      }
      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (!user) throw new NotFoundException('User not found');
      if (user.role === 'ADMIN')
        throw new BadRequestException('Los administradores no necesitan carteras asignadas');

      const assignments = await prisma.userPortfolio.findMany({
        where: { userId },
        select: { portfolioId: true },
      });

      return { portfolioIds: assignments.map((assignment) => assignment.portfolioId) };
    });
  }

  async updatePortfolioAssignments(userId: string, portfolioIds: string[], actorUserId?: string) {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const userRows = await prisma.$queryRaw<Array<{ id: string; role: string }>>(Prisma.sql`
        SELECT id, role::text AS role FROM users WHERE id = ${userId} LIMIT 1
      `);
      const user = userRows[0];
      if (!user) throw new NotFoundException('User not found');
      if (user.role === 'ADMIN') {
        throw new BadRequestException('Los administradores no necesitan carteras asignadas');
      }

      const uniqueIds = [...new Set(portfolioIds)];
      const previous = await prisma.$queryRaw<Array<{ portfolioId: string }>>(Prisma.sql`
        SELECT portfolio_id AS "portfolioId" FROM user_portfolios WHERE user_id = ${userId}
      `);
      if (uniqueIds.length > 0) {
        const portfolios = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
          SELECT id FROM portfolios WHERE id IN (${Prisma.join(uniqueIds)})
        `);
        if (portfolios.length !== uniqueIds.length) {
          throw new NotFoundException('Alguna cartera no existe');
        }
      }

      await runPgTransaction(async (tx) => {
        await tx.$executeRaw(Prisma.sql`
          DELETE FROM user_portfolios WHERE user_id = ${userId}
        `);
        for (const portfolioId of uniqueIds) {
          await tx.$executeRaw(Prisma.sql`
            INSERT INTO user_portfolios (user_id, portfolio_id, assigned_at)
            VALUES (${userId}, ${portfolioId}, NOW())
          `);
        }
        await tx.$executeRaw(Prisma.sql`
          UPDATE users SET updated_at = NOW() WHERE id = ${userId}
        `);
      });
      invalidateJwtUserCache(userId);
      invalidateReadCaches();
      invalidateSyncHeadCache();

      if (actorUserId) {
        await prisma.$executeRaw(Prisma.sql`
          INSERT INTO audit_logs (
            id, user_id, action, entity_type, entity_id, old_values, new_values, created_at
          ) VALUES (
            ${randomUUID()},
            ${actorUserId},
            'PORTFOLIO_ASSIGNMENTS_UPDATED',
            'User',
            ${userId},
            ${JSON.stringify({ portfolioIds: previous.map((assignment) => assignment.portfolioId) })}::jsonb,
            ${JSON.stringify({ portfolioIds: uniqueIds })}::jsonb,
            NOW()
          )
        `);
      }

      return { portfolioIds: uniqueIds };
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    if (user.role === 'ADMIN') {
      throw new BadRequestException('Los administradores no necesitan carteras asignadas');
    }

    const uniqueIds = [...new Set(portfolioIds)];
    const previous = await prisma.userPortfolio.findMany({
      where: { userId },
      select: { portfolioId: true },
    });
    if (uniqueIds.length > 0) {
      const portfolios = await prisma.portfolio.findMany({
        where: { id: { in: uniqueIds } },
        select: { id: true },
      });
      if (portfolios.length !== uniqueIds.length) {
        throw new NotFoundException('Alguna cartera no existe');
      }
    }

    await prisma.$transaction([
      prisma.userPortfolio.deleteMany({ where: { userId } }),
      ...(uniqueIds.length > 0
        ? [
            prisma.userPortfolio.createMany({
              data: uniqueIds.map((portfolioId) => ({ userId, portfolioId })),
            }),
          ]
        : []),
      prisma.user.update({ where: { id: userId }, data: { updatedAt: new Date() } }),
    ]);
    invalidateJwtUserCache(userId);
    invalidateReadCaches();
    invalidateSyncHeadCache();

    if (actorUserId) {
      await prisma.auditLog.create({
        data: {
          userId: actorUserId,
          action: 'PORTFOLIO_ASSIGNMENTS_UPDATED',
          entityType: 'User',
          entityId: userId,
          oldValues: { portfolioIds: previous.map((assignment) => assignment.portfolioId) },
          newValues: { portfolioIds: uniqueIds },
        },
      });
    }

    return { portfolioIds: uniqueIds };
  }
}
