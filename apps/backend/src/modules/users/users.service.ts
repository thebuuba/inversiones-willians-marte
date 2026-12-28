import { invalidateJwtUserCache } from '../auth/strategies/jwt.strategy';
import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { hasPgPool, prisma, Prisma, runPgTransaction } from '@inversiones/database';
import { resolveUserPermissions } from '@inversiones/shared';
import { cachedRead, invalidateReadCaches } from '../../common/read-cache';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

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
} satisfies Prisma.UserSelect;

type SelectedUser = Prisma.UserGetPayload<{ select: typeof userSelect }>;

function serializeUser<T extends { role: string; permissions?: unknown; commissionRate?: unknown }>(
  user: T,
) {
  return {
    ...user,
    permissions: resolveUserPermissions(user.role, user.permissions),
    commissionRate: user.commissionRate != null ? Number(user.commissionRate) : null,
  };
}

@Injectable()
export class UsersService {
  async create(dto: CreateUserDto, actorUserId?: string) {
    const username = dto.username.trim().toLowerCase();
    const email = `${username}@usuarios.local`;
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const existing = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT id FROM users WHERE username = ${username} LIMIT 1
      `);
      if (existing[0]) throw new ConflictException('Nombre de usuario ya registrado');

      const passwordHash = await bcrypt.hash(dto.password, 10);
      const userId = randomUUID();
      const permissionsJson =
        dto.permissions !== undefined ? JSON.stringify(dto.permissions) : null;
      let user: SelectedUser;
      try {
        const rows = await prisma.$queryRaw<SelectedUser[]>(Prisma.sql`
          INSERT INTO users (
            id, name, username, email, password_hash, role, permissions,
            commission_rate, active, created_at, updated_at
          ) VALUES (
            ${userId},
            ${dto.name.trim()},
            ${username},
            ${email},
            ${passwordHash},
            ${dto.role}::"UserRole",
            ${permissionsJson}::jsonb,
            ${dto.commissionRate ?? null},
            TRUE,
            NOW(),
            NOW()
          )
          RETURNING
            id, name, username, email, role::text AS role, active, permissions,
            commission_rate AS "commissionRate", created_at AS "createdAt"
        `);
        user = rows[0];
      } catch (error: unknown) {
        const pgCode =
          typeof error === 'object' && error !== null && 'code' in error
            ? (error as { code?: unknown }).code
            : undefined;
        if (pgCode === '23505') {
          throw new ConflictException('Nombre de usuario ya registrado');
        }
        throw error;
      }

      const serialized = serializeUser(user);
      invalidateReadCaches();

      if (actorUserId) {
        await prisma.$executeRaw(Prisma.sql`
          INSERT INTO audit_logs (
            id, user_id, action, entity_type, entity_id, new_values, created_at
          ) VALUES (
            ${randomUUID()},
            ${actorUserId},
            'USER_CREATED',
            'User',
            ${user.id},
            ${JSON.stringify({
              name: user.name,
              username: user.username ?? null,
              email: user.email,
              role: user.role,
              active: user.active,
              permissions: serialized.permissions,
              commissionRate: serialized.commissionRate,
            })}::jsonb,
            NOW()
          )
        `);
      }

      return serialized;
    }

    const exists = await prisma.user.findUnique({ where: { username } });
    if (exists) throw new ConflictException('Nombre de usuario ya registrado');

    const passwordHash = await bcrypt.hash(dto.password, 10);

    const user = await prisma.user.create({
      data: {
        name: dto.name.trim(),
        username,
        email,
        passwordHash,
        role: dto.role,
        ...(dto.permissions !== undefined ? { permissions: dto.permissions } : {}),
        ...(dto.commissionRate !== undefined ? { commissionRate: dto.commissionRate } : {}),
      },
      select: userSelect,
    });
    const serialized = serializeUser(user);
    invalidateReadCaches();

    if (actorUserId) {
      await prisma.auditLog.create({
        data: {
          userId: actorUserId,
          action: 'USER_CREATED',
          entityType: 'User',
          entityId: user.id,
          newValues: {
            name: user.name,
            username: user.username ?? null,
            email: user.email,
            role: user.role,
            active: user.active,
            permissions: serialized.permissions,
            commissionRate: serialized.commissionRate,
          },
        },
      });
    }

    return serialized;
  }

  async findAll() {
    return cachedRead('users:all', 30_000, async () => {
      if (typeof hasPgPool === 'function' && hasPgPool()) {
        const users = await prisma.$queryRaw<SelectedUser[]>(Prisma.sql`
          SELECT id,
                 name,
                 username,
                 email,
                 role,
                 active,
                 permissions,
                 commission_rate AS "commissionRate",
                 created_at AS "createdAt"
          FROM users
          ORDER BY created_at DESC
        `);
        return users.map((user) => serializeUser(user));
      }
      const users = await prisma.user.findMany({
        select: userSelect,
        orderBy: { createdAt: 'desc' },
      });
      return users.map((user) => serializeUser(user));
    });
  }

  async findOne(id: string) {
    return cachedRead(`users:one:${id}`, 30_000, async () => {
      if (typeof hasPgPool === 'function' && hasPgPool()) {
        const rows = await prisma.$queryRaw<SelectedUser[]>(Prisma.sql`
          SELECT id,
                 name,
                 username,
                 email,
                 role,
                 active,
                 permissions,
                 commission_rate AS "commissionRate",
                 created_at AS "createdAt"
          FROM users
          WHERE id = ${id}
          LIMIT 1
        `);
        if (!rows[0]) throw new NotFoundException('User not found');
        return serializeUser(rows[0]);
      }
      const user = await prisma.user.findUnique({
        where: { id },
        select: userSelect,
      });
      if (!user) throw new NotFoundException('User not found');
      return serializeUser(user);
    });
  }

  async update(id: string, dto: UpdateUserDto, actorUserId?: string) {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const existingRows = await prisma.$queryRaw<SelectedUser[]>(Prisma.sql`
        SELECT id, name, username, email, role::text AS role, active, permissions,
               commission_rate AS "commissionRate", created_at AS "createdAt"
        FROM users
        WHERE id = ${id}
        LIMIT 1
      `);
      const existing = existingRows[0];
      if (!existing) throw new NotFoundException('User not found');

      const sets: Prisma.Sql[] = [Prisma.sql`updated_at = NOW()`];
      if (dto.name !== undefined) sets.push(Prisma.sql`name = ${dto.name.trim()}`);
      if (dto.role !== undefined) sets.push(Prisma.sql`role = ${dto.role}::"UserRole"`);
      if (dto.permissions !== undefined) {
        sets.push(Prisma.sql`permissions = ${JSON.stringify(dto.permissions)}::jsonb`);
      }
      if (dto.commissionRate !== undefined) {
        sets.push(Prisma.sql`commission_rate = ${dto.commissionRate}`);
      }

      const updatedRows = await prisma.$queryRaw<SelectedUser[]>(Prisma.sql`
        UPDATE users
        SET ${Prisma.join(sets, ', ')}
        WHERE id = ${id}
        RETURNING
          id, name, username, email, role::text AS role, active, permissions,
          commission_rate AS "commissionRate", created_at AS "createdAt"
      `);
      const updated = updatedRows[0];
      const serialized = serializeUser(updated);
      invalidateJwtUserCache(id);
      invalidateReadCaches();

      if (actorUserId) {
        const previous = serializeUser(existing);
        await prisma.$executeRaw(Prisma.sql`
          INSERT INTO audit_logs (
            id, user_id, action, entity_type, entity_id, old_values, new_values, created_at
          ) VALUES (
            ${randomUUID()},
            ${actorUserId},
            'USER_UPDATED',
            'User',
            ${id},
            ${JSON.stringify({
              name: existing.name,
              role: existing.role,
              permissions: previous.permissions,
              commissionRate: previous.commissionRate,
            })}::jsonb,
            ${JSON.stringify({
              name: updated.name,
              role: updated.role,
              permissions: serialized.permissions,
              commissionRate: serialized.commissionRate,
            })}::jsonb,
            NOW()
          )
        `);
      }

      return serialized;
    }

    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('User not found');

    const data: Prisma.UserUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.role !== undefined) data.role = dto.role;
    if (dto.permissions !== undefined) {
      data.permissions = dto.permissions;
    }
    if (dto.commissionRate !== undefined) data.commissionRate = dto.commissionRate;

    const updated: SelectedUser = await prisma.user.update({
      where: { id },
      data,
      select: userSelect,
    });
    const serialized = serializeUser(updated);
    invalidateJwtUserCache(id);
    invalidateReadCaches();

    if (actorUserId) {
      const previous = serializeUser(existing);
      await prisma.auditLog.create({
        data: {
          userId: actorUserId,
          action: 'USER_UPDATED',
          entityType: 'User',
          entityId: id,
          oldValues: {
            name: existing.name,
            role: existing.role,
            permissions: previous.permissions,
            commissionRate: previous.commissionRate,
          },
          newValues: {
            name: updated.name,
            role: updated.role,
            permissions: serialized.permissions,
            commissionRate: serialized.commissionRate,
          },
        },
      });
    }

    return serialized;
  }

  async toggleActive(id: string, actorUserId?: string) {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const existingRows = await prisma.$queryRaw<Array<{ id: string; active: boolean }>>(
        Prisma.sql`SELECT id, active FROM users WHERE id = ${id} LIMIT 1`,
      );
      const user = existingRows[0];
      if (!user) throw new NotFoundException('User not found');

      const nextActive = !user.active;
      const updatedRows = await prisma.$queryRaw<
        Array<{
          id: string;
          name: string;
          username: string;
          email: string;
          role: string;
          active: boolean;
        }>
      >(Prisma.sql`
        UPDATE users
        SET active = ${nextActive}, updated_at = NOW()
        WHERE id = ${id}
        RETURNING id, name, username, email, role::text AS role, active
      `);
      const updated = updatedRows[0];

      invalidateJwtUserCache(id);
      invalidateReadCaches();
      if (!updated.active) {
        await prisma.$executeRaw(Prisma.sql`
          UPDATE auth_sessions
          SET revoked_at = NOW()
          WHERE user_id = ${id} AND revoked_at IS NULL
        `);
      }

      if (actorUserId) {
        await prisma.$executeRaw(Prisma.sql`
          INSERT INTO audit_logs (
            id, user_id, action, entity_type, entity_id, old_values, new_values, created_at
          ) VALUES (
            ${randomUUID()},
            ${actorUserId},
            'USER_ACTIVE_TOGGLED',
            'User',
            ${id},
            ${JSON.stringify({ active: user.active })}::jsonb,
            ${JSON.stringify({ active: updated.active })}::jsonb,
            NOW()
          )
        `);
      }

      return updated;
    }

    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('User not found');

    const updated = await prisma.user.update({
      where: { id },
      data: { active: !user.active },
      select: { id: true, name: true, username: true, email: true, role: true, active: true },
    });

    invalidateJwtUserCache(id);
    invalidateReadCaches();
    if (!updated.active) {
      await prisma.authSession.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    if (actorUserId) {
      await prisma.auditLog.create({
        data: {
          userId: actorUserId,
          action: 'USER_ACTIVE_TOGGLED',
          entityType: 'User',
          entityId: id,
          oldValues: { active: user.active },
          newValues: { active: updated.active },
        },
      });
    }

    return updated;
  }

  async getPortfolioAssignments(userId: string) {
    return cachedRead(`users:portfolios:${userId}`, 30_000, async () => {
      if (typeof hasPgPool === 'function' && hasPgPool()) {
        const users = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
          SELECT id FROM users WHERE id = ${userId} LIMIT 1
        `);
        if (!users[0]) throw new NotFoundException('User not found');
        const assignments = await prisma.$queryRaw<Array<{ portfolioId: string }>>(Prisma.sql`
          SELECT portfolio_id AS "portfolioId"
          FROM user_portfolios
          WHERE user_id = ${userId}
        `);
        return { portfolioIds: assignments.map((assignment) => assignment.portfolioId) };
      }
      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (!user) throw new NotFoundException('User not found');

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
      });
      invalidateJwtUserCache(userId);
      invalidateReadCaches();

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
    ]);
    invalidateJwtUserCache(userId);
    invalidateReadCaches();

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
