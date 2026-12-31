'use client';

import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  CalendarClock,
  CircleDollarSign,
  Droplets,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import {
  getBusinessIntelligence,
  type DashboardHomeInvestorSummary,
  type LiquidityHorizonItem,
} from '@/lib/api/dashboard';
import { usePermissions } from '@/lib/use-permissions';
import { useClientCache } from '@/lib/use-client-cache';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';
import { actionMotionClass } from '@/components/ui/visual-system';

export interface BusinessIntelligencePanelProps {
  section?: 'all' | 'liquidity' | 'portfolios';
  investorsSummary?: DashboardHomeInvestorSummary | null;
  portfolioBalance?: number;
}

const horizonDays = [7, 15, 30] as const;

const liquidityStatus = {
  HEALTHY: {
    label: 'Saludable',
    badge: 'bg-state-success-bg text-state-success ring-state-success/20',
    bar: 'bg-action-primary',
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

function PanelSkeleton({ section }: { section: 'all' | 'liquidity' | 'portfolios' }) {
  const showLiquidity = section === 'all' || section === 'liquidity';
  const showPortfolios = section === 'all' || section === 'portfolios';

  return (
    <div
      role="status"
      aria-label="Cargando inteligencia financiera"
      aria-busy="true"
      className="space-y-6"
    >
      {showLiquidity && (
        <section className="space-y-5 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <SkeletonBone className="size-11 rounded-full" />
              <div className="space-y-2">
                <SkeletonBone className="h-5 w-52" />
                <SkeletonBone className="h-3 w-72 max-w-full" />
              </div>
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
      )}
      {showPortfolios && (
        <>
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
        </>
      )}
    </div>
  );
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return (
    <div role="status" className="rounded-2xl bg-surface-subtle/70 px-5 py-8 text-center">
      <p className="text-sm font-bold text-text-primary">{title}</p>
      <p className="mt-1 text-xs leading-relaxed text-text-muted">{detail}</p>
    </div>
  );
}

function BusinessIntelligenceContent({
  section,
  investorsSummary,
  portfolioBalance,
}: Required<BusinessIntelligencePanelProps>) {
  const { data, loading, error, retry } = useClientCache(
    'reports:business-intelligence:v1',
    getBusinessIntelligence,
    60_000,
    'No se pudo cargar la inteligencia financiera.',
  );

  if (loading && !data) return <PanelSkeleton section={section} />;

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
          className={`inline-flex min-h-11 items-center gap-2 rounded-full bg-card px-4 text-xs font-semibold text-text-primary shadow-soft hover:bg-surface-subtle ${actionMotionClass}`}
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

  const showLiquidity = section === 'all' || section === 'liquidity';
  const showPortfolios = section === 'all' || section === 'portfolios';
  const reliabilityPct = Math.round(data.collectionReliabilityFactor * 100);
  const paymentRisk = data.paymentDayRisk.slice(0, 8);

  const activeWeightTotal = data.portfolioPerformance.reduce(
    (sum, row) => sum + (row.activeLoans > 0 ? row.activeLoans : 0),
    0,
  );
  const avgActiveRate =
    activeWeightTotal > 0
      ? data.portfolioPerformance.reduce(
          (sum, row) => sum + row.avgMonthlyRatePct * (row.activeLoans > 0 ? row.activeLoans : 0),
          0,
        ) / activeWeightTotal
      : null;
  const spreadPct =
    investorsSummary && avgActiveRate !== null
      ? avgActiveRate - investorsSummary.weightedRate
      : null;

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
            className={`min-h-11 rounded-full bg-card px-4 text-xs font-semibold text-text-primary shadow-soft ${actionMotionClass}`}
          >
            Reintentar
          </button>
        </div>
      )}

      {showLiquidity && (
        <section
          aria-labelledby="liquidity-health-title"
          className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
        >
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div className="flex items-start gap-3.5">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                <Droplets className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h2 id="liquidity-health-title" className="text-[15px] font-bold text-text-primary">
                  Salud de liquidez
                </h2>
                <p className="mt-0.5 text-xs text-text-muted">Activo vs. Pasivo · 7, 15 y 30 días</p>
              </div>
            </div>
            <span
              className={`rounded-full px-3 py-1.5 text-xs font-bold ring-1 ring-inset ${headlineTone(data.horizons)}`}
            >
              {data.alertHeadline}
            </span>
          </div>

          <dl className="mt-5 grid gap-3.5 sm:grid-cols-2">
            <div className="rounded-2xl bg-emerald-50/80 p-4 ring-1 ring-inset ring-emerald-200/70 dark:bg-emerald-500/10 dark:ring-emerald-500/20">
              <dt className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                Caja disponible hoy
              </dt>
              <dd className="mt-2 text-xl font-extrabold text-text-primary tabular-nums">
                <ScaledMoney value={data.cashAvailable} decimals={2} />
              </dd>
            </div>
            <div className="rounded-2xl bg-violet-50/80 p-4 ring-1 ring-inset ring-violet-200/70 dark:bg-violet-500/10 dark:ring-violet-500/20">
              <dt className="text-xs font-semibold text-violet-800 dark:text-violet-300">
                Confiabilidad de cobro
              </dt>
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
                    <p className="mt-4 text-xs text-text-muted">
                      Sin proyección disponible para este horizonte.
                    </p>
                  </div>
                );
              }
              const status = liquidityStatus[horizon.status];
              const coverage = Math.round(horizon.coveragePct);
              return (
                <article
                  key={days}
                  className="rounded-2xl border border-border-soft bg-surface-subtle/40 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-text-primary">{days} días</h3>
                    <span
                      className={`rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ring-inset tabular-nums ${status.badge}`}
                    >
                      {coverage}% cobertura · {status.label}
                    </span>
                  </div>
                  <dl className="mt-4 space-y-3 text-xs">
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-text-muted">Cobros ajustados</dt>
                      <dd className="font-bold text-text-primary tabular-nums">
                        <ScaledMoney value={horizon.adjustedInflows} decimals={2} />
                      </dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-text-muted">Salidas pasivo</dt>
                      <dd className="font-bold text-text-primary tabular-nums">
                        <ScaledMoney value={horizon.totalOutflows} decimals={2} />
                      </dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-3 border-t border-border-soft pt-3">
                      <dt className="font-semibold text-text-secondary">Caja proyectada</dt>
                      <dd className="font-extrabold text-text-primary tabular-nums">
                        <ScaledMoney value={horizon.projectedCash} decimals={2} />
                      </dd>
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
                    <div
                      className={`h-full rounded-full ${status.bar}`}
                      style={{ width: `${clampPercent(coverage)}%` }}
                    />
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {showPortfolios && investorsSummary && (
        <section
          aria-labelledby="double-ledger-title"
          className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">
                <TrendingUp className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h2 id="double-ledger-title" className="text-[15px] font-bold text-text-primary">
                  Balance doble libro · Activo vs. Pasivo
                </h2>
                <p className="mt-0.5 text-xs text-text-muted">
                  Comparativa entre cartera colocada y obligaciones con inversionistas
                </p>
              </div>
            </div>
            <Link
              href="/inversionistas"
              className={`inline-flex h-9 items-center gap-1.5 rounded-full border border-border-soft bg-surface-subtle px-3.5 text-xs font-semibold text-text-primary hover:bg-primary-soft hover:text-primary ${actionMotionClass}`}
            >
              Ir a inversionistas
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </div>

          <dl className="mt-5 grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
            <div className="rounded-2xl bg-emerald-50/80 p-4 ring-1 ring-inset ring-emerald-200/70 dark:bg-emerald-500/10 dark:ring-emerald-500/20">
              <dt className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                Balance de cartera (Activo)
              </dt>
              <dd className="mt-1.5 text-lg font-extrabold text-text-primary tabular-nums">
                <ScaledMoney value={portfolioBalance} decimals={2} />
              </dd>
            </div>
            <div className="rounded-2xl bg-violet-50/80 p-4 ring-1 ring-inset ring-violet-200/70 dark:bg-violet-500/10 dark:ring-violet-500/20">
              <dt className="text-xs font-semibold text-violet-800 dark:text-violet-300">
                Capital inversionistas (Pasivo)
              </dt>
              <dd className="mt-1.5 text-lg font-extrabold text-text-primary tabular-nums">
                <ScaledMoney value={investorsSummary.totalCapital} decimals={2} />
              </dd>
            </div>
            <div className="rounded-2xl bg-amber-50/80 p-4 ring-1 ring-inset ring-amber-200/70 dark:bg-amber-500/10 dark:ring-amber-500/20">
              <dt className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                Obligación mensual
              </dt>
              <dd className="mt-1.5 text-lg font-extrabold text-text-primary tabular-nums">
                <ScaledMoney value={investorsSummary.monthlyObligation} decimals={2} />
              </dd>
            </div>
            <div className="rounded-2xl bg-sky-50/80 p-4 ring-1 ring-inset ring-sky-200/70 dark:bg-sky-500/10 dark:ring-sky-500/20">
              <dt className="text-xs font-semibold text-sky-800 dark:text-sky-300">
                Spread financiero
              </dt>
              <dd className="mt-1.5 text-lg font-extrabold text-text-primary tabular-nums">
                {spreadPct !== null
                  ? `${spreadPct >= 0 ? '+' : ''}${spreadPct.toFixed(2)}%`
                  : `${investorsSummary.weightedRate.toFixed(2)}%`}
              </dd>
              <p className="mt-1 text-[11px] font-medium text-text-muted tabular-nums">
                {avgActiveRate !== null
                  ? `Tasa activa ${avgActiveRate.toFixed(2)}% vs. pasiva ${investorsSummary.weightedRate.toFixed(2)}%`
                  : `Tasa pasiva ponderada ${investorsSummary.weightedRate.toFixed(2)}%`}
              </p>
            </div>
            <div className="rounded-2xl bg-rose-50/80 p-4 ring-1 ring-inset ring-rose-200/70 dark:bg-rose-500/10 dark:ring-rose-500/20">
              <dt className="text-xs font-semibold text-rose-800 dark:text-rose-300">
                Pendiente a inversionistas
              </dt>
              <dd className="mt-1.5 text-lg font-extrabold text-text-primary tabular-nums">
                <ScaledMoney value={investorsSummary.pendingAmount} decimals={2} />
              </dd>
              <p className="mt-1 text-[11px] font-medium text-text-muted tabular-nums">
                {investorsSummary.pendingCount} pago(s) pendiente(s)
              </p>
            </div>
            <div className="rounded-2xl bg-surface-subtle/80 p-4 ring-1 ring-inset ring-border-soft">
              <dt className="text-xs font-semibold text-text-secondary">
                Retiros programados
              </dt>
              <dd className="mt-1.5 text-lg font-extrabold text-text-primary tabular-nums">
                <ScaledMoney value={investorsSummary.scheduledWithdrawalsTotal} decimals={2} />
              </dd>
              <p className="mt-1 text-[11px] font-medium text-text-muted tabular-nums">
                {investorsSummary.scheduledWithdrawalsCount} retiro(s) programado(s)
              </p>
            </div>
          </dl>
        </section>
      )}

      {showPortfolios && (
        <section
          aria-labelledby="portfolio-performance-title"
          className="overflow-hidden rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5"
        >
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border-soft p-5">
            <div className="flex items-start gap-3.5">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                <Briefcase className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h2
                  id="portfolio-performance-title"
                  className="text-[15px] font-bold text-text-primary"
                >
                  Rendimiento comparativo por cartera
                </h2>
                <p className="mt-0.5 text-xs text-text-muted">
                  Balance, recuperación y mora de cada cartera activa.
                </p>
              </div>
            </div>
          </div>
          {data.portfolioPerformance.length === 0 ? (
            <div className="p-5">
              <EmptyState
                title="Sin carteras para comparar"
                detail="No hay rendimiento de cartera disponible en este período."
              />
            </div>
          ) : (
            <div className="max-w-full overflow-x-auto">
              <table className="w-full min-w-[880px] border-collapse text-left text-xs">
                <thead className="bg-surface-subtle text-text-muted">
                  <tr>
                    {[
                      'Cartera',
                      'Activos',
                      'Balance',
                      'Tasa prom.',
                      'Cobrado 30d',
                      'Interés 30d',
                      'Mora %',
                    ].map((label) => (
                      <th key={label} scope="col" className="whitespace-nowrap px-4 py-3 font-semibold">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-soft">
                  {data.portfolioPerformance.map((row) => (
                    <tr
                      key={row.portfolioId ?? row.portfolioName}
                      className="text-text-secondary transition-colors hover:bg-surface-subtle/50"
                    >
                      <th scope="row" className="px-4 py-3.5 font-bold text-text-primary">
                        {row.portfolioId ? (
                          <Link
                            href={`/carteras/${encodeURIComponent(row.portfolioId)}`}
                            className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg py-2 text-primary hover:text-primary-hover ${actionMotionClass}`}
                          >
                            {row.portfolioName}
                            <ArrowRight className="size-3.5" aria-hidden="true" />
                          </Link>
                        ) : (
                          row.portfolioName
                        )}
                      </th>
                      <td className="px-4 py-3.5 font-semibold tabular-nums">{row.activeLoans}</td>
                      <td className="px-4 py-3.5 font-semibold text-text-primary tabular-nums">
                        <ScaledMoney value={row.totalBalance} decimals={2} />
                      </td>
                      <td className="px-4 py-3.5 font-semibold tabular-nums">
                        {row.avgMonthlyRatePct}%
                      </td>
                      <td className="px-4 py-3.5 font-semibold tabular-nums">
                        <ScaledMoney value={row.collected30d} decimals={2} />
                      </td>
                      <td className="px-4 py-3.5 font-semibold tabular-nums">
                        <ScaledMoney value={row.interestCollected30d} decimals={2} />
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 font-bold ring-1 ring-inset tabular-nums ${delinquencyTone(row.delinquencyRatePct)}`}
                        >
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
      )}

      {showPortfolios && (
        <section
          aria-labelledby="payment-risk-title"
          className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
        >
          <div className="flex items-start gap-3.5">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
              <CalendarClock className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 id="payment-risk-title" className="text-[15px] font-bold text-text-primary">
                Riesgo por día de pago
              </h2>
              <p className="mt-0.5 text-xs text-text-muted">
                Los ocho días con mayor concentración de mora.
              </p>
            </div>
          </div>
          {paymentRisk.length === 0 ? (
            <div className="mt-5">
              <EmptyState
                title="Sin riesgo por día registrado"
                detail="No hay préstamos activos agrupados por día de pago."
              />
            </div>
          ) : (
            <ul className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {paymentRisk.map((row) => {
                const risk = Math.round(row.delinquencyRatePct);
                return (
                  <li
                    key={row.day}
                    className="rounded-2xl border border-border-soft bg-surface-subtle/60 p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <Link
                          href={`/prestamos?paymentDay=${row.day}`}
                          className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg py-2 text-sm font-bold text-primary hover:text-primary-hover ${actionMotionClass}`}
                        >
                          Día {row.day}
                          <ArrowRight className="size-3.5" aria-hidden="true" />
                        </Link>
                        <p className="text-xs text-text-muted tabular-nums">
                          {row.overdueLoans}/{row.activeLoans} en atraso
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ring-inset tabular-nums ${delinquencyTone(row.delinquencyRatePct)}`}
                      >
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
                        className={`h-full rounded-full ${row.delinquencyRatePct > 25 ? 'bg-state-danger' : row.delinquencyRatePct >= 10 ? 'bg-state-warning' : 'bg-action-primary'}`}
                        style={{ width: `${clampPercent(risk)}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

export function BusinessIntelligencePanel({
  section = 'all',
  investorsSummary = null,
  portfolioBalance = 0,
}: BusinessIntelligencePanelProps = {}) {
  const { can } = usePermissions();

  if (!can('reports.viewFinancial')) return null;

  return (
    <BusinessIntelligenceContent
      section={section}
      investorsSummary={investorsSummary}
      portfolioBalance={portfolioBalance}
    />
  );
}
