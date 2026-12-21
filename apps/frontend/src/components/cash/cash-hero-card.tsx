'use client';

import {
  ArrowDownLeft,
  ArrowUpRight,
  Landmark,
  Wallet,
} from 'lucide-react';
import { formatDop, formatSignedDop } from '@/lib/currency';
import { cn } from '@/lib/utils';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';

interface CashHeroCardProps {
  loading: boolean;
  error: string;
  available: number;
  opening: number;
  income: number;
  expense: number;
  incomeCount: number;
  expenseCount: number;
  onRetry: () => void;
}

function CashKpiCard({
  label,
  value,
  subtitle,
  icon: Icon,
  iconClassName,
  valueClassName,
  loading,
  error,
}: {
  label: string;
  value: number;
  subtitle?: string;
  icon: typeof Wallet;
  iconClassName: string;
  valueClassName?: string;
  loading: boolean;
  error: string;
}) {
  return (
    <div className="flex min-h-[94px] items-center gap-3.5 rounded-panel bg-card p-4 shadow-card dark:ring-1 dark:ring-white/5">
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
          <div className="mt-1.5 space-y-1.5" role="status">
            <span className="sr-only">Cargando {label.toLowerCase()}...</span>
            <SkeletonBone className="h-6 w-28 max-w-full rounded-lg" />
            <SkeletonBone className="h-3 w-20 max-w-full rounded-md" />
          </div>
        ) : (
          <>
            <p
              className={cn(
                'mt-0.5 truncate text-[19px] font-extrabold leading-tight tracking-tight tabular-nums',
                valueClassName ?? 'text-text-primary',
              )}
            >
              {error ? '—' : formatDop(value, { decimals: 2 })}
            </p>
            {subtitle && (
              <p className="mt-1 truncate text-xs font-medium text-text-muted tabular-nums">
                {error ? 'Sin datos' : subtitle}
              </p>
            )}
          </>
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
  incomeCount,
  expenseCount,
  onRetry,
}: CashHeroCardProps) {
  const net = income - expense;
  const variationLabel =
    net === 0
      ? 'Sin variación hoy'
      : `${formatSignedDop(Math.abs(net), { decimals: 2, negative: net < 0 })} hoy`;

  return (
    <div aria-busy={loading} className="space-y-4">
      <h1 className="sr-only">Caja</h1>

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
          subtitle={variationLabel}
          icon={Wallet}
          iconClassName={
            !error && available < 0
              ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/25'
              : 'bg-primary text-text-inverse shadow-action'
          }
          valueClassName={!error && available < 0 ? 'text-state-danger' : 'text-text-primary'}
          loading={loading}
          error={error}
        />
        <CashKpiCard
          label="Apertura"
          value={opening}
          subtitle="Saldo inicial"
          icon={Landmark}
          iconClassName="bg-violet-500 text-white shadow-lg shadow-violet-500/25"
          loading={loading}
          error={error}
        />
        <CashKpiCard
          label="Entradas"
          value={income}
          subtitle={`${incomeCount} mov.`}
          icon={ArrowDownLeft}
          iconClassName="bg-emerald-500 text-white shadow-lg shadow-emerald-500/25"
          valueClassName="text-state-success"
          loading={loading}
          error={error}
        />
        <CashKpiCard
          label="Salidas"
          value={expense}
          subtitle={`${expenseCount} mov.`}
          icon={ArrowUpRight}
          iconClassName="bg-amber-400 text-amber-950 shadow-lg shadow-amber-400/25"
          loading={loading}
          error={error}
        />
      </section>
    </div>
  );
}
