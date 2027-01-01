import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { hasPgPool, prisma, Prisma, runPgTransaction } from '@inversiones/database';
import { serializeClientCard } from '../../common/serialize-client-card';
import type {
  PayrollEntryItem,
  PayrollQueueClient,
  PayrollRunDetail,
  PayrollRunStatus,
  PayrollRunSummary,
} from '@inversiones/shared';
import {
  assertClientAccess,
  clientScopeSql,
  clientWhereVisible,
  loanScopeSql,
  loanWhereVisible,
  type PortfolioScope,
} from '../../common/portfolio-scope';
import { centsToDecimal, moneyToCents } from '../../common/money';
import { cachedRead, invalidateReadCaches, scopeCacheKey } from '../../common/read-cache';
import { PaymentsService } from '../payments/payments.service';
import { CreatePayrollEntryDto } from './dto/create-payroll-entry.dto';
import { CreatePayrollRunDto } from './dto/create-payroll-run.dto';
import { EnsurePayrollMonthDto } from './dto/ensure-payroll-month.dto';
import { SkipPayrollClientDto } from './dto/skip-payroll-client.dto';

const entryInclude = {
  client: true,
  run: true,
  createdBy: { select: { name: true } },
  deliveredBy: { select: { name: true } },
} as const;
type Entry = Prisma.PayrollEntryGetPayload<{ include: typeof entryInclude }>;
const runInclude = {
  portfolio: true,
  createdBy: { select: { name: true } },
  entries: true,
} as const;
type Run = Prisma.PayrollRunGetPayload<{ include: typeof runInclude }>;

function runScopeSql(scope: PortfolioScope): Prisma.Sql {
  if (scope.isAdmin) return Prisma.sql`TRUE`;
  return Prisma.sql`(
    ${scope.portfolioIds.length > 0 ? Prisma.sql`r.portfolio_id IN (${Prisma.join(scope.portfolioIds)}) OR` : Prisma.empty}
    (r.portfolio_id IS NULL AND r.created_by = ${scope.userId})
  )`;
}

async function directRuns(
  scope: PortfolioScope,
  id?: string,
  filter: Prisma.Sql = Prisma.sql`TRUE`,
): Promise<Run[]> {
  const runs = await prisma.$queryRaw<Run[]>`
    SELECT r.id, r.title, r.cut_day AS "cutDay", r.period_month AS "periodMonth", r.portfolio_id AS "portfolioId",
      r.status::text AS status, r.notes, r.created_by AS "createdById",
      r.created_at AS "createdAt", r.closed_at AS "closedAt",
      CASE WHEN pf.id IS NULL THEN NULL ELSE jsonb_build_object('name', pf.name, 'color', pf.color) END AS portfolio,
      jsonb_build_object('name', u.name) AS "createdBy"
    FROM payroll_runs r
    LEFT JOIN portfolios pf ON pf.id = r.portfolio_id
    JOIN users u ON u.id = r.created_by
    WHERE ${runScopeSql(scope)} AND ${filter} ${id ? Prisma.sql`AND r.id = ${id}` : Prisma.empty}
    ORDER BY r.period_month DESC NULLS LAST, r.created_at DESC
  `;
  if (runs.length === 0) return [];
  const entries = await directEntries(
    scope,
    Prisma.sql`pe.run_id IN (${Prisma.join(runs.map((run) => run.id))})`,
  );
  return runs.map((run) => ({
    ...run,
    entries: entries.filter((entry) => entry.runId === run.id),
  }));
}

async function directEntries(scope: PortfolioScope, filter: Prisma.Sql): Promise<Entry[]> {
  return prisma.$queryRaw<Entry[]>`
    SELECT pe.id, pe.run_id AS "runId", pe.client_id AS "clientId",
      pe.card_id AS "cardId", pe.bank_snapshot AS "bankSnapshot",
      pe.card_last4_snapshot AS "cardLast4Snapshot", pe.entry_status::text AS "entryStatus",
      pe.withdrawn_amount::float8 AS "withdrawnAmount", pe.applied_total::float8 AS "appliedTotal",
      pe.change_amount::float8 AS "changeAmount", pe.change_status::text AS "changeStatus",
      pe.withdrawn_date AS "withdrawnDate", pe.delivered_at AS "deliveredAt",
      pe.delivered_by AS "deliveredById", pe.cash_in_movement_id AS "cashInMovementId",
      pe.cash_out_movement_id AS "cashOutMovementId", pe.payment_ids AS "paymentIds",
      pe.notes, pe.created_by AS "createdById", pe.created_at AS "createdAt", pe.updated_at AS "updatedAt",
      jsonb_build_object('firstName', c.first_name, 'lastName', c.last_name) AS client,
      jsonb_build_object('title', r.title) AS run,
      jsonb_build_object('name', cb.name) AS "createdBy",
      CASE WHEN db.id IS NULL THEN NULL ELSE jsonb_build_object('name', db.name) END AS "deliveredBy"
    FROM payroll_entries pe
    JOIN clients c ON c.id = pe.client_id
    JOIN payroll_runs r ON r.id = pe.run_id
    JOIN users cb ON cb.id = pe.created_by
    LEFT JOIN users db ON db.id = pe.delivered_by
    WHERE ${filter}
      ${scope.isAdmin ? Prisma.empty : Prisma.sql`AND ${clientScopeSql(scope)} AND ${runScopeSql(scope)}`}
    ORDER BY pe.withdrawn_date DESC, pe.created_at DESC
  `;
}

async function directPortfolios(scope: PortfolioScope) {
  return prisma.$queryRaw<Array<{ id: string; name: string }>>`
    SELECT id, name FROM portfolios
    ${scope.isAdmin ? Prisma.empty : scope.portfolioIds.length > 0 ? Prisma.sql`WHERE id IN (${Prisma.join(scope.portfolioIds)})` : Prisma.sql`WHERE FALSE`}
  `;
}

function isCutDayPortfolioName(name: string | null | undefined, cutDay: number): boolean {
  return new RegExp(`(?:^|\\D)${cutDay}(?:\\D|$)`).test(name ?? '');
}

async function resolveMatchedPortfolioIds(
  scope: PortfolioScope,
  run: { portfolioId: string | null; cutDay: number | null },
): Promise<string[]> {
  if (run.portfolioId) return [run.portfolioId];
  if (!run.cutDay) return [];
  const portfolios = await prisma.portfolio.findMany({
    where: scope.isAdmin ? {} : { id: { in: scope.portfolioIds } },
    select: { id: true, name: true },
  });
  return (portfolios ?? [])
    .filter((portfolio) => isCutDayPortfolioName(portfolio.name, run.cutDay!))
    .map((portfolio) => portfolio.id);
}

function matchedPortfolioIdsForRun(
  portfolios: Array<{ id: string; name: string | null }>,
  run: { portfolioId: string | null; cutDay: number | null },
): string[] {
  if (run.portfolioId) return [run.portfolioId];
  if (!run.cutDay) return [];
  return portfolios
    .filter((portfolio) => isCutDayPortfolioName(portfolio.name, run.cutDay!))
    .map((portfolio) => portfolio.id);
}

const periodMonthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;
const spanishMonthNames = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

function dominicanMonth(date = new Date()): string {
  return new Date(date.getTime() - 4 * 60 * 60 * 1000).toISOString().slice(0, 7);
}

type RunPaymentWindowInput = {
  periodMonth?: string | null;
  createdAt: Date;
  status: PayrollRunStatus;
  closedAt: Date | null;
};

function resolveRunPaymentWindow(run: RunPaymentWindowInput) {
  if (run.periodMonth && periodMonthPattern.test(run.periodMonth)) {
    const [year, month] = run.periodMonth.split('-').map(Number);
    return {
      paymentStart: new Date(Date.UTC(year, month - 1, 1)),
      paymentEnd: new Date(Date.UTC(year, month, 1) - 1),
      useCalendarMonth: true,
    };
  }
  const paymentStart = new Date(
    Date.UTC(
      run.createdAt.getUTCFullYear(),
      run.createdAt.getUTCMonth(),
      run.createdAt.getUTCDate(),
      0,
      0,
      0,
      0,
    ),
  );
  const paymentEnd = run.status === 'CLOSED' && run.closedAt ? run.closedAt : undefined;
  return { paymentStart, paymentEnd, useCalendarMonth: false };
}

function buildRunPaymentWindowFilter(run: RunPaymentWindowInput): Prisma.PaymentWhereInput {
  const { paymentStart: start, paymentEnd: end, useCalendarMonth } = resolveRunPaymentWindow(run);
  if (useCalendarMonth) return { paymentDate: { gte: start, lte: end } };
  return {
    OR: [
      { paymentDate: { gte: start, ...(end ? { lte: end } : {}) } },
      { createdAt: { gte: run.createdAt, ...(end ? { lte: end } : {}) } },
    ],
  };
}

function runPaymentWindowSql(run: RunPaymentWindowInput): Prisma.Sql {
  const { paymentStart, paymentEnd, useCalendarMonth } = resolveRunPaymentWindow(run);
  const paymentDateSql = Prisma.sql`p.payment_date >= ${paymentStart} ${paymentEnd ? Prisma.sql`AND p.payment_date <= ${paymentEnd}` : Prisma.empty}`;
  return useCalendarMonth
    ? paymentDateSql
    : Prisma.sql`((${paymentDateSql}) OR (p.created_at >= ${run.createdAt} ${paymentEnd ? Prisma.sql`AND p.created_at <= ${paymentEnd}` : Prisma.empty}))`;
}

function runWhereVisible(scope: PortfolioScope): Prisma.PayrollRunWhereInput {
  return scope.isAdmin
    ? {}
    : {
        OR: [
          { portfolioId: { in: scope.portfolioIds } },
          { portfolioId: null, createdById: scope.userId },
        ],
      };
}

function entryWhereVisible(scope: PortfolioScope): Prisma.PayrollEntryWhereInput {
  return scope.isAdmin
    ? {}
    : { AND: [{ client: clientWhereVisible(scope) }, { run: runWhereVisible(scope) }] };
}

function total(
  entries: Array<{
    withdrawnAmount: unknown;
    appliedTotal: unknown;
    changeAmount: unknown;
    changeStatus: string;
  }>,
  key: 'withdrawnAmount' | 'appliedTotal' | 'changeAmount',
  status?: string,
) {
  return centsToDecimal(
    entries
      .filter((entry) => !status || entry.changeStatus === status)
      .reduce((sum, entry) => sum + moneyToCents(String(entry[key])), 0),
  );
}

function entryItem(entry: Entry): PayrollEntryItem {
  return {
    entryStatus: entry.entryStatus ?? 'COLLECTED',
    id: entry.id,
    runId: entry.runId,
    runTitle: entry.run.title,
    clientId: entry.clientId,
    clientName: `${entry.client.firstName} ${entry.client.lastName}`,
    cardId: entry.cardId,
    bankSnapshot: entry.bankSnapshot,
    cardLast4Snapshot: entry.cardLast4Snapshot,
    withdrawnAmount: Number(entry.withdrawnAmount),
    appliedTotal: Number(entry.appliedTotal),
    changeAmount: Number(entry.changeAmount),
    changeStatus: entry.changeStatus,
    withdrawnDate: entry.withdrawnDate.toISOString(),
    deliveredAt: entry.deliveredAt?.toISOString() ?? null,
    deliveredByName: entry.deliveredBy?.name,
    createdByName: entry.createdBy.name,
    paymentIds: entry.paymentIds,
    notes: entry.notes,
    createdAt: entry.createdAt.toISOString(),
  };
}

function runSummary(
  run: Omit<Run, 'portfolio' | 'entries'> & {
    portfolio: Pick<NonNullable<Run['portfolio']>, 'name' | 'color'> | null;
    entries: Array<
      Pick<
        Run['entries'][number],
        | 'id'
        | 'clientId'
        | 'entryStatus'
        | 'withdrawnAmount'
        | 'appliedTotal'
        | 'changeAmount'
        | 'changeStatus'
        | 'paymentIds'
      >
    >;
  },
): PayrollRunSummary {
  const collectedEntries = run.entries.filter((entry) => entry.entryStatus !== 'SKIPPED');
  return {
    id: run.id,
    title: run.title,
    periodMonth: run.periodMonth ?? null,
    cutDay: run.cutDay,
    portfolioId: run.portfolioId,
    portfolioName: run.portfolio?.name,
    portfolioColor: run.portfolio?.color,
    status: run.status,
    notes: run.notes,
    createdAt: run.createdAt.toISOString(),
    closedAt: run.closedAt?.toISOString() ?? null,
    createdByName: run.createdBy.name,
    totalWithdrawn: total(collectedEntries, 'withdrawnAmount'),
    totalApplied: total(collectedEntries, 'appliedTotal'),
    pendingChangeTotal: total(collectedEntries, 'changeAmount', 'PENDING'),
    deliveredChangeTotal: total(collectedEntries, 'changeAmount', 'DELIVERED'),
    entriesCount: collectedEntries.length,
    processedClientsCount: new Set(collectedEntries.map((entry) => entry.clientId)).size,
    pendingChangeCount: collectedEntries.filter((entry) => entry.changeStatus === 'PENDING').length,
  };
}

function validatedCents(value: number, positive = false): number {
  if (!Number.isFinite(value) || value < (positive ? 0.01 : 0) || value > 999999999999.99) {
    throw new BadRequestException('Invalid monetary amount');
  }
  const cents = moneyToCents(value);
  if (centsToDecimal(cents) !== value)
    throw new BadRequestException('Amounts must have at most two decimal places');
  return cents;
}

@Injectable()
export class PayrollService {
  private readonly monthRunsInFlight = new Map<string, Promise<PayrollRunSummary>>();
  constructor(private readonly payments: PaymentsService) {}

  private async loadRun(scope: PortfolioScope, id: string) {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const run = (await directRuns(scope, id))[0];
      if (!run) throw new NotFoundException('Payroll run not found');
      return run;
    }
    const run = await prisma.payrollRun.findFirst({
      where: { AND: [{ id }, runWhereVisible(scope)] },
      include: { ...runInclude, entries: { where: entryWhereVisible(scope) } },
    });
    if (!run) throw new NotFoundException('Payroll run not found');
    return run;
  }

  async findRuns(scope: PortfolioScope): Promise<PayrollRunSummary[]> {
    return cachedRead(`payroll:runs:${scopeCacheKey(scope)}`, 60_000, async () => {
      const useDirectSql = typeof hasPgPool === 'function' && hasPgPool();
      const runs = useDirectSql
        ? await directRuns(scope)
        : await prisma.payrollRun.findMany({
            where: runWhereVisible(scope),
            include: {
              portfolio: { select: { name: true, color: true } },
              createdBy: { select: { name: true } },
              entries: {
                where: entryWhereVisible(scope),
                select: {
                  id: true,
                  clientId: true,
                  entryStatus: true,
                  withdrawnAmount: true,
                  appliedTotal: true,
                  changeAmount: true,
                  changeStatus: true,
                  paymentIds: true,
                },
              },
            },
            orderBy: [{ periodMonth: 'desc' }, { createdAt: 'desc' }],
          });
      if (runs.length === 0) return [];

      const needsAutomaticPortfolioMatch = runs.some((run) => !run.portfolioId && run.cutDay);
      const portfolios = needsAutomaticPortfolioMatch
        ? useDirectSql
          ? await directPortfolios(scope)
          : await prisma.portfolio.findMany({
              where: scope.isAdmin ? {} : { id: { in: scope.portfolioIds } },
              select: { id: true, name: true },
            })
        : [];
      const needsEntryFallback = runs.some(
        (run) =>
          !run.portfolioId && run.cutDay && matchedPortfolioIdsForRun(portfolios, run).length === 0,
      );
      // A payment recorded in another run can still be external activity for this run.
      // Only exclude IDs that every returned run already accounts for.
      const entryPaymentIdsByRun = runs.map(
        (run) => new Set(run.entries.flatMap((entry) => entry.paymentIds ?? [])),
      );
      const allKnownEntryPaymentIds = [...entryPaymentIdsByRun[0]].filter((id) =>
        entryPaymentIdsByRun.every((paymentIds) => paymentIds.has(id)),
      );
      const windows = runs.map(resolveRunPaymentWindow);
      const earliestPaymentDate = new Date(
        Math.min(...windows.map((window) => window.paymentStart.getTime())),
      );
      const earliestCreatedAt = new Date(Math.min(...runs.map((run) => run.createdAt.getTime())));
      const allRunsBounded = windows.every((window) => window.paymentEnd !== undefined);
      const latestPaymentEnd = allRunsBounded
        ? new Date(Math.max(...windows.map((window) => window.paymentEnd!.getTime())))
        : undefined;
      const allCalendarMonths = windows.every((window) => window.useCalendarMonth);
      const aggregatePaymentWindow: Prisma.PaymentWhereInput = allCalendarMonths
        ? {
            paymentDate: {
              gte: earliestPaymentDate,
              ...(latestPaymentEnd ? { lte: latestPaymentEnd } : {}),
            },
          }
        : {
            OR: [
              {
                paymentDate: {
                  gte: earliestPaymentDate,
                  ...(latestPaymentEnd ? { lte: latestPaymentEnd } : {}),
                },
              },
              {
                createdAt: {
                  gte: earliestCreatedAt,
                  ...(latestPaymentEnd ? { lte: latestPaymentEnd } : {}),
                },
              },
            ],
          };
      const useRawSql =
        useDirectSql || (typeof prisma.$queryRaw === 'function' && !needsEntryFallback);
      const payments = useRawSql
        ? (
            await prisma.$queryRaw<
              Array<{
                id: string;
                clientId: number;
                amount: number;
                paymentDate: Date;
                createdAt: Date;
                portfolioId: string | null;
                payrollDay: string | null;
              }>
            >`
              SELECT p.id, p.client_id AS "clientId", p.amount::float8 AS amount,
                     p.payment_date AS "paymentDate", p.created_at AS "createdAt",
                     l.portfolio_id AS "portfolioId", c.payroll_day AS "payrollDay"
              FROM payments p
              JOIN loans l ON l.id = p.loan_id
              JOIN clients c ON c.id = p.client_id
              WHERE c.active = true
                ${scope.isAdmin ? Prisma.empty : Prisma.sql`AND ${clientScopeSql(scope)}`}
                AND (
                  (p.payment_date >= ${earliestPaymentDate} ${latestPaymentEnd ? Prisma.sql`AND p.payment_date <= ${latestPaymentEnd}` : Prisma.empty})
                  ${allCalendarMonths ? Prisma.empty : Prisma.sql`OR (p.created_at >= ${earliestCreatedAt} ${latestPaymentEnd ? Prisma.sql`AND p.created_at <= ${latestPaymentEnd}` : Prisma.empty})`}
                )
                ${
                  allKnownEntryPaymentIds.length > 0 && allKnownEntryPaymentIds.length <= 500
                    ? Prisma.sql`AND p.id NOT IN (${Prisma.join(allKnownEntryPaymentIds)})`
                    : Prisma.empty
                }
                ${
                  scope.isAdmin
                    ? Prisma.empty
                    : scope.portfolioIds.length > 0
                      ? Prisma.sql`AND (l.portfolio_id IN (${Prisma.join(scope.portfolioIds)}) OR l.created_by = ${scope.userId})`
                      : Prisma.sql`AND l.created_by = ${scope.userId}`
                }
            `
          ).map((row) => ({
            id: row.id,
            clientId: Number(row.clientId),
            amount: row.amount,
            paymentDate: new Date(row.paymentDate),
            createdAt: new Date(row.createdAt),
            loan: {
              portfolioId: row.portfolioId,
              client: {
                payrollDay: row.payrollDay,
                payrollEntries: [] as Array<{ runId: string; changeStatus: string }>,
              },
            },
          }))
        : ((await prisma.payment?.findMany({
            where: {
              AND: [
                aggregatePaymentWindow,
                ...(allKnownEntryPaymentIds.length > 0 && allKnownEntryPaymentIds.length <= 500
                  ? [{ id: { notIn: allKnownEntryPaymentIds } }]
                  : []),
                { client: { active: true, ...clientWhereVisible(scope) } },
                { loan: { AND: [loanWhereVisible(scope) ?? {}] } },
              ],
            },
            select: {
              id: true,
              clientId: true,
              amount: true,
              paymentDate: true,
              createdAt: true,
              loan: {
                select: {
                  portfolioId: true,
                  client: {
                    select: {
                      payrollDay: true,
                      payrollEntries: needsEntryFallback
                        ? {
                            where: { runId: { in: runs.map((run) => run.id) } },
                            select: { runId: true, changeStatus: true },
                          }
                        : false,
                    },
                  },
                },
              },
            },
          })) ?? []);

      if (useDirectSql && needsEntryFallback) {
        const fallbackEntries = await prisma.$queryRaw<
          Array<{ clientId: number; runId: string; changeStatus: string }>
        >`
          SELECT client_id AS "clientId", run_id AS "runId", change_status::text AS "changeStatus"
          FROM payroll_entries WHERE run_id IN (${Prisma.join(runs.map((run) => run.id))})
        `;
        for (const payment of payments) {
          payment.loan.client.payrollEntries = fallbackEntries.filter(
            (entry) => entry.clientId === payment.clientId,
          );
        }
      }

      return runs.map((run) => {
        const summary = runSummary(run);
        const collectedEntries = run.entries.filter((entry) => entry.entryStatus !== 'SKIPPED');
        const externalClientIds = new Set<number>();
        const matchedPortfolioIds = matchedPortfolioIdsForRun(portfolios, run);
        const paymentIds = new Set(run.entries.flatMap((entry) => entry.paymentIds ?? []));
        const {
          paymentStart: windowStart,
          paymentEnd: windowEnd,
          useCalendarMonth,
        } = resolveRunPaymentWindow(run);
        const eligiblePayrollDays = run.cutDay
          ? [String(run.cutDay), ...([15, 30].includes(run.cutDay) ? ['15_30'] : [])]
          : [];
        const externalCents = payments.reduce((sum, payment) => {
          if (paymentIds.has(payment.id)) return sum;
          const inPaymentDateWindow =
            payment.paymentDate >= windowStart && (!windowEnd || payment.paymentDate <= windowEnd);
          const inCreatedAtWindow =
            payment.createdAt >= run.createdAt && (!windowEnd || payment.createdAt <= windowEnd);
          if (useCalendarMonth ? !inPaymentDateWindow : !inPaymentDateWindow && !inCreatedAtWindow)
            return sum;

          const loan = payment.loan;
          if (run.portfolioId && loan.portfolioId !== run.portfolioId) return sum;
          if (run.cutDay && !run.portfolioId) {
            const matchesPayrollDay =
              loan.client.payrollDay !== null &&
              eligiblePayrollDays.includes(loan.client.payrollDay);
            const matchesPortfolio = matchedPortfolioIds.includes(loan.portfolioId ?? '');
            const matchesExistingEntry = (loan.client.payrollEntries ?? []).some(
              (entry) =>
                entry.runId === run.id &&
                (run.status !== 'OPEN' || entry.changeStatus === 'PENDING'),
            );
            if (
              !matchesPayrollDay &&
              !matchesPortfolio &&
              !(matchedPortfolioIds.length === 0 && matchesExistingEntry)
            ) {
              return sum;
            }
          }
          externalClientIds.add(payment.clientId);
          return sum + moneyToCents(String(payment.amount));
        }, 0);
        return {
          ...summary,
          totalWithdrawn: summary.totalWithdrawn,
          totalApplied: centsToDecimal(moneyToCents(summary.totalApplied) + externalCents),
          processedClientsCount: new Set([
            ...collectedEntries.map((entry) => entry.clientId),
            ...externalClientIds,
          ]).size,
        };
      });
    });
  }

  async ensureMonthRun(
    scope: PortfolioScope,
    dto: EnsurePayrollMonthDto,
    userId: string,
  ): Promise<PayrollRunSummary> {
    const { periodMonth } = dto;
    if (typeof periodMonth !== 'string' || !periodMonthPattern.test(periodMonth))
      throw new BadRequestException('Invalid payroll period month');
    const [year, month] = periodMonth.split('-').map(Number);
    if (year < 2020 || year > 2100)
      throw new BadRequestException('Payroll period year must be between 2020 and 2100');
    const cutDay = dto.cutDay ?? 25;
    if (!Number.isInteger(cutDay) || cutDay < 1 || cutDay > 31)
      throw new BadRequestException('Payroll cut day must be between 1 and 31');
    const portfolioId = dto.portfolioId ?? null;
    const key = `${scopeCacheKey(scope)}:${periodMonth}:${portfolioId ?? 'all'}:${cutDay}`;
    const pending = this.monthRunsInFlight.get(key);
    if (pending) return pending;
    const operation = this.ensureMonthRunOnce(
      scope,
      periodMonth,
      portfolioId,
      cutDay,
      year,
      month,
      userId,
    ).finally(() => {
      this.monthRunsInFlight.delete(key);
    });
    this.monthRunsInFlight.set(key, operation);
    return operation;
  }

  private async ensureMonthRunOnce(
    scope: PortfolioScope,
    periodMonth: string,
    portfolioId: string | null,
    cutDay: number,
    year: number,
    month: number,
    userId: string,
  ): Promise<PayrollRunSummary> {
    const useDirectSql = typeof hasPgPool === 'function' && hasPgPool();
    if (portfolioId) {
      if (!scope.isAdmin && !scope.portfolioIds.includes(portfolioId))
        throw new ForbiddenException('You cannot access this portfolio');
      const portfolio = useDirectSql
        ? (
            await prisma.$queryRaw<Array<{ id: string }>>`
            SELECT id FROM portfolios WHERE id = ${portfolioId} LIMIT 1
          `
          )[0]
        : await prisma.portfolio.findUnique({ where: { id: portfolioId } });
      if (!portfolio) throw new NotFoundException('Portfolio not found');
    }
    const legacyStart = new Date(Date.UTC(year, month - 1, 1, 4));
    const legacyEnd = new Date(Date.UTC(year, month, 1, 4));
    const candidates = useDirectSql
      ? await directRuns(
          scope,
          undefined,
          Prisma.sql`
          r.portfolio_id IS NOT DISTINCT FROM ${portfolioId}::text
          AND (r.period_month = ${periodMonth} OR (
            r.period_month IS NULL
            AND to_char(r.created_at AT TIME ZONE 'America/Santo_Domingo', 'YYYY-MM') = ${periodMonth}
          ))
        `,
        )
      : await prisma.payrollRun.findMany({
          where: {
            AND: [
              runWhereVisible(scope),
              { portfolioId },
              {
                OR: [
                  { periodMonth },
                  { periodMonth: null, createdAt: { gte: legacyStart, lt: legacyEnd } },
                ],
              },
            ],
          },
          include: { ...runInclude, entries: { where: entryWhereVisible(scope) } },
          orderBy: { createdAt: 'desc' },
        });
    const existing = candidates
      .filter(
        (run) =>
          run.portfolioId === portfolioId &&
          (run.periodMonth === periodMonth ||
            (run.periodMonth == null && dominicanMonth(run.createdAt) === periodMonth)),
      )
      .sort(
        (a, b) =>
          Number(b.cutDay === cutDay) - Number(a.cutDay === cutDay) ||
          Number(b.cutDay === 25) - Number(a.cutDay === 25) ||
          Number(b.status === 'OPEN') - Number(a.status === 'OPEN') ||
          b.createdAt.getTime() - a.createdAt.getTime(),
      )[0];
    if (!existing) {
      return this.createRun(
        scope,
        {
          title: `Nómina ${cutDay} · ${spanishMonthNames[month - 1]} ${year}`,
          cutDay,
          periodMonth,
          portfolioId,
        },
        userId,
      );
    }
    if (existing.status !== 'OPEN' || existing.periodMonth !== periodMonth) {
      if (useDirectSql) {
        await prisma.$executeRaw`
          UPDATE payroll_runs SET status = 'OPEN'::"PayrollRunStatus",
            closed_at = NULL, period_month = ${periodMonth}
          WHERE id = ${existing.id}
        `;
        invalidateReadCaches();
        return runSummary({ ...existing, status: 'OPEN', closedAt: null, periodMonth });
      }
      const updated = await prisma.payrollRun.update({
        where: { id: existing.id },
        data: { status: 'OPEN', closedAt: null, periodMonth },
        include: { ...runInclude, entries: { where: entryWhereVisible(scope) } },
      });
      invalidateReadCaches();
      return runSummary(updated);
    }
    return runSummary(existing);
  }

  async createRun(
    scope: PortfolioScope,
    dto: CreatePayrollRunDto,
    userId: string,
  ): Promise<PayrollRunSummary> {
    const useDirectSql = typeof hasPgPool === 'function' && hasPgPool();
    const periodMonth = dto.periodMonth === undefined ? dominicanMonth() : dto.periodMonth;
    if (dto.portfolioId) {
      if (!scope.isAdmin && !scope.portfolioIds.includes(dto.portfolioId))
        throw new ForbiddenException('You cannot access this portfolio');
      const portfolioExists = useDirectSql
        ? (
            await prisma.$queryRaw<Array<{ id: string }>>`
              SELECT id FROM portfolios WHERE id = ${dto.portfolioId} LIMIT 1
            `
          )[0]
        : await prisma.portfolio.findUnique({ where: { id: dto.portfolioId } });
      if (!portfolioExists) throw new NotFoundException('Portfolio not found');
    }
    if (useDirectSql) {
      const runId = randomUUID();
      const runs = await prisma.$queryRaw<Run[]>`
        WITH inserted AS (
          INSERT INTO payroll_runs (
            id, title, cut_day, period_month, portfolio_id, status, notes, created_by, created_at
          ) VALUES (
            ${runId}, ${dto.title}, ${dto.cutDay ?? null}, ${periodMonth}, ${dto.portfolioId ?? null},
            'OPEN'::"PayrollRunStatus", ${dto.notes ?? null}, ${userId}, NOW()
          )
          RETURNING *
        )
        SELECT r.id, r.title, r.cut_day AS "cutDay", r.period_month AS "periodMonth", r.portfolio_id AS "portfolioId",
          r.status::text AS status, r.notes, r.created_by AS "createdById",
          r.created_at AS "createdAt", r.closed_at AS "closedAt",
          CASE WHEN pf.id IS NULL THEN NULL ELSE jsonb_build_object('name', pf.name, 'color', pf.color) END AS portfolio,
          jsonb_build_object('name', u.name) AS "createdBy"
        FROM inserted r
        LEFT JOIN portfolios pf ON pf.id = r.portfolio_id
        JOIN users u ON u.id = r.created_by
      `;
      const run = runs[0];
      if (!run) throw new BadRequestException('Payroll run could not be created');
      invalidateReadCaches();
      return runSummary({ ...run, entries: [] });
    }
    const run = await prisma.payrollRun.create({
      data: {
        title: dto.title,
        periodMonth,
        status: 'OPEN',
        cutDay: dto.cutDay,
        portfolioId: dto.portfolioId,
        notes: dto.notes,
        createdById: userId,
      },
      include: runInclude,
    });
    invalidateReadCaches();
    return runSummary(run);
  }

  async findRun(scope: PortfolioScope, id: string): Promise<PayrollRunDetail> {
    return cachedRead(`payroll:run:${scopeCacheKey(scope)}:${id}`, 60_000, async () => {
      const useDirectSql = typeof hasPgPool === 'function' && hasPgPool();
      const run = useDirectSql ? (await directRuns(scope, id))[0] : await this.loadRun(scope, id);
      if (!run) throw new NotFoundException('Payroll run not found');
      const matchedPortfolioIds = useDirectSql
        ? matchedPortfolioIdsForRun(
            !run.portfolioId && run.cutDay ? await directPortfolios(scope) : [],
            run,
          )
        : await resolveMatchedPortfolioIds(scope, run);
      const paymentWindowFilter = buildRunPaymentWindowFilter(run);
      const activeOrPaidInRunLoanWhere = (
        portfolioFilter?: Prisma.LoanWhereInput,
      ): Prisma.LoanWhereInput => ({
        AND: [
          loanWhereVisible(scope) ?? {},
          ...(portfolioFilter ? [portfolioFilter] : []),
          {
            OR: [
              { status: { in: ['ACTIVE', 'OVERDUE'] }, balance: { gt: 0 } },
              { payments: { some: paymentWindowFilter } },
            ],
          },
        ],
      });
      const hasOpenLoan: Prisma.ClientWhereInput = {
        loans: { some: activeOrPaidInRunLoanWhere() },
      };
      const eligibility: Prisma.ClientWhereInput[] = [
        run.status === 'OPEN'
          ? { payrollEntries: { some: { runId: id, changeStatus: 'PENDING' } } }
          : { payrollEntries: { some: { runId: id } } },
      ];
      if (run.portfolioId)
        eligibility.push({
          loans: { some: activeOrPaidInRunLoanWhere({ portfolioId: run.portfolioId }) },
        });
      else if (run.cutDay) {
        eligibility.push({
          AND: [
            {
              payrollDay: {
                in: [String(run.cutDay), ...([15, 30].includes(run.cutDay) ? ['15_30'] : [])],
              },
            },
            hasOpenLoan,
          ],
        });
        if (matchedPortfolioIds.length > 0)
          eligibility.push({
            loans: {
              some: activeOrPaidInRunLoanWhere({ portfolioId: { in: matchedPortfolioIds } }),
            },
          });
      } else eligibility.push(hasOpenLoan);
      const useSqlSchedule = typeof prisma.$queryRaw === 'function';
      let sqlEligibleClientIds: number[] | null = null;
      let sqlEligibleLoanIds: string[] | null = null;
      if (useSqlSchedule) {
        const loanWindowSql = Prisma.sql`(
          (l.status IN ('ACTIVE'::"LoanStatus", 'OVERDUE'::"LoanStatus") AND l.balance > 0)
          OR EXISTS (
            SELECT 1 FROM payments p WHERE p.loan_id = l.id AND ${runPaymentWindowSql(run)}
          )
        )`;
        const loanVisibleSql = scope.isAdmin ? Prisma.sql`TRUE` : loanScopeSql(scope);
        const clientVisibleSql = scope.isAdmin ? Prisma.sql`TRUE` : clientScopeSql(scope);
        const cutDays = run.cutDay
          ? [String(run.cutDay), ...([15, 30].includes(run.cutDay) ? ['15_30'] : [])]
          : [];
        const entryClause =
          run.status === 'OPEN'
            ? Prisma.sql`EXISTS (SELECT 1 FROM payroll_entries pe WHERE pe.client_id = c.id AND pe.run_id = ${id} AND pe.change_status = 'PENDING'::"PayrollChangeStatus")`
            : Prisma.sql`EXISTS (SELECT 1 FROM payroll_entries pe WHERE pe.client_id = c.id AND pe.run_id = ${id})`;
        const loanClause = run.portfolioId
          ? Prisma.sql`EXISTS (SELECT 1 FROM loans l WHERE l.client_id = c.id AND l.portfolio_id = ${run.portfolioId} AND ${loanVisibleSql} AND ${loanWindowSql})`
          : run.cutDay
            ? matchedPortfolioIds.length > 0
              ? Prisma.sql`(
                  (c.payroll_day IN (${Prisma.join(cutDays)}) AND EXISTS (SELECT 1 FROM loans l WHERE l.client_id = c.id AND ${loanVisibleSql} AND ${loanWindowSql}))
                  OR EXISTS (SELECT 1 FROM loans l WHERE l.client_id = c.id AND l.portfolio_id IN (${Prisma.join(matchedPortfolioIds)}) AND ${loanVisibleSql} AND ${loanWindowSql})
                )`
              : Prisma.sql`(c.payroll_day IN (${Prisma.join(cutDays)}) AND EXISTS (SELECT 1 FROM loans l WHERE l.client_id = c.id AND ${loanVisibleSql} AND ${loanWindowSql}))`
            : Prisma.sql`EXISTS (SELECT 1 FROM loans l WHERE l.client_id = c.id AND ${loanVisibleSql} AND ${loanWindowSql})`;

        const eligibleClientRows = await prisma.$queryRaw<Array<{ id: number }>>`
          SELECT c.id
          FROM clients c
          WHERE c.active = true
            AND ${clientVisibleSql}
            AND (${entryClause} OR ${loanClause})
        `;
        sqlEligibleClientIds = eligibleClientRows.map((row) => Number(row.id));
        if (sqlEligibleClientIds.length > 0) {
          const eligibleLoanRows = await prisma.$queryRaw<Array<{ id: string }>>`
            SELECT l.id
            FROM loans l
            WHERE l.client_id IN (${Prisma.join(sqlEligibleClientIds)})
              AND ${loanVisibleSql}
              ${run.portfolioId ? Prisma.sql`AND l.portfolio_id = ${run.portfolioId}` : Prisma.empty}
              AND ${loanWindowSql}
          `;
          sqlEligibleLoanIds = eligibleLoanRows.map((row) => row.id);
        } else {
          sqlEligibleLoanIds = [];
        }
      }

      const loadOrmClients = () =>
        prisma.client.findMany({
          where: sqlEligibleClientIds
            ? { id: { in: sqlEligibleClientIds } }
            : { active: true, AND: [clientWhereVisible(scope) ?? {}, { OR: eligibility }] },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            phone: true,
            identification: true,
            payrollDay: true,
            cards: { where: { active: true }, orderBy: { createdAt: 'asc' } },
            loans: {
              where: sqlEligibleLoanIds
                ? { id: { in: sqlEligibleLoanIds } }
                : activeOrPaidInRunLoanWhere(
                    run.portfolioId ? { portfolioId: run.portfolioId } : undefined,
                  ),
              select: {
                id: true,
                loanNumber: true,
                status: true,
                balance: true,
                interestType: true,
                paymentFreq: true,
                portfolioId: true,
                portfolio: { select: { name: true, color: true } },
                schedule: useSqlSchedule
                  ? false
                  : {
                      where: { status: { notIn: ['PAID', 'CANCELLED'] } },
                      orderBy: { dueDate: 'asc' },
                      select: { dueDate: true, amount: true, paidAmount: true, status: true },
                    },
                payments: {
                  where: paymentWindowFilter,
                  select: { id: true, amount: true, paymentDate: true, createdAt: true },
                },
              },
            },
            payrollEntries: {
              where: { runId: id },
              include: entryInclude,
              orderBy: { createdAt: 'desc' },
            },
          },
          orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
        });
      type QueueClient = Awaited<ReturnType<typeof loadOrmClients>>[number];
      const loadDirectClients = async (): Promise<QueueClient[]> => {
        const clientIds = sqlEligibleClientIds ?? [];
        const loanIds = sqlEligibleLoanIds ?? [];
        if (clientIds.length === 0) return [];
        type Loan = QueueClient['loans'][number];
        type DirectLoan = Omit<Loan, 'payments' | 'schedule'> & { clientId: number };
        type DirectPayment = Loan['payments'][number] & { loanId: string };
        const [rows, cards, loans, payments, entries] = await Promise.all([
          prisma.$queryRaw<Array<Omit<QueueClient, 'cards' | 'loans' | 'payrollEntries'>>>`
            SELECT id, first_name AS "firstName", last_name AS "lastName", phone, identification, payroll_day AS "payrollDay"
            FROM clients WHERE id IN (${Prisma.join(clientIds)}) ORDER BY first_name ASC, last_name ASC
          `,
          prisma.$queryRaw<QueueClient['cards']>`
            SELECT id, client_id AS "clientId", bank, last4, label, storage_location AS "storageLocation",
              encrypted_pin AS "encryptedPin", in_custody AS "inCustody", active, created_by AS "createdById",
              created_at AS "createdAt", updated_at AS "updatedAt"
            FROM client_cards WHERE client_id IN (${Prisma.join(clientIds)}) AND active = true ORDER BY created_at ASC
          `,
          loanIds.length
            ? prisma.$queryRaw<DirectLoan[]>`
            SELECT l.id, l.client_id AS "clientId", l.loan_number AS "loanNumber", l.status::text AS status,
              l.balance::float8 AS balance, l.interest_type::text AS "interestType", l.payment_frequency::text AS "paymentFreq",
              l.portfolio_id AS "portfolioId",
              CASE WHEN pf.id IS NULL THEN NULL ELSE jsonb_build_object('name', pf.name, 'color', pf.color) END AS portfolio
            FROM loans l LEFT JOIN portfolios pf ON pf.id = l.portfolio_id WHERE l.id IN (${Prisma.join(loanIds)})
          `
            : Promise.resolve<DirectLoan[]>([]),
          loanIds.length
            ? prisma.$queryRaw<DirectPayment[]>`
            SELECT p.id, p.loan_id AS "loanId", p.amount::float8 AS amount, p.payment_date AS "paymentDate", p.created_at AS "createdAt"
            FROM payments p WHERE p.loan_id IN (${Prisma.join(loanIds)}) AND ${runPaymentWindowSql(run)}
          `
            : Promise.resolve<DirectPayment[]>([]),
          directEntries(
            scope,
            Prisma.sql`pe.run_id = ${id} AND pe.client_id IN (${Prisma.join(clientIds)})`,
          ),
        ]);
        return rows.map((client) => ({
          ...client,
          cards: cards.filter((card) => card.clientId === client.id),
          loans: loans
            .filter((loan) => loan.clientId === client.id)
            .map((loan) => ({
              ...loan,
              schedule: [],
              payments: payments.filter((payment) => payment.loanId === loan.id),
            })),
          payrollEntries: entries
            .filter((entry) => entry.clientId === client.id)
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
        }));
      };
      const clients = useDirectSql
        ? await loadDirectClients()
        : sqlEligibleClientIds && sqlEligibleClientIds.length === 0
          ? []
          : await loadOrmClients();
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const allLoanIds = clients.flatMap((client) => client.loans.map((loan) => loan.id));
      const sqlScheduleByLoanId = new Map<
        string,
        { nextInstallmentCents: number; overdueCents: number }
      >();
      if (useSqlSchedule && allLoanIds.length > 0) {
        const scheduleAggRows = await prisma.$queryRaw<
          Array<{
            loanId: string;
            nextInstallmentCents: bigint | number | string | null;
            overdueCents: bigint | number | string | null;
          }>
        >`
          SELECT ps.loan_id AS "loanId",
                 (ARRAY_AGG(
                   GREATEST(0, ROUND((ps.amount - COALESCE(ps."paidAmount", 0)) * 100))::bigint
                   ORDER BY ps.due_date ASC
                 ))[1] AS "nextInstallmentCents",
                 COALESCE(
                   SUM(
                     GREATEST(0, ROUND((ps.amount - COALESCE(ps."paidAmount", 0)) * 100))::bigint
                   ) FILTER (WHERE ps.due_date < ${today}),
                   0
                 ) AS "overdueCents"
          FROM payment_schedule ps
          WHERE ps.loan_id IN (${Prisma.join(allLoanIds)})
            AND ps.status NOT IN ('PAID'::"ScheduleStatus", 'CANCELLED'::"ScheduleStatus")
            AND (ps.amount - COALESCE(ps."paidAmount", 0)) > 0
          GROUP BY ps.loan_id
        `;
        for (const row of scheduleAggRows) {
          sqlScheduleByLoanId.set(row.loanId, {
            nextInstallmentCents: Number(row.nextInstallmentCents ?? 0),
            overdueCents: Number(row.overdueCents ?? 0),
          });
        }
      }
      const runEntryPaymentIds = new Set([
        ...run.entries.flatMap((entry) => entry.paymentIds ?? []),
        ...clients.flatMap((client) =>
          client.payrollEntries.flatMap((entry) => entry.paymentIds ?? []),
        ),
      ]);
      const drafts = useDirectSql
        ? await prisma.$queryRaw<Prisma.PayrollVoucherDraftGetPayload<Record<string, never>>[]>`
          SELECT id, run_id AS "runId", client_id AS "clientId", card_id AS "cardId",
            bank_snapshot AS "bankSnapshot", last4_snapshot AS "last4Snapshot", amount::float8 AS amount,
            scan_count AS "scanCount", updated_by AS "updatedById", created_at AS "createdAt", updated_at AS "updatedAt"
          FROM payroll_voucher_drafts WHERE run_id = ${run.id}
        `
        : ((await prisma.payrollVoucherDraft?.findMany({ where: { runId: run.id } })) ?? []);
      const draftsByClient = new Map(drafts.map((draft) => [draft.clientId, draft]));
      const queue: PayrollQueueClient[] = clients.map((client) => {
        const draft = draftsByClient.get(client.id);
        let clientLoans = client.loans;
        if (!run.portfolioId && run.cutDay && matchedPortfolioIds.length > 0) {
          const clientMatchesPayrollDay = [
            String(run.cutDay),
            ...([15, 30].includes(run.cutDay) ? ['15_30'] : []),
          ].includes(client.payrollDay ?? '');
          if (!clientMatchesPayrollDay)
            clientLoans = clientLoans.filter(
              (loan) => loan.portfolioId !== null && matchedPortfolioIds.includes(loan.portfolioId),
            );
        }
        let externalAppliedCents = 0;
        const activeLoans = clientLoans.map((loan) => {
          const { paymentStart, paymentEnd, useCalendarMonth } = resolveRunPaymentWindow(run);
          const loanPayments = (loan.payments ?? []).filter(
            (payment) =>
              !useCalendarMonth ||
              (payment.paymentDate >= paymentStart && payment.paymentDate <= paymentEnd!),
          );
          const paidInRunCents = loanPayments.reduce(
            (sum, payment) => sum + moneyToCents(String(payment.amount)),
            0,
          );
          externalAppliedCents += loanPayments
            .filter((payment) => !runEntryPaymentIds.has(payment.id))
            .reduce((sum, payment) => sum + moneyToCents(String(payment.amount)), 0);
          const sqlSchedule = useSqlSchedule ? sqlScheduleByLoanId.get(loan.id) : undefined;
          const unpaid = useSqlSchedule
            ? []
            : (loan.schedule ?? [])
                .filter((schedule) => !['PAID', 'CANCELLED'].includes(schedule.status))
                .map((schedule) => ({
                  ...schedule,
                  due: Math.max(
                    0,
                    moneyToCents(schedule.amount) - moneyToCents(schedule.paidAmount ?? 0),
                  ),
                }))
                .filter((schedule) => schedule.due > 0);
          return {
            id: loan.id,
            loanNumber: loan.loanNumber,
            status: loan.status,
            paidInRun: centsToDecimal(paidInRunCents),
            coveredInRun:
              paidInRunCents > 0 ||
              loan.status === 'PAID' ||
              moneyToCents(String(loan.balance)) <= 0,
            balance: Number(loan.balance),
            nextInstallmentAmount: centsToDecimal(
              useSqlSchedule ? (sqlSchedule?.nextInstallmentCents ?? 0) : (unpaid[0]?.due ?? 0),
            ),
            overdueAmount: centsToDecimal(
              useSqlSchedule
                ? (sqlSchedule?.overdueCents ?? 0)
                : unpaid
                    .filter((schedule) => schedule.dueDate < today)
                    .reduce((sum, schedule) => sum + schedule.due, 0),
            ),
            interestType: loan.interestType,
            paymentFreq: loan.paymentFreq,
            portfolioId: loan.portfolioId,
            portfolioName: loan.portfolio?.name,
            portfolioColor: loan.portfolio?.color,
          };
        });
        const entries = client.payrollEntries;
        const collectedEntries = entries.filter((entry) => entry.entryStatus !== 'SKIPPED');
        const skippedEntry = entries.find((entry) => entry.entryStatus === 'SKIPPED');
        const pendingChangeInRun = total(collectedEntries, 'changeAmount', 'PENDING');
        const entriesAppliedCents = collectedEntries.reduce(
          (sum, entry) => sum + moneyToCents(String(entry.appliedTotal)),
          0,
        );
        const entriesWithdrawnCents = collectedEntries.reduce(
          (sum, entry) => sum + moneyToCents(String(entry.withdrawnAmount)),
          0,
        );
        const hasCollectedActivity = collectedEntries.length > 0 || externalAppliedCents > 0;
        const allLoansCovered =
          activeLoans.length > 0
            ? activeLoans.every((loan) => loan.coveredInRun)
            : hasCollectedActivity;
        return {
          clientId: client.id,
          firstName: client.firstName,
          lastName: client.lastName,
          phone: client.phone,
          identification: client.identification,
          payrollDay: client.payrollDay,
          cards: client.cards.map(serializeClientCard),
          activeLoans,
          entries: entries.map(entryItem),
          expectedTotal: centsToDecimal(
            activeLoans.reduce((sum, loan) => sum + moneyToCents(loan.nextInstallmentAmount), 0),
          ),
          remainingToCollect: centsToDecimal(
            activeLoans
              .filter((loan) => !loan.coveredInRun)
              .reduce((sum, loan) => sum + moneyToCents(loan.nextInstallmentAmount), 0),
          ),
          withdrawnInRun: centsToDecimal(entriesWithdrawnCents),
          appliedInRun: centsToDecimal(entriesAppliedCents + externalAppliedCents),
          externalAppliedInRun: centsToDecimal(externalAppliedCents),
          pendingChangeInRun,
          deliveredChangeInRun: total(collectedEntries, 'changeAmount', 'DELIVERED'),
          rowStatus:
            pendingChangeInRun > 0
              ? 'PENDING_CHANGE'
              : hasCollectedActivity && allLoansCovered
                ? 'COMPLETED'
                : !hasCollectedActivity && skippedEntry
                  ? 'SKIPPED'
                  : 'PENDING_COLLECTION',
          skipReason: skippedEntry?.notes ?? null,
          voucherDraft: draft
            ? {
                id: draft.id,
                runId: draft.runId,
                clientId: draft.clientId,
                cardId: draft.cardId,
                bankSnapshot: draft.bankSnapshot,
                last4Snapshot: draft.last4Snapshot,
                amount: Number(draft.amount),
                scanCount: draft.scanCount,
                updatedAt: draft.updatedAt.toISOString(),
              }
            : null,
        };
      });
      queue.sort((left, right) =>
        `${left.firstName} ${left.lastName}`
          .trim()
          .localeCompare(`${right.firstName} ${right.lastName}`.trim(), 'es', {
            sensitivity: 'base',
          }),
      );
      const summary = runSummary(run);
      const processedClients = queue.filter(
        (client) => client.rowStatus === 'COMPLETED' || client.rowStatus === 'PENDING_CHANGE',
      ).length;
      const totalExternalAppliedCents = queue.reduce(
        (sum, client) => sum + moneyToCents(client.externalAppliedInRun),
        0,
      );
      summary.totalApplied = centsToDecimal(
        moneyToCents(summary.totalApplied) + totalExternalAppliedCents,
      );
      summary.processedClientsCount = Math.max(summary.processedClientsCount, processedClients);
      const sumQueue = (
        field: 'withdrawnInRun' | 'appliedInRun' | 'pendingChangeInRun' | 'deliveredChangeInRun',
      ) => centsToDecimal(queue.reduce((sum, client) => sum + moneyToCents(client[field]), 0));
      return {
        run: summary,
        queue,
        summary: {
          totalClients: queue.length,
          processedClients,
          skippedClients: queue.filter((client) => client.rowStatus === 'SKIPPED').length,
          pendingClients: queue.filter((client) => client.rowStatus === 'PENDING_COLLECTION')
            .length,
          totalWithdrawn: sumQueue('withdrawnInRun'),
          totalApplied: sumQueue('appliedInRun'),
          pendingChangeCount: queue.reduce(
            (sum, client) =>
              sum + client.entries.filter((entry) => entry.changeStatus === 'PENDING').length,
            0,
          ),
          pendingChangeTotal: sumQueue('pendingChangeInRun'),
          deliveredChangeTotal: sumQueue('deliveredChangeInRun'),
        },
      };
    });
  }

  async createEntry(
    scope: PortfolioScope,
    runId: string,
    dto: CreatePayrollEntryDto,
    userId: string,
  ): Promise<PayrollEntryItem> {
    const run = await this.loadRun(scope, runId);
    if (run.status !== 'OPEN') throw new BadRequestException('Payroll run is closed');
    await assertClientAccess(scope, dto.clientId);
    const withdrawnCents = validatedCents(dto.withdrawnAmount, true);
    const allocations = dto.loans.map((item) => ({ ...item, cents: validatedCents(item.amount) }));
    if (new Set(allocations.map((item) => item.loanId)).size !== allocations.length)
      throw new BadRequestException('Duplicate loan allocation');
    const appliedCents = allocations.reduce((sum, item) => sum + item.cents, 0);
    if (!Number.isSafeInteger(appliedCents) || appliedCents > withdrawnCents)
      throw new BadRequestException('Applied total exceeds withdrawal');
    if (Number.isNaN(new Date(dto.withdrawnDate).getTime()))
      throw new BadRequestException('Invalid withdrawal date');

    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const entryId = randomUUID();
      await runPgTransaction(async (tx) => {
        const clients = await tx.$queryRaw<
          Array<{ id: number; firstName: string; lastName: string }>
        >`
          SELECT id, first_name AS "firstName", last_name AS "lastName"
          FROM clients
          WHERE id = ${dto.clientId} AND active = true
          LIMIT 1
        `;
        const client = clients[0];
        if (!client) throw new NotFoundException('Active client not found');

        if (run.portfolioId && !run.entries.some((entry) => entry.clientId === dto.clientId)) {
          const eligibleLoans = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT l.id
            FROM loans l
            WHERE l.client_id = ${dto.clientId}
              AND l.portfolio_id = ${run.portfolioId}
              AND l.status IN ('ACTIVE'::"LoanStatus", 'OVERDUE'::"LoanStatus")
              AND l.balance > 0
              ${scope.isAdmin ? Prisma.empty : Prisma.sql`AND ${loanScopeSql(scope)}`}
            LIMIT 1
          `;
          if (!eligibleLoans[0])
            throw new BadRequestException('Client does not belong to this payroll portfolio');
        }

        const card = dto.cardId
          ? (
              await tx.$queryRaw<Array<{ id: string; bank: string; last4: string }>>`
                SELECT id, bank, last4
                FROM client_cards
                WHERE id = ${dto.cardId}
                  AND client_id = ${dto.clientId}
                  AND active = true
                LIMIT 1
              `
            )[0]
          : null;
        if (dto.cardId && !card)
          throw new BadRequestException('Active card does not belong to this client');
        if (card && (card.last4.length !== 4 || !/^\d{4}$/.test(card.last4)))
          throw new BadRequestException('Invalid card last four digits');

        if (allocations.length > 0) {
          const loans = await tx.$queryRaw<
            Array<{ id: string; balance: Prisma.Decimal | number | string }>
          >`
            SELECT l.id, l.balance
            FROM loans l
            WHERE l.id IN (${Prisma.join(allocations.map((item) => item.loanId))})
              AND l.client_id = ${dto.clientId}
              AND l.status IN ('ACTIVE'::"LoanStatus", 'OVERDUE'::"LoanStatus")
              AND l.balance > 0
              ${scope.isAdmin ? Prisma.empty : Prisma.sql`AND ${loanScopeSql(scope)}`}
              ${run.portfolioId ? Prisma.sql`AND l.portfolio_id = ${run.portfolioId}` : Prisma.empty}
          `;
          const loansById = new Map(loans.map((loan) => [loan.id, loan]));
          for (const item of allocations) {
            const loan = loansById.get(item.loanId);
            if (!loan)
              throw new BadRequestException(
                'Loan is not open or accessible for this client and run',
              );
            if (item.cents > moneyToCents(loan.balance))
              throw new BadRequestException('Allocation exceeds loan balance');
          }
        }

        const paymentIds: string[] = [];
        for (const item of allocations.filter((item) => item.cents > 0)) {
          const payment = await this.payments.create(
            scope,
            {
              loanId: item.loanId,
              clientId: dto.clientId,
              amount: item.amount,
              paymentDate: dto.withdrawnDate,
              paymentMethod: 'Efectivo',
              applicationMode: item.applicationMode ?? 'AUTOMATIC',
              notes: `Nómina ${run.title}${dto.notes ? ` · ${dto.notes}` : ''}`,
            },
            userId,
          );
          paymentIds.push(payment.id);
        }

        const changeCents = withdrawnCents - appliedCents;
        const changeAmount = centsToDecimal(changeCents);
        const movementId = changeCents > 0 ? randomUUID() : null;
        if (movementId) {
          await tx.$executeRaw`
            INSERT INTO cash_movements (
              id, type, person, amount, movement_date, category, payment_method,
              description, affects_balance, account_id, transfer_group_id, created_by, created_at
            ) VALUES (
              ${movementId}, 'IN'::"CashMovementType",
              ${`${client.firstName} ${client.lastName}`}, ${changeAmount},
              ${new Date(dto.withdrawnDate)}, 'Sobrante en custodia', 'Efectivo',
              ${`Sobrante de nómina ${run.title}`}, true, NULL, NULL, ${userId}, NOW()
            )
          `;
        }

        await tx.$executeRaw`
          DELETE FROM payroll_entries
          WHERE run_id = ${runId}
            AND client_id = ${dto.clientId}
            AND entry_status = 'SKIPPED'::"PayrollEntryStatus"
        `;
        await tx.$executeRaw`
          DELETE FROM payroll_voucher_drafts
          WHERE run_id = ${runId} AND client_id = ${dto.clientId}
        `;
        await tx.$executeRaw`
          INSERT INTO payroll_entries (
            id, run_id, client_id, card_id, bank_snapshot, card_last4_snapshot,
            entry_status, withdrawn_amount, applied_total, change_amount, change_status,
            withdrawn_date, delivered_at, delivered_by, cash_in_movement_id,
            cash_out_movement_id, payment_ids, notes, created_by, created_at, updated_at
          ) VALUES (
            ${entryId}, ${runId}, ${dto.clientId}, ${card?.id ?? null}, ${card?.bank ?? null},
            ${card?.last4 ?? null}, 'COLLECTED'::"PayrollEntryStatus",
            ${centsToDecimal(withdrawnCents)}, ${centsToDecimal(appliedCents)}, ${changeAmount},
            ${changeCents > 0 ? 'PENDING' : 'NONE'}::"PayrollChangeStatus",
            ${new Date(dto.withdrawnDate)}, NULL, NULL, ${movementId}, NULL,
            ${paymentIds}, ${dto.notes ?? null}, ${userId}, NOW(), NOW()
          )
        `;
        await tx.$executeRaw`
          INSERT INTO audit_logs (
            id, user_id, client_id, action, entity_type, entity_id, new_values, created_at
          ) VALUES (
            ${randomUUID()}, ${userId}, ${dto.clientId}, 'PAYROLL_ENTRY_CREATED',
            'PayrollEntry', ${entryId},
            jsonb_build_object(
              'runId', ${runId}::text,
              'withdrawnAmount', ${dto.withdrawnAmount}::numeric,
              'appliedTotal', ${centsToDecimal(appliedCents)}::numeric,
              'changeAmount', ${changeAmount}::numeric,
              'paymentIds', to_jsonb(${paymentIds}::text[])
            ),
            NOW()
          )
        `;
      });
      const entry = (await directEntries(scope, Prisma.sql`pe.id = ${entryId}`))[0];
      if (!entry) throw new NotFoundException('Payroll entry not found');
      invalidateReadCaches();
      return entryItem(entry);
    }

    const client = await prisma.client.findUnique({ where: { id: dto.clientId } });
    if (!client || !client.active) throw new NotFoundException('Active client not found');
    if (run.portfolioId && !run.entries.some((entry) => entry.clientId === dto.clientId)) {
      const eligibleLoan = await prisma.loan.findFirst({
        where: {
          AND: [
            {
              clientId: dto.clientId,
              portfolioId: run.portfolioId,
              status: { in: ['ACTIVE', 'OVERDUE'] },
              balance: { gt: 0 },
            },
            loanWhereVisible(scope) ?? {},
          ],
        },
      });
      if (!eligibleLoan)
        throw new BadRequestException('Client does not belong to this payroll portfolio');
    }
    const card = dto.cardId
      ? await prisma.clientCard.findFirst({
          where: { id: dto.cardId, clientId: dto.clientId, active: true },
        })
      : null;
    if (dto.cardId && !card)
      throw new BadRequestException('Active card does not belong to this client');
    if (card && (card.last4.length !== 4 || !/^\d{4}$/.test(card.last4)))
      throw new BadRequestException('Invalid card last four digits');
    if (allocations.length > 0) {
      const loans = await prisma.loan.findMany({
        where: {
          AND: [
            {
              id: { in: allocations.map((item) => item.loanId) },
              clientId: dto.clientId,
              status: { in: ['ACTIVE', 'OVERDUE'] },
              balance: { gt: 0 },
            },
            loanWhereVisible(scope) ?? {},
            ...(run.portfolioId ? [{ portfolioId: run.portfolioId }] : []),
          ],
        },
      });
      const loansById = new Map(loans.map((loan) => [loan.id, loan]));
      for (const item of allocations) {
        const loan = loansById.get(item.loanId);
        if (!loan)
          throw new BadRequestException('Loan is not open or accessible for this client and run');
        if (item.cents > moneyToCents(loan.balance))
          throw new BadRequestException('Allocation exceeds loan balance');
      }
    }
    const paymentIds: string[] = [];
    for (const item of allocations.filter((item) => item.cents > 0)) {
      const payment = await this.payments.create(
        scope,
        {
          loanId: item.loanId,
          clientId: dto.clientId,
          amount: item.amount,
          paymentDate: dto.withdrawnDate,
          paymentMethod: 'Efectivo',
          applicationMode: item.applicationMode ?? 'AUTOMATIC',
          notes: `Nómina ${run.title}${dto.notes ? ` · ${dto.notes}` : ''}`,
        },
        userId,
      );
      paymentIds.push(payment.id);
    }
    const changeCents = withdrawnCents - appliedCents;
    const changeAmount = centsToDecimal(changeCents);
    // Payment application owns its transactions. Custody movement, entry and audit are committed together here.
    const entry = await prisma.$transaction(async (tx) => {
      await tx.payrollEntry.deleteMany({
        where: { runId, clientId: dto.clientId, entryStatus: 'SKIPPED' },
      });
      await tx.payrollVoucherDraft?.deleteMany({ where: { runId: run.id, clientId: client.id } });
      const movement =
        changeCents > 0
          ? await tx.cashMovement.create({
              data: {
                type: 'IN',
                category: 'Sobrante en custodia',
                amount: changeAmount,
                movementDate: new Date(dto.withdrawnDate),
                paymentMethod: 'Efectivo',
                affectsBalance: true,
                person: `${client.firstName} ${client.lastName}`,
                description: `Sobrante de nómina ${run.title}`,
                createdById: userId,
              },
            })
          : null;
      const created = await tx.payrollEntry.create({
        data: {
          runId,
          clientId: dto.clientId,
          cardId: card?.id,
          bankSnapshot: card?.bank,
          cardLast4Snapshot: card?.last4,
          withdrawnAmount: centsToDecimal(withdrawnCents),
          appliedTotal: centsToDecimal(appliedCents),
          changeAmount,
          changeStatus: changeCents > 0 ? 'PENDING' : 'NONE',
          withdrawnDate: new Date(dto.withdrawnDate),
          cashInMovementId: movement?.id,
          paymentIds,
          notes: dto.notes,
          createdById: userId,
        },
        include: entryInclude,
      });
      await tx.auditLog.create({
        data: {
          userId,
          clientId: dto.clientId,
          action: 'PAYROLL_ENTRY_CREATED',
          entityType: 'PayrollEntry',
          entityId: created.id,
          newValues: {
            runId,
            withdrawnAmount: dto.withdrawnAmount,
            appliedTotal: centsToDecimal(appliedCents),
            changeAmount,
            paymentIds,
          },
        },
      });
      return created;
    });
    invalidateReadCaches();
    return entryItem(entry);
  }

  async skipClient(
    scope: PortfolioScope,
    runId: string,
    dto: SkipPayrollClientDto,
    userId: string,
  ): Promise<PayrollEntryItem> {
    const run = await this.loadRun(scope, runId);
    if (run.status !== 'OPEN') throw new BadRequestException('Payroll run is closed');
    await assertClientAccess(scope, dto.clientId);
    const useDirectSql = typeof hasPgPool === 'function' && hasPgPool();
    if (useDirectSql) {
      const clients = await prisma.$queryRaw<Array<{ id: number }>>`
        SELECT id FROM clients WHERE id = ${dto.clientId} AND active = true LIMIT 1
      `;
      if (!clients[0]) throw new NotFoundException('Active client not found');

      const entryId = randomUUID();
      const auditId = randomUUID();
      const withdrawnDate = dto.date ? new Date(dto.date) : new Date();
      const notes = dto.reason?.trim() || 'No pagó en esta jornada';
      const created = await prisma.$queryRaw<Array<{ id: string }>>`
        WITH collected AS (
          SELECT id
          FROM payroll_entries
          WHERE run_id = ${runId}
            AND client_id = ${dto.clientId}
            AND entry_status = 'COLLECTED'::"PayrollEntryStatus"
          LIMIT 1
        ), deleted AS (
          DELETE FROM payroll_entries
          WHERE run_id = ${runId}
            AND client_id = ${dto.clientId}
            AND entry_status = 'SKIPPED'::"PayrollEntryStatus"
            AND NOT EXISTS (SELECT 1 FROM collected)
        ), inserted AS (
          INSERT INTO payroll_entries (
            id, run_id, client_id, card_id, bank_snapshot, card_last4_snapshot,
            entry_status, withdrawn_amount, applied_total, change_amount, change_status,
            withdrawn_date, delivered_at, delivered_by, cash_in_movement_id,
            cash_out_movement_id, payment_ids, notes, created_by, created_at, updated_at
          )
          SELECT
            ${entryId}, ${runId}, ${dto.clientId}, NULL, NULL, NULL,
            'SKIPPED'::"PayrollEntryStatus", 0, 0, 0, 'NONE'::"PayrollChangeStatus",
            ${withdrawnDate}, NULL, NULL, NULL, NULL, ARRAY[]::TEXT[], ${notes}, ${userId}, NOW(), NOW()
          WHERE NOT EXISTS (SELECT 1 FROM collected)
          RETURNING id, notes
        ), audited AS (
          INSERT INTO audit_logs (
            id, user_id, client_id, action, entity_type, entity_id, new_values, created_at
          )
          SELECT ${auditId}, ${userId}, ${dto.clientId}, 'PAYROLL_CLIENT_SKIPPED',
            'PayrollEntry', inserted.id,
            jsonb_build_object('runId', ${runId}::text, 'entryStatus', 'SKIPPED', 'notes', inserted.notes),
            NOW()
          FROM inserted
          RETURNING entity_id AS id
        )
        SELECT id FROM audited
      `;
      if (!created[0])
        throw new BadRequestException('Client already has a collected payroll entry');
      const entry = (await directEntries(scope, Prisma.sql`pe.id = ${created[0].id}`))[0];
      if (!entry) throw new NotFoundException('Payroll entry not found');
      invalidateReadCaches();
      return entryItem(entry);
    }
    const client = await prisma.client.findUnique({ where: { id: dto.clientId } });
    if (!client || !client.active) throw new NotFoundException('Active client not found');
    const entry = await prisma.$transaction(async (tx) => {
      const collected = await tx.payrollEntry.findFirst({
        where: { runId, clientId: dto.clientId, entryStatus: 'COLLECTED' },
      });
      if (collected) throw new BadRequestException('Client already has a collected payroll entry');
      await tx.payrollEntry.deleteMany({
        where: { runId, clientId: dto.clientId, entryStatus: 'SKIPPED' },
      });
      const created = await tx.payrollEntry.create({
        data: {
          runId,
          clientId: dto.clientId,
          entryStatus: 'SKIPPED',
          withdrawnAmount: 0,
          appliedTotal: 0,
          changeAmount: 0,
          changeStatus: 'NONE',
          withdrawnDate: dto.date ? new Date(dto.date) : new Date(),
          notes: dto.reason?.trim() || 'No pagó en esta jornada',
          createdById: userId,
        },
        include: entryInclude,
      });
      await tx.auditLog.create({
        data: {
          userId,
          clientId: dto.clientId,
          action: 'PAYROLL_CLIENT_SKIPPED',
          entityType: 'PayrollEntry',
          entityId: created.id,
          newValues: { runId, entryStatus: 'SKIPPED', notes: created.notes },
        },
      });
      return created;
    });
    invalidateReadCaches();
    return entryItem(entry);
  }

  async unskipClient(
    scope: PortfolioScope,
    runId: string,
    clientId: number,
    userId: string,
  ): Promise<{ removed: number }> {
    const run = await this.loadRun(scope, runId);
    if (run.status !== 'OPEN') throw new BadRequestException('Payroll run is closed');
    await assertClientAccess(scope, clientId);
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const auditId = randomUUID();
      const rows = await prisma.$queryRaw<Array<{ removed: number }>>`
        WITH deleted AS (
          DELETE FROM payroll_entries
          WHERE run_id = ${runId}
            AND client_id = ${clientId}
            AND entry_status = 'SKIPPED'::"PayrollEntryStatus"
          RETURNING id
        ), counted AS (
          SELECT COUNT(*)::int AS removed FROM deleted
        ), audited AS (
          INSERT INTO audit_logs (
            id, user_id, client_id, action, entity_type, entity_id, new_values, created_at
          )
          SELECT ${auditId}, ${userId}, ${clientId}, 'PAYROLL_CLIENT_UNSKIPPED',
            'PayrollRun', ${runId},
            jsonb_build_object('runId', ${runId}::text, 'clientId', ${clientId}::int, 'removed', counted.removed),
            NOW()
          FROM counted
          RETURNING id
        )
        SELECT counted.removed FROM counted CROSS JOIN audited
      `;
      const result = { removed: Number(rows[0]?.removed ?? 0) };
      invalidateReadCaches();
      return result;
    }
    const result = await prisma.$transaction(async (tx) => {
      const result = await tx.payrollEntry.deleteMany({
        where: { runId, clientId, entryStatus: 'SKIPPED' },
      });
      await tx.auditLog.create({
        data: {
          userId,
          clientId,
          action: 'PAYROLL_CLIENT_UNSKIPPED',
          entityType: 'PayrollRun',
          entityId: runId,
          newValues: { runId, clientId, removed: result.count },
        },
      });
      return { removed: result.count };
    });
    invalidateReadCaches();
    return result;
  }

  async voidEntry(scope: PortfolioScope, entryId: string, userId: string, reason?: string) {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const entry = (await directEntries(scope, Prisma.sql`pe.id = ${entryId}`))[0];
      if (!entry) throw new NotFoundException('Payroll entry not found');
      const run = await this.loadRun(scope, entry.runId);
      await assertClientAccess(scope, entry.clientId);
      if (run.status !== 'OPEN') throw new BadRequestException('Payroll run is closed');
      if (entry.entryStatus === 'SKIPPED') {
        throw new BadRequestException('Cannot void a skipped payroll entry');
      }
      if (entry.changeStatus === 'DELIVERED') {
        throw new BadRequestException('No se puede anular un cobro cuyo sobrante ya fue entregado');
      }

      const cleanReason = reason?.trim() || 'Anulación de cobro de nómina';
      await runPgTransaction(async (tx) => {
        for (const paymentId of entry.paymentIds ?? []) {
          try {
            await this.payments.voidPayment(scope, paymentId, cleanReason, userId);
          } catch (error) {
            if (!(error instanceof NotFoundException)) throw error;
          }
        }

        const movementIds = [entry.cashInMovementId, entry.cashOutMovementId].filter(
          (id): id is string => id != null,
        );
        if (movementIds.length > 0) {
          await tx.$executeRaw`
            DELETE FROM cash_movements WHERE id IN (${Prisma.join(movementIds)})
          `;
        }
        await tx.$executeRaw`DELETE FROM payroll_entries WHERE id = ${entry.id}`;
        await tx.$executeRaw`
          INSERT INTO audit_logs (
            id, user_id, client_id, action, entity_type, entity_id, old_values, created_at
          ) VALUES (
            ${randomUUID()}, ${userId}, ${entry.clientId}, 'PAYROLL_ENTRY_VOIDED',
            'PayrollEntry', ${entry.id},
            jsonb_build_object(
              'runId', ${entry.runId}::text,
              'withdrawnAmount', ${Number(entry.withdrawnAmount)}::numeric,
              'appliedTotal', ${Number(entry.appliedTotal)}::numeric,
              'paymentIds', to_jsonb(${entry.paymentIds ?? []}::text[]),
              'reason', ${cleanReason}::text
            ),
            NOW()
          )
        `;
      });
      invalidateReadCaches();
      return {
        voidedEntryId: entry.id,
        voidedPaymentsCount: (entry.paymentIds ?? []).length,
      };
    }

    const entry = await prisma.payrollEntry.findUnique({
      where: { id: entryId },
      include: { run: true },
    });
    if (!entry) throw new NotFoundException('Payroll entry not found');
    await this.loadRun(scope, entry.runId);
    await assertClientAccess(scope, entry.clientId);
    if (entry.run.status !== 'OPEN') throw new BadRequestException('Payroll run is closed');
    if (entry.entryStatus === 'SKIPPED') {
      throw new BadRequestException('Cannot void a skipped payroll entry');
    }
    if (entry.changeStatus === 'DELIVERED') {
      throw new BadRequestException('No se puede anular un cobro cuyo sobrante ya fue entregado');
    }

    const cleanReason = reason?.trim() || 'Anulación de cobro de nómina';
    for (const paymentId of entry.paymentIds ?? []) {
      try {
        await this.payments.voidPayment(scope, paymentId, cleanReason, userId);
      } catch (error) {
        if (!(error instanceof NotFoundException)) throw error;
      }
    }

    await prisma.$transaction(async (tx) => {
      const movementIds = [entry.cashInMovementId, entry.cashOutMovementId].filter(
        (id): id is string => id != null,
      );
      if (movementIds.length > 0) {
        await tx.cashMovement.deleteMany({ where: { id: { in: movementIds } } });
      }
      await tx.payrollEntry.delete({ where: { id: entry.id } });
      await tx.auditLog.create({
        data: {
          userId,
          action: 'PAYROLL_ENTRY_VOIDED',
          entityType: 'PayrollEntry',
          entityId: entry.id,
          clientId: entry.clientId,
          oldValues: {
            runId: entry.runId,
            withdrawnAmount: Number(entry.withdrawnAmount),
            appliedTotal: Number(entry.appliedTotal),
            paymentIds: entry.paymentIds,
            reason: cleanReason,
          },
        },
      });
    });
    invalidateReadCaches();
    return {
      voidedEntryId: entry.id,
      voidedPaymentsCount: (entry.paymentIds ?? []).length,
    };
  }

  async deliverChange(
    scope: PortfolioScope,
    entryId: string,
    userId: string,
  ): Promise<PayrollEntryItem> {
    const useDirectSql = typeof hasPgPool === 'function' && hasPgPool();
    if (useDirectSql) {
      const entry = (await directEntries(scope, Prisma.sql`pe.id = ${entryId}`))[0];
      if (!entry) throw new NotFoundException('Payroll entry not found');
      if (entry.changeStatus !== 'PENDING') throw new BadRequestException('Change is not pending');
      if (Number(entry.changeAmount) <= 0)
        throw new BadRequestException('Change amount must be greater than zero');

      const movementId = randomUUID();
      const auditId = randomUUID();
      const claimed = await prisma.$queryRaw<Array<{ id: string }>>`
        WITH claimed AS (
          UPDATE payroll_entries
          SET change_status = 'DELIVERED'::"PayrollChangeStatus",
              delivered_at = NOW(),
              delivered_by = ${userId},
              cash_out_movement_id = ${movementId},
              updated_at = NOW()
          WHERE id = ${entryId}
            AND change_status = 'PENDING'::"PayrollChangeStatus"
            AND change_amount > 0
          RETURNING id, client_id, run_id, change_amount, delivered_at
        ), movement AS (
          INSERT INTO cash_movements (
            id, type, person, amount, movement_date, category, payment_method,
            description, affects_balance, created_by, created_at
          )
          SELECT ${movementId}, 'OUT'::"CashMovementType",
            c.first_name || ' ' || c.last_name, claimed.change_amount, claimed.delivered_at,
            'Entrega de sobrante', 'Efectivo',
            'Entrega de sobrante de nómina ' || r.title, true, ${userId}, NOW()
          FROM claimed
          JOIN clients c ON c.id = claimed.client_id
          JOIN payroll_runs r ON r.id = claimed.run_id
          RETURNING id
        ), audited AS (
          INSERT INTO audit_logs (
            id, user_id, client_id, action, entity_type, entity_id, new_values, created_at
          )
          SELECT ${auditId}, ${userId}, claimed.client_id, 'PAYROLL_CHANGE_DELIVERED',
            'PayrollEntry', claimed.id,
            jsonb_build_object(
              'changeStatus', 'DELIVERED', 'cashOutMovementId', ${movementId}::text
            ), NOW()
          FROM claimed
          JOIN movement ON movement.id = ${movementId}
          RETURNING entity_id AS id
        )
        SELECT id FROM audited
      `;
      if (!claimed[0]) throw new BadRequestException('Change has already been delivered');
      const updated = (await directEntries(scope, Prisma.sql`pe.id = ${entryId}`))[0];
      if (!updated) throw new NotFoundException('Payroll entry not found');
      invalidateReadCaches();
      return entryItem(updated);
    }
    const entry = await prisma.payrollEntry.findFirst({
      where: { AND: [{ id: entryId }, entryWhereVisible(scope)] },
      include: entryInclude,
    });
    if (!entry) throw new NotFoundException('Payroll entry not found');
    if (entry.changeStatus !== 'PENDING') throw new BadRequestException('Change is not pending');
    const result = await prisma.$transaction(async (tx) => {
      const deliveredAt = new Date();
      const claimed = await tx.payrollEntry.updateMany({
        where: { id: entryId, changeStatus: 'PENDING' },
        data: { changeStatus: 'DELIVERED', deliveredAt, deliveredById: userId },
      });
      if (claimed.count !== 1) throw new BadRequestException('Change has already been delivered');
      const movement = await tx.cashMovement.create({
        data: {
          type: 'OUT',
          category: 'Entrega de sobrante',
          amount: entry.changeAmount,
          movementDate: deliveredAt,
          paymentMethod: 'Efectivo',
          affectsBalance: true,
          person: `${entry.client.firstName} ${entry.client.lastName}`,
          description: `Entrega de sobrante de nómina ${entry.run.title}`,
          createdById: userId,
        },
      });
      const updated = await tx.payrollEntry.update({
        where: { id: entryId },
        data: { cashOutMovementId: movement.id },
        include: entryInclude,
      });
      await tx.auditLog.create({
        data: {
          userId,
          clientId: entry.clientId,
          action: 'PAYROLL_CHANGE_DELIVERED',
          entityType: 'PayrollEntry',
          entityId: entryId,
          newValues: { changeStatus: 'DELIVERED', cashOutMovementId: movement.id },
        },
      });
      return entryItem(updated);
    });
    invalidateReadCaches();
    return result;
  }

  async updateStatus(
    scope: PortfolioScope,
    id: string,
    status: PayrollRunStatus,
  ): Promise<PayrollRunSummary> {
    await this.loadRun(scope, id);
    if (!['OPEN', 'CLOSED'].includes(status))
      throw new BadRequestException('Invalid payroll status');
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      await prisma.$executeRaw`
        UPDATE payroll_runs
        SET status = ${status}::"PayrollRunStatus",
            closed_at = ${status === 'CLOSED' ? new Date() : null}
        WHERE id = ${id}
      `;
      const run = (await directRuns(scope, id))[0];
      if (!run) throw new NotFoundException('Payroll run not found');
      invalidateReadCaches();
      return runSummary(run);
    }
    const run = await prisma.payrollRun.update({
      where: { id },
      data: { status, closedAt: status === 'CLOSED' ? new Date() : null },
      include: { ...runInclude, entries: { where: entryWhereVisible(scope) } },
    });
    invalidateReadCaches();
    return runSummary(run);
  }

  async pendingChanges(scope: PortfolioScope): Promise<PayrollEntryItem[]> {
    return cachedRead(`payroll:pending:${scopeCacheKey(scope)}`, 60_000, async () => {
      const useDirectSql = typeof hasPgPool === 'function' && hasPgPool();
      if (useDirectSql) {
        return (
          await directEntries(
            scope,
            Prisma.sql`pe.change_status = 'PENDING'::"PayrollChangeStatus" AND pe.entry_status <> 'SKIPPED'::"PayrollEntryStatus"`,
          )
        ).map(entryItem);
      }
      return (
        await prisma.payrollEntry.findMany({
          where: { AND: [{ changeStatus: 'PENDING' }, entryWhereVisible(scope)] },
          include: entryInclude,
          orderBy: { withdrawnDate: 'desc' },
        })
      ).map(entryItem);
    });
  }
}
