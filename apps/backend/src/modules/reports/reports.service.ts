import { getCachedGraceDays } from '../../common/settings-cache';
import { cachedRead, scopeCacheKey as portfolioCacheKey } from '../../common/read-cache';
import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { hasPgPool, prisma, Prisma } from '@inversiones/database';
import { CashService } from '../cash/cash.service';
import { AuditService } from '../audit/audit.service';
import { calculateCollectionPriority } from './collection-priority';
import {
  getInvestmentPeriodStatus,
  investmentBusinessDate,
} from '../investments/investment-period-status';
import {
  clientScopeSql,
  clientWhereVisible,
  loanScopeSql,
  loanWhereVisible,
  type PortfolioScope,
} from '../../common/portfolio-scope';

function scopeCacheKey(scope: PortfolioScope): string {
  return `${portfolioCacheKey(scope)}:all=${!!scope.unrestricted}:investors=${!!scope.canViewInvestors}:audit=${!!scope.canViewAudit}`;
}

@Injectable()
export class ReportsService {
  constructor(
    @Optional() private readonly cash?: CashService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async businessIntelligence(scope: PortfolioScope) {
    return cachedRead(`reports:intelligence:${scopeCacheKey(scope)}`, 120_000, async () => {
      const todayStr = dominicanDateOnly(new Date());
      const todayUtc = new Date(`${todayStr}T00:00:00Z`);
      const today = new Date(`${todayStr}T12:00:00Z`);
      const recentStart = new Date(todayUtc.getTime() - 30 * 86_400_000);
      const horizonEnd = new Date(todayUtc.getTime() + 30 * 86_400_000);
      const scopeFilter =
        scope.isAdmin || scope.unrestricted ? Prisma.empty : Prisma.sql`AND ${loanScopeSql(scope)}`;
      type Aggregate = Record<string, string | number | null>;
      const [cash, inflows, history, portfolios, collections, paymentDays, investments] =
        await Promise.all([
          this.cash ? this.cash.findDay(todayStr) : null,
          prisma.$queryRaw<Array<{ date: Date | string; amount: number | string }>>`
            SELECT ps.due_date::date AS date,
              SUM(GREATEST(ps.amount - COALESCE(ps."paidAmount", 0), 0)) AS amount
            FROM payment_schedule ps JOIN loans l ON l.id = ps.loan_id
            WHERE l.status IN ('ACTIVE', 'OVERDUE')
              AND ps.status NOT IN ('PAID', 'CANCELLED')
              AND ps.due_date >= ${todayUtc}::date
              AND ps.due_date < (${horizonEnd}::date + INTERVAL '1 day')
              ${scopeFilter}
            GROUP BY ps.due_date::date
          `,
          prisma.$queryRaw<Array<{ scheduled: number | string; collected: number | string }>>`
            SELECT COALESCE(SUM(ps.amount), 0) AS scheduled,
              COALESCE(SUM(LEAST(ps.amount, COALESCE(ps."paidAmount", 0))), 0) AS collected
            FROM payment_schedule ps JOIN loans l ON l.id = ps.loan_id
            WHERE ps.status <> 'CANCELLED'
              AND ps.due_date >= ${recentStart} AND ps.due_date < ${todayUtc}
              ${scopeFilter}
          `,
          prisma.$queryRaw<Aggregate[]>`
            SELECT COALESCE(pf.id, '__none__') AS "portfolioId",
              COALESCE(pf.name, 'Sin cartera') AS "portfolioName",
              COUNT(*)::int AS "activeLoans", SUM(l.principal) AS "totalPrincipal",
              SUM(l.balance) AS "totalBalance",
              COUNT(*) FILTER (WHERE l.status = 'OVERDUE' OR EXISTS (
                SELECT 1 FROM payment_schedule ps WHERE ps.loan_id = l.id
                  AND ps.status NOT IN ('PAID', 'CANCELLED') AND ps.due_date < ${todayUtc}
              ))::int AS "overdueLoans",
              COALESCE(SUM(l.balance) FILTER (WHERE l.status = 'OVERDUE' OR EXISTS (
                SELECT 1 FROM payment_schedule ps WHERE ps.loan_id = l.id
                  AND ps.status NOT IN ('PAID', 'CANCELLED') AND ps.due_date < ${todayUtc}
              )), 0) AS "overdueBalance",
              AVG(l.interest_rate) AS "avgMonthlyRatePct"
            FROM loans l LEFT JOIN portfolios pf ON pf.id = l.portfolio_id
            WHERE l.status IN ('ACTIVE', 'OVERDUE') ${scopeFilter}
            GROUP BY COALESCE(pf.id, '__none__'), COALESCE(pf.name, 'Sin cartera')
          `,
          prisma.$queryRaw<Aggregate[]>`
            SELECT COALESCE(l.portfolio_id, '__none__') AS "portfolioId",
              SUM(p.amount) AS "collected30d",
              SUM(COALESCE((SELECT SUM(pa.amount) FROM payment_allocations pa
                WHERE pa.payment_id = p.id AND pa.type = 'INTEREST'), 0)) AS "interestCollected30d"
            FROM payments p JOIN loans l ON l.id = p.loan_id
            WHERE p.payment_date >= ${recentStart}
              AND p.payment_date < (${todayUtc}::date + INTERVAL '1 day') ${scopeFilter}
            GROUP BY COALESCE(l.portfolio_id, '__none__')
          `,
          prisma.$queryRaw<Aggregate[]>`
            WITH payment_days AS (
              SELECT EXTRACT(DAY FROM COALESCE((SELECT MIN(ps.due_date)
                FROM payment_schedule ps WHERE ps.loan_id = l.id
                  AND ps.status NOT IN ('PAID', 'CANCELLED')), l.start_date))::int AS day,
                l.balance, (l.status = 'OVERDUE' OR EXISTS (
                  SELECT 1 FROM payment_schedule ps WHERE ps.loan_id = l.id
                    AND ps.status NOT IN ('PAID', 'CANCELLED') AND ps.due_date < ${todayUtc}
                )) AS overdue
              FROM loans l WHERE l.status IN ('ACTIVE', 'OVERDUE') ${scopeFilter}
            )
            SELECT day, COUNT(*)::int AS "activeLoans",
              COUNT(*) FILTER (WHERE overdue)::int AS "overdueLoans",
              COALESCE(SUM(balance) FILTER (WHERE overdue), 0) AS "overdueBalance"
            FROM payment_days GROUP BY day HAVING COUNT(*) >= 2
          `,
          scope.isAdmin || scope.canViewInvestors
            ? typeof hasPgPool === 'function' && hasPgPool()
              ? (
                  await prisma.$queryRaw<
                    Array<{
                      capital: number;
                      rate: number;
                      monthlyPayment: number;
                      startDate: string | Date | null;
                      createdAt: string | Date;
                      scheduledWithdrawalDate: string | Date | null;
                      scheduledWithdrawalAmount: number | null;
                      movements: Array<{
                        type: 'ADD' | 'WITHDRAW';
                        amount: number;
                        movementDate: string | Date;
                      }>;
                      payments: Array<{
                        id: string;
                        receiptNumber: number;
                        periodMonth: number;
                        periodYear: number;
                        amount: number;
                      }>;
                    }>
                  >`
                    SELECT inv.capital::float8 AS capital, inv.rate::float8 AS rate,
                      inv.monthly_payment::float8 AS "monthlyPayment",
                      inv.start_date AS "startDate", inv.created_at AS "createdAt",
                      inv.scheduled_withdrawal_date AS "scheduledWithdrawalDate",
                      inv.scheduled_withdrawal_amount::float8 AS "scheduledWithdrawalAmount",
                      COALESCE((
                        SELECT jsonb_agg(jsonb_build_object(
                          'type', m.type::text, 'amount', m.amount::float8, 'movementDate', m.movement_date
                        )) FROM investor_investment_movements m WHERE m.investment_id = inv.id
                      ), '[]'::jsonb) AS movements,
                      COALESCE((
                        SELECT jsonb_agg(jsonb_build_object(
                          'id', p.id, 'receiptNumber', p.receipt_number,
                          'periodMonth', p.period_month, 'periodYear', p.period_year, 'amount', p.amount::float8
                        )) FROM investor_payments p WHERE p.investment_id = inv.id
                      ), '[]'::jsonb) AS payments
                    FROM investor_investments inv
                    JOIN investors i ON i.id = inv.investor_id
                    WHERE inv.status = 'ACTIVE'::"InvestorInvestmentStatus"
                      AND i.status = 'ACTIVE'::"InvestorStatus"
                  `
                ).map((inv) => ({
                  ...inv,
                  startDate: inv.startDate ? new Date(inv.startDate) : null,
                  createdAt: new Date(inv.createdAt),
                  scheduledWithdrawalDate: inv.scheduledWithdrawalDate
                    ? new Date(inv.scheduledWithdrawalDate)
                    : null,
                  movements: inv.movements.map((m) => ({
                    ...m,
                    movementDate: new Date(m.movementDate),
                  })),
                }))
              : prisma.investorInvestment.findMany({
                  where: { status: 'ACTIVE', investor: { status: 'ACTIVE' } },
                  select: {
                    capital: true,
                    rate: true,
                    monthlyPayment: true,
                    startDate: true,
                    createdAt: true,
                    scheduledWithdrawalDate: true,
                    scheduledWithdrawalAmount: true,
                    movements: { select: { type: true, amount: true, movementDate: true } },
                    payments: {
                      select: {
                        id: true,
                        receiptNumber: true,
                        periodMonth: true,
                        periodYear: true,
                        amount: true,
                      },
                    },
                  },
                })
            : [],
        ]);
      const cashAvailable =
        Number(cash?.totals.openingBalance ?? 0) + Number(cash?.totals.balance ?? 0);
      const scheduled = Number(history[0]?.scheduled ?? 0);
      const collectionReliabilityFactor =
        scheduled > 0
          ? Math.max(0.65, Math.min(1, Number(history[0]?.collected ?? 0) / scheduled))
          : 0.85;
      const obligations = investments.map((investment) => {
        const start = investment.startDate ?? investmentBusinessDate(investment.createdAt);
        const status = getInvestmentPeriodStatus(
          start,
          investment.payments,
          today,
          investment.monthlyPayment,
          investment,
        );
        let nextDueDate = status.nextDueDate;
        // The status helper targets the oldest unpaid period; do not count it twice.
        if (nextDueDate && toDateOnlyString(nextDueDate) <= todayStr) {
          let month = todayUtc.getUTCMonth();
          const year = todayUtc.getUTCFullYear();
          const anniversary = () =>
            new Date(
              Date.UTC(
                year,
                month,
                Math.min(start.getUTCDate(), new Date(Date.UTC(year, month + 1, 0)).getUTCDate()),
              ),
            );
          nextDueDate = anniversary();
          if (nextDueDate <= todayUtc) {
            month++;
            nextDueDate = anniversary();
          }
        }
        return { investment, status, nextDueDate };
      });
      const horizons = [7, 15, 30].map((days) => {
        const end = new Date(todayUtc.getTime() + days * 86_400_000);
        const endStr = toDateOnlyString(end);
        const expectedInflows = inflows.reduce(
          (sum, row) => sum + (toDateOnlyString(row.date) <= endStr ? Number(row.amount) : 0),
          0,
        );
        const adjustedInflows = Math.round(expectedInflows * collectionReliabilityFactor);
        let investorInterestDue = 0;
        let scheduledWithdrawals = 0;
        for (const { investment, status, nextDueDate } of obligations) {
          investorInterestDue += status.pendingAmount;
          if (nextDueDate && toDateOnlyString(nextDueDate) <= endStr) {
            investorInterestDue +=
              toDateOnlyString(status.nextDueDate!) > todayStr
                ? status.currentPeriodBalance
                : Number(investment.monthlyPayment);
          }
          if (
            investment.scheduledWithdrawalDate &&
            toDateOnlyString(investment.scheduledWithdrawalDate) <= endStr
          ) {
            scheduledWithdrawals += Number(
              investment.scheduledWithdrawalAmount ?? investment.capital,
            );
          }
        }
        const totalOutflows = investorInterestDue + scheduledWithdrawals;
        const projectedCash = cashAvailable + adjustedInflows - totalOutflows;
        const coveragePct =
          totalOutflows > 0
            ? Math.round(((cashAvailable + adjustedInflows) / totalOutflows) * 100)
            : 100;
        const status =
          projectedCash < 0
            ? 'DEFICIT'
            : coveragePct < 120 && totalOutflows > 0
              ? 'TIGHT'
              : 'HEALTHY';
        return {
          days,
          expectedInflows,
          adjustedInflows,
          investorInterestDue,
          scheduledWithdrawals,
          totalOutflows,
          projectedCash,
          netGap: adjustedInflows - totalOutflows,
          coveragePct,
          status,
        };
      });
      const horizon30 = horizons[2];
      const idle = cashAvailable >= 100_000 && cashAvailable > horizon30.totalOutflows * 1.5;
      const idleCashAlert = {
        active: idle,
        idleAmount: idle ? Math.round(cashAvailable - horizon30.totalOutflows * 1.5) : 0,
        message: idle ? 'Capital ocioso disponible para colocar en cartera.' : null,
      };
      const deficit = horizons.find((horizon) => horizon.status === 'DEFICIT');
      const tight = horizons.find((horizon) => horizon.status === 'TIGHT');
      const alertHeadline = deficit
        ? `Déficit de liquidez previsto a ${deficit.days} días.`
        : tight
          ? `Cobertura ajustada a ${tight.days} días: ${tight.coveragePct}%.`
          : idle
            ? 'Capital ocioso: evalúa nuevas colocaciones.'
            : 'Liquidez saludable en los próximos 30 días.';
      const collectionMap = new Map(collections.map((row) => [row.portfolioId, row]));
      const portfolioPerformance = portfolios.map((row) => {
        const collected = collectionMap.get(row.portfolioId);
        const activeLoans = Number(row.activeLoans);
        const overdueLoans = Number(row.overdueLoans);
        return {
          portfolioId: row.portfolioId === '__none__' ? null : String(row.portfolioId),
          portfolioName: String(row.portfolioName),
          activeLoans,
          totalPrincipal: Number(row.totalPrincipal),
          totalBalance: Number(row.totalBalance),
          overdueLoans,
          overdueBalance: Number(row.overdueBalance),
          delinquencyRatePct:
            activeLoans > 0 ? Math.round((overdueLoans / activeLoans) * 1000) / 10 : 0,
          avgMonthlyRatePct: Number(row.avgMonthlyRatePct ?? 0),
          collected30d: Number(collected?.collected30d ?? 0),
          interestCollected30d: Number(collected?.interestCollected30d ?? 0),
        };
      });
      const paymentDayRisk = paymentDays
        .map((row) => ({
          day: Number(row.day),
          activeLoans: Number(row.activeLoans),
          overdueLoans: Number(row.overdueLoans),
          delinquencyRatePct:
            Number(row.activeLoans) > 0
              ? Math.round((Number(row.overdueLoans) / Number(row.activeLoans)) * 1000) / 10
              : 0,
          overdueBalance: Number(row.overdueBalance),
        }))
        .filter((row) => row.day >= 1 && row.day <= 31 && row.activeLoans >= 2)
        .sort(
          (a, b) =>
            b.delinquencyRatePct - a.delinquencyRatePct || b.overdueBalance - a.overdueBalance,
        );
      return {
        cashAvailable,
        collectionReliabilityFactor,
        horizons,
        idleCashAlert,
        alertHeadline,
        portfolioPerformance,
        paymentDayRisk,
      };
    });
  }

  async homeBundle(scope: PortfolioScope, date?: string) {
    const dateKey = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : dominicanDateOnly(new Date());
    return cachedRead(`reports:home:${scopeCacheKey(scope)}:${dateKey}`, 120_000, async () => {
      const overview = await this.overview(scope);
      const [cash, cashWeek, audit] = await Promise.all([
        this.cash ? this.cash.findDay(dateKey) : null,
        this.cash ? this.cash.findWeek(dateKey) : null,
        (scope.isAdmin || scope.canViewAudit) && this.audit
          ? this.audit.findAll(undefined, undefined, 6)
          : [],
      ]);
      const clientScope = clientWhereVisible(scope);
      const useDirectSql = typeof hasPgPool === 'function' && hasPgPool();
      const [investorsResult, requestsCount, loanCounts] = await Promise.all([
        scope.isAdmin || scope.canViewInvestors ? this.homeInvestorsSummary(dateKey) : null,
        useDirectSql
          ? prisma.$queryRaw<Array<{ count: number }>>`
          SELECT COUNT(*)::int AS count FROM loan_requests lr
          LEFT JOIN clients c ON c.id = lr.client_id
          WHERE lr.status = 'PENDING'::"RequestStatus"
            ${scope.isAdmin || scope.unrestricted ? Prisma.empty : Prisma.sql`AND (lr.created_by = ${scope.userId} OR ${clientScopeSql(scope)})`}
        `.then((rows) => rows[0].count)
          : prisma.loanRequest.count({
              where: {
                status: 'PENDING',
                ...(scope.isAdmin || scope.unrestricted
                  ? {}
                  : {
                      OR: [
                        { createdById: scope.userId },
                        ...(clientScope ? [{ client: { is: clientScope } }] : []),
                      ],
                    }),
              },
            }),
        this.overdueLoansCount(scope),
      ]);
      const investorsSummary = investorsResult?.summary ?? null;
      const collectionCount = {
        overdueLoansCount: Number(loanCounts),
        overdueInvestmentsCount: investorsResult?.overdueInvestmentsCount ?? 0,
        overdueTotalCount: Number(loanCounts) + (investorsResult?.overdueInvestmentsCount ?? 0),
      };
      return {
        date: dateKey,
        overview,
        cash,
        cashWeek,
        audit,
        investorsSummary,
        requestsCount,
        collectionCount,
      };
    });
  }

  private async homeInvestorsSummary(dateKey: string) {
    const loadOrmInvestors = () =>
      prisma.investor.findMany({
        select: {
          id: true,
          name: true,
          status: true,
          capital: true,
          monthlyPayment: true,
          rate: true,
          investments: {
            where: { status: 'ACTIVE' },
            select: {
              id: true,
              capital: true,
              monthlyPayment: true,
              rate: true,
              startDate: true,
              createdAt: true,
              status: true,
              scheduledWithdrawalDate: true,
              scheduledWithdrawalAmount: true,
              movements: { select: { type: true, amount: true, movementDate: true } },
              payments: {
                select: {
                  id: true,
                  receiptNumber: true,
                  periodMonth: true,
                  periodYear: true,
                  amount: true,
                },
              },
            },
          },
        },
      });
    const useDirectSql = typeof hasPgPool === 'function' && hasPgPool();
    const investors = useDirectSql
      ? (
          await prisma.$queryRaw<Awaited<ReturnType<typeof loadOrmInvestors>>>`
          SELECT i.id, i.name, i.status::text AS status, i.capital::float8 AS capital,
            i.monthly_payment::float8 AS "monthlyPayment", i.rate::float8 AS rate,
            COALESCE((
              SELECT jsonb_agg(jsonb_build_object(
                'id', inv.id, 'capital', inv.capital::float8,
                'monthlyPayment', inv.monthly_payment::float8, 'rate', inv.rate::float8,
                'startDate', inv.start_date, 'createdAt', inv.created_at, 'status', inv.status::text,
                'scheduledWithdrawalDate', inv.scheduled_withdrawal_date,
                'scheduledWithdrawalAmount', inv.scheduled_withdrawal_amount::float8,
                'movements', COALESCE((
                  SELECT jsonb_agg(jsonb_build_object('type', m.type::text, 'amount', m.amount::float8, 'movementDate', m.movement_date))
                  FROM investor_investment_movements m WHERE m.investment_id = inv.id
                ), '[]'::jsonb),
                'payments', COALESCE((
                  SELECT jsonb_agg(jsonb_build_object('id', p.id, 'receiptNumber', p.receipt_number,
                    'periodMonth', p.period_month, 'periodYear', p.period_year, 'amount', p.amount::float8))
                  FROM investor_payments p WHERE p.investment_id = inv.id
                ), '[]'::jsonb)
              )) FROM investor_investments inv
              WHERE inv.investor_id = i.id AND inv.status = 'ACTIVE'::"InvestorInvestmentStatus"
            ), '[]'::jsonb) AS investments
          FROM investors i
        `
        ).map((investor) => ({
          ...investor,
          investments: investor.investments.map((investment) => ({
            ...investment,
            startDate: investment.startDate ? new Date(investment.startDate) : null,
            createdAt: new Date(investment.createdAt),
            scheduledWithdrawalDate: investment.scheduledWithdrawalDate
              ? new Date(investment.scheduledWithdrawalDate)
              : null,
            movements: investment.movements.map((movement) => ({
              ...movement,
              movementDate: new Date(movement.movementDate),
            })),
          })),
        }))
      : await loadOrmInvestors();
    const today = new Date(`${dateKey}T12:00:00Z`);
    const todayUtc = new Date(`${dateKey}T00:00:00Z`);
    type Investor = { id: string; name: string };
    const pending: Array<{
      investor: Investor;
      pendingAmount: number;
      pendingMonths: number;
      monthlyReturn: number;
    }> = [];
    const upcoming: Array<{
      investor: Investor;
      nextDueDate: string;
      daysUntilDue: number;
      monthlyReturn: number;
    }> = [];
    const withdrawals: Array<{
      investmentId: string;
      investor: Investor;
      amount: number;
      dateKey: string;
      timing: { shortDateLabel: string };
    }> = [];
    let activeCount = 0;
    let totalCapital = 0;
    let monthlyObligation = 0;
    let overdueInvestmentsCount = 0;
    const now = new Date();
    const isCurrentBusinessDate = dateKey === dominicanDateOnly(now);
    for (const row of investors) {
      if (row.status !== 'ACTIVE') continue;
      activeCount++;
      const investor = { id: row.id, name: row.name };
      const capital = row.investments.reduce(
        (sum, investment) => sum + Number(investment.capital),
        0,
      );
      const monthlyReturn = row.investments.reduce(
        (sum, investment) => sum + Number(investment.monthlyPayment),
        0,
      );
      totalCapital += capital;
      monthlyObligation += monthlyReturn;
      let pendingAmount = 0;
      let pendingMonths = 0;
      let nearestDue: string | null = null;
      for (const investment of row.investments) {
        const startDate = investment.startDate ?? investmentBusinessDate(investment.createdAt);
        const status = getInvestmentPeriodStatus(
          startDate,
          investment.payments,
          today,
          investment.monthlyPayment,
          investment,
        );
        const currentStatus = isCurrentBusinessDate
          ? status
          : getInvestmentPeriodStatus(
              startDate,
              investment.payments,
              now,
              investment.monthlyPayment,
              investment,
            );
        if (currentStatus.paymentStatus === 'OVERDUE') {
          overdueInvestmentsCount += 1;
        }
        pendingAmount += status.pendingAmount;
        pendingMonths += status.pendingMonths;
        let due = status.nextDueDate?.toISOString().slice(0, 10) ?? null;
        // A past unpaid period still has a forthcoming monthly anniversary.
        if ((!due || due < dateKey) && investment.startDate) {
          const start = investment.startDate;
          let month = todayUtc.getUTCMonth();
          const year = todayUtc.getUTCFullYear();
          const anniversary = () =>
            new Date(
              Date.UTC(
                year,
                month,
                Math.min(start.getUTCDate(), new Date(Date.UTC(year, month + 1, 0)).getUTCDate()),
              ),
            );
          let next = anniversary();
          if (start > today) {
            next = new Date(
              Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()),
            );
          } else if (next < todayUtc) {
            month++;
            next = anniversary();
          }
          due = next.toISOString().slice(0, 10);
        }
        if (due && (!nearestDue || due < nearestDue)) nearestDue = due;
        if (investment.scheduledWithdrawalDate) {
          const amount = Number(investment.scheduledWithdrawalAmount ?? investment.capital);
          if (Number.isFinite(amount) && amount > 0) {
            const scheduled = investment.scheduledWithdrawalDate;
            withdrawals.push({
              investmentId: investment.id,
              investor,
              amount,
              dateKey: scheduled.toISOString().slice(0, 10),
              timing: {
                shortDateLabel: new Intl.DateTimeFormat('es-DO', {
                  day: 'numeric',
                  month: 'short',
                  timeZone: 'UTC',
                  year:
                    scheduled.getUTCFullYear() !== todayUtc.getUTCFullYear()
                      ? 'numeric'
                      : undefined,
                })
                  .format(scheduled)
                  .replace(/\.$/, ''),
              },
            });
          }
        }
      }
      if (pendingAmount > 0 || pendingMonths > 0)
        pending.push({ investor, pendingAmount, pendingMonths, monthlyReturn });
      if (capital > 0 && nearestDue)
        upcoming.push({
          investor,
          nextDueDate: nearestDue,
          daysUntilDue: Math.max(
            0,
            Math.round(
              (new Date(`${nearestDue}T00:00:00Z`).getTime() - todayUtc.getTime()) / 86_400_000,
            ),
          ),
          monthlyReturn,
        });
    }
    pending.sort((a, b) => b.pendingAmount - a.pendingAmount);
    upcoming.sort(
      (a, b) =>
        a.daysUntilDue - b.daysUntilDue ||
        b.monthlyReturn - a.monthlyReturn ||
        a.investor.id.localeCompare(b.investor.id),
    );
    withdrawals.sort((a, b) => a.dateKey.localeCompare(b.dateKey) || b.amount - a.amount);
    return {
      summary: {
        activeCount,
        pendingCount: pending.length,
        totalCapital,
        monthlyObligation,
        pendingAmount: pending.reduce((sum, row) => sum + row.pendingAmount, 0),
        weightedRate: totalCapital > 0 ? (monthlyObligation / totalCapital) * 100 : 0,
        pending: pending.slice(0, 3),
        upcoming: upcoming.slice(0, 3),
        scheduledWithdrawals: withdrawals
          .slice(0, 3)
          .map(({ investmentId, investor, amount, timing }) => ({
            investmentId,
            investor,
            amount,
            timing,
          })),
        scheduledWithdrawalsCount: withdrawals.length,
        scheduledWithdrawalsTotal: withdrawals.reduce((sum, row) => sum + row.amount, 0),
      },
      overdueInvestmentsCount,
    };
  }

  async overview(scope: PortfolioScope) {
    return cachedRead(`reports:overview:${scopeCacheKey(scope)}`, 120_000, async () => {
      // Limit fan-out per request so the Worker pool can drain between waves.
      const [dashboard, portfolio, monthlyCollections, upcomingPayments] = await Promise.all([
        this.dashboard(scope),
        this.portfolioByStatus(scope),
        this.monthlyCollections(scope),
        this.upcomingPayments(scope),
      ]);
      const [dailyIncome, overdueAging, weeklyMovement, collectionPriorities] = await Promise.all([
        this.dailyIncome(scope),
        this.overdueAging(scope),
        this.weeklyMovement(scope),
        this.collectionPriorities(scope),
      ]);

      return {
        dashboard,
        portfolio,
        monthlyCollections,
        dailyIncome,
        overdueAging,
        weeklyMovement,
        upcomingPayments,
        collectionPriorities,
      };
    });
  }

  async collectionPriorities(scope: PortfolioScope) {
    const today = startOfUtcDay(new Date());
    const graceDays = await getCachedGraceDays();
    const overdueBefore = new Date(today.getTime() - graceDays * 86_400_000);
    const loans = await prisma.$queryRaw<
      Array<{
        loanId: string;
        loanNumber: number;
        clientId: number;
        clientName: string;
        phone: string;
        balance: number | string;
        oldest_due: Date | string;
        overdue_amount: number | string;
        overdue_installments: number;
        broken_promises: number;
        last_contact_at: Date | string | null;
      }>
    >`
      WITH overdue AS (
        SELECT ps.loan_id, MIN(ps.due_date) AS oldest_due,
          SUM(GREATEST(0, ps.amount - COALESCE(ps."paidAmount", 0))) AS overdue_amount,
          COUNT(*)::int AS overdue_installments
        FROM payment_schedule ps
        JOIN loans l ON l.id = ps.loan_id
        WHERE l.status = 'ACTIVE'::"LoanStatus"
          AND ps.status IN ('PENDING'::"ScheduleStatus", 'PARTIAL'::"ScheduleStatus", 'OVERDUE'::"ScheduleStatus")
          AND ps.due_date <= ${today}
          ${scope.isAdmin || scope.unrestricted ? Prisma.empty : Prisma.sql`AND ${loanScopeSql(scope)}`}
        GROUP BY ps.loan_id
        HAVING MIN(ps.due_date) < ${overdueBefore}
      ), candidates AS (
        SELECT l.id AS "loanId", l.loan_number AS "loanNumber", c.id AS "clientId",
          c.first_name || ' ' || c.last_name AS "clientName", c.phone, l.balance, o.*,
          (SELECT COUNT(*)::int FROM payment_promises pp WHERE pp.loan_id = l.id
            AND (pp.status = 'BROKEN' OR (pp.status IN ('PENDING', 'PARTIAL') AND pp.due_date < ${today}))) AS broken_promises,
          (SELECT MAX(ci.created_at) FROM collection_interactions ci WHERE ci.client_id = c.id) AS last_contact_at
        FROM overdue o JOIN loans l ON l.id = o.loan_id JOIN clients c ON c.id = l.client_id
      ), scored AS (
        SELECT *,
          LEAST(${today}::date - oldest_due::date, 60)
          + LEAST(GREATEST(overdue_installments - 1, 0), 3) * 10
          + LEAST(broken_promises, 2) * 20
          + CASE WHEN last_contact_at IS NULL OR ${today}::date - last_contact_at::date >= 14 THEN 15
              WHEN ${today}::date - last_contact_at::date >= 7 THEN 8 ELSE 0 END AS priority_score
        FROM candidates
      )
      SELECT * FROM scored
      ORDER BY CASE WHEN priority_score >= 70 THEN 3 WHEN priority_score >= 40 THEN 2 ELSE 1 END DESC,
        oldest_due::date ASC, overdue_amount DESC, "loanId" ASC
      LIMIT 25
    `;

    return loans
      .filter(
        (loan) => loan.oldest_due && daysBetweenUtc(new Date(loan.oldest_due), today) > graceDays,
      )
      .map((loan) => {
        const lastContactAt = loan.last_contact_at ? new Date(loan.last_contact_at) : null;
        const daysOverdue = daysBetweenUtc(new Date(loan.oldest_due), today);
        const priority = calculateCollectionPriority({
          daysOverdue,
          overdueInstallments: Number(loan.overdue_installments),
          brokenPromises: Number(loan.broken_promises),
          daysSinceLastContact: lastContactAt ? daysBetweenUtc(lastContactAt, today) : null,
        });
        return {
          loanId: loan.loanId,
          loanNumber: loan.loanNumber,
          clientId: loan.clientId,
          clientName: loan.clientName,
          phone: loan.phone,
          balance: Number(loan.balance),
          overdueAmount: Number(loan.overdue_amount),
          daysOverdue,
          overdueInstallments: Number(loan.overdue_installments),
          lastContactAt,
          ...priority,
        };
      })
      .sort(
        (a, b) =>
          ({ URGENT: 3, HIGH: 2, MEDIUM: 1 })[b.level] -
            { URGENT: 3, HIGH: 2, MEDIUM: 1 }[a.level] ||
          b.daysOverdue - a.daysOverdue ||
          b.overdueAmount - a.overdueAmount,
      )
      .slice(0, 5);
  }

  async collectionCount(scope: PortfolioScope) {
    return cachedRead(`reports:collection-count:${scopeCacheKey(scope)}`, 120_000, async () => {
      const now = new Date();
      const useDirectSql = typeof hasPgPool === 'function' && hasPgPool();
      const [overdueLoansCount, investments] = await Promise.all([
        this.overdueLoansCount(scope),
        scope.isAdmin || scope.canViewInvestors
          ? useDirectSql
            ? prisma.$queryRaw<
                Array<{
                  id: string;
                  capital: number;
                  rate: number;
                  monthlyPayment: number;
                  startDate: string | Date | null;
                  movements: Array<{
                    type: 'CAPITAL_ADDITION' | 'CAPITAL_WITHDRAWAL';
                    amount: number;
                    movementDate: string | Date;
                  }>;
                  payments: Array<{
                    id: string;
                    receiptNumber: number;
                    periodMonth: number;
                    periodYear: number;
                    amount: number;
                  }>;
                }>
              >`
                  SELECT inv.id,
                    inv.capital::float8 AS capital,
                    inv.rate::float8 AS rate,
                    inv.monthly_payment::float8 AS "monthlyPayment",
                    inv.start_date AS "startDate",
                    COALESCE((
                      SELECT jsonb_agg(jsonb_build_object(
                        'type', m.type::text,
                        'amount', m.amount::float8,
                        'movementDate', m.movement_date
                      ))
                      FROM investor_investment_movements m
                      WHERE m.investment_id = inv.id
                    ), '[]'::jsonb) AS movements,
                    COALESCE((
                      SELECT jsonb_agg(jsonb_build_object(
                        'id', p.id,
                        'receiptNumber', p.receipt_number,
                        'periodMonth', p.period_month,
                        'periodYear', p.period_year,
                        'amount', p.amount::float8
                      ))
                      FROM investor_payments p
                      WHERE p.investment_id = inv.id
                    ), '[]'::jsonb) AS payments
                  FROM investor_investments inv
                  WHERE inv.status = 'ACTIVE'::"InvestorInvestmentStatus"
                    AND inv.capital > 0
                `.then((rows) =>
                rows.map((inv) => ({
                  ...inv,
                  startDate: inv.startDate ? new Date(inv.startDate) : null,
                  movements: inv.movements.map((m) => ({
                    ...m,
                    movementDate: new Date(m.movementDate),
                  })),
                })),
              )
            : prisma.investorInvestment.findMany({
                where: { status: 'ACTIVE', capital: { gt: 0 } },
                select: {
                  id: true,
                  capital: true,
                  rate: true,
                  monthlyPayment: true,
                  startDate: true,
                  movements: { select: { type: true, amount: true, movementDate: true } },
                  payments: {
                    select: {
                      id: true,
                      receiptNumber: true,
                      periodMonth: true,
                      periodYear: true,
                      amount: true,
                    },
                  },
                },
              })
          : Promise.resolve([]),
      ]);
      let overdueInvestmentsCount = 0;
      for (const investment of investments) {
        if (
          getInvestmentPeriodStatus(
            investment.startDate,
            investment.payments,
            now,
            investment.monthlyPayment,
            {
              capital: investment.capital,
              rate: investment.rate,
              movements: investment.movements,
            },
          ).paymentStatus === 'OVERDUE'
        ) {
          overdueInvestmentsCount += 1;
        }
      }
      return {
        overdueLoansCount,
        overdueInvestmentsCount,
        overdueTotalCount: overdueLoansCount + overdueInvestmentsCount,
      };
    });
  }

  private async overdueLoansCount(scope: PortfolioScope) {
    const graceDays = await getCachedGraceDays();
    const todayStr = dominicanDateOnly(new Date());
    const rows = await prisma.$queryRaw<Array<{ count: number }>>`
      SELECT COUNT(DISTINCT l.id)::int AS count
      FROM loans l
      JOIN payment_schedule ps ON ps.loan_id = l.id
      WHERE l.status = 'ACTIVE'::"LoanStatus"
        AND l.balance > 0
        AND ps.status NOT IN ('PAID'::"ScheduleStatus", 'CANCELLED'::"ScheduleStatus")
        AND ps.due_date::date < (${todayStr}::date - ${graceDays}::int)
        ${scope.isAdmin || scope.unrestricted ? Prisma.empty : Prisma.sql`AND ${loanScopeSql(scope)}`}
    `;
    return Number(rows[0]?.count ?? 0);
  }

  async collectionCenter(scope: PortfolioScope) {
    return cachedRead(`reports:collection-center:${scopeCacheKey(scope)}`, 90_000, () =>
      this.loadCollectionCenter(scope),
    );
  }

  private async loadCollectionCenter(scope: PortfolioScope) {
    const graceDays = await getCachedGraceDays();
    const now = new Date();
    const todayStr = dominicanDateOnly(now);
    const todayUtc = new Date(`${todayStr}T00:00:00.000Z`);
    const tomorrowUtc = new Date(todayUtc.getTime() + 86_400_000);
    const weekStartUtc = startOfIsoWeekUtc(todayUtc);
    const weekEndUtc = new Date(weekStartUtc.getTime() + 7 * 86_400_000);
    const upcomingLimitUtc = new Date(todayUtc.getTime() + 7 * 86_400_000);
    const relevantDueLimitUtc = new Date(
      Math.max(upcomingLimitUtc.getTime(), weekEndUtc.getTime()),
    );

    type CollectionLoanRow = {
      id: string;
      loanNumber: number;
      balance: number | string;
      paymentFreq: string;
      term: number;
      guarantorName: string | null;
      guarantorPhone: string | null;
      portfolioName: string | null;
      clientId: number;
      firstName: string;
      lastName: string;
      phone: string | null;
      payrollDay: string | null;
      hasCard: boolean;
      lastContactAt: Date | string | null;
      lastContactNote: string | null;
      lastContactResult: string | null;
      lastContactChannel: string | null;
      paidInstallments: number;
      totalInstallments: number;
    };
    type CollectionScheduleRow = {
      id: string;
      loanId: string;
      dueDate: Date | string;
      amount: number | string;
      paidAmount: number | string | null;
      status: string;
    };
    type CollectionPromiseRow = {
      id: string;
      loanId: string;
      amount: number | string;
      fulfilledAmount: number | string;
      dueDate: Date | string;
      status: string;
    };
    type CollectionInvestorRow = {
      id: string;
      code: string;
      capital: number | string;
      rate: number | string;
      monthlyPayment: number | string;
      startDate: Date | string | null;
      investorId: string;
      investorName: string;
      movements: Array<{
        type: string;
        amount: number | string;
        movementDate: Date | string;
      }>;
      payments: Array<{
        id: string;
        receiptNumber: number;
        periodMonth: number;
        periodYear: number;
        amount: number | string;
      }>;
    };
    const scopeFilter =
      scope.isAdmin || scope.unrestricted ? Prisma.empty : Prisma.sql`AND ${loanScopeSql(scope)}`;
    const [loanRows, scheduleRows, promiseRows, investorRows] = await Promise.all([
      prisma.$queryRaw<CollectionLoanRow[]>`
        SELECT l.id, l.loan_number AS "loanNumber", l.balance,
          l.payment_frequency::text AS "paymentFreq", l.term,
          l.guarantor_name AS "guarantorName", l.guarantor_phone AS "guarantorPhone",
          pf.name AS "portfolioName", c.id AS "clientId", c.first_name AS "firstName",
          c.last_name AS "lastName", c.phone, c.payroll_day AS "payrollDay",
          EXISTS (SELECT 1 FROM client_cards cc WHERE cc.client_id = c.id AND cc.active = true) AS "hasCard",
          li.created_at AS "lastContactAt", li.notes AS "lastContactNote",
          li.result::text AS "lastContactResult", li.channel::text AS "lastContactChannel",
          (SELECT COUNT(*)::int FROM payment_schedule counts
            WHERE counts.loan_id = l.id AND counts.status = 'PAID'::"ScheduleStatus") AS "paidInstallments",
          (SELECT COUNT(*)::int FROM payment_schedule counts
            WHERE counts.loan_id = l.id) AS "totalInstallments"
        FROM loans l
        JOIN clients c ON c.id = l.client_id
        LEFT JOIN portfolios pf ON pf.id = l.portfolio_id
        LEFT JOIN LATERAL (
          SELECT ci.created_at, ci.notes, ci.result, ci.channel
          FROM collection_interactions ci
          WHERE ci.client_id = c.id
          ORDER BY ci.created_at DESC
          LIMIT 1
        ) li ON true
        WHERE l.status = 'ACTIVE'::"LoanStatus" AND l.balance > 0
          ${scopeFilter}
          AND (
            EXISTS (SELECT 1 FROM payment_schedule ps
              WHERE ps.loan_id = l.id
                AND ps.status NOT IN ('PAID'::"ScheduleStatus", 'CANCELLED'::"ScheduleStatus")
                AND ps.due_date <= ${relevantDueLimitUtc})
            OR EXISTS (SELECT 1 FROM payment_promises pp
              WHERE pp.loan_id = l.id
                AND pp.status IN ('PENDING'::"PaymentPromiseStatus", 'PARTIAL'::"PaymentPromiseStatus", 'BROKEN'::"PaymentPromiseStatus"))
          )
      `,
      prisma.$queryRaw<CollectionScheduleRow[]>`
        SELECT ps.id, ps.loan_id AS "loanId", ps.due_date AS "dueDate", ps.amount,
          ps."paidAmount", ps.status::text AS status
        FROM payment_schedule ps
        JOIN loans l ON l.id = ps.loan_id
        WHERE l.status = 'ACTIVE'::"LoanStatus" AND l.balance > 0
          AND ps.status NOT IN ('PAID'::"ScheduleStatus", 'CANCELLED'::"ScheduleStatus")
          AND ps.due_date <= ${relevantDueLimitUtc}
          ${scopeFilter}
        ORDER BY ps.loan_id, ps.due_date ASC
      `,
      prisma.$queryRaw<CollectionPromiseRow[]>`
        SELECT pp.id, pp.loan_id AS "loanId", pp.amount,
          pp.fulfilled_amount AS "fulfilledAmount", pp.due_date AS "dueDate",
          pp.status::text AS status
        FROM payment_promises pp
        JOIN loans l ON l.id = pp.loan_id
        WHERE l.status = 'ACTIVE'::"LoanStatus" AND l.balance > 0
          AND pp.status IN ('PENDING'::"PaymentPromiseStatus", 'PARTIAL'::"PaymentPromiseStatus", 'BROKEN'::"PaymentPromiseStatus")
          ${scopeFilter}
        ORDER BY pp.loan_id, pp.due_date ASC
      `,
      scope.isAdmin || scope.canViewInvestors
        ? prisma.$queryRaw<CollectionInvestorRow[]>`
            SELECT ii.id, ii.code, ii.capital, ii.rate,
              ii.monthly_payment AS "monthlyPayment", ii.start_date AS "startDate",
              i.id AS "investorId", i.name AS "investorName",
              COALESCE((SELECT jsonb_agg(jsonb_build_object(
                'type', iim.type::text, 'amount', iim.amount,
                'movementDate', iim.movement_date
              ) ORDER BY iim.movement_date)
                FROM investor_investment_movements iim
                WHERE iim.investment_id = ii.id), '[]'::jsonb) AS movements,
              COALESCE((SELECT jsonb_agg(jsonb_build_object(
                'id', ip.id, 'receiptNumber', ip.receipt_number,
                'periodMonth', ip.period_month, 'periodYear', ip.period_year,
                'amount', ip.amount
              ) ORDER BY ip.period_year, ip.period_month)
                FROM investor_payments ip
                WHERE ip.investment_id = ii.id), '[]'::jsonb) AS payments
            FROM investor_investments ii
            JOIN investors i ON i.id = ii.investor_id
            WHERE ii.status = 'ACTIVE'::"InvestorInvestmentStatus" AND ii.capital > 0
          `
        : Promise.resolve([]),
    ]);

    const schedulesByLoan = new Map<string, CollectionScheduleRow[]>();
    for (const row of scheduleRows) {
      const rows = schedulesByLoan.get(row.loanId) ?? [];
      rows.push(row);
      schedulesByLoan.set(row.loanId, rows);
    }
    const promisesByLoan = new Map<string, CollectionPromiseRow[]>();
    for (const row of promiseRows) {
      const rows = promisesByLoan.get(row.loanId) ?? [];
      rows.push(row);
      promisesByLoan.set(row.loanId, rows);
    }
    const activeLoans = loanRows.map((row) => ({
      id: row.id,
      loanNumber: row.loanNumber,
      balance: row.balance,
      paymentFreq: row.paymentFreq,
      term: row.term,
      guarantorName: row.guarantorName,
      guarantorPhone: row.guarantorPhone,
      portfolio: row.portfolioName ? { name: row.portfolioName } : null,
      client: {
        id: row.clientId,
        firstName: row.firstName,
        lastName: row.lastName,
        phone: row.phone,
        payrollDay: row.payrollDay,
        cards: row.hasCard ? [{ id: 'active' }] : [],
        collectionInteractions: row.lastContactAt
          ? [
              {
                createdAt: new Date(row.lastContactAt),
                notes: row.lastContactNote,
                result: row.lastContactResult,
                channel: row.lastContactChannel,
              },
            ]
          : [],
      },
      schedule: (schedulesByLoan.get(row.id) ?? []).map((schedule) => ({
        ...schedule,
        dueDate: new Date(schedule.dueDate),
      })),
      paymentPromises: (promisesByLoan.get(row.id) ?? []).map((promise) => ({
        ...promise,
        dueDate: new Date(promise.dueDate),
      })),
      paidInstallments: Number(row.paidInstallments ?? 0),
      totalInstallments: Number(row.totalInstallments ?? 0),
    }));
    const investorInvestments = investorRows.map((row) => ({
      id: row.id,
      code: row.code,
      capital: row.capital,
      rate: row.rate,
      monthlyPayment: row.monthlyPayment,
      startDate: row.startDate ? new Date(row.startDate) : null,
      investor: { id: row.investorId, name: row.investorName },
      movements: row.movements.map((movement) => ({
        ...movement,
        movementDate: new Date(movement.movementDate),
      })),
      payments: row.payments,
    }));

    const dayLabels = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
    const weekDays = Array.from({ length: 7 }, (_, index) => {
      const dateObj = new Date(weekStartUtc.getTime() + index * 86_400_000);
      const dateStr = dateObj.toISOString().slice(0, 10);
      return {
        date: dateStr,
        dayShort: dayLabels[index],
        dayNumber: dateObj.getUTCDate(),
        isToday: dateStr === todayStr,
        expectedAmount: 0,
        count: 0,
      };
    });
    const weekDayMap = new Map(weekDays.map((d) => [d.date, d]));

    const freqLabelMap: Record<string, string> = {
      DAILY: 'diaria',
      WEEKLY: 'semanal',
      BIWEEKLY: 'quincenal',
      MONTHLY: 'mensual',
    };

    const queue: Array<{
      id: string;
      loanId: string;
      loanNumber: number;
      clientId: number;
      clientName: string;
      phone: string | null;
      hasCard: boolean;
      payrollDay: string | null;
      lastContactAt: string | null;
      lastContactDaysAgo: number | null;
      lastContactResult: string | null;
      lastContactChannel: string | null;
      lastContactNote: string | null;
      portfolioName: string | null;
      paymentFreq: string;
      group: 'HIGH' | 'PROMISE_SHORT' | 'UPCOMING';
      amount: number;
      balance: number;
      daysOverdue: number;
      overdueInstallments: number;
      paidInstallments: number;
      totalInstallments: number;
      dueDate: string | null;
      dueLabel: string;
      note: string;
      punctualityScore: number;
      punctualityGrade: 'A' | 'B' | 'C' | 'D';
      managedToday: boolean;
      hasPromiseToday: boolean;
      brokenPromisesCount: number;
      hasFuturePromise: boolean;
      guarantorName: string | null;
      guarantorPhone: string | null;
      escalationLevel: 'NONE' | 'GUARANTOR' | 'CRITICAL';
      escalationReason: string | null;
      activePromise: {
        id: string;
        amount: number;
        dueDate: string;
        status: string;
      } | null;
      sortScore: number;
    }> = [];

    const delinquencyAlerts: Array<{
      id: string;
      kind: 'DELINQUENCY_RISK' | 'INVESTOR_INTEREST' | 'PEAK_DAY';
      title: string;
      detail: string;
      href: string;
      amount?: number;
    }> = [];

    for (const loan of activeLoans) {
      const unpaid = loan.schedule.filter((s) => !['PAID', 'CANCELLED'].includes(s.status));
      const paidInstallments = loan.paidInstallments;
      const totalInstallments = loan.totalInstallments || loan.schedule.length || loan.term;

      for (const s of unpaid) {
        const dueStr = toDateOnlyString(s.dueDate);
        const dayBucket = weekDayMap.get(dueStr);
        if (dayBucket) {
          const remaining = Math.max(0, Number(s.amount) - Number(s.paidAmount ?? 0));
          dayBucket.expectedAmount += remaining;
          dayBucket.count += 1;
        }
      }

      const dueRows = unpaid.filter((s) => startOfUtcDay(s.dueDate) <= todayUtc);
      const overdueRows = unpaid.filter((s) => daysBetweenUtc(s.dueDate, todayUtc) > graceDays);
      const pendingDueRows = unpaid.filter(
        (s) =>
          startOfUtcDay(s.dueDate) <= todayUtc && daysBetweenUtc(s.dueDate, todayUtc) <= graceDays,
      );
      const upcomingRow = unpaid.find(
        (s) => startOfUtcDay(s.dueDate) > todayUtc && startOfUtcDay(s.dueDate) <= upcomingLimitUtc,
      );

      const activePromise =
        loan.paymentPromises.find(
          (p) => ['PENDING', 'PARTIAL'].includes(p.status) && startOfUtcDay(p.dueDate) >= todayUtc,
        ) ?? null;
      const brokenPromisesCount = loan.paymentPromises.filter(
        (p) =>
          p.status === 'BROKEN' ||
          (['PENDING', 'PARTIAL'].includes(p.status) && startOfUtcDay(p.dueDate) < todayUtc),
      ).length;

      if (overdueRows.length === 0 && pendingDueRows.length === 0 && !upcomingRow && !activePromise)
        continue;

      const earliestOverdue = overdueRows[0] ?? null;
      const earliestPendingDue = pendingDueRows[0] ?? null;
      const daysOverdue = earliestOverdue ? daysBetweenUtc(earliestOverdue.dueDate, todayUtc) : 0;
      const dueAmountTotal = dueRows.reduce(
        (sum, s) => sum + Math.max(0, Number(s.amount) - Number(s.paidAmount ?? 0)),
        0,
      );
      const nextAmount = upcomingRow
        ? Math.max(0, Number(upcomingRow.amount) - Number(upcomingRow.paidAmount ?? 0))
        : 0;
      const dueAmount =
        dueRows.length > 0
          ? dueAmountTotal
          : activePromise
            ? Math.max(0, Number(activePromise.amount) - Number(activePromise.fulfilledAmount ?? 0))
            : nextAmount;

      const latestInteraction = loan.client.collectionInteractions[0] ?? null;
      const lastContactAt = latestInteraction?.createdAt ?? null;
      const managedToday = lastContactAt ? dominicanDateOnly(lastContactAt) === todayStr : false;
      const daysSinceLastContact = lastContactAt ? daysBetweenUtc(lastContactAt, todayUtc) : null;

      const priority = calculateCollectionPriority({
        daysOverdue,
        overdueInstallments: overdueRows.length,
        brokenPromises: brokenPromisesCount,
        daysSinceLastContact,
      });

      const punctualityScore = Math.max(
        20,
        Math.min(
          96,
          94 - daysOverdue * 2 - Math.max(0, overdueRows.length - 1) * 6 - brokenPromisesCount * 12,
        ),
      );
      const punctualityGrade: 'A' | 'B' | 'C' | 'D' =
        punctualityScore >= 85
          ? 'A'
          : punctualityScore >= 65
            ? 'B'
            : punctualityScore >= 45
              ? 'C'
              : 'D';

      const promiseDateStr = activePromise ? toDateOnlyString(activePromise.dueDate) : null;
      const hasPromiseToday = promiseDateStr === todayStr;
      const hasFuturePromise = Boolean(
        activePromise && promiseDateStr && promiseDateStr > todayStr,
      );
      const hasGuarantor = Boolean(loan.guarantorPhone || loan.guarantorName);
      const escalationLevel =
        daysOverdue >= 30 || brokenPromisesCount >= 2
          ? 'CRITICAL'
          : (daysOverdue >= 15 || brokenPromisesCount >= 1) && hasGuarantor
            ? 'GUARANTOR'
            : 'NONE';
      const escalationReason =
        brokenPromisesCount >= 2
          ? `${brokenPromisesCount} promesas incumplidas`
          : daysOverdue >= 30 && hasGuarantor
            ? `${daysOverdue}d atraso · Contactar garante`
            : daysOverdue >= 30
              ? `${daysOverdue}d atraso crítico`
              : escalationLevel === 'GUARANTOR'
                ? `Escalar a garante (${loan.guarantorName || loan.guarantorPhone})`
                : null;

      if (
        activePromise &&
        promiseDateStr &&
        overdueRows.length === 0 &&
        pendingDueRows.length === 0
      ) {
        const promiseBucket = weekDayMap.get(promiseDateStr);
        if (promiseBucket && !upcomingRow) {
          promiseBucket.expectedAmount += Math.max(
            0,
            Number(activePromise.amount) - Number(activePromise.fulfilledAmount ?? 0),
          );
          promiseBucket.count += 1;
        }
      }

      const group: 'HIGH' | 'PROMISE_SHORT' | 'UPCOMING' =
        daysOverdue >= 15 || priority.level === 'URGENT'
          ? 'HIGH'
          : daysOverdue > 0 || activePromise !== null
            ? 'PROMISE_SHORT'
            : 'UPCOMING';

      const targetDueDate = activePromise
        ? promiseDateStr
        : earliestPendingDue
          ? toDateOnlyString(earliestPendingDue.dueDate)
          : upcomingRow
            ? toDateOnlyString(upcomingRow.dueDate)
            : earliestOverdue
              ? toDateOnlyString(earliestOverdue.dueDate)
              : null;

      const freqLabel = freqLabelMap[loan.paymentFreq] ?? 'cuota';
      const nextInstallmentNumber = Math.min(totalInstallments, paidInstallments + 1);
      const dueLabel =
        daysOverdue > 0
          ? 'Hoy'
          : targetDueDate === todayStr
            ? 'Hoy'
            : targetDueDate === tomorrowUtc.toISOString().slice(0, 10)
              ? 'Mañana'
              : targetDueDate
                ? formatShortDayLabel(targetDueDate)
                : 'Hoy';

      const note =
        activePromise && latestInteraction?.notes
          ? latestInteraction.notes
          : activePromise
            ? `Promesa de pago registrada para ${dueLabel.toLowerCase()}.`
            : overdueRows.length > 0
              ? `${overdueRows.length} ${overdueRows.length === 1 ? 'cuota atrasada' : 'cuotas atrasadas'}. ${priority.suggestedAction}.`
              : `Cuota ${freqLabel} ${nextInstallmentNumber}/${totalInstallments}.`;

      const clientName = `${loan.client.firstName} ${loan.client.lastName}`.trim();

      queue.push({
        id: loan.id,
        loanId: loan.id,
        loanNumber: loan.loanNumber,
        clientId: loan.client.id,
        clientName,
        phone: loan.client.phone,
        hasCard: (loan.client.cards?.length ?? 0) > 0,
        payrollDay: loan.client.payrollDay ?? null,
        lastContactAt: lastContactAt ? lastContactAt.toISOString() : null,
        lastContactDaysAgo: daysSinceLastContact,
        lastContactResult: latestInteraction?.result ?? null,
        lastContactChannel: latestInteraction?.channel ?? null,
        lastContactNote: latestInteraction?.notes ?? null,
        portfolioName: loan.portfolio?.name ?? null,
        paymentFreq: loan.paymentFreq,
        group,
        amount: dueAmount,
        balance: Number(loan.balance),
        daysOverdue,
        overdueInstallments: overdueRows.length,
        paidInstallments,
        totalInstallments,
        dueDate: targetDueDate,
        dueLabel,
        note,
        punctualityScore,
        punctualityGrade,
        managedToday,
        hasPromiseToday,
        brokenPromisesCount,
        hasFuturePromise,
        guarantorName: loan.guarantorName ?? null,
        guarantorPhone: loan.guarantorPhone ?? null,
        escalationLevel,
        escalationReason,
        activePromise: activePromise
          ? {
              id: activePromise.id,
              amount: Number(activePromise.amount),
              dueDate: toDateOnlyString(activePromise.dueDate),
              status: activePromise.status,
            }
          : null,
        sortScore: priority.score,
      });

      if (group === 'UPCOMING' && punctualityScore < 82 && targetDueDate) {
        delinquencyAlerts.push({
          id: `risk-${loan.id}`,
          kind: 'DELINQUENCY_RISK',
          title: clientName,
          detail: `Puntualidad ${punctualityScore}: probable atraso en cuota del ${formatShortDayLabel(targetDueDate)}. Enviar recordatorio hoy.`,
          href: `/clientes/${loan.client.id}`,
          amount: dueAmount,
        });
      }
    }

    const groupOrder = { HIGH: 0, PROMISE_SHORT: 1, UPCOMING: 2 };
    queue.sort(
      (a, b) =>
        groupOrder[a.group] - groupOrder[b.group] ||
        b.daysOverdue - a.daysOverdue ||
        b.sortScore - a.sortScore ||
        b.amount - a.amount,
    );

    const investorAlerts: Array<{
      id: string;
      kind: 'DELINQUENCY_RISK' | 'INVESTOR_INTEREST' | 'PEAK_DAY';
      title: string;
      detail: string;
      href: string;
      amount?: number;
    }> = [];

    for (const inv of investorInvestments) {
      const status = getInvestmentPeriodStatus(
        inv.startDate,
        inv.payments,
        now,
        inv.monthlyPayment,
        {
          rate: inv.rate,
          capital: inv.capital,
          movements: inv.movements,
        },
      );
      if (status.pendingAmount > 0 && status.pendingMonths > 0) {
        investorAlerts.push({
          id: `inv-${inv.id}`,
          kind: 'INVESTOR_INTEREST',
          title: inv.investor.name,
          detail: `${status.pendingMonths} ${status.pendingMonths === 1 ? 'mes' : 'meses'} de interés pendiente${status.pendingMonths === 1 ? '' : 's'}`,
          href: `/inversionistas/${inv.investor.id}/inversiones/${inv.id}`,
          amount: status.pendingAmount,
        });
      }
    }

    investorAlerts.sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0));

    const peakDay = [...weekDays].sort(
      (a, b) => b.count - a.count || b.expectedAmount - a.expectedAmount,
    )[0];
    const peakAlerts =
      peakDay && peakDay.count > 0
        ? [
            {
              id: `peak-${peakDay.date}`,
              kind: 'PEAK_DAY' as const,
              title: `${peakDay.dayShort} ${peakDay.dayNumber} es el día más cargado`,
              detail: `${peakDay.count} ${peakDay.count === 1 ? 'cobro esperado' : 'cobros esperados'} esta semana. Planifica la ruta con tiempo.`,
              href: '/cobranza',
              amount: peakDay.expectedAmount,
            },
          ]
        : [];

    const earlyAlerts = [
      ...delinquencyAlerts.slice(0, 2),
      ...investorAlerts.slice(0, 3),
      ...peakAlerts,
    ];

    const managedCount = queue.filter((item) => item.managedToday).length;
    const queueAmount = queue.reduce((sum, item) => sum + item.amount, 0);
    const promisesToday = queue.filter((item) => item.hasPromiseToday).length;
    const urgentCount = queue.filter((item) => item.group === 'HIGH').length;
    const overdueTotalCount = queue.filter((item) => item.daysOverdue > 0).length;

    return {
      weekDays,
      queue: queue.map((entry) => ({
        id: entry.id,
        loanId: entry.loanId,
        loanNumber: entry.loanNumber,
        clientId: entry.clientId,
        clientName: entry.clientName,
        phone: entry.phone,
        hasCard: entry.hasCard,
        payrollDay: entry.payrollDay,
        lastContactAt: entry.lastContactAt,
        lastContactDaysAgo: entry.lastContactDaysAgo,
        lastContactResult: entry.lastContactResult,
        lastContactChannel: entry.lastContactChannel,
        lastContactNote: entry.lastContactNote,
        portfolioName: entry.portfolioName,
        paymentFreq: entry.paymentFreq,
        group: entry.group,
        amount: entry.amount,
        balance: entry.balance,
        daysOverdue: entry.daysOverdue,
        overdueInstallments: entry.overdueInstallments,
        paidInstallments: entry.paidInstallments,
        totalInstallments: entry.totalInstallments,
        dueDate: entry.dueDate,
        dueLabel: entry.dueLabel,
        note: entry.note,
        punctualityScore: entry.punctualityScore,
        punctualityGrade: entry.punctualityGrade,
        managedToday: entry.managedToday,
        hasPromiseToday: entry.hasPromiseToday,
        brokenPromisesCount: entry.brokenPromisesCount,
        hasFuturePromise: entry.hasFuturePromise,
        guarantorName: entry.guarantorName,
        guarantorPhone: entry.guarantorPhone,
        escalationLevel: entry.escalationLevel,
        escalationReason: entry.escalationReason,
        activePromise: entry.activePromise,
      })),
      summary: {
        totalQueue: queue.length,
        managedCount,
        queueAmount,
        promisesToday,
        urgentCount,
        overdueTotalCount,
      },
      earlyAlerts,
    };
  }

  async overdueAging(scope: PortfolioScope) {
    const today = startOfUtcDay(new Date());
    const rows = await prisma.$queryRaw<Array<{ bucket: number; amount: unknown; count: number }>>`
      WITH overdue_loans AS (
        SELECT
          l.id,
          MIN(s.due_date)::date AS oldest_due,
          SUM(GREATEST(s.amount - COALESCE(s."paidAmount", 0), 0)) AS amount
        FROM loans l
        JOIN payment_schedule s ON s.loan_id = l.id
        WHERE l.status = 'ACTIVE'::"LoanStatus"
          AND s.due_date < ${today}
          AND s.status IN ('PENDING'::"ScheduleStatus", 'PARTIAL'::"ScheduleStatus", 'OVERDUE'::"ScheduleStatus")
          ${scope.isAdmin || scope.unrestricted ? Prisma.empty : Prisma.sql`AND ${loanScopeSql(scope)}`}
        GROUP BY l.id
      )
      SELECT
        CASE
          WHEN ${today}::date - oldest_due <= 15 THEN 0
          WHEN ${today}::date - oldest_due <= 30 THEN 1
          WHEN ${today}::date - oldest_due <= 60 THEN 2
          WHEN ${today}::date - oldest_due <= 90 THEN 3
          WHEN ${today}::date - oldest_due <= 180 THEN 4
          ELSE 5
        END AS bucket,
        SUM(amount) AS amount,
        COUNT(*)::int AS count
      FROM overdue_loans
      GROUP BY bucket
      ORDER BY bucket
    `;
    const labels = [
      '1-15 días',
      '16-30 días',
      '31-60 días',
      '61-90 días',
      '91-180 días',
      '+180 días',
    ];
    return labels.map((label, bucket) => ({
      label,
      amount: Number(rows.find((row) => row.bucket === bucket)?.amount ?? 0),
      count: Number(rows.find((row) => row.bucket === bucket)?.count ?? 0),
    }));
  }

  async dashboard(scope: PortfolioScope) {
    const todayStart = new Date(dominicanDateOnly(new Date()) + 'T00:00:00.000Z');
    const overdueBefore = new Date(todayStart);
    overdueBefore.setUTCDate(overdueBefore.getUTCDate() - (await getCachedGraceDays()));
    const tomorrowStart = new Date(todayStart);
    tomorrowStart.setUTCDate(tomorrowStart.getUTCDate() + 1);

    const useDirectSql = typeof hasPgPool === 'function' && hasPgPool();
    if (useDirectSql) {
      const [result] = await prisma.$queryRaw<
        Array<{
          totalClients: number;
          collectionsToday: number;
          activeLoans: number;
          portfolioBalance: number;
          totalContracted: number;
          overdueLoans: number;
        }>
      >`
        WITH visible_loans AS (
          SELECT l.* FROM loans l
          WHERE ${scope.isAdmin || scope.unrestricted ? Prisma.sql`TRUE` : loanScopeSql(scope)}
        )
        SELECT
          (SELECT COUNT(*)::int FROM clients c WHERE c.active = true
            ${scope.isAdmin || scope.unrestricted ? Prisma.empty : Prisma.sql`AND ${clientScopeSql(scope)}`}) AS "totalClients",
          (SELECT COALESCE(SUM(p.amount), 0)::float8 FROM payments p
            JOIN visible_loans l ON l.id = p.loan_id
            WHERE p.payment_date >= ${todayStart} AND p.payment_date < ${tomorrowStart}) AS "collectionsToday",
          COUNT(*)::int AS "activeLoans",
          COALESCE(SUM(l.balance), 0)::float8 AS "portfolioBalance",
          COALESCE(SUM(l.total_amount), 0)::float8 AS "totalContracted",
          COUNT(*) FILTER (WHERE EXISTS (
            SELECT 1 FROM payment_schedule ps WHERE ps.loan_id = l.id
              AND ps.status IN ('PENDING'::"ScheduleStatus", 'PARTIAL'::"ScheduleStatus", 'OVERDUE'::"ScheduleStatus")
              AND ps.due_date < ${overdueBefore}
          ))::int AS "overdueLoans"
        FROM visible_loans l WHERE l.status = 'ACTIVE'::"LoanStatus"
      `;
      return result;
    }
    const loanScopeWhere = loanWhereVisible(scope);
    const clientScopeWhere = clientWhereVisible(scope);

    const [totalClients, paymentsToday, portfolioStats, overdueLoans] = await Promise.all([
      prisma.client.count({ where: { active: true, ...(clientScopeWhere ?? {}) } }),
      prisma.payment.aggregate({
        where: {
          paymentDate: {
            gte: todayStart,
            lt: tomorrowStart,
          },
          ...(loanScopeWhere ? { loan: { is: loanScopeWhere } } : {}),
        },
        _sum: { amount: true },
      }),
      prisma.loan.aggregate({
        where: { status: 'ACTIVE', ...(loanScopeWhere ?? {}) },
        _sum: { balance: true, principal: true, totalAmount: true },
        _count: true,
      }),
      prisma.loan.count({
        where: {
          status: 'ACTIVE',
          ...(loanScopeWhere ?? {}),
          schedule: {
            some: {
              status: { in: ['PENDING', 'PARTIAL', 'OVERDUE'] },
              dueDate: { lt: overdueBefore },
            },
          },
        },
      }),
    ]);

    return {
      activeLoans: portfolioStats._count,
      totalClients,
      collectionsToday: Number(paymentsToday._sum.amount ?? 0),
      portfolioBalance: Number(portfolioStats._sum.balance ?? 0),
      totalContracted: Number(portfolioStats._sum.totalAmount ?? 0),
      overdueLoans,
    };
  }

  async portfolioByStatus(scope: PortfolioScope) {
    const groups = await prisma.$queryRaw<
      Array<{ status: string; count: number; balance: number; principal: number }>
    >`
      WITH oldest_unpaid AS (
        SELECT ps.loan_id, MIN(ps.due_date)::date AS due_date
        FROM payment_schedule ps
        JOIN loans l2 ON l2.id = ps.loan_id
        WHERE ps.status NOT IN ('PAID'::"ScheduleStatus", 'CANCELLED'::"ScheduleStatus")
          AND l2.status NOT IN ('PAID'::"LoanStatus", 'WRITTEN_OFF'::"LoanStatus", 'RESTRUCTURED'::"LoanStatus")
          ${scope.isAdmin || scope.unrestricted ? Prisma.empty : Prisma.sql`AND ${loanScopeSql(scope, 'l2')}`}
        GROUP BY ps.loan_id
      ),
      classified AS (
        SELECT
          l.balance,
          l.principal,
          CASE
          WHEN l.status = 'PAID'::"LoanStatus" THEN 'PAID'
          WHEN l.status IN ('WRITTEN_OFF'::"LoanStatus", 'RESTRUCTURED'::"LoanStatus") THEN l.status::text
          WHEN l.interest_type <> 'INDEFINITE'::"InterestType"
            AND l.balance > 0
            AND l.end_date::date < CURRENT_DATE THEN 'EXPIRED'
          WHEN oldest_unpaid.due_date IS NULL
            OR oldest_unpaid.due_date > CURRENT_DATE THEN 'CURRENT'
          WHEN oldest_unpaid.due_date >= CURRENT_DATE - (
            COALESCE((SELECT grace_days FROM system_settings WHERE id = 1), 7)
            * INTERVAL '1 day'
          ) THEN 'PENDING'
          ELSE 'LATE'
          END AS status
        FROM loans l
        LEFT JOIN oldest_unpaid ON oldest_unpaid.loan_id = l.id
        ${scope.isAdmin || scope.unrestricted ? Prisma.empty : Prisma.sql`WHERE ${loanScopeSql(scope)}`}
      )
      SELECT
        status,
        COUNT(*)::int AS count,
        COALESCE(SUM(balance)::float8, 0) AS balance,
        COALESCE(SUM(principal)::float8, 0) AS principal
      FROM classified
      GROUP BY status
      ORDER BY status
    `;

    return groups.map((group) => ({
      status: group.status,
      count: Number(group.count),
      balance: Number(group.balance),
      principal: Number(group.principal),
    }));
  }

  async collectorPerformance(scope: PortfolioScope) {
    const isSelf = !scope.isAdmin && !scope.unrestricted;
    const collectors = await prisma.user.findMany({
      where: {
        role: 'COLLECTOR',
        active: true,
        ...(isSelf ? { id: scope.userId } : {}),
      },
      select: {
        id: true,
        name: true,
        _count: { select: { receivedPayments: true } },
      },
    });

    if (collectors.length === 0) {
      return [];
    }

    const totals = await prisma.payment.groupBy({
      by: ['receivedById'],
      where: { receivedById: { in: collectors.map((collector) => collector.id) } },
      _sum: { amount: true },
    });
    const totalByCollector = new Map(
      totals.map((total) => [total.receivedById, Number(total._sum.amount ?? 0)]),
    );

    return collectors.map((collector) => ({
      id: collector.id,
      name: collector.name,
      paymentsCount: collector._count.receivedPayments,
      totalCollected: totalByCollector.get(collector.id) ?? 0,
    }));
  }

  async monthlyCollections(scope: PortfolioScope) {
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

    const rows = await prisma.$queryRaw<
      Array<{ month: Date | string; collected: string | number; expected: string | number }>
    >`
      WITH schedule_totals AS (
        SELECT
          ps.id,
          ps.due_date,
          ps.amount,
          COALESCE(SUM(pa.amount), 0) AS collected
        FROM payment_schedule ps
        JOIN loans l ON l.id = ps.loan_id
        LEFT JOIN payment_allocations pa ON pa.schedule_id = ps.id
        WHERE ps.due_date >= ${sixMonthsAgo}
        ${scope.isAdmin || scope.unrestricted ? Prisma.empty : Prisma.sql`AND ${loanScopeSql(scope)}`}
        GROUP BY ps.id, ps.due_date, ps.amount
      )
      SELECT
        DATE_TRUNC('month', due_date)::date AS month,
        COALESCE(SUM(collected), 0) AS collected,
        COALESCE(SUM(amount), 0) AS expected
      FROM schedule_totals
      GROUP BY DATE_TRUNC('month', due_date)
      ORDER BY month ASC
    `;

    return rows.map((row) => ({
      month: formatMonthShort(row.month),
      collected: Number(row.collected),
      expected: Number(row.expected),
    }));
  }

  async dailyIncome(scope: PortfolioScope) {
    const startDate = startOfUtcDay(new Date());
    startDate.setUTCDate(startDate.getUTCDate() - 29);

    const rows = await prisma.$queryRaw<
      Array<{
        date: Date | string;
        capital: string | number;
        interest: string | number;
        lateFee: string | number;
      }>
    >`
      WITH days AS (
        SELECT GENERATE_SERIES(${startDate}::date, CURRENT_DATE, '1 day')::date AS date
      ),
      income AS (
        SELECT
          p.payment_date::date AS date,
          SUM(pa.amount) FILTER (WHERE pa.type = 'PRINCIPAL') AS capital,
          SUM(pa.amount) FILTER (WHERE pa.type = 'INTEREST') AS interest,
          SUM(pa.amount) FILTER (WHERE pa.type = 'PENALTY') AS late_fee
        FROM payments p
        JOIN loans l ON l.id = p.loan_id
        JOIN payment_allocations pa ON pa.payment_id = p.id
        WHERE p.payment_date >= ${startDate}
        ${scope.isAdmin || scope.unrestricted ? Prisma.empty : Prisma.sql`AND ${loanScopeSql(scope)}`}
        GROUP BY p.payment_date::date
      )
      SELECT
        days.date,
        COALESCE(income.capital, 0) AS capital,
        COALESCE(income.interest, 0) AS interest,
        COALESCE(income.late_fee, 0) AS "lateFee"
      FROM days
      LEFT JOIN income USING (date)
      ORDER BY days.date
    `;

    return rows.map((row) => {
      const date = toDateOnlyString(row.date);
      return {
        date,
        label: `${date.slice(8, 10)}/${date.slice(5, 7)}`,
        capital: Number(row.capital),
        interest: Number(row.interest),
        lateFee: Number(row.lateFee),
      };
    });
  }

  async weeklyMovement(scope: PortfolioScope) {
    const weekStart = new Date();
    weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
    weekStart.setHours(0, 0, 0, 0);
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekEnd.getDate() + 6);
    weekEnd.setHours(23, 59, 59, 999);

    const rows = await prisma.$queryRaw<Array<{ day: string; nuevos: string; cerrados: string }>>`
      WITH days(dow, day) AS (
        VALUES (1, 'Lun'), (2, 'Mar'), (3, 'Mié'), (4, 'Jue'), (5, 'Vie'), (6, 'Sáb'), (7, 'Dom')
      ),
      new_loans AS (
        SELECT EXTRACT(ISODOW FROM start_date)::int AS dow, COUNT(*) AS count
        FROM loans l
        WHERE l.start_date >= ${weekStart} AND l.start_date <= ${weekEnd}
        ${scope.isAdmin || scope.unrestricted ? Prisma.empty : Prisma.sql`AND ${loanScopeSql(scope)}`}
        GROUP BY EXTRACT(ISODOW FROM l.start_date)::int
      ),
      closed_loans AS (
        SELECT EXTRACT(ISODOW FROM end_date)::int AS dow, COUNT(*) AS count
        FROM loans l
        WHERE l.status = 'PAID' AND l.end_date IS NOT NULL
          AND l.end_date >= ${weekStart} AND l.end_date <= ${weekEnd}
        ${scope.isAdmin || scope.unrestricted ? Prisma.empty : Prisma.sql`AND ${loanScopeSql(scope)}`}
        GROUP BY EXTRACT(ISODOW FROM l.end_date)::int
      )
      SELECT
        d.day,
        COALESCE(n.count, 0) AS nuevos,
        COALESCE(c.count, 0) AS cerrados
      FROM days d
      LEFT JOIN new_loans n ON n.dow = d.dow
      LEFT JOIN closed_loans c ON c.dow = d.dow
      ORDER BY d.dow
    `;

    return rows.map((r) => ({
      day: r.day,
      nuevos: Number(r.nuevos),
      cerrados: Number(r.cerrados),
    }));
  }

  async upcomingPayments(scope: PortfolioScope, daysAhead = 7) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const future = new Date(today);
    future.setDate(future.getDate() + daysAhead);

    const schedules = await prisma.$queryRaw<
      Array<{
        id: string;
        loanId: string;
        phone: string | null;
        clientName: string;
        dueDate: Date | string;
        amount: number | string;
        paidAmount: number | string | null;
        status: string;
      }>
    >`
      SELECT ps.id, ps.due_date AS "dueDate", ps.amount, ps."paidAmount",
        ps.status::text AS status, l.id AS "loanId", c.phone,
        (c.first_name || ' ' || c.last_name) AS "clientName"
      FROM payment_schedule ps
      JOIN loans l ON l.id = ps.loan_id
      JOIN clients c ON c.id = l.client_id
      WHERE ps.due_date >= ${today}
        AND ps.due_date <= ${future}
        AND ps.status IN ('PENDING'::"ScheduleStatus", 'PARTIAL'::"ScheduleStatus")
        ${scope.isAdmin || scope.unrestricted ? Prisma.empty : Prisma.sql`AND ${loanScopeSql(scope)}`}
      ORDER BY ps.due_date ASC
      LIMIT 60
    `;

    return schedules.map((s) => ({
      id: s.id,
      loanId: s.loanId,
      phone: s.phone,
      clientName: s.clientName,
      dueDate: new Date(s.dueDate),
      amount: Math.max(0, Number(s.amount) - Number(s.paidAmount ?? 0)),
      status: s.status,
    }));
  }

  async profitLoss(scope: PortfolioScope, fromInput?: string, toInput?: string) {
    const today = dominicanDateOnly(new Date());
    const from = normalizeReportDate(fromInput ?? `${today.slice(0, 8)}01`, 'from');
    const to = normalizeReportDate(toInput ?? today, 'to');
    if (from > to) {
      throw new BadRequestException('La fecha inicial no puede ser posterior a la fecha final');
    }

    return cachedRead(
      `reports:profit-loss:${scopeCacheKey(scope)}:${from}:${to}`,
      20_000,
      async () => {
        const scopeFilter =
          scope.isAdmin || scope.unrestricted
            ? Prisma.empty
            : Prisma.sql`AND ${loanScopeSql(scope)}`;
        const [summaryRows, categoryRows] = await Promise.all([
          prisma.$queryRaw<ProfitLossSummaryRow[]>`
            WITH allocations AS (
              SELECT
                COALESCE(SUM(pa.amount) FILTER (
                  WHERE pa.type = 'INTEREST'::"AllocationType"
                ), 0)::float8 AS "interestCollected",
                COALESCE(SUM(pa.amount) FILTER (
                  WHERE pa.type = 'PENALTY'::"AllocationType"
                ), 0)::float8 AS "lateFeesCollected"
              FROM payment_allocations pa
              JOIN payments p ON p.id = pa.payment_id
              JOIN loans l ON l.id = p.loan_id
              WHERE p.payment_date >= ${from}::date
                AND p.payment_date < (${to}::date + INTERVAL '1 day')
                ${scopeFilter}
            ),
            closing_fees AS (
              SELECT COALESCE(SUM(l.closing_fee_amount), 0)::float8 AS "closingFeesCollected"
              FROM loans l
              WHERE l.created_at >= ${from}::date
                AND l.created_at < (${to}::date + INTERVAL '1 day')
                ${scopeFilter}
            ),
            manual_cash AS (
              SELECT
                COALESCE(SUM(cm.amount) FILTER (
                  WHERE cm.type = 'IN'::"CashMovementType"
                ), 0)::float8 AS "otherCashIncome",
                COALESCE(SUM(cm.amount) FILTER (
                  WHERE cm.type = 'OUT'::"CashMovementType"
                ), 0)::float8 AS "operatingExpensesTotal"
              FROM cash_movements cm
              WHERE cm.affects_balance = TRUE
                AND cm.transfer_group_id IS NULL
                AND cm.movement_date >= ${from}::date
                AND cm.movement_date < (${to}::date + INTERVAL '1 day')
            ),
            investor_payments_period AS (
              SELECT COALESCE(SUM(ip.amount), 0)::float8 AS "investorInterestPaid"
              FROM investor_payments ip
              WHERE ip.payment_date >= ${from}::date
                AND ip.payment_date < (${to}::date + INTERVAL '1 day')
            )
            SELECT
              a."interestCollected",
              a."lateFeesCollected",
              f."closingFeesCollected",
              c."otherCashIncome",
              ip."investorInterestPaid",
              c."operatingExpensesTotal"
            FROM allocations a
            CROSS JOIN closing_fees f
            CROSS JOIN manual_cash c
            CROSS JOIN investor_payments_period ip
          `,
          prisma.$queryRaw<Array<{ category: string; amount: string | number }>>`
            SELECT
              cm.category AS category,
              COALESCE(SUM(cm.amount), 0)::float8 AS amount
            FROM cash_movements cm
            WHERE cm.type = 'OUT'::"CashMovementType"
              AND cm.affects_balance = TRUE
              AND cm.transfer_group_id IS NULL
              AND cm.movement_date >= ${from}::date
              AND cm.movement_date < (${to}::date + INTERVAL '1 day')
            GROUP BY cm.category
            ORDER BY amount DESC, cm.category ASC
          `,
        ]);

        const summary = summaryRows[0];
        const interestCollected = roundMoney(Number(summary?.interestCollected ?? 0));
        const lateFeesCollected = roundMoney(Number(summary?.lateFeesCollected ?? 0));
        const closingFeesCollected = roundMoney(Number(summary?.closingFeesCollected ?? 0));
        const otherCashIncome = roundMoney(Number(summary?.otherCashIncome ?? 0));
        const totalIncome = roundMoney(
          interestCollected + lateFeesCollected + closingFeesCollected + otherCashIncome,
        );

        const investorInterestPaid = roundMoney(Number(summary?.investorInterestPaid ?? 0));
        const operatingByCategory = (Array.isArray(categoryRows) ? categoryRows : [])
          .filter((row) => typeof row?.category === 'string')
          .map((row) => ({
            category: row.category,
            amount: roundMoney(Number(row.amount ?? 0)),
          }));
        const operatingExpensesTotal = roundMoney(Number(summary?.operatingExpensesTotal ?? 0));
        const totalExpenses = roundMoney(investorInterestPaid + operatingExpensesTotal);
        const netProfit = roundMoney(totalIncome - totalExpenses);
        const netMarginPct = totalIncome > 0 ? roundMoney((netProfit / totalIncome) * 100) : 0;

        return {
          from,
          to,
          income: {
            interestCollected,
            lateFeesCollected,
            closingFeesCollected,
            otherCashIncome,
            totalIncome,
          },
          expenses: {
            investorInterestPaid,
            operatingExpensesTotal,
            operatingByCategory,
            totalExpenses,
          },
          netProfit,
          netMarginPct,
        };
      },
    );
  }

  async cashFlowProjection(scope: PortfolioScope, daysInput?: number | string | null) {
    const days = normalizeProjectionDays(daysInput);
    const today = dominicanDateOnly(new Date());
    const from = normalizeReportDate(today, 'from');
    const to = addIsoDays(from, days - 1);

    return cachedRead(
      `reports:cashflow-projection:${scopeCacheKey(scope)}:${from}:${days}`,
      20_000,
      async () => {
        const scopeFilter =
          scope.isAdmin || scope.unrestricted
            ? Prisma.empty
            : Prisma.sql`AND ${loanScopeSql(scope)}`;
        const [inflowRows, backlogRows, investments] = await Promise.all([
          prisma.$queryRaw<Array<{ date: Date | string; expectedInflow: string | number }>>`
            WITH schedule_remaining AS (
              SELECT
                ps.due_date::date AS date,
                GREATEST(ps.amount - COALESCE(ps."paidAmount", 0), 0) AS remaining
              FROM payment_schedule ps
              JOIN loans l ON l.id = ps.loan_id
              WHERE l.status IN ('ACTIVE'::"LoanStatus", 'OVERDUE'::"LoanStatus")
                AND ps.status IN (
                  'PENDING'::"ScheduleStatus",
                  'PARTIAL'::"ScheduleStatus",
                  'OVERDUE'::"ScheduleStatus"
                )
                AND ps.due_date >= ${from}::date
                AND ps.due_date < (${to}::date + INTERVAL '1 day')
                ${scopeFilter}
            )
            SELECT
              date,
              COALESCE(SUM(remaining), 0)::float8 AS "expectedInflow"
            FROM schedule_remaining
            GROUP BY date
            ORDER BY date ASC
          `,
          prisma.$queryRaw<Array<{ overdueBacklog: string | number }>>`
            SELECT
              COALESCE(SUM(GREATEST(ps.amount - COALESCE(ps."paidAmount", 0), 0)), 0)::float8 AS "overdueBacklog"
            FROM payment_schedule ps
            JOIN loans l ON l.id = ps.loan_id
            WHERE l.status IN ('ACTIVE'::"LoanStatus", 'OVERDUE'::"LoanStatus")
              AND ps.status IN (
                'PENDING'::"ScheduleStatus",
                'PARTIAL'::"ScheduleStatus",
                'OVERDUE'::"ScheduleStatus"
              )
              AND ps.due_date < ${from}::date
              ${scopeFilter}
          `,
          scope.isAdmin || scope.canViewInvestors
            ? typeof hasPgPool === 'function' && hasPgPool()
              ? prisma.$queryRaw<
                  Array<{
                    id: string;
                    monthlyPayment: number;
                    startDate: Date | string | null;
                  }>
                >`
                  SELECT id, monthly_payment::float8 AS "monthlyPayment", start_date AS "startDate"
                  FROM investor_investments
                  WHERE status = 'ACTIVE'::"InvestorInvestmentStatus"
                    AND monthly_payment > 0
                    AND start_date IS NOT NULL
                `
              : prisma.investorInvestment.findMany({
                  where: {
                    status: 'ACTIVE',
                    monthlyPayment: { gt: 0 },
                    startDate: { not: null },
                  },
                  select: { id: true, monthlyPayment: true, startDate: true },
                })
            : Promise.resolve([]),
        ]);

        const inflowByDate = new Map<string, number>();
        for (const row of Array.isArray(inflowRows) ? inflowRows : []) {
          if (!row?.date) continue;
          const date = toDateOnlyString(row.date);
          const amount = Number(row.expectedInflow ?? 0);
          inflowByDate.set(
            date,
            (inflowByDate.get(date) ?? 0) + (Number.isFinite(amount) ? amount : 0),
          );
        }

        const investmentSchedules = investments
          .map((investment) => {
            const start = investment.startDate ? new Date(investment.startDate) : null;
            if (!start || !Number.isFinite(start.getTime())) return null;
            const monthlyPayment = Number(investment.monthlyPayment ?? 0);
            if (!Number.isFinite(monthlyPayment) || monthlyPayment <= 0) return null;
            return {
              dayOfMonth: start.getUTCDate(),
              startUtc: Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()),
              monthlyPayment,
            };
          })
          .filter((item): item is NonNullable<typeof item> => item !== null);

        const daysList = Array.from({ length: days }, (_, index) => {
          const date = addIsoDays(from, index);
          const year = Number(date.slice(0, 4));
          const month = Number(date.slice(5, 7));
          const day = Number(date.slice(8, 10));
          const dayUtc = Date.UTC(year, month - 1, day);
          const lastDayOfMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
          const expectedInflow = roundMoney(inflowByDate.get(date) ?? 0);
          let expectedInvestorOutflow = 0;
          for (const schedule of investmentSchedules) {
            if (dayUtc < schedule.startUtc) continue;
            const dueDay = Math.min(schedule.dayOfMonth, lastDayOfMonth);
            if (day === dueDay) expectedInvestorOutflow += schedule.monthlyPayment;
          }
          expectedInvestorOutflow = roundMoney(expectedInvestorOutflow);
          return {
            date,
            expectedInflow,
            expectedInvestorOutflow,
            net: roundMoney(expectedInflow - expectedInvestorOutflow),
          };
        });

        const totalExpectedInflow = roundMoney(
          daysList.reduce((sum, day) => sum + day.expectedInflow, 0),
        );
        const totalExpectedInvestorOutflow = roundMoney(
          daysList.reduce((sum, day) => sum + day.expectedInvestorOutflow, 0),
        );
        const overdueBacklog = roundMoney(Number(backlogRows[0]?.overdueBacklog ?? 0));

        return {
          overdueBacklog,
          totalExpectedInflow,
          totalExpectedInvestorOutflow,
          netProjected: roundMoney(totalExpectedInflow - totalExpectedInvestorOutflow),
          days: daysList,
        };
      },
    );
  }

  async cashflowProjection(scope: PortfolioScope, daysInput?: number | string | null) {
    return this.cashFlowProjection(scope, daysInput);
  }

  async collectorSettlement(scope: PortfolioScope, dateInput?: string) {
    const today = dominicanDateOnly(new Date());
    const date = normalizeReportDate(dateInput ?? today, 'date');

    return cachedRead(
      `reports:collector-settlement:${scopeCacheKey(scope)}:${date}`,
      20_000,
      async () => {
        const collectors = await prisma.user.findMany({
          where:
            scope.isAdmin || scope.unrestricted
              ? { role: { in: ['ADMIN', 'SECRETARIA', 'SECRETARIO', 'COLLECTOR'] } }
              : { id: scope.userId },
          select: { id: true, name: true, role: true, commissionRate: true },
          orderBy: { name: 'asc' },
        });

        if (collectors.length === 0) {
          return {
            date,
            collectors: [],
            totalCollected: 0,
            cashCollected: 0,
            transferCollected: 0,
            totalCommissions: 0,
          };
        }

        const start = new Date(`${date}T00:00:00.000Z`);
        const end = new Date(start.getTime() + 86_400_000);
        const payments = await prisma.payment.findMany({
          where: {
            receivedById: { in: collectors.map((collector) => collector.id) },
            paymentDate: { gte: start, lt: end },
          },
          select: {
            id: true,
            loanId: true,
            clientId: true,
            amount: true,
            paymentDate: true,
            paymentMethod: true,
            reference: true,
            receivedById: true,
            loan: { select: { loanNumber: true } },
            client: { select: { firstName: true, lastName: true } },
          },
          orderBy: { paymentDate: 'asc' },
        });

        const paymentsByCollector = new Map<string, typeof payments>();
        for (const payment of payments) {
          const bucket = paymentsByCollector.get(payment.receivedById);
          if (bucket) bucket.push(payment);
          else paymentsByCollector.set(payment.receivedById, [payment]);
        }

        const collectorItems = collectors.map((collector) => {
          const ownPayments = paymentsByCollector.get(collector.id) ?? [];
          let cashTotal = 0;
          let transferTotal = 0;
          let otherTotal = 0;

          const paymentItems = ownPayments.map((payment) => {
            const amount = roundMoney(Number(payment.amount ?? 0));
            const method = classifyPaymentMethod(payment.paymentMethod);
            if (method === 'cash') cashTotal += amount;
            else if (method === 'transfer') transferTotal += amount;
            else otherTotal += amount;

            const clientName = payment.client
              ? `${payment.client.firstName ?? ''} ${payment.client.lastName ?? ''}`.trim()
              : null;

            return {
              id: payment.id,
              loanId: payment.loanId ?? null,
              loanNumber: payment.loan?.loanNumber ?? null,
              clientId: payment.clientId ?? null,
              clientName: clientName || null,
              amount,
              paymentDate: payment.paymentDate ?? null,
              paymentMethod: payment.paymentMethod ?? null,
              reference: payment.reference ?? null,
            };
          });

          const cashCollected = roundMoney(cashTotal);
          const transferCollected = roundMoney(transferTotal);
          const otherCollected = roundMoney(otherTotal);
          const totalCollected = roundMoney(cashCollected + transferCollected + otherCollected);
          const commissionRate =
            collector.commissionRate != null && Number.isFinite(Number(collector.commissionRate))
              ? Number(collector.commissionRate)
              : 0;
          const estimatedCommission = roundMoney((totalCollected * commissionRate) / 100);

          return {
            userId: collector.id,
            name: collector.name,
            role: collector.role,
            commissionRate,
            paymentsCount: ownPayments.length,
            totalCollected,
            cashCollected,
            transferCollected,
            otherCollected,
            estimatedCommission,
            payments: paymentItems,
          };
        });

        return {
          date,
          collectors: collectorItems,
          totalCollected: roundMoney(
            collectorItems.reduce((sum, item) => sum + item.totalCollected, 0),
          ),
          cashCollected: roundMoney(
            collectorItems.reduce((sum, item) => sum + item.cashCollected, 0),
          ),
          transferCollected: roundMoney(
            collectorItems.reduce((sum, item) => sum + item.transferCollected, 0),
          ),
          totalCommissions: roundMoney(
            collectorItems.reduce((sum, item) => sum + item.estimatedCommission, 0),
          ),
        };
      },
    );
  }

  async collectorsSettlement(scope: PortfolioScope, dateInput?: string) {
    return this.collectorSettlement(scope, dateInput);
  }
}

type ProfitLossSummaryRow = {
  interestCollected: string | number | null;
  lateFeesCollected: string | number | null;
  closingFeesCollected: string | number | null;
  otherCashIncome: string | number | null;
  investorInterestPaid: string | number | null;
  operatingExpensesTotal: string | number | null;
};

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function normalizeReportDate(value: string, field: string): string {
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw new BadRequestException(`${field} debe tener el formato YYYY-MM-DD`);
  }
  const [year, month, day] = trimmed.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new BadRequestException(`${field} no es una fecha válida`);
  }
  return trimmed;
}

function addIsoDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + days));
  return next.toISOString().slice(0, 10);
}

function normalizeProjectionDays(value?: number | string | null): number {
  if (value === undefined || value === null || value === '') return 30;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 30;
  return Math.min(90, Math.max(7, Math.trunc(parsed)));
}

function normalizeMethodText(value?: string | null): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function classifyPaymentMethod(method?: string | null): 'cash' | 'transfer' | 'other' {
  const normalized = normalizeMethodText(method);
  if (!normalized) return 'other';
  if (normalized === 'cash' || normalized.includes('efectivo')) return 'cash';
  if (
    normalized === 'transfer' ||
    normalized === 'bank_transfer' ||
    normalized.includes('transfer') ||
    normalized.includes('deposito') ||
    normalized.includes('deposit')
  ) {
    return 'transfer';
  }
  return 'other';
}

function startOfUtcDay(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

const dominicanDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Santo_Domingo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function dominicanDateOnly(date: Date): string {
  const parts = dominicanDateFormatter.formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

function startOfIsoWeekUtc(utcDay: Date): Date {
  const dow = utcDay.getUTCDay(); // 0=Sun..6=Sat
  const offset = dow === 0 ? -6 : 1 - dow;
  return new Date(utcDay.getTime() + offset * 86_400_000);
}

function formatShortDayLabel(dateStr: string): string {
  const d = new Date(`${dateStr}T12:00:00Z`);
  const days = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const months = [
    'ene',
    'feb',
    'mar',
    'abr',
    'may',
    'jun',
    'jul',
    'ago',
    'sep',
    'oct',
    'nov',
    'dic',
  ];
  return `${days[d.getUTCDay()]} ${d.getUTCDate()} ${months[d.getUTCMonth()]}`;
}

function daysBetweenUtc(from: Date, to: Date) {
  return Math.max(
    0,
    Math.floor((startOfUtcDay(to).getTime() - startOfUtcDay(from).getTime()) / 86_400_000),
  );
}

function toDateOnlyString(value: Date | string) {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw new Error('Invalid report date');
    return value.toISOString().slice(0, 10);
  }

  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value);
  if (!match) throw new Error('Invalid report date');
  return match[1];
}

function formatMonthShort(value: Date | string) {
  const dateOnly = toDateOnlyString(value);
  const monthIndex = Number(dateOnly.slice(5, 7)) - 1;
  const months = [
    'ene',
    'feb',
    'mar',
    'abr',
    'may',
    'jun',
    'jul',
    'ago',
    'sep',
    'oct',
    'nov',
    'dic',
  ];
  return months[monthIndex] ?? dateOnly.slice(5, 7);
}
