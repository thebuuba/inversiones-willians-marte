export type LoanCollectionStatus = 'CURRENT' | 'UPCOMING' | 'PENDING' | 'LATE' | 'EXPIRED';

export type ClientCollectionStatus = LoanCollectionStatus | 'PAID' | 'NO_LOANS';

export interface ClientLoanStatusBreakdown {
  expired: number;
  late: number;
  pending: number;
  upcoming: number;
  current: number;
}

export const DEFAULT_UPCOMING_WINDOW_DAYS = 3;

type LoanForCollectionStatus = {
  balance: unknown;
  interestType: string;
  endDate?: Date | null;
  schedule?: Array<{ dueDate: Date; status: string }>;
};

const DAY_MS = 86_400_000;

function calendarDay(date: Date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
}

export function isPastGracePeriod(dueDate: Date, graceDays: number, now = new Date()) {
  return Math.floor((calendarDay(now) - calendarDay(dueDate)) / DAY_MS) > graceDays;
}

export function getLoanCollectionStatus(
  loan: LoanForCollectionStatus,
  graceDays: number,
  now = new Date(),
  upcomingWindowDays = DEFAULT_UPCOMING_WINDOW_DAYS,
): LoanCollectionStatus {
  const today = calendarDay(now);
  if (
    loan.interestType !== 'INDEFINITE' &&
    Number(loan.balance) > 0 &&
    loan.endDate &&
    calendarDay(loan.endDate) < today
  ) {
    return 'EXPIRED';
  }

  const oldestUnpaid = (loan.schedule ?? [])
    .filter((row) => row.status !== 'PAID' && row.status !== 'CANCELLED')
    .map((row) => row.dueDate)
    .sort((left, right) => calendarDay(left) - calendarDay(right))[0];

  if (oldestUnpaid == null) return 'CURRENT';
  const daysUntilDue = Math.floor((calendarDay(oldestUnpaid) - today) / DAY_MS);
  if (daysUntilDue > upcomingWindowDays) return 'CURRENT';
  if (daysUntilDue >= 1) return 'UPCOMING';
  return isPastGracePeriod(oldestUnpaid, graceDays, now) ? 'LATE' : 'PENDING';
}

export function summarizeClientLoanStatuses(
  openLoans: Array<LoanForCollectionStatus & { status?: string }>,
  totalLoans: number,
  graceDays: number,
  today = new Date(),
) {
  const utcDay = (date: Date) =>
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const todayDay = utcDay(today);
  const loanStatusBreakdown: ClientLoanStatusBreakdown = {
    expired: 0,
    late: 0,
    pending: 0,
    upcoming: 0,
    current: 0,
  };
  const buckets: Record<LoanCollectionStatus, keyof ClientLoanStatusBreakdown> = {
    EXPIRED: 'expired',
    LATE: 'late',
    PENDING: 'pending',
    UPCOMING: 'upcoming',
    CURRENT: 'current',
  };
  const loans = openLoans.map((loan) => {
    const schedule = (loan.schedule ?? []).filter(
      (row) => row.dueDate instanceof Date && !Number.isNaN(row.dueDate.getTime()),
    );
    const raw = getLoanCollectionStatus({ ...loan, schedule }, graceDays, today);
    const status: LoanCollectionStatus =
      raw === 'EXPIRED' ? 'EXPIRED' : raw === 'LATE' || loan.status === 'OVERDUE' ? 'LATE' : raw;
    loanStatusBreakdown[buckets[status]]++;

    const oldestUnpaidDay = schedule
      .filter((row) => row.status !== 'PAID' && row.status !== 'CANCELLED')
      .reduce((oldest, row) => Math.min(oldest, utcDay(row.dueDate)), Infinity);
    let daysOverdue = Number.isFinite(oldestUnpaidDay)
      ? Math.max(0, (todayDay - oldestUnpaidDay) / DAY_MS)
      : 0;
    if (status === 'EXPIRED' && daysOverdue === 0 && loan.endDate) {
      const endDay = utcDay(loan.endDate);
      if (Number.isFinite(endDay)) daysOverdue = Math.max(0, (todayDay - endDay) / DAY_MS);
    }
    return { status, daysOverdue };
  });

  const collectionStatus: ClientCollectionStatus =
    totalLoans === 0
      ? 'NO_LOANS'
      : openLoans.length === 0
        ? 'PAID'
        : loanStatusBreakdown.expired > 0
          ? 'EXPIRED'
          : loanStatusBreakdown.late > 0
            ? 'LATE'
            : loanStatusBreakdown.pending > 0
              ? 'PENDING'
              : loanStatusBreakdown.upcoming > 0
                ? 'UPCOMING'
                : 'CURRENT';
  const loanStatus =
    collectionStatus === 'EXPIRED' || collectionStatus === 'LATE'
      ? 'OVERDUE'
      : collectionStatus === 'PENDING'
        ? 'CURRENT'
        : collectionStatus;
  const maxDays = (statuses: LoanCollectionStatus[]) =>
    loans.reduce(
      (max, loan) => (statuses.includes(loan.status) ? Math.max(max, loan.daysOverdue) : max),
      0,
    );
  const daysOverdue =
    loanStatusBreakdown.expired > 0
      ? maxDays(['EXPIRED']) || maxDays(['EXPIRED', 'LATE'])
      : loanStatusBreakdown.late > 0
        ? maxDays(['LATE'])
        : loans.reduce((max, loan) => Math.max(max, loan.daysOverdue), 0);
  const overdueOpenCount = loanStatusBreakdown.expired + loanStatusBreakdown.late;
  return {
    collectionStatus,
    loanStatus,
    loanStatusBreakdown,
    daysOverdue,
    overdueOpenCount,
    isOverdue: overdueOpenCount > 0,
  };
}
