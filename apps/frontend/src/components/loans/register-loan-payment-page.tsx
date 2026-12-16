'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  ArrowLeft,
  Banknote,
  CheckCircle2,
  ChevronRight,
  CircleDollarSign,
  CreditCard,
  FileText,
  HandCoins,
  Handshake,
  Landmark,
  ListChecks,
  Pencil,
  ReceiptText,
  Search,
  X,
} from 'lucide-react';
import type { LoanPayoffQuote, PaymentApplicationMode } from '@inversiones/shared';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { findRecentPayment } from '@/lib/recent-payment-guard';
import { RecentPaymentBanner, RecentPaymentConfirmModal } from '@/components/ui/recent-payment-guard-ui';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { polymetInputClass, polymetTextareaClass } from '@/components/ui/polymet-form-primitives';
import {
  getLoan,
  getLoans,
  getPayoffQuote,
  type LoanDetail,
  type LoanDetailPayment,
  type LoanListItem,
} from '@/lib/api/loans';
import { formatLoanCode, formatLoanPaymentReceiptCode, getLoanPaymentSequence } from '@/lib/codes';
import { createPayment, type Payment } from '@/lib/api/payments';
import { formatCurrencyInput, formatDop, parseCurrencyInput } from '@/lib/currency';
import { getLoanTypeLabel } from '@/lib/loan-type';
import { invalidateCache, invalidateCachePrefix } from '@/lib/use-client-cache';
import { EditPaymentReceiptModal } from './edit-payment-receipt-modal';
import { LoanPaymentReceiptModal } from './loan-payment-receipt-modal';
import {
  buildPaymentAllocationPreview,
  computeReducedInstallmentPreview,
  getAmountToBringCurrent,
  getLoanPaymentSummary,
  getNextScheduledAmount,
  getOutstandingScheduledAmount,
} from './loan-payment.helpers';

const paymentMethods = [
  { label: 'Efectivo', icon: Banknote },
  { label: 'Depósito bancario', icon: Landmark },
  { label: 'Tarjeta de crédito', icon: CreditCard },
  { label: 'Cheque', icon: ReceiptText },
  { label: 'Otro', icon: CircleDollarSign },
] as const;
const applicationModes = [
  { value: 'AUTOMATIC', label: 'Automático', description: 'Dejar que el sistema elija' },
  {
    value: 'INSTALLMENT',
    label: 'Cuota de capital e interés',
    description: 'Aplicar a cuota regular',
  },
  {
    value: 'REDUCE_INSTALLMENT',
    label: 'Reducir monto de cuotas',
    description: 'Abono distributivo al capital',
  },
] as const;
const frequencyLabels: Record<string, string> = {
  DAILY: 'Diaria',
  WEEKLY: 'Semanal',
  BIWEEKLY: 'Quincenal',
  MONTHLY: 'Mensual',
  QUARTERLY: 'Trimestral',
};
const canvasClass =
  'min-h-screen w-full bg-page px-4 pb-10 pt-2 font-sans text-text-primary tabular-nums sm:px-6 xl:px-8';
const pillClass =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50';
const outlineClass = `${pillClass} border border-border-soft bg-card text-text-secondary hover:bg-surface-subtle`;
const glassClass = `${pillClass} bg-white/15 text-white hover:bg-white/25 focus-visible:outline-white`;
const fmt = (value: number | string) => formatDop(value, { decimals: 2, space: true });
const moneyInput = (value: number) => formatCurrencyInput(value.toFixed(2));
const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};
const fmtDate = (value: string) =>
  new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString('es-DO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
const cents = (value: number) => Math.round(value * 100);
const collectible = (status: string) => ['PENDING', 'PARTIAL', 'OVERDUE'].includes(status);
const pendingLoanDebt = (loan: LoanDetail) =>
  getOutstandingScheduledAmount(loan.schedule) +
  getLoanPaymentSummary(
    loan.schedule,
    loan.payments,
    loan.lateFees ?? [],
    Number(loan.principal),
    today(),
  ).feesOutstanding;

function getApiErrorMessage(error: unknown): string {
  const data = (error as { response?: { data?: { message?: unknown; error?: unknown } } })?.response
    ?.data;
  const message = data?.message ?? data?.error;
  return Array.isArray(message)
    ? message.map(String).join(', ')
    : typeof message === 'string'
      ? message
      : 'No se pudo confirmar el cobro. Revisa los recibos antes de intentarlo de nuevo.';
}

function collectionStatus(loan: LoanListItem) {
  if (loan.collectionStatus === 'EXPIRED')
    return { label: 'Vencido', className: 'bg-state-danger-bg text-state-danger' };
  if (loan.collectionStatus === 'LATE' || loan.status === 'OVERDUE')
    return { label: 'Atrasado', className: 'bg-state-warning-bg text-state-warning' };
  if (loan.status === 'PAID')
    return { label: 'Pagado', className: 'bg-state-success-bg text-state-success' };
  return { label: 'Al día', className: 'bg-state-success-bg text-state-success' };
}

function invalidatePaymentCaches() {
  invalidateCachePrefix('loans:');
  invalidateCachePrefix('loan:');
  invalidateCachePrefix('clients:');
  invalidateCachePrefix('client:');
  invalidateCachePrefix('cash:');
  invalidateCachePrefix('cash-week:');
  invalidateCachePrefix('dashboard-cash-');
  for (const key of ['dashboard', 'portfolio', 'monthlyCollections', 'upcomingPayments'])
    invalidateCache(key);
}

function asReceipt(payment: Payment): LoanDetailPayment {
  return {
    ...payment,
    paymentMethod: payment.paymentMethod ?? null,
    reference: payment.reference ?? null,
    notes: payment.notes ?? null,
  };
}

function HeroGlows() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <span className="absolute -right-12 -top-24 h-72 w-72 rounded-full bg-white/10" />
      <span className="absolute bottom-0 right-1/3 h-36 w-36 translate-y-1/2 rounded-full bg-white/8" />
    </div>
  );
}

function LoadingSkeleton() {
  return (
    <div role="status" aria-label="Cargando préstamo" className="animate-pulse space-y-6">
      <span className="sr-only">Cargando información del préstamo…</span>
      <div className="h-64 rounded-panel bg-surface-muted-ui" />
      <div className="grid gap-6 xl:grid-cols-2">
        <div className="h-96 rounded-panel bg-card shadow-card" />
        <div className="h-96 rounded-panel bg-card shadow-card" />
      </div>
    </div>
  );
}

function AmountField({
  id,
  label,
  value,
  onChange,
  readOnly = false,
}: {
  id: string;
  label: string;
  value: string;
  onChange?: (value: string) => void;
  readOnly?: boolean;
}) {
  return (
    <label htmlFor={id} className="block space-y-2 text-[13px] font-semibold">
      <span>{label}</span>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        className={`${polymetInputClass} tabular-nums`}
        value={value}
        readOnly={readOnly}
        onChange={(event) => onChange?.(formatCurrencyInput(event.target.value))}
      />
    </label>
  );
}

export function RegisterLoanPaymentPage() {
  const searchParams = useSearchParams();
  const initialLoanId = searchParams.get('loanId');
  return <PaymentSelection key={initialLoanId ?? 'selector'} initialLoanId={initialLoanId} />;
}

function PaymentSelection({ initialLoanId }: { initialLoanId: string | null }) {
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
                  aria-label="Buscar préstamo por cliente, cédula o número"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Nombre, cédula o número de préstamo"
                  className="h-12 w-full rounded-full border border-white/25 bg-white/15 pl-12 pr-4 text-sm text-white outline-none placeholder:text-white/75 focus:ring-2 focus:ring-white/50"
                />
              </label>
            </div>
          </header>
          <section
            className="overflow-hidden rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5"
            aria-label="Selector de préstamo"
          >
            <h2 className="flex items-center gap-3 p-6 text-[15px] font-bold">
              <span className="flex size-10 items-center justify-center rounded-full bg-primary text-text-inverse">
                <Search className="size-5" />
              </span>
              Préstamos disponibles
            </h2>
            {!search || search.query !== query ? (
              <div role="status" aria-label="Buscando préstamos" className="space-y-3 p-6">
                {[0, 1, 2].map((row) => (
                  <div key={row} className="h-16 animate-pulse rounded-2xl bg-surface-subtle" />
                ))}
              </div>
            ) : search.error ? (
              <div role="alert" className="p-6 text-state-danger">
                {search.error}{' '}
                <button type="button" className={outlineClass} onClick={retrySearch}>
                  Reintentar
                </button>
              </div>
            ) : search.loans.length === 0 ? (
              <p className="p-8 text-center text-sm text-text-muted">
                No encontramos préstamos activos con esa búsqueda.
              </p>
            ) : (
              search.loans.map((item, index) => {
                const status = collectionStatus(item);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className="flex w-full items-center gap-3 border-t border-border-soft p-4 text-left transition hover:bg-surface-subtle focus-visible:outline-primary sm:px-6"
                  >
                    <span
                      className={`flex size-11 shrink-0 items-center justify-center rounded-full font-bold ${['bg-primary-soft text-primary', 'bg-violet-500/12 text-violet-700 dark:text-violet-300', 'bg-amber-400/15 text-amber-800 dark:text-amber-200'][index % 3]}`}
                    >
                      {item.client.firstName.slice(0, 1)}
                      {item.client.lastName.slice(0, 1)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold">
                        {item.client.firstName} {item.client.lastName}
                      </p>
                      <p className="text-xs text-text-muted">
                        #{formatLoanCode(item.loanNumber)} · {item.client.identification ?? 'Sin cédula'}
                      </p>
                    </div>
                    <div className="space-y-1 text-right">
                      <ScaledMoney
                        value={Number(item.balance)}
                        decimals={2}
                        className="text-sm font-bold"
                      />
                      <div>
                        <span
                          className={`rounded-full px-2 py-1 text-[11px] font-semibold ${status.className}`}
                        >
                          {status.label}
                        </span>
                      </div>
                    </div>
                    <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-text-muted" />
                  </button>
                );
              })
            )}
          </section>
        </div>
      )}
    </main>
  );
}

function LoanLoader({ id, onChangeLoan }: { id: string; onChangeLoan: () => void }) {
  const [result, setResult] = useState<{ loan?: LoanDetail; error?: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    getLoan(id)
      .then((loan) => {
        if (active) setResult({ loan });
      })
      .catch(() => {
        if (active) setResult({ error: 'No se pudo cargar el préstamo seleccionado.' });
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
  return <LoanPaymentWorkbench initialLoan={result.loan} onChangeLoan={onChangeLoan} />;
}

function LoanPaymentWorkbench({
  initialLoan,
  onChangeLoan,
}: {
  initialLoan: LoanDetail;
  onChangeLoan: () => void;
}) {
  const [loan, setLoan] = useState(initialLoan);
  const [amount, setAmount] = useState(() => moneyInput(pendingLoanDebt(initialLoan)));
  const [applicationMode, setApplicationMode] = useState<PaymentApplicationMode>('AUTOMATIC');
  const [interestAmount, setInterestAmount] = useState('');
  const [principalAmount, setPrincipalAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<string>('Efectivo');
  const [paymentDate, setPaymentDate] = useState(today);
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [moraEditing, setMoraEditing] = useState(false);
  const [lateFeeOverride, setLateFeeOverride] = useState<number | null>(null);
  const [moraInput, setMoraInput] = useState(() =>
    moneyInput(
      getLoanPaymentSummary(
        initialLoan.schedule,
        initialLoan.payments,
        initialLoan.lateFees ?? [],
        Number(initialLoan.principal),
        today(),
      ).feesOutstanding,
    ),
  );
  const [quoteResult, setQuoteResult] = useState<{
    loan: LoanDetail;
    date: string;
    quote?: LoanPayoffQuote;
    error?: string;
  } | null>(null);
  const [settling, setSettling] = useState(false);
  const [quoting, setQuoting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDuplicateOpen, setConfirmDuplicateOpen] = useState(false);
  const recentPayment = useMemo(
    () => findRecentPayment(loan.payments, { targetDate: paymentDate }),
    [loan.payments, paymentDate],
  );
  const [refreshRequired, setRefreshRequired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [modal, setModal] = useState<'schedule' | 'receipts' | null>(null);
  const [receiptPayment, setReceiptPayment] = useState<LoanDetailPayment | null>(null);
  const [editingPayment, setEditingPayment] = useState<LoanDetailPayment | null>(null);
  const inFlight = useRef(false);
  const quoteInFlight = useRef(false);
  const dialogOpener = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!paymentDate) return;
    let active = true;
    getPayoffQuote(loan.id, paymentDate)
      .then((quote) => {
        if (active) setQuoteResult({ loan, date: paymentDate, quote });
      })
      .catch(() => {
        if (active)
          setQuoteResult({
            loan,
            date: paymentDate,
            error: 'No se pudo cargar la cotización de saldo.',
          });
      });
    return () => {
      active = false;
    };
  }, [loan, paymentDate]);

  const summary = getLoanPaymentSummary(
    loan.schedule,
    loan.payments,
    loan.lateFees ?? [],
    Number(loan.principal),
    paymentDate || today(),
  );
  const originalMora = summary.feesOutstanding;
  const effectiveMora = lateFeeOverride ?? originalMora;
  const outstandingWithoutFees = getOutstandingScheduledAmount(loan.schedule);
  const totalPendingDebt = (cents(outstandingWithoutFees) + cents(effectiveMora)) / 100;
  const nextScheduled = getNextScheduledAmount(loan.schedule);
  const remainingSchedule = [...loan.schedule]
    .filter((row) => collectible(row.status))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const quoteState =
    quoteResult?.loan === loan && quoteResult.date === paymentDate ? quoteResult : null;
  const payoffQuote = quoteState?.quote;
  const reducing = applicationMode === 'REDUCE_INSTALLMENT';
  const interestNumber = parseCurrencyInput(interestAmount);
  const principalNumber = parseCurrencyInput(principalAmount);
  const reducedPreview = computeReducedInstallmentPreview({
    capitalOutstanding: summary.capitalOutstanding,
    interestOutstanding: summary.interestOutstanding,
    remainingInstallments: remainingSchedule.length,
    capitalToApply: principalNumber,
    interestToApply: interestNumber,
    moraToApply: effectiveMora,
  });
  const amountNumber = reducing ? reducedPreview.totalToPay : parseCurrencyInput(amount);
  // Match the server's fee override: keep the oldest fees first; add increases to the first fee.
  let moraToDistribute = cents(effectiveMora);
  const effectiveFees = [];
  for (const fee of (loan.lateFees ?? []).filter((item) => !item.paid)) {
    const original = Math.max(0, cents(Number(fee.amount)) - cents(Number(fee.paidAmount ?? 0)));
    const increase =
      effectiveFees.length === 0 ? Math.max(0, cents(effectiveMora) - cents(originalMora)) : 0;
    const allocated = Math.min(moraToDistribute, original + increase);
    moraToDistribute -= allocated;
    effectiveFees.push({ ...fee, amount: allocated / 100, paidAmount: 0 });
  }
  if (effectiveFees.length === 0 && effectiveMora > 0 && remainingSchedule[0]) {
    effectiveFees.push({
      id: 'preview',
      loanId: loan.id,
      scheduleId: remainingSchedule[0].id,
      amount: effectiveMora,
      paidAmount: 0,
      paid: false,
      calculatedDate: paymentDate,
      createdAt: paymentDate,
    });
  }
  const allocationPreview = buildPaymentAllocationPreview(
    loan.schedule,
    loan.payments,
    amountNumber,
    effectiveFees,
  );
  const preview = reducing
    ? { mora: effectiveMora, interest: interestNumber, capital: principalNumber }
    : settling && payoffQuote
      ? {
          mora: Number(payoffQuote.fees),
          interest: Number(payoffQuote.earnedInterest),
          capital: Number(payoffQuote.capitalOutstanding),
        }
      : {
          mora: allocationPreview.reduce((sum, row) => sum + row.penalty, 0),
          interest: allocationPreview.reduce((sum, row) => sum + row.interest, 0),
          capital: allocationPreview.reduce((sum, row) => sum + row.principal, 0),
        };
  const estimatedBalance = Math.max(
    0,
    (cents(settling && payoffQuote ? Number(payoffQuote.totalToPay) : totalPendingDebt) -
      cents(amountNumber)) /
      100,
  );
  const latestPayment = [...loan.payments].sort((a, b) =>
    b.paymentDate.localeCompare(a.paymentDate),
  )[0];
  const clientName = `${loan.client.firstName} ${loan.client.lastName}`;
  const status = collectionStatus(loan);
  const loanOpen = ['ACTIVE', 'OVERDUE'].includes(loan.status);
  const invalidReduction =
    reducing &&
    (!Number.isFinite(principalNumber) ||
      !Number.isFinite(interestNumber) ||
      principalNumber <= 0 ||
      cents(principalNumber) > cents(summary.capitalOutstanding) ||
      cents(interestNumber) > cents(summary.interestOutstanding) ||
      remainingSchedule.length === 0);
  const maxAmount = reducing
    ? summary.capitalOutstanding + summary.interestOutstanding + effectiveMora
    : settling && payoffQuote
      ? Number(payoffQuote.totalToPay)
      : totalPendingDebt;
  const invalidAmount =
    !Number.isFinite(amountNumber) ||
    !Number.isFinite(effectiveMora) ||
    amountNumber <= 0 ||
    cents(amountNumber) > cents(maxAmount);
  const canSubmit =
    loanOpen &&
    Boolean(paymentDate) &&
    !invalidAmount &&
    !invalidReduction &&
    !saving &&
    !quoting &&
    !refreshRequired;

  function openModal(kind: 'schedule' | 'receipts', button: HTMLButtonElement) {
    dialogOpener.current = button;
    setModal(kind);
  }
  function changeMode(mode: PaymentApplicationMode) {
    setApplicationMode(mode);
    setSettling(false);
    setError(null);
    if (mode === 'REDUCE_INSTALLMENT') {
      const next = remainingSchedule[0];
      const paidInterest = loan.payments
        .flatMap((payment) => payment.allocations ?? [])
        .filter(
          (allocation) => allocation.type === 'INTEREST' && allocation.scheduleId === next?.id,
        )
        .reduce((sum, allocation) => sum + Number(allocation.amount), 0);
      setInterestAmount(
        moneyInput(next ? Math.max(0, Number(next.interestPart) - paidInterest) : 0),
      );
      setPrincipalAmount('');
    } else setAmount(moneyInput(totalPendingDebt));
  }
  function updateMora(value: number | null, inputValue?: string) {
    setLateFeeOverride(value);
    setSettling(false);
    setMoraInput(inputValue ?? moneyInput(value ?? originalMora));
    if (!reducing && (settling || cents(parseCurrencyInput(amount)) === cents(totalPendingDebt))) {
      setAmount(moneyInput(outstandingWithoutFees + (value ?? originalMora)));
    }
  }
  async function settleLoan() {
    if (quoteInFlight.current || saving) return;
    quoteInFlight.current = true;
    setQuoting(true);
    setError(null);
    try {
      const quote = payoffQuote ?? (await getPayoffQuote(loan.id, paymentDate));
      if (!Number.isFinite(Number(quote.totalToPay)) || Number(quote.totalToPay) <= 0)
        throw new Error('Invalid payoff quote');
      setQuoteResult({ loan, date: paymentDate, quote });
      setApplicationMode('AUTOMATIC');
      setLateFeeOverride(null);
      setMoraInput(moneyInput(originalMora));
      setAmount(moneyInput(Number(quote.totalToPay)));
      setSettling(true);
    } catch {
      setError('No se pudo obtener el saldo exacto. Pulsa Saldar para reintentar.');
    } finally {
      quoteInFlight.current = false;
      setQuoting(false);
    }
  }
  async function refreshLoan() {
    invalidatePaymentCaches();
    try {
      const refreshed = await getLoan(loan.id);
      setLoan(refreshed);
      setLateFeeOverride(null);
      setSettling(false);
      setApplicationMode('AUTOMATIC');
      setMoraInput(
        moneyInput(
          getLoanPaymentSummary(
            refreshed.schedule,
            refreshed.payments,
            refreshed.lateFees ?? [],
            Number(refreshed.principal),
            paymentDate,
          ).feesOutstanding,
        ),
      );
      setAmount(moneyInput(pendingLoanDebt(refreshed)));
      setRefreshRequired(false);
      return refreshed;
    } catch (refreshError) {
      setRefreshRequired(true);
      setError(
        'No se pudo actualizar el préstamo. Actualiza los datos y revisa los recibos antes de cobrar de nuevo.',
      );
      throw refreshError;
    }
  }
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit || inFlight.current) return;
    if (recentPayment) {
      setConfirmDuplicateOpen(true);
      return;
    }
    void executePayment();
  }
  async function executePayment() {
    if (!canSubmit || inFlight.current) return;
    setConfirmDuplicateOpen(false);
    inFlight.current = true;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const payment = await createPayment({
        loanId: loan.id,
        clientId: loan.clientId,
        amount: amountNumber,
        paymentDate,
        paymentMethod,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
        applicationMode,
        lateFeeOverride,
        ...(reducing ? { interestAmount: interestNumber, principalAmount: principalNumber } : {}),
      });
      setReceiptPayment(asReceipt(payment));
      setSuccess('Cobro registrado correctamente.');
      setReference('');
      setNotes('');
      setRefreshRequired(true);
      try {
        await refreshLoan();
      } catch {
        /* Keep the receipt available; refreshLoan exposes a retry. */
      }
    } catch (paymentError) {
      setError(getApiErrorMessage(paymentError));
      // A lost response can hide a saved payment. Refresh before another submission.
      setRefreshRequired(true);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const details = [
    ['Capital', fmt(loan.principal)],
    ['Capital pagado', fmt(summary.capitalPaid)],
    ['Capital pendiente', fmt(summary.capitalOutstanding)],
    ['Otro pagado', fmt(summary.otherPaid)],
    ['Cuotas', `${summary.paidInstallments} / ${loan.schedule.length}`],
    ['Fecha de inicio', fmtDate(loan.startDate)],
    ['Tipo de préstamo', getLoanTypeLabel(loan.interestType, loan.interestRate)],
    ['Frecuencia', frequencyLabels[loan.paymentFreq] ?? loan.paymentFreq],
    ['Interés pagado', fmt(summary.interestPaid)],
    [
      'Último pago',
      latestPayment
        ? `${fmtDate(latestPayment.paymentDate)} · ${fmt(latestPayment.amount)}`
        : 'Sin pagos',
    ],
    ['Intereses pendientes', fmt(summary.interestOutstanding)],
    [
      'Capital actual a saldar',
      fmt(
        payoffQuote?.totalToPay ??
          summary.capitalOutstanding + summary.interestOutstanding + effectiveMora,
      ),
    ],
  ];

  return (
    <div className="space-y-6">
      <nav
        className="flex flex-wrap items-center justify-between gap-3"
        aria-label="Navegación del cobro"
      >
        <Link
          href={`/prestamos/${loan.id}`}
          className="inline-flex items-center gap-2 text-xs font-semibold text-primary"
        >
          <ArrowLeft className="size-4" />
          Volver al préstamo
        </Link>
        <button
          type="button"
          disabled={saving || quoting}
          onClick={onChangeLoan}
          className={outlineClass}
        >
          Cambiar préstamo
        </button>
      </nav>
      <header className="iwm-collection-hero-gradient relative overflow-hidden rounded-panel p-6 text-white shadow-xl shadow-teal-900/20">
        <HeroGlows />
        <div className="relative space-y-6">
          <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-start">
            <div className="flex min-w-0 items-start gap-4">
              <span className="flex size-16 shrink-0 items-center justify-center rounded-[20px] bg-white/18 text-xl font-bold text-white ring-2 ring-white/25">
                {loan.client.firstName.slice(0, 1)}
                {loan.client.lastName.slice(0, 1)}
              </span>
              <div className="min-w-0 space-y-2">
                <h1 className="text-2xl font-bold">Registrar cobro</h1>
                <Link
                  href={`/clientes/${loan.clientId}`}
                  className="block break-words text-lg font-semibold hover:underline"
                >
                  {clientName}
                </Link>
                <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
                  {[
                    `Préstamo #${formatLoanCode(loan.loanNumber)}`,
                    status.label,
                    loan.portfolio?.name ?? 'Sin cartera',
                  ].map((label, index) => (
                    <span key={index} className="rounded-full bg-white/15 px-3 py-1">
                      {label}
                    </span>
                  ))}
                </div>
                <p className="text-xs text-white/80">
                  {loan.client.identification ?? 'Sin cédula'} ·{' '}
                  {loan.client.phone ?? 'Sin teléfono'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={glassClass}
                onClick={(event) => openModal('schedule', event.currentTarget)}
              >
                <ListChecks className="size-4" />
                Ver cuotas
              </button>
              <button
                type="button"
                className={glassClass}
                onClick={(event) => openModal('receipts', event.currentTarget)}
              >
                <ReceiptText className="size-4" />
                Ver recibos
              </button>
              <button
                type="button"
                disabled={saving || quoting}
                className={`${pillClass} bg-white text-teal-800 hover:bg-white/90`}
                onClick={onChangeLoan}
              >
                Cambiar préstamo
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 border-t border-white/15 pt-5 sm:grid-cols-4">
            <HeroMetric label="Deuda total pendiente">
              <ScaledMoney value={totalPendingDebt} decimals={2} />
            </HeroMetric>
            <HeroMetric label="Próxima cuota">
              <ScaledMoney value={nextScheduled} decimals={2} />
            </HeroMetric>
            <HeroMetric
              label={
                <>
                  Mora actual{' '}
                  {lateFeeOverride !== null && (
                    <span className="rounded-full bg-white/15 px-2 py-0.5">(editada)</span>
                  )}
                </>
              }
            >
              <ScaledMoney
                value={effectiveMora}
                decimals={2}
                className={effectiveMora > 0 ? 'text-rose-200' : 'text-emerald-200'}
              />
            </HeroMetric>
            <HeroMetric label="Cuotas">
              {summary.paidInstallments} / {loan.schedule.length}
            </HeroMetric>
          </div>
        </div>
      </header>
      {success && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl bg-state-success-bg p-4 text-sm text-state-success"
        >
          <CheckCircle2 className="size-5" />
          {success}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-2xl bg-state-danger-bg p-4 text-sm text-state-danger">
          {error}
        </div>
      )}
      {refreshRequired && (
        <button
          type="button"
          disabled={saving}
          className={outlineClass}
          onClick={() => {
            void refreshLoan()
              .then(() => setError(null))
              .catch(() => {});
          }}
        >
          Actualizar datos del préstamo
        </button>
      )}

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,0.95fr)]">
        <form
          onSubmit={handleSubmit}
          className="min-w-0 space-y-6 rounded-panel bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5"
        >
          <h2 className="flex items-center gap-3 text-[15px] font-bold">
            <span className="flex size-10 items-center justify-center rounded-full bg-primary text-text-inverse shadow-action">
              <HandCoins className="size-5" />
            </span>
            Panel de cobro
          </h2>
          <fieldset
            disabled={saving || quoting || refreshRequired}
            className="min-w-0 space-y-6 disabled:opacity-60"
          >
            <fieldset className="space-y-3">
              <legend className="mb-3 text-[13px] font-bold">
                <span className="mr-2 inline-flex size-8 items-center justify-center rounded-full bg-emerald-500 align-middle text-white">
                  <Banknote className="size-4" />
                </span>
                Método de pago
              </legend>
              <div className="flex flex-wrap gap-2">
                {paymentMethods.map(({ label, icon: Icon }) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={paymentMethod === label}
                    onClick={() => setPaymentMethod(label)}
                    className={`${pillClass} ${paymentMethod === label ? 'bg-primary text-text-inverse shadow-action' : 'bg-surface-subtle text-text-secondary hover:bg-surface-muted-ui'}`}
                  >
                    <Icon className="size-4" />
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="mb-3 text-[13px] font-bold">
                <span className="mr-2 inline-flex size-8 items-center justify-center rounded-full bg-amber-400 align-middle text-amber-950">
                  <ListChecks className="size-4" />
                </span>
                Aplicación del pago
              </legend>
              <div className="grid gap-3 sm:grid-cols-3">
                {applicationModes.map((mode) => (
                  <button
                    type="button"
                    key={mode.value}
                    aria-pressed={applicationMode === mode.value}
                    onClick={() => changeMode(mode.value)}
                    className={`rounded-2xl border p-3.5 text-left transition focus-visible:outline-primary ${applicationMode === mode.value ? 'border-primary bg-primary-soft/60 ring-2 ring-primary/20' : 'border-border-soft bg-surface-subtle/60 hover:border-primary/40'}`}
                  >
                    <span className="block text-[13px] font-bold">{mode.label}</span>
                    <span className="mt-1 block text-xs text-text-secondary">
                      {mode.description}
                    </span>
                  </button>
                ))}
              </div>
            </fieldset>
            <section className="space-y-3" aria-label="Ajuste de mora">
              <div
                className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 ${effectiveMora > 0 ? 'bg-rose-500/8' : 'bg-surface-subtle'}`}
              >
                <div className="flex items-center gap-3">
                  <span className="flex size-8 items-center justify-center rounded-full bg-rose-500 text-white">
                    <CircleDollarSign className="size-4" />
                  </span>
                  <div>
                    <p className="text-xs font-semibold text-text-secondary">Mora pendiente</p>
                    <p className="mt-1 font-bold">{formatDop(effectiveMora, { space: true })}</p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Editar mora"
                  aria-expanded={moraEditing}
                  aria-controls="mora-editor"
                  className={`${pillClass} bg-card text-primary shadow-soft`}
                  onClick={() => setMoraEditing((value) => !value)}
                >
                  <Pencil className="size-4" />
                  Editar
                </button>
              </div>
              {moraEditing && (
                <div
                  id="mora-editor"
                  className="space-y-3 rounded-2xl border border-border-soft p-4"
                >
                  <AmountField
                    id="mora-amount"
                    label="Fijar monto de mora"
                    value={moraInput}
                    onChange={(value) => updateMora(parseCurrencyInput(value), value)}
                  />
                  <p className="text-xs font-semibold text-text-secondary">
                    Aplicar descuento rápido
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { label: '-25%', factor: 0.75 },
                      { label: '-50%', factor: 0.5 },
                      { label: 'Exonerar (RD$ 0)', factor: 0 },
                    ].map(({ label, factor }) => (
                      <button
                        key={label}
                        type="button"
                        className={`${pillClass} bg-rose-500/10 text-state-danger hover:bg-rose-500/15`}
                        onClick={() => updateMora(Math.round(originalMora * factor * 100) / 100)}
                      >
                        {label}
                      </button>
                    ))}
                    {lateFeeOverride !== null && (
                      <button
                        type="button"
                        className={outlineClass}
                        onClick={() => updateMora(null)}
                      >
                        Restaurar original
                      </button>
                    )}
                  </div>
                </div>
              )}
              {lateFeeOverride !== null && (
                <span className="inline-flex rounded-full bg-state-warning-bg px-3 py-1 text-xs font-semibold text-state-warning">
                  {effectiveMora < originalMora
                    ? `Descuento: -${fmt(originalMora - effectiveMora)}`
                    : 'Mora fijada'}
                </span>
              )}
            </section>
            <section className="space-y-4" aria-label="Monto del cobro">
              {reducing ? (
                <>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <AmountField
                      id="interest-amount"
                      label="Interés a pagar (RD$)"
                      value={interestAmount}
                      onChange={setInterestAmount}
                    />
                    <AmountField
                      id="principal-amount"
                      label="Capital a abonar (RD$)"
                      value={principalAmount}
                      onChange={setPrincipalAmount}
                    />
                  </div>
                  <p
                    aria-live="polite"
                    className="rounded-2xl bg-emerald-500/12 p-4 text-xs font-semibold text-state-success"
                  >
                    Nueva cuota estimada: {fmt(reducedPreview.estimatedNewInstallment)} · Nuevo
                    capital pendiente: {fmt(reducedPreview.newCapitalOutstanding)}
                  </p>
                  <p className="text-xs text-text-muted">
                    Estimación distributiva; el cronograma confirmado se consulta después de
                    registrar el pago.
                  </p>
                </>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {[
                    { label: 'Deuda total', value: totalPendingDebt },
                    {
                      label: 'Ponerse al día',
                      value: getAmountToBringCurrent(loan.schedule, paymentDate, effectiveFees),
                    },
                    { label: 'Próxima cuota', value: nextScheduled },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      className={`${pillClass} bg-primary-soft text-primary hover:bg-primary/15`}
                      onClick={() => {
                        setSettling(false);
                        setAmount(moneyInput(preset.value));
                      }}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              )}
              <div className="space-y-3 rounded-2xl bg-primary-soft/60 p-4">
                <AmountField
                  id="payment-amount"
                  label="Total a pagar (RD$)"
                  value={reducing ? moneyInput(amountNumber) : amount}
                  readOnly={reducing}
                  onChange={(value) => {
                    setSettling(false);
                    setAmount(value);
                  }}
                />
                <p aria-live="polite" className="text-2xl font-bold text-primary">
                  <ScaledMoney value={amountNumber} decimals={2} />
                </p>
              </div>
              {settling && (
                <p
                  role="status"
                  className="text-xs font-semibold text-violet-700 dark:text-violet-300"
                >
                  Saldo exacto cotizado al {fmtDate(paymentDate)}. Confirma con Procesar pago.
                </p>
              )}
              {invalidAmount && amountNumber > 0 && (
                <p className="text-xs text-state-danger">El monto supera la deuda pendiente.</p>
              )}
              {invalidReduction && (
                <p className="text-xs text-state-danger">
                  Ingresa capital mayor que cero sin superar el capital ni los intereses pendientes;
                  debe haber cuotas pendientes.
                </p>
              )}
            </section>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <label htmlFor="payment-date" className="text-[13px] font-semibold">
                  Fecha del cobro
                </label>
                <DatePickerInput
                  id="payment-date"
                  value={paymentDate}
                  onChange={(value) => {
                    setPaymentDate(value);
                    if (settling) setAmount(moneyInput(totalPendingDebt));
                    setSettling(false);
                  }}
                  className={polymetInputClass}
                />
              </div>
              <label className="space-y-2 text-[13px] font-semibold" htmlFor="payment-reference">
                <span>Referencia / Comprobante</span>
                <input
                  id="payment-reference"
                  className={polymetInputClass}
                  value={reference}
                  onChange={(event) => setReference(event.target.value)}
                  placeholder="Número de comprobante"
                />
              </label>
            </div>
            <label htmlFor="payment-notes" className="block space-y-2 text-[13px] font-semibold">
              <span>Notas</span>
              <textarea
                id="payment-notes"
                className={polymetTextareaClass}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Observaciones del cobro"
              />
            </label>
          </fieldset>
          {!loanOpen && (
            <p role="status" className="text-sm text-text-muted">
              Este préstamo no admite nuevos cobros.
            </p>
          )}
          <RecentPaymentBanner match={loanOpen ? recentPayment : null} currentAmount={amountNumber} />
          <div className="flex flex-wrap gap-2 border-t border-border-soft pt-5">
            <button
              type="submit"
              disabled={!canSubmit}
              className={`${pillClass} bg-primary text-text-inverse shadow-action hover:bg-primary-hover`}
            >
              <CheckCircle2 className="size-4" />
              {saving ? 'Procesando…' : 'Procesar pago'}
            </button>
            <Link
              href={`/prestamos/${loan.id}?agreement=1`}
              className={`${pillClass} bg-amber-400/15 text-amber-800 hover:bg-amber-400/25 dark:text-amber-200`}
            >
              <Handshake className="size-4" />
              Acuerdo de pago
            </Link>
            <button
              type="button"
              disabled={saving || quoting || refreshRequired || !loanOpen || !paymentDate}
              onClick={() => {
                void settleLoan();
              }}
              className={`${pillClass} bg-violet-500/12 text-violet-700 hover:bg-violet-500/20 dark:text-violet-300`}
            >
              <CircleDollarSign className="size-4" />
              {quoting ? 'Cotizando…' : 'Saldar'}
            </button>
            <button
              type="button"
              className={outlineClass}
              onClick={(event) => openModal('schedule', event.currentTarget)}
            >
              <ListChecks className="size-4" />
              Ver cuotas
            </button>
            <button
              type="button"
              className={outlineClass}
              onClick={(event) => openModal('receipts', event.currentTarget)}
            >
              <ReceiptText className="size-4" />
              Ver recibos
            </button>
          </div>
        </form>
        <aside className="min-w-0 space-y-5 rounded-panel bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5">
          <h2 className="flex items-center gap-3 text-[15px] font-bold">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-violet-500 text-white shadow-lg shadow-violet-500/25">
              <FileText className="size-5" />
            </span>
            Resumen del préstamo
          </h2>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
            {details.map(([label, value]) => (
              <div key={label} className="min-w-0 space-y-1 border-b border-border-soft pb-3">
                <dt className="text-xs text-text-muted">{label}</dt>
                <dd className="break-words text-[13px] font-bold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          {!payoffQuote && (
            <p className="text-xs text-text-muted">
              {quoteState?.error ?? 'Consultando cotización de saldo…'} El saldo mostrado es una
              estimación; usa Saldar para obtener el monto exacto.
            </p>
          )}
          <section aria-live="polite" className="space-y-2 rounded-2xl bg-surface-subtle p-4">
            <h3 className="mb-3 flex items-center gap-2 text-[13px] font-bold">
              <span className="flex size-8 items-center justify-center rounded-full bg-emerald-500 text-white">
                <HandCoins className="size-4" />
              </span>
              Vista previa de aplicación
            </h3>
            {[
              ['Mora', preview.mora],
              ['Interés', preview.interest],
              ['Capital', preview.capital],
              ['Saldo estimado después del pago', estimatedBalance],
            ].map(([label, value]) => (
              <div
                key={label}
                className="flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <span className="text-text-secondary">{label}</span>
                <ScaledMoney value={Number(value)} decimals={2} className="font-bold" />
              </div>
            ))}
          </section>
        </aside>
      </div>
      <CollectionModal
        open={modal !== null}
        title={modal === 'schedule' ? 'Ver cuotas' : 'Ver recibos'}
        description={`Préstamo #${formatLoanCode(loan.loanNumber)} · ${clientName}`}
        onOpenChange={(open) => {
          if (!open) setModal(null);
        }}
        onRestoreFocus={() => dialogOpener.current?.focus()}
      >
        {modal === 'schedule' ? (
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-left text-xs">
              <thead className="bg-surface-subtle text-[11px] uppercase text-text-muted">
                <tr>
                  {['#', 'Vencimiento', 'Monto', 'Pagado', 'Pendiente', 'Estado'].map(
                    (label, index) => (
                      <th
                        key={label}
                        scope="col"
                        className={`px-4 py-3 ${index >= 2 && index <= 4 ? 'text-right' : ''}`}
                      >
                        {label}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-border-soft">
                {loan.schedule.map((row, index) => {
                  const paid = Number(row.paidAmount ?? 0);
                  const state =
                    row.status === 'PAID'
                      ? { label: 'Pagada', style: 'bg-state-success-bg text-state-success' }
                      : row.status === 'CANCELLED'
                        ? { label: 'Cancelada', style: 'bg-state-neutral-bg text-state-neutral' }
                        : row.status === 'PARTIAL'
                          ? { label: 'Parcial', style: 'bg-state-warning-bg text-state-warning' }
                          : row.status === 'OVERDUE' || row.dueDate.slice(0, 10) < today()
                            ? { label: 'Vencida', style: 'bg-state-danger-bg text-state-danger' }
                            : {
                                label: 'Pendiente',
                                style: 'bg-state-warning-bg text-state-warning',
                              };
                  return (
                    <tr key={row.id} className="hover:bg-surface-subtle">
                      <td className="px-4 py-3">{index + 1}</td>
                      <td className="px-4 py-3">{fmtDate(row.dueDate)}</td>
                      <td className="px-4 py-3 text-right">
                        <ScaledMoney value={Number(row.amount)} decimals={2} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <ScaledMoney value={paid} decimals={2} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <ScaledMoney value={Math.max(0, Number(row.amount) - paid)} decimals={2} />
                      </td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full px-2 py-1 font-semibold ${state.style}`}>
                          {state.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {loan.schedule.length === 0 && (
              <p className="p-8 text-center text-sm text-text-muted">
                Este préstamo no tiene cuotas registradas.
              </p>
            )}
          </div>
        ) : (
          <div className="divide-y divide-border-soft">
            {[...loan.payments]
              .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate))
              .map((payment) => (
                <div
                  key={payment.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-6"
                >
                  <div>
                    <p className="text-sm font-bold">
                      <ScaledMoney value={Number(payment.amount)} decimals={2} />
                    </p>
                    <p className="mt-1 text-xs text-text-muted">
                      {fmtDate(payment.paymentDate)} · {payment.paymentMethod ?? 'Sin método'}
                    </p>
                    <p className="mt-1 break-all text-[11px] text-text-muted">
                      Recibo #{formatLoanPaymentReceiptCode(loan.loanNumber, getLoanPaymentSequence(loan.payments, payment.id), payment.id)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={`${pillClass} bg-primary-soft text-primary`}
                      onClick={() => {
                        setModal(null);
                        setReceiptPayment(payment);
                      }}
                    >
                      Ver recibo / Imprimir
                    </button>
                    <button
                      type="button"
                      disabled={saving || refreshRequired}
                      className={outlineClass}
                      onClick={() => {
                        setModal(null);
                        setEditingPayment(payment);
                      }}
                    >
                      <Pencil className="size-3.5" />
                      Editar
                    </button>
                  </div>
                </div>
              ))}
            {loan.payments.length === 0 && (
              <p className="p-8 text-center text-sm text-text-muted">
                Todavía no hay recibos en este préstamo.
              </p>
            )}
          </div>
        )}
      </CollectionModal>
      <RecentPaymentConfirmModal
        open={confirmDuplicateOpen}
        match={recentPayment}
        currentAmount={amountNumber}
        targetDate={paymentDate}
        targetLabel={`Préstamo #${formatLoanCode(loan.loanNumber)} · ${clientName}`}
        busy={saving}
        onCancel={() => setConfirmDuplicateOpen(false)}
        onConfirm={() => void executePayment()}
      />
      <LoanPaymentReceiptModal
        paymentSequence={receiptPayment ? getLoanPaymentSequence(loan.payments, receiptPayment.id) : undefined}
        open={receiptPayment !== null}
        payment={receiptPayment}
        onClose={() => setReceiptPayment(null)}
        onEdit={
          saving || refreshRequired
            ? undefined
            : (payment) => {
                setReceiptPayment(null);
                setEditingPayment(payment);
              }
        }
        loanNumber={loan.loanNumber}
        clientName={clientName}
        clientIdentification={loan.client.identification}
        clientPhone={loan.client.phone}
        remainingBalance={Number(loan.balance)}
      />
      <EditPaymentReceiptModal
        open={editingPayment !== null}
        payment={editingPayment}
        onClose={() => setEditingPayment(null)}
        loanNumber={loan.loanNumber}
        clientName={clientName}
        onSaved={async () => {
          await refreshLoan();
          setError(null);
          setSuccess('Recibo actualizado correctamente.');
        }}
      />
    </div>
  );
}

function HeroMetric({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium text-white/80">{label}</p>
      <div className="mt-2 break-words text-xl font-bold sm:text-2xl">{children}</div>
    </div>
  );
}

function CollectionModal({
  open,
  title,
  description,
  onOpenChange,
  onRestoreFocus,
  children,
}: {
  open: boolean;
  title: string;
  description: string;
  onOpenChange: (open: boolean) => void;
  onRestoreFocus: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-sm" />
        <Dialog.Content
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            onRestoreFocus();
          }}
          className="fixed left-1/2 top-1/2 z-50 flex max-h-[85dvh] w-[calc(100%-2rem)] max-w-4xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[20px] bg-card font-sans text-text-primary shadow-modal tabular-nums focus:outline-none"
        >
          <div className="iwm-collection-hero-gradient flex items-start justify-between gap-4 p-6 text-white">
            <div>
              <Dialog.Title className="text-lg font-bold">{title}</Dialog.Title>
              <Dialog.Description className="mt-1 text-xs text-white/80">
                {description}
              </Dialog.Description>
            </div>
            <Dialog.Close
              aria-label="Cerrar"
              className="rounded-full bg-white/15 p-2 text-white transition hover:bg-white/25"
            >
              <X className="size-5" />
            </Dialog.Close>
          </div>
          <div className="min-h-0 overflow-y-auto">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
