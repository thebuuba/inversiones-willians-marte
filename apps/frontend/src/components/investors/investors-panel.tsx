'use client';

import Link from 'next/link';
import { SkeletonBone, TableRowSkeleton } from '@/components/ui/polymet-skeleton';
import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Landmark,
  Percent,
  Plus,
  Search,
  UserRound,
  X,
} from 'lucide-react';
import type { InvestorItem } from '@inversiones/shared';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { formatInvestmentCode, formatInvestorCode } from '@/lib/codes';
import { getInvestors } from '@/lib/api/investors';
import { useClientCache } from '@/lib/use-client-cache';
import { usePermissions } from '@/lib/use-permissions';
import { prefetchInvestorDetail } from '@/lib/route-prefetch';
import { useShortcutAction } from '@/lib/use-keyboard-shortcuts';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import { cn } from '@/lib/utils';
import {
  getInvestedCapital,
  getInvestorOverview,
  getInvestorPriorityBuckets,
  getScheduledInvestorWithdrawals,
} from './investors-panel.helpers';

const filters = ['Todos', 'Con pendientes', 'Al día', 'Retirados'] as const;
const pageSize = 8;
const avatarTones = [
  'bg-blue-500/15 text-blue-700 dark:text-blue-300',
  'bg-amber-400/20 text-amber-800 dark:text-amber-200',
  'bg-violet-500/15 text-violet-700 dark:text-violet-300',
  'bg-primary-soft text-primary',
  'bg-rose-500/12 text-rose-700 dark:text-rose-300',
];

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join('')
    .toUpperCase();
}

function InvestorAvatar({
  investor,
  index,
  className,
}: {
  investor: InvestorItem;
  index: number;
  className: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full bg-cover bg-center text-xs font-bold',
        avatarTones[index % avatarTones.length],
        className,
      )}
      style={investor.photo ? { backgroundImage: `url(${investor.photo})` } : undefined}
    >
      {!investor.photo && getInitials(investor.name)}
    </span>
  );
}

function PrioritySkeleton() {
  return (
    <div role="status" className="space-y-2">
      <span className="sr-only">Cargando cortes de interés...</span>
      <TableRowSkeleton rows={3} />
    </div>
  );
}

export function InvestorsPanel() {
  const { can } = usePermissions();
  const canManageInvestors = can('investors.manage');
  const canPayInterest = can('investors.payInterest');
  const newInvestorLinkRef = useRef<HTMLAnchorElement>(null);
  useShortcutAction('new', () => {
    if (canManageInvestors) newInvestorLinkRef.current?.click();
  });
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<(typeof filters)[number]>('Todos');
  const [page, setPage] = useState(0);
  const { data, loading, error, retry } = useClientCache('investors', getInvestors, 60_000);
  const investors = useMemo(() => data ?? [], [data]);
  const overview = useMemo(() => getInvestorOverview(investors), [investors]);
  const investedCapital = useMemo(() => getInvestedCapital(investors), [investors]);
  const { pending, upcoming } = useMemo(() => getInvestorPriorityBuckets(investors), [investors]);
  const scheduledWithdrawals = useMemo(
    () => getScheduledInvestorWithdrawals(investors),
    [investors],
  );
  const totalScheduledWithdrawals = useMemo(
    () => scheduledWithdrawals.reduce((sum, row) => sum + row.amount, 0),
    [scheduledWithdrawals],
  );
  const scheduledByInvestor = useMemo(() => {
    const map = new Map<string, (typeof scheduledWithdrawals)[number]>();
    for (const row of scheduledWithdrawals) {
      if (!map.has(row.investor.id)) map.set(row.investor.id, row);
    }
    return map;
  }, [scheduledWithdrawals]);
  const pendingByInvestor = useMemo(
    () => new Map(pending.map((row) => [row.investor.id, row])),
    [pending],
  );
  const initialLoading = loading && !data;
  const unavailable = Boolean(error && !data);

  const statusCounts = useMemo(
    () => ({
      Todos: investors.length,
      'Con pendientes': pending.length,
      'Al día': investors.filter(
        (investor) => investor.status !== 'WITHDRAWN' && !pendingByInvestor.has(investor.id),
      ).length,
      Retirados: investors.filter((investor) => investor.status === 'WITHDRAWN').length,
    }),
    [investors, pending, pendingByInvestor],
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
    () => pending.reduce((sum, row) => sum + row.pendingAmount, 0),
    [pending],
  );

  const visible = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('es-DO');
    return investors.filter((investor) => {
      if (filter === 'Con pendientes' && !pendingByInvestor.has(investor.id)) return false;
      if (
        filter === 'Al día' &&
        (investor.status === 'WITHDRAWN' || pendingByInvestor.has(investor.id))
      ) {
        return false;
      }
      if (filter === 'Retirados' && investor.status !== 'WITHDRAWN') return false;
      return (
        !query ||
        [investor.name, investor.code, formatInvestorCode(investor.code), investor.cedula ?? '', investor.phone ?? ''].some((value) =>
          value.toLocaleLowerCase('es-DO').includes(query),
        )
      );
    });
  }, [filter, investors, pendingByInvestor, search]);

  const totalPages = Math.ceil(visible.length / pageSize);
  const currentPage = Math.min(page, Math.max(0, totalPages - 1));
  const rows = visible.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const activeCount = investors.filter((investor) => investor.status === 'ACTIVE').length;
  const hasPendingInterest = !unavailable && totalPendingInterest > 0;
  const metrics = [
    {
      label: 'Capital captado',
      icon: Landmark,
      iconClassName: 'bg-primary text-text-inverse shadow-action',
      value: <ScaledMoney value={investedCapital} />,
      subtitle: `${activeCount} ${activeCount === 1 ? 'activo' : 'activos'}`,
    },
    {
      label: 'Costo mensual',
      icon: CalendarClock,
      iconClassName: 'bg-violet-500 text-white shadow-lg shadow-violet-500/25',
      value: <ScaledMoney value={monthlyCommitment} />,
      subtitle: 'Interés mensual',
    },
    {
      label: 'Intereses pendientes',
      icon: hasPendingInterest ? AlertTriangle : CheckCircle2,
      iconClassName: hasPendingInterest
        ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/25'
        : 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/25',
      value: <ScaledMoney value={totalPendingInterest} />,
      subtitle: pending.length > 0 ? `${pending.length} por pagar` : 'Todos al día',
      danger: hasPendingInterest,
    },
    {
      label: 'Tasa promedio',
      icon: Percent,
      iconClassName: 'bg-amber-400 text-amber-950 shadow-lg shadow-amber-400/25',
      value: `${overview.rate.toLocaleString('es-DO', { maximumFractionDigits: 2 })}%`,
      subtitle: 'Mensual ponderada',
    },
  ];

  return (
    <div className="min-h-screen w-full min-w-0 space-y-6 bg-page px-4 pb-10 pt-2 font-sans text-text-primary sm:px-6 xl:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight text-text-primary">Inversionistas</h1>
        <div className="flex flex-wrap items-center gap-2">
          {canManageInvestors && (
            <Link
              ref={newInvestorLinkRef}
              href="/inversionistas/nuevo"
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border-soft bg-card px-4 text-sm font-semibold text-text-primary shadow-soft transition hover:bg-surface-subtle"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Nuevo inversionista
              <ShortcutBadge keys={['N']} tone="subtle" />
            </Link>
          )}
          {canPayInterest && (
            <Link
              href="/inversionistas/pago"
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-bold text-text-inverse shadow-action transition hover:bg-primary-hover"
            >
              Pagar intereses
              <ShortcutBadge keys={['F9']} tone="onPrimary" />
            </Link>
          )}
        </div>
      </header>
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-state-danger/25 bg-state-danger-bg px-5 py-4 text-sm text-state-danger"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
            {error}
          </span>
          <button
            type="button"
            onClick={retry}
            className="h-9 rounded-full bg-card px-3.5 text-xs font-semibold text-text-primary shadow-soft transition hover:bg-surface-subtle"
          >
            Reintentar
          </button>
        </div>
      )}
      <section
        aria-busy={initialLoading}
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        aria-label="Resumen de inversionistas"
      >
        {metrics.map((metric) => {
          if (initialLoading) {
            return (
              <div
                key={metric.label}
                className="flex h-[94px] items-center gap-3 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
                aria-label="Cargando"
                role="status"
                aria-busy="true"
              >
                <SkeletonBone className="size-10 shrink-0" />
                <div className="min-w-0 flex-1 space-y-2">
                  <SkeletonBone className="h-3 w-28 max-w-full" />
                  <SkeletonBone className="h-6 w-32 max-w-full" />
                </div>
              </div>
            );
          }
          const Icon = metric.icon;
          return (
            <div
              key={metric.label}
              className="flex min-h-[94px] items-center gap-3.5 rounded-panel bg-card p-4 shadow-card dark:ring-1 dark:ring-white/5"
            >
              <span className={cn(
                'flex size-11 shrink-0 items-center justify-center rounded-full',
                metric.iconClassName,
              )}>
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-text-muted">{metric.label}</p>
                <p
                  className={cn(
                    'mt-0.5 truncate text-[17px] font-bold leading-tight tracking-tight tabular-nums 2xl:text-[20px]',
                    metric.danger ? 'text-state-danger' : 'text-text-primary',
                  )}
                >
                  {unavailable ? '—' : metric.value}
                </p>
                <p className="mt-1 truncate text-[11px] font-medium text-text-muted tabular-nums">
                  {unavailable ? 'Sin datos' : metric.subtitle}
                </p>
              </div>
            </div>
          );
        })}
      </section>
      {!initialLoading && !unavailable && scheduledWithdrawals.length > 0 && (
        <section
          aria-labelledby="scheduled-investor-withdrawals"
          className="rounded-panel border border-amber-400/35 bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
        >
          <header className="mb-4 flex flex-wrap items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-full bg-amber-400/20 text-amber-800 dark:text-amber-300">
              <CalendarClock className="size-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="scheduled-investor-withdrawals"
                className="text-[15px] font-bold tracking-tight text-text-primary"
              >
                Retiros de capital programados
              </h2>
              <p className="text-xs text-text-muted">
                Capital apartado por entregar según aviso de los inversionistas
              </p>
            </div>
            <span className="rounded-full bg-amber-400/20 px-2.5 py-0.5 text-xs font-bold text-amber-900 tabular-nums dark:text-amber-200">
              {scheduledWithdrawals.length}
            </span>
            <div className="ml-auto text-right">
              <p className="text-[11px] font-medium text-text-muted">Total por devolver</p>
              <ScaledMoney
                value={totalScheduledWithdrawals}
                className="text-base font-extrabold text-amber-800 dark:text-amber-300"
              />
            </div>
          </header>
          <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
            {scheduledWithdrawals.map((row, index) => {
              const urgent =
                row.timing.urgency === 'overdue' || row.timing.urgency === 'today';
              return (
                <div
                  key={row.investmentId}
                  className={cn(
                    'flex flex-wrap items-center gap-3 rounded-2xl border px-3.5 py-3 sm:flex-nowrap',
                    urgent
                      ? 'border-state-danger/30 bg-state-danger-bg/50'
                      : 'border-amber-400/25 bg-amber-400/8',
                  )}
                >
                  <InvestorAvatar investor={row.investor} index={index} className="size-9" />
                  <Link href={`/inversiones/${row.investmentId}`} className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-sm font-bold text-text-primary hover:text-primary">
                        {row.investor.name}
                      </p>
                      <span className="text-xs font-semibold text-text-muted tabular-nums">
                        #{formatInvestmentCode(row.investmentCode)}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
                      <span
                        className={cn(
                          'rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums',
                          urgent
                            ? 'bg-state-danger text-text-inverse'
                            : 'bg-amber-400/25 text-amber-950 dark:text-amber-200',
                        )}
                      >
                        {row.timing.shortDateLabel} · {row.timing.countdownLabel}
                      </span>
                      <span className="text-text-muted">
                        {row.isFullWithdrawal ? 'Retiro total' : 'Retiro parcial'}
                      </span>
                    </div>
                    {row.notes && (
                      <p className="mt-1 truncate text-xs text-text-secondary">{row.notes}</p>
                    )}
                  </Link>
                  <div className="flex shrink-0 items-center gap-2.5">
                    <ScaledMoney
                      value={row.amount}
                      decimals={0}
                      className="text-sm font-extrabold text-text-primary"
                    />
                    <Link
                      href={`/inversionistas/pago?investmentId=${row.investmentId}&mode=withdrawal`}
                      className="inline-flex h-8 items-center rounded-full bg-primary px-3 text-xs font-bold text-text-inverse shadow-action transition hover:bg-primary-hover"
                    >
                      Entregar
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <section
          aria-labelledby="pending-investor-payments"
          aria-busy={initialLoading}
          className="min-w-0 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
        >
          <header className="mb-4 flex flex-wrap items-center gap-2">
            <h2 id="pending-investor-payments" className="text-[15px] font-bold tracking-tight">
              Pendientes de pago
            </h2>
            {!initialLoading && !unavailable && (
              <>
                <span className="rounded-full bg-rose-500/12 px-2 py-0.5 text-[11px] font-bold text-state-danger tabular-nums">
                  <span className="sr-only">Inversionistas pendientes: </span>
                  {pending.length}
                </span>
                <ScaledMoney
                  value={totalPendingInterest}
                  className="ml-auto text-sm font-semibold text-state-danger"
                />
              </>
            )}
          </header>
          {initialLoading ? (
            <PrioritySkeleton />
          ) : unavailable ? (
            <p className="py-8 text-center text-sm text-text-muted">
              No se pudieron cargar los pagos pendientes. Reintenta la carga.
            </p>
          ) : pending.length === 0 ? (
            <div role="status" className="rounded-2xl bg-surface-subtle px-5 py-8 text-center">
              <CheckCircle2 className="mx-auto mb-3 size-7 text-state-success" aria-hidden="true" />
              <p className="text-sm font-semibold">Todos los inversionistas están al día</p>
            </div>
          ) : (
            <div className={cn('space-y-2', pending.length > 5 && 'max-h-[340px] overflow-y-auto pr-1')}>
              {pending.map((row, index) => {
                const activeInvs = (row.investor.investments ?? []).filter(
                  (inv) => inv.status === 'ACTIVE',
                );
                const targetInv =
                  activeInvs.find((inv) => (inv.pendingAmount ?? 0) > 0) ?? activeInvs[0];
                const payHref = targetInv
                  ? `/inversionistas/pago?investorId=${row.investor.id}&investmentId=${targetInv.id}`
                  : `/inversionistas/pago?investorId=${row.investor.id}`;
                return (
                <div
                  key={row.investor.id}
                  className="flex flex-wrap items-center gap-3 rounded-2xl bg-surface-subtle/60 px-3.5 py-2.5 transition hover:bg-surface-subtle sm:flex-nowrap"
                >
                  <InvestorAvatar investor={row.investor} index={index} className="size-9" />
                  <Link
                    href={`/inversionistas/${row.investor.id}`}
                    onMouseEnter={() => prefetchInvestorDetail(row.investor.id)}
                    onFocus={() => prefetchInvestorDetail(row.investor.id)}
                    className="min-w-0 flex-1"
                  >
                    <p className="truncate text-sm font-bold hover:text-primary">{row.investor.name}</p>
                    <p className="mt-0.5 truncate text-xs text-text-muted tabular-nums">
                      {row.pendingMonths} {row.pendingMonths === 1 ? 'mes pendiente' : 'meses pendientes'}
                      {' · '}
                      <ScaledMoney value={row.capital} />
                    </p>
                  </Link>
                  <ScaledMoney
                    value={row.pendingAmount}
                    className="shrink-0 text-sm font-semibold text-state-danger"
                  />
                  <Link
                    href={payHref}
                    aria-label={`Pagar intereses de ${row.investor.name}`}
                    className="inline-flex h-8 shrink-0 items-center rounded-full bg-primary-soft px-3 text-xs font-semibold text-primary transition hover:bg-primary hover:text-text-inverse"
                  >
                    Pagar
                  </Link>
                </div>
                );
              })}
            </div>
          )}
        </section>
        <section
          aria-labelledby="upcoming-investor-payments"
          aria-busy={initialLoading}
          className="min-w-0 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
        >
          <header className="mb-4">
            <h2 id="upcoming-investor-payments" className="text-[15px] font-bold tracking-tight">
              Próximos a vencer
            </h2>
            <p className="mt-1 text-xs text-text-muted">Próximos 2–3 cortes de interés</p>
          </header>
          {initialLoading ? (
            <PrioritySkeleton />
          ) : unavailable ? (
            <p className="py-8 text-center text-sm text-text-muted">
              No se pudieron cargar los próximos cortes. Reintenta la carga.
            </p>
          ) : upcoming.length === 0 ? (
            <div role="status" className="rounded-2xl bg-surface-subtle px-5 py-8 text-center">
              <Clock className="mx-auto mb-3 size-7 text-text-muted" aria-hidden="true" />
              <p className="text-sm text-text-muted">Sin cortes próximos registrados.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {upcoming.map((row, index) => {
                const shortDate = new Date(`${row.nextDueDate}T12:00:00`).toLocaleDateString('es-DO', {
                  day: 'numeric',
                  month: 'short',
                });
                const countdown = row.daysUntilDue === 0
                  ? 'Vence hoy'
                  : row.daysUntilDue <= 5
                    ? `En ${row.daysUntilDue} días · ${shortDate}`
                    : `${shortDate} · en ${row.daysUntilDue} días`;
                return (
                  <Link
                    key={row.investor.id}
                    href={`/inversionistas/${row.investor.id}`}
                    onMouseEnter={() => prefetchInvestorDetail(row.investor.id)}
                    onFocus={() => prefetchInvestorDetail(row.investor.id)}
                    className="flex items-center gap-3 rounded-2xl bg-surface-subtle/60 px-3.5 py-3 transition hover:bg-primary-soft/60"
                  >
                    <InvestorAvatar investor={row.investor} index={index} className="size-9" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold">{row.investor.name}</p>
                      <p className={cn(
                        'mt-1 w-fit max-w-full text-xs tabular-nums',
                        row.daysUntilDue <= 5
                          ? 'rounded-full bg-state-warning-bg px-2 py-0.5 text-state-warning'
                          : 'text-text-muted',
                      )}>
                        {countdown}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <ScaledMoney
                        value={row.monthlyReturn}
                        className="shrink-0 text-sm font-semibold text-text-primary"
                      />
                      <p className="text-[11px] text-text-muted">/mes</p>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </div>
      <section
        aria-label="Directorio de inversionistas"
        aria-busy={initialLoading}
        className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
      >
        <div className="flex flex-wrap items-center gap-3 pb-4">
          <div className="flex h-11 w-full max-w-md items-center gap-2.5 rounded-full bg-surface-subtle px-4 text-sm text-text-muted focus-within:ring-2 focus-within:ring-primary-border">
            <Search className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
            <input
              data-shortcut-search="true"
              aria-label="Buscar inversionista por nombre, código o teléfono"
              placeholder="Buscar inversionista"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(0);
              }}
              className="h-full w-full min-w-0 rounded-full bg-transparent text-text-primary outline-none placeholder:text-text-muted focus-visible:outline-none"
            />
            {search ? (
              <button
                type="button"
                aria-label="Limpiar búsqueda"
                onClick={() => {
                  setSearch('');
                  setPage(0);
                }}
                className="flex size-7 shrink-0 items-center justify-center rounded-full text-text-muted transition hover:bg-card hover:text-text-primary"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : (
              <ShortcutBadge keys={['/']} tone="input" className="hidden lg:inline-flex" />
            )}
          </div>
          <div
            role="group"
            aria-label="Filtrar inversionistas"
            className="ml-auto inline-flex flex-wrap items-center gap-0.5 rounded-full bg-surface-subtle p-1"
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
                  'inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13px] font-semibold transition',
                  filter === item
                    ? 'bg-card text-text-primary shadow-soft'
                    : 'text-text-muted hover:text-primary',
                )}
              >
                {item}
                <span className={cn(
                  'rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums',
                  filter === item ? 'bg-primary-soft text-primary' : 'bg-page/60 text-text-muted',
                )}>
                  {initialLoading || unavailable ? '—' : statusCounts[item]}
                </span>
              </button>
            ))}
          </div>
        </div>
        {initialLoading ? (
          <div role="status" aria-busy="true" className="rounded-panel bg-card shadow-card">
            <span className="sr-only">Cargando inversionistas...</span>
            <TableRowSkeleton rows={5} />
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
                className="mt-3 inline-flex h-10 items-center rounded-full border border-border-soft px-4 text-sm font-medium text-text-primary transition hover:bg-surface-subtle"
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
                className="mt-3 h-10 rounded-full bg-primary-soft px-4 text-sm font-semibold text-primary transition hover:bg-primary-border"
              >
                Limpiar filtros
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {rows.map((investor, index) => {
              const cap = Number(investor.totalCapital ?? investor.capital ?? 0);
              const pendingMonths = pendingByInvestor.get(investor.id)?.pendingMonths ?? 0;
              const hasOverdue = (investor.investments ?? []).some(
                (inv) => inv.status === 'ACTIVE' && inv.paymentStatus === 'OVERDUE',
              );
              const status =
                investor.status === 'WITHDRAWN'
                  ? 'retirado'
                  : pendingMonths > 0
                    ? hasOverdue
                      ? `${pendingMonths} ${pendingMonths === 1 ? 'mes atrasado' : 'meses atrasados'}`
                      : `${pendingMonths} ${pendingMonths === 1 ? 'mes pendiente' : 'meses pendientes'}`
                    : 'al día';
              return (
                <Link
                  key={investor.id}
                  href={`/inversionistas/${investor.id}`}
                  aria-label={`Ver estado de cuenta de ${investor.name}`}
                  onMouseEnter={() => prefetchInvestorDetail(investor.id)}
                  onFocus={() => prefetchInvestorDetail(investor.id)}
                  className="group flex items-center gap-3.5 rounded-full px-3.5 py-2.5 transition hover:bg-primary-soft hover:ring-1 hover:ring-primary/35 focus-visible:bg-primary-soft focus-visible:ring-1 focus-visible:ring-primary/40"
                >
                  <InvestorAvatar
                    investor={investor}
                    index={currentPage * pageSize + index}
                    className="size-10"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-bold text-text-primary">{investor.name}</p>
                      {scheduledByInvestor.has(investor.id) && (
                        <span className="shrink-0 rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-900 tabular-nums dark:text-amber-200">
                          Retiro · {scheduledByInvestor.get(investor.id)!.timing.shortDateLabel}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-text-muted tabular-nums">
                      <ScaledMoney value={cap} className="font-medium text-text-secondary" />
                      <span>·</span>
                      <span className="truncate">{status}</span>
                    </p>
                  </div>
                  {pendingMonths > 0 && (
                    <span
                      className={`size-2 shrink-0 rounded-full ${hasOverdue ? 'bg-rose-500' : 'bg-state-info-dot'}`}
                      role="img"
                      aria-label={hasOverdue ? 'Tiene pagos atrasados' : 'Tiene pagos pendientes'}
                    />
                  )}
                </Link>
              );
            })}
          </div>
        )}
        {!initialLoading && !unavailable && totalPages > 1 && (
          <footer className="mt-4 flex min-h-14 flex-wrap items-center justify-between gap-3 border-t border-border-soft pt-4 text-xs text-text-muted">
            <span className="tabular-nums">
              Mostrando <strong className="font-semibold text-text-primary">{rows.length}</strong>{' '}
              de <strong className="font-semibold text-text-primary">{visible.length}</strong>{' '}
              inversionistas
            </span>
            <nav aria-label="Paginación de inversionistas" className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Página anterior"
                disabled={currentPage === 0}
                onClick={() => setPage(currentPage - 1)}
                className="flex size-8 items-center justify-center rounded-full bg-surface-subtle text-text-secondary transition hover:bg-primary-soft disabled:opacity-40"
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
                      'size-8 rounded-full text-xs font-semibold tabular-nums transition',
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
                className="flex size-8 items-center justify-center rounded-full bg-surface-subtle text-text-secondary transition hover:bg-primary-soft disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </nav>
          </footer>
        )}
      </section>
    </div>
  );
}
