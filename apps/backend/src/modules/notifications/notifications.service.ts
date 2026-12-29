import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { hasPgPool, Prisma, prisma, runPgTransaction } from '@inversiones/database';
import {
  hasPermission,
  resolveUserPermissions,
  type NotificationItem,
  type TaskPriority,
} from '@inversiones/shared';
import { ReportsService } from '../reports/reports.service';
import {
  getInvestmentPeriodStatus,
  investmentBusinessDate,
} from '../investments/investment-period-status';
import {
  loanScopeSql,
  loanWhereVisible,
  resolvePortfolioScope,
  type PortfolioScope,
  type ScopeUser,
} from '../../common/portfolio-scope';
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

type PromiseReminder = {
  id: string;
  loanId: string;
  amount: unknown;
  fulfilledAmount: unknown;
  dueDate: Date;
  createdAt: Date;
  client: { firstName: string; lastName: string };
  loan: { loanNumber: number };
};
type InterestReminder = {
  id: string;
  monthlyPayment: unknown;
  startDate: Date | null;
  createdAt: Date;
  investor: { id: string; name: string };
  payments: { periodYear: number; periodMonth: number; amount: unknown }[];
};
type RequestReminder = {
  id: string;
  firstName: string | null;
  lastName: string | null;
  amount: unknown;
  createdAt: Date;
  client?: { firstName: string; lastName: string } | null;
};
type PayrollReminder = {
  id: string;
  changeAmount: unknown;
  createdAt: Date;
  client: { firstName: string; lastName: string };
};

@Injectable()
export class NotificationsService {
  constructor(private readonly reports: ReportsService) {}

  private async findPaymentPromises(
    scope: PortfolioScope,
    tomorrow: Date,
  ): Promise<PromiseReminder[]> {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const rows = await prisma.$queryRaw<
        Array<
          Omit<PromiseReminder, 'client' | 'loan'> & {
            firstName: string;
            lastName: string;
            loanNumber: number;
          }
        >
      >(Prisma.sql`
        SELECT p.id, p.loan_id AS "loanId", p.amount, p.fulfilled_amount AS "fulfilledAmount",
               p.due_date AS "dueDate", p.created_at AS "createdAt",
               c.first_name AS "firstName", c.last_name AS "lastName", l.loan_number AS "loanNumber"
        FROM payment_promises p JOIN loans l ON l.id = p.loan_id JOIN clients c ON c.id = p.client_id
        WHERE p.status IN ('PENDING', 'PARTIAL') AND p.due_date <= ${tomorrow}
          AND ${loanScopeSql(scope)}
        ORDER BY p.due_date ASC, p.created_at DESC LIMIT 50
      `);
      return rows.map((row) => ({
        ...row,
        client: { firstName: row.firstName, lastName: row.lastName },
        loan: { loanNumber: row.loanNumber },
      }));
    }
    if (!prisma.paymentPromise?.findMany) return [];
    return prisma.paymentPromise.findMany({
      where: {
        status: { in: ['PENDING', 'PARTIAL'] },
        dueDate: { lte: tomorrow },
        loan: loanWhereVisible(scope),
      },
      include: {
        client: { select: { firstName: true, lastName: true } },
        loan: { select: { loanNumber: true } },
      },
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }],
      take: 50,
    });
  }

  private async findInterestInvestments(): Promise<InterestReminder[]> {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const rows = await prisma.$queryRaw<
        Array<Omit<InterestReminder, 'investor'> & { investorId: string; investorName: string }>
      >(Prisma.sql`
        SELECT inv.id, inv.monthly_payment AS "monthlyPayment", inv.start_date AS "startDate",
               inv.created_at AS "createdAt", i.id AS "investorId", i.name AS "investorName",
               COALESCE((SELECT json_agg(json_build_object('periodYear', p.period_year,
                 'periodMonth', p.period_month, 'amount', p.amount)) FROM investor_payments p
                 WHERE p.investment_id = inv.id), '[]'::json) AS payments
        FROM investor_investments inv JOIN investors i ON i.id = inv.investor_id
        WHERE inv.status = 'ACTIVE' AND inv.monthly_payment > 0
      `);
      return rows.map((row) => ({
        ...row,
        investor: { id: row.investorId, name: row.investorName },
      }));
    }
    if (!prisma.investorInvestment?.findMany) return [];
    return prisma.investorInvestment.findMany({
      where: { status: 'ACTIVE', monthlyPayment: { gt: 0 } },
      include: {
        investor: { select: { id: true, name: true } },
        payments: { select: { periodYear: true, periodMonth: true, amount: true } },
      },
    });
  }

  private async findPendingRequests(scope: PortfolioScope): Promise<RequestReminder[]> {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      return prisma.$queryRaw<RequestReminder[]>(Prisma.sql`
        SELECT r.id, r.first_name AS "firstName", r.last_name AS "lastName", r.amount,
               r.created_at AS "createdAt", CASE WHEN c.id IS NULL THEN NULL ELSE
               json_build_object('firstName', c.first_name, 'lastName', c.last_name) END AS client
        FROM loan_requests r LEFT JOIN clients c ON c.id = r.client_id
        WHERE r.status IN ('PENDING', 'UNDER_REVIEW')
          AND ${scope.isAdmin || scope.unrestricted ? Prisma.sql`TRUE` : Prisma.sql`r.created_by = ${scope.userId}`}
        ORDER BY r.created_at ASC
      `);
    }
    if (!prisma.loanRequest?.findMany) return [];
    return prisma.loanRequest.findMany({
      where: {
        status: { in: ['PENDING', 'UNDER_REVIEW'] },
        ...(scope.isAdmin || scope.unrestricted ? {} : { createdById: scope.userId }),
      },
      include: { client: { select: { firstName: true, lastName: true } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  private async findPendingPayroll(): Promise<PayrollReminder[]> {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const rows = await prisma.$queryRaw<
        Array<Omit<PayrollReminder, 'client'> & { firstName: string; lastName: string }>
      >(Prisma.sql`
        SELECT pe.id, pe.change_amount AS "changeAmount", pe.created_at AS "createdAt",
               c.first_name AS "firstName", c.last_name AS "lastName"
        FROM payroll_entries pe JOIN clients c ON c.id = pe.client_id
        WHERE pe.change_status = 'PENDING' AND pe.change_amount > 0
        ORDER BY pe.created_at ASC LIMIT 20
      `);
      return rows.map((row) => ({
        ...row,
        client: { firstName: row.firstName, lastName: row.lastName },
      }));
    }
    if (!prisma.payrollEntry?.findMany) return [];
    return prisma.payrollEntry.findMany({
      where: { changeStatus: 'PENDING', changeAmount: { gt: 0 } },
      include: { client: { select: { firstName: true, lastName: true } } },
      orderBy: { createdAt: 'asc' },
      take: 20,
    });
  }

  private async findScheduledWithdrawals(canViewInvestors: boolean) {
    if (!canViewInvestors) return [];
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
        const effectivePermissions = resolveUserPermissions(
          user.role,
          user.permissions ?? undefined,
        );
        const canViewCollections = hasPermission(
          effectivePermissions,
          'collections.view',
          user.role,
        );
        const canViewInvestors = hasPermission(effectivePermissions, 'investors.view', user.role);
        const canViewRequests = hasPermission(effectivePermissions, 'requests.view', user.role);
        const canViewPayroll = hasPermission(effectivePermissions, 'payroll.view', user.role);
        const now = new Date();
        const todayUtc = new Date(`${dominicanDateKey(now)}T12:00:00.000Z`);
        const tomorrow = new Date(todayUtc.getTime() + DAY_IN_MS);
        const [tasks, priorities, scheduledWithdrawals, promises, investments, requests, payroll] =
          await Promise.all([
            canViewCollections ? this.findOpenTasks(user.id) : Promise.resolve([]),
            canViewCollections ? this.reports.collectionPriorities(scope) : Promise.resolve([]),
            this.findScheduledWithdrawals(canViewInvestors),
            canViewCollections ? this.findPaymentPromises(scope, tomorrow) : Promise.resolve([]),
            canViewInvestors ? this.findInterestInvestments() : Promise.resolve([]),
            canViewRequests ? this.findPendingRequests(scope) : Promise.resolve([]),
            canViewPayroll ? this.findPendingPayroll() : Promise.resolve([]),
          ]);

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

        const promiseItems: NotificationItem[] = promises.flatMap((promise) => {
          // PostgreSQL DATE values are calendar dates, independent of the server timezone.
          const dateKey = promise.dueDate.toISOString().slice(0, 10);
          const days = Math.round(
            (new Date(`${dateKey}T12:00:00Z`).getTime() - todayUtc.getTime()) / DAY_IN_MS,
          );
          const remaining = Math.max(0, Number(promise.amount) - Number(promise.fulfilledAmount));
          if (days > 1 || remaining <= 0) return [];
          const bucket = days < 0 ? 'overdue' : days === 0 ? 'today' : 'tomorrow';
          const label =
            days < 0
              ? 'Promesa vencida'
              : days === 0
                ? 'Promesa de pago hoy'
                : 'Promesa de pago mañana';
          return [
            {
              key: `promise:${promise.id}:${dateKey}:${bucket}`,
              kind: 'PAYMENT_PROMISE',
              title: `${label}: ${promise.client.firstName} ${promise.client.lastName}`,
              description: `${formatDopCompact(remaining)} pendiente${promise.loan.loanNumber != null ? ` · Préstamo #${promise.loan.loanNumber}` : ''}`,
              href: `/prestamos/${promise.loanId}`,
              createdAt: promise.createdAt.toISOString(),
              read: false,
              priority: days < 0 ? 'URGENT' : days === 0 ? 'HIGH' : 'MEDIUM',
            },
          ];
        });
        const interestItems: NotificationItem[] = investments.flatMap((investment) => {
          if (!(Number(investment.monthlyPayment) > 0)) return [];
          const status = getInvestmentPeriodStatus(
            investment.startDate ?? investmentBusinessDate(investment.createdAt),
            (investment.payments ?? []).map((payment) => ({
              ...payment,
              amount: Number(payment.amount),
            })),
            now,
            Number(investment.monthlyPayment),
          );
          if (!status.nextDueDate) return [];
          const dateKey = status.nextDueDate.toISOString().slice(0, 10);
          const days = Math.round((status.nextDueDate.getTime() - todayUtc.getTime()) / DAY_IN_MS);
          if (days > 3) return [];
          const bucket = days < 0 ? 'overdue' : days === 0 ? 'today' : 'upcoming';
          const label =
            days < 0 ? 'Interés vencido' : days === 0 ? 'Corte de interés hoy' : 'Próximo corte';
          return [
            {
              key: `investor-interest:${investment.id}:${status.currentPeriodYear}-${status.currentPeriodMonth}:${bucket}`,
              kind: 'INVESTOR_INTEREST',
              title: `${label}: ${investment.investor.name}`,
              description: `${formatDopCompact(Number(investment.monthlyPayment))} · Período ${status.currentPeriodMonth}/${status.currentPeriodYear} · Corte ${dateKey}`,
              href: `/inversionistas/pago?investorId=${encodeURIComponent(investment.investor.id)}&investmentId=${encodeURIComponent(investment.id)}`,
              createdAt: status.nextDueDate.toISOString(),
              read: false,
              priority: days < 0 ? 'URGENT' : days === 0 ? 'HIGH' : 'MEDIUM',
            },
          ];
        });
        const requestItems: NotificationItem[] =
          requests.length > 5
            ? [
                {
                  key: `loan-requests:${requests
                    .map((request) => request.id)
                    .sort()
                    .join(',')}`,
                  kind: 'LOAN_REQUEST',
                  title: `${requests.length} solicitudes pendientes por revisar`,
                  description: `${formatDopCompact(requests.reduce((sum, request) => sum + Number(request.amount ?? 0), 0))} · Hasta ${Math.floor((now.getTime() - Math.min(...requests.map((request) => request.createdAt.getTime()))) / 3_600_000)} horas en espera`,
                  href: '/solicitudes',
                  createdAt: new Date(
                    Math.max(...requests.map((request) => request.createdAt.getTime())),
                  ).toISOString(),
                  read: false,
                  priority: requests.some(
                    (request) => now.getTime() - request.createdAt.getTime() > DAY_IN_MS,
                  )
                    ? 'HIGH'
                    : 'MEDIUM',
                },
              ]
            : requests.map((request) => ({
                key: `loan-request:${request.id}`,
                kind: 'LOAN_REQUEST',
                title: `Solicitud pendiente: ${[request.firstName ?? request.client?.firstName, request.lastName ?? request.client?.lastName].filter(Boolean).join(' ') || 'Sin nombre'}`,
                description: `${formatDopCompact(Number(request.amount ?? 0))} · ${Math.max(0, Math.floor((now.getTime() - request.createdAt.getTime()) / 3_600_000))} horas en espera`,
                href: '/solicitudes',
                createdAt: request.createdAt.toISOString(),
                read: false,
                priority:
                  now.getTime() - request.createdAt.getTime() > DAY_IN_MS ? 'HIGH' : 'MEDIUM',
              }));
        const payrollItems: NotificationItem[] =
          payroll.length === 0
            ? []
            : [
                {
                  key: `payroll-change:${payroll
                    .map((entry) => entry.id)
                    .sort()
                    .join(',')}`,
                  kind: 'PAYROLL_CHANGE',
                  title:
                    payroll.length === 1
                      ? `Sobrante de nómina pendiente: ${payroll[0].client.firstName} ${payroll[0].client.lastName}`
                      : `Sobrante de nómina pendiente: ${payroll.length} entregas`,
                  description: `${formatDopCompact(payroll.reduce((sum, entry) => sum + Number(entry.changeAmount), 0))} · ${payroll.length} ${payroll.length === 1 ? 'entrega pendiente' : 'entregas pendientes'}`,
                  href: '/nomina',
                  createdAt: new Date(
                    Math.min(...payroll.map((entry) => entry.createdAt.getTime())),
                  ).toISOString(),
                  read: false,
                  priority: payroll.some(
                    (entry) => now.getTime() - entry.createdAt.getTime() > 2 * DAY_IN_MS,
                  )
                    ? 'HIGH'
                    : 'MEDIUM',
                },
              ];

        const items: NotificationItem[] = [
          ...withdrawalItems,
          ...promiseItems,
          ...interestItems,
          ...requestItems,
          ...payrollItems,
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

    const chunkSize = 200;
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const now = new Date();
      await runPgTransaction(async (tx) => {
        for (let i = 0; i < uniqueKeys.length; i += chunkSize) {
          const chunk = uniqueKeys.slice(i, i + chunkSize);
          const values = chunk.map(
            (key) => Prisma.sql`(${randomUUID()}, ${userId}, ${key}, ${now})`,
          );
          await tx.$executeRaw(Prisma.sql`
            INSERT INTO notification_reads (id, user_id, key, read_at)
            VALUES ${Prisma.join(values)}
            ON CONFLICT (user_id, key) DO UPDATE SET read_at = EXCLUDED.read_at
          `);
        }
      });
    } else {
      for (let i = 0; i < uniqueKeys.length; i += chunkSize) {
        const chunk = uniqueKeys.slice(i, i + chunkSize);
        const now = new Date();
        await prisma.$transaction(
          chunk.map((key) =>
            prisma.notificationRead.upsert({
              where: { userId_key: { userId, key } },
              create: { userId, key },
              update: { readAt: now },
            }),
          ),
        );
      }
    }
    clearNotificationsCache();
    return { marked: uniqueKeys.length };
  }
}
