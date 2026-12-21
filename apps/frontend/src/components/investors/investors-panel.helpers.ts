import { formatDop } from '../../lib/currency.ts';
import type { InvestorItem } from '@inversiones/shared';

export function formatInvestorCurrency(value: number | string): string {
  return formatDop(value);
}

export function getInvestedCapital(
  investors: Pick<InvestorItem, 'capital' | 'totalCapital' | 'investments'>[],
): number {
  return investors.reduce((sum, investor) => {
    if (investor.investments && investor.investments.length > 0) {
      return sum + investor.investments.reduce((total, investment) => total + Number(investment.capital), 0);
    }
    return sum + Number(investor.totalCapital ?? investor.capital);
  }, 0);
}

export function getInvestorOverview(
  investors: Pick<
    InvestorItem,
    'capital' | 'monthlyPayment' | 'totalCapital' | 'totalMonthlyReturn' | 'yearGainsPaid'
  >[],
) {
  const capital = investors.reduce(
    (sum, investor) => sum + Number(investor.totalCapital ?? investor.capital),
    0,
  );
  const monthlyReturn = investors.reduce(
    (sum, investor) => sum + Number(investor.totalMonthlyReturn ?? investor.monthlyPayment),
    0,
  );
  return {
    capital,
    rate: capital > 0 ? (monthlyReturn / capital) * 100 : 0,
    yearGains: investors.some((investor) => investor.yearGainsPaid === undefined)
      ? null
      : investors.reduce((sum, investor) => sum + Number(investor.yearGainsPaid), 0),
  };
}

export interface InvestorPendingRow {
  investor: InvestorItem;
  capital: number;
  monthlyReturn: number;
  pendingAmount: number;
  pendingMonths: number;
}

export interface InvestorUpcomingRow {
  investor: InvestorItem;
  capital: number;
  monthlyReturn: number;
  nextDueDate: string;
  daysUntilDue: number;
  pendingMonths: number;
}

const DAY_IN_MS = 86_400_000;

function parseDateOnly(value: string | undefined): Date | null {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return null;
    }
    return date;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return new Date(
    Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()),
  );
}

function toDateOnlyKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function createClampedMonthDate(year: number, month: number, day: number): Date {
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(day, lastDay)));
}

function getNextMonthlyAnniversary(startDate: Date, todayUtc: Date): Date {
  const anchorDay = startDate.getUTCDate();
  let year = todayUtc.getUTCFullYear();
  let month = todayUtc.getUTCMonth();
  if (startDate.getTime() > todayUtc.getTime()) {
    year = startDate.getUTCFullYear();
    month = startDate.getUTCMonth();
  }
  let candidate = createClampedMonthDate(year, month, anchorDay);
  if (candidate.getTime() < todayUtc.getTime() && startDate.getTime() <= todayUtc.getTime()) {
    month += 1;
    if (month > 11) {
      month = 0;
      year += 1;
    }
    candidate = createClampedMonthDate(year, month, anchorDay);
  }
  return candidate;
}

export function getInvestorPriorityBuckets(
  investors: InvestorItem[],
  today = new Date(),
  upcomingLimit = 3,
): {
  pending: InvestorPendingRow[];
  upcoming: InvestorUpcomingRow[];
} {
  const todayKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santo_Domingo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(today);
  const todayUtc =
    parseDateOnly(todayKey) ??
    new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));

  const pending: InvestorPendingRow[] = [];
  const upcomingPool: InvestorUpcomingRow[] = [];

  for (const investor of investors) {
    if (investor.status !== 'ACTIVE') {
      continue;
    }
    const activeInvestments = (investor.investments ?? []).filter(
      (investment) => investment.status === 'ACTIVE',
    );
    const capital = Number(investor.totalCapital ?? investor.capital ?? 0);
    const monthlyReturn = Number(investor.totalMonthlyReturn ?? investor.monthlyPayment ?? 0);
    const pendingAmount = activeInvestments.reduce(
      (sum, investment) => sum + Number(investment.pendingAmount ?? 0),
      0,
    );
    const pendingMonths = activeInvestments.reduce(
      (sum, investment) => sum + Number(investment.pendingMonths ?? 0),
      0,
    );

    if (pendingAmount > 0 || pendingMonths > 0) {
      pending.push({ investor, capital, monthlyReturn, pendingAmount, pendingMonths });
    }

    if (capital <= 0) {
      continue;
    }

    let nearestDue: Date | null = null;
    for (const investment of activeInvestments) {
      const nextDue = parseDateOnly(investment.nextDueDate);
      let candidate: Date | null = null;
      if (nextDue && nextDue.getTime() >= todayUtc.getTime()) {
        candidate = nextDue;
      } else {
        const start = parseDateOnly(investment.startDate) ?? parseDateOnly(investor.startDate);
        if (start) {
          candidate = getNextMonthlyAnniversary(start, todayUtc);
        }
      }
      if (candidate && (!nearestDue || candidate.getTime() < nearestDue.getTime())) {
        nearestDue = candidate;
      }
    }

    if (!nearestDue) {
      continue;
    }

    upcomingPool.push({
      investor,
      capital,
      monthlyReturn,
      nextDueDate: toDateOnlyKey(nearestDue),
      daysUntilDue: Math.max(0, Math.round((nearestDue.getTime() - todayUtc.getTime()) / DAY_IN_MS)),
      pendingMonths,
    });
  }

  pending.sort(
    (a, b) =>
      b.pendingMonths - a.pendingMonths ||
      b.pendingAmount - a.pendingAmount ||
      b.capital - a.capital,
  );

  const byUpcoming = (a: InvestorUpcomingRow, b: InvestorUpcomingRow) =>
    a.daysUntilDue - b.daysUntilDue ||
    b.monthlyReturn - a.monthlyReturn ||
    a.investor.id.localeCompare(b.investor.id);

  const onTime = upcomingPool
    .filter((row) => row.pendingMonths === 0)
    .sort(byUpcoming);
  const remaining = upcomingPool
    .filter((row) => row.pendingMonths > 0)
    .sort(byUpcoming);
  const limit = Math.max(0, Math.trunc(upcomingLimit));

  return {
    pending,
    upcoming: [...onTime, ...remaining].slice(0, limit),
  };
}

export interface ScheduledWithdrawalTiming {
  dateKey: string;
  shortDateLabel: string;
  daysUntil: number;
  countdownLabel: string;
  urgency: 'overdue' | 'today' | 'soon' | 'upcoming';
}

export interface ScheduledWithdrawalRow {
  investor: InvestorItem;
  investmentId: string;
  investmentCode: string;
  capital: number;
  amount: number;
  isFullWithdrawal: boolean;
  notes: string | null;
  timing: ScheduledWithdrawalTiming;
}

export function getScheduledWithdrawalTiming(
  scheduledDate: string | Date,
  today = new Date(),
): ScheduledWithdrawalTiming | null {
  const iso =
    scheduledDate instanceof Date ? scheduledDate.toISOString() : String(scheduledDate);
  const parsed = parseDateOnly(iso);
  if (!parsed) return null;

  const todayKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santo_Domingo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(today);
  const todayUtc =
    parseDateOnly(todayKey) ??
    new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));

  const daysUntil = Math.round((parsed.getTime() - todayUtc.getTime()) / DAY_IN_MS);
  const dateKey = toDateOnlyKey(parsed);
  const shortDateLabel = new Intl.DateTimeFormat('es-DO', {
    day: 'numeric',
    month: 'short',
    year: parsed.getUTCFullYear() !== todayUtc.getUTCFullYear() ? 'numeric' : undefined,
    timeZone: 'UTC',
  })
    .format(parsed)
    .replace(/\.$/, '');

  let urgency: ScheduledWithdrawalTiming['urgency'] = 'upcoming';
  let countdownLabel = `En ${daysUntil} días`;
  if (daysUntil < 0) {
    urgency = 'overdue';
    const late = Math.abs(daysUntil);
    countdownLabel = `Atrasado ${late} ${late === 1 ? 'día' : 'días'}`;
  } else if (daysUntil === 0) {
    urgency = 'today';
    countdownLabel = 'Entrega hoy';
  } else if (daysUntil === 1) {
    urgency = 'soon';
    countdownLabel = 'Mañana';
  } else if (daysUntil <= 7) {
    urgency = 'soon';
    countdownLabel = `En ${daysUntil} días`;
  }

  return {
    dateKey,
    shortDateLabel,
    daysUntil,
    countdownLabel,
    urgency,
  };
}

export function getScheduledInvestorWithdrawals(
  investors: InvestorItem[],
  today = new Date(),
): ScheduledWithdrawalRow[] {
  const rows: ScheduledWithdrawalRow[] = [];

  for (const investor of investors) {
    if (investor.status !== 'ACTIVE') continue;
    for (const investment of investor.investments ?? []) {
      if (investment.status !== 'ACTIVE' || !investment.scheduledWithdrawalDate) continue;
      const timing = getScheduledWithdrawalTiming(investment.scheduledWithdrawalDate, today);
      if (!timing) continue;
      const capital = Number(investment.capital ?? 0);
      const amount = Number(investment.scheduledWithdrawalAmount ?? capital);
      if (!Number.isFinite(amount) || amount <= 0) continue;
      rows.push({
        investor,
        investmentId: investment.id,
        investmentCode: investment.code,
        capital,
        amount,
        isFullWithdrawal: Math.round(amount * 100) >= Math.round(capital * 100),
        notes: investment.scheduledWithdrawalNotes ?? null,
        timing,
      });
    }
  }

  return rows.sort(
    (a, b) =>
      a.timing.daysUntil - b.timing.daysUntil ||
      b.amount - a.amount ||
      a.investor.name.localeCompare(b.investor.name, 'es'),
  );
}
