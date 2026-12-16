import type {
  InvestorInvestmentDetail,
  InvestorInvestmentSummary,
  InvestorItem,
  InvestorPaymentItem,
} from '@inversiones/shared';
import { formatPaymentPeriods } from './payment-period-label';

export interface ReceiptPendingPeriod {
  key: string;
  label: string;
  balance: number;
  isPartial: boolean;
}

export interface ReceiptPendingSummary {
  periods: ReceiptPendingPeriod[];
  pendingCount: number;
  totalPendingAmount: number;
}

export function resolveInvestorReceiptCapital(
  investment?: InvestorInvestmentSummary | null,
  investor?: InvestorItem | null,
): number | null {
  if (investment?.capital !== undefined && investment.capital !== null) {
    const capital = Number(investment.capital);
    if (Number.isFinite(capital) && capital >= 0) return capital;
  }
  const fallback = investor?.totalCapital ?? investor?.capital;
  if (fallback === undefined || fallback === null) return null;
  const capital = Number(fallback);
  return Number.isFinite(capital) && capital >= 0 ? capital : null;
}

export function resolveReceiptPendingSummary(
  investment:
    | (InvestorInvestmentSummary & Partial<Pick<InvestorInvestmentDetail, 'payments'>>)
    | null
    | undefined,
  payment: InvestorPaymentItem,
  newlyCreated = false,
): ReceiptPendingSummary | null {
  if (!investment) return null;
  const paymentAlreadyReflected = Boolean(
    investment.payments?.some((entry) => entry.id === payment.id),
  );
  const subtractPayment = newlyCreated && !paymentAlreadyReflected;
  const allocations = new Map<string, number>();
  if (subtractPayment) {
    for (const allocation of payment.allocations?.length ? payment.allocations : [payment]) {
      const key = `${allocation.periodYear}-${allocation.periodMonth}`;
      allocations.set(key, (allocations.get(key) ?? 0) + Number(allocation.amount));
    }
  }

  if (Array.isArray(investment.pendingPeriods)) {
    const periods = investment.pendingPeriods
      .map((period) => {
        const key = `${period.periodYear}-${period.periodMonth}`;
        const remaining = Math.max(0, Number(period.balance)) - (allocations.get(key) ?? 0);
        return { period, key, remaining: Math.round(remaining * 100) / 100 };
      })
      .filter(({ remaining }) => remaining > 0.005)
      .sort(
        (a, b) =>
          a.period.periodYear - b.period.periodYear || a.period.periodMonth - b.period.periodMonth,
      )
      .map(({ period, key, remaining }) => ({
        key,
        label: formatPaymentPeriods({ periodMonth: period.periodMonth, periodYear: period.periodYear }),
        balance: remaining,
        isPartial: remaining < Number(period.amount) - 0.005,
      }));
    const totalPendingAmount = Math.round(periods.reduce((sum, p) => sum + p.balance, 0) * 100) / 100;
    return { periods, pendingCount: periods.length, totalPendingAmount };
  }

  const rawPending =
    Math.max(0, Number(investment.pendingAmount ?? 0)) -
    (subtractPayment ? Number(payment.amount) : 0);
  const totalPendingAmount = Math.round(Math.max(0, rawPending) * 100) / 100;
  const pendingCount =
    totalPendingAmount > 0 ? Math.max(1, Number(investment.pendingMonths ?? 0)) : 0;
  return { periods: [], pendingCount, totalPendingAmount };
}
