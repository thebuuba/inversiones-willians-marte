'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Coins,
  Plus,
  Search,
  Sparkles,
  UserRound,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getInvestors } from '@/lib/api/investors';
import { useClientCache } from '@/lib/use-client-cache';
import { cn } from '@/lib/utils';
import {
  formatInvestorCurrency,
  getInvestedCapital,
  getInvestorOverview,
} from './investors-panel.helpers';

const filters = ['Todos', 'Activos', 'Pausados', 'Retirados'] as const;
const pageSize = 8;

const statusLabels = { ACTIVE: 'Activo', PAUSED: 'Pausado', WITHDRAWN: 'Retirado' } as const;

function compactMoney(value: number) {
  if (value >= 1_000_000) return `RD$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `RD$${Math.round(value / 1_000)}k`;
  return `RD$${Math.round(value)}`;
}

function getInitials(name: string) {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

function StatusBadge({ status }: { status: string }) {
  const tone =
    status === 'ACTIVE'
      ? 'bg-primary-soft text-primary'
      : status === 'PAUSED'
        ? 'bg-state-warning-bg text-state-warning'
        : 'bg-surface-muted-ui text-text-secondary';
  return (
    <span className={cn('w-fit rounded-full px-2.5 py-1 text-[11px] font-semibold', tone)}>
      {statusLabels[status as keyof typeof statusLabels] ?? 'Retirado'}
    </span>
  );
}

interface ChartDatum {
  id: string;
  label: string;
  fullName: string;
  capital: number;
  monthlyReturn: number;
  status: string;
}

function CapitalTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: ChartDatum }>;
}) {
  if (!active || !payload?.length) return null;
  const item = payload[0].payload;
  return (
    <div className="rounded-xl border border-border-soft bg-card px-3 py-2 text-xs shadow-elevated">
      <p className="font-bold text-text-primary">{item.fullName}</p>
      <p className="mt-1 text-text-secondary">
        Capital:{' '}
        <span className="font-semibold text-text-primary tabular-nums">
          {formatInvestorCurrency(item.capital)}
        </span>
      </p>
      <p className="text-text-secondary">
        Retorno mensual:{' '}
        <span className="font-semibold text-primary tabular-nums">
          {formatInvestorCurrency(item.monthlyReturn)}
        </span>
      </p>
    </div>
  );
}

export function InvestorsPanel() {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<(typeof filters)[number]>('Todos');
  const [page, setPage] = useState(0);
  const { data, loading, error, retry } = useClientCache('investors', getInvestors);
  const investors = useMemo(() => data ?? [], [data]);
  const overview = useMemo(() => getInvestorOverview(investors), [investors]);
  const investedCapital = useMemo(() => getInvestedCapital(investors), [investors]);
  const initialLoading = loading && !data;

  const year = new Intl.DateTimeFormat('en', {
    year: 'numeric',
    timeZone: 'America/Santo_Domingo',
  }).format(new Date());

  const statusCounts = useMemo(
    () => ({
      Todos: investors.length,
      Activos: investors.filter((i) => i.status === 'ACTIVE').length,
      Pausados: investors.filter((i) => i.status === 'PAUSED').length,
      Retirados: investors.filter((i) => i.status === 'WITHDRAWN').length,
    }),
    [investors],
  );

  const monthlyCommitment = useMemo(
    () =>
      investors
        .filter((inv) => inv.status === 'ACTIVE')
        .reduce((sum, inv) => sum + Number(inv.totalMonthlyReturn ?? inv.monthlyPayment ?? 0), 0),
    [investors],
  );

  const chartData = useMemo<ChartDatum[]>(() => {
    return [...investors]
      .sort(
        (a, b) => Number(b.totalCapital ?? b.capital ?? 0) - Number(a.totalCapital ?? a.capital ?? 0),
      )
      .slice(0, 6)
      .map((inv) => {
        const firstPart = inv.name.trim().split(' ')[0] ?? inv.code;
        return {
          id: inv.id,
          label: firstPart.length > 8 ? `${firstPart.slice(0, 7)}…` : firstPart,
          fullName: inv.name,
          capital: Number(inv.totalCapital ?? inv.capital ?? 0),
          monthlyReturn: Number(inv.totalMonthlyReturn ?? inv.monthlyPayment ?? 0),
          status: inv.status,
        };
      });
  }, [investors]);

  const topInvestors = useMemo(
    () =>
      [...investors]
        .filter((inv) => inv.status === 'ACTIVE')
        .sort(
          (a, b) =>
            Number(b.totalCapital ?? b.capital ?? 0) - Number(a.totalCapital ?? a.capital ?? 0),
        )
        .slice(0, 3),
    [investors],
  );

  const visible = useMemo(() => {
    const statusMap = { Activos: 'ACTIVE', Pausados: 'PAUSED', Retirados: 'WITHDRAWN' } as const;
    const targetStatus = filter === 'Todos' ? undefined : statusMap[filter];
    const query = search.trim().toLocaleLowerCase();
    return investors.filter((investor) => {
      if (targetStatus && investor.status !== targetStatus) return false;
      if (!query) return true;
      return [investor.name, investor.code, investor.cedula ?? '', investor.phone ?? ''].some(
        (value) => value.toLocaleLowerCase().includes(query),
      );
    });
  }, [filter, investors, search]);

  const totalPages = Math.ceil(visible.length / pageSize);
  const currentPage = Math.min(page, Math.max(0, totalPages - 1));
  const rows = visible.slice(currentPage * pageSize, (currentPage + 1) * pageSize);

  return (
    <div className="min-h-screen w-full space-y-4 bg-page px-4 pb-8 pt-2 font-sans text-text-primary sm:px-6">
      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-state-danger/30 bg-state-danger-bg p-4 text-sm text-state-danger"
        >
          <span>{error}</span>
          <button
            className="h-9 rounded-xl bg-text-primary px-4 text-xs font-semibold text-text-inverse"
            onClick={retry}
            type="button"
          >
            Reintentar
          </button>
        </div>
      ) : null}

      {/* Top Bento 8+4 Cockpit */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left 8 cols: Capital Concentration Hero + 3 Stacked KPIs */}
        <section className="rounded-[20px] border border-border-soft bg-card p-5 shadow-card sm:p-6 xl:col-span-8">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-stretch">
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
                    Finanzas · Fondo de inversión
                  </p>
                  <h1 className="mt-1 text-[30px] font-bold leading-none tracking-[-0.03em] text-text-primary tabular-nums sm:text-[34px]">
                    {initialLoading ? '…' : formatInvestorCurrency(investedCapital)}
                  </h1>
                  <p className="mt-1.5 text-xs text-text-secondary">
                    Capital colocado total ·{' '}
                    <span className="font-semibold text-text-primary tabular-nums">
                      {statusCounts.Activos}
                    </span>{' '}
                    inversionistas activos de {investors.length}
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[11px] font-medium text-text-secondary">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-accent-lime" />
                    Activo
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-chart-interest" />
                    Pausado
                  </span>
                </div>
              </div>

              <div className="mt-4 h-[200px] w-full min-w-0">
                {initialLoading ? (
                  <div className="h-full animate-pulse rounded-xl bg-surface-subtle" />
                ) : chartData.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center rounded-xl bg-surface-subtle text-center">
                    <Coins className="h-6 w-6 text-text-muted" />
                    <p className="mt-2 text-xs font-semibold text-text-secondary">
                      Sin concentración de capital registrada aún
                    </p>
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={chartData}
                      margin={{ top: 8, right: 8, left: 4, bottom: 0 }}
                      barCategoryGap="24%"
                    >
                      <CartesianGrid
                        strokeDasharray="3 4"
                        vertical={false}
                        stroke="var(--border-soft)"
                      />
                      <XAxis
                        dataKey="label"
                        axisLine={false}
                        tickLine={false}
                        interval={0}
                        tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                      />
                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        width={62}
                        tickFormatter={compactMoney}
                        tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                      />
                      <Tooltip
                        cursor={{ fill: 'var(--surface-subtle)', radius: 8 }}
                        content={<CapitalTooltip />}
                      />
                      <Bar
                        dataKey="capital"
                        radius={[8, 8, 2, 2]}
                        maxBarSize={36}
                        onClick={(entry) => {
                          const name = (entry as unknown as ChartDatum)?.fullName;
                          if (name) {
                            setSearch((current) => (current === name ? '' : name));
                            setPage(0);
                          }
                        }}
                        className="cursor-pointer"
                      >
                        {chartData.map((entry) => (
                          <Cell
                            key={entry.id}
                            fill={
                              entry.status === 'ACTIVE'
                                ? 'var(--accent-lime)'
                                : entry.status === 'PAUSED'
                                  ? 'var(--chart-interest)'
                                  : 'var(--chart-muted)'
                            }
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Right stacked 3 KPIs matching /inicio */}
            <div className="grid grid-cols-1 gap-4 border-t border-border-soft pt-4 sm:grid-cols-3 lg:w-[225px] lg:shrink-0 lg:grid-cols-1 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
              <div className="flex flex-col justify-center">
                <span className="text-xs font-medium text-text-secondary">
                  Rendimiento promedio
                </span>
                <p className="mt-1 text-[22px] font-bold tracking-[-0.025em] text-primary tabular-nums">
                  {initialLoading
                    ? '…'
                    : `${overview.rate.toLocaleString('es-DO', { maximumFractionDigits: 2 })}%`}
                </p>
                <span className="text-[11px] text-text-muted">interés mensual simple</span>
              </div>

              <div className="flex flex-col justify-center border-t border-border-soft/70 pt-3 sm:border-t-0 sm:pt-0 lg:border-t lg:pt-3">
                <span className="text-xs font-medium text-text-secondary">
                  Compromiso mensual
                </span>
                <p className="mt-1 text-[22px] font-bold tracking-[-0.025em] text-text-primary tabular-nums">
                  {initialLoading ? '…' : formatInvestorCurrency(monthlyCommitment)}
                </p>
                <span className="text-[11px] text-text-muted">pagos estimados activos</span>
              </div>

              <div className="flex flex-col justify-center border-t border-border-soft/70 pt-3 sm:border-t-0 sm:pt-0 lg:border-t lg:pt-3">
                <span className="text-xs font-medium text-text-secondary">
                  Ganancias pagadas ({year})
                </span>
                <p className="mt-1 text-[22px] font-bold tracking-[-0.025em] text-text-primary tabular-nums">
                  {initialLoading
                    ? '…'
                    : overview.yearGains === null
                      ? '—'
                      : formatInvestorCurrency(overview.yearGains)}
                </p>
                <span className="text-[11px] text-text-muted">acumulado distribuido</span>
              </div>
            </div>
          </div>
        </section>

        {/* Right 4 cols: Lime Capital Card + Top Investors */}
        <section className="flex flex-col justify-between gap-4 rounded-[20px] border border-border-soft bg-card p-5 shadow-card xl:col-span-4">
          <div className="iwm-cash-card-gradient rounded-[18px] p-5 text-white">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white/80">
                  Capital activo vigente
                </p>
                <p className="mt-1.5 text-[28px] font-bold leading-none tracking-[-0.03em] tabular-nums">
                  {initialLoading ? '…' : formatInvestorCurrency(overview.capital)}
                </p>
              </div>
              <span className="rounded-full bg-white/20 px-2.5 py-1 text-[11px] font-semibold text-white">
                {statusCounts.Activos} activos
              </span>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Link
                href="/inversionistas/nuevo"
                className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-white px-3 text-xs font-bold text-[#111315] transition hover:bg-white/90"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Nuevo inversionista
              </Link>
              <Link
                href="/caja"
                className="inline-flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-xl bg-white/15 px-3 text-xs font-semibold text-white transition hover:bg-white/25"
              >
                Caja
              </Link>
            </div>
          </div>

          <div className="flex-1">
            <div className="mb-2.5 flex items-center justify-between">
              <p className="text-xs font-bold text-text-primary">Mayores participaciones</p>
              <span className="text-[11px] text-text-muted">% del fondo</span>
            </div>
            {initialLoading ? (
              <div className="space-y-2">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-10 animate-pulse rounded-xl bg-surface-subtle" />
                ))}
              </div>
            ) : topInvestors.length === 0 ? (
              <p className="rounded-xl bg-surface-subtle px-3 py-4 text-center text-xs text-text-muted">
                Aún no hay inversionistas activos.
              </p>
            ) : (
              <div className="space-y-2">
                {topInvestors.map((inv) => {
                  const cap = Number(inv.totalCapital ?? inv.capital ?? 0);
                  const share = overview.capital > 0 ? Math.round((cap / overview.capital) * 100) : 0;
                  return (
                    <Link
                      key={inv.id}
                      href={`/inversionistas/${inv.id}`}
                      className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 transition hover:bg-surface-subtle"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[11px] font-bold text-primary">
                        {getInitials(inv.name)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate font-semibold text-text-primary">
                            {inv.name}
                          </span>
                          <span className="shrink-0 font-bold text-text-primary tabular-nums">
                            {share}%
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted-ui">
                          <div
                            className="h-full rounded-full bg-accent-lime"
                            style={{ width: `${Math.max(share, 4)}%` }}
                          />
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Bottom Directory Card */}
      <section className="overflow-hidden rounded-[20px] border border-border-soft bg-card shadow-card">
        <div className="flex flex-col gap-3 border-b border-border-soft p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-text-primary">Directorio de inversionistas</h2>
            <span className="rounded-full bg-surface-subtle px-2.5 py-0.5 text-xs font-semibold text-text-secondary tabular-nums">
              {visible.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="flex h-9 min-w-[220px] flex-1 items-center gap-2 rounded-xl bg-surface-subtle px-3 focus-within:ring-2 focus-within:ring-primary-border sm:w-64 sm:flex-none">
              <Search className="h-3.5 w-3.5 shrink-0 text-text-muted" aria-hidden="true" />
              <span className="sr-only">Buscar inversionistas</span>
              <input
                className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-text-muted"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(0);
                }}
                placeholder="Buscar nombre, código, cédula..."
              />
            </label>

            <div
              role="group"
              aria-label="Filtrar inversionistas"
              className="flex flex-wrap items-center gap-1 rounded-full bg-surface-subtle p-1"
            >
              {filters.map((item) => (
                <button
                  key={item}
                  type="button"
                  aria-pressed={filter === item}
                  onClick={() => {
                    setFilter(item);
                    setPage(0);
                  }}
                  className={cn(
                    'flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition',
                    filter === item
                      ? 'bg-text-primary text-text-inverse shadow-card'
                      : 'text-text-secondary hover:text-text-primary',
                  )}
                >
                  <span>{item}</span>
                  <span
                    className={cn(
                      'text-[10px] tabular-nums',
                      filter === item ? 'text-text-inverse/75' : 'text-text-muted',
                    )}
                  >
                    {statusCounts[item]}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[820px]">
            <div className="grid grid-cols-[minmax(220px,2fr)_110px_minmax(190px,1.3fr)_140px_minmax(150px,1fr)_36px] items-center gap-4 border-b border-border-soft bg-surface-subtle px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
              <span>Inversionista</span>
              <span>Estado</span>
              <span>Capital y participación</span>
              <span>Rendimiento</span>
              <span>Ganancias pagadas</span>
              <span className="sr-only">Detalle</span>
            </div>

            {initialLoading ? (
              <div className="space-y-3 p-4" role="status">
                <span className="sr-only">Cargando inversionistas...</span>
                {[0, 1, 2, 3, 4].map((row) => (
                  <div className="h-14 animate-pulse rounded-xl bg-surface-muted-ui" key={row} />
                ))}
              </div>
            ) : rows.length === 0 ? (
              <div className="px-5 py-16 text-center">
                <UserRound className="mx-auto h-8 w-8 text-text-muted" />
                <p className="mt-3 text-sm font-semibold text-text-primary">
                  No se encontraron inversionistas.
                </p>
                <Link
                  href="/inversionistas/nuevo"
                  className="mt-3 inline-flex h-10 items-center gap-2 rounded-xl bg-text-primary px-4 text-sm font-semibold text-text-inverse"
                >
                  <Sparkles className="h-4 w-4" />
                  Agregar el primero
                </Link>
              </div>
            ) : (
              rows.map((investor) => {
                const cap = Number(investor.totalCapital ?? investor.capital ?? 0);
                const monthlyRet = Number(
                  investor.totalMonthlyReturn ?? investor.monthlyPayment ?? 0,
                );
                const share = overview.capital > 0 ? Math.min(100, (cap / overview.capital) * 100) : 0;
                return (
                  <Link
                    key={investor.id}
                    href={`/inversionistas/${investor.id}`}
                    aria-label={`Ver estado de cuenta de ${investor.name}`}
                    className="group grid min-h-16 grid-cols-[minmax(220px,2fr)_110px_minmax(190px,1.3fr)_140px_minmax(150px,1fr)_36px] items-center gap-4 border-b border-border-soft px-5 py-3 text-sm transition last:border-b-0 hover:bg-surface-subtle focus-visible:bg-surface-subtle"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {investor.photo ? (
                        <span
                          role="img"
                          aria-label={investor.name}
                          className="h-10 w-10 shrink-0 rounded-full bg-cover bg-center"
                          style={{ backgroundImage: `url(${investor.photo})` }}
                        />
                      ) : (
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary">
                          {getInitials(investor.name)}
                        </span>
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-text-primary">{investor.name}</p>
                        <p className="mt-0.5 truncate text-xs text-text-muted tabular-nums">
                          {investor.code}
                          {investor.phone ? ` · ${investor.phone}` : ''}
                        </p>
                      </div>
                    </div>

                    <StatusBadge status={investor.status} />

                    <div className="min-w-0">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-semibold text-text-primary tabular-nums">
                          {formatInvestorCurrency(cap)}
                        </span>
                        <span className="text-[11px] font-medium text-text-muted tabular-nums">
                          {share.toFixed(0)}%
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted-ui">
                        <div
                          className="h-full rounded-full bg-accent-lime"
                          style={{ width: `${Math.max(share, cap > 0 ? 4 : 0)}%` }}
                        />
                      </div>
                    </div>

                    <div>
                      <span className="font-semibold text-primary tabular-nums">
                        {getInvestorOverview([investor]).rate.toLocaleString('es-DO', {
                          maximumFractionDigits: 2,
                        })}
                        %
                      </span>
                      <span className="mt-0.5 block text-[11px] text-text-muted tabular-nums">
                        {formatInvestorCurrency(monthlyRet)}/mes
                      </span>
                    </div>

                    <span className="font-semibold text-text-primary tabular-nums">
                      {investor.totalGainsPaid === undefined
                        ? '—'
                        : formatInvestorCurrency(investor.totalGainsPaid)}
                    </span>

                    <span className="flex h-8 w-8 items-center justify-center rounded-lg text-text-muted transition group-hover:bg-card group-hover:text-text-primary">
                      <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                    </span>
                  </Link>
                );
              })
            )}
          </div>
        </div>

        <footer className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-t border-border-soft px-5 py-3 text-xs text-text-secondary">
          <span>
            Mostrando <strong className="text-text-primary tabular-nums">{rows.length}</strong> de{' '}
            <strong className="text-text-primary tabular-nums">{visible.length}</strong>{' '}
            inversionistas
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Página anterior"
              disabled={currentPage === 0}
              onClick={() => setPage(currentPage - 1)}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-subtle text-text-secondary disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            {Array.from({ length: Math.min(5, Math.max(totalPages, 1)) }, (_, index) => {
              const number = Math.max(0, Math.min(currentPage - 2, totalPages - 5)) + index;
              return (
                <button
                  key={number}
                  type="button"
                  aria-label={`Página ${number + 1}`}
                  aria-current={currentPage === number ? 'page' : undefined}
                  onClick={() => setPage(number)}
                  className={cn(
                    'h-8 w-8 rounded-full text-xs font-semibold tabular-nums',
                    currentPage === number
                      ? 'bg-text-primary text-text-inverse'
                      : 'text-text-secondary hover:bg-surface-muted-ui',
                  )}
                >
                  {number + 1}
                </button>
              );
            })}
            <button
              type="button"
              aria-label="Página siguiente"
              disabled={currentPage + 1 >= totalPages}
              onClick={() => setPage(currentPage + 1)}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-subtle text-text-secondary disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
}
