'use client';

import { invalidateAfterLoanMutation } from '@/lib/cache-invalidation';

import Link from 'next/link';
import { PagePanelSkeleton, TableRowSkeleton } from '@/components/ui/polymet-skeleton';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { readClientCache, writeClientCache } from '@/lib/client-cache';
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
  Scale,
  Search,
  X,
} from 'lucide-react';
import type { LoanPayoffQuote, PaymentApplicationMode, PayoffStrategy } from '@inversiones/shared';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { findRecentPayment } from '@/lib/recent-payment-guard';
import { RecentPaymentBanner, RecentPaymentConfirmModal } from '@/components/ui/recent-payment-guard-ui';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { polymetInputClass } from '@/components/ui/polymet-form-primitives';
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
import { formatMonthlyInterestRate, getLoanTypeLabel } from '@/lib/loan-type';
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
import { computePayoffEconomics } from './payoff-assistant.helpers';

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
const fmt = (value: number | string) => formatDop(value, { decimals: 2, space: true });
const fmtNumber = (value: number | string) => formatDop(value, { decimals: 2 }).slice(3);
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
  invalidateAfterLoanMutation();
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
    <PagePanelSkeleton variant="form" tone="collection" embedded label="Cargando préstamo" />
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
                  aria-label="Buscar préstamo por cliente, cédula, número o últimos 4 dígitos de tarjeta"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Nombre, cédula, # préstamo o últimos 4 dígitos"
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
                <TableRowSkeleton rows={3} />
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
                          className={`rounded-full px-2 py-1 text-xs font-semibold ${status.className}`}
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
  const [shiftInstallments, setShiftInstallments] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<string>('Efectivo');
  const [paymentDate, setPaymentDate] = useState(today);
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
  const [payoffStrategy, setPayoffStrategy] = useState<PayoffStrategy>('FAIR_DAILY');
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
  const pendingSchedules = [...loan.schedule]
    .filter((row) => ['PENDING', 'OVERDUE', 'PARTIAL'].includes(row.status))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const firstPendingSchedule = pendingSchedules[0];
  const canShiftSchedule =
    loan.interestType !== 'INDEFINITE' &&
    Boolean(firstPendingSchedule) &&
    Number(firstPendingSchedule?.paidAmount ?? 0) === 0;
  const quoteState =
    quoteResult?.loan === loan && quoteResult.date === paymentDate ? quoteResult : null;
  const payoffQuote = quoteState?.quote;
  const reducing = applicationMode === 'REDUCE_INSTALLMENT';
  const interestNumber = parseCurrencyInput(interestAmount);
  const principalNumber = parseCurrencyInput(principalAmount);
  const effectiveApplicationMode: PaymentApplicationMode =
    reducing &&
    shiftInstallments &&
    canShiftSchedule &&
    principalNumber === 0 &&
    interestNumber > 0
      ? 'INTEREST_ONLY_SHIFT'
      : applicationMode;
  const reducedPreview = computeReducedInstallmentPreview({
    capitalOutstanding: summary.capitalOutstanding,
    interestOutstanding: summary.interestOutstanding,
    remainingInstallments: remainingSchedule.length,
    capitalToApply: principalNumber,
    interestToApply: interestNumber,
    moraToApply: effectiveMora,
  });
  const amountNumber = reducing ? reducedPreview.totalToPay : parseCurrencyInput(amount);
  const payoffEconomics = payoffQuote
    ? computePayoffEconomics(payoffQuote, amountNumber)
    : null;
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
    : settling && payoffQuote && payoffEconomics
      ? {
          mora: Number(payoffQuote.fees),
          interest: payoffEconomics.agreedInterestToday,
          capital: Number(payoffQuote.capitalOutstanding),
        }
      : {
          mora: allocationPreview.reduce((sum, row) => sum + row.penalty, 0),
          interest: allocationPreview.reduce((sum, row) => sum + row.interest, 0),
          capital: allocationPreview.reduce((sum, row) => sum + row.principal, 0),
        };
  const estimatedBalance =
    settling && payoffQuote
      ? 0
      : Math.max(0, (cents(totalPendingDebt) - cents(amountNumber)) / 100);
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
      (principalNumber <= 0 && interestNumber <= 0) ||
      cents(principalNumber) > cents(summary.capitalOutstanding) ||
      cents(interestNumber) >
        cents(
          Math.max(summary.interestOutstanding, Number(payoffQuote?.earnedInterest ?? 0)),
        ) ||
      remainingSchedule.length === 0);
  const payoffMin =
    settling && payoffQuote
      ? Number(
          payoffQuote.minimumSafeTotal ??
            Number(payoffQuote.capitalOutstanding) + Number(payoffQuote.fees),
        )
      : 0;
  const payoffMax =
    settling && payoffQuote
      ? Math.max(
          Number(payoffQuote.remainingContractBalance ?? payoffQuote.totalToPay),
          Number(payoffQuote.protectedTotalToPay ?? payoffQuote.totalToPay),
          Number(payoffQuote.fairTotalToPay ?? payoffQuote.totalToPay),
        )
      : 0;
  const payoffFairTotal = payoffQuote
    ? Number(payoffQuote.fairTotalToPay ?? payoffQuote.totalToPay)
    : 0;
  const payoffWaivedInterest =
    payoffQuote && payoffEconomics
      ? Math.max(0, cents(payoffFairTotal - payoffEconomics.payoffAmount) / 100)
      : 0;
  const payoffHealth = payoffEconomics?.health;
  const payoffOwnerTone =
    payoffHealth === 'below_capital'
      ? 'border-state-danger/30 bg-state-danger-bg'
      : payoffHealth === 'discounted'
        ? 'border-state-warning/30 bg-state-warning-bg'
        : 'border-state-success/30 bg-state-success-bg';
  const payoffOwnerAccent =
    payoffHealth === 'below_capital'
      ? 'text-state-danger'
      : payoffHealth === 'discounted'
        ? 'text-state-warning'
        : 'text-state-success';
  const payoffHealthLabel =
    payoffHealth === 'below_capital'
      ? 'Bajo capital'
      : payoffHealth === 'discounted'
        ? 'Con descuento'
        : 'Óptimo';
  const maxAmount = reducing
    ? summary.capitalOutstanding +
      Math.max(summary.interestOutstanding, Number(payoffQuote?.earnedInterest ?? 0)) +
      effectiveMora
    : settling && payoffQuote
      ? payoffMax
      : totalPendingDebt;
  const invalidAmount =
    settling && payoffQuote
      ? !Number.isFinite(amountNumber) ||
        !Number.isFinite(effectiveMora) ||
        amountNumber <= 0 ||
        amountNumber < payoffMin ||
        amountNumber > payoffMax
      : !Number.isFinite(amountNumber) ||
        !Number.isFinite(effectiveMora) ||
        amountNumber <= 0 ||
        cents(amountNumber) > cents(maxAmount);
  const canSubmit =
    loanOpen &&
    Boolean(paymentDate) &&
    !invalidAmount &&
    !saving &&
    !quoting &&
    !refreshRequired &&
    (effectiveApplicationMode === 'INTEREST_ONLY_SHIFT'
      ? amountNumber > 0 && interestNumber > 0
      : !invalidReduction);

  function openModal(kind: 'schedule' | 'receipts', button: HTMLButtonElement) {
    dialogOpener.current = button;
    setModal(kind);
  }
  function changeMode(mode: PaymentApplicationMode) {
    setApplicationMode(mode);
    if (mode === 'AUTOMATIC') setShiftInstallments(false);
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
  function exitPayoffMode() {
    setSettling(false);
    if (applicationMode === 'PAYOFF') setApplicationMode('AUTOMATIC');
  }
  function applyPayoffStrategy(strategy: 'FAIR_DAILY' | 'PROTECTED_MINIMUM') {
    if (!payoffQuote) return;
    setSettling(true);
    setApplicationMode('PAYOFF');
    setPayoffStrategy(strategy);
    setAmount(
      moneyInput(
        strategy === 'PROTECTED_MINIMUM'
          ? Number(payoffQuote.protectedTotalToPay)
          : Number(payoffQuote.fairTotalToPay ?? payoffQuote.totalToPay),
      ),
    );
    setError(null);
  }
  function chooseCustomPayoff() {
    setSettling(true);
    setApplicationMode('PAYOFF');
    setPayoffStrategy('CUSTOM_AGREED');
    setError(null);
  }
  function updateMora(value: number | null, inputValue?: string) {
    setLateFeeOverride(value);
    exitPayoffMode();
    setMoraInput(inputValue ?? moneyInput(value ?? originalMora));
    if (!reducing && (settling || cents(parseCurrencyInput(amount)) === cents(totalPendingDebt))) {
      setAmount(moneyInput(outstandingWithoutFees + (value ?? originalMora)));
    }
  }
  async function settleLoan() {
    if (quoteInFlight.current || saving) return;
    setShiftInstallments(false);
    quoteInFlight.current = true;
    setQuoting(true);
    setError(null);
    try {
      const quote = payoffQuote ?? (await getPayoffQuote(loan.id, paymentDate));
      if (!Number.isFinite(Number(quote.totalToPay)) || Number(quote.totalToPay) <= 0)
        throw new Error('Invalid payoff quote');
      const strategy = quote.recommendedStrategy ?? 'FAIR_DAILY';
      setQuoteResult({ loan, date: paymentDate, quote });
      setPayoffStrategy(strategy);
      setApplicationMode('PAYOFF');
      setLateFeeOverride(null);
      setMoraInput(moneyInput(originalMora));
      setAmount(
        moneyInput(
          strategy === 'PROTECTED_MINIMUM'
            ? Number(quote.protectedTotalToPay)
            : Number(quote.fairTotalToPay ?? quote.totalToPay),
        ),
      );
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
      setPayoffStrategy('FAIR_DAILY');
      setShiftInstallments(false);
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
        applicationMode: effectiveApplicationMode,
        lateFeeOverride,
        ...(reducing
          ? effectiveApplicationMode === 'INTEREST_ONLY_SHIFT'
            ? { interestAmount: interestNumber }
            : { interestAmount: interestNumber, principalAmount: principalNumber }
          : {}),
      });
      setReceiptPayment(asReceipt(payment));
      setSuccess('Cobro registrado correctamente.');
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

  const monthlyRateLabel = formatMonthlyInterestRate(loan.interestRate, loan.paymentFreq);
  const totalPaidAmount = summary.capitalPaid + summary.interestPaid + summary.otherPaid;
  const payoffEstimate =
    payoffQuote?.totalToPay ??
    summary.capitalOutstanding + summary.interestOutstanding + effectiveMora;
  const breakdownItems = [
    ['Intereses pendientes', fmt(summary.interestOutstanding)],
    ['Interés diario', payoffQuote ? `${fmt(payoffQuote.dailyInterest)} / día` : '—'],
    ['Capital pagado', fmt(summary.capitalPaid)],
    ['Interés pagado', fmt(summary.interestPaid)],
    ['Otro pagado', fmt(summary.otherPaid)],
    ['Total pagado', fmt(totalPaidAmount)],
  ] as const;

  return (
    <div className="space-y-4">
      <nav
        className="flex flex-wrap items-center justify-between gap-2"
        aria-label="Navegación del cobro"
      >
        <Link
          href={`/prestamos/${loan.id}`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
        >
          <ArrowLeft className="size-3.5" />
          Volver al préstamo
        </Link>
      </nav>
      <header className="iwm-collection-hero-gradient relative overflow-hidden rounded-panel px-5 py-4 text-white shadow-lg shadow-teal-900/15">
        <HeroGlows />
        <div className="relative space-y-3">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-white/18 text-sm font-bold text-white ring-1 ring-white/25">
                {loan.client.firstName.slice(0, 1)}
                {loan.client.lastName.slice(0, 1)}
              </span>
              <div className="min-w-0 space-y-1">
                <h1 className="sr-only">Registrar cobro</h1>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/clientes/${loan.clientId}`}
                    className="truncate text-base font-bold leading-tight hover:underline sm:text-lg"
                  >
                    {clientName}
                  </Link>
                  {[
                    `#${formatLoanCode(loan.loanNumber)}`,
                    status.label,
                    ...(loan.portfolio?.name ? [loan.portfolio.name] : []),
                  ].map((label, index) => (
                    <span
                      key={index}
                      className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold"
                    >
                      {label}
                    </span>
                  ))}
                </div>
                {(loan.client.identification || loan.client.phone) && (
                  <p className="text-xs text-white/75">
                    {[loan.client.identification, loan.client.phone].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              disabled={saving || quoting}
              className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 self-start rounded-full bg-white px-3.5 text-xs font-semibold text-teal-800 transition hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-50 sm:self-center"
              onClick={onChangeLoan}
            >
              Cambiar préstamo
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 border-t border-white/15 pt-3 sm:grid-cols-4">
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
                    <span className="rounded-full bg-white/15 px-1.5 py-0.5 text-xs">
                      editada
                    </span>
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

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.25fr)]">
        <aside className="min-w-0 space-y-4 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-3 text-[15px] font-bold">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-violet-500 text-white shadow-lg shadow-violet-500/25">
                <FileText className="size-4" />
              </span>
              Resumen del préstamo
            </h2>
            <span
              title="Tasa mensual"
              className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary tabular-nums"
            >
              {monthlyRateLabel} mensual
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl bg-surface-subtle/80 px-3.5 py-2.5 text-xs text-text-secondary">
            <span className="font-semibold text-text-primary">
              {getLoanTypeLabel(loan.interestType, loan.interestRate)}
            </span>
            <span aria-hidden="true">·</span>
            <span>{frequencyLabels[loan.paymentFreq] ?? loan.paymentFreq}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {summary.paidInstallments}/{loan.schedule.length} cuotas
            </span>
            <span aria-hidden="true">·</span>
            <span>Inicio {fmtDate(loan.startDate)}</span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="rounded-2xl border border-border-soft bg-surface-subtle/50 p-3.5">
              <p className="text-xs font-semibold text-text-muted">Capital pendiente</p>
              <p className="mt-1 text-base font-bold text-text-primary">
                <ScaledMoney value={summary.capitalOutstanding} decimals={2} />
              </p>
              <p className="mt-1 text-xs text-text-muted tabular-nums">
                Prestado: {fmt(loan.principal)}
              </p>
            </div>
            <div className="rounded-2xl border border-violet-500/20 bg-violet-500/[0.06] p-3.5">
              <p className="text-xs font-semibold text-violet-700 dark:text-violet-300">
                Saldo actual para saldar
              </p>
              <p className="mt-1 text-base font-bold text-text-primary">
                <ScaledMoney value={payoffEstimate} decimals={2} />
              </p>
              <p className="mt-1 text-xs text-text-secondary tabular-nums">
                {payoffQuote
                  ? `Interés hoy: ${fmt(payoffQuote.earnedInterest)} (${payoffQuote.daysGenerated}d)`
                  : 'Calculando interés al día…'}
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-border-soft pt-3.5">
            {breakdownItems.map(([label, value]) => (
              <div key={label} className="min-w-0 space-y-0.5">
                <dt className="text-xs text-text-muted">{label}</dt>
                <dd className="break-words text-[13px] font-bold text-text-primary tabular-nums">
                  {value}
                </dd>
              </div>
            ))}
          </dl>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-soft pt-3 text-xs">
            <span className="text-text-muted">Último pago</span>
            <span className="font-semibold text-text-primary tabular-nums">
              {latestPayment
                ? `${fmtDate(latestPayment.paymentDate)} · ${fmt(latestPayment.amount)}`
                : 'Sin pagos registrados'}
            </span>
          </div>

          {!payoffQuote && (
            <p className="text-xs text-text-muted">
              {quoteState?.error ?? 'Consultando cotización de saldo…'} El saldo mostrado es una
              estimación; usa Saldar para obtener el monto exacto.
            </p>
          )}
          <section aria-live="polite" className="space-y-2 rounded-2xl bg-surface-subtle p-4">
            <h3 className="mb-2.5 flex items-center gap-2 text-[13px] font-bold">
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
        <form onSubmit={handleSubmit} className="min-w-0 space-y-5">
          <div className="space-y-6 rounded-panel bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5">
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
                      onChange={(value) => {
                        setPrincipalAmount(value);
                        if (parseCurrencyInput(value) !== 0) setShiftInstallments(false);
                      }}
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
                        exitPayoffMode();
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
                    if (settling && payoffQuote) {
                      setSettling(true);
                      setApplicationMode('PAYOFF');
                      setPayoffStrategy('CUSTOM_AGREED');
                      setAmount(value);
                      return;
                    }
                    exitPayoffMode();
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
              {settling && payoffQuote ? (
                invalidAmount && amountNumber < payoffMin ? (
                  <p className="text-xs text-state-danger">
                    El monto no puede ser menor al capital pendiente más la mora (RD$ {fmtNumber(payoffMin)}).
                  </p>
                ) : invalidAmount && amountNumber > payoffMax ? (
                  <p className="text-xs text-state-danger">
                    El monto supera el balance restante del contrato (RD$ {fmtNumber(payoffMax)}).
                  </p>
                ) : null
              ) : (
                invalidAmount &&
                amountNumber > 0 && (
                  <p className="text-xs text-state-danger">El monto supera la deuda pendiente.</p>
                )
              )}
              {invalidReduction && (
                <p className="text-xs text-state-danger">
                  Ingresa capital mayor que cero sin superar el capital ni los intereses pendientes;
                  debe haber cuotas pendientes.
                </p>
              )}
            </section>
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
                  exitPayoffMode();
                }}
                className={polymetInputClass}
              />
            </div>
          </fieldset>
          {!loanOpen && (
            <p role="status" className="text-sm text-text-muted">
              Este préstamo no admite nuevos cobros.
            </p>
          )}
          <RecentPaymentBanner match={loanOpen ? recentPayment : null} currentAmount={amountNumber} />
          {settling && payoffQuote && payoffEconomics && (
            <section
              aria-live="polite"
              aria-label="Asistente inteligente de saldo justo"
              className="space-y-4 rounded-2xl border border-primary-border bg-primary-soft/40 p-4 sm:p-5"
            >
              <header className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="flex items-center gap-2 text-[13px] font-bold text-text-primary">
                      <span className="flex size-8 items-center justify-center rounded-full bg-primary text-text-inverse shadow-action">
                        <Scale className="size-4" aria-hidden="true" />
                      </span>
                      Saldo justo
                    </h3>
                    <span className="rounded-full bg-card px-2.5 py-1 text-xs font-semibold text-text-secondary tabular-nums">
                      {payoffQuote.elapsedLoanDays} días transcurridos
                    </span>
                  </div>
                  <p className="text-xs text-text-secondary">
                    Elige cuánto interés corrido cobrar hoy; el préstamo se cierra en su totalidad.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={exitPayoffMode}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-text-secondary transition hover:bg-card hover:text-primary focus-visible:outline-primary"
                >
                  Salir de pronto pago
                </button>
              </header>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {payoffEconomics.hasProtectionTier && (
                  <button
                    type="button"
                    aria-pressed={payoffStrategy === 'PROTECTED_MINIMUM'}
                    onClick={() => applyPayoffStrategy('PROTECTED_MINIMUM')}
                    className={`rounded-2xl border p-3 text-left transition focus-visible:outline-primary ${
                      payoffStrategy === 'PROTECTED_MINIMUM'
                        ? 'border-primary bg-card shadow-soft ring-2 ring-primary/20'
                        : 'border-border-soft bg-card/70 hover:border-primary/40'
                    }`}
                  >
                    <span className="flex flex-wrap items-center gap-2 text-xs font-bold text-text-primary">
                      <span>Protegido (mín. {payoffQuote.minInterestDays} días)</span>
                      {payoffQuote.recommendedStrategy === 'PROTECTED_MINIMUM' && (
                        <span className="rounded-full bg-state-success-bg px-2 py-0.5 text-xs font-bold text-state-success">
                          Recomendado
                        </span>
                      )}
                    </span>
                    <ScaledMoney
                      value={Number(payoffQuote.protectedTotalToPay)}
                      decimals={2}
                      className="mt-1.5 block text-sm font-bold text-text-primary"
                    />
                  </button>
                )}
                <button
                  type="button"
                  aria-pressed={payoffStrategy === 'FAIR_DAILY'}
                  onClick={() => applyPayoffStrategy('FAIR_DAILY')}
                  className={`rounded-2xl border p-3 text-left transition focus-visible:outline-primary ${
                    payoffStrategy === 'FAIR_DAILY'
                      ? 'border-primary bg-card shadow-soft ring-2 ring-primary/20'
                      : 'border-border-soft bg-card/70 hover:border-primary/40'
                  }`}
                >
                  <span className="flex flex-wrap items-center gap-2 text-xs font-bold text-text-primary">
                    <span>Justo al día ({payoffQuote.daysGenerated}d)</span>
                    {payoffQuote.recommendedStrategy === 'FAIR_DAILY' && (
                      <span className="rounded-full bg-state-success-bg px-2 py-0.5 text-xs font-bold text-state-success">
                        Recomendado
                      </span>
                    )}
                  </span>
                  <ScaledMoney
                    value={Number(payoffQuote.fairTotalToPay ?? payoffQuote.totalToPay)}
                    decimals={2}
                    className="mt-1.5 block text-sm font-bold text-text-primary"
                  />
                </button>
                <button
                  type="button"
                  aria-pressed={payoffStrategy === 'CUSTOM_AGREED'}
                  onClick={chooseCustomPayoff}
                  className={`rounded-2xl border p-3 text-left transition focus-visible:outline-primary ${
                    payoffStrategy === 'CUSTOM_AGREED'
                      ? 'border-primary bg-card shadow-soft ring-2 ring-primary/20'
                      : 'border-border-soft bg-card/70 hover:border-primary/40'
                  }`}
                >
                  <span className="block text-xs font-bold text-text-primary">Monto acordado</span>
                  <span className="mt-1 block text-xs text-text-secondary">
                    Escribe el monto entre {fmt(payoffMin)} y {fmt(payoffMax)}.
                  </span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-card px-3 py-2 text-xs font-semibold text-text-secondary shadow-soft">
                <span>Ya pagado:</span>
                <ScaledMoney
                  value={payoffEconomics.totalPaidSoFar}
                  decimals={2}
                  className="text-text-primary"
                />
                <span aria-hidden="true">+</span>
                <span>Hoy:</span>
                <ScaledMoney
                  value={payoffEconomics.payoffAmount}
                  decimals={2}
                  className="text-text-primary"
                />
                <span aria-hidden="true">=</span>
                <span>Total</span>
                <ScaledMoney
                  value={payoffEconomics.totalReceived}
                  decimals={2}
                  className="font-bold text-primary"
                />
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className={`rounded-2xl border p-3 ${payoffOwnerTone}`}>
                  <p
                    className={`flex items-center justify-between gap-2 text-xs font-bold uppercase tracking-wide ${payoffOwnerAccent}`}
                  >
                    <span>Dueño</span>
                    <span className="rounded-full bg-card/70 px-2 py-0.5 text-xs font-semibold normal-case tracking-normal">
                      {payoffHealthLabel}
                    </span>
                  </p>
                  <dl className="mt-2 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-text-secondary">Capital recuperado 100%</dt>
                      <dd className="font-bold text-text-primary">
                        <ScaledMoney value={payoffEconomics.originalPrincipal} decimals={2} />
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-text-secondary">Ganancia neta</dt>
                      <dd className={`text-right font-bold ${payoffOwnerAccent}`}>
                        <ScaledMoney value={payoffEconomics.ownerNetProfit} decimals={2} />
                        <span className="ml-1 inline-block text-xs font-semibold text-text-secondary tabular-nums">
                          ~{payoffEconomics.ownerMonthlyYieldPct.toFixed(1)}%/mes
                        </span>
                      </dd>
                    </div>
                  </dl>
                  {payoffEconomics.health === 'discounted' && (
                    <p className="mt-2 rounded-xl bg-card/70 px-2.5 py-1.5 text-xs font-semibold text-state-warning">
                      Descuenta <ScaledMoney value={payoffWaivedInterest} decimals={2} /> del interés
                      ya corrido.
                    </p>
                  )}
                </div>
                <div className="rounded-2xl border border-primary-border bg-primary-soft p-3">
                  <p className="text-xs font-bold uppercase tracking-wide text-primary">
                    Cliente
                  </p>
                  <div className="mt-2 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-text-secondary">Ahorro frente al contrato</span>
                      <span className="font-bold text-primary">
                        <ScaledMoney value={payoffEconomics.clientSavings} decimals={2} />
                      </span>
                    </div>
                    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-xl bg-card/70 px-2.5 py-1.5 text-text-secondary">
                      <span>Capital</span>
                      <ScaledMoney
                        value={Number(payoffQuote.capitalOutstanding)}
                        decimals={2}
                        className="font-semibold text-text-primary"
                      />
                      <span aria-hidden="true">·</span>
                      <span>Interés hoy</span>
                      <ScaledMoney
                        value={payoffEconomics.agreedInterestToday}
                        decimals={2}
                        className="font-semibold text-text-primary"
                      />
                      {Number(payoffQuote.fees) > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Mora</span>
                          <ScaledMoney
                            value={Number(payoffQuote.fees)}
                            decimals={2}
                            className="font-semibold text-state-danger"
                          />
                        </>
                      )}
                    </p>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-primary-border pt-3 text-sm font-bold">
                <span>Total a saldar hoy</span>
                <ScaledMoney
                  value={amountNumber}
                  decimals={2}
                  className="text-base text-primary"
                />
              </div>
            </section>
          )}
          {reducing && principalNumber === 0 && interestNumber > 0 && canShiftSchedule && (
            <label
              className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition ${shiftInstallments ? 'border-primary bg-primary-soft/60 ring-2 ring-primary/20' : 'border-border-soft bg-surface-subtle/60 hover:border-primary/40'}`}
            >
              <input
                type="checkbox"
                checked={shiftInstallments}
                onChange={(event) => setShiftInstallments(event.target.checked)}
                className="peer sr-only"
              />
              <span
                aria-hidden="true"
                className={`relative mt-0.5 flex h-6 w-11 shrink-0 items-center rounded-full transition peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary ${shiftInstallments ? 'bg-primary' : 'bg-border-soft'}`}
              >
                <span
                  className={`absolute left-0 top-1 size-4 rounded-full bg-card shadow-sm transition ${shiftInstallments ? 'translate-x-6' : 'translate-x-1'}`}
                />
              </span>
              <span className="min-w-0 space-y-1">
                <span className="block text-[13px] font-bold text-text-primary">
                  Correr las cuotas pendientes un periodo
                </span>
                <span className="block text-xs text-text-secondary">
                  Registra hoy el interés corrido como corte pagado y mueve las cuotas completas a
                  la siguiente fecha sin dejar la cuota actual parcial.
                </span>
              </span>
            </label>
          )}
          </div>
          <section
            aria-label="Acciones de cobro"
            className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
          >
            <div className="flex flex-wrap gap-2">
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
              {payoffQuote && payoffQuote.earnedInterest > 0 && !settling && (
                <button
                  type="button"
                  disabled={saving || quoting || refreshRequired || !loanOpen}
                  onClick={() => {
                    const earned = Number(payoffQuote.earnedInterest);
                    exitPayoffMode();
                    setApplicationMode('REDUCE_INSTALLMENT');
                    setInterestAmount(moneyInput(earned));
                    setPrincipalAmount(moneyInput(0));
                    setAmount(moneyInput(earned + effectiveMora));
                    setShiftInstallments(canShiftSchedule);
                    setError(null);
                  }}
                  className={`${pillClass} bg-emerald-500/12 text-state-success hover:bg-emerald-500/20`}
                >
                  <CircleDollarSign className="size-4" />
                  Solo interés hoy
                </button>
              )}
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
          </section>
        </form>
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
              <thead className="bg-surface-subtle text-xs uppercase text-text-muted">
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
                    <p className="mt-1 break-all text-xs text-text-muted">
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
      <p className="text-xs font-medium text-white/75">{label}</p>
      <div className="mt-0.5 break-words text-base font-bold sm:text-lg">{children}</div>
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
