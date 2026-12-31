'use client';

import Link from 'next/link';
import { useId, useState, type ReactNode } from 'react';
import { AlertTriangle, ArrowRight, Coins, HandCoins, MessageCircle, Phone } from 'lucide-react';
import {
  CartesianGrid,
  Cell,
  Bar,
  BarChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatDop } from '@/lib/currency';
import { getClientContactLinks } from '@/components/clients/client-contact-links';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';
import { actionMotionClass, roundActionTones } from '@/components/ui/visual-system';
import type {
  CollectionPriority,
  DashboardHomeInvestorSummary,
  MonthlyCollection,
  PortfolioGroup,
} from '@/lib/api/dashboard';
import type { CashWeekDaySummary } from '@/lib/api/cash';
import type { InvestorItem } from '@inversiones/shared';
import {
  formatInvestorDueCountdown,
  getFeaturedInvestorsForDashboard,
  getInvestorCoverageMetrics,
  getInvestorDashboardSummary,
  type InvestorDashboardSummary,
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
  collectedToday,
  overdueAmount,
  loading,
}: {
  portfolioBalance: number;
  collectedToday: number;
  overdueAmount: number;
  loading: boolean;
}) {
  if (loading) {
    return (
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="flex min-h-[104px] items-center gap-3 rounded-panel bg-card px-5 py-4 shadow-card dark:ring-1 dark:ring-white/5 2xl:gap-4"
          >
            <SkeletonBone className="size-12 shrink-0" />
            <div className="min-w-0 flex-1 space-y-2">
              <SkeletonBone className="h-3 w-24 max-w-full" />
              <SkeletonBone className="h-5 w-32 max-w-full" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {/* Cartera activa */}
      <div className="flex min-h-[104px] items-center gap-3 rounded-panel bg-card px-5 py-4 shadow-card dark:ring-1 dark:ring-white/5 2xl:gap-4">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
          <Coins className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-medium text-text-muted">Cartera activa</p>
          <p className="mt-0.5 truncate text-[22px] font-extrabold leading-tight tracking-tight text-text-primary 2xl:text-[26px]">
            <ScaledMoney value={portfolioBalance} />
          </p>
        </div>
      </div>

      {/* Cobrado hoy */}
      <div className="flex min-h-[104px] items-center gap-3 rounded-panel bg-card px-5 py-4 shadow-card dark:ring-1 dark:ring-white/5 2xl:gap-4">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
          <HandCoins className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-medium text-text-muted">Cobrado hoy</p>
          <p className="mt-0.5 truncate text-[22px] font-extrabold leading-tight tracking-tight text-text-primary 2xl:text-[26px]">
            <ScaledMoney value={collectedToday} />
          </p>
        </div>
      </div>

      {/* Capital en mora */}
      <div className="flex min-h-[104px] items-center gap-3 rounded-panel bg-card px-5 py-4 shadow-card dark:ring-1 dark:ring-white/5 2xl:gap-4">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
          <AlertTriangle className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-medium text-text-muted">Capital en mora</p>
          <p className="mt-0.5 truncate text-[22px] font-extrabold leading-tight tracking-tight text-text-primary 2xl:text-[26px]">
            <ScaledMoney value={overdueAmount} />
          </p>
        </div>
      </div>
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
      color: 'var(--action-primary)',
      dotClass: 'bg-action-primary',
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

  const healthyPct = slices[0].pct;
  const chartData = slices.filter((s) => s.amount > 0);
  const fallbackData = [
    { key: 'empty', label: 'Sin cartera', amount: 1, color: 'var(--border-soft)' },
  ];

  return (
    <section className="flex min-h-[276px] flex-col rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5">
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
        <div>
          <h2 className="text-[15px] font-bold tracking-tight text-text-primary">
            Salud de la cartera
          </h2>
          <p className="mt-0.5 text-xs text-text-muted">Saldo pendiente por estado</p>
        </div>
        {!loading && (
          <span className="rounded-full bg-primary-soft px-2.5 py-1 text-[11px] font-bold text-primary tabular-nums">
            {healthyPct}% sana
          </span>
        )}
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
                  innerRadius={56}
                  outerRadius={84}
                  paddingAngle={3}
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
              <span className="text-[10px] font-bold tracking-[0.12em] text-text-muted">ACTIVA</span>
              <span className="text-base font-extrabold text-text-primary tabular-nums">
                {Math.round(portfolioBalance).toLocaleString('en-US')}
              </span>
            </div>
          </div>

          <ul className="w-full min-w-[140px] flex-1 space-y-3.5">
            {slices.map((slice) => (
              <li key={slice.key} className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                <span
                  className={`size-2.5 shrink-0 rounded-full ${slice.dotClass}`}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-text-primary">{slice.label}</p>
                  <p className="text-xs text-text-muted tabular-nums">
                    {slice.count} · {slice.pct}%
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

function initialsOf(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p.charAt(0))
    .join('')
    .toUpperCase();
}

export function InversionistasResumenCard({
  investors,
  summary: providedSummary,
  loading,
  error,
  onRetry,
  restricted = false,
}: {
  investors?: InvestorItem[];
  summary?: DashboardHomeInvestorSummary | InvestorDashboardSummary | null;
  loading: boolean;
  error?: string | null;
  onRetry?: () => void;
  restricted?: boolean;
}) {
  const [selectedTab, setSelectedTab] = useState<'pending' | 'upcoming'>('pending');
  const summary = providedSummary ?? getInvestorDashboardSummary(investors ?? []);
  const coverage = getInvestorCoverageMetrics(summary);
  // Compact home rows include every field consumed by the featured-row selector.
  const featuredInvestors = getFeaturedInvestorsForDashboard(
    summary as unknown as Pick<InvestorDashboardSummary, 'pending' | 'upcoming'>,
    3,
  );
  const nextWithdrawal = summary.scheduledWithdrawals[0];
  const nextCutoff = summary.upcoming[0];

  return (
    <section className="relative flex min-h-[276px] flex-col rounded-panel bg-card p-5 text-text-primary shadow-card dark:ring-1 dark:ring-white/5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="text-[15px] font-bold text-text-primary">Inversionistas</h2>
          <Link
            href="/inversionistas"
            className="rounded-full text-xs font-semibold text-primary hover:text-primary-hover focus-visible:outline-primary"
          >
            Ver todos <span aria-hidden="true">→</span>
          </Link>
        </div>
        <div role="group" aria-label="Vista de inversionistas" className="inline-flex rounded-full bg-surface-subtle p-0.5 text-[11px] font-bold">
          {([
            { key: 'pending', label: 'Pendientes' },
            { key: 'upcoming', label: 'Próximos' },
          ] as const).map((tab) => (
            <button
              key={tab.key}
              type="button"
              aria-pressed={selectedTab === tab.key}
              disabled={restricted || Boolean(error) || loading || summary.activeCount === 0}
              onClick={() => setSelectedTab(tab.key)}
              className={`rounded-full px-3 py-1.5 transition-colors duration-150 focus-visible:outline-primary disabled:cursor-default motion-reduce:transition-none ${
                selectedTab === tab.key
                  ? 'bg-action-primary text-action-foreground shadow-sm'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {restricted ? (
        <p className="my-auto py-8 text-xs leading-relaxed text-text-secondary">
          Resumen disponible solo para administración.
        </p>
      ) : error ? (
        <div role="alert" className="my-auto py-6">
          <p className="text-sm font-semibold text-text-primary">No se pudo cargar el resumen.</p>
          <p className="mt-1 text-xs text-text-secondary">{error}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className={`mt-3 inline-flex items-center rounded-full bg-card px-3.5 py-1.5 text-xs font-bold text-violet-700 ${actionMotionClass} focus-visible:ring-primary`}
            >
              Reintentar
            </button>
          )}
        </div>
      ) : loading ? (
        <div role="status" aria-label="Cargando resumen de inversionistas" className="mt-5 flex flex-1 flex-col gap-3">
          <span aria-hidden="true" className="h-3 w-32 rounded-full bg-surface-subtle" />
          <span aria-hidden="true" className="h-9 w-44 max-w-full rounded-full bg-surface-subtle" />
          <span aria-hidden="true" className="h-1.5 w-full rounded-full bg-surface-subtle" />
          <div aria-hidden="true" className="mt-auto grid grid-cols-3 gap-3 rounded-2xl bg-surface-subtle px-3.5 py-2.5">
            {[0, 1, 2].map((index) => (
              <div key={index} className="space-y-2">
                <span className="block h-3 w-16 max-w-full rounded-full bg-surface-subtle" />
                <span className="block h-4 w-24 max-w-full rounded-full bg-surface-subtle" />
              </div>
            ))}
          </div>
          <span className="sr-only">Cargando resumen de inversionistas…</span>
        </div>
      ) : summary.activeCount === 0 ? (
        <div className="my-auto py-6">
          <p className="text-sm font-semibold text-text-primary">Sin inversionistas activos</p>
          <p className="mt-1 text-xs leading-relaxed text-text-secondary">
            Los compromisos aparecerán cuando haya inversiones activas.
          </p>
          <Link
            href="/inversionistas"
            className={`mt-3 inline-flex items-center gap-1.5 rounded-full bg-surface-subtle px-3.5 py-1.5 text-xs font-bold text-text-primary hover:bg-surface-muted-ui ${actionMotionClass} focus-visible:ring-primary`}
          >
            Ir a Inversionistas
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      ) : selectedTab === 'pending' ? (
        <div className="mt-5 flex flex-1 flex-col gap-4">
          <div className="rounded-2xl bg-amber-50 p-4 dark:bg-amber-500/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium text-text-secondary">
                {summary.pendingCount > 0 ? 'Intereses pendientes' : 'Intereses al día'}
              </p>
              <span className="rounded-full bg-surface-subtle px-2.5 py-0.5 text-[10.5px] font-semibold text-text-primary tabular-nums">
                {summary.weightedRate.toFixed(1)}% prom.
              </span>
            </div>
            <p className="mt-1 text-[30px] font-extrabold leading-tight tracking-tight text-amber-950 dark:text-amber-100 tabular-nums">
              <ScaledMoney value={summary.pendingAmount} prefixClassName="text-text-muted" />
            </p>
            <div className="mt-3 flex items-center gap-3">
              <div
                role="progressbar"
                aria-label="Inversionistas al día"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={coverage.upToDatePct}
                className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-muted-ui"
              >
                <div className="h-full rounded-full bg-action-primary" style={{ width: `${coverage.upToDatePct}%` }} />
              </div>
              <span className="shrink-0 text-[10.5px] font-medium text-text-secondary tabular-nums">
                {coverage.upToDatePct}% al día
              </span>
            </div>
          </div>

          {summary.scheduledWithdrawalsCount > 0 && nextWithdrawal && (
            <Link
              href={`/inversiones/${nextWithdrawal.investmentId}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-100 px-3 py-1.5 text-xs text-amber-900 hover:bg-amber-200 dark:bg-amber-500/15 dark:text-amber-200 focus-visible:outline-primary"
            >
              <span className="min-w-0 flex-1 font-semibold">
                {summary.scheduledWithdrawalsCount === 1
                  ? `Retiro: ${nextWithdrawal.investor.name}`
                  : `${summary.scheduledWithdrawalsCount} retiros programados`}{' '}
                · {nextWithdrawal.timing.shortDateLabel}
              </span>
              <span className="font-bold tabular-nums">
                <ScaledMoney value={summary.scheduledWithdrawalsTotal} decimals={0} prefixClassName="opacity-65" />
              </span>
            </Link>
          )}

          <dl className="mt-auto grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="min-w-0 rounded-2xl bg-violet-50 p-3 dark:bg-violet-500/10">
              <dt className="text-[10.5px] font-medium text-text-muted">Capital captado</dt>
              <dd className="mt-1 break-words text-[13px] font-bold text-text-primary tabular-nums">
                <ScaledMoney value={summary.totalCapital} decimals={0} prefixClassName="text-text-muted" />
              </dd>
            </div>
            <div className="min-w-0 rounded-2xl bg-amber-50 p-3 dark:bg-amber-500/10">
              <dt className="text-[10.5px] font-medium text-text-muted">Costo mensual</dt>
              <dd className="mt-1 break-words text-[13px] font-bold text-text-primary tabular-nums">
                <ScaledMoney value={summary.monthlyObligation} decimals={0} prefixClassName="text-text-muted" />
              </dd>
            </div>
            <div className="min-w-0 rounded-2xl bg-sky-50 p-3 dark:bg-sky-500/10">
              <dt className="text-[10.5px] font-medium text-text-muted">Activos</dt>
              <dd className="mt-1 text-[13px] font-bold text-text-primary tabular-nums">
                {summary.activeCount}
                {nextCutoff && (
                  <span className="mt-0.5 block text-[10px] font-medium text-text-muted">
                    {formatInvestorDueCountdown(nextCutoff.daysUntilDue)}
                  </span>
                )}
              </dd>
            </div>
          </dl>
        </div>
      ) : (
        <div className="mt-4 flex flex-1 flex-col justify-center gap-2">
          {featuredInvestors.length === 0 ? (
            <p className="py-6 text-xs text-text-secondary">Sin pagos pendientes ni cortes próximos.</p>
          ) : featuredInvestors.map((row) => (
            <Link
              key={`${row.kind}-${row.investorId}`}
              href={`/inversionistas/${row.investorId}`}
              className="flex items-center justify-between gap-3 rounded-xl bg-surface-subtle px-3 py-2 transition-colors duration-150 hover:bg-surface-muted-ui focus-visible:outline-primary motion-reduce:transition-none"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-card text-[11px] font-bold text-violet-700">
                  {initialsOf(row.name)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-text-primary">{row.name}</p>
                  <p className="truncate text-[11px] text-text-muted tabular-nums">{row.subtitle}</p>
                </div>
              </div>
              <p className="shrink-0 text-right text-[13px] font-bold text-text-primary tabular-nums">
                <ScaledMoney value={row.amount} prefixClassName="text-text-muted" />
              </p>
            </Link>
          ))}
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
  error,
  cashError,
  onRetry,
  cashRestricted = false,
}: {
  cashWeek: CashWeekDaySummary[];
  monthlyCollections: MonthlyCollection[];
  loading: boolean;
  error?: string | null;
  cashError?: string | null;
  onRetry?: () => void;
  cashRestricted?: boolean;
}) {
  const chartDescriptionId = useId();
  const hasWeekActivity = cashWeek.some((day) => day.income > 0 || day.expense > 0);
  const [selectedRange, setSelectedRange] = useState<'auto' | '7d' | '12m'>('auto');
  const range: '7d' | '12m' =
    selectedRange === 'auto'
      ? !cashRestricted && (hasWeekActivity || monthlyCollections.length === 0)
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

  const activeError = error || (range === '7d' ? cashError : null);

  const primarySeriesLabel = range === '7d' ? 'Entradas' : 'Cobrado';
  const secondarySeriesLabel = range === '7d' ? 'Salidas' : 'Esperado';

  return (
    <section aria-describedby={chartDescriptionId} className="rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5">
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
        <div>
          <h2 className="text-[15px] font-bold tracking-tight text-text-primary">
            {range === '7d' ? 'Entradas y salidas' : 'Cobros mensuales'}
          </h2>
          <p id={chartDescriptionId} className="mt-0.5 text-xs text-text-muted">
            {range === '7d'
              ? 'Flujo real de caja · últimos 7 días'
              : 'Cobro mensual vs. esperado · últimos 12 meses'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-3 text-xs font-semibold text-text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-action-primary" aria-hidden="true" />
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
        {activeError ? (
          <div role="alert" className="flex h-full flex-col items-center justify-center rounded-2xl bg-state-danger-bg px-5 text-center">
            <p className="text-sm font-semibold text-state-danger">No se pudo cargar la gráfica.</p>
            <p className="mt-1 text-xs text-state-danger">{activeError}</p>
            {onRetry && <button type="button" onClick={onRetry} className={`mt-3 rounded-full bg-card px-4 py-2 text-xs font-semibold text-text-primary ${actionMotionClass}`}>Reintentar</button>}
          </div>
        ) : range === '7d' && cashRestricted ? (
          <div className="flex h-full flex-col items-center justify-center rounded-2xl bg-surface-subtle px-5 text-center">
            <p className="text-sm font-semibold text-text-primary">Acceso a caja restringido</p>
            <p className="mt-1 text-xs text-text-muted">Puedes consultar los cobros mensuales en la vista de 12 meses.</p>
          </div>
        ) : loading ? (
          <div className="flex h-full w-full items-end gap-4 rounded-2xl border-b border-border-soft px-3 pb-3">
            {['h-2/5', 'h-3/5', 'h-1/2', 'h-4/5', 'h-2/3', 'h-5/6', 'h-3/5'].map(
              (height, index) => (
                <SkeletonBone
                  key={index}
                  className={`flex-1 rounded-t-xl rounded-b-md ${height}`}
                />
              ),
            )}
          </div>
        ) : data.length === 0 || data.every((item) => item.entradas === 0 && item.salidas === 0) ? (
          <div className="flex h-full flex-col items-center justify-center rounded-2xl bg-surface-subtle text-center">
            <p className="text-sm font-semibold text-text-primary">Sin {range === '7d' ? 'movimientos de caja' : 'cobros registrados'} en este período</p>
            <p className="mt-1 text-xs text-text-muted">Los importes aparecerán cuando haya actividad real.</p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={180}>
            <BarChart accessibilityLayer data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }} barGap={4} barCategoryGap="24%">
              <CartesianGrid stroke="var(--border-soft)" strokeDasharray="4 6" vertical={false} />
              <XAxis dataKey="label" interval={range === '7d' ? 0 : 'preserveStartEnd'} axisLine={false} tickLine={false} tick={{ fill: 'var(--text-muted)', fontSize: 10 }} tickMargin={10} />
              <YAxis width={55} axisLine={false} tickLine={false} tick={{ fill: 'var(--text-muted)', fontSize: 10 }} tickFormatter={(value: number) => new Intl.NumberFormat('es-DO', { notation: 'compact', maximumFractionDigits: 1 }).format(value)} />
              <Tooltip
                cursor={{ fill: 'var(--surface-subtle)', radius: 12 }}
                formatter={(value, name) => [formatDop(Number(value ?? 0), { space: true, decimals: 0 }), name === 'entradas' ? primarySeriesLabel : secondarySeriesLabel]}
                contentStyle={{ borderRadius: '14px', border: '1px solid var(--border-soft)', background: 'var(--card)', color: 'var(--text-primary)', fontSize: '12px', boxShadow: 'var(--shadow-card)' }}
              />
              <Bar dataKey="entradas" fill="var(--action-primary)" radius={[9, 9, 0, 0]} maxBarSize={28} isAnimationActive={false} />
              <Bar dataKey="salidas" fill="var(--state-danger-dot)" radius={[9, 9, 0, 0]} maxBarSize={28} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
      {!loading && !activeError && !(range === '7d' && cashRestricted) && data.length > 0 && (
        <table className="sr-only">
          <caption>Importes reales por período de {range === '7d' ? 'caja' : 'cobros mensuales'}</caption>
          <thead><tr><th scope="col">Período</th><th scope="col">{primarySeriesLabel}</th><th scope="col">{secondarySeriesLabel}</th></tr></thead>
          <tbody>{data.map((item, index) => <tr key={`${item.label}-${index}`}><th scope="row">{item.label}</th><td>{formatDop(item.entradas, { space: true, decimals: 2 })}</td><td>{formatDop(item.salidas, { space: true, decimals: 2 })}</td></tr>)}</tbody>
        </table>
      )}
    </section>
  );
}

function DashboardActionTooltip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="group/action relative inline-flex shrink-0">
      {children}
      <span role="tooltip" className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-text-primary px-2.5 py-1.5 text-[11px] font-semibold text-card opacity-0 shadow-card transition-opacity duration-150 group-hover/action:opacity-100 group-focus-within/action:opacity-100 motion-reduce:transition-none">
        {label}
      </span>
    </span>
  );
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
        <div className="divide-y divide-border-soft/70 px-5 pb-2 pt-2">
          {priorities.map((item, index) => {
            const { callHref, whatsAppHref } = getClientContactLinks(item.phone);
            const isUrgent = item.level === 'URGENT';
            return (
              <div
                key={item.loanId}
                className="-mx-2 flex flex-col items-stretch justify-between gap-3 rounded-2xl px-2 py-3 transition-colors duration-150 hover:bg-surface-subtle/50 motion-reduce:transition-none sm:flex-row sm:flex-wrap sm:items-center"
              >
                <div className="flex w-full min-w-0 items-center gap-3 sm:w-auto sm:flex-1">
                  <span
                    className={`flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${AVATAR_TONES[index % AVATAR_TONES.length]}`}
                  >
                    {initialsOf(item.clientName)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/clientes/${item.clientId}`}
                        className="max-w-full break-words text-[13.5px] font-bold text-text-primary hover:text-primary sm:truncate"
                      >
                        {item.clientName}
                      </Link>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${
                          isUrgent
                            ? 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
                            : 'bg-amber-400/20 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        {isUrgent ? 'Vencido' : 'Atrasado'} · {item.daysOverdue}d
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-text-muted tabular-nums">
                      Préstamo #{item.loanNumber} · {item.overdueInstallments}{' '}
                      {item.overdueInstallments === 1 ? 'cuota vencida' : 'cuotas vencidas'}
                    </p>
                  </div>
                </div>

                <div className="flex w-full min-w-0 flex-wrap items-center gap-2.5 sm:w-auto sm:shrink-0">
                  <p className="mr-auto shrink-0 whitespace-nowrap text-sm font-bold text-text-primary tabular-nums sm:mr-0 sm:min-w-[88px] sm:text-right">
                    <ScaledMoney value={item.overdueAmount} />
                  </p>
                  {callHref && (
                    <DashboardActionTooltip label="Llamar">
                      <a href={callHref} aria-label={`Llamar a ${item.clientName}`} className={`flex size-9 shrink-0 items-center justify-center rounded-full ${roundActionTones.call} ${actionMotionClass}`}>
                        <Phone className="size-4" aria-hidden="true" />
                      </a>
                    </DashboardActionTooltip>
                  )}
                  {whatsAppHref && (
                    <DashboardActionTooltip label="WhatsApp">
                      <a href={whatsAppHref} target="_blank" rel="noopener noreferrer" aria-label={`Escribir por WhatsApp a ${item.clientName}`} className={`flex size-9 shrink-0 items-center justify-center rounded-full ${roundActionTones.message} ${actionMotionClass}`}>
                        <MessageCircle className="size-4" aria-hidden="true" />
                      </a>
                    </DashboardActionTooltip>
                  )}
                  <Link
                    href={`/prestamos/cobrar?loanId=${encodeURIComponent(item.loanId)}`}
                    className={`inline-flex h-8 items-center rounded-full bg-primary-soft px-3.5 text-xs font-semibold text-primary hover:bg-action-primary hover:text-action-foreground ${actionMotionClass}`}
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
