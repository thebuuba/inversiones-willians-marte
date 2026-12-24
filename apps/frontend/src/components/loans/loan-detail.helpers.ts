export interface LoanDetailLike {
  principal: number;
  balance: number;
  totalAmount: number;
  term: number;
  payments: Array<{ amount: number }>;
  schedule: Array<{ status: string }>;
}

export interface LoanDetailTotals {
  principal: number;
  balance: number;
  totalPaid: number;
  installment: number;
  progress: number;
  paidInstallments: number;
  totalInstallments: number;
}

export interface OperationalScheduleRow {
  dueDate: string;
  amount: number | string;
  paidAmount?: number | string | null;
  status: string;
}

export interface OperationalPayment {
  amount: number | string;
  paymentDate: string;
  receivedBy?: { name?: string | null } | null;
}

export interface OperationalLateFee {
  amount: number | string;
  paid: boolean;
}

export interface LoanOperationalSummaryLike {
  schedule: OperationalScheduleRow[];
  payments: OperationalPayment[];
  lateFees?: OperationalLateFee[];
}

export const DEFAULT_UPCOMING_WINDOW_DAYS = 3;

export type LoanCollectionStatus = 'A tiempo' | 'Próximo' | 'Pendiente' | 'Atrasado' | 'Vencido';

export interface LoanCollectionStatusLike {
  balance: number | string;
  interestType: string;
  endDate?: string | null;
  schedule?: Array<{ dueDate: string; status: string }>;
}

export interface UpcomingInstallmentLoanLike {
  balance: number | string;
  status?: string;
  schedule?: Array<{
    dueDate: string;
    amount: number | string;
    paidAmount?: number | string | null;
    status: string;
  }>;
}

export interface UpcomingInstallmentInfo {
  dueDate: string;
  amount: number;
  daysUntilDue: number;
}

export interface ClientLoanStatsLike {
  principal: number | string;
  balance: number | string;
  schedule?: Array<{ paidAmount?: number | string | null }>;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function getCalendarDay(value: string | Date) {
  if (typeof value === 'string') {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    if (match) return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }

  const date = new Date(value);
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
}

export function getScheduleDisplayStatus(
  status: string,
  dueDate: string,
  now = new Date(),
  graceDays = 7,
  upcomingWindowDays = DEFAULT_UPCOMING_WINDOW_DAYS,
): string {
  if (status === 'PAID') return 'Pagado';
  if (status === 'CANCELLED') return 'Cancelado';
  if (status === 'PARTIAL') return 'Parcial';

  const daysPastDue = Math.floor((getCalendarDay(now) - getCalendarDay(dueDate)) / DAY_MS);
  if (daysPastDue < 0) {
    return Math.abs(daysPastDue) <= upcomingWindowDays ? 'Próximo' : 'A tiempo';
  }
  if (status === 'OVERDUE' || daysPastDue > graceDays) return 'Atrasado';
  return 'Pendiente';
}

export function getLoanCollectionStatus(
  loan: LoanCollectionStatusLike,
  now = new Date(),
  graceDays = 7,
  upcomingWindowDays = DEFAULT_UPCOMING_WINDOW_DAYS,
): LoanCollectionStatus {
  const today = getCalendarDay(now);
  const isFiniteLoan = loan.interestType !== 'INDEFINITE';

  if (isFiniteLoan && Number(loan.balance) > 0 && loan.endDate && getCalendarDay(loan.endDate) < today) {
    return 'Vencido';
  }

  const oldestUnpaidDueDate = (loan.schedule ?? [])
    .filter((row) => row.status !== 'PAID' && row.status !== 'CANCELLED')
    .map((row) => getCalendarDay(row.dueDate))
    .sort((a, b) => a - b)[0];

  if (oldestUnpaidDueDate == null) return 'A tiempo';
  if (oldestUnpaidDueDate > today) {
    const daysUntilDue = Math.floor((oldestUnpaidDueDate - today) / DAY_MS);
    return daysUntilDue <= upcomingWindowDays ? 'Próximo' : 'A tiempo';
  }

  const daysPastDue = Math.floor((today - oldestUnpaidDueDate) / DAY_MS);
  return daysPastDue <= graceDays ? 'Pendiente' : 'Atrasado';
}

export function getUpcomingInstallmentInfo(
  loan: UpcomingInstallmentLoanLike,
  now = new Date(),
  upcomingWindowDays = DEFAULT_UPCOMING_WINDOW_DAYS,
): UpcomingInstallmentInfo | null {
  if (Number(loan.balance) <= 0) return null;
  if (
    loan.status &&
    ['PAID', 'CANCELLED', 'WRITTEN_OFF', 'RESTRUCTURED', 'OVERDUE'].includes(loan.status)
  ) {
    return null;
  }

  const unpaidRows = (loan.schedule ?? [])
    .filter((row) => row.status !== 'PAID' && row.status !== 'CANCELLED')
    .slice()
    .sort((a, b) => getCalendarDay(a.dueDate) - getCalendarDay(b.dueDate));

  if (unpaidRows.length === 0) return null;
  if (unpaidRows.some((row) => row.status === 'OVERDUE')) return null;

  const earliest = unpaidRows[0];
  const today = getCalendarDay(now);
  const dueDay = getCalendarDay(earliest.dueDate);
  const daysUntilDue = Math.floor((dueDay - today) / DAY_MS);

  if (daysUntilDue < 1 || daysUntilDue > upcomingWindowDays) {
    return null;
  }

  const amount =
    Math.round(
      Math.max(0, Number(earliest.amount) - Number(earliest.paidAmount ?? 0)) * 100,
    ) / 100;

  return {
    dueDate: earliest.dueDate,
    amount,
    daysUntilDue,
  };
}

export function getClientLoanStats(loans: ClientLoanStatsLike[]) {
  const totals = loans.reduce(
    (totals, loan) => ({
      totalLoaned: totals.totalLoaned + Number(loan.principal),
      totalBalance: totals.totalBalance + Number(loan.balance),
      totalPaid:
        totals.totalPaid +
        (loan.schedule ?? []).reduce((sum, row) => sum + Number(row.paidAmount ?? 0), 0),
    }),
    { totalLoaned: 0, totalBalance: 0, totalPaid: 0 },
  );

  return {
    totalLoaned: Math.round(totals.totalLoaned * 100) / 100,
    totalBalance: Math.round(totals.totalBalance * 100) / 100,
    totalPaid: Math.round(totals.totalPaid * 100) / 100,
  };
}

export function clampProgress(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value + 1e-9)));
}

export function getLoanProgress(totalAmount: number, balance: number) {
  if (totalAmount <= 0) return 0;
  return clampProgress(((totalAmount - balance) / totalAmount) * 100);
}

export function getRegularInstallment(totalAmount: number, term: number) {
  if (term <= 0) return 0;
  return Math.round(totalAmount / term);
}

export function getNextInstallmentAmount(
  schedule: Array<{ status: string; amount: number | string }>,
  totalAmount: number,
  term: number,
) {
  const nextInstallment = schedule.find((row) => row.status !== 'PAID');
  return nextInstallment
    ? Number(nextInstallment.amount)
    : getRegularInstallment(totalAmount, term);
}

export function getScheduleRemaining(amount: number, paidAmount = 0) {
  return Math.max(0, amount - (paidAmount ?? 0));
}

export function getLoanDetailTotals(loan: LoanDetailLike): LoanDetailTotals {
  return {
    principal: loan.principal,
    balance: loan.balance,
    totalPaid: loan.payments.reduce((sum, payment) => sum + payment.amount, 0),
    installment: getRegularInstallment(loan.totalAmount, loan.term),
    progress: getLoanProgress(loan.totalAmount, loan.balance),
    paidInstallments: loan.schedule.filter((row) => row.status === 'PAID').length,
    totalInstallments: loan.schedule.length,
  };
}

export function getLoanOperationalSummary(loan: LoanOperationalSummaryLike, now = new Date()) {
  const today = getCalendarDay(now);
  const unpaidSchedules = loan.schedule
    .filter((row) => row.status !== 'PAID')
    .sort((a, b) => getCalendarDay(a.dueDate) - getCalendarDay(b.dueDate));
  const nextSchedule = unpaidSchedules[0] ?? null;
  const lastPayment =
    [...loan.payments].sort(
      (a, b) => new Date(b.paymentDate).getTime() - new Date(a.paymentDate).getTime(),
    )[0] ?? null;

  return {
    pendingInstallments: unpaidSchedules.length,
    overdueInstallments: unpaidSchedules.filter((row) => getCalendarDay(row.dueDate) <= today)
      .length,
    unpaidLateFees: (loan.lateFees ?? [])
      .filter((fee) => !fee.paid)
      .reduce((sum, fee) => sum + Number(fee.amount), 0),
    nextSchedule,
    nextSchedulePending: nextSchedule
      ? getScheduleRemaining(Number(nextSchedule.amount), Number(nextSchedule.paidAmount ?? 0))
      : 0,
    lastPayment,
  };
}
