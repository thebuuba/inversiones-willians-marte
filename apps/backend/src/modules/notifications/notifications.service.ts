import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { hasPgPool, Prisma, prisma, runPgTransaction } from '@inversiones/database';
import type { NotificationItem, TaskPriority } from '@inversiones/shared';
import { ReportsService } from '../reports/reports.service';
import { resolvePortfolioScope, type ScopeUser } from '../../common/portfolio-scope';
import { cachedRead, invalidateReadCaches, scopeCacheKey } from '../../common/read-cache';

const priorityRank: Record<TaskPriority, number> = {
  URGENT: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

const DAY_IN_MS = 86_400_000;
const NOTIFICATIONS_CACHE_TTL_MS = 20_000;

export function clearNotificationsCache() {
  invalidateReadCaches();
}

function dominicanDateKey(value: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santo_Domingo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(value);
}

function formatDopCompact(amount: number): string {
  return `RD$ ${amount.toLocaleString('es-DO', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

@Injectable()
export class NotificationsService {
  constructor(private readonly reports: ReportsService) {}

  private async findScheduledWithdrawals(isAdmin: boolean) {
    if (!isAdmin) return [];
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const rows = await prisma.$queryRaw<
        Array<{
          id: string;
          capital: unknown;
          scheduledWithdrawalDate: Date | null;
          scheduledWithdrawalAmount: unknown;
          scheduledWithdrawalNotes: string | null;
          scheduledWithdrawalCreatedAt: Date | null;
          investorId: string;
          investorName: string;
          investorCode: string;
        }>
      >(Prisma.sql`
        SELECT inv.id,
               inv.capital,
               inv.scheduled_withdrawal_date AS "scheduledWithdrawalDate",
               inv.scheduled_withdrawal_amount AS "scheduledWithdrawalAmount",
               inv.scheduled_withdrawal_notes AS "scheduledWithdrawalNotes",
               inv.scheduled_withdrawal_created_at AS "scheduledWithdrawalCreatedAt",
               i.id AS "investorId",
               i.name AS "investorName",
               i.code AS "investorCode"
        FROM investor_investments inv
        JOIN investors i ON i.id = inv.investor_id
        WHERE inv.status = 'ACTIVE' AND inv.scheduled_withdrawal_date IS NOT NULL
        ORDER BY inv.scheduled_withdrawal_date ASC
        LIMIT 50
      `);
      return rows.map((row) => ({
        id: row.id,
        capital: row.capital,
        scheduledWithdrawalDate: row.scheduledWithdrawalDate,
        scheduledWithdrawalAmount: row.scheduledWithdrawalAmount,
        scheduledWithdrawalNotes: row.scheduledWithdrawalNotes,
        scheduledWithdrawalCreatedAt: row.scheduledWithdrawalCreatedAt,
        investor: {
          id: row.investorId,
          name: row.investorName,
          code: row.investorCode,
        },
      }));
    }
    if (!prisma.investorInvestment?.findMany) return [];
    return prisma.investorInvestment.findMany({
      where: { status: 'ACTIVE', scheduledWithdrawalDate: { not: null } },
      include: { investor: { select: { id: true, name: true, code: true } } },
      orderBy: { scheduledWithdrawalDate: 'asc' },
      take: 50,
    });
  }

  private async findOpenTasks(userId: string) {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const rows = await prisma.$queryRaw<
        Array<{
          id: string;
          title: string;
          dueDate: Date | null;
          createdAt: Date;
          createdById: string;
          priority: TaskPriority;
          createdByUserId: string;
          createdByName: string;
        }>
      >(Prisma.sql`
        SELECT t.id,
               t.title,
               t.due_date AS "dueDate",
               t.created_at AS "createdAt",
               t.created_by AS "createdById",
               t.priority,
               u.id AS "createdByUserId",
               u.name AS "createdByName"
        FROM tasks t
        JOIN users u ON u.id = t.created_by
        WHERE t.assigned_to = ${userId} AND t.status <> 'COMPLETED'
        ORDER BY t.priority DESC, t.due_date ASC, t.created_at DESC
        LIMIT 50
      `);
      return rows.map((row) => ({
        id: row.id,
        title: row.title,
        dueDate: row.dueDate,
        createdAt: row.createdAt,
        createdById: row.createdById,
        priority: row.priority,
        createdBy: { id: row.createdByUserId, name: row.createdByName },
      }));
    }
    return prisma.task.findMany({
      where: { assignedToId: userId, status: { not: 'COMPLETED' } },
      include: { createdBy: { select: { id: true, name: true } } },
      orderBy: [{ priority: 'desc' }, { dueDate: 'asc' }, { createdAt: 'desc' }],
      take: 50,
    });
  }

  async findAll(user: ScopeUser) {
    const scope = await resolvePortfolioScope(user);
    return cachedRead(
      `notifications:${scopeCacheKey(scope)}:${user.id}`,
      NOTIFICATIONS_CACHE_TTL_MS,
      async () => {
        const isAdmin = user.role === 'ADMIN';
        const [tasks, priorities, scheduledWithdrawals] = await Promise.all([
          this.findOpenTasks(user.id),
          this.reports.collectionPriorities(scope),
          this.findScheduledWithdrawals(isAdmin),
        ]);

        const now = new Date();
        const todayUtc = new Date(`${dominicanDateKey(now)}T12:00:00.000Z`);

        const withdrawalItems: NotificationItem[] = scheduledWithdrawals
          .filter((inv) => inv.scheduledWithdrawalDate != null)
          .map((inv) => {
            const scheduledDate = inv.scheduledWithdrawalDate!;
            const dateKey = scheduledDate.toISOString().slice(0, 10);
            const scheduledUtc = new Date(`${dateKey}T12:00:00.000Z`);
            const daysUntil = Math.round((scheduledUtc.getTime() - todayUtc.getTime()) / DAY_IN_MS);
            const amount = Number(inv.scheduledWithdrawalAmount ?? inv.capital ?? 0);
            const formattedDate = scheduledUtc.toLocaleDateString('es-DO', {
              day: 'numeric',
              month: 'short',
              timeZone: 'UTC',
            });
            const priority: TaskPriority =
              daysUntil <= 0
                ? 'URGENT'
                : daysUntil <= 7
                  ? 'HIGH'
                  : daysUntil <= 30
                    ? 'MEDIUM'
                    : 'LOW';
            const bucket = daysUntil <= 0 ? 'due' : daysUntil <= 7 ? 'week' : 'scheduled';
            const timingText =
              daysUntil < 0
                ? `Atrasado ${Math.abs(daysUntil)} ${Math.abs(daysUntil) === 1 ? 'día' : 'días'} (${formattedDate})`
                : daysUntil === 0
                  ? 'Entrega programada para hoy'
                  : daysUntil === 1
                    ? `Entrega mañana (${formattedDate})`
                    : `Para el ${formattedDate} (en ${daysUntil} días)`;
            return {
              key: `investor-withdrawal:${inv.id}:${dateKey}:${bucket}`,
              kind: 'INVESTOR_WITHDRAWAL' as const,
              title: `Retiro programado: ${inv.investor.name}`,
              description: `${formatDopCompact(amount)} · ${timingText}${inv.scheduledWithdrawalNotes ? ` · ${inv.scheduledWithdrawalNotes}` : ''}`,
              href: `/inversiones/${inv.id}`,
              createdAt: (inv.scheduledWithdrawalCreatedAt ?? scheduledDate).toISOString(),
              read: false,
              priority,
            };
          });

        const items: NotificationItem[] = [
          ...withdrawalItems,
          ...tasks.map((task) => {
            const due = task.dueDate ? task.dueDate.toISOString().slice(0, 10) : 'sin-fecha';
            const dueToday = task.dueDate ? task.dueDate.getTime() <= now.getTime() : false;
            const source =
              task.createdById === user.id
                ? 'Tarea personal'
                : `Asignada por ${task.createdBy.name}`;
            return {
              key: `task:${task.id}:${dueToday ? due : 'asignada'}`,
              kind: 'TASK' as const,
              title: task.title,
              description: `${source}${task.dueDate ? ` · ${dueToday ? 'Vence hoy o está atrasada' : `Para ${task.dueDate.toLocaleDateString('es-DO')}`}` : ''}`,
              href: '/agenda',
              createdAt: (task.dueDate ?? task.createdAt).toISOString(),
              read: false,
              priority: task.priority,
            };
          }),
          ...priorities.map((item) => ({
            key: `collection:${item.loanId}:${item.level}`,
            kind: 'COLLECTION' as const,
            title: `Contactar a ${item.clientName}`,
            description: `${item.suggestedAction} · ${item.daysOverdue} días de atraso`,
            href: `/prestamos/${item.loanId}`,
            createdAt: item.lastContactAt?.toISOString() ?? now.toISOString(),
            read: false,
            priority: item.level,
          })),
        ];

        const itemKeys = items.map((item) => item.key);
        const reads =
          itemKeys.length === 0
            ? []
            : typeof hasPgPool === 'function' && hasPgPool()
              ? await prisma.$queryRaw<Array<{ key: string }>>(Prisma.sql`
                  SELECT key
                  FROM notification_reads
                  WHERE user_id = ${user.id} AND key IN (${Prisma.join(itemKeys)})
                `)
              : await prisma.notificationRead.findMany({
                  where: { userId: user.id, key: { in: itemKeys } },
                  select: { key: true },
                });
        const readKeys = new Set(reads.map((read) => read.key));

        return items
          .map((item) => ({ ...item, read: readKeys.has(item.key) }))
          .sort(
            (a, b) =>
              Number(a.read) - Number(b.read) ||
              priorityRank[b.priority] - priorityRank[a.priority] ||
              new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
          );
      },
    );
  }

  async markRead(userId: string, keys: string[]) {
    const uniqueKeys = [...new Set(keys.filter(Boolean))];
    if (uniqueKeys.length === 0) return { marked: 0 };

    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const now = new Date();
      await runPgTransaction(async (tx) => {
        const values = uniqueKeys.map(
          (key) => Prisma.sql`(${randomUUID()}, ${userId}, ${key}, ${now})`,
        );
        await tx.$executeRaw(Prisma.sql`
          INSERT INTO notification_reads (id, user_id, key, read_at)
          VALUES ${Prisma.join(values)}
          ON CONFLICT (user_id, key) DO UPDATE SET read_at = EXCLUDED.read_at
        `);
      });
    } else {
      await prisma.$transaction(
        uniqueKeys.map((key) =>
          prisma.notificationRead.upsert({
            where: { userId_key: { userId, key } },
            create: { userId, key },
            update: { readAt: new Date() },
          }),
        ),
      );
    }
    clearNotificationsCache();
    return { marked: uniqueKeys.length };
  }
}
