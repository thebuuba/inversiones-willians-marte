'use client';

import { loanStatus, repaymentPercent } from './loan-cockpit.helpers';

export function LoanStatusBadge({ loan }: { loan: { status: string; collectionStatus: string } }) {
  const label = loanStatus(loan);
  const style =
    label === 'Al día'
      ? 'bg-primary-soft text-primary'
      : label === 'Pagado'
        ? 'bg-state-info-bg text-state-info'
        : label === 'Vencido'
          ? 'bg-state-danger-bg text-state-danger'
          : label === 'Pendiente' || label === 'Atrasado'
            ? 'bg-state-warning-bg text-state-warning'
            : 'bg-surface-subtle text-text-secondary';
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${style}`}>
      {label}
    </span>
  );
}

export function RepaymentProgress({ total, balance }: { total: number; balance: number }) {
  const percent = repaymentPercent(total, balance);
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3 text-xs text-text-secondary">
        <span>Pagado</span>
        <span className="font-semibold tabular-nums text-text-primary">{Math.round(percent)}%</span>
      </div>
      <progress
        aria-label="Progreso de pago"
        max={100}
        value={percent}
        className="block h-1.5 w-full overflow-hidden rounded-full bg-surface-muted-ui [&::-webkit-progress-bar]:bg-surface-muted-ui [&::-webkit-progress-value]:bg-accent-lime [&::-moz-progress-bar]:bg-accent-lime"
      />
    </div>
  );
}
