import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { hasPgPool, Prisma, prisma } from '@inversiones/database';
import { CreateCollectionInteractionDto } from './dto/create-collection-interaction.dto';
import {
  assertClientAccess,
  assertLoanAccess,
  type PortfolioScope,
} from '../../common/portfolio-scope';
import { cachedRead, invalidateReadCaches, scopeCacheKey } from '../../common/read-cache';

const interactionInclude = {
  createdBy: { select: { id: true, name: true } },
  promise: true,
  followUpTask: true,
} as const;

function dateOnly(value: string): Date {
  return new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
}

function taskDueDate(value: string): Date {
  return new Date(`${value.slice(0, 10)}T12:00:00.000Z`);
}

function dominicanToday(): Date {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Santo_Domingo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return dateOnly(`${value.year}-${value.month}-${value.day}`);
}

function dominicanTodayString(): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Santo_Domingo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}

@Injectable()
export class CollectionInteractionsService {
  async create(scope: PortfolioScope, dto: CreateCollectionInteractionDto, userId: string) {
    if (!dto.clientId && !dto.loanId) {
      throw new BadRequestException('A client or loan is required');
    }

    if (dto.loanId) {
      await assertLoanAccess(scope, dto.loanId);
    } else if (dto.clientId) {
      await assertClientAccess(scope, dto.clientId);
    }

    const loan = dto.loanId
      ? await prisma.loan.findUnique({
          where: { id: dto.loanId },
          include: { client: { select: { id: true, firstName: true, lastName: true } } },
        })
      : null;
    if (dto.loanId && !loan) throw new NotFoundException('Loan not found');

    const client =
      loan?.client ??
      (dto.clientId
        ? await prisma.client.findUnique({
            where: { id: dto.clientId },
            select: { id: true, firstName: true, lastName: true },
          })
        : null);
    if (!client) throw new NotFoundException('Client not found');

    const hasPromise = dto.result === 'PAYMENT_PROMISE';
    if (hasPromise && !loan) {
      throw new BadRequestException('Payment promises require a loan');
    }
    if (hasPromise && (!dto.promiseAmount || !dto.promiseDate)) {
      throw new BadRequestException('Payment promises require an amount and due date');
    }
    if (!hasPromise && (dto.promiseAmount !== undefined || dto.promiseDate !== undefined)) {
      throw new BadRequestException('Promise details require the PAYMENT_PROMISE result');
    }

    const notes = dto.notes.trim();
    if (!notes) throw new BadRequestException('Notes are required');

    const created = await prisma.$transaction(async (tx) => {
      const interaction = await tx.collectionInteraction.create({
        data: {
          loanId: loan?.id ?? null,
          clientId: client.id,
          channel: dto.channel,
          result: dto.result,
          notes,
          nextFollowUpDate: dto.nextFollowUpDate ? dateOnly(dto.nextFollowUpDate) : null,
          nextFollowUpTime: dto.nextFollowUpTime ?? null,
          createdById: userId,
        },
      });

      if (hasPromise) {
        await tx.paymentPromise.create({
          data: {
            interactionId: interaction.id,
            loanId: loan!.id,
            clientId: client.id,
            amount: dto.promiseAmount!,
            dueDate: dateOnly(dto.promiseDate!),
            createdById: userId,
          },
        });
      }

      const taskDate = dto.nextFollowUpDate ?? (hasPromise ? dto.promiseDate : undefined);
      if (taskDate) {
        await tx.task.create({
          data: {
            title: `${loan ? 'Seguimiento de cobro' : 'Contactar cliente'}: ${client.firstName} ${client.lastName}`,
            description: notes,
            dueDate: taskDueDate(taskDate),
            time: dto.nextFollowUpTime ?? '09:00',
            priority: hasPromise ? 'HIGH' : 'MEDIUM',
            category: loan ? 'cobro' : 'cliente',
            clientId: client.id,
            loanId: loan?.id ?? null,
            collectionInteractionId: interaction.id,
            createdById: userId,
            assignedToId: userId,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          userId,
          action: 'COLLECTION_INTERACTION_CREATED',
          entityType: 'CollectionInteraction',
          entityId: interaction.id,
          clientId: client.id,
          newValues: {
            loanId: loan?.id ?? null,
            channel: dto.channel,
            result: dto.result,
            nextFollowUpDate: dto.nextFollowUpDate ?? null,
            promiseAmount: dto.promiseAmount ?? null,
            promiseDate: dto.promiseDate ?? null,
          },
        },
      });

      return tx.collectionInteraction.findUnique({
        where: { id: interaction.id },
        include: interactionInclude,
      });
    });

    invalidateReadCaches();
    return created;
  }

  async unmarkToday(scope: PortfolioScope, loanId: string, userId: string) {
    await assertLoanAccess(scope, loanId);

    const loan = await prisma.loan.findUnique({
      where: { id: loanId },
      select: { id: true, clientId: true },
    });
    if (!loan) throw new NotFoundException('Loan not found');

    const dayStart = new Date(`${dominicanTodayString()}T04:00:00.000Z`);
    const dayEnd = new Date(dayStart.getTime() + 86_400_000);
    let removedIds: string[] = [];

    await prisma.$transaction(async (tx) => {
      const interactions = await tx.collectionInteraction.findMany({
        where: {
          clientId: loan.clientId,
          createdAt: { gte: dayStart, lt: dayEnd },
          OR: [{ loanId }, { loanId: null }],
          promise: { is: null },
        },
        select: { id: true, followUpTask: { select: { id: true } } },
      });
      removedIds = interactions.map((interaction) => interaction.id);
      if (removedIds.length === 0) return;

      if (interactions.some((interaction) => interaction.followUpTask !== null)) {
        await tx.task.deleteMany({
          where: { collectionInteractionId: { in: removedIds } },
        });
      }
      await tx.collectionInteraction.deleteMany({ where: { id: { in: removedIds } } });
      await tx.auditLog.create({
        data: {
          userId,
          action: 'COLLECTION_INTERACTION_REMOVED',
          entityType: 'CollectionInteraction',
          entityId: removedIds[0],
          clientId: loan.clientId,
          oldValues: { loanId, removedIds },
        },
      });
    });

    invalidateReadCaches();
    return { removedCount: removedIds.length };
  }

  private async queryInteractionsRaw(whereSql: Prisma.Sql) {
    const rows = await prisma.$queryRaw<
      Array<{
        id: string;
        loanId: string | null;
        clientId: number;
        channel: string;
        result: string;
        notes: string;
        nextFollowUpDate: Date | null;
        nextFollowUpTime: string | null;
        createdById: string;
        createdAt: Date;
        createdByUserId: string;
        createdByName: string;
        promise_id: string | null;
        promise_interactionId: string | null;
        promise_loanId: string | null;
        promise_clientId: number | null;
        promise_amount: unknown;
        promise_fulfilledAmount: unknown;
        promise_dueDate: Date | null;
        promise_status: string | null;
        promise_createdById: string | null;
        promise_createdAt: Date | null;
        promise_updatedAt: Date | null;
        task_id: string | null;
        task_title: string | null;
        task_description: string | null;
        task_dueDate: Date | null;
        task_time: string | null;
        task_priority: string | null;
        task_category: string | null;
        task_status: string | null;
        task_createdById: string | null;
        task_assignedToId: string | null;
        task_clientId: number | null;
        task_loanId: string | null;
        task_collectionInteractionId: string | null;
        task_createdAt: Date | null;
        task_updatedAt: Date | null;
      }>
    >(Prisma.sql`
      SELECT ci.id,
             ci.loan_id AS "loanId",
             ci.client_id AS "clientId",
             ci.channel,
             ci.result,
             ci.notes,
             ci.next_follow_up_date AS "nextFollowUpDate",
             ci.next_follow_up_time AS "nextFollowUpTime",
             ci.created_by AS "createdById",
             ci.created_at AS "createdAt",
             u.id AS "createdByUserId",
             u.name AS "createdByName",
             pp.id AS "promise_id",
             pp.interaction_id AS "promise_interactionId",
             pp.loan_id AS "promise_loanId",
             pp.client_id AS "promise_clientId",
             pp.amount AS "promise_amount",
             pp.fulfilled_amount AS "promise_fulfilledAmount",
             pp.due_date AS "promise_dueDate",
             pp.status AS "promise_status",
             pp.created_by AS "promise_createdById",
             pp.created_at AS "promise_createdAt",
             pp.updated_at AS "promise_updatedAt",
             t.id AS "task_id",
             t.title AS "task_title",
             t.description AS "task_description",
             t.due_date AS "task_dueDate",
             t.time AS "task_time",
             t.priority AS "task_priority",
             t.category AS "task_category",
             t.status AS "task_status",
             t.created_by AS "task_createdById",
             t.assigned_to AS "task_assignedToId",
             t.client_id AS "task_clientId",
             t.loan_id AS "task_loanId",
             t.collection_interaction_id AS "task_collectionInteractionId",
             t.created_at AS "task_createdAt",
             t.updated_at AS "task_updatedAt"
      FROM collection_interactions ci
      JOIN users u ON u.id = ci.created_by
      LEFT JOIN payment_promises pp ON pp.interaction_id = ci.id
      LEFT JOIN tasks t ON t.collection_interaction_id = ci.id
      WHERE ${whereSql}
      ORDER BY ci.created_at DESC
    `);

    return rows.map((row) => ({
      id: row.id,
      loanId: row.loanId,
      clientId: Number(row.clientId),
      channel: row.channel,
      result: row.result,
      notes: row.notes,
      nextFollowUpDate: row.nextFollowUpDate,
      nextFollowUpTime: row.nextFollowUpTime,
      createdById: row.createdById,
      createdAt: row.createdAt,
      createdBy: { id: row.createdByUserId, name: row.createdByName },
      promise: row.promise_id
        ? {
            id: row.promise_id,
            interactionId: row.promise_interactionId,
            loanId: row.promise_loanId,
            clientId: row.promise_clientId != null ? Number(row.promise_clientId) : null,
            amount: row.promise_amount,
            fulfilledAmount: row.promise_fulfilledAmount,
            dueDate: row.promise_dueDate,
            status: row.promise_status,
            createdById: row.promise_createdById,
            createdAt: row.promise_createdAt,
            updatedAt: row.promise_updatedAt,
          }
        : null,
      followUpTask: row.task_id
        ? {
            id: row.task_id,
            title: row.task_title,
            description: row.task_description,
            dueDate: row.task_dueDate,
            time: row.task_time,
            priority: row.task_priority,
            category: row.task_category,
            status: row.task_status,
            createdById: row.task_createdById,
            assignedToId: row.task_assignedToId,
            clientId: row.task_clientId != null ? Number(row.task_clientId) : null,
            loanId: row.task_loanId,
            collectionInteractionId: row.task_collectionInteractionId,
            createdAt: row.task_createdAt,
            updatedAt: row.task_updatedAt,
          }
        : null,
    }));
  }

  private runCached<T>(key: string, ttlMs: number, loader: () => Promise<T>): Promise<T> {
    return typeof cachedRead === 'function' ? cachedRead(key, ttlMs, loader) : loader();
  }

  private cacheScopeKey(scope: PortfolioScope): string {
    return typeof scopeCacheKey === 'function' ? scopeCacheKey(scope) : scope.userId;
  }

  async findByLoan(scope: PortfolioScope, loanId: string) {
    await assertLoanAccess(scope, loanId);
    return this.runCached(
      `collection-interactions:loan:${this.cacheScopeKey(scope)}:${loanId}`,
      30_000,
      async () => {
        if (typeof hasPgPool === 'function' && hasPgPool()) {
          const loans = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
            SELECT id FROM loans WHERE id = ${loanId} LIMIT 1
          `);
          if (!loans[0]) throw new NotFoundException('Loan not found');
          await this.markOverduePromisesBroken(loanId);
          return this.queryInteractionsRaw(Prisma.sql`ci.loan_id = ${loanId}`);
        }
        const loan = await prisma.loan.findUnique({ where: { id: loanId }, select: { id: true } });
        if (!loan) throw new NotFoundException('Loan not found');

        await this.markOverduePromisesBroken(loanId);

        return prisma.collectionInteraction.findMany({
          where: { loanId },
          include: interactionInclude,
          orderBy: { createdAt: 'desc' },
        });
      },
    );
  }

  async findByClient(scope: PortfolioScope, clientId: number) {
    await assertClientAccess(scope, clientId);
    return this.runCached(
      `collection-interactions:client:${this.cacheScopeKey(scope)}:${clientId}`,
      30_000,
      async () => {
        if (typeof hasPgPool === 'function' && hasPgPool()) {
          const clients = await prisma.$queryRaw<Array<{ id: number }>>(Prisma.sql`
            SELECT id FROM clients WHERE id = ${clientId} LIMIT 1
          `);
          if (!clients[0]) throw new NotFoundException('Client not found');
          return this.queryInteractionsRaw(Prisma.sql`ci.client_id = ${clientId}`);
        }
        const client = await prisma.client.findUnique({
          where: { id: clientId },
          select: { id: true },
        });
        if (!client) throw new NotFoundException('Client not found');

        return prisma.collectionInteraction.findMany({
          where: { clientId },
          include: interactionInclude,
          orderBy: { createdAt: 'desc' },
        });
      },
    );
  }

  private async markOverduePromisesBroken(loanId: string) {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      await prisma.$executeRaw(Prisma.sql`
        UPDATE payment_promises
        SET status = 'BROKEN', updated_at = NOW()
        WHERE loan_id = ${loanId}
          AND due_date < ${dominicanToday()}::date
          AND status IN ('PENDING', 'PARTIAL')
      `);
      return;
    }
    await prisma.paymentPromise.updateMany({
      where: {
        loanId,
        dueDate: { lt: dominicanToday() },
        status: { in: ['PENDING', 'PARTIAL'] },
      },
      data: { status: 'BROKEN' },
    });
  }
}
