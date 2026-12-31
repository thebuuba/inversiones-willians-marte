'use client';

import { useState } from 'react';
import {
  AlertTriangle,
  Download,
  Landmark,
  Loader2,
  Printer,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import { ReportsOverviewSections } from '@/components/reports/reports-overview-sections';
import { SmartFinancialPanels } from '@/components/reports/smart-financial-panels';
import { BusinessIntelligencePanel } from '@/components/reports/business-intelligence-panel';
import {
  buildExecutiveReportWorkbook,
  normalizeCashFlow,
  normalizePnl,
  normalizeSettlement,
  toIsoDate,
} from '@/components/reports/reports-export.helpers';
import { downloadWorkbookXlsx } from '@/lib/excel-io';
import {
  getBusinessIntelligence,
  getCashFlowProjection,
  getCollectorSettlement,
  getDashboardHome,
  getDashboardOverview,
  getProfitLossReport,
} from '@/lib/api/dashboard';
import { usePermissions } from '@/lib/use-permissions';
import { useShortcutAction } from '@/lib/use-keyboard-shortcuts';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import { actionMotionClass } from '@/components/ui/visual-system';
import { toast } from '@/lib/toast';
import { useClientCache } from '@/lib/use-client-cache';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';

type ReportTab = 'resumen' | 'resultados' | 'flujo' | 'carteras' | 'cobradores';

const secondaryButtonClass = `inline-flex h-10 items-center gap-2 rounded-full border border-border-soft bg-card px-4 text-xs font-semibold text-text-primary shadow-card hover:bg-surface-subtle ${actionMotionClass}`;

export default function ReportesPage() {
  const { can } = usePermissions();
  const canFinancial = can('reports.viewFinancial');
  const canOperational = can('reports.viewOperational');
  const canExport = can('reports.export');
  const canViewInvestors = can('investors.view') || can('dashboard.viewInvestorsWidget');

  const { data: overview, loading, error, retry } = useClientCache(
    'dashboard-overview',
    getDashboardOverview,
    60_000,
  );

  const { data: investorsSummary } = useClientCache(
    canViewInvestors ? 'reports:home-investors:v1' : 'reports:home-investors:disabled',
    async () => (canViewInvestors ? (await getDashboardHome()).investorsSummary : null),
    60_000,
  );

  const [activeTab, setActiveTab] = useState<ReportTab>('resumen');
  const [exporting, setExporting] = useState(false);

  useShortcutAction('print', () => window.print(), { enabled: Boolean(overview) });

  const aging = overview?.overdueAging ?? [];
  const overdue = aging.reduce((sum, bucket) => sum + bucket.amount, 0);
  const portfolioBalance = overview?.dashboard.portfolioBalance ?? 0;
  const healthyCapital = Math.max(0, portfolioBalance - overdue);
  const healthyPct =
    portfolioBalance > 0
      ? Math.max(0, Math.min(100, Math.round((healthyCapital / portfolioBalance) * 100)))
      : null;
  const activeLoans = overview?.dashboard.activeLoans ?? 0;
  const overdueLoans = overview?.dashboard.overdueLoans ?? 0;
  const moraPct = portfolioBalance > 0 ? Math.round((overdue / portfolioBalance) * 100) : 0;

  const dailyIncome = overview?.dailyIncome ?? [];
  const collected30d = dailyIncome.reduce(
    (sum, day) => sum + day.capital + day.interest + day.lateFee,
    0,
  );
  const monthly = (overview?.monthlyCollections ?? []).slice(0, 12);
  const collected12m = monthly.reduce((sum, month) => sum + month.collected, 0);
  const monthlyAverage = monthly.length > 0 ? collected12m / monthly.length : null;
  const prioritiesCount = overview?.collectionPriorities.length ?? 0;

  const tabs: Array<{ id: ReportTab; label: string; visible: boolean }> = [
    { id: 'resumen', label: 'Resumen', visible: true },
    { id: 'resultados', label: 'Resultados', visible: canFinancial },
    { id: 'flujo', label: 'Flujo y liquidez', visible: canFinancial },
    { id: 'carteras', label: 'Carteras y riesgo', visible: canFinancial },
    { id: 'cobradores', label: 'Cobradores', visible: canOperational },
  ];
  const visibleTabs = tabs.filter((item) => item.visible);
  const currentTab: ReportTab = visibleTabs.some((item) => item.id === activeTab)
    ? activeTab
    : 'resumen';

  async function handleExport() {
    if (exporting) return;
    setExporting(true);
    try {
      const today = toIsoDate(new Date());
      const monthStart = `${today.slice(0, 8)}01`;

      const [pnlResult, cashResult, settlementResult, biResult] = await Promise.allSettled([
        canFinancial ? getProfitLossReport(monthStart, today) : Promise.resolve(null),
        canFinancial ? getCashFlowProjection(30) : Promise.resolve(null),
        canOperational ? getCollectorSettlement(today) : Promise.resolve(null),
        canFinancial ? getBusinessIntelligence() : Promise.resolve(null),
      ]);

      const pnlRaw = pnlResult.status === 'fulfilled' ? pnlResult.value : null;
      const cashRaw = cashResult.status === 'fulfilled' ? cashResult.value : null;
      const settlementRaw = settlementResult.status === 'fulfilled' ? settlementResult.value : null;
      const biRaw = biResult.status === 'fulfilled' ? biResult.value : null;

      const sheets = buildExecutiveReportWorkbook({
        overview,
        pnl: pnlRaw ? normalizePnl(pnlRaw) : null,
        cash: cashRaw ? normalizeCashFlow(cashRaw) : null,
        settlement: settlementRaw ? normalizeSettlement(settlementRaw) : null,
        intelligence: biRaw,
        investors: investorsSummary,
      });

      downloadWorkbookXlsx(`reportes-iwm-${today}.xlsx`, sheets);
      toast.success('Reporte exportado en Excel.');
    } catch {
      toast.error('No se pudo exportar el reporte en Excel.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="min-h-screen w-full space-y-6 bg-page px-4 pb-10 pt-2 text-text-primary sm:px-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-text-primary sm:text-[28px]">
            Reportes
          </h1>
          {overview ? (
            <p className="mt-2 inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-full bg-primary-soft px-3.5 py-1.5 text-xs font-semibold text-primary tabular-nums">
              <span className="relative flex size-2 shrink-0" aria-hidden="true">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-action-primary opacity-60 motion-reduce:hidden" />
                <span className="relative inline-flex size-2 rounded-full bg-action-primary" />
              </span>
              <span>{overview.dashboard.activeLoans} préstamos activos</span>
              <span aria-hidden="true">·</span>
              <span>{overview.dashboard.totalClients} clientes</span>
            </p>
          ) : loading ? (
            <SkeletonBone className="mt-2 h-6 w-52 max-w-full rounded-full" />
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={retry}
            disabled={loading}
            className={secondaryButtonClass}
          >
            <RefreshCw
              className={loading ? 'size-4 animate-spin' : 'size-4'}
              aria-hidden="true"
            />
            Actualizar
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            disabled={!overview}
            className={secondaryButtonClass}
          >
            <Printer className="size-4" aria-hidden="true" />
            Imprimir
            <ShortcutBadge keys={['Mod', 'P']} />
          </button>

          {canExport && (
            <button
              type="button"
              onClick={handleExport}
              disabled={exporting}
              aria-busy={exporting}
              className={`inline-flex h-10 items-center gap-2 rounded-full bg-action-primary px-4 text-xs font-bold text-action-foreground shadow-action hover:bg-action-primary-hover ${actionMotionClass}`}
            >
              {exporting ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="size-4" aria-hidden="true" />
              )}
              Exportar Excel
            </button>
          )}
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-state-danger/25 bg-state-danger-bg px-5 py-4 text-sm font-semibold text-state-danger"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
            {error}
            {overview ? '. Se muestran los últimos datos disponibles.' : ''}
          </span>
          <button
            type="button"
            onClick={retry}
            disabled={loading}
            className={`inline-flex h-9 items-center gap-2 rounded-full bg-card px-4 text-xs font-semibold text-text-primary shadow-soft hover:bg-surface-subtle ${actionMotionClass}`}
          >
            <RefreshCw
              className={loading ? 'size-4 animate-spin' : 'size-4'}
              aria-hidden="true"
            />
            Reintentar
          </button>
        </div>
      )}

      {loading && !overview ? (
        <div role="status" aria-label="Cargando reportes" aria-busy="true" className="space-y-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1.4fr)_1fr_1fr_1fr]">
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                className="min-h-[196px] space-y-4 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
              >
                <SkeletonBone className="size-11 rounded-full" />
                <div className="space-y-2">
                  <SkeletonBone className="h-4 w-32" />
                  <SkeletonBone className="h-3 w-24" />
                </div>
                <SkeletonBone className="h-7 w-40 max-w-full" />
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <SkeletonBone className="h-11 w-28 rounded-full" />
            <SkeletonBone className="h-11 w-32 rounded-full" />
            <SkeletonBone className="h-11 w-36 rounded-full" />
          </div>
          <div className="space-y-4 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
            <SkeletonBone className="h-4 w-44" />
            <SkeletonBone className="h-64 w-full rounded-2xl" />
          </div>
        </div>
      ) : overview ? (
        <>
          <section
            aria-label="Indicadores ejecutivos de la cartera"
            className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1.4fr)_1fr_1fr_1fr]"
          >
            <article className="iwm-collection-hero-gradient relative flex h-full min-w-0 flex-col overflow-hidden rounded-panel p-5 text-action-foreground shadow-card">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-12 -top-16 size-52 rounded-full border-[26px] border-white/10"
              />
              <div className="relative flex items-start justify-between gap-3">
                <h2 className="text-sm font-semibold text-action-foreground/90">
                  Balance de cartera
                </h2>
                <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-primary tabular-nums">
                  {healthyPct ?? 0}% sana
                </span>
              </div>
              <p className="relative mt-3 break-words text-3xl font-bold tracking-tight tabular-nums">
                <ScaledMoney
                  value={portfolioBalance}
                  decimals={0}
                  prefixClassName="opacity-75"
                />
              </p>
              <div
                role="progressbar"
                aria-label="Salud de la cartera"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={healthyPct ?? 0}
                className="relative mt-4 h-2 overflow-hidden rounded-full bg-white/20"
              >
                <div
                  className="h-full rounded-full bg-white transition-all duration-500 motion-reduce:transition-none"
                  style={{ width: `${healthyPct ?? 0}%` }}
                />
              </div>
              <div className="relative mt-auto pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white/15 px-3.5 py-2">
                  <span className="flex flex-wrap items-baseline gap-2 text-xs">
                    <span className="font-medium text-action-foreground/85">Capital sano</span>
                    <strong className="text-sm font-bold tabular-nums">
                      <ScaledMoney
                        value={healthyCapital}
                        decimals={0}
                        prefixClassName="opacity-75"
                      />
                    </strong>
                  </span>
                  <span className="text-xs font-semibold text-action-foreground/85 tabular-nums">
                    {activeLoans} activos
                  </span>
                </div>
              </div>
            </article>

            <article className="flex h-full min-w-0 flex-col rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
              <div className="flex items-center gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                  <TrendingUp className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-[15px] font-bold text-text-primary">Recuperación</h2>
                  <p className="mt-0.5 text-xs text-text-muted">Cobrado últimos 30 días</p>
                </div>
              </div>
              <p className="mt-4 break-words text-2xl font-bold tracking-tight text-text-primary tabular-nums">
                <ScaledMoney value={collected30d} decimals={0} />
              </p>
              <div className="mt-auto pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-sky-50 px-3 py-2 text-xs dark:bg-sky-500/10">
                  <span className="font-medium text-text-muted">Últimos 12 meses</span>
                  <strong className="font-bold text-text-primary tabular-nums">
                    <ScaledMoney value={collected12m} decimals={0} />
                  </strong>
                </div>
              </div>
            </article>

            <article className="flex h-full min-w-0 flex-col rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
              <div className="flex items-center gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                  <AlertTriangle className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-[15px] font-bold text-text-primary">Mora vencida</h2>
                  <p className="mt-0.5 text-xs text-text-muted">Importe en atraso</p>
                </div>
              </div>
              <p className="mt-4 break-words text-2xl font-bold tracking-tight text-text-primary tabular-nums">
                <ScaledMoney value={overdue} decimals={0} />
              </p>
              <div className="mt-auto pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-rose-50 px-3 py-2 text-xs dark:bg-rose-500/10">
                  <span className="font-medium text-text-muted tabular-nums">
                    {overdueLoans} préstamos
                  </span>
                  <strong className="font-bold text-text-primary tabular-nums">
                    {moraPct}% de cartera
                  </strong>
                </div>
              </div>
            </article>

            <article className="flex h-full min-w-0 flex-col rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
              <div className="flex items-center gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">
                  <Landmark className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-[15px] font-bold text-text-primary">
                    {investorsSummary ? 'Pasivo inversionistas' : 'Promedio mensual'}
                  </h2>
                  <p className="mt-0.5 text-xs text-text-muted">
                    {investorsSummary ? 'Capital activo' : 'Recuperación media'}
                  </p>
                </div>
              </div>
              <p className="mt-4 break-words text-2xl font-bold tracking-tight text-text-primary tabular-nums">
                {investorsSummary ? (
                  <ScaledMoney value={investorsSummary.totalCapital} decimals={0} />
                ) : (
                  <ScaledMoney value={monthlyAverage ?? 0} decimals={0} />
                )}
              </p>
              <div className="mt-auto pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-violet-50 px-3 py-2 text-xs dark:bg-violet-500/10">
                  {investorsSummary ? (
                    <>
                      <span className="font-medium text-text-muted">Obligación mensual</span>
                      <strong className="font-bold text-text-primary tabular-nums">
                        <ScaledMoney value={investorsSummary.monthlyObligation} decimals={0} />
                      </strong>
                    </>
                  ) : (
                    <span className="font-medium text-text-muted tabular-nums">
                      {monthly.length} meses evaluados
                    </span>
                  )}
                </div>
              </div>
            </article>
          </section>

          <nav aria-label="Secciones de reportes" className="print:hidden">
            <div
              role="tablist"
              aria-label="Secciones de reportes"
              className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-border-soft/70 bg-card p-1.5 shadow-card dark:ring-1 dark:ring-white/5"
            >
              {visibleTabs.map((item) => {
                const selected = currentTab === item.id;
                return (
                  <button
                    key={item.id}
                    id={`reports-tab-${item.id}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`reports-panel-${item.id}`}
                    onClick={() => setActiveTab(item.id)}
                    className={`inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-full px-4 text-xs font-semibold ${actionMotionClass} ${
                      selected
                        ? 'bg-action-primary text-action-foreground shadow-sm shadow-emerald-500/20'
                        : 'text-text-primary hover:bg-surface-subtle'
                    }`}
                  >
                    {item.label}
                    {item.id === 'resumen' && prioritiesCount > 0 && (
                      <span
                        aria-label={`${prioritiesCount} prioridades de cobro`}
                        className={
                          selected
                            ? 'rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-primary tabular-nums'
                            : 'rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700 tabular-nums dark:bg-rose-500/15 dark:text-rose-300'
                        }
                      >
                        {prioritiesCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </nav>

          <div
            id={`reports-panel-${currentTab}`}
            role="tabpanel"
            aria-labelledby={`reports-tab-${currentTab}`}
          >
            {currentTab === 'resumen' && <ReportsOverviewSections overview={overview} />}

            {currentTab === 'resultados' && (
              <SmartFinancialPanels overview={overview} section="pnl" hideHeader />
            )}

            {currentTab === 'flujo' && (
              <div className="space-y-6">
                <BusinessIntelligencePanel section="liquidity" />
                <SmartFinancialPanels
                  overview={overview}
                  section="cashflow"
                  hideHeader
                  upcomingPayments={overview.upcomingPayments}
                />
              </div>
            )}

            {currentTab === 'carteras' && (
              <BusinessIntelligencePanel
                section="portfolios"
                investorsSummary={investorsSummary}
                portfolioBalance={portfolioBalance}
              />
            )}

            {currentTab === 'cobradores' && (
              <SmartFinancialPanels overview={overview} section="settlement" hideHeader />
            )}
          </div>
        </>
      ) : !error ? (
        <div
          role="status"
          className="rounded-panel border border-border-soft/70 bg-card p-6 text-sm text-text-muted shadow-card dark:ring-1 dark:ring-white/5"
        >
          No hay datos del reporte disponibles. Usa Actualizar para volver a consultar.
        </div>
      ) : null}
    </div>
  );
}
