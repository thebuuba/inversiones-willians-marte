'use client';

import { HeroSkeletonBone, SkeletonBone } from '@/components/ui/polymet-skeleton';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Search, TrendingUp, Wallet } from 'lucide-react';
import type { CashLedgerMovement } from '@/lib/api/cash';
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

export function MargenNetoCard({
  monthLabel,
  portfolioRevenue,
  investorCost,
  operatingExpenses,
  loading,
}: {
  monthLabel: string;
  portfolioRevenue: number;
  investorCost: number;
  operatingExpenses: number;
  loading: boolean;
}) {
  const netMargin = portfolioRevenue - investorCost - operatingExpenses;
  const totalBase = Math.max(portfolioRevenue, investorCost + operatingExpenses, 1);
  const rawMarginPct = portfolioRevenue > 0 ? Math.round((netMargin / portfolioRevenue) * 100) : 0;
  const marginBadgeLabel =
    portfolioRevenue <= 0 ? '0%' : rawMarginPct < -100 ? 'Déficit' : `${rawMarginPct}%`;

  const netBarPct = Math.max(
    0,
    Math.min(100, Math.round((Math.max(0, netMargin) / totalBase) * 100)),
  );
  const invBarPct = Math.max(
    0,
    Math.min(100 - netBarPct, Math.round((investorCost / totalBase) * 100)),
  );
  const expBarPct = Math.max(0, 100 - netBarPct - invBarPct);

  return (
    <section className="iwm-net-margin-gradient relative overflow-hidden rounded-panel p-5 text-white shadow-xl shadow-rose-500/25">
      {/* Decorative soft translucent circles matching Polymet */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 -top-10 size-36 rounded-full bg-white/15"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-2 top-6 size-14 rounded-full bg-white/10"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-16 -left-10 size-40 rounded-full bg-white/10"
      />

      <div className="relative z-10 flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white/80">
          Margen neto · {monthLabel}
        </p>
        <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-bold text-white backdrop-blur-sm tabular-nums">
          <TrendingUp className="h-3 w-3" aria-hidden="true" />
          {marginBadgeLabel}
        </span>
      </div>

      <div className="relative z-10 mt-3">
        {loading ? (
          <HeroSkeletonBone className="h-10 w-44 rounded-xl" />
        ) : (
          <p className="text-[34px] font-extrabold leading-none tracking-[-0.03em] text-white">
            <ScaledMoney
              value={netMargin}
              sign={netMargin < 0 ? '−' : undefined}
              prefixClassName="text-white/80"
            />
          </p>
        )}
        <p className="mt-1 text-xs leading-snug text-white/80">
          Lo que deja la cartera después de inversionistas y gastos
        </p>
      </div>

      {/* Segmented white proportion bar */}
      <div className="relative z-10 mt-5 flex h-2 w-full overflow-hidden rounded-full bg-white/20">
        {netBarPct > 0 && <span className="h-full bg-white" style={{ width: `${netBarPct}%` }} />}
        {invBarPct > 0 && (
          <span className="h-full bg-white/55" style={{ width: `${invBarPct}%` }} />
        )}
        {expBarPct > 0 && (
          <span className="h-full bg-white/25" style={{ width: `${expBarPct}%` }} />
        )}
      </div>

      <dl className="relative z-10 mt-2 grid grid-cols-3 gap-2 text-left">
        <div className="min-w-0">
          <dt className="text-[10.5px] font-medium text-white/80">Rinde cartera</dt>
          <dd className="mt-0.5 truncate text-xs font-bold text-white tabular-nums">
            <ScaledMoney value={portfolioRevenue} prefixClassName="text-white/80" />
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[10.5px] font-medium text-white/80">Inversionistas</dt>
          <dd className="mt-0.5 truncate text-xs font-bold text-white tabular-nums">
            <ScaledMoney value={investorCost} sign="−" prefixClassName="text-white/80" />
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[10.5px] font-medium text-white/80">Gastos</dt>
          <dd className="mt-0.5 truncate text-xs font-bold text-white tabular-nums">
            <ScaledMoney value={operatingExpenses} sign="−" prefixClassName="text-white/80" />
          </dd>
        </div>
      </dl>
    </section>
  );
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

  const filteredQuick = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return quickCollect.slice(0, 4);
    return quickCollect
      .filter(
        (row) =>
          row.name.toLowerCase().includes(q) ||
          (row.loanNumber && String(row.loanNumber).includes(q)) ||
          (row.subtitle && row.subtitle.toLowerCase().includes(q)),
      )
      .slice(0, 4);
  }, [query, quickCollect]);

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
            <p className="text-[11px] font-medium text-text-muted">Saldo en caja hoy</p>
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
          <span className="text-[11px] font-medium text-text-muted">Vence hoy y pendientes</span>
        </div>

        <div className="mt-3 flex h-10 items-center gap-2 rounded-full bg-surface-subtle px-3 focus-within:ring-2 focus-within:ring-primary/25">
          <Search className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
          <input
            aria-label="Filtrar cobro rápido"
            className="min-w-0 flex-1 bg-transparent text-sm text-text-primary focus-visible:outline-2 focus-visible:outline-primary placeholder:text-text-muted"
            placeholder="Nombre o # préstamo"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="mt-2 space-y-0.5">
          {filteredQuick.length === 0 ? (
            <p className="py-3 text-center text-xs text-text-muted">No hay cobros coincidentes.</p>
          ) : (
            filteredQuick.map((item, idx) => (
              <Link
                key={item.loanId}
                href={`/prestamos/cobrar?loanId=${encodeURIComponent(item.loanId)}`}
                className="group flex items-center justify-between gap-3 rounded-2xl px-2 py-2 transition hover:bg-surface-subtle/60"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`flex size-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${PASTEL_AVATARS[idx % PASTEL_AVATARS.length]}`}
                  >
                    {initialsOf(item.name)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold text-text-primary">
                      {item.name}
                    </p>
                    <p className="truncate text-[11px] text-text-muted tabular-nums">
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
                      <p className="truncate text-[11px] text-text-muted">{mov.person}</p>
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
                    <p className="text-[10.5px] text-text-muted tabular-nums">{timeLabel}</p>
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
                      <p className="truncate text-[11px] text-text-muted">{row.reference}</p>
                    </div>
                  </div>
                  <span className="shrink-0 text-[10.5px] text-text-muted tabular-nums">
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
