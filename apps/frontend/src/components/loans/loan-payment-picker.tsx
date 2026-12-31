'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { ChevronRight, Search } from 'lucide-react';
import { PagePanelSkeleton, TableRowSkeleton } from '@/components/ui/polymet-skeleton';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { getLoan, getLoans, type LoanDetail, type LoanListItem } from '@/lib/api/loans';
import { readClientCache, writeClientCache } from '@/lib/client-cache';
import { formatLoanCode } from '@/lib/codes';
import { formatDop } from '@/lib/currency';
import { loanStatusVisuals } from '@/lib/loan-status-visuals';

export const canvasClass =
  'min-h-screen w-full bg-page px-4 pb-10 pt-2 font-sans text-text-primary tabular-nums sm:px-6 xl:px-8';
export const pillClass =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50';
export const outlineClass = `${pillClass} border border-border-soft bg-card text-text-secondary hover:bg-surface-subtle`;

export const fmt = (value: number | string) => formatDop(value, { decimals: 2, space: true });
export const fmtDate = (value: string) =>
  new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString('es-DO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
export const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

export function collectionStatus(loan: LoanListItem) {
  if (loan.collectionStatus === 'UPCOMING')
    return { label: 'Próximo', className: loanStatusVisuals.UPCOMING.badgeClassName };
  if (loan.collectionStatus === 'EXPIRED')
    return { label: 'Vencido', className: loanStatusVisuals.EXPIRED.badgeClassName };
  if (loan.collectionStatus === 'LATE' || loan.status === 'OVERDUE')
    return { label: 'Atrasado', className: loanStatusVisuals.LATE.badgeClassName };
  if (loan.collectionStatus === 'PENDING')
    return { label: 'Pendiente', className: loanStatusVisuals.PENDING.badgeClassName };
  if (loan.status === 'PAID')
    return { label: 'Pagado', className: loanStatusVisuals.PAID.badgeClassName };
  return { label: 'Al día', className: loanStatusVisuals.CURRENT.badgeClassName };
}

const AVATAR_TONES = [
  'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
  'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200',
  'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
] as const;

function statusAccentClass(loan: LoanListItem) {
  if (loan.collectionStatus === 'EXPIRED') return 'bg-rose-500';
  if (loan.collectionStatus === 'LATE' || loan.status === 'OVERDUE') return 'bg-amber-500';
  if (loan.collectionStatus === 'UPCOMING' || loan.collectionStatus === 'PENDING')
    return 'bg-sky-500';
  return 'bg-action-primary';
}

export function HeroGlows() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <span className="absolute -right-12 -top-24 h-72 w-72 rounded-full bg-white/10" />
      <span className="absolute bottom-0 right-1/3 h-36 w-36 translate-y-1/2 rounded-full bg-white/8" />
      <span className="absolute -bottom-16 -left-12 h-56 w-56 rounded-full border-[22px] border-white/10" />
    </div>
  );
}

export function LoadingSkeleton() {
  return <PagePanelSkeleton variant="form" tone="collection" embedded label="Cargando préstamo" />;
}

export function PaymentSelection({
  initialLoanId,
  renderWorkbench,
}: {
  initialLoanId: string | null;
  renderWorkbench: (initialLoan: LoanDetail, onChangeLoan: () => void) => ReactNode;
}) {
  const [selectedId, setSelectedId] = useState(initialLoanId);
  const [query, setQuery] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState<{
    query: string;
    loans: LoanListItem[];
    error?: string;
  } | null>(null);
  useEffect(() => {
    if (selectedId) return;
    let active = true;
    const timer = setTimeout(() => {
      Promise.all(
        ['ACTIVE', 'OVERDUE'].map((status) => getLoans(status, query.trim() || undefined, 50)),
      )
        .then((responses) => {
          if (active)
            setSearch({
              query,
              loans: responses
                .flatMap((response) => response.data)
                .filter((loan) => ['ACTIVE', 'OVERDUE'].includes(loan.status)),
            });
        })
        .catch(() => {
          if (active)
            setSearch({ query, loans: [], error: 'No se pudieron cargar los préstamos.' });
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, attempt, selectedId]);
  function retrySearch() {
    setSearch(null);
    setAttempt((value) => value + 1);
  }

  return (
    <main className={canvasClass}>
      {selectedId ? (
        <LoanLoader
          key={selectedId}
          id={selectedId}
          onChangeLoan={() => {
            setSelectedId(null);
            setSearch(null);
          }}
          renderWorkbench={renderWorkbench}
        />
      ) : (
        <div className="space-y-6">
          <header className="iwm-collection-hero-gradient relative overflow-hidden rounded-panel p-6 text-white shadow-xl shadow-teal-900/20 sm:p-8">
            <HeroGlows />
            <div className="relative space-y-4">
              <span className="inline-flex rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
                Mesa de cobros
              </span>
              <h1 className="text-2xl font-bold">Registrar cobro</h1>
              <p className="text-sm text-white/85">
                Busca un préstamo activo por nombre del cliente, cédula o número
              </p>
              <label className="relative block">
                <Search
                  aria-hidden="true"
                  className="absolute left-4 top-3.5 size-5 text-white/80"
                />
                <input
                  aria-label="Buscar préstamo por cliente, cédula, número o últimos 4 dígitos de tarjeta"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Nombre, cédula, # préstamo o últimos 4 dígitos"
                  className="h-12 w-full rounded-full border border-white/25 bg-white/15 pl-12 pr-4 text-sm text-white outline-none placeholder:text-white/75 focus:ring-2 focus:ring-white/50"
                />
              </label>
            </div>
          </header>
          <section className="space-y-4" aria-label="Selector de préstamo">
            <div className="flex flex-wrap items-center justify-between gap-3 px-1">
              <h2 className="flex items-center gap-3 text-[15px] font-bold text-text-primary">
                <span className="flex size-10 items-center justify-center rounded-full bg-action-primary text-action-foreground shadow-sm shadow-emerald-500/25">
                  <Search aria-hidden="true" className="size-5" />
                </span>
                Préstamos disponibles
              </h2>
              {search && search.query === query && !search.error ? (
                <span className="inline-flex items-center rounded-full border border-border-soft/70 bg-card px-3 py-1 text-xs font-semibold text-text-secondary shadow-xs tabular-nums">
                  {search.loans.length} {search.loans.length === 1 ? 'préstamo' : 'préstamos'}
                </span>
              ) : null}
            </div>
            {!search || search.query !== query ? (
              <div
                role="status"
                aria-label="Buscando préstamos"
                className="space-y-3 rounded-panel bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5"
              >
                <TableRowSkeleton rows={3} />
              </div>
            ) : search.error ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-panel bg-card p-6 text-sm text-state-danger shadow-card dark:ring-1 dark:ring-white/5"
              >
                <span>{search.error}</span>
                <button type="button" className={outlineClass} onClick={retrySearch}>
                  Reintentar
                </button>
              </div>
            ) : search.loans.length === 0 ? (
              <div className="rounded-panel bg-card p-8 text-center text-sm text-text-muted shadow-card dark:ring-1 dark:ring-white/5">
                No encontramos préstamos activos con esa búsqueda.
              </div>
            ) : (
              <div className="space-y-2.5">
                {search.loans.map((item, index) => {
                  const status = collectionStatus(item);
                  const accentClass = statusAccentClass(item);
                  const avatarTone = AVATAR_TONES[index % AVATAR_TONES.length];
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className="group relative flex w-full items-center gap-3.5 overflow-hidden rounded-panel border border-border-soft/60 bg-card py-3.5 pr-4 pl-5 text-left shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-action-primary/40 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transform-none dark:ring-1 dark:ring-white/5"
                    >
                      <span
                        aria-hidden="true"
                        className={`absolute inset-y-0 left-0 w-1.5 transition-all duration-200 group-hover:w-2.5 ${accentClass}`}
                      />
                      <span
                        aria-hidden="true"
                        className={`flex size-11 shrink-0 items-center justify-center rounded-full text-sm font-bold ${avatarTone}`}
                      >
                        {item.client.firstName.slice(0, 1)}
                        {item.client.lastName.slice(0, 1)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-text-primary">
                          {item.client.firstName} {item.client.lastName}
                        </p>
                        <p className="truncate text-xs text-text-muted">
                          #{formatLoanCode(item.loanNumber)} ·{' '}
                          {item.client.identification ?? 'Sin cédula'}
                        </p>
                      </div>
                      <div className="space-y-1 text-right">
                        <ScaledMoney
                          value={Number(item.balance)}
                          decimals={2}
                          className="text-sm font-bold text-text-primary"
                        />
                        <div>
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${status.className}`}
                          >
                            {status.label}
                          </span>
                        </div>
                      </div>
                      <span
                        aria-hidden="true"
                        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-action-primary text-action-foreground shadow-sm shadow-emerald-500/25 transition-transform duration-200 group-hover:scale-105 motion-reduce:transform-none"
                      >
                        <ChevronRight className="size-4" />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}

export function LoanLoader({
  id,
  onChangeLoan,
  renderWorkbench,
}: {
  id: string;
  onChangeLoan: () => void;
  renderWorkbench: (initialLoan: LoanDetail, onChangeLoan: () => void) => ReactNode;
}) {
  const [result, setResult] = useState<{ loan?: LoanDetail; error?: string } | null>(() => {
    const cached = readClientCache<LoanDetail>(`loan:${id}`);
    return cached ? { loan: cached.data } : null;
  });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    const cached = readClientCache<LoanDetail>(`loan:${id}`);
    if (cached && !cached.stale) {
      queueMicrotask(() => {
        if (active) setResult({ loan: cached.data });
      });
      return () => {
        active = false;
      };
    }
    getLoan(id)
      .then((loan) => {
        if (!active) return;
        writeClientCache(`loan:${id}`, loan, 30_000);
        setResult({ loan });
      })
      .catch(() => {
        if (active && !cached) {
          setResult({ error: 'No se pudo cargar el préstamo seleccionado.' });
        }
      });
    return () => {
      active = false;
    };
  }, [id, attempt]);
  if (!result) return <LoadingSkeleton />;
  if (!result.loan)
    return (
      <div role="alert" className="space-y-4 rounded-panel bg-card p-6 shadow-card">
        <p className="text-state-danger">{result.error}</p>
        <button
          type="button"
          className={outlineClass}
          onClick={() => {
            setResult(null);
            setAttempt((value) => value + 1);
          }}
        >
          Reintentar
        </button>{' '}
        <button type="button" className={outlineClass} onClick={onChangeLoan}>
          Cambiar préstamo
        </button>
      </div>
    );
  return <>{renderWorkbench(result.loan, onChangeLoan)}</>;
}
