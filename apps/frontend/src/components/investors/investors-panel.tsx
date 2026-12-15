'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Search, UserRound, X } from 'lucide-react';
import type { InvestorItem } from '@inversiones/shared';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { getInvestors } from '@/lib/api/investors';
import { useClientCache } from '@/lib/use-client-cache';
import { cn } from '@/lib/utils';
import { getInvestedCapital, getInvestorOverview } from './investors-panel.helpers';

const filters = ['Todos', 'Con pendientes', 'Activos', 'Retirados'] as const;
const pageSize = 8;

function pendingInterest(investor: InvestorItem) {
  return (investor.investments ?? []).reduce((sum, inv) => sum + Number(inv.pendingAmount ?? 0), 0);
}

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join('')
    .toUpperCase();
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
  const unavailable = Boolean(error && !data);

  const statusCounts = useMemo(
    () => ({
      Todos: investors.length,
      'Con pendientes': investors.filter((investor) => pendingInterest(investor) > 0).length,
      Activos: investors.filter((investor) => investor.status === 'ACTIVE').length,
      Retirados: investors.filter((investor) => investor.status === 'WITHDRAWN').length,
    }),
    [investors],
  );
  const monthlyCommitment = useMemo(
    () =>
      investors
        .filter((investor) => investor.status === 'ACTIVE')
        .reduce(
          (sum, investor) =>
            sum + Number(investor.totalMonthlyReturn ?? investor.monthlyPayment ?? 0),
          0,
        ),
    [investors],
  );
  const totalPendingInterest = useMemo(
    () => investors.reduce((sum, investor) => sum + pendingInterest(investor), 0),
    [investors],
  );

  const visible = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('es-DO');
    return investors.filter((investor) => {
      if (filter === 'Con pendientes' && pendingInterest(investor) <= 0) return false;
      if (filter === 'Activos' && investor.status !== 'ACTIVE') return false;
      if (filter === 'Retirados' && investor.status !== 'WITHDRAWN') return false;
      return (
        !query ||
        [investor.name, investor.code, investor.cedula ?? '', investor.phone ?? ''].some((value) =>
          value.toLocaleLowerCase('es-DO').includes(query),
        )
      );
    });
  }, [filter, investors, search]);

  const totalPages = Math.ceil(visible.length / pageSize);
  const currentPage = Math.min(page, Math.max(0, totalPages - 1));
  const rows = visible.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const metrics = [
    { label: 'Capital captado', value: <ScaledMoney value={investedCapital} /> },
    { label: 'Costo mensual', value: <ScaledMoney value={monthlyCommitment} /> },
    {
      label: 'Intereses pendientes',
      value: <ScaledMoney value={totalPendingInterest} />,
      danger: totalPendingInterest > 0,
    },
    {
      label: 'Tasa promedio',
      value: `${overview.rate.toLocaleString('es-DO', { maximumFractionDigits: 2 })}%`,
    },
  ];

  return (
    <div className="min-h-screen w-full min-w-0 space-y-6 bg-page px-4 pb-10 pt-2 font-sans text-text-primary sm:px-6 xl:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight text-text-primary">Inversionistas</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/inversionistas/nuevo"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border-soft bg-card px-4 text-sm font-medium text-text-primary shadow-soft transition hover:bg-surface-subtle"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nuevo inversionista
          </Link>
          <Link
            href="/inversionistas/pago"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-bold text-text-inverse shadow-action transition hover:bg-primary-hover"
          >
            Pagar intereses
          </Link>
        </div>
      </header>
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-panel bg-card p-5 text-sm text-state-danger shadow-card dark:ring-1 dark:ring-white/5"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={retry}
            className="h-9 rounded-xl bg-primary px-4 text-xs font-semibold text-text-inverse shadow-action transition hover:bg-primary-hover"
          >
            Reintentar
          </button>
        </div>
      )}
      <section
        aria-label="Resumen de inversionistas"
        aria-busy={initialLoading}
        className="flex flex-wrap items-center gap-x-10 gap-y-4 px-1"
      >
        {metrics.map((metric) => (
          <div key={metric.label} className="min-w-0 space-y-1">
            <p className="text-xs text-text-muted">{metric.label}</p>
            {initialLoading ? (
              <div
                className="h-8 w-32 animate-pulse rounded-lg bg-surface-muted-ui"
                aria-label="Cargando"
              />
            ) : (
              <p
                className={cn(
                  'text-2xl font-semibold tracking-tight tabular-nums',
                  metric.danger && !unavailable ? 'text-state-danger' : 'text-text-primary',
                )}
              >
                {unavailable ? '—' : metric.value}
              </p>
            )}
          </div>
        ))}
      </section>
      <section
        aria-label="Directorio de inversionistas"
        className="overflow-hidden rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5"
      >
        <div className="flex flex-wrap items-center gap-3 border-b border-border-soft p-4">
          <div className="flex h-10 w-full max-w-sm items-center gap-2 rounded-xl bg-surface-subtle px-3 text-sm focus-within:ring-2 focus-within:ring-primary">
            <Search className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
            <input
              aria-label="Buscar inversionista por nombre, código o teléfono"
              placeholder="Buscar inversionista por nombre, código o teléfono..."
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(0);
              }}
              className="h-full w-full min-w-0 rounded-xl bg-transparent text-text-primary outline-none placeholder:text-text-muted focus-visible:outline-none"
            />
            {search && (
              <button
                type="button"
                aria-label="Limpiar búsqueda"
                onClick={() => {
                  setSearch('');
                  setPage(0);
                }}
                className="flex size-7 shrink-0 items-center justify-center rounded-xl text-text-muted transition hover:bg-card hover:text-text-primary"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
          <div
            role="group"
            aria-label="Filtrar inversionistas"
            className="ml-auto inline-flex flex-wrap items-center gap-0.5 rounded-xl bg-surface-subtle p-1"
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
                  'inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition',
                  filter === item
                    ? 'bg-card text-text-primary shadow-soft'
                    : 'text-text-muted hover:text-text-primary',
                )}
              >
                {item}
                <span className="rounded-full bg-primary-soft px-1.5 py-0.5 text-[10px] font-semibold text-primary tabular-nums">
                  {initialLoading || unavailable ? '—' : statusCounts[item]}
                </span>
              </button>
            ))}
          </div>
        </div>
        {initialLoading ? (
          <div role="status" className="space-y-3 p-5">
            <span className="sr-only">Cargando inversionistas...</span>
            {[0, 1, 2, 3, 4].map((row) => (
              <div key={row} className="h-16 animate-pulse rounded-2xl bg-surface-subtle" />
            ))}
          </div>
        ) : unavailable ? (
          <p className="px-5 py-14 text-center text-sm text-text-muted">
            El directorio no está disponible. Reintenta la carga.
          </p>
        ) : rows.length === 0 ? (
          <div role="status" className="px-5 py-14 text-center">
            <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary">
              <UserRound className="h-6 w-6" aria-hidden="true" />
            </span>
            <p className="mt-3 text-sm font-semibold text-text-primary">
              {investors.length === 0
                ? 'Aún no hay inversionistas.'
                : 'No se encontraron inversionistas.'}
            </p>
            {investors.length === 0 ? (
              <Link
                href="/inversionistas/nuevo"
                className="mt-3 inline-flex h-10 items-center rounded-xl border border-border-soft px-4 text-sm font-medium text-text-primary transition hover:bg-surface-subtle"
              >
                Agregar inversionista
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setFilter('Todos');
                  setPage(0);
                }}
                className="mt-3 h-10 rounded-xl bg-primary-soft px-4 text-sm font-semibold text-primary transition hover:bg-primary-border"
              >
                Limpiar filtros
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="divide-y divide-border-soft md:min-w-[760px]">
              {rows.map((investor) => {
                const capital = Number(investor.totalCapital ?? investor.capital ?? 0);
                const monthlyReturn = Number(
                  investor.totalMonthlyReturn ?? investor.monthlyPayment ?? 0,
                );
                const activeCount =
                  investor.activeInvestments ??
                  (investor.investments ?? []).filter(
                    (investment) => investment.status === 'ACTIVE',
                  ).length;
                const rate = getInvestorOverview([investor]).rate;
                const pending = pendingInterest(investor);
                const pendingMonths = (investor.investments ?? []).reduce(
                  (sum, investment) => sum + Number(investment.pendingMonths ?? 0),
                  0,
                );
                const withdrawn = investor.status === 'WITHDRAWN';
                const badge = withdrawn
                  ? 'bg-state-neutral-bg text-state-neutral'
                  : pending > 0
                    ? 'bg-state-danger-bg text-state-danger'
                    : 'bg-state-success-bg text-state-success';
                const dot = withdrawn
                  ? 'bg-state-neutral-dot'
                  : pending > 0
                    ? 'bg-state-danger-dot'
                    : 'bg-state-success-dot';
                const label = withdrawn
                  ? 'Retirado'
                  : pending > 0
                    ? pendingMonths > 0
                      ? `${pendingMonths} ${pendingMonths === 1 ? 'mes pendiente' : 'meses pendientes'}`
                      : 'Intereses pendientes'
                    : 'Al día';
                return (
                  <Link
                    key={investor.id}
                    href={`/inversionistas/${investor.id}`}
                    aria-label={`Ver estado de cuenta de ${investor.name}`}
                    className="group grid grid-cols-[auto_1fr_auto] items-center gap-4 px-5 py-4 transition hover:bg-surface-subtle/60 focus-visible:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary md:grid-cols-[auto_minmax(0,1.4fr)_minmax(130px,0.9fr)_minmax(140px,0.9fr)_minmax(150px,1fr)_20px]"
                  >
                    {investor.photo ? (
                      <span
                        role="img"
                        aria-label={investor.name}
                        className="size-9 shrink-0 rounded-full bg-primary-soft bg-cover bg-center"
                        style={{ backgroundImage: `url(${investor.photo})` }}
                      />
                    ) : (
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary">
                        {getInitials(investor.name)}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-text-primary">
                        {investor.name}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-text-muted tabular-nums">
                        {investor.code}
                        {investor.phone ? ` · ${investor.phone}` : ''}
                      </p>
                    </div>
                    <div className="hidden min-w-0 md:block">
                      <p className="text-sm font-medium text-text-secondary tabular-nums">
                        {activeCount > 0
                          ? `${activeCount} ${activeCount === 1 ? 'activa' : 'activas'}`
                          : withdrawn
                            ? 'Retirado'
                            : investor.status === 'PAUSED'
                              ? 'Pausado'
                              : 'Sin inversiones activas'}
                      </p>
                      <p className="mt-0.5 text-[11px] text-text-muted tabular-nums">
                        {rate.toLocaleString('es-DO', { maximumFractionDigits: 2 })}% mensual
                      </p>
                    </div>
                    <div className="col-start-2 min-w-0 md:col-start-auto">
                      <ScaledMoney
                        value={capital}
                        decimals={2}
                        className="text-sm font-semibold text-text-primary"
                      />
                      <p className="mt-0.5 text-[11px] text-text-muted tabular-nums">
                        <ScaledMoney value={monthlyReturn} decimals={2} />
                        /mes
                      </p>
                    </div>
                    <div className="col-start-2 min-w-0 space-y-1 md:col-start-auto">
                      <p
                        className={cn(
                          'text-sm font-semibold tabular-nums',
                          pending > 0 ? 'text-state-danger' : 'text-text-primary',
                        )}
                      >
                        <span className="sr-only">Intereses pendientes: </span>
                        <ScaledMoney value={pending} decimals={2} />
                      </p>
                      <span
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[10px] font-semibold tabular-nums',
                          badge,
                        )}
                      >
                        <span
                          className={cn('size-1.5 shrink-0 rounded-full', dot)}
                          aria-hidden="true"
                        />
                        {label}
                      </span>
                      {pendingMonths >= 2 && (
                        <span
                          className="ml-1.5 inline-block size-1.5 rounded-full bg-state-danger-dot"
                          role="img"
                          aria-label="Dos o más mensualidades pendientes"
                        />
                      )}
                    </div>
                    <ChevronRight
                      className="col-start-3 row-start-1 h-4 w-4 text-text-muted transition group-hover:text-primary md:col-start-auto md:row-start-auto"
                      aria-hidden="true"
                    />
                  </Link>
                );
              })}
            </div>
          </div>
        )}
        {!initialLoading && !unavailable && (
          <footer className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-t border-border-soft px-5 py-3 text-xs text-text-muted">
            <span className="tabular-nums">
              Mostrando <strong className="font-semibold text-text-primary">{rows.length}</strong>{' '}
              de <strong className="font-semibold text-text-primary">{visible.length}</strong>{' '}
              inversionistas
            </span>
            {totalPages > 1 && (
              <nav aria-label="Paginación de inversionistas" className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Página anterior"
                  disabled={currentPage === 0}
                  onClick={() => setPage(currentPage - 1)}
                  className="flex size-8 items-center justify-center rounded-xl bg-surface-subtle text-text-secondary transition hover:bg-primary-soft disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                {Array.from({ length: Math.min(5, totalPages) }, (_, index) => {
                  const number = Math.max(0, Math.min(currentPage - 2, totalPages - 5)) + index;
                  return (
                    <button
                      key={number}
                      type="button"
                      aria-label={`Página ${number + 1}`}
                      aria-current={currentPage === number ? 'page' : undefined}
                      onClick={() => setPage(number)}
                      className={cn(
                        'size-8 rounded-xl text-xs font-semibold tabular-nums transition',
                        currentPage === number
                          ? 'bg-primary text-text-inverse'
                          : 'text-text-secondary hover:bg-surface-subtle',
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
                  className="flex size-8 items-center justify-center rounded-xl bg-surface-subtle text-text-secondary transition hover:bg-primary-soft disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </nav>
            )}
          </footer>
        )}
      </section>
    </div>
  );
}
