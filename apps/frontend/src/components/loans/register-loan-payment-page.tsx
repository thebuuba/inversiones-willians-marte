'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Banknote,
  CheckCircle2,
  ChevronRight,
  CircleDollarSign,
  Clock3,
  CreditCard,
  FileText,
  HandCoins,
  Handshake,
  Landmark,
  ListChecks,
  ReceiptText,
  Search,
  UserRound,
  WalletCards,
  X,
} from 'lucide-react';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { createPayment, type Payment } from '@/lib/api/payments';
import { getLoan, getLoans, type LoanDetail, type LoanListItem } from '@/lib/api/loans';
import { formatCurrencyInput, formatDop, parseCurrencyInput } from '@/lib/currency';
import { getLoanTypeLabel } from '@/lib/loan-type';
import { invalidateCache, invalidateCachePrefix } from '@/lib/use-client-cache';
import {
  buildPaymentAllocationPreview,
  getAmountToBringCurrent,
  getLoanPaymentSummary,
  getNextScheduledAmount,
  getOutstandingScheduledAmount,
} from './loan-payment.helpers';

const paymentMethods = [
  { label: 'Efectivo', icon: Banknote },
  { label: 'Transferencia', icon: Landmark },
  { label: 'Cheque', icon: ReceiptText },
  { label: 'Tarjeta', icon: CreditCard },
] as const;

const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};
const frequencyLabels: Record<string, string> = {
  DAILY: 'Diaria',
  WEEKLY: 'Semanal',
  BIWEEKLY: 'Quincenal',
  MONTHLY: 'Mensual',
  QUARTERLY: 'Trimestral',
};
const fmt = (value: number | string) => formatDop(value, { decimals: 2, space: true });
const fmtDate = (value: string | Date) =>
  (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)
    ? new Date(
        Number(value.slice(0, 4)),
        Number(value.slice(5, 7)) - 1,
        Number(value.slice(8, 10)),
        12,
      )
    : new Date(value)
  ).toLocaleDateString('es-DO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

function getApiErrorMessage(error: unknown): string {
  const data = (error as { response?: { data?: { message?: unknown; error?: unknown } } }).response
    ?.data;
  const message = data?.message ?? data?.error;
  if (Array.isArray(message)) return message.map(String).join(', ');
  return typeof message === 'string'
    ? message
    : 'No se pudo confirmar el cobro. Revisa los pagos recientes antes de intentarlo de nuevo.';
}

function getLoanStatusLabel(status: string) {
  if (status === 'ACTIVE') return 'Activo';
  if (status === 'OVERDUE') return 'Atrasado';
  if (status === 'PAID') return 'Pagado';
  if (status === 'RESTRUCTURED') return 'Reestructurado';
  if (status === 'WRITTEN_OFF') return 'Castigado';
  return status;
}

function LoanSearchResult({ loan, onSelect }: { loan: LoanListItem; onSelect: () => void }) {
  return (
    <button
      className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border-t border-border-soft px-4 py-3.5 text-left transition first:border-t-0 hover:bg-surface-subtle"
      onClick={onSelect}
      type="button"
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control-comfortable bg-primary-soft text-primary-accent">
          <UserRound className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-text-primary">
            {loan.client.firstName} {loan.client.lastName}
          </p>
          <p className="mt-0.5 truncate text-xs font-medium text-text-muted">
            Préstamo #{loan.loanNumber} · {loan.client.identification ?? 'Sin identificación'}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <div className="text-right">
          <p className="text-sm font-bold tabular-nums text-text-primary">{fmt(loan.balance)}</p>
          <p className="mt-0.5 text-xs font-bold uppercase tracking-[0.08em] text-text-secondary">
            {getLoanStatusLabel(loan.status)}
          </p>
        </div>
        <ChevronRight className="h-4 w-4 text-text-muted" />
      </div>
    </button>
  );
}

function Metric({
  label,
  value,
  tone = 'default',
}: {
  label: string;
  value: string;
  tone?: string;
}) {
  const valueTone =
    tone === 'green'
      ? 'text-primary-accent'
      : tone === 'orange'
        ? 'text-state-danger'
        : 'text-text-primary';
  return (
    <div className="border-l border-border-soft px-4 first:border-l-0 first:pl-0">
      <p className="text-xs font-bold uppercase tracking-[0.12em] text-text-muted">{label}</p>
      <p className={`mt-1.5 text-base font-bold tabular-nums ${valueTone}`}>{value}</p>
    </div>
  );
}

function FinancialDetail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-border-soft py-2.5 last:border-b-0">
      <dt className="text-xs font-medium text-text-muted">{label}</dt>
      <dd className="text-right text-xs font-bold tabular-nums text-text-primary">{value}</dd>
    </div>
  );
}

export function RegisterLoanPaymentPage() {
  const searchParams = useSearchParams();
  const initialLoanId = searchParams.get('loanId');
  const [query, setQuery] = useState('');
  const [searchError, setSearchError] = useState(false);
  const [searchAttempt, setSearchAttempt] = useState(0);
  const [results, setResults] = useState<LoanListItem[]>([]);
  const [searching, setSearching] = useState(true);
  const [loan, setLoan] = useState<LoanDetail | null>(null);
  const [loadingLoan, setLoadingLoan] = useState(Boolean(initialLoanId));
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(today);
  const [paymentMethod, setPaymentMethod] = useState<string>('Efectivo');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loanNeedsRefresh, setLoanNeedsRefresh] = useState(false);
  const paymentInFlight = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [createdPayment, setCreatedPayment] = useState<Payment | null>(null);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(
      () => {
        setSearching(true);
        setSearchError(false);
        getLoans(undefined, query.trim() || undefined, 12, 0, 'recent')
          .then((response) => {
            if (active)
              setResults(
                response.data.filter(
                  (item) => item.status === 'ACTIVE' || item.status === 'OVERDUE',
                ),
              );
          })
          .catch(() => {
            if (active) {
              setResults([]);
              setSearchError(true);
            }
          })
          .finally(() => {
            if (active) setSearching(false);
          });
      },
      query ? 250 : 0,
    );

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, searchAttempt]);

  useEffect(() => {
    if (!initialLoanId) return;
    let active = true;
    getLoan(initialLoanId)
      .then((selected) => {
        if (!active) return;
        setLoan(selected);
        setAmount(
          formatCurrencyInput(
            String(getAmountToBringCurrent(selected.schedule, today(), selected.lateFees ?? [])),
          ),
        );
      })
      .catch(() => {
        if (active) setError('No se pudo cargar el préstamo seleccionado.');
      })
      .finally(() => {
        if (active) setLoadingLoan(false);
      });
    return () => {
      active = false;
    };
  }, [initialLoanId]);

  async function selectLoan(id: string) {
    setLoadingLoan(true);
    setError(null);
    setCreatedPayment(null);
    setLoanNeedsRefresh(false);
    try {
      const selected = await getLoan(id);
      setLoan(selected);
      setAmount(
        formatCurrencyInput(
          String(getAmountToBringCurrent(selected.schedule, today(), selected.lateFees ?? [])),
        ),
      );
      setSubmitted(false);
    } catch {
      setError('No se pudo cargar el préstamo seleccionado.');
    } finally {
      setLoadingLoan(false);
    }
  }

  const amountNumber = parseCurrencyInput(amount);
  const nextScheduled = loan ? getNextScheduledAmount(loan.schedule) : 0;
  const amountToBringCurrent = loan
    ? getAmountToBringCurrent(loan.schedule, paymentDate || today(), loan.lateFees ?? [])
    : 0;
  const totalOutstanding = loan
    ? getOutstandingScheduledAmount(loan.schedule, loan.lateFees ?? [])
    : 0;
  const allocationPreview = useMemo(
    () =>
      loan
        ? buildPaymentAllocationPreview(
            loan.schedule,
            loan.payments,
            amountNumber,
            loan.lateFees ?? [],
          )
        : [],
    [amountNumber, loan],
  );
  const previewInterest = allocationPreview.reduce((sum, row) => sum + row.interest, 0);
  const previewPrincipal = allocationPreview.reduce((sum, row) => sum + row.principal, 0);
  const previewPenalty = allocationPreview.reduce((sum, row) => sum + row.penalty, 0);
  const previewApplied = allocationPreview.reduce((sum, row) => sum + row.applied, 0);
  const invalidAmount = submitted && amountNumber <= 0;
  const exceedsOutstanding = amountNumber > totalOutstanding && totalOutstanding > 0;
  const hasNoOutstanding = totalOutstanding <= 0;
  const allocationMismatch = amountNumber > 0 && Math.abs(previewApplied - amountNumber) > 0.005;
  const loanAcceptsPayments = loan?.status === 'ACTIVE' || loan?.status === 'OVERDUE';
  const canSubmit =
    !saving &&
    loanAcceptsPayments &&
    Boolean(paymentDate) &&
    amountNumber > 0 &&
    !exceedsOutstanding &&
    !hasNoOutstanding &&
    !allocationMismatch &&
    !loanNeedsRefresh;
  const loanSummary = useMemo(
    () =>
      loan
        ? getLoanPaymentSummary(
            loan.schedule,
            loan.payments,
            loan.lateFees ?? [],
            loan.principal,
            paymentDate || today(),
          )
        : null,
    [loan, paymentDate],
  );
  const nextSchedule = loan?.schedule.find((row) => row.status !== 'PAID');
  const lastPayment = loan?.payments[0];

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    setError(null);
    if (!loan || !canSubmit || paymentInFlight.current) return;

    paymentInFlight.current = true;
    setSaving(true);
    try {
      const payment = await createPayment({
        loanId: loan.id,
        clientId: loan.clientId,
        amount: amountNumber,
        paymentDate,
        paymentMethod,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      invalidateCachePrefix('loans:');
      invalidateCachePrefix('clients:');
      invalidateCache('dashboard');
      invalidateCache('portfolio');
      invalidateCache('monthlyCollections');
      invalidateCache('upcomingPayments');
      setCreatedPayment(payment);
      setAmount('');
      setReference('');
      setNotes('');
      setSubmitted(false);
      try {
        const refreshed = await getLoan(loan.id);
        setLoan(refreshed);
        setLoanNeedsRefresh(false);
        setAmount(
          formatCurrencyInput(
            String(
              getAmountToBringCurrent(refreshed.schedule, paymentDate, refreshed.lateFees ?? []),
            ),
          ),
        );
      } catch {
        setLoanNeedsRefresh(true);
        setError(
          'Cobro registrado. No se pudo actualizar el estado del préstamo; recarga la página antes de registrar otro.',
        );
      }
    } catch (paymentError) {
      setError(getApiErrorMessage(paymentError));
    } finally {
      paymentInFlight.current = false;
      setSaving(false);
    }
  }

  const latestPayments = loan?.payments.slice(0, 5) ?? [];
  const inputClass =
    'h-11 w-full rounded-control-comfortable border border-primary-border bg-card px-3.5 text-sm font-semibold text-text-primary outline-none transition focus:border-primary-accent focus:ring-2 focus:ring-primary-soft';

  return (
    <main className="min-h-screen w-full bg-page px-4 sm:px-6 pb-10 pt-2 font-sans tabular-nums text-text-primary">
      <div className="w-full min-w-0">
        <header className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <Link
              className="mb-2 inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.1em] text-primary-accent"
              href={loan ? `/prestamos/${loan.id}` : '/prestamos'}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Volver a préstamos
            </Link>
            <h1 className="text-2xl font-bold text-text-primary">Cobrar préstamo</h1>
            <p className="mt-1 text-sm font-medium text-text-muted">
              Selecciona una deuda, confirma la aplicación y registra el pago.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 self-start rounded-full border border-primary-border bg-card px-3 py-2 text-xs font-bold text-text-secondary shadow-card sm:self-auto">
            <Clock3 className="h-3.5 w-3.5 text-primary-accent" />
            {fmtDate(new Date())}
          </div>
        </header>

        <div className="space-y-4">
          {!initialLoanId ? (
            <aside className="overflow-hidden rounded-[20px] border border-border-soft bg-card shadow-card">
              <div className="border-b border-border-soft p-4">
                <label className="relative block">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
                  <input
                    aria-label="Buscar préstamos por cliente, cédula o número"
                    className="h-11 w-full rounded-control-comfortable border border-primary-border bg-surface-subtle pl-10 pr-10 text-sm font-semibold text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary-accent focus:bg-card"
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Cliente, cédula o # de préstamo"
                    value={query}
                  />
                  {query ? (
                    <button
                      aria-label="Limpiar búsqueda"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-text-muted hover:bg-surface-subtle"
                      onClick={() => setQuery('')}
                      type="button"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  ) : null}
                </label>
              </div>
              <div className="flex items-center justify-between bg-surface-subtle px-4 py-2.5">
                <p className="text-xs font-bold uppercase tracking-[0.12em] text-text-secondary">
                  Préstamos disponibles
                </p>
                <span className="text-xs font-bold tabular-nums text-primary-accent">
                  {results.length}
                </span>
              </div>
              <div className="max-h-64 min-h-24 overflow-y-auto">
                {searching ? (
                  <p className="px-4 py-8 text-center text-sm font-medium text-text-muted">
                    Buscando préstamos...
                  </p>
                ) : searchError ? (
                  <div role="alert" className="p-5 text-sm text-state-danger">
                    No se pudieron cargar los préstamos.{' '}
                    <button
                      type="button"
                      className="ml-2 underline"
                      onClick={() => setSearchAttempt((value) => value + 1)}
                    >
                      Reintentar
                    </button>
                  </div>
                ) : results.length ? (
                  results.map((item) => (
                    <LoanSearchResult
                      key={item.id}
                      loan={item}
                      onSelect={() => selectLoan(item.id)}
                    />
                  ))
                ) : (
                  <p className="px-5 py-10 text-center text-sm font-medium text-text-muted">
                    No encontramos préstamos pendientes con esa búsqueda.
                  </p>
                )}
              </div>
            </aside>
          ) : null}

          <section className="min-w-0">
            {loadingLoan ? (
              <div className="flex min-h-[560px] items-center justify-center rounded-[20px] border border-border-soft bg-card text-sm font-semibold text-text-muted shadow-card">
                Cargando información del préstamo...
              </div>
            ) : !loan ? (
              <div className="flex min-h-[560px] flex-col items-center justify-center rounded-[20px] border border-dashed border-border-soft bg-card px-6 text-center shadow-card">
                <span className="flex h-14 w-14 items-center justify-center rounded-[20px] bg-primary-soft text-primary-accent">
                  <WalletCards className="h-6 w-6" />
                </span>
                <h2 className="mt-4 text-lg font-bold text-text-primary">Selecciona un préstamo</h2>
                <p className="mt-1 max-w-sm text-sm font-medium text-text-muted">
                  Verás aquí la cuota pendiente, el desglose del pago y el historial reciente.
                </p>
                {error ? (
                  <p role="alert" className="mt-3 text-sm font-semibold text-state-danger">
                    {error}
                    <button
                      type="button"
                      className="ml-3 underline"
                      onClick={() => {
                        if (initialLoanId) void selectLoan(initialLoanId);
                        else setSearchAttempt((value) => value + 1);
                      }}
                    >
                      Reintentar
                    </button>
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="space-y-4">
                <section className="overflow-hidden rounded-[20px] border border-border-soft bg-card shadow-card">
                  <div className="flex flex-col justify-between gap-4 bg-surface-subtle px-6 py-5 lg:flex-row lg:items-center">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[20px] bg-primary-soft text-primary-accent">
                        <UserRound className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="truncate text-lg font-bold tracking-[-0.02em] text-text-primary">
                          {loan.client.firstName} {loan.client.lastName}
                        </h2>
                        <p className="mt-0.5 text-xs font-semibold text-text-muted">
                          Préstamo #{loan.loanNumber} · {loan.product.name} ·{' '}
                          {frequencyLabels[loan.paymentFreq] ?? loan.paymentFreq}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary-accent">
                        {loan.interestType === 'INDEFINITE' ? 'Indefinido' : `${loan.term} cuotas`}
                      </span>
                      <Link
                        className="text-xs font-bold text-primary-accent underline-offset-4 hover:underline"
                        href={`/prestamos/${loan.id}`}
                      >
                        Ver detalle
                      </Link>
                    </div>
                  </div>
                  <div className="grid gap-5 border-t border-border-soft px-6 py-5 sm:grid-cols-2 xl:grid-cols-[1.25fr_1fr_1fr_1fr]">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-[0.14em] text-text-muted">
                        Saldo de cuotas y mora
                      </p>
                      <p className="mt-1.5 text-2xl font-bold tracking-[-0.03em] tabular-nums text-text-primary">
                        {fmt(totalOutstanding)}
                      </p>
                      <p className="mt-1 text-xs font-medium text-text-muted">
                        Máximo para registrar un cobro de cuotas
                      </p>
                    </div>
                    <Metric
                      label="Capital pendiente"
                      value={fmt(loanSummary?.capitalOutstanding ?? loan.principal)}
                    />
                    <Metric
                      label="Interés pendiente"
                      tone="orange"
                      value={fmt(loanSummary?.interestOutstanding ?? 0)}
                    />
                    <Metric label="Cuota actual" tone="green" value={fmt(nextScheduled)} />
                  </div>
                </section>

                <nav
                  aria-label="Acciones del préstamo"
                  className="grid gap-3 rounded-[20px] border border-border-soft bg-card p-4 shadow-card sm:grid-cols-2 xl:grid-cols-5"
                >
                  <a
                    className="inline-flex h-12 items-center justify-center gap-2 rounded-control-comfortable bg-primary-accent px-4 text-sm font-bold text-white transition hover:-translate-y-0.5 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-accent disabled:cursor-not-allowed disabled:opacity-50"
                    href="#loan-payment-form"
                  >
                    <HandCoins className="h-4 w-4" /> Ir al cobro
                  </a>
                  <Link
                    className="inline-flex h-12 items-center justify-center gap-2 rounded-control-comfortable bg-primary px-4 text-sm font-bold text-text-inverse transition hover:-translate-y-0.5 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-accent"
                    href={`/prestamos/${loan.id}?agreement=1`}
                  >
                    <Handshake className="h-4 w-4" /> Acuerdo de pago
                  </Link>
                  <Link
                    className="inline-flex h-12 items-center justify-center gap-2 rounded-control-comfortable bg-surface-subtle px-4 text-sm font-bold text-text-primary transition hover:bg-primary-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-accent"
                    href={`/prestamos/${loan.id}#saldo-anticipado`}
                  >
                    <CheckCircle2 className="h-4 w-4" /> Saldar anticipadamente
                  </Link>
                  <Link
                    className="inline-flex h-12 items-center justify-center gap-2 rounded-control-comfortable bg-surface-subtle px-4 text-sm font-bold text-text-primary transition hover:bg-primary-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-accent"
                    href={`/prestamos/${loan.id}#calendario-cuotas`}
                  >
                    <ListChecks className="h-4 w-4" /> Ver cuotas
                  </Link>
                  <a
                    className="inline-flex h-12 items-center justify-center gap-2 rounded-control-comfortable border border-primary-border bg-card px-4 text-sm font-bold text-text-primary transition hover:bg-surface-muted-ui focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-accent sm:col-span-2 xl:col-span-1"
                    href="#recibos-pagos-cobro"
                  >
                    <ReceiptText className="h-4 w-4" /> Ver recibos
                  </a>
                </nav>

                <div className="grid min-w-0 gap-4 xl:grid-cols-12">
                  <form
                    className="min-w-0 xl:col-span-8 scroll-mt-5 overflow-hidden rounded-[20px] border border-border-soft bg-card shadow-card"
                    id="loan-payment-form"
                    onSubmit={handleSubmit}
                  >
                    <div className="border-b border-border-soft px-5 py-4">
                      <div className="flex items-center gap-2">
                        <CircleDollarSign className="h-5 w-5 text-primary-accent" />
                        <h2 className="text-base font-bold text-text-primary">Datos del cobro</h2>
                      </div>
                    </div>
                    <div className="space-y-5 p-5">
                      <div>
                        <div className="mb-2 flex items-center justify-between gap-3">
                          <label
                            className="text-xs font-bold uppercase tracking-[0.08em] text-text-secondary"
                            htmlFor="loan-payment-amount"
                          >
                            Monto recibido
                          </label>
                          <button
                            className="text-xs font-bold text-primary-accent hover:underline"
                            onClick={() =>
                              setAmount(formatCurrencyInput(String(amountToBringCurrent)))
                            }
                            type="button"
                            disabled={amountToBringCurrent <= 0}
                          >
                            Usar monto para ponerse al día
                          </button>
                        </div>
                        <div className="mb-3 flex flex-wrap gap-2" aria-label="Montos rápidos">
                          {[
                            ['Al día', amountToBringCurrent],
                            ['Próxima cuota', nextScheduled],
                            ['Saldar total', totalOutstanding],
                          ].map(([label, value]) => (
                            <button
                              key={String(label)}
                              type="button"
                              disabled={Number(value) <= 0}
                              onClick={() => setAmount(formatCurrencyInput(String(value)))}
                              className="rounded-full border border-border-soft bg-surface-subtle px-3 py-2 text-xs font-semibold text-text-primary hover:bg-primary-soft disabled:opacity-50"
                            >
                              {label}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => {
                              setAmount('');
                              document.getElementById('loan-payment-amount')?.focus();
                            }}
                            className="rounded-full border border-border-soft px-3 py-2 text-xs font-semibold text-text-secondary"
                          >
                            Monto personalizado
                          </button>
                        </div>
                        <div className="relative">
                          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm font-bold text-text-secondary">
                            RD$
                          </span>
                          <input
                            autoFocus
                            className={`h-14 w-full rounded-control-comfortable border bg-card pl-16 pr-4 text-2xl font-bold tabular-nums text-text-primary outline-none transition focus:ring-2 focus:ring-primary-soft ${
                              invalidAmount || exceedsOutstanding
                                ? 'border-state-danger focus:border-state-danger'
                                : 'border-border-soft focus:border-primary-accent'
                            }`}
                            id="loan-payment-amount"
                            inputMode="decimal"
                            onChange={(event) => setAmount(formatCurrencyInput(event.target.value))}
                            placeholder="0.00"
                            value={amount}
                            aria-invalid={invalidAmount || exceedsOutstanding || allocationMismatch}
                            aria-describedby="loan-payment-amount-help"
                          />
                        </div>
                        <p
                          id="loan-payment-amount-help"
                          className="mt-2 text-xs font-medium text-text-muted"
                        >
                          Puedes cobrar una cuota completa o registrar un abono parcial. Disponible:{' '}
                          {fmt(totalOutstanding)}.
                        </p>
                        {invalidAmount ? (
                          <p className="mt-2 text-xs font-semibold text-state-danger">
                            Ingresa un monto mayor que cero.
                          </p>
                        ) : null}
                        {exceedsOutstanding ? (
                          <p className="mt-2 text-xs font-semibold text-state-danger">
                            El monto supera la deuda programada de {fmt(totalOutstanding)}.
                          </p>
                        ) : null}
                        {hasNoOutstanding ? (
                          <p className="mt-2 text-xs font-semibold text-state-danger">
                            Este préstamo no tiene cuotas pendientes para cobrar.
                          </p>
                        ) : null}
                        {!loanAcceptsPayments ? (
                          <p className="mt-2 text-xs font-semibold text-state-danger">
                            Este préstamo no está abierto para cobros.
                          </p>
                        ) : null}
                        {allocationMismatch && !exceedsOutstanding ? (
                          <p className="mt-2 text-xs font-semibold text-state-danger">
                            No se puede aplicar todo el monto con los datos actuales. Actualiza el
                            préstamo antes de cobrar.
                          </p>
                        ) : null}
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <label>
                          <span className="mb-2 block text-xs font-bold uppercase tracking-[0.08em] text-text-secondary">
                            Fecha del pago
                          </span>
                          <DatePickerInput
                            className={inputClass}
                            id="loan-payment-date"
                            invalid={submitted && !paymentDate}
                            onChange={setPaymentDate}
                            value={paymentDate}
                          />
                        </label>
                        <label>
                          <span className="mb-2 block text-xs font-bold uppercase tracking-[0.08em] text-text-secondary">
                            Referencia
                          </span>
                          <input
                            className={inputClass}
                            name="reference"
                            onChange={(event) => setReference(event.target.value)}
                            placeholder="Opcional"
                            value={reference}
                          />
                        </label>
                      </div>

                      <fieldset>
                        <legend className="mb-2 text-xs font-bold uppercase tracking-[0.08em] text-text-secondary">
                          Método de pago
                        </legend>
                        <div className="grid gap-2 sm:grid-cols-4">
                          {paymentMethods.map(({ label, icon: Icon }) => (
                            <label
                              className={`flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-control-comfortable border px-2 text-xs font-bold transition focus-within:ring-2 focus-within:ring-primary-accent ${
                                paymentMethod === label
                                  ? 'border-primary-accent bg-primary-soft text-primary-accent'
                                  : 'border-primary-border bg-card text-text-secondary hover:bg-surface-subtle'
                              }`}
                              key={label}
                            >
                              <input
                                className="sr-only"
                                type="radio"
                                name="paymentMethod"
                                value={label}
                                checked={paymentMethod === label}
                                onChange={() => setPaymentMethod(label)}
                              />
                              <Icon className="h-4 w-4" />
                              <span>{label}</span>
                            </label>
                          ))}
                        </div>
                      </fieldset>

                      <label>
                        <span className="mb-2 block text-xs font-bold uppercase tracking-[0.08em] text-text-secondary">
                          Notas
                        </span>
                        <textarea
                          className="h-20 w-full resize-none rounded-control-comfortable border border-primary-border bg-card px-3.5 py-3 text-sm font-medium text-text-primary outline-none transition focus:border-primary-accent focus:ring-2 focus:ring-primary-soft"
                          onChange={(event) => setNotes(event.target.value)}
                          placeholder="Observaciones opcionales del cobro"
                          value={notes}
                        />
                      </label>

                      {amountNumber > 0 && !allocationMismatch ? (
                        <div className="rounded-control-comfortable border border-primary-border bg-surface-subtle p-4">
                          <p className="text-xs font-bold uppercase tracking-[0.08em] text-text-secondary">
                            Resumen antes de registrar
                          </p>
                          <div className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                            <div>
                              <span className="block text-text-muted">Interés</span>
                              <strong className="tabular-nums text-text-primary">
                                {fmt(previewInterest)}
                              </strong>
                            </div>
                            <div>
                              <span className="block text-text-muted">Capital</span>
                              <strong className="tabular-nums text-text-primary">
                                {fmt(previewPrincipal)}
                              </strong>
                            </div>
                            <div>
                              <span className="block text-text-muted">Mora</span>
                              <strong className="tabular-nums text-text-primary">
                                {fmt(previewPenalty)}
                              </strong>
                            </div>
                            <div>
                              <span className="block text-text-muted">Total</span>
                              <strong className="tabular-nums text-primary-accent">
                                {fmt(previewApplied)}
                              </strong>
                            </div>
                          </div>
                        </div>
                      ) : null}

                      {error ? (
                        <div
                          role="alert"
                          className="rounded-control-comfortable border border-state-danger-bg bg-state-danger-bg px-4 py-3 text-sm font-semibold text-state-danger"
                        >
                          {error}
                        </div>
                      ) : null}
                    </div>
                  </form>

                  <aside className="min-w-0 space-y-4 xl:col-span-4">
                    <section
                      aria-label="Vista previa del recibo"
                      aria-live="polite"
                      className="iwm-cash-card-gradient rounded-[20px] border border-border-soft p-5 text-[#111315] shadow-card xl:sticky xl:top-4 z-10"
                    >
                      <p className="text-xs font-semibold uppercase tracking-wider">
                        Recibo · Vista previa
                      </p>
                      <h2 className="mt-4 text-sm font-medium">Monto recibido</h2>
                      <p className="mt-2 break-words text-3xl font-bold tracking-tight">
                        {fmt(amountNumber)}
                      </p>
                      <dl className="mt-5 divide-y divide-black/10 text-sm">
                        {[
                          ['Mora', previewPenalty],
                          ['Interés', previewInterest],
                          ['Capital', previewPrincipal],
                          [
                            'Nuevo balance proyectado',
                            Math.max(0, totalOutstanding - previewApplied),
                          ],
                        ].map(([label, value]) => (
                          <div
                            key={String(label)}
                            className="flex flex-wrap justify-between gap-2 py-3"
                          >
                            <dt>{label}</dt>
                            <dd className="font-bold">{fmt(Number(value))}</dd>
                          </div>
                        ))}
                      </dl>
                      {allocationMismatch || exceedsOutstanding ? (
                        <p
                          role="status"
                          className="mt-3 rounded-xl bg-white/70 p-3 text-sm font-semibold"
                        >
                          Revisa el monto: no puede aplicarse a la deuda actual.
                        </p>
                      ) : (
                        <p className="mt-3 text-xs">
                          La mora final se confirma al guardar el cobro.
                        </p>
                      )}
                      <button
                        form="loan-payment-form"
                        type="submit"
                        disabled={!canSubmit}
                        className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#111315] px-4 text-sm font-bold text-white hover:bg-[#23272D] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {saving ? 'Registrando cobro…' : 'Confirmar cobro'}
                      </button>
                    </section>
                    <section className="overflow-hidden rounded-[20px] border border-border-soft bg-card shadow-card">
                      <div className="flex items-center justify-between gap-3 border-b border-border-soft px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <WalletCards className="h-4 w-4 text-primary-accent" />
                          <h2 className="text-sm font-bold text-text-primary">
                            Estado del préstamo
                          </h2>
                        </div>
                        <span className="text-xs font-bold text-primary-accent">
                          {loanSummary?.paidInstallments ?? 0}/{loan.term} cuotas pagadas
                        </span>
                      </div>
                      <dl className="grid px-4 sm:grid-cols-2 sm:gap-x-5 lg:grid-cols-1 lg:gap-x-0 xl:grid-cols-2 xl:gap-x-5">
                        <FinancialDetail label="Capital original" value={fmt(loan.principal)} />
                        <FinancialDetail
                          label="Capital pagado"
                          value={fmt(loanSummary?.capitalPaid ?? 0)}
                        />
                        <FinancialDetail
                          label="Interés pagado"
                          value={fmt(loanSummary?.interestPaid ?? 0)}
                        />
                        <FinancialDetail
                          label="Mora pendiente"
                          value={fmt(loanSummary?.feesOutstanding ?? 0)}
                        />
                        <FinancialDetail
                          label="Pagos vencidos"
                          value={`${fmt(loanSummary?.overdueAmount ?? 0)} · ${loanSummary?.overdueInstallments ?? 0} cuotas`}
                        />
                        <FinancialDetail
                          label="Total pagado"
                          value={fmt(loanSummary?.totalPaid ?? 0)}
                        />
                        <FinancialDetail label="Fecha de entrega" value={fmtDate(loan.startDate)} />
                        <FinancialDetail
                          label="Próximo vencimiento"
                          value={nextSchedule ? fmtDate(nextSchedule.dueDate) : 'Sin pendiente'}
                        />
                        <FinancialDetail
                          label="Último pago"
                          value={lastPayment ? fmt(lastPayment.amount) : 'Sin pagos'}
                        />
                        <FinancialDetail
                          label="Fecha último pago"
                          value={lastPayment ? fmtDate(lastPayment.paymentDate) : '—'}
                        />
                        <FinancialDetail
                          label="Tipo de préstamo"
                          value={getLoanTypeLabel(loan.interestType, loan.interestRate)}
                        />
                        <FinancialDetail
                          label="Tasa"
                          value={`${loan.interestRate}% · ${frequencyLabels[loan.paymentFreq] ?? loan.paymentFreq}`}
                        />
                      </dl>
                    </section>

                    <section className="overflow-hidden rounded-[20px] border border-border-soft bg-card shadow-card">
                      <div className="flex items-center gap-2 border-b border-border-soft px-4 py-3.5">
                        <FileText className="h-4 w-4 text-primary-accent" />
                        <h2 className="text-sm font-bold text-text-primary">Aplicación del pago</h2>
                      </div>
                      {allocationPreview.length ? (
                        <div>
                          {loan.lateFeeEnabled ? (
                            <p className="border-b border-border-soft px-4 py-2 text-xs text-text-muted">
                              Vista previa con la mora registrada. El importe final se confirma al
                              guardar.
                            </p>
                          ) : null}
                          {allocationPreview.map((row) => (
                            <div
                              className="border-b border-border-soft p-4 last:border-b-0"
                              key={row.scheduleId}
                            >
                              <div className="flex items-center justify-between gap-3">
                                <p className="text-xs font-bold text-text-secondary">
                                  Cuota #
                                  {loan.schedule.findIndex((item) => item.id === row.scheduleId) +
                                    1}
                                </p>
                                <p className="text-xs font-semibold text-text-muted">
                                  {fmtDate(row.dueDate)}
                                </p>
                              </div>
                              <div className="mt-2 grid grid-cols-2 gap-2 text-right tabular-nums sm:grid-cols-4">
                                <div className="text-left">
                                  <p className="text-xs font-bold uppercase text-text-muted">
                                    Aplicado
                                  </p>
                                  <p className="mt-1 text-xs font-bold text-text-primary">
                                    {fmt(row.applied)}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-xs font-bold uppercase text-text-muted">
                                    Interés
                                  </p>
                                  <p className="mt-1 text-xs font-bold text-state-danger">
                                    {fmt(row.interest)}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-xs font-bold uppercase text-text-muted">
                                    Capital
                                  </p>
                                  <p className="mt-1 text-xs font-bold text-primary-accent">
                                    {fmt(row.principal)}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-xs font-bold uppercase text-text-muted">
                                    Mora
                                  </p>
                                  <p className="mt-1 text-xs font-bold text-state-danger">
                                    {fmt(row.penalty)}
                                  </p>
                                </div>
                              </div>
                            </div>
                          ))}
                          <div className="grid grid-cols-2 gap-3 bg-surface-subtle px-4 py-3 text-xs font-bold tabular-nums sm:grid-cols-4">
                            <span className="text-state-danger">
                              Interés: {fmt(previewInterest)}
                            </span>
                            <span className="text-primary-accent">
                              Capital: {fmt(previewPrincipal)}
                            </span>
                            <span className="text-state-danger">Mora: {fmt(previewPenalty)}</span>
                            <span className="text-right text-text-primary">
                              Total: {fmt(previewApplied)}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <p className="px-4 py-8 text-center text-sm font-medium text-text-muted">
                          Ingresa un monto para ver cómo se aplicará.
                        </p>
                      )}
                    </section>

                    {createdPayment ? (
                      <section className="rounded-[20px] border border-primary-border bg-primary-soft p-4 shadow-card">
                        <div className="flex items-start gap-3" role="status">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-accent text-white">
                            <CheckCircle2 className="h-4 w-4" />
                          </span>
                          <div>
                            <p className="text-sm font-bold text-primary-accent">
                              Cobro registrado
                            </p>
                            <p className="mt-1 text-xl font-bold tabular-nums text-text-primary">
                              {fmt(createdPayment.amount)}
                            </p>
                            <p className="mt-1 text-xs font-semibold text-text-secondary">
                              Operación {createdPayment.id.slice(0, 8).toUpperCase()}
                            </p>
                          </div>
                        </div>
                      </section>
                    ) : null}

                    <section
                      className="scroll-mt-5 overflow-hidden rounded-[20px] border border-border-soft bg-card shadow-card"
                      id="recibos-pagos-cobro"
                    >
                      <div className="flex items-center gap-2 border-b border-border-soft px-4 py-3.5">
                        <ReceiptText className="h-4 w-4 text-primary-accent" />
                        <h2 className="text-sm font-bold text-text-primary">Pagos recientes</h2>
                      </div>
                      {latestPayments.length ? (
                        latestPayments.map((payment) => (
                          <div
                            className="flex items-center justify-between gap-3 border-t border-border-soft px-4 py-3 first:border-t-0"
                            key={payment.id}
                          >
                            <div>
                              <p className="text-xs font-bold text-text-primary">
                                {fmtDate(payment.paymentDate)}
                              </p>
                              <p className="mt-0.5 text-xs font-medium text-text-muted">
                                {payment.paymentMethod ?? 'Sin método'}
                              </p>
                            </div>
                            <p className="text-sm font-bold tabular-nums text-primary-accent">
                              {fmt(payment.amount)}
                            </p>
                          </div>
                        ))
                      ) : (
                        <p className="px-4 py-7 text-center text-sm font-medium text-text-muted">
                          Todavía no hay pagos registrados.
                        </p>
                      )}
                    </section>
                  </aside>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
