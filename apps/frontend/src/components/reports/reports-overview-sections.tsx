'use client';

import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { actionMotionClass } from '@/components/ui/visual-system';
import type { CollectionPriority, DashboardOverview } from '@/lib/api/dashboard';
import { formatDop } from '@/lib/currency';

const statusMeta: Record<string, { label: string; dotClass: string }> = {
  CURRENT: { label: 'Al día', dotClass: 'bg-action-primary' },
  PENDING: { label: 'Por vencer', dotClass: 'bg-state-info-dot' },
  LATE: { label: 'Atrasados', dotClass: 'bg-state-warning-dot' },
  EXPIRED: { label: 'Vencidos', dotClass: 'bg-state-danger-dot' },
  PAID: { label: 'Pagados', dotClass: 'bg-state-neutral-dot' },
  WRITTEN_OFF: { label: 'Castigados', dotClass: 'bg-text-muted' },
};

const agingBarClasses = [
  'bg-amber-400',
  'bg-amber-500',
  'bg-orange-500',
  'bg-rose-400',
  'bg-rose-500',
  'bg-rose-600',
] as const;

const priorityLevelMeta: Record<
  CollectionPriority['level'],
  { label: string; badgeClass: string }
> = {
  URGENT: {
    label: 'Urgente',
    badgeClass:
      'bg-rose-100 text-rose-700 ring-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/25',
  },
  HIGH: {
    label: 'Alta',
    badgeClass:
      'bg-amber-100 text-amber-800 ring-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/25',
  },
  MEDIUM: {
    label: 'Media',
    badgeClass:
      'bg-sky-100 text-sky-700 ring-sky-200/80 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-500/25',
  },
};

const tooltipStyle = {
  background: 'var(--card)',
  color: 'var(--text-primary)',
  border: '1px solid var(--border-soft)',
  borderRadius: 'var(--radius-control)',
  boxShadow: 'var(--shadow-soft)',
  fontSize: 12,
};

const axisTick = { fill: 'var(--text-muted)', fontSize: 11 };

function compactMoney(value: number) {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `RD$${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `RD$${Math.round(value / 1_000)}k`;
  return formatDop(value, { decimals: 0 });
}

function formatPct(part: number, total: number) {
  if (!total || !Number.isFinite(part) || !Number.isFinite(total)) return '0%';
  return `${Math.round((part / total) * 100)}%`;
}

function ChartEmpty({ message }: { message: string }) {
  return (
    <div
      role="status"
      className="flex min-h-60 flex-col items-center justify-center gap-3 rounded-2xl bg-surface-subtle/60 p-6 text-center"
    >
      <BarChart3 className="size-8 text-text-muted" aria-hidden="true" />
      <p className="text-sm font-medium text-text-muted">{message}</p>
    </div>
  );
}

export function ReportsOverviewSections({ overview }: { overview: DashboardOverview }) {
  const monthly = (overview.monthlyCollections ?? []).slice(0, 12);
  const collected12m = monthly.reduce((sum, m) => sum + m.collected, 0);
  const expected12m = monthly.reduce((sum, m) => sum + m.expected, 0);
  const fulfillmentPct = expected12m > 0 ? Math.round((collected12m / expected12m) * 100) : null;

  const aging = overview.overdueAging ?? [];
  const overdue = aging.reduce((sum, bucket) => sum + bucket.amount, 0);

  const income = overview.dailyIncome ?? [];
  const incomeTotals = income.reduce(
    (acc, day) => ({
      capital: acc.capital + day.capital,
      interest: acc.interest + day.interest,
      lateFee: acc.lateFee + day.lateFee,
    }),
    { capital: 0, interest: 0, lateFee: 0 },
  );
  const collected30d = incomeTotals.capital + incomeTotals.interest + incomeTotals.lateFee;

  const portfolio = overview.portfolio ?? [];

  const weeklyMovement = overview.weeklyMovement ?? [];
  const totalNuevos = weeklyMovement.reduce((sum, item) => sum + item.nuevos, 0);
  const totalCerrados = weeklyMovement.reduce((sum, item) => sum + item.cerrados, 0);

  const priorities = (overview.collectionPriorities ?? []).slice(0, 5);

  const incomeCards = [
    {
      key: 'capital',
      label: 'Capital',
      value: incomeTotals.capital,
      dotClass: 'bg-action-primary',
      cardClass:
        'bg-emerald-50/80 ring-1 ring-inset ring-emerald-200/70 dark:bg-emerald-500/10 dark:ring-emerald-500/20',
      labelClass: 'text-emerald-800 dark:text-emerald-300',
    },
    {
      key: 'interest',
      label: 'Interés',
      value: incomeTotals.interest,
      dotClass: 'bg-amber-400',
      cardClass:
        'bg-amber-50/80 ring-1 ring-inset ring-amber-200/70 dark:bg-amber-500/10 dark:ring-amber-500/20',
      labelClass: 'text-amber-800 dark:text-amber-300',
    },
    {
      key: 'lateFee',
      label: 'Mora',
      value: incomeTotals.lateFee,
      dotClass: 'bg-rose-500',
      cardClass:
        'bg-rose-50/80 ring-1 ring-inset ring-rose-200/70 dark:bg-rose-500/10 dark:ring-rose-500/20',
      labelClass: 'text-rose-800 dark:text-rose-300',
    },
  ] as const;

  return (
    <div className="space-y-6">
      {/* Band 1: Recuperación mensual + Antigüedad de mora */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section
          aria-labelledby="monthly-recovery-title"
          className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5 xl:col-span-7"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                <BarChart3 className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h2 id="monthly-recovery-title" className="text-[15px] font-bold text-text-primary">
                  Recuperación mensual
                </h2>
                <p className="mt-0.5 text-xs text-text-muted">
                  Cobrado frente a esperado · hasta 12 meses
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1.5 text-xs font-bold text-primary tabular-nums">
                <ScaledMoney value={collected12m} decimals={0} />
                <span className="font-medium opacity-80">cobrados</span>
              </span>
              {fulfillmentPct !== null && (
                <span className="inline-flex items-center rounded-full bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-800 ring-1 ring-inset ring-emerald-200/70 tabular-nums dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/25">
                  {fulfillmentPct}% cumplimiento
                </span>
              )}
            </div>
          </div>

          <div className="mt-5">
            {monthly.length === 0 ? (
              <ChartEmpty message="No hay recuperación mensual registrada." />
            ) : (
              <>
                <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-text-secondary">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <span className="size-2.5 rounded-full bg-surface-muted-ui ring-1 ring-inset ring-border-strong/50" />
                    Esperado
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <span className="size-2.5 rounded-full bg-action-primary" />
                    Cobrado
                  </span>
                </div>
                <div className="h-[268px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={monthly} margin={{ top: 8, right: 8, left: -6, bottom: 0 }}>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke="var(--border-soft)"
                      />
                      <XAxis
                        dataKey="month"
                        tick={axisTick}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={axisTick}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={compactMoney}
                        width={62}
                      />
                      <Tooltip
                        contentStyle={tooltipStyle}
                        cursor={{ fill: 'var(--surface-subtle)', opacity: 0.7 }}
                        formatter={(value, name) => [
                          formatDop(Number(value ?? 0), { decimals: 2 }),
                          name === 'collected' ? 'Cobrado' : 'Esperado',
                        ]}
                      />
                      <Bar
                        dataKey="expected"
                        name="expected"
                        fill="var(--chart-muted)"
                        radius={[6, 6, 0, 0]}
                        maxBarSize={24}
                      />
                      <Bar
                        dataKey="collected"
                        name="collected"
                        fill="var(--action-primary)"
                        radius={[6, 6, 0, 0]}
                        maxBarSize={24}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </>
            )}
          </div>
        </section>

        <section
          aria-labelledby="overdue-aging-title"
          className="flex flex-col rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5 xl:col-span-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                <AlertTriangle className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h2 id="overdue-aging-title" className="text-[15px] font-bold text-text-primary">
                  Antigüedad de mora
                </h2>
                <p className="mt-0.5 text-xs text-text-muted">Distribución del importe vencido</p>
              </div>
            </div>
            {overdue > 0 && (
              <span className="inline-flex items-center rounded-full bg-state-danger-bg px-3 py-1.5 text-xs font-bold text-state-danger ring-1 ring-inset ring-state-danger/20 tabular-nums">
                <ScaledMoney value={overdue} decimals={2} />
              </span>
            )}
          </div>

          <div className="mt-5 flex-1">
            {aging.length === 0 ? (
              <ChartEmpty message="No hay mora registrada por antigüedad." />
            ) : (
              <ul className="space-y-3.5">
                {aging.map((bucket, index) => {
                  const share = overdue > 0 ? Math.max(0, Math.min(100, (bucket.amount / overdue) * 100)) : 0;
                  const shareLabel = Math.round(share);
                  const barClass = agingBarClasses[index % agingBarClasses.length];
                  return (
                    <li
                      key={bucket.label}
                      className="rounded-2xl bg-surface-subtle/60 px-3.5 py-3"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-text-primary">{bucket.label}</span>
                          <span className="rounded-full bg-card px-2 py-0.5 text-[11px] font-semibold text-text-muted tabular-nums">
                            {bucket.count} {bucket.count === 1 ? 'préstamo' : 'préstamos'}
                          </span>
                        </div>
                        <div className="flex items-baseline gap-2 tabular-nums">
                          <span className="text-xs font-extrabold text-text-primary">
                            <ScaledMoney value={bucket.amount} decimals={2} />
                          </span>
                          <span className="text-[11px] font-semibold text-text-muted">
                            {shareLabel}%
                          </span>
                        </div>
                      </div>
                      <div
                        role="progressbar"
                        aria-label={`Mora en rango ${bucket.label}`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={shareLabel}
                        aria-valuetext={`${shareLabel}% del total vencido`}
                        className="mt-2.5 h-2 overflow-hidden rounded-full bg-surface-muted-ui"
                      >
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${barClass}`}
                          style={{ width: `${share}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      </div>

      {/* Band 2: Ingresos últimos 30 días + Distribución de la cartera */}
      <section
        aria-labelledby="daily-income-title"
        className="overflow-hidden rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5"
      >
        <div className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">
                <TrendingUp className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h2 id="daily-income-title" className="text-[15px] font-bold text-text-primary">
                  Ingresos últimos 30 días
                </h2>
                <p className="mt-0.5 text-xs text-text-muted">
                  Capital, interés y mora recuperados cada día
                </p>
              </div>
            </div>
            <span className="inline-flex items-center rounded-full bg-surface-subtle px-3 py-1.5 text-xs font-semibold text-text-secondary tabular-nums">
              {income.length} {income.length === 1 ? 'día registrado' : 'días registrados'}
            </span>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
            <div className="space-y-3">
              <div className="rounded-2xl bg-surface-subtle/70 p-4">
                <p className="text-xs font-semibold text-text-muted">Total recuperado</p>
                <p className="mt-1.5 text-xl font-extrabold text-text-primary tabular-nums">
                  <ScaledMoney value={collected30d} decimals={2} />
                </p>
              </div>

              {incomeCards.map((item) => (
                <div key={item.key} className={`rounded-2xl p-3.5 ${item.cardClass}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`inline-flex items-center gap-1.5 text-xs font-bold ${item.labelClass}`}>
                      <span className={`size-2 rounded-full ${item.dotClass}`} />
                      {item.label}
                    </span>
                    <span className={`text-[11px] font-bold tabular-nums ${item.labelClass}`}>
                      {formatPct(item.value, collected30d)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm font-extrabold text-text-primary tabular-nums">
                    <ScaledMoney value={item.value} decimals={2} />
                  </p>
                </div>
              ))}
            </div>

            <div className="min-w-0">
              {income.length === 0 ? (
                <ChartEmpty message="No hay ingresos diarios registrados en este período." />
              ) : (
                <div className="h-[296px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={income} margin={{ top: 8, right: 8, left: -6, bottom: 0 }}>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke="var(--border-soft)"
                      />
                      <XAxis
                        dataKey="label"
                        tick={axisTick}
                        axisLine={false}
                        tickLine={false}
                        interval="preserveStartEnd"
                        minTickGap={18}
                      />
                      <YAxis
                        tick={axisTick}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={compactMoney}
                        width={62}
                      />
                      <Tooltip
                        contentStyle={tooltipStyle}
                        cursor={{ fill: 'var(--surface-subtle)', opacity: 0.7 }}
                        formatter={(value, name) => {
                          const labels: Record<string, string> = {
                            capital: 'Capital',
                            interest: 'Interés',
                            lateFee: 'Mora',
                          };
                          return [
                            formatDop(Number(value ?? 0), { decimals: 2 }),
                            labels[String(name)] ?? String(name),
                          ];
                        }}
                      />
                      <Bar
                        dataKey="capital"
                        stackId="income"
                        fill="var(--action-primary)"
                        maxBarSize={22}
                      />
                      <Bar
                        dataKey="interest"
                        stackId="income"
                        fill="var(--chart-interest)"
                        maxBarSize={22}
                      />
                      <Bar
                        dataKey="lateFee"
                        stackId="income"
                        fill="var(--state-danger)"
                        radius={[6, 6, 0, 0]}
                        maxBarSize={22}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="border-t border-border-soft bg-surface-subtle/50 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted">
              Distribución de la cartera
            </h3>
            <span className="text-xs font-medium text-text-muted tabular-nums">
              {portfolio.reduce((sum, group) => sum + group.count, 0)} préstamos en total
            </span>
          </div>
          {portfolio.length === 0 ? (
            <p className="mt-3 text-xs text-text-muted">
              No hay grupos de cartera registrados en este momento.
            </p>
          ) : (
            <ul className="mt-3.5 flex flex-wrap gap-2.5">
              {portfolio.map((group) => {
                const meta = statusMeta[group.status] ?? {
                  label: group.status,
                  dotClass: 'bg-text-muted',
                };
                return (
                  <li
                    key={group.status}
                    className="inline-flex flex-wrap items-center gap-2 rounded-full border border-border-soft bg-card px-3.5 py-2 text-xs shadow-soft"
                  >
                    <span className={`size-2.5 shrink-0 rounded-full ${meta.dotClass}`} />
                    <span className="font-bold text-text-primary">{meta.label}</span>
                    <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-[11px] font-semibold text-text-secondary tabular-nums">
                      {group.count}
                    </span>
                    <span className="font-bold text-text-primary tabular-nums">
                      <ScaledMoney value={group.balance} decimals={0} />
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      {/* Band 3: Pulso operativo */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section
          aria-labelledby="weekly-movement-title"
          className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5 xl:col-span-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                <Activity className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h2 id="weekly-movement-title" className="text-[15px] font-bold text-text-primary">
                  Movimiento semanal
                </h2>
                <p className="mt-0.5 text-xs text-text-muted">
                  Préstamos nuevos frente a saldados
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800 tabular-nums dark:bg-emerald-500/15 dark:text-emerald-300">
                {totalNuevos} nuevos
              </span>
              <span className="inline-flex items-center rounded-full bg-sky-100 px-2.5 py-1 text-[11px] font-bold text-sky-800 tabular-nums dark:bg-sky-500/15 dark:text-sky-300">
                {totalCerrados} saldados
              </span>
            </div>
          </div>

          <div className="mt-5">
            {weeklyMovement.length === 0 ? (
              <ChartEmpty message="No hay movimiento semanal registrado." />
            ) : (
              <div className="h-[248px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={weeklyMovement}
                    margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="var(--border-soft)"
                    />
                    <XAxis dataKey="day" tick={axisTick} axisLine={false} tickLine={false} />
                    <YAxis
                      tick={axisTick}
                      axisLine={false}
                      tickLine={false}
                      allowDecimals={false}
                    />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      cursor={{ fill: 'var(--surface-subtle)', opacity: 0.7 }}
                      formatter={(value, name) => [
                        String(value ?? 0),
                        name === 'nuevos' ? 'Nuevos' : 'Saldados',
                      ]}
                    />
                    <Bar
                      dataKey="nuevos"
                      name="nuevos"
                      fill="var(--action-primary)"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={20}
                    />
                    <Bar
                      dataKey="cerrados"
                      name="cerrados"
                      fill="var(--state-info)"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={20}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </section>

        <section
          aria-labelledby="collection-priorities-title"
          className="flex flex-col rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5 xl:col-span-7"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                <ShieldAlert className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h2
                  id="collection-priorities-title"
                  className="text-[15px] font-bold text-text-primary"
                >
                  Prioridades críticas de cobro
                </h2>
                <p className="mt-0.5 text-xs text-text-muted">
                  Top préstamos con mayor riesgo o atraso
                </p>
              </div>
            </div>
            <Link
              href="/cobranza"
              className={`inline-flex h-9 items-center gap-1.5 rounded-full border border-border-soft bg-surface-subtle px-3.5 text-xs font-semibold text-text-primary hover:bg-primary-soft hover:text-primary ${actionMotionClass}`}
            >
              Ver cobranza
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-5 flex-1">
            {priorities.length === 0 ? (
              <div
                role="status"
                className="flex min-h-56 flex-col items-center justify-center gap-2 rounded-2xl bg-surface-subtle/60 p-6 text-center"
              >
                <p className="text-sm font-bold text-text-primary">
                  Sin prioridades críticas de cobro activas.
                </p>
                <p className="text-xs text-text-muted">
                  Los préstamos que requieran seguimiento inmediato aparecerán aquí.
                </p>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {priorities.map((item) => {
                  const level = priorityLevelMeta[item.level];
                  return (
                    <li
                      key={item.loanId}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface-subtle/60 px-3.5 py-2.5"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <span
                          className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ring-inset ${level.badgeClass}`}
                        >
                          {level.label}
                        </span>
                        <div className="min-w-0">
                          <Link
                            href={`/prestamos/${item.loanId}`}
                            className={`inline-flex max-w-full items-center gap-1.5 truncate rounded-md text-sm font-bold text-text-primary hover:text-primary ${actionMotionClass}`}
                          >
                            <span className="truncate">{item.clientName}</span>
                            <span className="shrink-0 text-xs font-semibold text-text-muted tabular-nums">
                              #{item.loanNumber}
                            </span>
                          </Link>
                          <p className="text-xs text-text-muted tabular-nums">
                            {item.daysOverdue}d atraso
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="text-sm font-extrabold text-text-primary tabular-nums">
                          <ScaledMoney value={item.overdueAmount} decimals={2} />
                        </span>
                        <Link
                          href={`/prestamos/cobrar?loanId=${item.loanId}`}
                          className={`inline-flex h-8 shrink-0 items-center rounded-full bg-action-primary px-3.5 text-xs font-semibold text-action-foreground hover:bg-action-primary-hover ${actionMotionClass}`}
                        >
                          Cobrar
                        </Link>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
