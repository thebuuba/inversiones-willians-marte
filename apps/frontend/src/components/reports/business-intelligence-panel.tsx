'use client';

import Link from 'next/link';
import { AlertTriangle, ArrowRight, CircleDollarSign, RefreshCw } from 'lucide-react';
import {
  getBusinessIntelligence,
  type LiquidityHorizonItem,
} from '@/lib/api/dashboard';
import { usePermissions } from '@/lib/use-permissions';
import { useClientCache } from '@/lib/use-client-cache';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';

const horizonDays = [7, 15, 30] as const;

const liquidityStatus = {
  HEALTHY: {
    label: 'Saludable',
    badge: 'bg-state-success-bg text-state-success ring-state-success/20',
    bar: 'bg-state-success',
  },
  TIGHT: {
    label: 'Ajustada',
    badge: 'bg-state-warning-bg text-state-warning ring-state-warning/20',
    bar: 'bg-state-warning',
  },
  DEFICIT: {
    label: 'Déficit',
    badge: 'bg-state-danger-bg text-state-danger ring-state-danger/20',
    bar: 'bg-state-danger',
  },
} as const;

function clampPercent(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

function headlineTone(horizons: LiquidityHorizonItem[]) {
  if (horizons.some((item) => item.status === 'DEFICIT')) {
    return 'bg-state-danger-bg text-state-danger ring-state-danger/20';
  }
  if (horizons.some((item) => item.status === 'TIGHT')) {
    return 'bg-state-warning-bg text-state-warning ring-state-warning/20';
  }
  return 'bg-state-success-bg text-state-success ring-state-success/20';
}

function delinquencyTone(rate: number) {
  if (rate > 25) return 'bg-state-danger-bg text-state-danger ring-state-danger/20';
  if (rate >= 10) return 'bg-state-warning-bg text-state-warning ring-state-warning/20';
  return 'bg-state-success-bg text-state-success ring-state-success/20';
}

function PanelSkeleton() {
  return (
    <div
      role="status"
      aria-label="Cargando inteligencia financiera"
      aria-busy="true"
      className="space-y-6"
    >
      <section className="space-y-5 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <SkeletonBone className="h-5 w-52" />
            <SkeletonBone className="h-3 w-72 max-w-full" />
          </div>
          <SkeletonBone className="h-8 w-48 rounded-full" />
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {horizonDays.map((days) => (
            <div key={days} className="space-y-4 rounded-2xl bg-surface-subtle p-4">
              <SkeletonBone className="h-5 w-24" />
              <SkeletonBone className="h-4 w-full" />
              <SkeletonBone className="h-4 w-4/5" />
              <SkeletonBone className="h-2 w-full" />
            </div>
          ))}
        </div>
      </section>
      <section className="space-y-4 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
        <SkeletonBone className="h-5 w-64 max-w-full" />
        {Array.from({ length: 4 }).map((_, index) => (
          <SkeletonBone key={index} className="h-11 w-full rounded-xl" />
        ))}
      </section>
      <section className="space-y-4 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
        <SkeletonBone className="h-5 w-48" />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <SkeletonBone key={index} className="h-28 w-full rounded-2xl" />
          ))}
        </div>
      </section>
    </div>
  );
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return (
    <div role="status" className="rounded-2xl bg-surface-subtle px-5 py-8 text-center">
      <p className="text-sm font-bold text-text-primary">{title}</p>
      <p className="mt-1 text-xs leading-relaxed text-text-muted">{detail}</p>
    </div>
  );
}

function BusinessIntelligenceContent() {
  const { data, loading, error, retry } = useClientCache(
    'reports:business-intelligence:v1',
    getBusinessIntelligence,
    60_000,
    'No se pudo cargar la inteligencia financiera.',
  );

  if (loading && !data) return <PanelSkeleton />;

  if (error && !data) {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-4 rounded-panel border border-state-danger/25 bg-state-danger-bg px-5 py-4 text-state-danger"
      >
        <span className="flex items-center gap-2 text-sm font-semibold">
          <AlertTriangle className="size-5 shrink-0" aria-hidden="true" />
          {error}
        </span>
        <button
          type="button"
          onClick={retry}
          disabled={loading}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-card px-4 text-xs font-semibold text-text-primary shadow-soft transition hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw className="size-4" aria-hidden="true" />
          Reintentar
        </button>
      </div>
    );
  }

  if (!data) {
    return (
      <EmptyState
        title="Sin inteligencia financiera disponible"
        detail="Actualiza el reporte para consultar liquidez, rendimiento y riesgo de pago."
      />
    );
  }

  const reliabilityPct = Math.round(data.collectionReliabilityFactor * 100);
  const paymentRisk = data.paymentDayRisk.slice(0, 8);

  return (
    <div className="space-y-6">
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-state-warning/25 bg-state-warning-bg px-5 py-4 text-sm font-medium text-state-warning"
        >
          <span>{error} Se muestran los últimos datos disponibles.</span>
          <button
            type="button"
            onClick={retry}
            disabled={loading}
            className="min-h-11 rounded-xl bg-card px-4 text-xs font-semibold text-text-primary shadow-soft disabled:opacity-60"
          >
            Reintentar
          </button>
        </div>
      )}

      <section
        aria-labelledby="liquidity-health-title"
        className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
      >
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div>
            <h2 id="liquidity-health-title" className="text-[15px] font-bold text-text-primary">
              Salud de liquidez
            </h2>
            <p className="mt-1 text-xs text-text-muted">Activo vs. Pasivo · 7, 15 y 30 días</p>
          </div>
          <span
            className={`rounded-full px-3 py-1.5 text-xs font-bold ring-1 ring-inset ${headlineTone(data.horizons)}`}
          >
            {data.alertHeadline}
          </span>
        </div>

        <dl className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl bg-surface-subtle p-4">
            <dt className="text-xs font-semibold text-text-muted">Caja disponible hoy</dt>
            <dd className="mt-2 text-xl font-extrabold text-text-primary tabular-nums">
              <ScaledMoney value={data.cashAvailable} decimals={2} />
            </dd>
          </div>
          <div className="rounded-2xl bg-surface-subtle p-4">
            <dt className="text-xs font-semibold text-text-muted">Confiabilidad de cobro</dt>
            <dd className="mt-2 text-xl font-extrabold text-text-primary tabular-nums">
              {reliabilityPct}%
            </dd>
          </div>
        </dl>

        {data.idleCashAlert.active && data.idleCashAlert.message && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary-border bg-primary-soft px-4 py-3 text-primary">
            <span className="flex min-w-0 items-center gap-2 text-sm font-semibold">
              <CircleDollarSign className="size-5 shrink-0" aria-hidden="true" />
              {data.idleCashAlert.message}
            </span>
            <strong className="text-sm font-extrabold tabular-nums">
              <ScaledMoney value={data.idleCashAlert.idleAmount} decimals={2} />
            </strong>
          </div>
        )}

        <div className="mt-5 grid gap-4 lg:grid-cols-3">
          {horizonDays.map((days) => {
            const horizon = data.horizons.find((item) => item.days === days);
            if (!horizon) {
              return (
                <div key={days} className="rounded-2xl bg-surface-subtle p-4">
                  <h3 className="text-sm font-bold text-text-primary">{days} días</h3>
                  <p className="mt-4 text-xs text-text-muted">Sin proyección disponible para este horizonte.</p>
                </div>
              );
            }
            const status = liquidityStatus[horizon.status];
            const coverage = Math.round(horizon.coveragePct);
            return (
              <article key={days} className="rounded-2xl border border-border-soft bg-card p-4 shadow-soft">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-text-primary">{days} días</h3>
                  <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ring-inset tabular-nums ${status.badge}`}>
                    {coverage}% cobertura · {status.label}
                  </span>
                </div>
                <dl className="mt-4 space-y-3 text-xs">
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-text-muted">Cobros ajustados</dt>
                    <dd className="font-bold text-text-primary tabular-nums"><ScaledMoney value={horizon.adjustedInflows} decimals={2} /></dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-text-muted">Salidas pasivo</dt>
                    <dd className="font-bold text-text-primary tabular-nums"><ScaledMoney value={horizon.totalOutflows} decimals={2} /></dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3 border-t border-border-soft pt-3">
                    <dt className="font-semibold text-text-secondary">Caja proyectada</dt>
                    <dd className="font-extrabold text-text-primary tabular-nums"><ScaledMoney value={horizon.projectedCash} decimals={2} /></dd>
                  </div>
                </dl>
                <div
                  role="progressbar"
                  aria-label={`Cobertura de liquidez a ${days} días`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={clampPercent(coverage)}
                  aria-valuetext={`${coverage}% de cobertura, ${status.label}`}
                  className="mt-4 h-2 overflow-hidden rounded-full bg-surface-muted-ui"
                >
                  <div className={`h-full rounded-full ${status.bar}`} style={{ width: `${clampPercent(coverage)}%` }} />
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section
        aria-labelledby="portfolio-performance-title"
        className="overflow-hidden rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5"
      >
        <div className="border-b border-border-soft p-5">
          <h2 id="portfolio-performance-title" className="text-[15px] font-bold text-text-primary">
            Rendimiento comparativo por cartera
          </h2>
          <p className="mt-1 text-xs text-text-muted">Balance, recuperación y mora de cada cartera activa.</p>
        </div>
        {data.portfolioPerformance.length === 0 ? (
          <div className="p-5">
            <EmptyState title="Sin carteras para comparar" detail="No hay rendimiento de cartera disponible en este período." />
          </div>
        ) : (
          <div className="max-w-full overflow-x-auto">
            <table className="w-full min-w-[880px] border-collapse text-left text-xs">
              <thead className="bg-surface-subtle text-text-muted">
                <tr>
                  {['Cartera', 'Activos', 'Balance', 'Tasa prom.', 'Cobrado 30d', 'Interés 30d', 'Mora %'].map((label) => (
                    <th key={label} scope="col" className="whitespace-nowrap px-4 py-3 font-semibold">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border-soft">
                {data.portfolioPerformance.map((row) => (
                  <tr key={row.portfolioId ?? row.portfolioName} className="text-text-secondary">
                    <th scope="row" className="px-4 py-3.5 font-bold text-text-primary">
                      {row.portfolioId ? (
                        <Link
                          href={`/carteras/${encodeURIComponent(row.portfolioId)}`}
                          className="inline-flex min-h-11 items-center gap-1.5 py-2 text-primary transition hover:text-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                        >
                          {row.portfolioName}
                          <ArrowRight className="size-3.5" aria-hidden="true" />
                        </Link>
                      ) : row.portfolioName}
                    </th>
                    <td className="px-4 py-3.5 font-semibold tabular-nums">{row.activeLoans}</td>
                    <td className="px-4 py-3.5 font-semibold text-text-primary tabular-nums"><ScaledMoney value={row.totalBalance} decimals={2} /></td>
                    <td className="px-4 py-3.5 font-semibold tabular-nums">{row.avgMonthlyRatePct}%</td>
                    <td className="px-4 py-3.5 font-semibold tabular-nums"><ScaledMoney value={row.collected30d} decimals={2} /></td>
                    <td className="px-4 py-3.5 font-semibold tabular-nums"><ScaledMoney value={row.interestCollected30d} decimals={2} /></td>
                    <td className="px-4 py-3.5">
                      <span className={`inline-flex rounded-full px-2.5 py-1 font-bold ring-1 ring-inset tabular-nums ${delinquencyTone(row.delinquencyRatePct)}`}>
                        {row.delinquencyRatePct}%
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section
        aria-labelledby="payment-risk-title"
        className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
      >
        <div>
          <h2 id="payment-risk-title" className="text-[15px] font-bold text-text-primary">Riesgo por día de pago</h2>
          <p className="mt-1 text-xs text-text-muted">Los ocho días con mayor concentración de mora.</p>
        </div>
        {paymentRisk.length === 0 ? (
          <div className="mt-5">
            <EmptyState title="Sin riesgo por día registrado" detail="No hay préstamos activos agrupados por día de pago." />
          </div>
        ) : (
          <ul className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {paymentRisk.map((row) => {
              const risk = Math.round(row.delinquencyRatePct);
              return (
                <li key={row.day} className="rounded-2xl border border-border-soft bg-surface-subtle p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <Link
                        href={`/prestamos?paymentDay=${row.day}`}
                        className="inline-flex min-h-11 items-center gap-1.5 py-2 text-sm font-bold text-primary transition hover:text-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      >
                        Día {row.day}
                        <ArrowRight className="size-3.5" aria-hidden="true" />
                      </Link>
                      <p className="text-xs text-text-muted tabular-nums">{row.overdueLoans}/{row.activeLoans} en atraso</p>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ring-inset tabular-nums ${delinquencyTone(row.delinquencyRatePct)}`}>
                      {row.delinquencyRatePct}%
                    </span>
                  </div>
                  <p className="mt-3 text-sm font-extrabold text-text-primary tabular-nums">
                    <ScaledMoney value={row.overdueBalance} decimals={2} />
                  </p>
                  <div
                    role="progressbar"
                    aria-label={`Riesgo de mora del día ${row.day}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={clampPercent(risk)}
                    aria-valuetext={`${row.delinquencyRatePct}% en mora`}
                    className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-muted-ui"
                  >
                    <div
                      className={`h-full rounded-full ${row.delinquencyRatePct > 25 ? 'bg-state-danger' : row.delinquencyRatePct >= 10 ? 'bg-state-warning' : 'bg-state-success'}`}
                      style={{ width: `${clampPercent(risk)}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

export function BusinessIntelligencePanel() {
  const { can } = usePermissions();

  if (!can('reports.viewFinancial')) return null;

  return <BusinessIntelligenceContent />;
}
