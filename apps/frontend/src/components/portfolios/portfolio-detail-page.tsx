'use client';

import Link from 'next/link';
import { useCallback, useMemo } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  ArrowLeft,
  ArrowUpRight,
  Banknote,
  BriefcaseBusiness,
  Phone,
  Plus,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import { getPortfolio, type PortfolioLoan } from '@/lib/api/portfolios';
import { formatDop } from '@/lib/currency';
import { getLoanTypeLabel } from '@/lib/loan-type';
import { loanStatusVisuals } from '@/lib/loan-status-visuals';
import { useClientCache } from '@/lib/use-client-cache';

interface ClientGroup {
  id: number;
  name: string;
  identification: string | null;
  phone: string | null;
  loans: PortfolioLoan[];
  balance: number;
}

function groupByClient(loans: PortfolioLoan[]) {
  const groups = new Map<number, ClientGroup>();
  for (const loan of loans) {
    const current = groups.get(loan.client.id);
    if (current) {
      current.loans.push(loan);
      current.balance += loan.balance;
    } else {
      groups.set(loan.client.id, {
        id: loan.client.id,
        name: `${loan.client.firstName} ${loan.client.lastName}`.trim(),
        identification: loan.client.identification,
        phone: loan.client.phone,
        loans: [loan],
        balance: loan.balance,
      });
    }
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
}

const collectionStatuses = {
  CURRENT: {
    label: 'Al día',
    color: '#82C944',
    className: loanStatusVisuals.CURRENT.badgeClassName,
    dot: loanStatusVisuals.CURRENT.dotClassName,
  },
  PENDING: {
    label: 'Pendiente',
    color: '#E3DF4E',
    className: loanStatusVisuals.PENDING.badgeClassName,
    dot: loanStatusVisuals.PENDING.dotClassName,
  },
  LATE: {
    label: 'Atrasado',
    color: '#F5A25D',
    className: loanStatusVisuals.LATE.badgeClassName,
    dot: loanStatusVisuals.LATE.dotClassName,
  },
  EXPIRED: {
    label: 'Vencido',
    color: '#E5484D',
    className: loanStatusVisuals.EXPIRED.badgeClassName,
    dot: loanStatusVisuals.EXPIRED.dotClassName,
  },
};

function formatDate(value: string | null) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('es-DO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function PortfolioDetailPage({ portfolioId }: { portfolioId: string }) {
  const fetcher = useCallback(() => getPortfolio(portfolioId), [portfolioId]);
  const {
    data: portfolio,
    loading,
    error,
    retry,
  } = useClientCache(`portfolio:${portfolioId}`, fetcher, 30_000, 'Error al cargar la cartera');

  const loans = useMemo(() => portfolio?.loans ?? [], [portfolio]);
  const clients = useMemo(() => groupByClient(loans), [loans]);

  const statusBreakdown = useMemo(() => {
    const counts = { CURRENT: 0, PENDING: 0, LATE: 0, EXPIRED: 0 };
    for (const loan of loans) {
      if (loan.collectionStatus in counts) {
        counts[loan.collectionStatus as keyof typeof counts] += 1;
      }
    }
    return counts;
  }, [loans]);

  const totalToCollect = useMemo(
    () => loans.reduce((sum, loan) => sum + Number(loan.amountToCollect || 0), 0),
    [loans],
  );

  if (loading && !portfolio) {
    return (
      <main className="min-h-screen w-full space-y-4 bg-page px-4 pb-10 pt-2 sm:px-6">
        <div className="h-5 w-36 animate-pulse rounded-lg bg-surface-muted-ui" />
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <div className="h-48 animate-pulse rounded-[20px] bg-card xl:col-span-8" />
          <div className="h-48 animate-pulse rounded-[20px] bg-card xl:col-span-4" />
        </div>
        <div className="h-64 animate-pulse rounded-[20px] bg-card" />
      </main>
    );
  }

  if (error || !portfolio) {
    return (
      <main className="min-h-screen w-full bg-page px-4 py-8 sm:px-6">
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-state-danger/30 bg-state-danger-bg p-5 text-sm font-semibold text-state-danger"
        >
          <span>{error || 'Cartera no encontrada'}</span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={retry}
              className="h-9 rounded-xl bg-text-primary px-4 text-xs font-semibold text-text-inverse"
            >
              Reintentar
            </button>
            <Link
              href="/carteras"
              className="inline-flex h-9 items-center rounded-xl border border-current px-4 text-xs font-semibold"
            >
              Volver a carteras
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const overdueCount = statusBreakdown.LATE + statusBreakdown.EXPIRED;

  return (
    <main className="min-h-screen w-full space-y-4 bg-page px-4 pb-10 pt-2 font-sans text-text-primary sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-secondary transition hover:text-text-primary"
          href="/carteras"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver a carteras
        </Link>
      </div>

      {/* Top Bento 8+4 Portfolio Cockpit */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <section className="rounded-[20px] border border-border-soft bg-card p-5 shadow-card sm:p-6 xl:col-span-8">
          <div className="flex h-full flex-col gap-5 lg:flex-row lg:items-stretch">
            <div className="flex min-w-0 flex-1 flex-col justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white shadow-soft"
                  style={{ backgroundColor: portfolio.color }}
                >
                  <BriefcaseBusiness className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
                    Cartera operativa
                  </p>
                  <h1 className="mt-0.5 truncate text-[24px] font-bold tracking-[-0.02em]">
                    {portfolio.name}
                  </h1>
                  <p className="mt-0.5 text-xs text-text-secondary">
                    {portfolio.description ?? 'Portafolio organizado de clientes y préstamos.'}
                  </p>
                </div>
              </div>

              {/* Health Distribution Bar */}
              <div>
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-text-secondary">
                    Distribución de estado ({loans.length} préstamos)
                  </span>
                  <span className="font-semibold text-text-primary tabular-nums">
                    {overdueCount > 0 ? `${overdueCount} en riesgo` : '100% al día'}
                  </span>
                </div>
                <div className="flex h-2.5 w-full gap-1 overflow-hidden rounded-full bg-surface-muted-ui">
                  {(Object.keys(collectionStatuses) as Array<keyof typeof collectionStatuses>).map(
                    (key) =>
                      statusBreakdown[key] > 0 ? (
                        <span
                          key={key}
                          style={{
                            backgroundColor: collectionStatuses[key].color,
                            flexGrow: statusBreakdown[key],
                          }}
                          className="h-full rounded-full"
                        />
                      ) : null,
                  )}
                </div>
                <div className="mt-2.5 flex flex-wrap gap-3 text-[11px] font-medium text-text-secondary">
                  {(Object.keys(collectionStatuses) as Array<keyof typeof collectionStatuses>).map(
                    (key) => (
                      <span key={key} className="inline-flex items-center gap-1.5 tabular-nums">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: collectionStatuses[key].color }}
                        />
                        {collectionStatuses[key].label}:{' '}
                        <strong className="text-text-primary">{statusBreakdown[key]}</strong>
                      </span>
                    ),
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4 border-t border-border-soft pt-4 lg:w-[210px] lg:shrink-0 lg:grid-cols-1 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
              <div className="flex flex-col justify-center">
                <span className="text-xs font-medium text-text-secondary">Clientes</span>
                <p className="mt-1 text-[22px] font-bold tabular-nums">{clients.length}</p>
              </div>
              <div className="flex flex-col justify-center border-border-soft/70 lg:border-t lg:pt-3">
                <span className="text-xs font-medium text-text-secondary">Préstamos</span>
                <p className="mt-1 text-[22px] font-bold tabular-nums">{portfolio._count.loans}</p>
              </div>
              <div className="flex flex-col justify-center border-border-soft/70 lg:border-t lg:pt-3">
                <span className="text-xs font-medium text-text-secondary">Exigible hoy</span>
                <p className="mt-1 truncate text-[18px] font-bold text-primary tabular-nums">
                  {formatDop(totalToCollect, { space: true })}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Right 4 cols: Lime Balance Card + Actions */}
        <section className="flex flex-col justify-between gap-3 rounded-[20px] border border-border-soft bg-card p-4 shadow-card sm:p-5 xl:col-span-4">
          <div className="iwm-cash-card-gradient rounded-2xl p-4 text-white">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white/80">
              Balance activo de cartera
            </p>
            <p className="mt-1.5 text-[28px] font-bold leading-none tracking-[-0.03em] tabular-nums">
              {formatDop(portfolio.totals?.balance ?? 0, { space: true })}
            </p>
            <div className="mt-4 flex items-center gap-2">
              <Link
                href="/prestamos/nuevo"
                className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#111315] px-3 text-xs font-semibold text-white transition hover:bg-[#23272D]"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                Prestar
              </Link>
              <Dialog.Root>
                <Dialog.Trigger asChild>
                  <button
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-white/20 px-3 text-xs font-semibold text-white transition hover:bg-white/30"
                    type="button"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Asistente IA
                  </button>
                </Dialog.Trigger>
                <Dialog.Portal>
                  <Dialog.Overlay className="fixed inset-0 z-50 bg-black/35" />
                  <Dialog.Content className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-border-soft bg-card p-6 shadow-modal">
                    <div className="flex items-start justify-between gap-4 border-b border-border-soft pb-4">
                      <div>
                        <span className="inline-flex rounded-full bg-primary-soft px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                          Próximamente
                        </span>
                        <Dialog.Title className="mt-2.5 flex items-center gap-2 text-lg font-bold">
                          <Sparkles className="h-5 w-5 text-primary" />
                          Asistente de cartera
                        </Dialog.Title>
                        <Dialog.Description className="mt-1 text-xs text-text-secondary">
                          Preparado para operar exclusivamente con {portfolio.name}.
                        </Dialog.Description>
                      </div>
                      <Dialog.Close
                        className="rounded-xl p-2 text-text-secondary transition hover:bg-surface-subtle hover:text-text-primary"
                        aria-label="Cerrar"
                      >
                        <X className="h-4 w-4" />
                      </Dialog.Close>
                    </div>

                    <div className="mt-5 grid grid-cols-3 gap-2.5">
                      <div className="rounded-2xl bg-surface-subtle p-3">
                        <p className="text-[11px] font-semibold text-text-muted">Clientes</p>
                        <p className="mt-1 text-lg font-bold tabular-nums">{clients.length}</p>
                      </div>
                      <div className="rounded-2xl bg-surface-subtle p-3">
                        <p className="text-[11px] font-semibold text-text-muted">Préstamos</p>
                        <p className="mt-1 text-lg font-bold tabular-nums">
                          {portfolio._count.loans}
                        </p>
                      </div>
                      <div className="rounded-2xl bg-surface-subtle p-3">
                        <p className="text-[11px] font-semibold text-text-muted">Balance</p>
                        <p className="mt-1 truncate text-sm font-bold tabular-nums">
                          {formatDop(portfolio.totals?.balance ?? 0, { space: true })}
                        </p>
                      </div>
                    </div>

                    <div className="mt-5">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                        Ejemplos de órdenes
                      </p>
                      <div className="mt-2.5 space-y-2">
                        {[
                          'Aplicar RD$1,000 a cada préstamo activo',
                          'Cobrar las cuotas vencidas',
                          'Distribuir RD$20,000 entre los préstamos atrasados',
                        ].map((example) => (
                          <div
                            className="rounded-2xl border border-border-soft bg-surface-subtle/60 px-4 py-3 text-xs font-medium text-text-primary"
                            key={example}
                          >
                            “{example}”
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="mt-auto rounded-2xl border border-primary-border bg-primary-soft p-4">
                      <p className="text-xs font-bold text-primary">
                        Los cobros masivos con IA todavía no están habilitados
                      </p>
                      <p className="mt-1 text-xs leading-5 text-text-secondary">
                        Antes de activarlos se añadirá vista previa, validación y confirmación de
                        cada pago.
                      </p>
                    </div>
                  </Dialog.Content>
                </Dialog.Portal>
              </Dialog.Root>
            </div>
          </div>

          <p className="px-1 text-xs text-text-secondary">
            Selecciona cualquier préstamo abajo para registrar un cobro o revisar su calendario.
          </p>
        </section>
      </div>

      {/* Clients & Loans in Portfolio */}
      <section className="space-y-3">
        {clients.length === 0 ? (
          <div className="rounded-[20px] border border-dashed border-border-strong-ui bg-card p-12 text-center shadow-card">
            <BriefcaseBusiness className="mx-auto h-8 w-8 text-text-muted" />
            <p className="mt-3 text-sm font-semibold text-text-primary">
              Esta cartera todavía no tiene préstamos asignados
            </p>
            <p className="mt-1 text-xs text-text-secondary">
              Asigna préstamos al crearlos o desde el detalle del préstamo.
            </p>
          </div>
        ) : (
          clients.map((client) => (
            <article
              className="overflow-hidden rounded-[20px] border border-border-soft bg-card shadow-card"
              key={client.id}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-soft bg-surface-subtle/60 px-5 py-3.5">
                <Link
                  className="group flex min-w-0 items-center gap-3"
                  href={`/clientes/${client.id}`}
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                    <UserRound className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 truncate text-sm font-bold text-text-primary group-hover:text-primary">
                      {client.name}
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-text-muted group-hover:text-primary" />
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-xs text-text-secondary tabular-nums">
                      <span>{client.identification ?? 'Sin cédula'}</span>
                      {client.phone ? (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3 w-3" />
                          {client.phone}
                        </span>
                      ) : null}
                    </p>
                  </div>
                </Link>
                <div className="text-right">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                    Balance cliente
                  </p>
                  <p className="text-sm font-bold text-text-primary tabular-nums">
                    {formatDop(client.balance, { space: true })}
                  </p>
                </div>
              </div>

              <div className="divide-y divide-border-soft">
                {client.loans.map((loan) => {
                  const status = collectionStatuses[loan.collectionStatus];
                  return (
                    <div
                      key={loan.id}
                      className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 transition hover:bg-surface-subtle/60"
                    >
                      <Link href={`/prestamos/${loan.id}`} className="min-w-[180px] flex-1">
                        <p className="text-sm font-bold text-text-primary hover:text-primary">
                          Préstamo #{loan.loanNumber}
                        </p>
                        <p className="mt-0.5 text-xs text-text-secondary">
                          {getLoanTypeLabel(loan.interestType, loan.interestRate)}
                        </p>
                      </Link>

                      <div className="min-w-[110px]">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                          Próximo pago
                        </p>
                        <p className="mt-0.5 text-xs font-semibold text-text-primary tabular-nums">
                          {formatDate(loan.nextPaymentDate)}
                        </p>
                      </div>

                      <div className="min-w-[120px]">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                          Monto a cobrar
                        </p>
                        <p className="mt-0.5 text-xs font-bold text-text-primary tabular-nums">
                          {formatDop(loan.amountToCollect, { space: true })}
                        </p>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${status.className}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} />
                        {status.label}
                      </span>

                      <div className="min-w-[115px] text-right">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                          Balance
                        </p>
                        <p className="mt-0.5 text-sm font-bold text-text-primary tabular-nums">
                          {formatDop(loan.balance, { space: true })}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <Link
                          href={`/prestamos/cobrar?loanId=${loan.id}`}
                          className="inline-flex h-8 items-center gap-1 rounded-xl bg-primary-soft px-3 text-xs font-semibold text-primary transition hover:opacity-90"
                        >
                          <Banknote className="h-3.5 w-3.5" />
                          Cobrar
                        </Link>
                        <Link
                          href={`/prestamos/${loan.id}`}
                          aria-label={`Ver préstamo #${loan.loanNumber}`}
                          className="flex h-8 w-8 items-center justify-center rounded-xl border border-border-soft bg-card text-text-secondary transition hover:bg-surface-subtle hover:text-text-primary"
                        >
                          <ArrowUpRight className="h-4 w-4" />
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </article>
          ))
        )}
      </section>
    </main>
  );
}
