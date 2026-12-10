'use client';

import Link from 'next/link';
import { ArrowUpRight, ChevronRight } from 'lucide-react';
import { BentoCard, SERIES, Skeleton, money } from './bento-ui';

export function MetaCobroDia({
  loading,
  collectedToday,
  dueToday,
  periodCollected,
  periodExpected,
}: {
  loading: boolean;
  collectedToday: number;
  dueToday: number;
  periodCollected: number;
  periodExpected: number;
}) {
  const hasToday = dueToday > 0 || collectedToday > 0;
  const current = hasToday ? collectedToday : periodCollected;
  const target = hasToday ? dueToday + collectedToday : periodExpected;
  const pct = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;

  return (
    <BentoCard className="flex flex-col justify-between p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-text-primary">
            {hasToday ? 'Meta de cobro del día' : 'Avance de recuperación'}
          </h2>
          <p className="mt-0.5 text-xs text-text-muted">
            {hasToday ? 'Cobrado hoy vs esperado hoy' : 'Cobrado vs programado en el ciclo'}
          </p>
        </div>
        <Link
          href="/agenda"
          aria-label="Ir a la agenda"
          className="flex h-8 w-8 items-center justify-center rounded-xl border border-border-soft bg-surface-subtle text-text-secondary transition hover:bg-card hover:text-text-primary"
        >
          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      {loading ? (
        <Skeleton className="mt-4 h-8 w-full" />
      ) : (
        <div className="mt-4">
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-subtle">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${Math.max(pct, current > 0 ? 4 : 0)}%`, background: SERIES.lime }}
            />
          </div>
          <div className="mt-2.5 flex items-baseline justify-between gap-2 tabular-nums">
            <span className="text-sm font-bold text-text-primary">
              {money(current)}{' '}
              <span className="text-xs font-medium text-text-muted">de {money(target)}</span>
            </span>
            <span className="text-xs font-semibold text-primary">{pct}%</span>
          </div>
        </div>
      )}
    </BentoCard>
  );
}

export function AlertasPrioritarias({
  loading,
  installmentsDueToday,
  criticalOverdue,
  overdueAmount,
}: {
  loading: boolean;
  installmentsDueToday: number;
  criticalOverdue: number;
  overdueAmount: number;
}) {
  return (
    <BentoCard className="flex items-center justify-between gap-4 p-5">
      <div className="min-w-0 flex-1">
        <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-text-primary">
          Prioridades de cobro
        </h2>
        {loading ? (
          <Skeleton className="mt-2 h-10 w-full" />
        ) : (
          <p className="mt-1.5 text-xs leading-relaxed text-text-secondary tabular-nums">
            <strong className="font-semibold text-text-primary">{criticalOverdue} clientes</strong>{' '}
            en seguimiento prioritario por{' '}
            <strong className="font-semibold text-chart-outflow">{money(overdueAmount)}</strong>
            {installmentsDueToday > 0
              ? ` · ${installmentsDueToday} cuotas vencen hoy.`
              : ' · revisa promesas y contactos hoy.'}
          </p>
        )}
        <Link
          href="/agenda"
          className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-text-primary transition hover:text-primary"
        >
          Gestionar ahora
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {/* Minimalist ACRU Stacked-Block Accent Graphic */}
      <div aria-hidden="true" className="hidden shrink-0 items-end gap-1 sm:flex">
        <div className="flex flex-col gap-1">
          <span className="h-3 w-3 rounded-[4px] bg-primary-soft" />
          <span className="h-3 w-3 rounded-[4px] bg-primary-border" />
        </div>
        <div className="flex flex-col gap-1">
          <span className="h-3 w-3 rounded-[4px]" style={{ background: '#F6EBA0' }} />
          <span className="h-3 w-3 rounded-[4px]" style={{ background: SERIES.interest }} />
          <span className="h-3 w-3 rounded-[4px]" style={{ background: '#B4DF86' }} />
        </div>
        <div className="flex flex-col gap-1">
          <span className="h-3 w-3 rounded-[4px]" style={{ background: SERIES.outflow }} />
          <span className="h-3 w-3 rounded-[4px]" style={{ background: '#F8BE8C' }} />
          <span className="h-3 w-3 rounded-[4px]" style={{ background: SERIES.lime }} />
          <span className="h-3 w-3 rounded-[4px]" style={{ background: '#A5DA73' }} />
        </div>
      </div>
    </BentoCard>
  );
}
