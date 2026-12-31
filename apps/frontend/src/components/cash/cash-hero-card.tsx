'use client';

import { ArrowDownLeft, ArrowUpRight, Landmark, Wallet } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';

interface CashHeroCardProps {
  loading: boolean;
  error: string;
  available: number;
  opening: number;
  income: number;
  expense: number;
  incomeCount?: number;
  expenseCount?: number;
  onRetry: () => void;
}

function CashKpiCard({
  label,
  value,
  icon: Icon,
  iconClassName,
  valueClassName,
  loading,
  error,
}: {
  label: string;
  value: number;
  icon: typeof Wallet;
  iconClassName: string;
  valueClassName?: string;
  loading: boolean;
  error: string;
}) {
  return (
    <div className="flex min-h-[80px] items-center gap-3.5 rounded-panel bg-card p-4 shadow-card dark:ring-1 dark:ring-white/5">
      <span
        aria-hidden="true"
        className={cn(
          'flex size-11 shrink-0 items-center justify-center rounded-full',
          iconClassName,
        )}
      >
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-medium text-text-muted">{label}</p>
        {loading ? (
          <div className="mt-1.5" role="status">
            <span className="sr-only">Cargando {label.toLowerCase()}...</span>
            <SkeletonBone className="h-6 w-28 max-w-full rounded-lg" />
          </div>
        ) : (
          <p
            className={cn(
              'mt-0.5 truncate text-[19px] font-extrabold leading-tight tracking-tight tabular-nums',
              valueClassName ?? 'text-text-primary',
            )}
          >
            {error ? (
              '—'
            ) : (
              <ScaledMoney value={value} decimals={2} sign={value < 0 ? '−' : undefined} />
            )}
          </p>
        )}
      </div>
    </div>
  );
}

export function CashHeroCard({
  loading,
  error,
  available,
  opening,
  income,
  expense,
  onRetry,
}: CashHeroCardProps) {
  return (
    <div aria-busy={loading} className="space-y-4">
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-state-danger/25 bg-state-danger-bg px-4 py-3 text-sm font-medium text-state-danger"
        >
          <span>{error}</span>
          <button
            className="h-9 rounded-full bg-card px-3.5 text-xs font-semibold text-text-primary shadow-soft transition hover:bg-surface-subtle"
            onClick={onRetry}
            type="button"
          >
            Reintentar
          </button>
        </div>
      )}

      <section
        aria-label="Resumen de caja del día"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <CashKpiCard
          label="Saldo disponible en caja"
          value={available}
          icon={Wallet}
          iconClassName={
            !error && available < 0
              ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/25'
              : 'bg-action-primary text-action-foreground shadow-action'
          }
          valueClassName={!error && available < 0 ? 'text-state-danger' : 'text-text-primary'}
          loading={loading}
          error={error}
        />
        <CashKpiCard
          label="Apertura"
          value={opening}
          icon={Landmark}
          iconClassName="bg-violet-500 text-white shadow-lg shadow-violet-500/25"
          loading={loading}
          error={error}
        />
        <CashKpiCard
          label="Entradas"
          value={income}
          icon={ArrowDownLeft}
          iconClassName="bg-action-primary text-action-foreground shadow-lg shadow-emerald-500/25"
          valueClassName="text-state-success"
          loading={loading}
          error={error}
        />
        <CashKpiCard
          label="Salidas"
          value={expense}
          icon={ArrowUpRight}
          iconClassName="bg-rose-500 text-white shadow-lg shadow-rose-500/25"
          valueClassName="text-state-danger"
          loading={loading}
          error={error}
        />
      </section>
    </div>
  );
}
