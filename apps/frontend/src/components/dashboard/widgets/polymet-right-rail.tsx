'use client';

import { SkeletonBone } from '@/components/ui/polymet-skeleton';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Search, Wallet } from 'lucide-react';
import type { CashLedgerMovement } from '@/lib/api/cash';
import { getLoans } from '@/lib/api/loans';
import type { DashboardAuditRow } from '../dashboard-audit';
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

export function OperacionDiariaCard({
  cashAvailable,
  cashLoading,
  quickCollect,
  movements,
  auditRows,
}: {
  cashAvailable: number;
  cashLoading: boolean;
  quickCollect: QuickCollectRow[];
  movements: CashLedgerMovement[];
  auditRows: DashboardAuditRow[];
}) {
  const [query, setQuery] = useState('');
  const [remoteQuick, setRemoteQuick] = useState<QuickCollectRow[]>([]);
  const [remoteQuery, setRemoteQuery] = useState('');
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [remoteError, setRemoteError] = useState(false);
  const searchRequestId = useRef(0);

  const trimmedQuery = query.trim();

  useEffect(() => {
    if (trimmedQuery.length < 2) return;
    const requestId = searchRequestId.current;

    const timeout = window.setTimeout(async () => {
      try {
        const response = await getLoans(undefined, trimmedQuery, 8);
        if (searchRequestId.current !== requestId) return;
        setRemoteQuick(
          response.data
            .filter(
              (loan) =>
                ['ACTIVE', 'OVERDUE'].includes(loan.status) && Number(loan.balance) > 0,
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
        if (searchRequestId.current === requestId) setRemoteError(true);
      } finally {
        if (searchRequestId.current === requestId) setRemoteLoading(false);
      }
    }, 220);

    return () => window.clearTimeout(timeout);
  }, [trimmedQuery]);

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
    return [
      ...localMatches,
      ...matchingRemote.filter((row) => !seenLoanIds.has(row.loanId)),
    ].slice(0, 6);
  }, [quickCollect, remoteQuery, remoteQuick, trimmedQuery]);

  const recentMovements = movements.slice(0, 5);

  return (
    <section className="rounded-panel bg-card p-5 space-y-6 shadow-card dark:ring-1 dark:ring-white/5">
      {/* Saldo en caja hoy */}
      <Link
        href="/caja"
        className="group flex items-center justify-between gap-3 rounded-2xl bg-surface-subtle/60 p-3 transition hover:bg-surface-muted-ui"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-card shadow-soft text-primary">
            <Wallet className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-text-muted">Saldo en caja hoy</p>
            {cashLoading ? (
              <SkeletonBone className="mt-1 h-5 w-28 rounded" />
            ) : (
              <p className="mt-0.5 truncate text-[16px] font-extrabold text-text-primary">
                <ScaledMoney value={cashAvailable} decimals={2} />
              </p>
            )}
          </div>
        </div>
        <ArrowRight
          className="h-4 w-4 shrink-0 text-text-muted transition group-hover:translate-x-0.5 group-hover:text-text-primary"
          aria-hidden="true"
        />
      </Link>

      {/* Cobro rápido */}
      <div>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[15px] font-bold tracking-tight text-text-primary">Cobro rápido</h3>
          <span className="text-xs font-medium text-text-muted">Vence hoy y pendientes</span>
        </div>

        <div className="mt-3 flex h-10 items-center gap-2 rounded-full bg-surface-subtle px-3 focus-within:ring-2 focus-within:ring-primary/25">
          <Search className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
          <input
            aria-label="Filtrar cobro rápido"
            className="min-w-0 flex-1 bg-transparent text-sm text-text-primary focus-visible:outline-2 focus-visible:outline-primary placeholder:text-text-muted"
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

        <div className="mt-2 space-y-0.5">
          {filteredQuick.length === 0 ? (
            <p className="py-3 text-center text-xs text-text-muted">
              {trimmedQuery.length >= 2 && remoteLoading
                ? 'Buscando...'
                : trimmedQuery.length >= 2 && remoteError
                  ? 'No se pudo buscar. Intenta de nuevo.'
                  : 'No hay cobros coincidentes.'}
            </p>
          ) : (
            filteredQuick.map((item, idx) => (
              <Link
                key={item.loanId}
                href={`/prestamos/cobrar?loanId=${encodeURIComponent(item.loanId)}`}
                className="group flex items-center justify-between gap-3 rounded-2xl px-2 py-2 transition hover:bg-surface-subtle/60"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${PASTEL_AVATARS[idx % PASTEL_AVATARS.length]}`}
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
      </div>

      {/* Actividad reciente */}
      <div>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[15px] font-bold tracking-tight text-text-primary">
            Actividad reciente
          </h3>
          <Link
            href="/caja"
            className="text-xs font-semibold text-primary transition hover:text-primary-hover"
          >
            Ver caja
          </Link>
        </div>

        <div className="-mx-2 mt-2">
          {recentMovements.length > 0 ? (
            recentMovements.map((mov) => {
              const isIn = mov.type === 'IN';
              const isLoan = mov.sourceType === 'LOAN' || mov.sourceType === 'LOAN_CAPITAL';
              const timeLabel = new Date(mov.movementDate).toLocaleTimeString('es-DO', {
                hour: 'numeric',
                minute: '2-digit',
              });
              return (
                <div
                  key={mov.id}
                  className="flex items-center justify-between gap-3 rounded-2xl px-2 py-2.5 transition hover:bg-surface-subtle/60"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`flex size-9 shrink-0 items-center justify-center rounded-full text-white ${
                        isLoan ? 'bg-primary' : isIn ? 'bg-emerald-500' : 'bg-rose-500'
                      }`}
                    >
                      {isIn ? (
                        <ArrowDownLeft className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-text-primary">
                        {mov.category}
                      </p>
                      <p className="truncate text-xs text-text-muted">{mov.person}</p>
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
                  className="flex items-center justify-between gap-3 rounded-2xl px-2 py-2.5 transition hover:bg-surface-subtle/60"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-text-inverse">
                      <ArrowDownLeft className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-text-primary">
                        {row.actor} {row.action}
                      </p>
                      <p className="truncate text-xs text-text-muted">{row.reference}</p>
                    </div>
                  </div>
                  <span className="shrink-0 text-xs text-text-muted tabular-nums">
                    {dateLabel}
                  </span>
                </div>
              );
            })
          ) : (
            <p className="py-4 text-center text-xs text-text-muted">
              Sin movimientos registrados hoy todavía.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
