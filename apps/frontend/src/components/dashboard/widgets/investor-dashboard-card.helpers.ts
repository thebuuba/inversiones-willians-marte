import type { InvestorItem } from '@inversiones/shared';
import {
  getInvestorPriorityBuckets,
  getScheduledInvestorWithdrawals,
  type InvestorPendingRow,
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
  pending: InvestorPendingRow[];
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

export interface FeaturedInvestorDashboardRow {
  kind: 'pending' | 'upcoming';
  investorId: string;
  name: string;
  amount: number;
  subtitle: string;
  badgeLabel: 'Atrasado' | 'Pendiente' | 'Próximo';
}

export function getFeaturedInvestorsForDashboard(
  summary: Pick<InvestorDashboardSummary, 'pending' | 'upcoming'>,
  maxRows = 2,
): FeaturedInvestorDashboardRow[] {
  const limit = Math.max(0, Math.trunc(maxRows));
  const featured: FeaturedInvestorDashboardRow[] = summary.pending.slice(0, limit).map((row) => ({
    kind: 'pending',
    investorId: row.investor.id,
    name: row.investor.name,
    amount: row.pendingAmount,
    subtitle:
      row.pendingMonths > 0
        ? `${row.pendingMonths} ${row.pendingMonths === 1 ? 'mes pendiente' : 'meses pendientes'}`
        : 'Interés pendiente',
    badgeLabel: row.pendingMonths > 1 ? 'Atrasado' : 'Pendiente',
  }));
  const includedIds = new Set(featured.map((row) => row.investorId));

  for (const row of summary.upcoming) {
    if (featured.length >= limit) break;
    if (includedIds.has(row.investor.id)) continue;

    featured.push({
      kind: 'upcoming',
      investorId: row.investor.id,
      name: row.investor.name,
      amount: row.monthlyReturn,
      subtitle: `${formatInvestorShortDate(row.nextDueDate)} · ${formatInvestorDueCountdown(row.daysUntilDue)}`,
      badgeLabel: 'Próximo',
    });
    includedIds.add(row.investor.id);
  }

  return featured;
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
    pending,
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
