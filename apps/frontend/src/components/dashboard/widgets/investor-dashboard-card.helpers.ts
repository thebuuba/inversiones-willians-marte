import type { InvestorItem } from '@inversiones/shared';
import {
  getInvestorPriorityBuckets,
  getScheduledInvestorWithdrawals,
  type InvestorUpcomingRow,
  type ScheduledWithdrawalRow,
} from '../../investors/investors-panel.helpers';

export interface InvestorDashboardSummary {
  activeCount: number;
  pendingCount: number;
  totalCapital: number;
  monthlyObligation: number;
  pendingAmount: number;
  weightedRate: number;
  upcoming: InvestorUpcomingRow[];
  scheduledWithdrawals: ScheduledWithdrawalRow[];
  scheduledWithdrawalsCount: number;
  scheduledWithdrawalsTotal: number;
}

export interface InvestorCoverageMetrics {
  upToDateCount: number;
  upToDatePct: number;
  pendingDisplayCount: number;
}

export function getInvestorCoverageMetrics(
  summary: Pick<InvestorDashboardSummary, 'activeCount' | 'pendingCount'>,
): InvestorCoverageMetrics {
  const active = Math.max(0, summary.activeCount);
  const pending = Math.max(0, summary.pendingCount);
  const upToDateCount = Math.max(0, active - pending);
  const upToDatePct = active > 0 ? Math.round((upToDateCount / active) * 100) : 0;
  return { upToDateCount, upToDatePct, pendingDisplayCount: pending };
}

export function getInvestorDashboardSummary(
  investors: InvestorItem[],
  today = new Date(),
  upcomingLimit = 3,
): InvestorDashboardSummary {
  const activeInvestors = investors.filter((investor) => investor.status === 'ACTIVE');

  const totalCapital = activeInvestors.reduce(
    (sum, investor) => sum + Number(investor.totalCapital ?? investor.capital ?? 0),
    0,
  );

  const monthlyObligation = activeInvestors.reduce(
    (sum, investor) => sum + Number(investor.totalMonthlyReturn ?? investor.monthlyPayment ?? 0),
    0,
  );

  const weightedRate = totalCapital > 0 ? (monthlyObligation / totalCapital) * 100 : 0;

  const { pending, upcoming } = getInvestorPriorityBuckets(investors, today, upcomingLimit);
  const scheduledWithdrawals = getScheduledInvestorWithdrawals(investors, today);
  const scheduledWithdrawalsCount = scheduledWithdrawals.length;
  const scheduledWithdrawalsTotal = scheduledWithdrawals.reduce((sum, row) => sum + row.amount, 0);

  const pendingCount = pending.length;
  const pendingAmount = pending.reduce((sum, row) => sum + row.pendingAmount, 0);

  return {
    activeCount: activeInvestors.length,
    pendingCount,
    totalCapital,
    monthlyObligation,
    pendingAmount,
    weightedRate,
    upcoming,
    scheduledWithdrawals,
    scheduledWithdrawalsCount,
    scheduledWithdrawalsTotal,
  };
}

export function formatInvestorDueCountdown(daysUntilDue: number): string {
  if (daysUntilDue <= 0) {
    return 'Hoy';
  }
  if (daysUntilDue === 1) {
    return 'Mañana';
  }
  return `En ${daysUntilDue} días`;
}

export function formatInvestorShortDate(isoDateOnly: string): string {
  const date = new Date(`${isoDateOnly}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) {
    return isoDateOnly;
  }
  const formatted = new Intl.DateTimeFormat('es-DO', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(date);
  return formatted.replace(/\.$/, '');
}
