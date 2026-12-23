import { getCachedGraceDays } from '../../common/settings-cache';
import { cachedRead, scopeCacheKey } from '../../common/read-cache';
import { Injectable } from '@nestjs/common';
import { prisma, Prisma } from '@inversiones/database';
import { calculateCollectionPriority } from './collection-priority';
import { getInvestmentPeriodStatus } from '../investments/investment-period-status';
import {
  clientWhereVisible,
  loanScopeSql,
  loanWhereVisible,
  type PortfolioScope,
} from '../../common/portfolio-scope';

@Injectable()
export class ReportsService {
  async overview(scope: PortfolioScope) {
    return cachedRead(`reports:overview:${scopeCacheKey(scope)}`, 20_000, async () => {
      const [
        dashboard,
        portfolio,
        monthlyCollections,
        dailyIncome,
        overdueAging,
        weeklyMovement,
        upcomingPayments,
        collectionPriorities,
      ] = await Promise.all([
        this.dashboard(scope),
        this.portfolioByStatus(scope),
        this.monthlyCollections(scope),
        this.dailyIncome(scope),
        this.overdueAging(scope),
        this.weeklyMovement(scope),
        this.upcomingPayments(scope),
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
    const loanScopeWhere = loanWhereVisible(scope);
    const loans = await prisma.loan.findMany({
      where: {
        status: 'ACTIVE',
        ...(loanScopeWhere ?? {}),
        schedule: {
          some: {
            dueDate: { lt: overdueBefore },
            status: { in: ['PENDING', 'PARTIAL', 'OVERDUE'] },
          },
        },
      },
      select: {
        id: true,
        loanNumber: true,
        balance: true,
        client: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            phone: true,
            collectionInteractions: {
              select: { createdAt: true },
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
          },
        },
        schedule: {
          where: {
            dueDate: { lte: today },
            status: { in: ['PENDING', 'PARTIAL', 'OVERDUE'] },
          },
          select: { dueDate: true, amount: true, paidAmount: true },
          orderBy: { dueDate: 'asc' },
        },
        paymentPromises: {
          where: {
            OR: [
              { status: 'BROKEN' },
              { status: { in: ['PENDING', 'PARTIAL'] }, dueDate: { lt: today } },
            ],
          },
          select: { id: true },
        },
      },
    });

    return loans
      .filter(
        (loan) => loan.schedule.length > 0 && daysBetweenUtc(loan.schedule[0].dueDate, today) > graceDays,
      )
      .map((loan) => {
        const earliestDueDate = loan.schedule[0].dueDate;
        const lastContactAt = loan.client.collectionInteractions[0]?.createdAt ?? null;
        const daysOverdue = daysBetweenUtc(earliestDueDate, today);
        const daysSinceLastContact = lastContactAt ? daysBetweenUtc(lastContactAt, today) : null;
        const priority = calculateCollectionPriority({
          daysOverdue,
          overdueInstallments: loan.schedule.length,
          brokenPromises: loan.paymentPromises.length,
          daysSinceLastContact,
        });

        return {
          loanId: loan.id,
          loanNumber: loan.loanNumber,
          clientId: loan.client.id,
          clientName: `${loan.client.firstName} ${loan.client.lastName}`,
          phone: loan.client.phone,
          balance: Number(loan.balance),
          overdueAmount: loan.schedule.reduce(
            (total, installment) =>
              total + Math.max(0, Number(installment.amount) - Number(installment.paidAmount ?? 0)),
            0,
          ),
          daysOverdue,
          overdueInstallments: loan.schedule.length,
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

  async collectionCenter(scope: PortfolioScope) {
    return cachedRead(`reports:collection-center:${scopeCacheKey(scope)}`, 20_000, () =>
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

    const loanScopeWhere = loanWhereVisible(scope);

    const [activeLoans, investorInvestments] = await Promise.all([
      prisma.loan.findMany({
        where: {
          status: 'ACTIVE',
          balance: { gt: 0 },
          ...(loanScopeWhere ?? {}),
          OR: [
            {
              schedule: {
                some: {
                  status: { notIn: ['PAID', 'CANCELLED'] },
                  dueDate: { lte: relevantDueLimitUtc },
                },
              },
            },
            {
              paymentPromises: {
                some: {
                  status: { in: ['PENDING', 'PARTIAL', 'BROKEN'] },
                },
              },
            },
          ],
        },
        select: {
          id: true,
          loanNumber: true,
          balance: true,
          paymentFreq: true,
          term: true,
          portfolio: { select: { name: true } },
          client: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              phone: true,
              collectionInteractions: {
                select: { createdAt: true, notes: true, result: true },
                orderBy: { createdAt: 'desc' },
                take: 1,
              },
            },
          },
          schedule: {
            where: {
              status: { notIn: ['PAID', 'CANCELLED'] },
            },
            select: {
              id: true,
              dueDate: true,
              amount: true,
              paidAmount: true,
              status: true,
            },
            orderBy: { dueDate: 'asc' },
          },
          paymentPromises: {
            where: {
              status: { in: ['PENDING', 'PARTIAL', 'BROKEN'] },
            },
            select: {
              id: true,
              amount: true,
              fulfilledAmount: true,
              dueDate: true,
              status: true,
            },
            orderBy: { dueDate: 'asc' },
          },
        },
      }),
      scope.isAdmin
        ? prisma.investorInvestment.findMany({
            where: { status: 'ACTIVE', capital: { gt: 0 } },
            select: {
              id: true,
              code: true,
              capital: true,
              rate: true,
              monthlyPayment: true,
              startDate: true,
              investor: { select: { id: true, name: true } },
              movements: {
                select: { type: true, amount: true, movementDate: true },
              },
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

    const scheduleCountMap = new Map<string, { paid: number; total: number }>();
    if (activeLoans.length > 0) {
      const loanIds = activeLoans.map((loan) => loan.id);
      const countRows = await prisma.$queryRaw<
        Array<{ loanId: string; paid: number; total: number }>
      >`
        SELECT
          loan_id AS "loanId",
          COUNT(*) FILTER (WHERE status = 'PAID'::"ScheduleStatus")::int AS paid,
          COUNT(*)::int AS total
        FROM payment_schedule
        WHERE loan_id IN (${Prisma.join(loanIds)})
        GROUP BY loan_id
      `;
      if (Array.isArray(countRows)) {
        for (const row of countRows) {
          scheduleCountMap.set(row.loanId, {
            paid: Number(row.paid ?? 0),
            total: Number(row.total ?? 0),
          });
        }
      }
    }

    for (const loan of activeLoans) {
      const counts = scheduleCountMap.get(loan.id);
      const unpaid = loan.schedule.filter((s) => !['PAID', 'CANCELLED'].includes(s.status));
      const paidInstallments =
        counts !== undefined
          ? counts.paid
          : loan.schedule.filter((s) => s.status === 'PAID').length;
      const totalInstallments =
        counts !== undefined && counts.total > 0 ? counts.total : loan.schedule.length || loan.term;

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
        (s) => startOfUtcDay(s.dueDate) <= todayUtc && daysBetweenUtc(s.dueDate, todayUtc) <= graceDays,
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

      if (activePromise && promiseDateStr && overdueRows.length === 0 && pendingDueRows.length === 0) {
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
          ${scope.isAdmin ? Prisma.empty : Prisma.sql`AND ${loanScopeSql(scope)}`}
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
          ${scope.isAdmin ? Prisma.empty : Prisma.sql`AND ${loanScopeSql(scope, 'l2')}`}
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
        ${scope.isAdmin ? Prisma.empty : Prisma.sql`WHERE ${loanScopeSql(scope)}`}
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
    const isSelf = !scope.isAdmin;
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
        ${scope.isAdmin ? Prisma.empty : Prisma.sql`AND ${loanScopeSql(scope)}`}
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
        ${scope.isAdmin ? Prisma.empty : Prisma.sql`AND ${loanScopeSql(scope)}`}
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
        ${scope.isAdmin ? Prisma.empty : Prisma.sql`AND ${loanScopeSql(scope)}`}
        GROUP BY EXTRACT(ISODOW FROM l.start_date)::int
      ),
      closed_loans AS (
        SELECT EXTRACT(ISODOW FROM end_date)::int AS dow, COUNT(*) AS count
        FROM loans l
        WHERE l.status = 'PAID' AND l.end_date IS NOT NULL
          AND l.end_date >= ${weekStart} AND l.end_date <= ${weekEnd}
        ${scope.isAdmin ? Prisma.empty : Prisma.sql`AND ${loanScopeSql(scope)}`}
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

    const loanScopeWhere = loanWhereVisible(scope);
    const schedules = await prisma.paymentSchedule.findMany({
      where: {
        dueDate: { gte: today, lte: future },
        status: { in: ['PENDING', 'PARTIAL'] },
        ...(loanScopeWhere ? { loan: { is: loanScopeWhere } } : {}),
      },
      select: {
        id: true,
        dueDate: true,
        amount: true,
        paidAmount: true,
        status: true,
        loan: {
          select: {
            id: true,
            client: {
              select: { firstName: true, lastName: true, phone: true },
            },
          },
        },
      },
      orderBy: { dueDate: 'asc' },
    });

    return schedules.map((s) => ({
      id: s.id,
      loanId: s.loan.id,
      phone: s.loan.client.phone,
      clientName: s.loan.client.firstName + ' ' + s.loan.client.lastName,
      dueDate: s.dueDate,
      amount: Math.max(0, Number(s.amount) - Number(s.paidAmount ?? 0)),
      status: s.status,
    }));
  }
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
