'use client';

import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  BarChart3,
  CalendarDays,
  Download,
  Landmark,
  Percent,
  RefreshCw,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  getCashFlowProjection,
  getCollectorSettlement,
  getProfitLossReport,
  type DashboardOverview,
  type UpcomingPayment,
} from '@/lib/api/dashboard';
import { useAuth } from '@/lib/auth-context';
import { usePermissions } from '@/lib/use-permissions';
import { formatDop } from '@/lib/currency';
import { downloadWorkbookXlsx } from '@/lib/excel-io';
import { useClientCache } from '@/lib/use-client-cache';
import { cn } from '@/lib/utils';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';
import { actionMotionClass } from '@/components/ui/visual-system';
import {
  buildExecutiveReportWorkbook,
  compactMoney,
  getPnlDateRange,
  normalizeCashFlow,
  normalizePnl,
  normalizeSettlement,
  toIsoDate,
  type NormalizedCashFlow,
  type NormalizedPnl,
  type NormalizedSettlement,
  type PnlPreset,
} from './reports-export.helpers';

const tooltipStyle = {
  background: 'var(--card)',
  color: 'var(--text-primary)',
  border: '1px solid var(--border-soft)',
  borderRadius: 'var(--radius-control)',
};
const axisTick = { fill: 'var(--text-muted)', fontSize: 11 };
// ---------------------------------------------------------------------------
// Shared presentational pieces
// ---------------------------------------------------------------------------

function PanelError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-state-danger/25 bg-state-danger-bg px-5 py-4 text-sm font-semibold text-state-danger"
    >
      <span className="flex items-center gap-2">
        <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
        {message}
      </span>
      <button
        type="button"
        onClick={onRetry}
        className={cn('inline-flex h-9 items-center gap-1.5 rounded-full bg-card px-3.5 text-xs font-semibold text-text-primary shadow-soft hover:bg-surface-subtle', actionMotionClass)}
      >
        <RefreshCw className="size-3.5" aria-hidden="true" />
        Reintentar
      </button>
    </div>
  );
}

function PanelEmpty({ message }: { message: string }) {
  return (
    <div
      role="status"
      className="mt-5 flex flex-col items-center justify-center gap-2 rounded-2xl bg-surface-subtle/60 px-5 py-8 text-center"
    >
      <BarChart3 className="size-7 text-text-muted" aria-hidden="true" />
      <p className="text-sm text-text-muted">{message}</p>
    </div>
  );
}

function PanelSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" aria-busy="true" className="mt-5 space-y-4">
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="space-y-2.5 rounded-2xl bg-surface-subtle/60 p-4">
            <SkeletonBone className="h-3 w-24" />
            <SkeletonBone className="h-6 w-28" />
          </div>
        ))}
      </div>
      <div className="space-y-3 rounded-2xl bg-surface-subtle/40 p-4">
        {Array.from({ length: rows }).map((_, index) => (
          <SkeletonBone key={index} className="h-4 w-full" />
        ))}
      </div>
    </div>
  );
}

const dateInputClass =
  'h-10 rounded-full border border-border-soft bg-surface-subtle px-3 text-xs font-semibold text-text-primary outline-none transition focus:border-primary/40 focus:bg-card focus:ring-2 focus:ring-primary/15';

function KpiCard({
  label,
  icon,
  tone = 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300',
  footer,
  children,
}: {
  label: string;
  icon: ReactNode;
  tone?: string;
  footer?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn('min-w-0 overflow-hidden rounded-2xl p-4', tone)}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold">{label}</p>
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-card/60">
          {icon}
        </span>
      </div>
      <div className="mt-2 break-words text-xl font-bold tracking-tight tabular-nums">
        {children}
      </div>
      {footer ? <p className="-mx-4 -mb-4 mt-3 border-t border-current/10 bg-current/5 px-4 py-2 text-[11px] font-medium">{footer}</p> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export interface SmartFinancialPanelsProps {
  overview: DashboardOverview | null;
  section?: 'all' | 'pnl' | 'cashflow' | 'settlement';
  hideHeader?: boolean;
  upcomingPayments?: UpcomingPayment[];
}

export function SmartFinancialPanels({
  overview,
  section = 'all',
  hideHeader = false,
  upcomingPayments,
}: SmartFinancialPanelsProps) {
  const { user } = useAuth();
  const { can } = usePermissions();
  const isAdmin = can('reports.viewFinancial');
  const canSettlement = can('reports.viewOperational');
  const canExport = can('reports.export');
  const showPnl = Boolean(user) && isAdmin && (section === 'all' || section === 'pnl');
  const showCash = Boolean(user) && isAdmin && (section === 'all' || section === 'cashflow');
  const showSettlement = Boolean(user) && canSettlement && (section === 'all' || section === 'settlement');
  const canCollect = can('payments.create');

  const today = useMemo(() => toIsoDate(new Date()), []);
  const [preset, setPreset] = useState<PnlPreset | null>('this_month');
  const [from, setFrom] = useState(() => getPnlDateRange('this_month').from);
  const [to, setTo] = useState(() => toIsoDate(new Date()));
  const [days, setDays] = useState<7 | 15 | 30>(30);
  const [settlementDate, setSettlementDate] = useState(() => toIsoDate(new Date()));
  const [exportError, setExportError] = useState('');
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayIso = toIsoDate(yesterday);

  const pnlKey = showPnl ? `reportes:pnl:${from}:${to}` : 'reportes:pnl:disabled';
  const {
    data: pnlData,
    loading: pnlLoading,
    error: pnlError,
    retry: retryPnl,
  } = useClientCache<NormalizedPnl | null>(
    pnlKey,
    async () => {
      if (!showPnl) return null;
      const report = await getProfitLossReport(from, to);
      return report ? normalizePnl(report) : null;
    },
    60_000,
    'No se pudo cargar el estado de resultados.',
  );

  const cashKey = showCash ? `reportes:cashflow:${days}` : 'reportes:cashflow:disabled';
  const {
    data: cashData,
    loading: cashLoading,
    error: cashError,
    retry: retryCash,
  } = useClientCache<(NormalizedCashFlow & { hasBalanceProjection: boolean }) | null>(
    cashKey,
    async () => {
      if (!showCash) return null;
      const report = await getCashFlowProjection(days);
      if (!report) return null;
      const hasBalanceProjection = [report.openingBalance, report.projectedEndingBalance].every(
        (value: unknown) =>
          (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) &&
          Number.isFinite(Number(value)),
      );
      return { ...normalizeCashFlow(report), hasBalanceProjection };
    },
    60_000,
    'No se pudo cargar la proyección de flujo de caja.',
  );

  const settlementKey = showSettlement
    ? `reportes:settlement:${settlementDate}`
    : 'reportes:settlement:disabled';
  const {
    data: settlementData,
    loading: settlementLoading,
    error: settlementError,
    retry: retrySettlement,
  } = useClientCache<NormalizedSettlement | null>(
    settlementKey,
    async () => {
      if (!showSettlement) return null;
      const report = await getCollectorSettlement(settlementDate);
      return report ? normalizeSettlement(report) : null;
    },
    60_000,
    'No se pudo cargar el cuadre de cobradores.',
  );

  const chartData = useMemo(
    () =>
      (cashData?.days ?? []).map((day) => ({
        label: day.date.length === 10 ? `${day.date.slice(8, 10)}/${day.date.slice(5, 7)}` : day.date,
        expectedInflow: day.expectedInflow,
        expectedInvestorOutflow: day.expectedInvestorOutflow,
      })),
    [cashData],
  );

  if (!user || (!showPnl && !showCash && !showSettlement)) return null;

  function handleExport() {
    if (!canExport) return;
    try {
      setExportError('');
      downloadWorkbookXlsx(
        `reportes-iwm-${today}.xlsx`,
        buildExecutiveReportWorkbook({
          overview,
          pnl: showPnl && !pnlError ? pnlData : null,
          cash: showCash && !cashError ? cashData : null,
          settlement: showSettlement && !settlementError ? settlementData : null,
        }),
      );
    } catch {
      setExportError('No se pudo generar el archivo de Excel. Inténtalo nuevamente.');
    }
  }

  return (
    <section aria-label="Reportes financieros avanzados" className="space-y-6">
      {!hideHeader && <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-bold tracking-tight text-text-primary">
            Reportes financieros
          </h2>
          <p className="mt-1 text-xs text-text-muted">
            Estado de resultados, flujo de caja proyectado y cuadre de cobradores.
          </p>
        </div>
        {canExport && (
          <button
            type="button"
            onClick={handleExport}
            className={cn('inline-flex h-11 items-center gap-2 rounded-full bg-action-primary px-5 text-sm font-semibold text-action-foreground shadow-action hover:bg-action-primary-hover', actionMotionClass)}
          >
            <Download className="size-4" aria-hidden="true" />
            Exportar Excel (.xlsx)
          </button>
        )}
      </div>}

      {!hideHeader && exportError ? (
        <div
          role="alert"
          className="rounded-2xl border border-state-danger/25 bg-state-danger-bg px-4 py-3 text-xs font-semibold text-state-danger"
        >
          {exportError}
        </div>
      ) : null}

      {showPnl ? (
        <>
          {/* Estado de Resultados */}
          <section
            aria-labelledby="pnl-title"
            className="rounded-panel border border-border-soft/70 bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                  <TrendingUp className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 id="pnl-title" className="text-[15px] font-bold">
                    Estado de Resultados (Ganancia Neta)
                  </h2>
                  <p className="mt-1 text-xs text-text-muted">
                    Ingresos, gastos y utilidad neta del período seleccionado.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-text-muted">
                  Desde
                  <input
                    type="date"
                    value={from}
                    max={to || undefined}
                    onChange={(event) => { setPreset(null); setFrom(event.target.value); }}
                    className={dateInputClass}
                  />
                </label>
                <label className="flex items-center gap-2 text-xs font-semibold text-text-muted">
                  Hasta
                  <input
                    type="date"
                    value={to}
                    min={from || undefined}
                    onChange={(event) => { setPreset(null); setTo(event.target.value); }}
                    className={dateInputClass}
                  />
                </label>
              </div>
            </div>

            <div role="group" aria-label="Período del estado de resultados" className="mt-4 flex w-fit max-w-full flex-wrap gap-1 rounded-2xl bg-surface-subtle p-1 sm:rounded-full">
              {([
                ['this_month', 'Este mes'],
                ['last_month', 'Mes anterior'],
                ['last_90d', 'Últimos 90 días'],
                ['this_year', 'Este año'],
              ] as const).map(([value, label]) => (
                <button key={value} type="button" aria-pressed={preset === value}
                  onClick={() => { const range = getPnlDateRange(value); setPreset(value); setFrom(range.from); setTo(range.to); }}
                  className={cn('h-11 rounded-full px-3.5 text-xs font-semibold', actionMotionClass,
                    preset === value ? 'bg-action-primary text-action-foreground hover:bg-action-primary-hover' : 'text-text-secondary hover:bg-card')}>
                  {label}
                </button>
              ))}
            </div>

            {pnlError ? (
              <div className="mt-4">
                <PanelError message={pnlError} onRetry={retryPnl} />
              </div>
            ) : null}

            {pnlLoading && !pnlData ? (
              <PanelSkeleton rows={4} />
            ) : pnlData ? (
              <>
                <div className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
                  <KpiCard
                    label="Ingresos totales"
                    icon={<Landmark className="size-4" aria-hidden="true" />}
                  >
                    <ScaledMoney value={pnlData.totalIncome} decimals={2} />
                  </KpiCard>
                  <KpiCard
                    label="Gastos totales"
                    icon={<Wallet className="size-4" aria-hidden="true" />}
                    tone="bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
                  >
                    <ScaledMoney value={pnlData.totalExpenses} decimals={2} />
                  </KpiCard>
                  <KpiCard
                    label="Ganancia neta"
                    icon={<TrendingUp className="size-4" aria-hidden="true" />}
                    footer={pnlData.netProfit >= 0 ? 'Resultado positivo del período' : 'Gastos superiores a los ingresos'}
                    tone={
                      pnlData.netProfit >= 0
                        ? 'bg-state-success-bg text-state-success'
                        : 'bg-state-danger-bg text-state-danger'
                    }
                  >
                    <span
                      className={
                        pnlData.netProfit >= 0 ? 'text-state-success' : 'text-state-danger'
                      }
                    >
                      <ScaledMoney
                        value={pnlData.netProfit}
                        decimals={2}
                        sign={pnlData.netProfit < 0 ? '−' : undefined}
                      />
                    </span>
                  </KpiCard>
                  <KpiCard
                    label="Margen neto"
                    icon={<Percent className="size-4" aria-hidden="true" />}
                    tone="bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300"
                  >
                    <span
                      className={
                        pnlData.netMarginPct >= 0 ? 'text-text-primary' : 'text-state-danger'
                      }
                    >
                      {pnlData.netMarginPct.toFixed(1)}%
                    </span>
                  </KpiCard>
                </div>

                <div className="mt-5 rounded-2xl border border-border-soft p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <h3 className="font-bold text-text-primary">Ingresos vs. Gastos</h3>
                    <span className="tabular-nums text-text-secondary">Ingresos {compactMoney(pnlData.totalIncome)} · Gastos {compactMoney(pnlData.totalExpenses)}</span>
                  </div>
                  <div role="img" aria-label={`Ingresos ${formatDop(pnlData.totalIncome)} frente a gastos ${formatDop(pnlData.totalExpenses)}`} className="flex h-3 overflow-hidden rounded-full bg-surface-subtle">
                    <span className="bg-action-primary" style={{ width: `${Math.max(0, pnlData.totalIncome) / (Math.max(0, pnlData.totalIncome) + Math.max(0, pnlData.totalExpenses) || 1) * 100}%` }} />
                    <span className="bg-state-danger" style={{ width: `${Math.max(0, pnlData.totalExpenses) / (Math.max(0, pnlData.totalIncome) + Math.max(0, pnlData.totalExpenses) || 1) * 100}%` }} />
                  </div>
                </div>

                <div className="mt-5 grid gap-4 lg:grid-cols-2">
                  <div className="rounded-2xl bg-surface-subtle/50 p-4">
                    <h3 className="-mx-4 -mt-4 rounded-t-2xl bg-emerald-100 px-4 py-3 text-xs font-bold uppercase tracking-wide text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
                      Ingresos
                    </h3>
                    <dl className="mt-3 space-y-2.5 text-sm">
                      {[
                        { label: 'Intereses cobrados', value: pnlData.interestCollected },
                        { label: 'Moras cobradas', value: pnlData.lateFeesCollected },
                        { label: 'Gastos de cierre', value: pnlData.closingFeesCollected },
                        { label: 'Otros ingresos', value: pnlData.otherIncome },
                      ].map((row) => (
                        <div key={row.label} className="flex items-baseline justify-between gap-3">
                          <dt className="text-text-secondary">{row.label}</dt>
                          <dd className="font-semibold text-text-primary">
                            <ScaledMoney value={row.value} decimals={2} />
                          </dd>
                        </div>
                      ))}
                      <div className="flex items-baseline justify-between gap-3 border-t border-border-soft pt-3">
                        <dt className="font-bold text-text-primary">Total ingresos</dt>
                        <dd className="font-bold text-state-success">
                          <ScaledMoney value={pnlData.totalIncome} decimals={2} />
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="rounded-2xl bg-surface-subtle/50 p-4">
                    <h3 className="-mx-4 -mt-4 rounded-t-2xl bg-rose-100 px-4 py-3 text-xs font-bold uppercase tracking-wide text-rose-800 dark:bg-rose-500/15 dark:text-rose-300">
                      Gastos
                    </h3>
                    <dl className="mt-3 space-y-2.5 text-sm">
                      <div className="flex items-baseline justify-between gap-3">
                        <dt className="text-text-secondary">Rendimientos a inversionistas</dt>
                        <dd className="font-semibold text-text-primary">
                          <ScaledMoney value={pnlData.investorInterestPaid} decimals={2} />
                        </dd>
                      </div>
                      {pnlData.expensesByCategory.length === 0 ? (
                        <div>
                          <dt className="text-text-secondary">Gastos operativos por categoría</dt>
                          <dd className="mt-1 text-xs text-text-muted">
                            Sin gastos operativos por categoría en el período.
                          </dd>
                        </div>
                      ) : (
                        pnlData.expensesByCategory.map((category) => (
                          <div
                            key={category.category}
                            className="flex items-baseline justify-between gap-3 pl-3"
                          >
                            <dt className="flex flex-wrap items-center gap-2 text-text-secondary">{category.category}
                              <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                                {(pnlData.totalExpenses > 0 ? category.amount / pnlData.totalExpenses * 100 : 0).toFixed(1)}%
                              </span>
                            </dt>
                            <dd className="font-semibold text-text-primary">
                              <ScaledMoney value={category.amount} decimals={2} />
                            </dd>
                          </div>
                        ))
                      )}
                      <div className="flex items-baseline justify-between gap-3 border-t border-border-soft pt-3">
                        <dt className="font-bold text-text-primary">Total gastos</dt>
                        <dd className="font-bold text-state-danger">
                          <ScaledMoney value={pnlData.totalExpenses} decimals={2} />
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>
              </>
            ) : !pnlError ? (
              <PanelEmpty message="No hay datos del estado de resultados para el rango seleccionado." />
            ) : null}
          </section>

        </>
      ) : null}

      {showCash ? (
        <>
          {/* Proyección de Flujo de Caja */}
          <section
            aria-labelledby="cashflow-title"
            className="rounded-panel border border-border-soft/70 bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                  <BarChart3 className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 id="cashflow-title" className="text-[15px] font-bold">
                    Proyección de Flujo de Caja
                  </h2>
                  <p className="mt-1 text-xs text-text-muted">
                    Cobros esperados frente a pagos a inversionistas por día.
                  </p>
                </div>
              </div>
              <div
                role="group"
                aria-label="Ventana de proyección"
                className="inline-flex items-center gap-1 rounded-full bg-surface-subtle p-1"
              >
                {([7, 15, 30] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={days === option}
                    onClick={() => setDays(option)}
                    className={cn(
                      'h-11 rounded-full px-3.5 text-xs font-bold',
                      actionMotionClass,
                      days === option
                        ? 'bg-action-primary text-action-foreground shadow-soft hover:bg-action-primary-hover'
                        : 'text-text-secondary hover:text-primary',
                    )}
                  >
                    {option} días
                  </button>
                ))}
              </div>
            </div>

            {cashError ? (
              <div className="mt-4">
                <PanelError message={cashError} onRetry={retryCash} />
              </div>
            ) : null}

            {cashLoading && !cashData ? (
              <PanelSkeleton rows={5} />
            ) : cashData ? (
              <>
                <div className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
                  <KpiCard
                    label="Cobros esperados"
                    icon={<Wallet className="size-4" aria-hidden="true" />}
                  >
                    <ScaledMoney value={cashData.totalExpectedInflow} decimals={2} />
                  </KpiCard>
                  <KpiCard
                    label="Pagos a inversionistas"
                    icon={<Users className="size-4" aria-hidden="true" />}
                    tone="bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
                  >
                    <ScaledMoney value={cashData.totalExpectedInvestorOutflow} decimals={2} />
                  </KpiCard>
                  <KpiCard
                    label="Flujo neto proyectado"
                    icon={<TrendingUp className="size-4" aria-hidden="true" />}
                    tone={
                      cashData.netProjected >= 0
                        ? 'bg-state-success-bg text-state-success'
                        : 'bg-state-danger-bg text-state-danger'
                    }
                  >
                    <span
                      className={
                        cashData.netProjected >= 0 ? 'text-state-success' : 'text-state-danger'
                      }
                    >
                      <ScaledMoney
                        value={cashData.netProjected}
                        decimals={2}
                        sign={cashData.netProjected < 0 ? '−' : undefined}
                      />
                    </span>
                  </KpiCard>
                  <KpiCard
                    label="Atraso acumulado"
                    icon={<AlertTriangle className="size-4" aria-hidden="true" />}
                    tone="bg-state-warning-bg text-state-warning"
                  >
                    <ScaledMoney value={cashData.overdueBacklog} decimals={2} />
                  </KpiCard>
                </div>

                {cashData.hasBalanceProjection ? (
                  <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-sky-50 px-4 py-3 text-xs text-sky-800 dark:bg-sky-500/10 dark:text-sky-300 sm:w-fit sm:rounded-full">
                    <span>Saldo inicial <span className="font-semibold tabular-nums"><ScaledMoney value={cashData.openingBalance} decimals={2} sign={cashData.openingBalance < 0 ? '−' : undefined} /></span></span>
                    <span className="font-bold tabular-nums">Saldo proyectado <ScaledMoney value={cashData.projectedEndingBalance} decimals={2} sign={cashData.projectedEndingBalance < 0 ? '−' : undefined} /></span>
                  </div>
                ) : null}

                {chartData.length === 0 ? (
                  <PanelEmpty message="No hay proyección de flujo para la ventana seleccionada." />
                ) : (
                  <>
                    <div className="mb-3 mt-5 flex flex-wrap gap-4 text-xs text-text-secondary">
                      <span className="flex items-center gap-2">
                        <span className="size-2 rounded-full bg-action-primary" />
                        Cobros esperados
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="size-2 rounded-full bg-state-danger" />
                        Pagos a inversionistas
                      </span>
                    </div>
                    <div
                      className="h-72 w-full tabular-nums"
                      role="img"
                      aria-label="Comparación diaria de cobros esperados y pagos a inversionistas"
                    >
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={chartData}
                          margin={{ top: 8, right: 8, left: 4, bottom: 0 }}
                        >
                          <CartesianGrid
                            stroke="var(--border-soft)"
                            strokeDasharray="3 3"
                            vertical={false}
                          />
                          <XAxis
                            dataKey="label"
                            tickLine={false}
                            axisLine={false}
                            tick={axisTick}
                            minTickGap={20}
                          />
                          <YAxis
                            width={64}
                            tickLine={false}
                            axisLine={false}
                            tickFormatter={(value) => compactMoney(Number(value))}
                            tick={axisTick}
                          />
                          <Tooltip
                            contentStyle={tooltipStyle}
                            cursor={{ fill: 'var(--surface-subtle)' }}
                            formatter={(value, name) => [formatDop(Number(value), { decimals: 2 }), name]}
                          />
                          <Bar
                            dataKey="expectedInflow"
                            name="Cobros esperados"
                            fill="var(--action-primary)"
                            radius={[6, 6, 0, 0]}
                            maxBarSize={22}
                          />
                          <Bar
                            dataKey="expectedInvestorOutflow"
                            name="Pagos a inversionistas"
                            fill="var(--state-danger)"
                            radius={[6, 6, 0, 0]}
                            maxBarSize={22}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </>
                )}
              </>
            ) : !cashError ? (
              <PanelEmpty message="No hay datos de proyección de flujo disponibles." />
            ) : null}
          </section>

          {upcomingPayments && upcomingPayments.length > 0 ? (
            <section aria-labelledby="upcoming-payments-title" className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
              <h3 id="upcoming-payments-title" className="text-[15px] font-bold text-text-primary">Próximos vencimientos de cobro</h3>
              <ul className="mt-3 divide-y divide-border-soft">
                {[...upcomingPayments].sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 6).map((payment) => (
                  <li key={payment.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-semibold text-text-primary">{payment.clientName}</p>
                      <time dateTime={payment.dueDate} className="mt-1 block text-xs tabular-nums text-text-muted">{payment.dueDate.slice(0, 10).split('-').reverse().join('/')}</time>
                    </div>
                    <span className="text-sm font-bold tabular-nums text-text-primary"><ScaledMoney value={payment.amount} decimals={2} /></span>
                    {canCollect ? <Link href={`/prestamos/cobrar?loanId=${encodeURIComponent(payment.loanId)}`}
                      aria-label={`Cobrar a ${payment.clientName}`}
                      className={cn('inline-flex h-9 items-center rounded-full bg-primary-soft px-4 text-xs font-semibold text-primary hover:bg-primary-border', actionMotionClass)}>Cobrar</Link> : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      ) : null}

      {showSettlement ? (
        <section
          aria-labelledby="settlement-title"
          className="rounded-panel border border-border-soft/70 bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">
                <CalendarDays className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h2 id="settlement-title" className="text-[15px] font-bold">
                  Cuadre y Comisiones de Cobradores
                </h2>
                <p className="mt-1 text-xs text-text-muted">
                  Cobros por método de pago y comisión estimada por cobrador.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div role="group" aria-label="Día del cuadre" className="inline-flex gap-1 rounded-full bg-surface-subtle p-1">
                {([['Hoy', today], ['Ayer', yesterdayIso]] as const).map(([label, date]) => (
                  <button key={label} type="button" aria-pressed={settlementDate === date} onClick={() => setSettlementDate(date)}
                    className={cn('h-11 rounded-full px-4 text-xs font-semibold', actionMotionClass,
                      settlementDate === date ? 'bg-action-primary text-action-foreground hover:bg-action-primary-hover' : 'text-text-secondary hover:bg-card')}>{label}</button>
                ))}
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-text-muted">
                Fecha
                <input
                  type="date"
                  value={settlementDate}
                  onChange={(event) => setSettlementDate(event.target.value)}
                  className={dateInputClass}
                />
              </label>
            </div>
          </div>

          {settlementError ? (
            <div className="mt-4">
              <PanelError message={settlementError} onRetry={retrySettlement} />
            </div>
          ) : null}

          {settlementLoading && !settlementData ? (
            <PanelSkeleton rows={4} />
          ) : settlementData ? (
            <>
              <div className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
                <KpiCard label="Total cobrado" icon={<Landmark className="size-4" aria-hidden="true" />}><ScaledMoney value={settlementData.totalCollected} decimals={2} /></KpiCard>
                <KpiCard label="Efectivo" icon={<Wallet className="size-4" aria-hidden="true" />} tone="bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300"><ScaledMoney value={settlementData.totalCash} decimals={2} /></KpiCard>
                <KpiCard label="Transferencia" icon={<RefreshCw className="size-4" aria-hidden="true" />} tone="bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300"><ScaledMoney value={settlementData.totalTransfer} decimals={2} /></KpiCard>
                <KpiCard label="Comisiones estimadas" icon={<Percent className="size-4" aria-hidden="true" />} tone="bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"><ScaledMoney value={settlementData.totalCommissions} decimals={2} /></KpiCard>
              </div>
              {settlementData.collectors.length > 0 ? (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-border-soft text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                        <th className="py-2.5 pr-3 font-semibold">Cobrador</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Cobros (#)</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Efectivo</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Transferencia</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Total cobrado</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Tasa comisión (%)</th>
                        <th className="py-2.5 pl-3 text-right font-semibold">
                          Comisión estimada (RD$)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-soft">
                      {settlementData.collectors.map((collector, index) => (
                        <tr key={collector.id} className="hover:bg-surface-subtle">
                          <td className="py-3 pr-3 font-semibold text-text-primary">
                            <span className="flex items-center gap-2.5">
                              <span aria-hidden="true" className={cn('flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold', [
                                'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
                                'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
                                'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
                              ][index % 3])}>{collector.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toLocaleUpperCase('es')}</span>
                              {collector.name}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums text-text-secondary">
                            {collector.paymentsCount}
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums">
                            <ScaledMoney value={collector.cashCollected} decimals={2} />
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums">
                            <ScaledMoney value={collector.transferCollected} decimals={2} />
                          </td>
                          <td className="px-3 py-3 text-right font-semibold tabular-nums">
                            <ScaledMoney value={collector.totalCollected} decimals={2} />
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums text-text-secondary">
                            {collector.commissionRate.toFixed(2)}%
                          </td>
                          <td className="py-3 pl-3 text-right font-semibold tabular-nums">
                            <ScaledMoney value={collector.estimatedCommission} decimals={2} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-border-soft font-bold text-text-primary">
                        <td className="py-3 pr-3">Totales</td>
                        <td className="px-3 py-3 text-right tabular-nums">
                          {settlementData.collectors.reduce(
                            (sum, item) => sum + item.paymentsCount,
                            0,
                          )}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">
                          <ScaledMoney value={settlementData.totalCash} decimals={2} />
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">
                          <ScaledMoney value={settlementData.totalTransfer} decimals={2} />
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">
                          <ScaledMoney value={settlementData.totalCollected} decimals={2} />
                        </td>
                        <td className="px-3 py-3 text-right text-text-muted">—</td>
                        <td className="py-3 pl-3 text-right tabular-nums">
                          <ScaledMoney value={settlementData.totalCommissions} decimals={2} />
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              ) : <PanelEmpty message="No hay cobradores registrados para la fecha seleccionada." />}
            </>
          ) : !settlementError ? (
            <PanelEmpty message="No hay cobradores registrados para la fecha seleccionada." />
          ) : null}
        </section>
      ) : null}
    </section>
  );
}
