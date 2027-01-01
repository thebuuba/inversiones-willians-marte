'use client';

import { SkeletonBone } from '@/components/ui/polymet-skeleton';
import { actionMotionClass } from '@/components/ui/visual-system';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Search, Wallet } from 'lucide-react';
import type { CashLedgerMovement } from '@/lib/api/cash';
import { getLoans } from '@/lib/api/loans';
import { resolveCashMovementIconKind, type DashboardAuditRow } from '../dashboard-audit';
import { ActivityIconBadge } from '../activity-icon';
import { ScaledMoney } from './polymet-analytics';

export interface QuickCollectRow {
  loanId: string;
  loanNumber?: number;
  name: string;
  amount: number;
  subtitle?: string;
}

const PASTEL_AVATARS = [
  'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  'bg-primary-soft text-primary',
  'bg-amber-400/20 text-amber-700 dark:text-amber-300',
  'bg-blue-500/15 text-blue-700 dark:text-blue-300',
];

function initialsOf(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p.charAt(0))
    .join('')
    .toUpperCase();
}

function normalizeSearchText(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function matchesTokens(haystack: string, query: string) {
  const normalizedHaystack = normalizeSearchText(haystack);
  const tokens = normalizeSearchText(query).trim().split(/\s+/).filter(Boolean);
  return tokens.every((token) => normalizedHaystack.includes(token));
}

export interface QuickOperationCardsProps {
  cashAvailable: number;
  cashLoading: boolean;
  cashIncome?: number;
  cashExpense?: number;
  cashError?: string | null;
  onCashRetry?: () => void;
  quickCollect: QuickCollectRow[];
  quickCollectLoading?: boolean;
  quickCollectError?: string | null;
  onQuickCollectRetry?: () => void;
  showCash?: boolean;
  showQuickCollect?: boolean;
}

export interface RecentActivityCardProps {
  movements: CashLedgerMovement[];
  auditRows: DashboardAuditRow[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  showCashLink?: boolean;
}

export function QuickOperationCards({
  cashAvailable,
  cashLoading,
  cashIncome,
  cashExpense,
  cashError,
  onCashRetry,
  quickCollect,
  quickCollectLoading = false,
  quickCollectError,
  onQuickCollectRetry,
  showCash = true,
  showQuickCollect = true,
}: QuickOperationCardsProps) {
  const [query, setQuery] = useState('');
  const [remoteQuick, setRemoteQuick] = useState<QuickCollectRow[]>([]);
  const [remoteQuery, setRemoteQuery] = useState('');
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [remoteError, setRemoteError] = useState(false);
  const [searchAttempt, setSearchAttempt] = useState(0);
  const searchRequestId = useRef(0);

  const trimmedQuery = query.trim();

  useEffect(() => {
    if (!showQuickCollect || trimmedQuery.length < 2) return;
    let active = true;
    const requestId = searchRequestId.current;

    const timeout = window.setTimeout(async () => {
      try {
        const response = await getLoans(undefined, trimmedQuery, 8);
        if (!active || searchRequestId.current !== requestId) return;
        setRemoteQuick(
          response.data
            .filter(
              (loan) => ['ACTIVE', 'OVERDUE'].includes(loan.status) && Number(loan.balance) > 0,
            )
            .map((loan) => ({
              loanId: loan.id,
              loanNumber: loan.loanNumber,
              name: `${loan.client.firstName} ${loan.client.lastName}`.trim(),
              amount: Number(loan.balance),
              subtitle:
                loan.portfolio?.name ??
                (loan.nextPaymentDate
                  ? new Date(loan.nextPaymentDate).toLocaleDateString('es-DO', {
                      day: 'numeric',
                      month: 'short',
                    })
                  : 'Préstamo activo'),
            })),
        );
      } catch {
        if (active && searchRequestId.current === requestId) setRemoteError(true);
      } finally {
        if (active && searchRequestId.current === requestId) setRemoteLoading(false);
      }
    }, 220);

    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [trimmedQuery, showQuickCollect, searchAttempt]);

  const filteredQuick = useMemo(() => {
    if (!trimmedQuery) return quickCollect.slice(0, 4);

    const localMatches = quickCollect.filter((row) =>
      matchesTokens(
        [row.name, row.loanNumber ? String(row.loanNumber) : '', row.subtitle ?? ''].join(' '),
        trimmedQuery,
      ),
    );
    const matchingRemote = remoteQuery === trimmedQuery ? remoteQuick : [];
    const seenLoanIds = new Set(localMatches.map((row) => row.loanId));
    return [...localMatches, ...matchingRemote.filter((row) => !seenLoanIds.has(row.loanId))].slice(
      0,
      6,
    );
  }, [quickCollect, remoteQuery, remoteQuick, trimmedQuery]);

  return (
    <>
      {showCash &&
        (cashError ? (
          <section
            aria-label="Saldo en caja hoy"
            className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
          >
            <h3 className="text-[15px] font-bold tracking-tight text-text-primary">
              Saldo en caja hoy
            </h3>
            <div
              role="alert"
              className="mt-3 rounded-2xl bg-state-danger-bg p-3 text-xs text-state-danger"
            >
              <p>{cashError}</p>
              {onCashRetry && (
                <button
                  type="button"
                  onClick={onCashRetry}
                  className={`mt-2 rounded-full bg-card px-3 py-2 font-semibold ${actionMotionClass}`}
                >
                  Reintentar
                </button>
              )}
            </div>
          </section>
        ) : (
          <Link
            href="/caja"
            className={`group relative block overflow-hidden rounded-panel bg-action-primary p-5 text-action-foreground shadow-card ${actionMotionClass}`}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-6 -top-8 size-24 rounded-full border-[14px] border-white/12"
            />
            <div className="relative flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/18 text-white">
                  <Wallet className="h-[17px] w-[17px]" aria-hidden="true" />
                </span>
                <p className="truncate text-xs font-medium text-white/85">Saldo en caja hoy</p>
              </div>
              <ArrowRight
                className="h-4 w-4 shrink-0 text-white/80 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:translate-x-0 motion-reduce:transition-none"
                aria-hidden="true"
              />
            </div>
            <div className="relative mt-3">
              {cashLoading ? (
                <SkeletonBone className="h-7 w-36 rounded-lg bg-white/20" />
              ) : (
                <p className="truncate text-xl font-extrabold tracking-tight text-white">
                  <ScaledMoney
                    value={cashAvailable}
                    decimals={2}
                    prefixClassName="text-white/75"
                    centsClassName="text-white/75"
                  />
                </p>
              )}
            </div>
            {!cashLoading && (cashIncome !== undefined || cashExpense !== undefined) && (
              <div className="relative mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold text-white/85 tabular-nums">
                <span className="inline-flex items-center gap-1">
                  Entradas{' '}
                  <ScaledMoney
                    value={cashIncome ?? 0}
                    decimals={0}
                    sign="+"
                    prefixClassName="text-white/75"
                  />
                </span>
                <span className="inline-flex items-center gap-1">
                  Salidas{' '}
                  <ScaledMoney
                    value={cashExpense ?? 0}
                    decimals={0}
                    sign="−"
                    prefixClassName="text-white/75"
                  />
                </span>
              </div>
            )}
          </Link>
        ))}

      {/* Cobro rápido */}
      {showQuickCollect && (
        <section
          aria-label="Cobro rápido"
          className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[15px] font-bold tracking-tight text-text-primary">Cobro rápido</h3>
            <span className="text-xs font-medium text-text-muted">Vence hoy y pendientes</span>
          </div>

          <div className="mt-3 flex h-10 items-center gap-2 rounded-full bg-surface-subtle px-3.5 transition-colors focus-within:bg-card focus-within:ring-2 focus-within:ring-primary/20">
            <Search className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
            <input
              aria-label="Filtrar cobro rápido"
              className="min-w-0 flex-1 bg-transparent text-sm text-text-primary outline-none placeholder:text-text-muted"
              placeholder="Nombre o # préstamo"
              type="search"
              value={query}
              onChange={(e) => {
                const nextQuery = e.target.value;
                const nextTrimmedQuery = nextQuery.trim();
                if (nextTrimmedQuery !== trimmedQuery) {
                  searchRequestId.current += 1;
                  setRemoteQuick([]);
                  setRemoteQuery(nextTrimmedQuery.length >= 2 ? nextTrimmedQuery : '');
                  setRemoteLoading(nextTrimmedQuery.length >= 2);
                  setRemoteError(false);
                }
                setQuery(nextQuery);
              }}
            />
          </div>

          <div className="mt-2.5 space-y-1">
            {quickCollectLoading && !trimmedQuery ? (
              <div role="status" aria-label="Cargando cobros rápidos" className="space-y-3 py-2">
                {[0, 1, 2].map((index) => (
                  <SkeletonBone key={index} className="h-11 w-full rounded-2xl" />
                ))}
              </div>
            ) : quickCollectError && !trimmedQuery ? (
              <div
                role="alert"
                className="rounded-2xl bg-state-danger-bg p-3 text-xs text-state-danger"
              >
                <p>{quickCollectError}</p>
                {onQuickCollectRetry && (
                  <button
                    type="button"
                    onClick={onQuickCollectRetry}
                    className={`mt-2 rounded-full bg-card px-3 py-2 font-semibold ${actionMotionClass}`}
                  >
                    Reintentar
                  </button>
                )}
              </div>
            ) : filteredQuick.length === 0 ? (
              <p className="py-3 text-center text-xs text-text-muted">
                {trimmedQuery.length >= 2 && remoteLoading
                  ? 'Buscando...'
                  : trimmedQuery.length >= 2 && remoteError
                    ? 'No se pudo buscar. Intenta de nuevo.'
                    : trimmedQuery
                      ? 'No hay cobros coincidentes.'
                      : 'No hay cobros pendientes para mostrar.'}
              </p>
            ) : (
              filteredQuick.map((item, idx) => (
                <Link
                  key={item.loanId}
                  href={`/prestamos/cobrar?loanId=${encodeURIComponent(item.loanId)}`}
                  className={`group flex items-center justify-between gap-3 rounded-2xl px-2.5 py-2 hover:bg-surface-subtle/70 ${actionMotionClass}`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${PASTEL_AVATARS[idx % PASTEL_AVATARS.length]}`}
                    >
                      {initialsOf(item.name)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-text-primary">
                        {item.name}
                      </p>
                      <p className="truncate text-xs text-text-muted tabular-nums">
                        {item.loanNumber
                          ? `P-${item.loanNumber}`
                          : (item.subtitle ?? 'Cobro pendiente')}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 text-[13px] font-bold text-text-primary tabular-nums">
                    <ScaledMoney value={item.amount} />
                  </span>
                </Link>
              ))
            )}
          </div>
          {trimmedQuery.length >= 2 && remoteError && (
            <div
              role="alert"
              className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-state-danger-bg px-3 py-2 text-xs text-state-danger"
            >
              <span>La búsqueda de préstamos no está disponible.</span>
              <button
                type="button"
                className={`shrink-0 rounded-full bg-card px-3 py-2 font-semibold ${actionMotionClass}`}
                onClick={() => {
                  searchRequestId.current += 1;
                  setRemoteError(false);
                  setRemoteLoading(true);
                  setSearchAttempt((value) => value + 1);
                }}
              >
                Reintentar
              </button>
            </div>
          )}
        </section>
      )}
    </>
  );
}

export function RecentActivityCard({
  movements,
  auditRows,
  loading = false,
  error,
  onRetry,
  showCashLink = true,
}: RecentActivityCardProps) {
  const recentMovements = [...movements]
    .sort((a, b) => {
      const diff = new Date(b.movementDate).getTime() - new Date(a.movementDate).getTime();
      return Number.isNaN(diff) ? 0 : diff;
    })
    .slice(0, 5);
  return (
    <section
      aria-label="Actividad reciente"
      className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[15px] font-bold tracking-tight text-text-primary">
          Actividad reciente
        </h3>
        {showCashLink && (
          <Link
            href="/caja"
            className={`inline-flex rounded-full text-xs font-semibold text-primary hover:text-primary-hover ${actionMotionClass}`}
          >
            Ver caja
          </Link>
        )}
      </div>

      <div className="-mx-2.5 mt-2.5 space-y-0.5">
        {loading ? (
          <div role="status" aria-label="Cargando actividad reciente" className="space-y-4 py-2">
            {[0, 1, 2].map((index) => (
              <SkeletonBone key={index} className="h-11 w-full rounded-2xl" />
            ))}
          </div>
        ) : error ? (
          <div
            role="alert"
            className="rounded-2xl bg-state-danger-bg p-3 text-xs text-state-danger"
          >
            <p>{error}</p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className={`mt-2 rounded-full bg-card px-3 py-2 font-semibold ${actionMotionClass}`}
              >
                Reintentar
              </button>
            )}
          </div>
        ) : recentMovements.length > 0 ? (
          recentMovements.map((mov) => {
            const isIn = mov.type === 'IN';
            const kind = resolveCashMovementIconKind(mov);
            const primaryLabel = mov.person || mov.category;
            const showCategory = Boolean(mov.person && mov.category && mov.category !== mov.person);
            const timeLabel = new Date(mov.movementDate).toLocaleTimeString('es-DO', {
              hour12: true,
              hour: 'numeric',
              minute: '2-digit',
            });
            return (
              <div
                key={mov.id}
                className="flex items-center justify-between gap-3 rounded-2xl px-2.5 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <ActivityIconBadge kind={kind} />
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold text-text-primary">
                      {primaryLabel}
                    </p>
                    {showCategory && (
                      <p className="truncate text-xs text-text-muted">{mov.category}</p>
                    )}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p
                    className={`text-[13px] font-bold tabular-nums ${
                      isIn ? 'text-state-success' : 'text-state-danger'
                    }`}
                  >
                    <ScaledMoney value={mov.amount} sign={isIn ? '+' : '−'} />
                  </p>
                  <p className="text-xs text-text-muted tabular-nums">{timeLabel}</p>
                </div>
              </div>
            );
          })
        ) : auditRows.length > 0 ? (
          auditRows.slice(0, 5).map((row) => {
            const dateLabel = new Date(row.createdAt).toLocaleDateString('es-DO', {
              day: 'numeric',
              month: 'short',
            });
            return (
              <div
                key={row.id}
                className="flex items-center justify-between gap-3 rounded-2xl px-2.5 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <ActivityIconBadge kind={row.iconKind} />
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold text-text-primary">
                      {row.actor} {row.action}
                    </p>
                    <p className="truncate text-xs text-text-muted">{row.reference}</p>
                  </div>
                </div>
                <span className="shrink-0 text-xs text-text-muted tabular-nums">{dateLabel}</span>
              </div>
            );
          })
        ) : (
          <p className="py-4 text-center text-xs text-text-muted">
            Sin movimientos registrados hoy todavía.
          </p>
        )}
      </div>
    </section>
  );
}

/** Compatibility wrapper; use the two exports above to order real cards responsively. */
export function OperacionDiariaCard(props: QuickOperationCardsProps & RecentActivityCardProps) {
  return (
    <div className="space-y-6">
      <QuickOperationCards {...props} />
      <RecentActivityCard {...props} />
    </div>
  );
}
