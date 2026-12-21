'use client';

import { loanStatus, repaymentPercent } from './loan-cockpit.helpers';

export function LoanStatusBadge({ loan }: { loan: { status: string; collectionStatus: string } }) {
  const label = loanStatus(loan);
  const style =
    label === 'Al día'
      ? 'bg-emerald-500/12 text-state-success'
      : label === 'Pagado'
        ? 'bg-blue-500/12 text-state-info'
        : label === 'Vencido'
          ? 'bg-rose-500/12 text-state-danger'
          : label === 'Pendiente' || label === 'Atrasado'
            ? 'bg-amber-500/12 text-state-warning'
            : 'bg-surface-subtle text-text-secondary';
  const dot =
    label === 'Al día'
      ? 'bg-emerald-500'
      : label === 'Pagado'
        ? 'bg-blue-500'
        : label === 'Vencido'
          ? 'bg-rose-500'
          : label === 'Pendiente' || label === 'Atrasado'
            ? 'bg-amber-400'
            : 'bg-text-muted';
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${style}`}>
      <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${dot}`} />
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
