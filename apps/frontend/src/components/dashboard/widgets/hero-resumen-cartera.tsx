'use client';

import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight, BarChart3, TrendingUp } from 'lucide-react';
import type { DailyIncome, MonthlyCollection } from '@/lib/api/dashboard';
import { BentoCard, SERIES, Skeleton, compactMoney, money } from './bento-ui';

type ChartView = 'monthly' | 'aging' | 'daily';
type ChartKind = 'bars' | 'area';
type MonthlyRange = 6 | 12;
type DailyRange = 7 | 14 | 30;

interface AgingBucket {
  label: string;
  amount: number;
  count: number;
}

interface HeroResumenCarteraProps {
  loading: boolean;
  balance: number;
  healthyCapital: number;
  healthyPct: number;
  overdue: number;
  overdueCount: number;
  collectionsToday: number;
  monthlyCollections: MonthlyCollection[];
  dailyIncome: DailyIncome[];
  overdueAging: AgingBucket[];
}

const agingColors = ['#E3DF4E', '#F5C451', '#F5A25D', '#F07C4A', '#EA584C', '#DC2626'];

function sumDaily(rows: DailyIncome[]) {
  return rows.reduce((sum, r) => sum + r.capital + r.interest + r.lateFee, 0);
}

const tooltipProps = {
  contentStyle: {
    background: 'var(--card)',
    border: '1px solid var(--border-soft)',
    borderRadius: 12,
    boxShadow: '0 10px 28px rgba(16,24,40,0.10)',
    padding: '10px 12px',
  },
  labelStyle: { color: 'var(--text-muted)', fontSize: 11, fontWeight: 600, marginBottom: 4 },
  itemStyle: { fontSize: 12, fontWeight: 600 },
} as const;

export function HeroResumenCartera({
  loading,
  balance,
  healthyCapital,
  healthyPct,
  overdue,
  overdueCount,
  collectionsToday,
  monthlyCollections,
  dailyIncome,
  overdueAging,
}: HeroResumenCarteraProps) {
  const hasMonthlyData = useMemo(
    () => monthlyCollections.some((m) => m.collected > 0 || m.expected > 0),
    [monthlyCollections],
  );
  const hasDailyData = useMemo(() => sumDaily(dailyIncome) > 0, [dailyIncome]);
  const hasAgingData = useMemo(() => overdueAging.some((b) => b.amount > 0), [overdueAging]);

  const smartDefault: ChartView = hasMonthlyData
    ? 'monthly'
    : hasAgingData
      ? 'aging'
      : 'daily';

  const [selectedView, setSelectedView] = useState<ChartView | null>(null);
  const [kind, setKind] = useState<ChartKind>('bars');
  const [monthlyRange, setMonthlyRange] = useState<MonthlyRange>(12);
  const [dailyRange, setDailyRange] = useState<DailyRange>(30);
  const [activeAgingIdx, setActiveAgingIdx] = useState<number | null>(null);

  const view: ChartView = selectedView ?? smartDefault;
  const monthlySlice = useMemo(
    () => monthlyCollections.slice(0, monthlyRange),
    [monthlyCollections, monthlyRange],
  );
  const dailySlice = useMemo(() => dailyIncome.slice(-dailyRange), [dailyIncome, dailyRange]);

  const periodCollected = useMemo(
    () => monthlySlice.reduce((s, m) => s + m.collected, 0),
    [monthlySlice],
  );
  const periodExpected = useMemo(
    () => monthlySlice.reduce((s, m) => s + m.expected, 0),
    [monthlySlice],
  );
  const overduePct =
    balance > 0 ? Math.min(100, Math.round((overdue / balance) * 1000) / 10) : 0;

  const sideKpis = [
    {
      label: collectionsToday > 0 ? 'Cobrado hoy' : `Cobrado (${monthlyRange}m)`,
      value: money(collectionsToday > 0 ? collectionsToday : periodCollected),
      hint:
        collectionsToday > 0
          ? `Acumulado ${money(periodCollected)}`
          : periodExpected > 0
            ? `De ${compactMoney(periodExpected)} esperados`
            : 'Sin cobros en rango',
      tone: 'text-text-primary',
      badge:
        periodExpected > 0
          ? `${Math.min(100, Math.round((periodCollected / periodExpected) * 100))}%`
          : null,
      badgeTone: 'text-primary',
    },
    {
      label: 'Capital vigente',
      value: money(healthyCapital),
      hint: `${healthyPct}% de cartera sin vencer`,
      tone: 'text-text-primary',
      badge: `${healthyPct}%`,
      badgeTone: 'text-primary',
    },
    {
      label: 'Capital en mora',
      value: money(overdue),
      hint: `${overdueCount} préstamo${overdueCount === 1 ? '' : 's'} · ${overduePct}%`,
      tone: overdue > 0 ? 'text-chart-outflow' : 'text-text-primary',
      badge: null,
      badgeTone: 'text-state-danger',
    },
  ];

  const viewTabs: Array<{ id: ChartView; label: string }> = [
    { id: 'monthly', label: 'Mensual' },
    { id: 'aging', label: 'Mora' },
    { id: 'daily', label: 'Diario' },
  ];

  return (
    <BentoCard className="p-5 sm:p-6">
      <div className="flex flex-col gap-5 lg:flex-row">
        {/* Left: Hero Total + Dynamic Interactive Chart */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-text-muted">Cartera activa total</p>
              {loading ? (
                <Skeleton className="mt-2 h-9 w-48" />
              ) : (
                <p className="mt-1 text-[32px] font-bold leading-none tracking-[-0.03em] text-text-primary tabular-nums">
                  {money(balance)}
                </p>
              )}
              <p className="mt-1 text-xs text-text-muted">
                {view === 'monthly'
                  ? `Flujo mensual (${monthlyRange}m): cobrado vs esperado`
                  : view === 'aging'
                    ? 'Antigüedad de mora por días de atraso'
                    : `Ingresos diarios (últimos ${dailyRange}d)`}
              </p>
            </div>

            <div className="flex flex-col items-end gap-1.5">
              <div className="flex items-center gap-1.5">
                <div className="inline-flex rounded-full bg-surface-subtle p-1">
                  {viewTabs.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setSelectedView(tab.id);
                        setActiveAgingIdx(null);
                      }}
                      aria-pressed={view === tab.id}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                        view === tab.id
                          ? 'bg-card text-text-primary shadow-card'
                          : 'text-text-muted hover:text-text-primary'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {view === 'monthly' && (
                  <div className="inline-flex rounded-full bg-surface-subtle p-0.5">
                    {([6, 12] as MonthlyRange[]).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setMonthlyRange(r)}
                        className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold tabular-nums transition ${
                          monthlyRange === r
                            ? 'bg-card text-text-primary shadow-card'
                            : 'text-text-muted hover:text-text-primary'
                        }`}
                      >
                        {r}m
                      </button>
                    ))}
                  </div>
                )}

                {view === 'daily' && (
                  <div className="inline-flex rounded-full bg-surface-subtle p-0.5">
                    {([7, 14, 30] as DailyRange[]).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setDailyRange(r)}
                        className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold tabular-nums transition ${
                          dailyRange === r
                            ? 'bg-card text-text-primary shadow-card'
                            : 'text-text-muted hover:text-text-primary'
                        }`}
                      >
                        {r}d
                      </button>
                    ))}
                  </div>
                )}

                {view !== 'aging' && (
                  <div className="inline-flex rounded-full bg-surface-subtle p-0.5">
                    <button
                      type="button"
                      aria-label="Ver barras"
                      aria-pressed={kind === 'bars'}
                      onClick={() => setKind('bars')}
                      className={`flex h-6 w-6 items-center justify-center rounded-full ${
                        kind === 'bars' ? 'bg-card text-text-primary shadow-card' : 'text-text-muted'
                      }`}
                    >
                      <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label="Ver área"
                      aria-pressed={kind === 'area'}
                      onClick={() => setKind('area')}
                      className={`flex h-6 w-6 items-center justify-center rounded-full ${
                        kind === 'area' ? 'bg-card text-text-primary shadow-card' : 'text-text-muted'
                      }`}
                    >
                      <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Compact Series Legend */}
          <div className="mt-3 flex flex-wrap gap-3.5 text-[11px] font-medium text-text-muted">
            {view === 'monthly' ? (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-accent-lime" /> Cobrado
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-chart-muted" /> Esperado
                </span>
              </>
            ) : view === 'aging' ? (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ background: '#E3DF4E' }} /> 1-30d
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ background: '#F5A25D' }} /> 31-90d
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ background: '#DC2626' }} /> +90d
                </span>
              </>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-accent-lime" /> Capital
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-chart-interest" /> Interés
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-chart-outflow" /> Mora
                </span>
              </>
            )}
          </div>

          {/* Chart */}
          <div className="relative mt-2 h-[205px] min-w-0">
            {loading ? (
              <Skeleton className="h-full w-full" />
            ) : view === 'monthly' ? (
              <ResponsiveContainer width="100%" height="100%">
                {kind === 'bars' ? (
                  <BarChart
                    data={monthlySlice}
                    margin={{ top: 8, right: 4, left: 0, bottom: 0 }}
                    barGap={4}
                    barCategoryGap="24%"
                  >
                    <CartesianGrid stroke="var(--border-soft)" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="month"
                      tickLine={false}
                      axisLine={false}
                      tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                    />
                    <YAxis
                      tickLine={false}
                      axisLine={false}
                      width={58}
                      tickFormatter={(v) => compactMoney(Number(v))}
                      tick={{ fill: 'var(--text-muted)', fontSize: 10.5 }}
                    />
                    <Tooltip
                      cursor={{ fill: 'var(--surface-subtle)' }}
                      {...tooltipProps}
                      formatter={(value, name) => [
                        money(Number(value)),
                        name === 'collected' ? 'Cobrado' : 'Esperado',
                      ]}
                    />
                    <Bar dataKey="expected" fill="var(--chart-muted)" radius={[6, 6, 3, 3]} maxBarSize={22} />
                    <Bar dataKey="collected" fill={SERIES.lime} radius={[6, 6, 3, 3]} maxBarSize={22} />
                  </BarChart>
                ) : (
                  <AreaChart data={monthlySlice} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="iwmHeroCollected" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={SERIES.lime} stopOpacity={0.35} />
                        <stop offset="100%" stopColor={SERIES.lime} stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="var(--border-soft)" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="month"
                      tickLine={false}
                      axisLine={false}
                      tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                    />
                    <YAxis
                      tickLine={false}
                      axisLine={false}
                      width={58}
                      tickFormatter={(v) => compactMoney(Number(v))}
                      tick={{ fill: 'var(--text-muted)', fontSize: 10.5 }}
                    />
                    <Tooltip
                      {...tooltipProps}
                      formatter={(value, name) => [
                        money(Number(value)),
                        name === 'collected' ? 'Cobrado' : 'Esperado',
                      ]}
                    />
                    <Area type="monotone" dataKey="expected" stroke="var(--text-muted)" strokeWidth={1.75} strokeDasharray="4 4" fill="transparent" />
                    <Area type="monotone" dataKey="collected" stroke={SERIES.limeDark} strokeWidth={2.5} fill="url(#iwmHeroCollected)" />
                  </AreaChart>
                )}
              </ResponsiveContainer>
            ) : view === 'aging' ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={overdueAging}
                  margin={{ top: 8, right: 4, left: 0, bottom: 0 }}
                  onClick={(state) => {
                    if (typeof state?.activeTooltipIndex === 'number') {
                      const idx = state.activeTooltipIndex;
                      setActiveAgingIdx((curr) => (curr === idx ? null : idx));
                    }
                  }}
                >
                  <CartesianGrid stroke="var(--border-soft)" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: 'var(--text-muted)', fontSize: 10.5 }}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    width={58}
                    tickFormatter={(v) => compactMoney(Number(v))}
                    tick={{ fill: 'var(--text-muted)', fontSize: 10.5 }}
                  />
                  <Tooltip
                    cursor={{ fill: 'var(--surface-subtle)' }}
                    {...tooltipProps}
                    formatter={(value, _name, item) => {
                      const count = (item?.payload as AgingBucket | undefined)?.count ?? 0;
                      return [`${money(Number(value))} (${count} prést.)`, 'Monto vencido'];
                    }}
                  />
                  <Bar dataKey="amount" radius={[7, 7, 3, 3]} maxBarSize={36} className="cursor-pointer">
                    {overdueAging.map((entry, idx) => (
                      <Cell
                        key={entry.label}
                        fill={agingColors[idx % agingColors.length]}
                        fillOpacity={activeAgingIdx === null || activeAgingIdx === idx ? 1 : 0.35}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <>
                {!hasDailyData && (
                  <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
                    <span className="rounded-full border border-border-soft bg-card/95 px-3 py-1 text-xs font-medium text-text-muted shadow-soft">
                      Sin cobros en los últimos {dailyRange} días
                    </span>
                  </div>
                )}
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dailySlice} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke="var(--border-soft)" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={false}
                      interval="preserveStartEnd"
                      tick={{ fill: 'var(--text-muted)', fontSize: 10.5 }}
                    />
                    <YAxis
                      tickLine={false}
                      axisLine={false}
                      width={58}
                      tickFormatter={(v) => compactMoney(Number(v))}
                      tick={{ fill: 'var(--text-muted)', fontSize: 10.5 }}
                    />
                    <Tooltip
                      cursor={{ fill: 'var(--surface-subtle)' }}
                      {...tooltipProps}
                      formatter={(value, name) => [
                        money(Number(value)),
                        name === 'capital' ? 'Capital' : name === 'interest' ? 'Interés' : 'Mora',
                      ]}
                    />
                    <Bar dataKey="capital" stackId="d" fill={SERIES.lime} radius={[4, 4, 4, 4]} maxBarSize={20} />
                    <Bar dataKey="interest" stackId="d" fill={SERIES.interest} radius={[4, 4, 4, 4]} maxBarSize={20} />
                    <Bar dataKey="lateFee" stackId="d" fill={SERIES.outflow} radius={[4, 4, 4, 4]} maxBarSize={20} />
                  </BarChart>
                </ResponsiveContainer>
              </>
            )}
          </div>
        </div>

        {/* Right: 3 Stacked Executive KPIs (Exact ACRU Signature Divider) */}
        <div className="flex flex-col justify-between divide-y divide-border-soft border-t border-border-soft pt-4 lg:w-[215px] lg:shrink-0 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
          {sideKpis.map((kpi) => (
            <div key={kpi.label} className="py-3 first:pt-0 last:pb-0">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-text-muted">{kpi.label}</p>
                {kpi.badge && (
                  <span
                    className={`inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums ${kpi.badgeTone}`}
                  >
                    <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                    {kpi.badge}
                  </span>
                )}
              </div>
              {loading ? (
                <Skeleton className="mt-1.5 h-7 w-32" />
              ) : (
                <p
                  className={`mt-1 text-[21px] font-bold leading-tight tracking-[-0.025em] tabular-nums ${kpi.tone}`}
                >
                  {kpi.value}
                </p>
              )}
              <p className="mt-1 text-[11px] text-text-muted tabular-nums">{kpi.hint}</p>
            </div>
          ))}
        </div>
      </div>
    </BentoCard>
  );
}
