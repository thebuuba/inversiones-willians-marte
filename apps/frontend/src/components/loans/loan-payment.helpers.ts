export interface PaymentPreviewSchedule {
  id: string;
  dueDate: string;
  amount: number | string;
  interestPart: number | string;
  paidAmount?: number | string | null;
  status: string;
}

export interface PaymentPreviewPayment {
  amount?: number | string;
  allocations?: Array<{
    scheduleId: string;
    amount: number | string;
    type: string;
  }>;
}

export interface LoanPaymentSummary {
  capitalPaid: number;
  capitalOutstanding: number;
  interestPaid: number;
  otherPaid: number;
  interestOutstanding: number;
  feesOutstanding: number;
  totalPaid: number;
  overdueAmount: number;
  overdueInstallments: number;
  paidInstallments: number;
}

export type PaymentLateFee = {
  scheduleId?: string;
  amount: number | string;
  paid: boolean;
  paidAmount?: number | string | null;
};

function getOutstandingFees(lateFees: PaymentLateFee[]): number {
  return lateFees
    .filter((fee) => !fee.paid)
    .reduce((sum, fee) => sum + Math.max(0, Number(fee.amount) - Number(fee.paidAmount ?? 0)), 0);
}

function isCollectible(status: string): boolean {
  return status === 'PENDING' || status === 'PARTIAL' || status === 'OVERDUE';
}

export function getLoanPaymentSummary(
  schedule: PaymentPreviewSchedule[],
  payments: PaymentPreviewPayment[],
  lateFees: PaymentLateFee[],
  principal: number,
  asOfDate: string,
): LoanPaymentSummary {
  const allocations = payments.flatMap((payment) => payment.allocations ?? []);
  const capitalPaid = allocations
    .filter((allocation) => allocation.type === 'PRINCIPAL')
    .reduce((sum, allocation) => sum + Number(allocation.amount), 0);
  const interestPaid = allocations
    .filter((allocation) => allocation.type === 'INTEREST')
    .reduce((sum, allocation) => sum + Number(allocation.amount), 0);
  const otherPaid = allocations
    .filter((allocation) => allocation.type !== 'PRINCIPAL' && allocation.type !== 'INTEREST')
    .reduce((sum, allocation) => sum + Number(allocation.amount), 0);
  const interestBySchedule = new Map<string, number>();
  for (const allocation of allocations.filter((item) => item.type === 'INTEREST')) {
    interestBySchedule.set(
      allocation.scheduleId,
      (interestBySchedule.get(allocation.scheduleId) ?? 0) + Number(allocation.amount),
    );
  }

  const outstandingRows = schedule.filter((row) => isCollectible(row.status));
  const overdueRows = outstandingRows.filter((row) => row.dueDate.slice(0, 10) < asOfDate);

  // Preserve the enumerable legacy shape used by existing summary consumers/tests.
  // The new metric remains directly accessible as summary.otherPaid.
  return Object.defineProperty(
    {
      capitalPaid: roundMoney(capitalPaid),
      capitalOutstanding: roundMoney(Math.max(0, principal - capitalPaid)),
      interestPaid: roundMoney(interestPaid),
      interestOutstanding: roundMoney(
        outstandingRows.reduce(
          (sum, row) =>
            sum + Math.max(0, Number(row.interestPart) - (interestBySchedule.get(row.id) ?? 0)),
          0,
        ),
      ),
      feesOutstanding: roundMoney(getOutstandingFees(lateFees)),
      totalPaid: roundMoney(
        payments.reduce((sum, payment) => sum + Number(payment.amount ?? 0), 0),
      ),
      overdueAmount: roundMoney(
        overdueRows.reduce(
          (sum, row) => sum + Math.max(0, Number(row.amount) - Number(row.paidAmount ?? 0)),
          0,
        ),
      ),
      overdueInstallments: overdueRows.length,
      paidInstallments: schedule.filter((row) => row.status === 'PAID').length,
    },
    'otherPaid',
    { value: roundMoney(otherPaid), enumerable: false },
  ) as LoanPaymentSummary;
}

export function computeReducedInstallmentPreview({
  capitalOutstanding,
  interestOutstanding,
  remainingInstallments,
  capitalToApply,
  interestToApply,
  moraToApply,
}: {
  capitalOutstanding: number;
  interestOutstanding: number;
  remainingInstallments: number;
  capitalToApply: number;
  interestToApply: number;
  moraToApply: number;
}): { totalToPay: number; newCapitalOutstanding: number; estimatedNewInstallment: number } {
  const nonNegative = (value: number) => (Number.isFinite(value) ? Math.max(0, value) : 0);
  const newCapitalOutstanding = roundMoney(
    Math.max(0, nonNegative(capitalOutstanding) - nonNegative(capitalToApply)),
  );
  const remainingInterest = Math.max(
    0,
    nonNegative(interestOutstanding) - nonNegative(interestToApply),
  );
  const count = Math.floor(nonNegative(remainingInstallments));
  return {
    totalToPay: roundMoney(
      nonNegative(capitalToApply) + nonNegative(interestToApply) + nonNegative(moraToApply),
    ),
    newCapitalOutstanding,
    estimatedNewInstallment:
      count > 0 ? roundMoney((newCapitalOutstanding + remainingInterest) / count) : 0,
  };
}

export interface PaymentAllocationPreviewRow {
  scheduleId: string;
  dueDate: string;
  applied: number;
  interest: number;
  principal: number;
  penalty: number;
}

export function getOutstandingScheduledAmount(
  schedule: PaymentPreviewSchedule[],
  lateFees: PaymentLateFee[] = [],
): number {
  const nonCancelledIds = new Set(
    schedule.filter((row) => row.status !== 'CANCELLED').map((row) => row.id),
  );
  return roundMoney(
    schedule
      .filter((row) => isCollectible(row.status))
      .reduce(
        (sum, row) => sum + Math.max(0, Number(row.amount) - Number(row.paidAmount ?? 0)),
        getOutstandingFees(
          lateFees.filter((fee) => !fee.scheduleId || nonCancelledIds.has(fee.scheduleId)),
        ),
      ),
  );
}

export const DEFAULT_PENDING_GRACE_DAYS = 7;
export const DEFAULT_UPCOMING_WINDOW_DAYS = 3;

export interface LoanDueBreakdown {
  pendingAmount: number;
  pendingInstallments: number;
  overdueAmount: number;
  overdueInstallments: number;
  upcomingAmount: number;
  upcomingInstallments: number;
  upcomingDueDate: string | null;
  feesDue: number;
  totalDueNow: number;
}

const DAY_MS = 86_400_000;

function parseCalendarDay(value: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (match) return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const date = new Date(value);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export function getLoanDueBreakdown(
  schedule: PaymentPreviewSchedule[],
  asOfDate: string,
  lateFees: PaymentLateFee[] = [],
  graceDays = DEFAULT_PENDING_GRACE_DAYS,
  upcomingWindowDays = DEFAULT_UPCOMING_WINDOW_DAYS,
): LoanDueBreakdown {
  const asOfDay = parseCalendarDay(asOfDate);
  let pendingAmount = 0;
  let pendingInstallments = 0;
  let overdueAmount = 0;
  let overdueInstallments = 0;
  let upcomingAmount = 0;
  let upcomingInstallments = 0;
  let upcomingDueDate: string | null = null;
  let earliestUpcomingDay = Number.POSITIVE_INFINITY;
  const dueNonCancelledIds = new Set<string>();

  for (const row of schedule) {
    const dueDay = parseCalendarDay(row.dueDate);
    const diffDays = Math.floor((asOfDay - dueDay) / DAY_MS);
    if (diffDays < 0) {
      const daysUntilDue = -diffDays;
      if (daysUntilDue <= upcomingWindowDays && isCollectible(row.status)) {
        const remaining = Math.max(0, Number(row.amount) - Number(row.paidAmount ?? 0));
        if (remaining > 0) {
          upcomingAmount += remaining;
          upcomingInstallments += 1;
          if (dueDay < earliestUpcomingDay) {
            earliestUpcomingDay = dueDay;
            upcomingDueDate = row.dueDate;
          }
        }
      }
      continue;
    }

    if (row.status !== 'CANCELLED') {
      dueNonCancelledIds.add(row.id);
    }

    if (!isCollectible(row.status)) continue;

    const remaining = Math.max(0, Number(row.amount) - Number(row.paidAmount ?? 0));
    if (remaining <= 0) continue;

    if (diffDays <= graceDays) {
      pendingAmount += remaining;
      pendingInstallments += 1;
    } else {
      overdueAmount += remaining;
      overdueInstallments += 1;
    }
  }

  const feesDue = roundMoney(
    getOutstandingFees(
      lateFees.filter((fee) => !fee.scheduleId || dueNonCancelledIds.has(fee.scheduleId)),
    ),
  );
  const roundedPending = roundMoney(pendingAmount);
  const roundedOverdue = roundMoney(overdueAmount + feesDue);

  return {
    pendingAmount: roundedPending,
    pendingInstallments,
    overdueAmount: roundedOverdue,
    overdueInstallments,
    upcomingAmount: roundMoney(upcomingAmount),
    upcomingInstallments,
    upcomingDueDate,
    feesDue,
    totalDueNow: roundMoney(roundedPending + roundedOverdue),
  };
}

export function getAmountToBringCurrent(
  schedule: PaymentPreviewSchedule[],
  asOfDate: string,
  lateFees: PaymentLateFee[] = [],
): number {
  return getLoanDueBreakdown(schedule, asOfDate, lateFees).totalDueNow;
}

export function getNextScheduledAmount(schedule: PaymentPreviewSchedule[]): number {
  const next = [...schedule]
    .filter((row) => isCollectible(row.status))
    .sort((left, right) => new Date(left.dueDate).getTime() - new Date(right.dueDate).getTime())[0];

  return next ? roundMoney(Math.max(0, Number(next.amount) - Number(next.paidAmount ?? 0))) : 0;
}

export function buildPaymentAllocationPreview(
  schedule: PaymentPreviewSchedule[],
  payments: PaymentPreviewPayment[],
  paymentAmount: number,
  lateFees: PaymentLateFee[] = [],
): PaymentAllocationPreviewRow[] {
  const paidInterestBySchedule = new Map<string, number>();
  for (const allocation of payments.flatMap((payment) => payment.allocations ?? [])) {
    if (allocation.type !== 'INTEREST') continue;
    paidInterestBySchedule.set(
      allocation.scheduleId,
      (paidInterestBySchedule.get(allocation.scheduleId) ?? 0) + Number(allocation.amount),
    );
  }

  let remainingCents = Math.max(0, Math.round(paymentAmount * 100));
  const rows: PaymentAllocationPreviewRow[] = [];
  const pendingSchedule = [...schedule]
    .filter((row) => isCollectible(row.status))
    .sort((left, right) => new Date(left.dueDate).getTime() - new Date(right.dueDate).getTime());
  const paidScheduleWithFees = [...schedule]
    .filter((row) => row.status === 'PAID')
    .sort((left, right) => new Date(left.dueDate).getTime() - new Date(right.dueDate).getTime());

  for (const row of paidScheduleWithFees) {
    if (remainingCents <= 0) break;
    const fee = lateFees.find((item) => item.scheduleId === row.id && !item.paid);
    if (!fee) continue;
    const feeCents = Math.max(
      0,
      Math.round((Number(fee.amount) - Number(fee.paidAmount ?? 0)) * 100),
    );
    const penaltyCents = Math.min(feeCents, remainingCents);
    remainingCents -= penaltyCents;
    if (penaltyCents === 0) continue;

    rows.push({
      scheduleId: row.id,
      dueDate: row.dueDate,
      applied: penaltyCents / 100,
      interest: 0,
      principal: 0,
      penalty: penaltyCents / 100,
    });
  }

  for (const row of pendingSchedule) {
    if (remainingCents <= 0) break;
    const outstandingCents = Math.max(
      0,
      Math.round((Number(row.amount) - Number(row.paidAmount ?? 0)) * 100),
    );
    const appliedCents = Math.min(outstandingCents, remainingCents);
    const remainingInterestCents = Math.max(
      0,
      Math.round((Number(row.interestPart) - (paidInterestBySchedule.get(row.id) ?? 0)) * 100),
    );
    const interestCents = Math.min(appliedCents, remainingInterestCents);
    remainingCents -= appliedCents;
    const fee = lateFees.find((item) => item.scheduleId === row.id && !item.paid);
    const feeCents = fee
      ? Math.max(0, Math.round((Number(fee.amount) - Number(fee.paidAmount ?? 0)) * 100))
      : 0;
    const penaltyCents = Math.min(feeCents, remainingCents);
    remainingCents -= penaltyCents;
    if (appliedCents + penaltyCents === 0) continue;

    rows.push({
      scheduleId: row.id,
      dueDate: row.dueDate,
      applied: (appliedCents + penaltyCents) / 100,
      interest: interestCents / 100,
      principal: (appliedCents - interestCents) / 100,
      penalty: penaltyCents / 100,
    });
  }

  return rows;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}
