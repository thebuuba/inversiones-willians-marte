'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowUpRight, Briefcase, FileText, Landmark } from 'lucide-react';
import type { LoanListItem } from '@/lib/api/loans';
import type { PortfolioItem } from '@/lib/api/portfolios';
import { formatRelativeDate, formatShortDate } from '@/lib/date-format';
import { getLoanStatusBadgeClass } from '@/lib/loan-status-visuals';
import type { DashboardAuditRow } from '../dashboard-audit';
import { BentoCard, SERIES, Skeleton, money } from './bento-ui';

type Tab = 'loans' | 'portfolios' | 'activity';

interface HistorialRecienteProps {
  loans: LoanListItem[];
  loansLoading: boolean;
  portfolios: PortfolioItem[];
  portfoliosLoading: boolean;
  audit: DashboardAuditRow[];
  auditLoading: boolean;
  isAdmin: boolean;
}

function loanStatusLabel(loan: LoanListItem) {
  if (loan.status === 'PAID') return 'Pagado';
  return {
    CURRENT: 'Al día',
    PENDING: 'Pendiente',
    LATE: 'Atrasado',
    EXPIRED: 'Vencido',
  }[loan.collectionStatus];
}

export function HistorialReciente({
  loans,
  loansLoading,
  portfolios,
  portfoliosLoading,
  audit,
  auditLoading,
  isAdmin,
}: HistorialRecienteProps) {
  const [tab, setTab] = useState<Tab>('loans');

  const sortedPortfolios = [...portfolios].sort(
    (a, b) => (b.totals?.balance ?? 0) - (a.totals?.balance ?? 0) || b._count.loans - a._count.loans,
  );
  const maxPortfolioBalance = Math.max(
    ...sortedPortfolios.map((p) => p.totals?.balance ?? 0),
    1,
  );

  const viewAllHref =
    tab === 'loans' ? '/prestamos' : tab === 'portfolios' ? '/carteras' : '/actividad';

  return (
    <BentoCard className="flex flex-1 flex-col p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-text-primary">
            Pulso operativo
          </h2>
          <p className="mt-0.5 text-xs text-text-muted">Préstamos, carteras y registros</p>
        </div>
        <Link
          href={viewAllHref}
          className="inline-flex items-center gap-0.5 text-xs font-semibold text-primary hover:underline"
        >
          Ver todo
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      <div className="mt-3 inline-flex w-full rounded-xl bg-surface-subtle p-1">
        <button
          type="button"
          onClick={() => setTab('loans')}
          className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition ${
            tab === 'loans'
              ? 'bg-card text-text-primary shadow-card'
              : 'text-text-muted hover:text-text-primary'
          }`}
        >
          Préstamos
        </button>
        <button
          type="button"
          onClick={() => setTab('portfolios')}
          className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition ${
            tab === 'portfolios'
              ? 'bg-card text-text-primary shadow-card'
              : 'text-text-muted hover:text-text-primary'
          }`}
        >
          Carteras
        </button>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setTab('activity')}
            className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition ${
              tab === 'activity'
                ? 'bg-card text-text-primary shadow-card'
                : 'text-text-muted hover:text-text-primary'
            }`}
          >
            Actividad
          </button>
        )}
      </div>

      <div className="mt-3 divide-y divide-border-soft">
        {tab === 'loans' ? (
          loansLoading ? (
            <div className="space-y-2.5 py-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : loans.length === 0 ? (
            <p className="py-8 text-center text-xs text-text-muted">
              Aún no hay préstamos registrados.
            </p>
          ) : (
            loans.slice(0, 5).map((loan) => {
              const clientName = `${loan.client.firstName} ${loan.client.lastName}`;
              const statusKey = loan.status === 'PAID' ? 'PAID' : loan.collectionStatus;
              return (
                <Link
                  key={loan.id}
                  href={`/prestamos/${loan.id}`}
                  className="flex items-center justify-between gap-3 py-2.5 transition hover:bg-surface-subtle/60"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface-subtle text-text-secondary">
                      <Landmark className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-text-primary">
                        {clientName}
                      </p>
                      <p className="mt-0.5 text-[11px] text-text-muted tabular-nums">
                        #{loan.loanNumber} ·{' '}
                        {loan.nextPaymentDate ? formatShortDate(loan.nextPaymentDate) : 'Cerrado'}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-xs font-bold text-text-primary tabular-nums">
                      {money(loan.balance)}
                    </p>
                    <span
                      className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${getLoanStatusBadgeClass(statusKey)}`}
                    >
                      {loanStatusLabel(loan)}
                    </span>
                  </div>
                </Link>
              );
            })
          )
        ) : tab === 'portfolios' ? (
          portfoliosLoading ? (
            <div className="space-y-2.5 py-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : sortedPortfolios.length === 0 ? (
            <p className="py-8 text-center text-xs text-text-muted">
              No hay carteras creadas todavía.
            </p>
          ) : (
            sortedPortfolios.slice(0, 5).map((portfolio) => {
              const bal = portfolio.totals?.balance ?? 0;
              const pct = bal > 0 ? Math.max(8, (bal / maxPortfolioBalance) * 100) : 0;
              return (
                <Link
                  key={portfolio.id}
                  href={`/carteras/${portfolio.id}`}
                  className="block py-2.5 transition hover:bg-surface-subtle/60"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex min-w-0 items-center gap-2">
                      <Briefcase
                        className="h-3.5 w-3.5 shrink-0"
                        style={{ color: portfolio.color || SERIES.limeDark }}
                        aria-hidden="true"
                      />
                      <span className="truncate font-semibold text-text-primary">
                        {portfolio.name}
                      </span>
                    </span>
                    <span className="shrink-0 font-bold text-text-primary tabular-nums">
                      {money(bal)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-subtle">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${pct}%`,
                          background: portfolio.color || SERIES.lime,
                        }}
                      />
                    </div>
                    <span className="text-[10.5px] text-text-muted tabular-nums">
                      {portfolio._count.loans} prést.
                    </span>
                  </div>
                </Link>
              );
            })
          )
        ) : auditLoading ? (
          <div className="space-y-2.5 py-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : audit.length === 0 ? (
          <p className="py-8 text-center text-xs text-text-muted">
            No hay actividad reciente registrada.
          </p>
        ) : (
          audit.slice(0, 5).map((entry) => (
            <div key={entry.id} className="flex items-start gap-2.5 py-2.5">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface-subtle text-text-secondary">
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-text-primary">
                  {entry.actor} · {entry.action}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-text-muted">
                  {entry.reference} · {formatRelativeDate(entry.createdAt)}
                </p>
              </div>
            </div>
          ))
        )}
      </div>
    </BentoCard>
  );
}
