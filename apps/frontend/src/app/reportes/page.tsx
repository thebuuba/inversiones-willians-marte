'use client';

import { AlertTriangle, BarChart3, CheckCircle2, Landmark, Printer, RefreshCw, ShieldCheck, TrendingUp } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { getDashboardOverview } from '@/lib/api/dashboard';
import { useClientCache } from '@/lib/use-client-cache';
import { formatDop } from '@/lib/currency';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { HeroSkeletonBone, SkeletonBone } from '@/components/ui/polymet-skeleton';
import { SmartFinancialPanels } from '@/components/reports/smart-financial-panels';
import { BusinessIntelligencePanel } from '@/components/reports/business-intelligence-panel';

const statusLabels: Record<string, { label: string; color: string }> = {
  CURRENT: { label: 'Al día', color: 'var(--state-success)' },
  PENDING: { label: 'Por vencer', color: 'var(--state-warning)' },
  LATE: { label: 'Atrasados', color: 'var(--state-warning-dot)' },
  EXPIRED: { label: 'Vencidos', color: 'var(--state-danger)' },
  PAID: { label: 'Pagados', color: 'var(--primary)' },
  WRITTEN_OFF: { label: 'Castigados', color: 'var(--text-muted)' },
};
const agingColors = ['var(--state-warning-dot)', 'var(--chart-interest)', 'var(--state-warning)', 'var(--state-danger-dot)', 'var(--chart-outflow)', 'var(--state-danger)'];
const incomeSeries = [
  { key: 'capital', label: 'Capital', color: 'var(--primary)' },
  { key: 'interest', label: 'Interés', color: 'var(--chart-interest)' },
  { key: 'lateFee', label: 'Mora', color: 'var(--state-danger)' },
] as const;
const tooltipStyle = { background: 'var(--card)', color: 'var(--text-primary)', border: '1px solid var(--border-soft)', borderRadius: 'var(--radius-control)' };
const axisTick = { fill: 'var(--text-muted)', fontSize: 11 };
const money = (value: number) => formatDop(value, { decimals: 2 });

function compactMoney(value: number) {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return 'RD$' + (value / 1_000_000).toFixed(1) + 'M';
  if (abs >= 1_000) return 'RD$' + Math.round(value / 1_000) + 'k';
  return formatDop(value, { decimals: 0 });
}

function ChartEmpty({ message }: { message: string }) {
  return (
    <div role="status" className="flex min-h-60 flex-col items-center justify-center gap-3 rounded-2xl bg-surface-subtle/60 p-6 text-center">
      <BarChart3 className="size-8 text-text-muted" aria-hidden="true" />
      <p className="text-sm text-text-muted">{message}</p>
    </div>
  );
}

export default function ReportesPage() {
  const { data: overview, loading, error, retry } = useClientCache('dashboard-overview', getDashboardOverview, 60_000);
  const aging = overview?.overdueAging ?? [];
  const overdue = aging.reduce((sum, bucket) => sum + bucket.amount, 0);
  const income = overview?.dailyIncome ?? [];
  const monthly = (overview?.monthlyCollections ?? []).slice(0, 12);
  const collected30d = income.reduce((sum, day) => sum + day.capital + day.interest + day.lateFee, 0);
  const collected12m = monthly.reduce((sum, m) => sum + m.collected, 0);
  const portfolioBalance = overview?.dashboard.portfolioBalance ?? 0;
  const healthyCapital = Math.max(0, portfolioBalance - overdue);
  const healthyPct = portfolioBalance > 0 ? Math.round((healthyCapital / portfolioBalance) * 100) : null;
  const monthlyAverage = monthly.length ? collected12m / monthly.length : null;
  const incomeTotals = income.reduce((totals, day) => ({
    capital: totals.capital + day.capital,
    interest: totals.interest + day.interest,
    lateFee: totals.lateFee + day.lateFee,
  }), { capital: 0, interest: 0, lateFee: 0 });
  const portfolio = overview?.portfolio ?? [];

  return (
    <div className="min-h-screen w-full space-y-6 bg-page px-4 pb-10 pt-2 text-text-primary sm:px-6">
      <header className="iwm-client-hero-gradient rounded-panel p-6 text-white shadow-xl shadow-teal-900/20">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Reportes</h1>
            <p className="mt-2 text-sm text-white/80">La salud de tu cartera y el ritmo de recuperación, en perspectiva.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3 print:hidden">
            <button type="button" onClick={retry} disabled={loading} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white/15 px-5 py-3 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/25 disabled:opacity-60">
              <RefreshCw className="size-4" aria-hidden="true" />Actualizar
            </button>
            <button type="button" onClick={() => window.print()} disabled={!overview} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-bold text-teal-900 shadow-soft transition hover:bg-white/90 disabled:opacity-60 print:hidden">
              <Printer className="size-4" aria-hidden="true" />Imprimir reporte
            </button>
          </div>
        </div>
        <dl className="mt-6 grid gap-5 border-t border-white/20 pt-5 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: 'Balance cartera', value: portfolioBalance, icon: Landmark },
            { label: 'Cartera saludable', value: healthyPct, icon: ShieldCheck, percentage: true },
            { label: 'Cobrado 30 días', value: collected30d, icon: CheckCircle2 },
            { label: 'Cobrado 12 meses', value: collected12m, icon: BarChart3 },
          ].map(({ label, value, icon: Icon, percentage }) => (
            <div key={label} className="min-w-0">
              <dt className="flex items-center gap-2 text-xs font-medium text-white/80"><Icon className="size-4" aria-hidden="true" />{label}</dt>
              <dd className="mt-2 break-words text-2xl font-bold tracking-tight tabular-nums" aria-busy={loading && !overview}>
                {loading && !overview ? (
                  <HeroSkeletonBone className="h-8 w-32 max-w-full rounded-full" />
                ) : overview && value !== null ? (
                  percentage ? value + '%' : <ScaledMoney value={value} decimals={2} />
                ) : (
                  '—'
                )}
              </dd>
            </div>
          ))}
        </dl>
      </header>

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-panel bg-state-danger-bg px-5 py-4 text-sm font-medium text-state-danger">
          <span className="flex items-center gap-2"><AlertTriangle className="size-4 shrink-0" aria-hidden="true" />{error}{overview ? '. Se muestran los últimos datos disponibles.' : ''}</span>
          <button type="button" onClick={retry} disabled={loading} className="inline-flex min-h-10 items-center gap-2 rounded-full bg-state-danger px-4 text-xs font-semibold text-white disabled:opacity-60">Reintentar</button>
        </div>
      )}

      {loading && !overview ? (
        <div role="status" aria-label="Cargando reportes" aria-busy="true" className="space-y-6">
          <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="space-y-3 rounded-panel bg-card p-5 shadow-card border border-border-soft/70 dark:ring-1 dark:ring-white/5">
                <SkeletonBone className="size-11 rounded-full" />
                <SkeletonBone className="h-3 w-24" />
                <SkeletonBone className="h-6 w-28" />
                <SkeletonBone className="h-2.5 w-36" />
              </div>
            ))}
          </div>
          <div className="grid gap-5 xl:grid-cols-12">
            <div className="space-y-4 rounded-panel bg-card p-5 shadow-card border border-border-soft/70 xl:col-span-7 dark:ring-1 dark:ring-white/5">
              <SkeletonBone className="h-4 w-40" />
              <SkeletonBone className="h-64 w-full rounded-2xl" />
            </div>
            <div className="space-y-4 rounded-panel bg-card p-5 shadow-card border border-border-soft/70 xl:col-span-5 dark:ring-1 dark:ring-white/5">
              <SkeletonBone className="h-4 w-36" />
              <SkeletonBone className="h-64 w-full rounded-2xl" />
            </div>
          </div>
        </div>
      ) : overview ? (
        <>
          <dl aria-label="Salud ejecutiva de la cartera" className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
            {[
              { label: 'Capital sano', value: healthyCapital, icon: ShieldCheck, tone: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300', note: 'Balance menos mora vencida' },
              { label: 'Mora vencida', value: overdue, icon: AlertTriangle, tone: 'bg-rose-500/12 text-rose-700 dark:text-rose-300', note: 'Importe pendiente por tramo' },
              { label: 'Índice de salud %', value: healthyPct, icon: CheckCircle2, tone: 'bg-primary-soft text-primary', note: 'Proporción del balance sano', percentage: true },
              { label: 'Promedio mensual', value: monthlyAverage, icon: TrendingUp, tone: 'bg-violet-500/12 text-violet-600 dark:text-violet-300', note: 'Sobre los meses disponibles' },
            ].map(({ label, value, icon: Icon, tone, note, percentage }) => (
              <div key={label} className="min-w-0 rounded-panel bg-card p-5 shadow-card border border-border-soft/70 dark:ring-1 dark:ring-white/5">
                <span className={'mb-4 flex size-11 items-center justify-center rounded-full ' + tone}><Icon className="size-5" aria-hidden="true" /></span>
                <dt className="text-xs font-semibold text-text-secondary">{label}</dt>
                <dd className="mt-2 break-words text-xl font-bold tracking-tight tabular-nums">{value === null ? '—' : percentage ? value + '%' : <ScaledMoney value={value} decimals={0} />}</dd>
                <p className="mt-1 text-xs leading-relaxed text-text-muted">{note}</p>
              </div>
            ))}
          </dl>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <section aria-labelledby="monthly-title" className="min-w-0 rounded-panel bg-card p-5 shadow-card border border-border-soft/70 xl:col-span-7 dark:ring-1 dark:ring-white/5">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary"><BarChart3 className="size-5" aria-hidden="true" /></span>
                  <div><h2 id="monthly-title" className="text-[15px] font-bold">Recuperación mensual</h2><p className="mt-1 text-xs text-text-muted">Cobrado frente a esperado · hasta 12 meses</p></div>
                </div>
                <span className="rounded-full bg-primary-soft px-3 py-1.5 text-xs font-bold text-primary tabular-nums"><ScaledMoney value={collected12m} decimals={0} /> cobrados</span>
              </div>
              {monthly.length === 0 ? <ChartEmpty message="No hay recuperación mensual registrada." /> : (
                <>
                  <div className="mb-3 flex gap-4 text-xs text-text-secondary">
                    <span className="flex items-center gap-2"><span className="size-2 rounded-full bg-primary" />Cobrado</span>
                    <span className="flex items-center gap-2"><span className="size-2 rounded-full bg-chart-muted" />Esperado</span>
                  </div>
                  <div className="h-72 w-full tabular-nums" role="img" aria-label="Comparación de cobros mensuales y montos esperados">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={monthly} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
                        <CartesianGrid stroke="var(--border-soft)" strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="month" tickLine={false} axisLine={false} tick={axisTick} />
                        <YAxis width={64} tickLine={false} axisLine={false} tickFormatter={(v) => compactMoney(Number(v))} tick={axisTick} />
                        <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'var(--surface-subtle)' }} formatter={(v, n) => [money(Number(v)), n]} />
                        <Bar dataKey="expected" name="Esperado" fill="var(--chart-muted)" radius={[6, 6, 0, 0]} maxBarSize={22} />
                        <Bar dataKey="collected" name="Cobrado" fill="var(--primary)" radius={[6, 6, 0, 0]} maxBarSize={22} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </>
              )}
            </section>

            <section aria-labelledby="aging-title" className="min-w-0 rounded-panel bg-card p-5 shadow-card border border-border-soft/70 xl:col-span-5 dark:ring-1 dark:ring-white/5">
              <div className="mb-5 flex items-center gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-state-danger-bg text-state-danger"><AlertTriangle className="size-5" aria-hidden="true" /></span>
                <div><h2 id="aging-title" className="text-[15px] font-bold">Antigüedad de mora</h2><p className="mt-1 text-xs text-text-muted">Distribución del importe vencido</p></div>
              </div>
              {overdue === 0 ? <ChartEmpty message="No hay mora registrada por antigüedad." /> : (
                <div className="space-y-5">
                  {aging.map((bucket, index) => {
                    const share = overdue > 0 ? Math.max(0, Math.min(100, bucket.amount / overdue * 100)) : 0;
                    return (
                      <div key={bucket.label}>
                        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-sm">
                          <span className="font-semibold text-text-secondary">{bucket.label}</span>
                          <strong className="font-bold tabular-nums"><ScaledMoney value={bucket.amount} decimals={2} /></strong>
                        </div>
                        <div role="progressbar" aria-label={bucket.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={share} aria-valuetext={money(bucket.amount) + ', ' + Math.round(share) + '% de la mora'} className="h-2 overflow-hidden rounded-full bg-surface-subtle">
                          <div className="h-full rounded-full" style={{ width: share + '%', background: agingColors[index % agingColors.length] }} />
                        </div>
                        <p className="mt-1.5 text-xs text-text-muted tabular-nums">{bucket.count} {bucket.count === 1 ? 'préstamo' : 'préstamos'} · {Math.round(share)}% del total</p>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section aria-labelledby="income-title" className="min-w-0 overflow-hidden rounded-panel bg-card shadow-card border border-border-soft/70 xl:col-span-12 dark:ring-1 dark:ring-white/5">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border-soft p-5">
                <div className="flex items-center gap-3">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-violet-500/12 text-violet-600 dark:text-violet-300"><Landmark className="size-5" aria-hidden="true" /></span>
                  <div><h2 id="income-title" className="text-[15px] font-bold">Ingresos últimos 30 días</h2><p className="mt-1 text-xs text-text-muted">Capital, interés y mora recuperados cada día</p></div>
                </div>
                <span className="rounded-full bg-surface-subtle px-3 py-1.5 text-xs font-semibold text-text-secondary tabular-nums">{income.length} días registrados</span>
              </div>
              <div className="grid gap-6 p-5 lg:grid-cols-[220px_minmax(0,1fr)]">
                <dl className="space-y-4">
                  <div className="border-b border-border-soft pb-4">
                    <dt className="text-xs font-semibold text-text-muted">Total recuperado</dt>
                    <dd className="mt-2 break-words text-2xl font-bold tracking-tight tabular-nums"><ScaledMoney value={collected30d} decimals={2} /></dd>
                  </div>
                  {incomeSeries.map((series) => (
                    <div key={series.key} className="flex flex-wrap items-center justify-between gap-2">
                      <dt className="flex items-center gap-2 text-xs font-medium text-text-secondary"><span className="size-2 rounded-full" style={{ background: series.color }} />{series.label}</dt>
                      <dd className="text-sm font-bold tabular-nums"><ScaledMoney value={incomeTotals[series.key]} decimals={2} /></dd>
                    </div>
                  ))}
                </dl>
                {income.length === 0 ? <ChartEmpty message="No hay ingresos diarios registrados en este período." /> : (
                  <div className="h-72 min-w-0 tabular-nums" role="img" aria-label="Ingresos diarios desglosados en capital, interés y mora">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={income} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
                        <CartesianGrid stroke="var(--border-soft)" strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="label" tickLine={false} axisLine={false} tick={axisTick} minTickGap={28} />
                        <YAxis width={64} tickLine={false} axisLine={false} tickFormatter={(v) => compactMoney(Number(v))} tick={axisTick} />
                        <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'var(--surface-subtle)' }} formatter={(v, n) => [money(Number(v)), n]} />
                        {incomeSeries.map((series) => <Bar key={series.key} dataKey={series.key} name={series.label} stackId="income" fill={series.color} maxBarSize={24} />)}
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
              <div className="border-t border-border-soft bg-surface-subtle/40 p-5">
                <h3 className="mb-3 text-xs font-semibold text-text-secondary">Distribución de la cartera</h3>
                {portfolio.length === 0 ? <p role="status" className="text-sm text-text-muted">No hay préstamos en la cartera.</p> : (
                  <ul aria-label="Estados de los préstamos" className="flex flex-wrap gap-2.5">
                    {portfolio.map((group) => {
                      const status = statusLabels[group.status] ?? { label: group.status, color: 'var(--text-muted)' };
                      return (
                        <li key={group.status} className="flex flex-wrap items-center gap-2 rounded-full border border-border-soft bg-card px-3 py-2 text-xs">
                          <span className="size-2 rounded-full" style={{ background: status.color }} />
                          <span className="font-semibold">{status.label}</span>
                          <span className="text-text-muted tabular-nums">{group.count} prést.</span>
                          <span className="font-bold tabular-nums"><ScaledMoney value={group.balance} decimals={0} /></span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </section>
          </div>

          <SmartFinancialPanels overview={overview} />
          <BusinessIntelligencePanel />
        </>
      ) : !error ? (
        <div role="status" className="rounded-panel bg-card p-6 text-sm text-text-muted shadow-card border border-border-soft/70">No hay datos del reporte disponibles. Usa Actualizar para volver a consultar.</div>
      ) : null}
    </div>
  );
}
