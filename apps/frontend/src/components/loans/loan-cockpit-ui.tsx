'use client';

import { getLoanStatusBadgeClass } from '@/lib/loan-status-visuals';
import { loanStatus, repaymentPercent } from './loan-cockpit.helpers';

export function LoanStatusBadge({ loan }: { loan: { status: string; collectionStatus: string } }) {
  const label = loanStatus(loan);
  const style = getLoanStatusBadgeClass(label);
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${style}`}>
      {label}
    </span>
  );
}

export function RepaymentProgress({ total, balance }: { total: number; balance: number }) {
  const percent = repaymentPercent(total, balance);
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3 text-xs font-medium text-text-muted">
        <span>Pagado</span>
        <span className="font-bold tabular-nums text-text-primary">{Math.round(percent)}%</span>
      </div>
      <progress
        aria-label="Progreso de pago"
        max={100}
        value={percent}
        className="block h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle [&::-webkit-progress-bar]:bg-surface-subtle [&::-webkit-progress-value]:bg-primary [&::-moz-progress-bar]:bg-primary"
      />
    </div>
  );
}
