'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AlertTriangle, ArrowRight, Coins, HandCoins, MessageCircle } from 'lucide-react';
import {
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
} from 'recharts';
import { formatDop } from '@/lib/currency';
import { HeroSkeletonBone, SkeletonBone } from '@/components/ui/polymet-skeleton';
import type { CollectionPriority, MonthlyCollection, PortfolioGroup } from '@/lib/api/dashboard';
import type { CashWeekDaySummary } from '@/lib/api/cash';
import type { InvestorItem } from '@inversiones/shared';
import {
  formatInvestorDueCountdown,
  formatInvestorShortDate,
  getInvestorDashboardSummary,
} from './investor-dashboard-card.helpers';

export function ScaledMoney({
  value,
  decimals = 0,
  sign,
  className = '',
  prefixClassName = 'opacity-65',
  centsClassName = 'opacity-60',
}: {
  value: number;
  decimals?: number;
  sign?: '+' | '−';
  className?: string;
  prefixClassName?: string;
  centsClassName?: string;
}) {
  const abs = Math.abs(Number.isFinite(value) ? value : 0);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const dotIdx = decimals > 0 ? formatted.lastIndexOf('.') : -1;
  const intPart = dotIdx >= 0 ? formatted.slice(0, dotIdx) : formatted;
  const fracPart = dotIdx >= 0 ? formatted.slice(dotIdx) : '';

  return (
    <span className={`tabular-nums ${className}`}>
      {sign ? `${sign}` : ''}
      <span className={`mr-[0.22em] text-[0.64em] font-semibold ${prefixClassName}`}>RD$</span>
      {intPart}
      {fracPart && (
        <span className={`text-[0.82em] font-semibold ${centsClassName}`}>{fracPart}</span>
      )}
    </span>
  );
}

export function PolymetKpiStrip({
  portfolioBalance,
  activeLoans,
  collectedToday,
  expectedToday,
  overdueAmount,
  overdueCount,
  loading,
}: {
  portfolioBalance: number;
  activeLoans: number;
  collectedToday: number;
  expectedToday: number;
  overdueAmount: number;
  overdueCount: number;
  loading: boolean;
}) {
  const collectionPct =
    expectedToday > 0 ? Math.min(100, Math.round((collectedToday / expectedToday) * 100)) : 0;
  const overduePct =
    portfolioBalance > 0 ? Math.min(100, Math.round((overdueAmount / portfolioBalance) * 100)) : 0;

  if (loading) {
    return (
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="flex h-[94px] items-center gap-3 rounded-panel bg-card p-3.5 shadow-card dark:ring-1 dark:ring-white/5"
          >
            <SkeletonBone className="size-12 shrink-0" />
            <div className="min-w-0 flex-1 space-y-2">
              <SkeletonBone className="h-3 w-24 max-w-full" />
              <SkeletonBone className="h-5 w-32 max-w-full" />
              <SkeletonBone className="h-2.5 w-20 max-w-full" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {/* Cartera activa */}
      <Link
        href="/prestamos"
        className="group flex min-h-[94px] items-center gap-3 rounded-panel bg-card p-3.5 shadow-card transition hover:-translate-y-0.5 dark:ring-1 dark:ring-white/5 2xl:gap-4 2xl:p-4 2xl:pr-5"
      >
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-text-inverse shadow-action">
          <Coins className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-text-muted 2xl:text-xs">Cartera activa</p>
          <p className="mt-0.5 truncate text-[16px] font-semibold leading-tight tracking-tight text-text-primary 2xl:text-[20px]">
            <ScaledMoney value={portfolioBalance} />
          </p>
          <p className="mt-1 truncate text-[11px] font-medium text-text-muted tabular-nums">
            {activeLoans} {activeLoans === 1 ? 'vigente' : 'vigentes'}
          </p>
        </div>
      </Link>

      {/* Cobrado hoy */}
      <Link
        href="/caja"
        className="group flex min-h-[94px] items-center gap-3 rounded-panel bg-card p-3.5 shadow-card transition hover:-translate-y-0.5 dark:ring-1 dark:ring-white/5 2xl:gap-4 2xl:p-4 2xl:pr-5"
      >
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-amber-400 text-amber-950 shadow-lg shadow-amber-400/30">
          <HandCoins className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium text-text-muted 2xl:text-xs">Cobrado hoy</p>
          <p className="mt-0.5 truncate text-[16px] font-semibold leading-tight tracking-tight text-text-primary 2xl:text-[20px]">
            <ScaledMoney value={collectedToday} />
          </p>
          <div className="mt-1.5 flex items-center gap-1.5">
            <span className="h-1.5 w-8 shrink-0 overflow-hidden rounded-full bg-surface-muted-ui 2xl:w-11">
              <span
                className="block h-full rounded-full bg-amber-400 transition-all"
                style={{ width: `${Math.max(collectionPct, expectedToday > 0 ? 8 : 0)}%` }}
              />
            </span>
            <span className="truncate text-[11px] font-medium text-text-muted tabular-nums">
              {expectedToday > 0 ? `${collectionPct}% esperado` : 'Sin cuotas hoy'}
            </span>
          </div>
        </div>
      </Link>

      {/* Capital en mora */}
      <Link
        href="/cobranza"
        className="group flex min-h-[94px] items-center gap-3 rounded-panel bg-card p-3.5 shadow-card transition hover:-translate-y-0.5 dark:ring-1 dark:ring-white/5 2xl:gap-4 2xl:p-4 2xl:pr-5"
      >
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-rose-500 text-white shadow-lg shadow-rose-500/30">
          <AlertTriangle className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-text-muted 2xl:text-xs">Capital en mora</p>
          <p className="mt-0.5 truncate text-[16px] font-semibold leading-tight tracking-tight text-text-primary 2xl:text-[20px]">
            <ScaledMoney value={overdueAmount} />
          </p>
          <p className="mt-1 truncate text-[11px] font-medium text-text-muted tabular-nums">
            {overduePct}% · {overdueCount} {overdueCount === 1 ? 'caso' : 'casos'}
          </p>
        </div>
      </Link>
    </div>
  );
}

export function SaludCarteraDonut({
  portfolio,
  portfolioBalance,
  overdueAmount,
  loading,
}: {
  portfolio: PortfolioGroup[];
  portfolioBalance: number;
  overdueAmount: number;
  loading: boolean;
}) {
  // Collapse real statuses cleanly into the 3 operational buckets: Al día, Atrasado, Vencido
  const currentGroup = portfolio.filter((g) => g.status === 'CURRENT' || g.status === 'PENDING');
  const lateGroup = portfolio.filter((g) => g.status === 'LATE');
  const expiredGroup = portfolio.filter((g) => g.status === 'EXPIRED');

  const currentCount = currentGroup.reduce((s, g) => s + g.count, 0);
  const lateCount = lateGroup.reduce((s, g) => s + g.count, 0);
  const expiredCount = expiredGroup.reduce((s, g) => s + g.count, 0);

  let currentBal = currentGroup.reduce((s, g) => s + g.balance, 0);
  const lateBal = lateGroup.reduce((s, g) => s + g.balance, 0);
  const expiredBal = expiredGroup.reduce((s, g) => s + g.balance, 0);

  if (currentBal === 0 && lateBal === 0 && expiredBal === 0 && portfolioBalance > 0) {
    currentBal = Math.max(0, portfolioBalance - overdueAmount);
  }

  const totalBal = Math.max(currentBal + lateBal + expiredBal, portfolioBalance, 1);

  const slices = [
    {
      key: 'current',
      label: 'Al día',
      count: currentCount,
      amount: currentBal,
      pct: Math.round((currentBal / totalBal) * 100),
      color: 'var(--state-success-dot)',
      dotClass: 'bg-emerald-500',
    },
    {
      key: 'late',
      label: 'Atrasado',
      count: lateCount,
      amount: lateBal,
      pct: Math.round((lateBal / totalBal) * 100),
      color: 'var(--chart-interest)',
      dotClass: 'bg-amber-400',
    },
    {
      key: 'expired',
      label: 'Vencido',
      count: expiredCount,
      amount: expiredBal,
      pct: Math.round((expiredBal / totalBal) * 100),
      color: 'var(--state-danger-dot)',
      dotClass: 'bg-rose-500',
    },
  ];

  const chartData = slices.filter((s) => s.amount > 0);
  const fallbackData = [{ key: 'empty', label: 'Sin cartera', amount: 1, color: 'var(--border-soft)' }];

  return (
    <section className="flex min-h-[276px] flex-col rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5">
      <div className="px-5 pt-5">
        <h2 className="text-[15px] font-bold tracking-tight text-text-primary">
          Salud de la cartera
        </h2>
        <p className="mt-0.5 text-xs text-text-muted">Saldo pendiente por estado</p>
      </div>

      {loading ? (
        <div className="flex flex-1 items-center gap-5 p-5">
          <SkeletonBone className="aspect-square w-[46%] max-w-48 shrink-0 rounded-full" />
          <div className="flex-1 space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex h-10 items-center gap-2">
                <SkeletonBone className="size-3 shrink-0" />
                <div className="flex-1 space-y-2">
                  <SkeletonBone className="h-3 w-3/4" />
                  <SkeletonBone className="h-2.5 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-wrap items-center justify-center gap-5 p-5">
          <div className="relative size-44 shrink-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={140} minHeight={140}>
              <PieChart>
                <Pie
                  data={chartData.length > 0 ? chartData : fallbackData}
                  dataKey="amount"
                  nameKey="label"
                  innerRadius={52}
                  outerRadius={84}
                  paddingAngle={chartData.length > 1 ? 3 : 0}
                  cornerRadius={8}
                  stroke="none"
                  startAngle={90}
                  endAngle={-270}
                >
                  {(chartData.length > 0 ? chartData : fallbackData).map((entry) => (
                    <Cell key={entry.key} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(val) => formatDop(Number(val ?? 0), { space: true, decimals: 0 })}
                  contentStyle={{
                    borderRadius: '14px',
                    border: '1px solid var(--border-soft)',
                    background: 'var(--card)',
                    color: 'var(--text-primary)',
                    fontSize: '12px',
                    boxShadow: 'var(--shadow-card)',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-[10px] font-semibold uppercase text-text-muted">ACTIVA</span>
              <span className="text-base font-extrabold text-text-primary tabular-nums">
                {Math.round(portfolioBalance).toLocaleString('en-US')}
              </span>
            </div>
          </div>

          <ul className="w-full min-w-[140px] flex-1 space-y-3">
            {slices.map((slice) => (
              <li key={slice.key} className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                <span
                  className={`size-3 shrink-0 rounded-[5px] ${slice.dotClass}`}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-text-primary">{slice.label}</p>
                  <p className="text-[11px] text-text-muted tabular-nums">
                    {slice.count} {slice.count === 1 ? 'préstamo' : 'préstamos'} · {slice.pct}%
                  </p>
                </div>
                <p className="ml-auto text-sm font-semibold text-text-primary tabular-nums">
                  <ScaledMoney
                    value={slice.amount}
                    className="inline-flex items-baseline whitespace-nowrap tracking-tight [&>span]:mr-[0.25em] [&>span]:text-[0.62em] [&>span]:font-medium"
                    prefixClassName="opacity-60"
                  />
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export function InversionistasResumenCard({
  investors,
  loading,
  error,
  onRetry,
  restricted = false,
}: {
  investors: InvestorItem[];
  loading: boolean;
  error?: string | null;
  onRetry?: () => void;
  restricted?: boolean;
}) {
  const [view, setView] = useState<'pendientes' | 'proximos'>('pendientes');
  const summary = getInvestorDashboardSummary(investors);

  return (
    <section className="iwm-liquidity-gradient relative flex min-h-[276px] flex-col overflow-hidden rounded-panel p-5 text-white shadow-xl shadow-teal-900/20">
      {/* Subtle translucent decorative bar silhouettes in bottom-right */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 right-4 flex h-28 items-end gap-1.5 opacity-20"
      >
        {[45, 70, 55, 90, 65, 100].map((h, i) => (
          <span key={i} className="w-4 rounded-t-md bg-white" style={{ height: `${h}%` }} />
        ))}
      </div>

      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold leading-snug text-white/90">
          <Link href="/inversionistas" className="group inline-flex items-center gap-1.5">
            Inversionistas
            <ArrowRight
              className="h-3.5 w-3.5 opacity-75 transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </Link>
        </h2>
        {!restricted && !error && (
          <div className="inline-flex items-center gap-0.5 rounded-full bg-white/10 p-1">
            {(
              [
                { key: 'pendientes', label: 'Pendientes' },
                { key: 'proximos', label: 'Próximos' },
              ] as const
            ).map((option) => (
              <button
                key={option.key}
                type="button"
                onClick={() => setView(option.key)}
                aria-pressed={view === option.key}
                className={`inline-flex h-7 items-center whitespace-nowrap rounded-full px-2.5 text-xs transition ${
                  view === option.key
                    ? 'bg-white font-bold text-teal-950 shadow-sm'
                    : 'font-semibold text-white/80 hover:text-white'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {restricted ? (
        <p className="relative z-10 my-auto py-8 text-xs leading-relaxed text-white/75">
          Resumen disponible solo para administración.
        </p>
      ) : error ? (
        <div role="alert" className="relative z-10 my-auto py-6">
          <p className="text-sm font-semibold text-white">No se pudo cargar el resumen.</p>
          <p className="mt-1 text-xs text-white/75">{error}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-3 rounded-xl bg-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25"
            >
              Reintentar
            </button>
          )}
        </div>
      ) : loading ? (
        <div
          role="status"
          aria-label="Cargando resumen de inversionistas"
          className="relative z-10 mt-4 flex flex-1 flex-col"
        >
          <HeroSkeletonBone className="h-8 w-40 max-w-full rounded-xl" />
          <HeroSkeletonBone className="mt-2 h-3 w-48 max-w-full rounded-xl" />
          <div
            className="mt-auto grid grid-cols-3 gap-2.5 border-t border-white/15 pt-4"
            aria-hidden="true"
          >
            {[0, 1, 2].map((index) => (
              <HeroSkeletonBone key={index} className="h-9 rounded-2xl" />
            ))}
          </div>
        </div>
      ) : summary.activeCount === 0 ? (
        <div className="relative z-10 my-auto py-6">
          <p className="text-sm font-semibold text-white">Sin inversionistas activos</p>
          <p className="mt-1 text-xs leading-relaxed text-white/75">
            Los compromisos aparecerán cuando haya inversiones activas.
          </p>
          <Link
            href="/inversionistas"
            className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-white hover:underline"
          >
            Ir a Inversionistas
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      ) : view === 'pendientes' ? (
        <>
          <div className="relative z-10 mt-4">
            <p className="text-[30px] font-extrabold leading-none tracking-tight tabular-nums">
              <ScaledMoney value={summary.pendingAmount} prefixClassName="text-white/75" />
            </p>
            <p className="mt-1.5 text-xs text-white/75 tabular-nums">
              {summary.pendingCount > 0
                ? `${summary.pendingCount} ${summary.pendingCount === 1 ? 'inversionista pendiente' : 'inversionistas pendientes'} · ${summary.weightedRate.toFixed(1)}% tasa prom.`
                : `Todos al día · ${summary.activeCount} ${summary.activeCount === 1 ? 'activo' : 'activos'} · ${summary.weightedRate.toFixed(1)}% tasa prom.`}
            </p>
          </div>

          <dl className="relative z-10 mt-auto grid grid-cols-3 gap-2.5 border-t border-white/15 pt-4 text-left">
            <div className="min-w-0">
              <dt className="text-[10px] font-medium text-white/70 2xl:text-[10.5px]">
                Capital captado
              </dt>
              <dd className="mt-0.5 text-[10.5px] font-bold leading-tight text-white tabular-nums 2xl:text-xs">
                <ScaledMoney
                  value={summary.totalCapital}
                  prefixClassName="text-white/75"
                  className="inline-flex max-w-full flex-wrap items-baseline"
                />
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[10px] font-medium text-white/70 2xl:text-[10.5px]">
                Costo mensual
              </dt>
              <dd className="mt-0.5 text-[10.5px] font-bold leading-tight text-amber-200 tabular-nums 2xl:text-xs">
                <ScaledMoney
                  value={summary.monthlyObligation}
                  prefixClassName="text-amber-200/80"
                  className="inline-flex max-w-full flex-wrap items-baseline"
                />
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[10px] font-medium text-white/70 2xl:text-[10.5px]">
                Próx. corte
              </dt>
              <dd className="mt-0.5 text-[10.5px] font-bold leading-tight text-emerald-200 tabular-nums 2xl:text-xs">
                {summary.upcoming[0]
                  ? formatInvestorDueCountdown(summary.upcoming[0].daysUntilDue)
                  : `${summary.activeCount} activos`}
              </dd>
            </div>
          </dl>
        </>
      ) : (
        <div className="relative z-10 mt-3.5 flex flex-1 flex-col justify-start gap-2">
          {summary.upcoming.length === 0 ? (
            <p className="rounded-2xl bg-white/10 px-3 py-4 text-xs text-white/75">
              Sin cortes próximos programados.
            </p>
          ) : (
            summary.upcoming.slice(0, 3).map((row) => (
              <Link
                key={row.investor.id}
                href={`/inversionistas/${row.investor.id}`}
                className="flex items-center justify-between gap-2 rounded-2xl bg-white/10 px-3 py-2 backdrop-blur-[2px] transition hover:bg-white/15"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-white">{row.investor.name}</p>
                  <p className="truncate text-[11px] text-white/75 tabular-nums">
                    {formatInvestorShortDate(row.nextDueDate)} ·{' '}
                    {formatInvestorDueCountdown(row.daysUntilDue)}
                  </p>
                </div>
                <p className="shrink-0 text-right text-xs font-bold text-emerald-200 tabular-nums">
                  <ScaledMoney value={row.monthlyReturn} prefixClassName="text-emerald-200/80" />
                </p>
              </Link>
            ))
          )}
        </div>
      )}
    </section>
  );
}

const WEEKDAY_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

function formatShortDay(isoDate: string) {
  const d = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return `${WEEKDAY_SHORT[d.getUTCDay()]} ${d.getUTCDate()}`;
}

export function EntradasSalidasChart({
  cashWeek,
  monthlyCollections,
  loading,
}: {
  cashWeek: CashWeekDaySummary[];
  monthlyCollections: MonthlyCollection[];
  loading: boolean;
}) {
  const hasWeekActivity = cashWeek.some((day) => day.income > 0 || day.expense > 0);
  const [selectedRange, setSelectedRange] = useState<'auto' | '7d' | '12m'>('auto');
  const range: '7d' | '12m' =
    selectedRange === 'auto'
      ? hasWeekActivity || monthlyCollections.length === 0
        ? '7d'
        : '12m'
      : selectedRange;

  const data =
    range === '7d'
      ? cashWeek.map((day) => ({
          label: formatShortDay(day.date),
          entradas: day.income,
          salidas: day.expense,
        }))
      : monthlyCollections.slice(-12).map((item) => ({
          label: item.month,
          entradas: item.collected,
          salidas: item.expected,
        }));

  const primarySeriesLabel = range === '7d' ? 'Entradas' : 'Cobrado';
  const secondarySeriesLabel = range === '7d' ? 'Salidas' : 'Esperado';

  return (
    <section className="rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5">
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
        <div>
          <h2 className="text-[15px] font-bold tracking-tight text-text-primary">
            Entradas y salidas
          </h2>
          <p className="mt-0.5 text-xs text-text-muted">
            {range === '7d'
              ? 'Flujo real de caja · últimos 7 días'
              : 'Cobro mensual vs. esperado · últimos 12 meses'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-3 text-[11px] font-semibold text-text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-emerald-500" aria-hidden="true" />
              {primarySeriesLabel}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-rose-500" aria-hidden="true" />
              {secondarySeriesLabel}
            </span>
          </div>

          <div className="inline-flex items-center gap-0.5 rounded-full bg-surface-subtle p-1">
            {(
              [
                { key: '7d', label: '7 días' },
                { key: '12m', label: '12 meses' },
              ] as const
            ).map((option) => (
              <button
                key={option.key}
                type="button"
                onClick={() => setSelectedRange(option.key)}
                aria-pressed={range === option.key}
                className={`inline-flex h-7 items-center whitespace-nowrap rounded-full px-2.5 text-xs transition ${
                  range === option.key
                    ? 'bg-card font-bold text-text-primary shadow-soft'
                    : 'font-semibold text-text-secondary'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="h-[248px] w-full min-w-0 px-3 pb-3 pt-4 tabular-nums">
        {loading ? (
          <div className="flex h-full w-full items-end gap-4 rounded-2xl border-b border-border-soft px-3 pb-3">
            {['h-2/5', 'h-3/5', 'h-1/2', 'h-4/5', 'h-2/3', 'h-5/6', 'h-3/5'].map((height, index) => (
              <SkeletonBone key={index} className={`flex-1 rounded-t-xl rounded-b-md ${height}`} />
            ))}
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={180}>
            <LineChart data={data} margin={{ top: 8, right: 12, left: 12, bottom: 0 }}>
              <CartesianGrid stroke="var(--border-soft)" strokeDasharray="4 6" vertical={false} />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                tickMargin={10}
              />
              <Tooltip
                formatter={(value, name) => [
                  formatDop(Number(value ?? 0), { space: true, decimals: 0 }),
                  name === 'entradas' ? primarySeriesLabel : secondarySeriesLabel,
                ]}
                contentStyle={{
                  borderRadius: '14px',
                  border: '1px solid var(--border-soft)',
                  background: 'var(--card)',
                  color: 'var(--text-primary)',
                  fontSize: '12px',
                  boxShadow: 'var(--shadow-card)',
                }}
              />
              <Line
                type="monotone"
                dataKey="entradas"
                stroke="var(--state-success-dot)"
                strokeWidth={3}
                dot={false}
                activeDot={{ r: 5, fill: 'var(--state-success-dot)', strokeWidth: 2, stroke: 'var(--card)' }}
              />
              <Line
                type="monotone"
                dataKey="salidas"
                stroke="var(--state-danger-dot)"
                strokeWidth={3}
                dot={false}
                activeDot={{ r: 5, fill: 'var(--state-danger-dot)', strokeWidth: 2, stroke: 'var(--card)' }}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}

function RiskRing({
  level,
  daysOverdue,
}: {
  level: CollectionPriority['level'];
  daysOverdue: number;
}) {
  const grade =
    level === 'URGENT' || daysOverdue > 45
      ? { letter: 'D', stroke: 'var(--state-danger-dot)', pct: 25, textClass: 'text-rose-600 dark:text-rose-400' }
      : level === 'HIGH' || daysOverdue > 15
        ? {
            letter: 'C',
            stroke: 'var(--state-warning-dot)',
            pct: 50,
            textClass: 'text-amber-600 dark:text-amber-400',
          }
        : {
            letter: 'B',
            stroke: 'var(--state-info-dot)',
            pct: 75,
            textClass: 'text-blue-600 dark:text-blue-400',
          };

  const r = 14;
  const c = 2 * Math.PI * r;
  const offset = c - (grade.pct / 100) * c;

  return (
    <div
      className="relative flex h-9 w-9 shrink-0 items-center justify-center"
      title={`Riesgo ${grade.letter}`}
    >
      <svg className="h-9 w-9 -rotate-90" viewBox="0 0 36 36" aria-hidden="true">
        <circle cx="18" cy="18" r={r} fill="none" stroke="var(--border-soft)" strokeWidth="3" />
        <circle
          cx="18"
          cy="18"
          r={r}
          fill="none"
          stroke={grade.stroke}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
        />
      </svg>
      <span className={`absolute text-[11px] font-extrabold ${grade.textClass}`}>
        {grade.letter}
      </span>
    </div>
  );
}

function initialsOf(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p.charAt(0))
    .join('')
    .toUpperCase();
}

const AVATAR_TONES = [
  'bg-rose-500/12 text-rose-700 dark:text-rose-300',
  'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  'bg-primary-soft text-primary',
  'bg-blue-500/12 text-blue-700 dark:text-blue-300',
];

export function PrioridadesCobranzaCard({
  priorities,
  loading,
}: {
  priorities: CollectionPriority[];
  loading: boolean;
}) {
  return (
    <section className="rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5">
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
        <div>
          <h2 className="text-[15px] font-bold tracking-tight text-text-primary">
            Prioridades de cobranza
          </h2>
          <p className="mt-0.5 text-xs text-text-muted">Ordenadas por riesgo y monto</p>
        </div>
        <Link
          href="/cobranza"
          className="inline-flex items-center gap-1 text-xs font-semibold text-primary transition hover:text-primary-hover"
        >
          Ver cola completa
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {loading ? (
        <div className="space-y-3 p-5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex h-14 items-center gap-3">
              <SkeletonBone className="size-9 shrink-0" />
              <div className="flex-1 space-y-2">
                <SkeletonBone className="h-3.5 w-2/3" />
                <SkeletonBone className="h-3 w-1/2" />
              </div>
              <SkeletonBone className="h-5 w-20" />
            </div>
          ))}
        </div>
      ) : priorities.length === 0 ? (
        <div className="m-5 rounded-2xl bg-surface-subtle px-5 py-8 text-center">
          <p className="text-sm font-semibold text-text-primary">Cartera sin alertas urgentes</p>
          <p className="mt-1 text-xs text-text-muted">
            No hay préstamos en seguimiento prioritario en este momento.
          </p>
        </div>
      ) : (
        <div className="p-3">
          {priorities.map((item, index) => {
            const digits = item.phone?.replace(/\D/g, '') ?? '';
            const wa = digits.length === 10 ? `1${digits}` : digits;
            const isUrgent = item.level === 'URGENT';
            return (
              <div
                key={item.loanId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl px-2 py-3 transition hover:bg-surface-subtle/50"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span
                    className={`flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${AVATAR_TONES[index % AVATAR_TONES.length]}`}
                  >
                    {initialsOf(item.clientName)}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/clientes/${item.clientId}`}
                        className="truncate text-[13px] font-semibold text-text-primary hover:text-primary"
                      >
                        {item.clientName}
                      </Link>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                          isUrgent
                            ? 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
                            : 'bg-amber-400/20 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${isUrgent ? 'bg-rose-500' : 'bg-amber-500'}`}
                        />
                        {isUrgent ? 'Vencido' : 'Atrasado'} · {item.daysOverdue}d
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-text-muted tabular-nums">
                      Préstamo #{item.loanNumber} · {item.overdueInstallments}{' '}
                      {item.overdueInstallments === 1 ? 'cuota vencida' : 'cuotas vencidas'}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2.5">
                  <RiskRing level={item.level} daysOverdue={item.daysOverdue} />
                  <p className="min-w-[88px] text-right text-sm font-bold text-text-primary tabular-nums">
                    <ScaledMoney value={item.overdueAmount} />
                  </p>
                  {wa ? (
                    <a
                      href={`https://wa.me/${wa}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Escribir por WhatsApp a ${item.clientName}`}
                      className="flex size-8 shrink-0 items-center justify-center rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 transition hover:bg-emerald-500/20 dark:text-emerald-300"
                    >
                      <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="size-8 shrink-0" aria-hidden="true" />
                  )}
                  <Link
                    href={`/prestamos/cobrar?loanId=${encodeURIComponent(item.loanId)}`}
                    className="inline-flex h-8 items-center rounded-full bg-primary-soft px-3 text-xs font-semibold text-primary transition hover:bg-primary hover:text-text-inverse"
                  >
                    Cobrar
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
