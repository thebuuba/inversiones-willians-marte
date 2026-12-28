import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { hasPgPool, prisma, Prisma, type TaskStatus } from '@inversiones/database';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { normalizePagination } from '../../common/pagination';
import { cachedRead, invalidateReadCaches } from '../../common/read-cache';

type TaskRow = {
  id: string;
  title: string;
  description: string | null;
  dueDate: Date | null;
  time: string | null;
  priority: string;
  category: string;
  status: string;
  createdById: string;
  assignedToId: string;
  clientId: number | null;
  loanId: string | null;
  collectionInteractionId: string | null;
  createdAt: Date;
  updatedAt: Date;
  createdByIdValue: string;
  createdByName: string;
  assignedToIdValue: string;
  assignedToName: string;
  clientIdValue: number | null;
  clientFirstName: string | null;
  clientLastName: string | null;
  clientPhone: string | null;
  clientAltPhone: string | null;
};

function serializeTaskRow(row: TaskRow) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    dueDate: row.dueDate,
    time: row.time,
    priority: row.priority,
    category: row.category,
    status: row.status,
    createdById: row.createdById,
    assignedToId: row.assignedToId,
    clientId: row.clientId,
    loanId: row.loanId,
    collectionInteractionId: row.collectionInteractionId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    createdBy: { id: row.createdByIdValue, name: row.createdByName },
    assignedTo: { id: row.assignedToIdValue, name: row.assignedToName },
    client:
      row.clientIdValue === null
        ? null
        : {
            id: row.clientIdValue,
            firstName: row.clientFirstName as string,
            lastName: row.clientLastName as string,
            phone: row.clientPhone,
            altPhone: row.clientAltPhone,
          },
  };
}

@Injectable()
export class TasksService {
  async create(dto: CreateTaskDto, userId: string) {
    const assignedToId = dto.assignedToId ?? userId;
    await this.ensureActiveAssignee(assignedToId);
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const id = randomUUID();
      await prisma.$executeRaw(Prisma.sql`
        INSERT INTO tasks (
          id, title, description, due_date, time, priority, category, status,
          created_by, assigned_to, created_at, updated_at
        ) VALUES (
          ${id},
          ${dto.title},
          ${dto.description ?? null},
          ${dto.dueDate ? new Date(dto.dueDate) : null}::timestamp,
          ${dto.time ?? null},
          ${dto.priority ?? 'MEDIUM'}::"TaskPriority",
          ${dto.category ?? 'oficina'},
          'PENDING'::"TaskStatus",
          ${userId},
          ${assignedToId},
          NOW(),
          NOW()
        )
      `);
      const [row] = await this.queryTaskRows(Prisma.sql`t.id = ${id}`);
      invalidateReadCaches();
      return serializeTaskRow(row);
    }
    const created = await prisma.task.create({
      data: {
        title: dto.title,
        description: dto.description,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        time: dto.time,
        priority: dto.priority ?? 'MEDIUM',
        category: dto.category ?? 'oficina',
        createdById: userId,
        assignedToId,
      },
      include: this.taskPeople,
    });
    invalidateReadCaches();
    return created;
  }

  async count(userId: string, status?: TaskStatus): Promise<number> {
    return cachedRead(`tasks:count:${userId}:${status ?? 'all'}`, 30_000, async () => {
      if (typeof hasPgPool === 'function' && hasPgPool()) {
        const statusFilter = status
          ? Prisma.sql`AND status = ${status}::"TaskStatus"`
          : Prisma.empty;
        const rows = await prisma.$queryRaw<Array<{ count: number }>>`
          SELECT COUNT(*)::int AS count
          FROM tasks
          WHERE assigned_to = ${userId}
          ${statusFilter}
        `;
        return Number(rows[0]?.count ?? 0);
      }
      return prisma.task.count({ where: { assignedToId: userId, ...(status ? { status } : {}) } });
    });
  }

  async findAll(userId: string, take = 100, skip = 0) {
    const pagination = normalizePagination(take, skip, 100);
    return cachedRead(
      `tasks:all:${userId}:${pagination.take}:${pagination.skip}`,
      30_000,
      async () => {
        if (typeof hasPgPool === 'function' && hasPgPool()) {
          const rows = await prisma.$queryRaw<TaskRow[]>`
            SELECT
              t.id,
              t.title,
              t.description,
              t.due_date AS "dueDate",
              t.time,
              t.priority::text AS priority,
              t.category,
              t.status::text AS status,
              t.created_by AS "createdById",
              t.assigned_to AS "assignedToId",
              t.client_id AS "clientId",
              t.loan_id AS "loanId",
              t.collection_interaction_id AS "collectionInteractionId",
              t.created_at AS "createdAt",
              t.updated_at AS "updatedAt",
              created_by.id AS "createdByIdValue",
              created_by.name AS "createdByName",
              assigned_to.id AS "assignedToIdValue",
              assigned_to.name AS "assignedToName",
              c.id AS "clientIdValue",
              c.first_name AS "clientFirstName",
              c.last_name AS "clientLastName",
              c.phone AS "clientPhone",
              c.alt_phone AS "clientAltPhone"
            FROM tasks t
            JOIN users created_by ON created_by.id = t.created_by
            JOIN users assigned_to ON assigned_to.id = t.assigned_to
            LEFT JOIN clients c ON c.id = t.client_id
            WHERE t.assigned_to = ${userId} OR t.created_by = ${userId}
            ORDER BY t.status ASC, t.priority DESC, t.due_date ASC, t.created_at DESC
            LIMIT ${pagination.take}
            OFFSET ${pagination.skip}
          `;
          return rows.map(serializeTaskRow);
        }
        return prisma.task.findMany({
          where: { OR: [{ assignedToId: userId }, { createdById: userId }] },
          orderBy: [
            { status: 'asc' },
            { priority: 'desc' },
            { dueDate: 'asc' },
            { createdAt: 'desc' },
          ],
          take: pagination.take,
          skip: pagination.skip,
          include: this.taskPeople,
        });
      },
    );
  }

  private queryTaskRows(whereSql: Prisma.Sql) {
    return prisma.$queryRaw<TaskRow[]>(Prisma.sql`
      SELECT
        t.id,
        t.title,
        t.description,
        t.due_date AS "dueDate",
        t.time,
        t.priority::text AS priority,
        t.category,
        t.status::text AS status,
        t.created_by AS "createdById",
        t.assigned_to AS "assignedToId",
        t.client_id AS "clientId",
        t.loan_id AS "loanId",
        t.collection_interaction_id AS "collectionInteractionId",
        t.created_at AS "createdAt",
        t.updated_at AS "updatedAt",
        created_by.id AS "createdByIdValue",
        created_by.name AS "createdByName",
        assigned_to.id AS "assignedToIdValue",
        assigned_to.name AS "assignedToName",
        c.id AS "clientIdValue",
        c.first_name AS "clientFirstName",
        c.last_name AS "clientLastName",
        c.phone AS "clientPhone",
        c.alt_phone AS "clientAltPhone"
      FROM tasks t
      JOIN users created_by ON created_by.id = t.created_by
      JOIN users assigned_to ON assigned_to.id = t.assigned_to
      LEFT JOIN clients c ON c.id = t.client_id
      WHERE ${whereSql}
    `);
  }

  async findOne(id: string, userId?: string) {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const rows = await prisma.$queryRaw<
        Array<{
          id: string;
          title: string;
          description: string | null;
          dueDate: Date | null;
          time: string | null;
          priority: string;
          category: string;
          status: string;
          createdById: string;
          assignedToId: string;
          clientId: number | null;
          loanId: string | null;
          collectionInteractionId: string | null;
          createdAt: Date;
          updatedAt: Date;
        }>
      >(Prisma.sql`
        SELECT
          id, title, description, due_date AS "dueDate", time,
          priority::text AS priority, category, status::text AS status,
          created_by AS "createdById", assigned_to AS "assignedToId",
          client_id AS "clientId", loan_id AS "loanId",
          collection_interaction_id AS "collectionInteractionId",
          created_at AS "createdAt", updated_at AS "updatedAt"
        FROM tasks
        WHERE id = ${id}
        LIMIT 1
      `);
      const task = rows[0];
      if (!task) throw new NotFoundException('Task not found');
      if (userId && task.assignedToId !== userId && task.createdById !== userId) {
        throw new ForbiddenException('You cannot view this task');
      }
      return task;
    }
    const task = await prisma.task.findUnique({ where: { id } });
    if (!task) throw new NotFoundException('Task not found');
    if (userId && task.assignedToId !== userId && task.createdById !== userId) {
      throw new ForbiddenException('You cannot view this task');
    }
    return task;
  }

  async update(id: string, dto: UpdateTaskDto, userId?: string) {
    const task = await this.findOne(id);
    if (userId && task.assignedToId !== userId && task.createdById !== userId) {
      throw new ForbiddenException('You cannot update this task');
    }
    if (dto.assignedToId) await this.ensureActiveAssignee(dto.assignedToId);
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const sets: Prisma.Sql[] = [Prisma.sql`updated_at = NOW()`];
      if (dto.title !== undefined) sets.push(Prisma.sql`title = ${dto.title}`);
      if (dto.description !== undefined) sets.push(Prisma.sql`description = ${dto.description}`);
      if (dto.dueDate !== undefined)
        sets.push(Prisma.sql`due_date = ${dto.dueDate ? new Date(dto.dueDate) : null}::timestamp`);
      if (dto.time !== undefined) sets.push(Prisma.sql`time = ${dto.time}`);
      if (dto.priority !== undefined)
        sets.push(Prisma.sql`priority = ${dto.priority}::"TaskPriority"`);
      if (dto.category !== undefined) sets.push(Prisma.sql`category = ${dto.category}`);
      if (dto.status !== undefined) sets.push(Prisma.sql`status = ${dto.status}::"TaskStatus"`);
      if (dto.assignedToId !== undefined) sets.push(Prisma.sql`assigned_to = ${dto.assignedToId}`);
      await prisma.$executeRaw(Prisma.sql`
        UPDATE tasks SET ${Prisma.join(sets, ', ')} WHERE id = ${id}
      `);
      const [row] = await this.queryTaskRows(Prisma.sql`t.id = ${id}`);
      invalidateReadCaches();
      return serializeTaskRow(row);
    }
    const updated = await prisma.task.update({
      where: { id },
      data: {
        ...dto,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
      },
      include: this.taskPeople,
    });
    invalidateReadCaches();
    return updated;
  }

  private readonly taskPeople = {
    createdBy: { select: { id: true, name: true } },
    assignedTo: { select: { id: true, name: true } },
    client: { select: { id: true, firstName: true, lastName: true, phone: true, altPhone: true } },
  } as const;

  private async ensureActiveAssignee(userId: string) {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const rows = await prisma.$queryRaw<Array<{ active: boolean }>>(Prisma.sql`
        SELECT active FROM users WHERE id = ${userId} LIMIT 1
      `);
      const assignee = rows[0];
      if (!assignee) throw new NotFoundException('Assigned user not found');
      if (!assignee.active) throw new BadRequestException('Assigned user is inactive');
      return;
    }
    const assignee = await prisma.user.findUnique({
      where: { id: userId },
      select: { active: true },
    });
    if (!assignee) throw new NotFoundException('Assigned user not found');
    if (!assignee.active) throw new BadRequestException('Assigned user is inactive');
  }

  async remove(id: string, userId?: string) {
    const task = await this.findOne(id);
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      await prisma.$executeRaw(Prisma.sql`DELETE FROM tasks WHERE id = ${id}`);
      if (userId) {
        await prisma.$executeRaw(Prisma.sql`
          INSERT INTO audit_logs (
            id, user_id, action, entity_type, entity_id, old_values, created_at
          ) VALUES (
            ${randomUUID()},
            ${userId},
            'TASK_DELETED',
            'Task',
            ${id},
            ${JSON.stringify({ title: task.title })}::jsonb,
            NOW()
          )
        `);
      }
      invalidateReadCaches();
      return task;
    }
    const deleted = await prisma.task.delete({ where: { id } });

    if (userId) {
      await prisma.auditLog.create({
        data: {
          userId,
          action: 'TASK_DELETED',
          entityType: 'Task',
          entityId: id,
          oldValues: { title: task.title },
        },
      });
    }

    invalidateReadCaches();
    return deleted;
  }
}
