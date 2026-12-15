export interface PendingInterestPeriodInput {
  periodMonth: number;
  periodYear: number;
  balance: number;
}

export interface SimulatedPeriodAllocation {
  periodMonth: number;
  periodYear: number;
  periodBalance: number;
  appliedAmount: number;
  remainingAfter: number;
  status: 'FULL' | 'PARTIAL' | 'UNTOUCHED';
}

export interface InvestorPaymentAllocationPreview {
  appliedTotal: number;
  remainingPending: number;
  coveredFullCount: number;
  coveredPartialCount: number;
  items: SimulatedPeriodAllocation[];
}

export function simulateInvestorPaymentAllocation(
  pendingPeriods: PendingInterestPeriodInput[],
  rawAmount: number,
): InvestorPaymentAllocationPreview {
  const safeAmountCents =
    Number.isFinite(rawAmount) && rawAmount > 0 ? Math.round(rawAmount * 100) : 0;

  const sorted = [...pendingPeriods].sort(
    (a, b) => a.periodYear - b.periodYear || a.periodMonth - b.periodMonth,
  );

  let remainingCents = safeAmountCents;
  let appliedTotalCents = 0;
  let remainingPendingCents = 0;
  let coveredFullCount = 0;
  let coveredPartialCount = 0;

  const items: SimulatedPeriodAllocation[] = sorted.map((period) => {
    const balanceCents = Math.max(0, Math.round(Number(period.balance || 0) * 100));
    const appliedCents = Math.min(remainingCents, balanceCents);
    const leftCents = balanceCents - appliedCents;
    remainingCents -= appliedCents;
    appliedTotalCents += appliedCents;
    remainingPendingCents += leftCents;

    let status: SimulatedPeriodAllocation['status'] = 'UNTOUCHED';
    if (balanceCents > 0 && leftCents === 0) {
      status = 'FULL';
      coveredFullCount += 1;
    } else if (appliedCents > 0) {
      status = 'PARTIAL';
      coveredPartialCount += 1;
    }

    return {
      periodMonth: period.periodMonth,
      periodYear: period.periodYear,
      periodBalance: balanceCents / 100,
      appliedAmount: appliedCents / 100,
      remainingAfter: leftCents / 100,
      status,
    };
  });

  return {
    appliedTotal: appliedTotalCents / 100,
    remainingPending: remainingPendingCents / 100,
    coveredFullCount,
    coveredPartialCount,
    items,
  };
}
