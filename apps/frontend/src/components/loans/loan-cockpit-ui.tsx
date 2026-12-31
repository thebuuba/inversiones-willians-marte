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

const progressToneClass = {
  default:
    '[&::-webkit-progress-value]:bg-action-primary [&::-moz-progress-bar]:bg-action-primary',
  warning:
    '[&::-webkit-progress-value]:bg-amber-400 [&::-moz-progress-bar]:bg-amber-400',
  danger:
    '[&::-webkit-progress-value]:bg-rose-500 [&::-moz-progress-bar]:bg-rose-500',
} as const;

export function RepaymentProgress({
  total,
  balance,
  tone = 'default',
}: {
  total: number;
  balance: number;
  tone?: 'default' | 'warning' | 'danger';
}) {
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
        className={`block h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle [&::-webkit-progress-bar]:bg-surface-subtle ${progressToneClass[tone]}`}
      />
    </div>
  );
}
