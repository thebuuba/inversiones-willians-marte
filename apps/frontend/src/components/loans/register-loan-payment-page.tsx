'use client';

import { invalidateAfterLoanMutation } from '@/lib/cache-invalidation';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  ArrowLeft,
  Banknote,
  CheckCircle2,
  ChevronDown,
  CircleDollarSign,
  CreditCard,
  Handshake,
  Landmark,
  ListChecks,
  MapPin,
  Pencil,
  ReceiptText,
} from 'lucide-react';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';
import type {
  CashAccountItem,
  LoanPayoffQuote,
  PaymentApplicationMode,
  PayoffStrategy,
} from '@inversiones/shared';
import { inferDefaultPaymentMethodForPortfolio } from '@inversiones/shared';
import { usePermissions } from '@/lib/use-permissions';
import { getCashAccounts } from '@/lib/api/cash';
import { fetchClientCache, readClientCache } from '@/lib/client-cache';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { findRecentPayment } from '@/lib/recent-payment-guard';
import {
  RecentPaymentBanner,
  RecentPaymentConfirmModal,
} from '@/components/ui/recent-payment-guard-ui';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { CountInCashToggle } from '@/components/ui/count-in-cash-toggle';
import { polymetInputClass } from '@/components/ui/polymet-form-primitives';
import {
  actionMotionClass,
  buttonVariants,
  roundActionClass,
  roundActionTones,
} from '@/components/ui/visual-system';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import { getLoan, getPayoffQuote, type LoanDetail, type LoanDetailPayment } from '@/lib/api/loans';
import { formatLoanCode, getLoanPaymentSequence } from '@/lib/codes';
import { createPayment, type Payment } from '@/lib/api/payments';
import { formatCurrencyInput, formatDop, parseCurrencyInput } from '@/lib/currency';
import { formatMonthlyInterestRate, getLoanTypeLabel } from '@/lib/loan-type';
import { EditPaymentReceiptModal } from './edit-payment-receipt-modal';
import { LoanPaymentReceiptModal } from './loan-payment-receipt-modal';
import { LoanPaymentInspectModal } from './loan-payment-modals';
import {
  collectionStatus,
  fmt,
  fmtDate,
  HeroGlows,
  outlineClass,
  PaymentSelection,
  pillClass,
  today,
} from './loan-payment-picker';
import { LoanPayoffAssistantCard } from './loan-payoff-assistant-card';
import {
  buildPaymentAllocationPreview,
  computeReducedInstallmentPreview,
  DEFAULT_PENDING_GRACE_DAYS,
  getLoanDueBreakdown,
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
const fmtNumber = (value: number | string) => formatDop(value, { decimals: 2 }).slice(3);
const moneyInput = (value: number) => formatCurrencyInput(value.toFixed(2));
const cents = (value: number) => Math.round(value * 100);
const collectible = (status: string) => ['PENDING', 'PARTIAL', 'OVERDUE'].includes(status);
const dueNowForLoan = (target: LoanDetail, asOf = today()) =>
  getLoanDueBreakdown(
    target.schedule,
    asOf,
    target.lateFees ?? [],
    target.graceDays ?? DEFAULT_PENDING_GRACE_DAYS,
  ).totalDueNow;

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

function asReceipt(payment: Payment): LoanDetailPayment {
  return {
    ...payment,
    paymentMethod: payment.paymentMethod ?? null,
    reference: payment.reference ?? null,
    notes: payment.notes ?? null,
  };
}

function AmountField({
  id,
  label,
  value,
  placeholder,
  onChange,
  readOnly = false,
}: {
  id: string;
  label: string;
  value: string;
  placeholder?: string;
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
        placeholder={placeholder}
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
  const from = searchParams.get('from');
  const portfolioId = searchParams.get('portfolioId');
  return (
    <PaymentSelection
      key={initialLoanId ?? 'selector'}
      initialLoanId={initialLoanId}
      renderWorkbench={(loan, onChangeLoan) => (
        <LoanPaymentWorkbench
          initialLoan={loan}
          onChangeLoan={onChangeLoan}
          from={from}
          fromPortfolioId={portfolioId}
        />
      )}
    />
  );
}

function LoanPaymentWorkbench({
  initialLoan,
  onChangeLoan,
  from,
  fromPortfolioId,
}: {
  initialLoan: LoanDetail;
  onChangeLoan: () => void;
  from: string | null;
  fromPortfolioId: string | null;
}) {
  const { can } = usePermissions();
  const canWaiveLateFees = can('payments.waiveLateFees');
  const [loan, setLoan] = useState(initialLoan);
  const [cashAccounts, setCashAccounts] = useState<CashAccountItem[]>(
    () => readClientCache<CashAccountItem[]>('cash-accounts')?.data ?? [],
  );
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [discountAmount, setDiscountAmount] = useState('');
  const [discountReason, setDiscountReason] = useState('');
  const [gpsEnabled, setGpsEnabled] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'locating' | 'ready' | 'unavailable'>('idle');
  const [gpsCoords, setGpsCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [amount, setAmount] = useState(() => {
    const initialDue = dueNowForLoan(initialLoan, today());
    return initialDue > 0 ? moneyInput(initialDue) : '';
  });
  const [applicationMode, setApplicationMode] = useState<PaymentApplicationMode>('AUTOMATIC');
  const [interestAmount, setInterestAmount] = useState('');
  const [principalAmount, setPrincipalAmount] = useState('');
  const [shiftInstallments, setShiftInstallments] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<string>(() =>
    inferDefaultPaymentMethodForPortfolio(initialLoan.portfolio),
  );
  const [paymentDate, setPaymentDate] = useState(today);
  const [affectsBalance, setAffectsBalance] = useState(true);
  const [moraEditing, setMoraEditing] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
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
  const [modal, setModal] = useState<'schedule' | 'receipts' | null>(null);
  const [receiptPayment, setReceiptPayment] = useState<LoanDetailPayment | null>(null);
  const [editingPayment, setEditingPayment] = useState<LoanDetailPayment | null>(null);
  const inFlight = useRef(false);
  const quoteInFlight = useRef(false);
  const dialogOpener = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    let active = true;
    fetchClientCache('cash-accounts', getCashAccounts, 60_000)
      .then((accounts) => {
        if (active) setCashAccounts(accounts);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const activeCashAccounts = useMemo(
    () => cashAccounts.filter((account) => account.active !== false),
    [cashAccounts],
  );
  const effectiveAccountId = useMemo(() => {
    if (activeCashAccounts.length <= 1) return undefined;
    if (
      selectedAccountId &&
      activeCashAccounts.some((account) => account.id === selectedAccountId)
    ) {
      return selectedAccountId;
    }
    return activeCashAccounts.find((account) => account.isDefault)?.id ?? activeCashAccounts[0]?.id;
  }, [activeCashAccounts, selectedAccountId]);

  function handleToggleGps() {
    if (gpsEnabled) {
      setGpsEnabled(false);
      setGpsCoords(null);
      setGpsStatus('idle');
      return;
    }
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsStatus('unavailable');
      toast.info('Ubicación GPS no disponible en este dispositivo.');
      return;
    }
    setGpsEnabled(true);
    setGpsStatus('locating');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGpsCoords({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
        setGpsStatus('ready');
      },
      () => {
        setGpsEnabled(false);
        setGpsCoords(null);
        setGpsStatus('unavailable');
        toast.info('No se concedió acceso a la ubicación GPS.');
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60_000 },
    );
  }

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
  const hasMora = originalMora > 0 || effectiveMora > 0 || lateFeeOverride !== null || moraEditing;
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
  const payoffMoraDelta = payoffQuote ? effectiveMora - Number(payoffQuote.fees) : 0;
  const reducing = applicationMode === 'REDUCE_INSTALLMENT';
  const interestNumber = parseCurrencyInput(interestAmount);
  const principalNumber = parseCurrencyInput(principalAmount);
  const effectiveApplicationMode: PaymentApplicationMode =
    reducing && shiftInstallments && canShiftSchedule && principalNumber === 0 && interestNumber > 0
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
  const payoffEconomics = payoffQuote ? computePayoffEconomics(payoffQuote, amountNumber) : null;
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
  const graceDays = loan.graceDays ?? DEFAULT_PENDING_GRACE_DAYS;
  const dueBreakdown = getLoanDueBreakdown(
    loan.schedule,
    paymentDate || today(),
    effectiveFees,
    graceDays,
  );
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
          mora: Math.max(0, Number(payoffQuote.fees) + payoffMoraDelta),
          interest: Math.max(0, payoffEconomics.agreedInterestToday - payoffMoraDelta),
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
        cents(Math.max(summary.interestOutstanding, Number(payoffQuote?.earnedInterest ?? 0))) ||
      remainingSchedule.length === 0);
  const payoffMin =
    settling && payoffQuote
      ? Math.max(
          0,
          Number(
            payoffQuote.minimumSafeTotal ??
              Number(payoffQuote.capitalOutstanding) + Number(payoffQuote.fees),
          ) + payoffMoraDelta,
        )
      : 0;
  const payoffMax =
    settling && payoffQuote
      ? Math.max(
          0,
          Math.max(
            Number(payoffQuote.remainingContractBalance ?? payoffQuote.totalToPay),
            Number(payoffQuote.protectedTotalToPay ?? payoffQuote.totalToPay),
            Number(payoffQuote.fairTotalToPay ?? payoffQuote.totalToPay),
          ) + payoffMoraDelta,
        )
      : 0;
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
  const discountNumber = canWaiveLateFees ? parseCurrencyInput(discountAmount) : 0;
  const portfolioDefaultMethod = inferDefaultPaymentMethodForPortfolio(loan.portfolio);
  const invalidDiscount =
    discountNumber < 0 ||
    !Number.isFinite(discountNumber) ||
    cents(discountNumber) > cents(totalPendingDebt);
  const canSubmit =
    loanOpen &&
    Boolean(paymentDate) &&
    !invalidAmount &&
    !invalidDiscount &&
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
    if (mode !== 'AUTOMATIC') setAdvancedOpen(true);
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
    } else setAmount(dueBreakdown.totalDueNow > 0 ? moneyInput(dueBreakdown.totalDueNow) : '');
  }
  function changeDiscountAmount(value: string) {
    setDiscountAmount(value);
    if (parseCurrencyInput(value) > 0) setAdvancedOpen(true);
  }
  function exitPayoffMode() {
    setSettling(false);
    if (applicationMode === 'PAYOFF') setApplicationMode('AUTOMATIC');
  }
  function applyPayoffStrategy(strategy: 'FAIR_DAILY' | 'PROTECTED_MINIMUM') {
    if (!payoffQuote) return;
    const baseTotal =
      strategy === 'PROTECTED_MINIMUM'
        ? Number(payoffQuote.protectedTotalToPay)
        : Number(payoffQuote.fairTotalToPay ?? payoffQuote.totalToPay);
    setSettling(true);
    setApplicationMode('PAYOFF');
    setPayoffStrategy(strategy);
    setAmount(moneyInput(Math.max(0, baseTotal + payoffMoraDelta)));
    setError(null);
  }
  function chooseCustomPayoff() {
    setSettling(true);
    setApplicationMode('PAYOFF');
    setPayoffStrategy('CUSTOM_AGREED');
    setError(null);
  }
  function updateMora(value: number | null, inputValue?: string) {
    const previousMoraCents = cents(effectiveMora);
    const nextMora = Math.max(0, value ?? originalMora);
    const nextMoraCents = cents(nextMora);
    const deltaCents = nextMoraCents - previousMoraCents;
    setLateFeeOverride(value);
    setMoraInput(inputValue ?? moneyInput(nextMora));
    if (!reducing) {
      const currentAmountCents = cents(parseCurrencyInput(amount));
      const maxAllowedCents = cents(outstandingWithoutFees) + nextMoraCents;
      if (settling) {
        // Keep payoff coherent or exit payoff mode cleanly.
        exitPayoffMode();
        if (currentAmountCents > 0) {
          const nextAmountCents = Math.max(
            0,
            Math.min(maxAllowedCents, currentAmountCents + deltaCents),
          );
          setAmount(nextAmountCents > 0 ? moneyInput(nextAmountCents / 100) : '');
        }
      } else if (currentAmountCents > 0) {
        const nextAmountCents = Math.max(
          0,
          Math.min(maxAllowedCents, currentAmountCents + deltaCents),
        );
        setAmount(nextAmountCents > 0 ? moneyInput(nextAmountCents / 100) : '');
      } else if (deltaCents > 0) {
        setAmount(moneyInput(deltaCents / 100));
      }
    }
  }
  async function settleLoan() {
    if (quoteInFlight.current || saving) return;
    setShiftInstallments(false);
    setAdvancedOpen(true);
    quoteInFlight.current = true;
    setQuoting(true);
    setError(null);
    try {
      const quote = payoffQuote ?? (await getPayoffQuote(loan.id, paymentDate));
      if (!Number.isFinite(Number(quote.totalToPay)) || Number(quote.totalToPay) <= 0)
        throw new Error('Invalid payoff quote');
      const strategy = quote.recommendedStrategy ?? 'FAIR_DAILY';
      const moraDelta = effectiveMora - originalMora;
      const basePayoffTotal =
        strategy === 'PROTECTED_MINIMUM'
          ? Number(quote.protectedTotalToPay)
          : Number(quote.fairTotalToPay ?? quote.totalToPay);
      setQuoteResult({ loan, date: paymentDate, quote });
      setPayoffStrategy(strategy);
      setApplicationMode('PAYOFF');
      setMoraInput(moneyInput(effectiveMora));
      setAmount(moneyInput(Math.max(0, basePayoffTotal + moraDelta)));
      setSettling(true);
    } catch {
      setError('No se pudo obtener el saldo exacto. Pulsa Saldar para reintentar.');
    } finally {
      quoteInFlight.current = false;
      setQuoting(false);
    }
  }
  async function refreshLoan() {
    invalidateAfterLoanMutation();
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
      const nextDue = dueNowForLoan(refreshed, paymentDate || today());
      setAmount(nextDue > 0 ? moneyInput(nextDue) : '');
      setDiscountAmount('');
      setDiscountReason('');
      setAdvancedOpen(false);
      setAffectsBalance(true);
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
    try {
      const payment = await createPayment({
        loanId: loan.id,
        clientId: loan.clientId,
        amount: amountNumber,
        paymentDate,
        paymentMethod,
        affectsBalance,
        applicationMode: effectiveApplicationMode,
        ...(lateFeeOverride !== null ? { lateFeeOverride } : {}),
        ...(canWaiveLateFees && discountNumber > 0
          ? {
              discountAmount: discountNumber,
              ...(discountReason.trim() ? { discountReason: discountReason.trim() } : {}),
            }
          : {}),
        ...(affectsBalance && effectiveAccountId ? { accountId: effectiveAccountId } : {}),
        ...(gpsEnabled && gpsCoords
          ? { latitude: gpsCoords.latitude, longitude: gpsCoords.longitude }
          : {}),
        ...(reducing
          ? effectiveApplicationMode === 'INTEREST_ONLY_SHIFT'
            ? { interestAmount: interestNumber }
            : { interestAmount: interestNumber, principalAmount: principalNumber }
          : {}),
      });
      setReceiptPayment(asReceipt(payment));
      toast.success('Cobro registrado correctamente.');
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
  const payoffEstimate = payoffQuote
    ? Math.max(0, payoffQuote.totalToPay + payoffMoraDelta)
    : summary.capitalOutstanding + summary.interestOutstanding + effectiveMora;
  const breakdownItems = [
    ['Intereses pendientes', fmt(summary.interestOutstanding)],
    ['Interés diario', payoffQuote ? `${fmt(payoffQuote.dailyInterest)} / día` : '—'],
    ['Capital pagado', fmt(summary.capitalPaid)],
    ['Interés pagado', fmt(summary.interestPaid)],
    ['Otro pagado', fmt(summary.otherPaid)],
    ['Total pagado', fmt(totalPaidAmount)],
  ] as const;
  const activeOptionsLabel =
    effectiveApplicationMode === 'PAYOFF'
      ? 'Saldar'
      : effectiveApplicationMode === 'INTEREST_ONLY_SHIFT'
        ? 'Solo interés hoy'
        : (applicationModes.find((mode) => mode.value === applicationMode)?.label ?? 'Automático');

  const isFromPayroll = from === 'nomina';
  const isFromPortfolio = from === 'cartera';
  const returnPortfolioId = fromPortfolioId || loan.portfolio?.id || null;
  const loanDetailParams = new URLSearchParams();
  if (from) loanDetailParams.set('from', from);
  if (fromPortfolioId) loanDetailParams.set('portfolioId', fromPortfolioId);
  const loanDetailHref =
    loanDetailParams.size > 0
      ? `/prestamos/${loan.id}?${loanDetailParams.toString()}`
      : `/prestamos/${loan.id}`;
  const backLink = isFromPayroll
    ? { href: '/nomina', label: 'Volver a nómina' }
    : isFromPortfolio && returnPortfolioId
      ? {
          href: `/carteras/${encodeURIComponent(returnPortfolioId)}`,
          label: 'Volver a cartera',
        }
      : { href: loanDetailHref, label: 'Volver al préstamo' };

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href={backLink.href}
            aria-label={backLink.label}
            title={backLink.label}
            className={cn(
              roundActionClass,
              'flex size-10 bg-card text-text-primary shadow-card hover:-translate-x-0.5 hover:bg-surface-subtle motion-reduce:translate-x-0',
            )}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
          </Link>
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Link
                href={`/clientes/${loan.clientId}`}
                className={`min-w-0 truncate rounded-full font-semibold text-text-secondary hover:text-primary ${actionMotionClass}`}
              >
                {clientName}
              </Link>
              {isFromPayroll || isFromPortfolio ? (
                <Link
                  href={loanDetailHref}
                  title="Ver detalle del préstamo"
                  className={`rounded-full font-semibold text-text-muted tabular-nums hover:text-primary ${actionMotionClass}`}
                >
                  #{formatLoanCode(loan.loanNumber)}
                </Link>
              ) : (
                <span className="font-semibold text-text-muted tabular-nums">
                  #{formatLoanCode(loan.loanNumber)}
                </span>
              )}
              <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${status.className}`}>
                {status.label}
              </span>
              {loan.portfolio?.name && (
                <span className="rounded-full bg-violet-100 px-2.5 py-1 font-semibold text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">
                  {loan.portfolio.name}
                </span>
              )}
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-text-primary sm:text-[28px]">
              Registrar cobro
            </h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            title="Ver cuotas"
            className={`${pillClass} ${actionMotionClass} h-11 ${roundActionTones.call}`}
            onClick={(event) => openModal('schedule', event.currentTarget)}
          >
            <ListChecks className="size-4" aria-hidden="true" />
            Ver cuotas
          </button>
          <button
            type="button"
            title="Ver recibos"
            className={`${pillClass} ${actionMotionClass} h-11 ${roundActionTones.statement}`}
            onClick={(event) => openModal('receipts', event.currentTarget)}
          >
            <ReceiptText className="size-4" aria-hidden="true" />
            Ver recibos
          </button>
          <button
            type="button"
            disabled={saving || quoting}
            className={`${pillClass} ${actionMotionClass} h-11 border border-border-soft bg-card text-text-primary shadow-card hover:bg-surface-subtle`}
            onClick={onChangeLoan}
          >
            Cambiar préstamo
          </button>
        </div>
      </header>
      {error && (
        <div role="alert" className="rounded-2xl bg-state-danger-bg p-4 text-sm text-state-danger">
          {error}
        </div>
      )}
      {refreshRequired && (
        <button
          type="button"
          disabled={saving}
          className={`${outlineClass} ${actionMotionClass}`}
          onClick={() => {
            void refreshLoan()
              .then(() => setError(null))
              .catch(() => {});
          }}
        >
          Actualizar datos del préstamo
        </button>
      )}

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,0.92fr)_minmax(0,1.28fr)]">
        <aside className="min-w-0 space-y-4">
          <header className="iwm-collection-hero-gradient relative overflow-hidden rounded-panel p-5 text-action-foreground shadow-card">
            <HeroGlows />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-16 -right-14 size-44 rounded-full border-[28px] border-white/10"
            />
            <div className="relative">
              <p className="text-xs font-medium text-white/85">Deuda total pendiente</p>
              <ScaledMoney
                value={totalPendingDebt}
                decimals={2}
                className="mt-1 block text-3xl font-extrabold tracking-tight text-white tabular-nums"
                prefixClassName="text-white/75"
              />
              {(loan.client.identification || loan.client.phone) && (
                <p className="mt-2 text-xs text-white/75">
                  {[loan.client.identification, loan.client.phone].filter(Boolean).join(' · ')}
                </p>
              )}
              <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-white/12 p-3">
                <HeroMetric label="Próxima cuota">
                  <ScaledMoney value={nextScheduled} decimals={2} />
                </HeroMetric>
                <HeroMetric
                  label={
                    <>
                      Mora actual{' '}
                      {lateFeeOverride !== null && (
                        <span className="rounded-full bg-white/15 px-1.5 py-0.5 text-xs">editada</span>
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

          <section
            aria-live="polite"
            className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
          >
            <div className="flex items-center gap-2.5">
              <span aria-hidden="true" className="h-5 w-1.5 rounded-full bg-violet-500" />
              <h2 className="text-base font-bold tracking-tight">Vista previa de aplicación</h2>
            </div>
            <div className="mt-3.5 grid grid-cols-3 gap-2">
              {[
                { label: 'Mora', value: preview.mora, tone: 'bg-rose-50 dark:bg-rose-500/10' },
                { label: 'Interés', value: preview.interest, tone: 'bg-amber-50 dark:bg-amber-500/10' },
                { label: 'Capital', value: preview.capital, tone: 'bg-emerald-50 dark:bg-emerald-500/10' },
              ].map(({ label, value, tone }) => (
                <div key={label} className={`min-w-0 rounded-2xl p-3 ${tone}`}>
                  <p className="text-xs font-medium text-text-secondary">{label}</p>
                  <ScaledMoney
                    value={Number(value)}
                    decimals={2}
                    className="mt-1 block break-words text-sm font-bold tabular-nums"
                  />
                </div>
              ))}
            </div>
            <div className="mt-2.5 flex items-center justify-between gap-3 rounded-2xl bg-sky-50 px-3.5 py-2.5 text-xs dark:bg-sky-500/10">
              <span className="font-semibold text-text-primary">
                Saldo estimado después del pago
              </span>
              <ScaledMoney
                value={estimatedBalance}
                decimals={2}
                className="shrink-0 font-bold tabular-nums"
              />
            </div>
            {reducing && (
              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border-soft pt-4 text-xs">
                <div>
                  <p className="text-text-muted">Nueva cuota estimada</p>
                  <p className="mt-1 font-bold tabular-nums">
                    {fmt(reducedPreview.estimatedNewInstallment)}
                  </p>
                </div>
                <div>
                  <p className="text-text-muted">Nuevo capital pendiente</p>
                  <p className="mt-1 font-bold tabular-nums">
                    {fmt(reducedPreview.newCapitalOutstanding)}
                  </p>
                </div>
              </div>
            )}
          </section>

          <section className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span aria-hidden="true" className="h-5 w-1.5 rounded-full bg-sky-500" />
                <h2 className="text-base font-bold tracking-tight">Resumen del préstamo</h2>
              </div>
              <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary tabular-nums">
                {monthlyRateLabel} mensual
              </span>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl bg-surface-subtle px-3.5 py-2.5 text-xs text-text-secondary">
              <span className="font-semibold text-text-primary">
                {getLoanTypeLabel(loan.interestType, loan.interestRate)}
              </span>
              <span aria-hidden="true">·</span>
              <span>{frequencyLabels[loan.paymentFreq] ?? loan.paymentFreq}</span>
              <span aria-hidden="true">·</span>
              <span>Inicio {fmtDate(loan.startDate)}</span>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="rounded-2xl bg-violet-50 p-3.5 dark:bg-violet-500/10">
                <p className="text-xs font-semibold text-text-muted">Capital pendiente</p>
                <p className="mt-1 text-base font-bold">
                  <ScaledMoney value={summary.capitalOutstanding} decimals={2} />
                </p>
                <p className="mt-1 text-xs text-text-muted tabular-nums">
                  Prestado: {fmt(loan.principal)}
                </p>
              </div>
              <div className="rounded-2xl bg-emerald-50 p-3.5 dark:bg-emerald-500/10">
                <p className="text-xs font-semibold text-primary">Saldo actual para saldar</p>
                <p className="mt-1 text-base font-bold">
                  <ScaledMoney value={payoffEstimate} decimals={2} />
                </p>
                <p className="mt-1 text-xs text-text-secondary tabular-nums">
                  {payoffQuote
                    ? `Interés hoy: ${fmt(payoffQuote.earnedInterest)} (${payoffQuote.daysGenerated}d)`
                    : 'Calculando interés al día…'}
                </p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border-soft pt-3 text-xs">
              <span className="text-text-muted">Último pago</span>
              <span className="font-semibold tabular-nums">
                {latestPayment
                  ? `${fmtDate(latestPayment.paymentDate)} · ${fmt(latestPayment.amount)}`
                  : 'Sin pagos registrados'}
              </span>
            </div>
            <button
              type="button"
              aria-expanded={detailsOpen}
              aria-controls="loan-summary-breakdown"
              onClick={() => setDetailsOpen((value) => !value)}
              className={`mt-3 flex w-full items-center justify-between rounded-xl px-2 py-1.5 text-xs font-semibold text-text-secondary hover:bg-surface-subtle hover:text-primary ${actionMotionClass}`}
            >
              <span>
                {detailsOpen ? 'Ocultar desglose completo' : 'Ver desglose completo'}
              </span>
              <ChevronDown
                className={`size-3.5 transition-transform ${detailsOpen ? 'rotate-180' : ''}`}
              />
            </button>
            {detailsOpen && (
              <dl
                id="loan-summary-breakdown"
                className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-border-soft pt-3"
              >
                {breakdownItems.map(([label, value]) => (
                  <div key={label} className="min-w-0 rounded-xl bg-surface-subtle p-3">
                    <dt className="text-xs text-text-muted">{label}</dt>
                    <dd className="mt-0.5 break-words text-[13px] font-bold tabular-nums">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            {!payoffQuote && (
              <p className="mt-3 text-xs text-text-muted">
                {quoteState?.error ?? 'Consultando cotización de saldo…'} El saldo mostrado es una
                estimación; usa Saldar para obtener el monto exacto.
              </p>
            )}
          </section>
        </aside>

        <form onSubmit={handleSubmit} className="min-w-0 space-y-4">
          <div className="space-y-4 rounded-panel bg-card p-5 shadow-card sm:p-6 dark:ring-1 dark:ring-white/5">
            <RecentPaymentBanner
              match={loanOpen ? recentPayment : null}
              currentAmount={amountNumber}
            />
            <fieldset
              disabled={saving || quoting || refreshRequired}
              className="min-w-0 space-y-5 disabled:opacity-60"
            >
              <section className="space-y-3" aria-label="Monto del cobro">
                <div className="flex items-center gap-2.5">
                  <span aria-hidden="true" className="h-5 w-1.5 rounded-full bg-action-primary" />
                  <h2 className="text-base font-bold tracking-tight">Monto del cobro</h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {dueBreakdown.totalDueNow === 0 ? (
                    <span className="rounded-full bg-state-success-bg px-2.5 py-1 text-[11px] font-semibold text-state-success">
                      Al día · Sin deuda pendiente ni atrasada
                    </span>
                  ) : (
                    <>
                      {dueBreakdown.overdueAmount > 0 && (
                        <span className="rounded-full bg-state-warning-bg px-2.5 py-1 text-[11px] font-semibold text-state-warning tabular-nums">
                          Atrasado: {fmt(dueBreakdown.overdueAmount)}
                        </span>
                      )}
                      {dueBreakdown.pendingAmount > 0 && (
                        <span className="rounded-full bg-state-info-bg px-2.5 py-1 text-[11px] font-semibold text-state-info tabular-nums">
                          Pendiente: {fmt(dueBreakdown.pendingAmount)}
                        </span>
                      )}
                    </>
                  )}
                  {dueBreakdown.upcomingAmount > 0 && (
                    <button
                      type="button"
                      title="Incluir la cuota próxima"
                      onClick={() => {
                        exitPayoffMode();
                        setAmount(
                          moneyInput(dueBreakdown.totalDueNow + dueBreakdown.upcomingAmount),
                        );
                      }}
                      className={`rounded-full bg-surface-subtle px-2.5 py-1 text-[11px] font-semibold text-text-secondary hover:bg-surface-muted-ui tabular-nums ${actionMotionClass}`}
                    >
                      Próximo
                      {dueBreakdown.upcomingDueDate
                        ? ` (${fmtDate(dueBreakdown.upcomingDueDate)})`
                        : ''}
                      : {fmt(dueBreakdown.upcomingAmount)}
                    </button>
                  )}
                </div>
                <label
                  htmlFor="payment-amount"
                  className="block space-y-2 text-[13px] font-semibold"
                >
                  <span>Total a pagar (RD$)</span>
                  <input
                    id="payment-amount"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder={dueBreakdown.totalDueNow === 0 ? 'Sin monto vencido' : '0.00'}
                    className={cn(
                      polymetInputClass,
                      'h-14 rounded-2xl text-2xl font-extrabold tracking-tight tabular-nums',
                      amountNumber > 0 && 'iwm-debt-blink',
                    )}
                    value={reducing ? moneyInput(amountNumber) : amount}
                    readOnly={reducing}
                    onChange={(event) => {
                      const value = formatCurrencyInput(event.target.value);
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
                </label>
                <span className="sr-only" aria-live="polite">
                  Monto digitado: {formatDop(amountNumber, { space: true })}
                </span>
                {!reducing && (
                  <div className="flex flex-wrap gap-2">
                    {[
                      ...(dueBreakdown.totalDueNow > 0
                        ? [{ label: 'Ponerse al día', value: dueBreakdown.totalDueNow }]
                        : []),
                      ...(dueBreakdown.totalDueNow > 0 && dueBreakdown.upcomingAmount > 0
                        ? [
                            {
                              label: 'Al día + Próximo',
                              value: dueBreakdown.totalDueNow + dueBreakdown.upcomingAmount,
                            },
                          ]
                        : []),
                      ...(nextScheduled > 0
                        ? [{ label: 'Próxima cuota', value: nextScheduled }]
                        : []),
                      { label: 'Deuda total', value: totalPendingDebt },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        className={`${pillClass} ${actionMotionClass} bg-primary-soft text-primary hover:bg-primary-border`}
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
                {settling && payoffQuote && payoffEconomics && (
                  <LoanPayoffAssistantCard
                    payoffQuote={payoffQuote}
                    payoffEconomics={payoffEconomics}
                    payoffStrategy={payoffStrategy}
                    amountNumber={amountNumber}
                    payoffMin={payoffMin}
                    payoffMax={payoffMax}
                    onExitPayoffMode={exitPayoffMode}
                    onApplyPayoffStrategy={applyPayoffStrategy}
                    onChooseCustomPayoff={chooseCustomPayoff}
                  />
                )}
                {reducing && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                    {principalNumber === 0 && interestNumber > 0 && canShiftSchedule && (
                      <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-border-soft bg-surface-subtle/60 p-3.5">
                        <input
                          type="checkbox"
                          checked={shiftInstallments}
                          onChange={(event) => setShiftInstallments(event.target.checked)}
                          className="peer sr-only"
                        />
                        <span
                          aria-hidden="true"
                          className={`relative mt-0.5 flex h-6 w-11 shrink-0 items-center rounded-full transition peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary ${shiftInstallments ? 'bg-action-primary' : 'bg-border-soft'}`}
                        >
                          <span
                            className={`absolute left-0 top-1 size-4 rounded-full bg-card shadow-sm transition ${shiftInstallments ? 'translate-x-6' : 'translate-x-1'}`}
                          />
                        </span>
                        <span>
                          <span className="block text-[13px] font-bold">
                            Correr las cuotas pendientes un periodo
                          </span>
                          <span className="mt-1 block text-xs text-text-secondary">
                            Registra hoy el interés corrido y mueve las cuotas completas al
                            siguiente periodo.
                          </span>
                        </span>
                      </label>
                    )}
                  </div>
                )}
                {settling && (
                  <p role="status" className="text-xs font-semibold text-primary">
                    Saldo exacto cotizado al {fmtDate(paymentDate)}. Confirma con Procesar pago.
                  </p>
                )}
                {settling && payoffQuote ? (
                  invalidAmount && amountNumber < payoffMin ? (
                    <p className="text-xs text-state-danger">
                      El monto no puede ser menor al capital pendiente más la mora (RD${' '}
                      {fmtNumber(payoffMin)}).
                    </p>
                  ) : invalidAmount && amountNumber > payoffMax ? (
                    <p className="text-xs text-state-danger">
                      El monto supera el balance restante del contrato (RD$ {fmtNumber(payoffMax)}).
                    </p>
                  ) : null
                ) : invalidAmount && amountNumber > 0 ? (
                  <p className="text-xs text-state-danger">El monto supera la deuda pendiente.</p>
                ) : null}
                {invalidReduction && (
                  <p className="text-xs text-state-danger">
                    Ingresa capital mayor que cero sin superar el capital ni los intereses
                    pendientes; debe haber cuotas pendientes.
                  </p>
                )}
              </section>

              {hasMora && (
                <section
                  className="space-y-3 border-t border-border-soft pt-4"
                  aria-label="Ajuste de mora"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-rose-50/75 px-4 py-3 dark:bg-rose-500/10">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-semibold">Mora pendiente</span>
                      <span
                        className={`font-bold tabular-nums ${effectiveMora > 0 ? 'text-state-danger' : 'text-text-primary'}`}
                      >
                        {formatDop(effectiveMora, { space: true })}
                      </span>
                    </div>
                    <button
                      type="button"
                      aria-label="Editar mora"
                      aria-expanded={moraEditing}
                      aria-controls="mora-editor"
                      className={`${pillClass} ${actionMotionClass} bg-card text-primary shadow-soft`}
                      onClick={() => setMoraEditing((value) => !value)}
                    >
                      <Pencil className="size-3.5" />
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
                      <div className="flex flex-wrap gap-2">
                        {[
                          { label: '-25%', factor: 0.75 },
                          { label: '-50%', factor: 0.5 },
                          { label: 'Exonerar (RD$ 0)', factor: 0 },
                        ].map(({ label, factor }) => (
                          <button
                            key={label}
                            type="button"
                            className={`${pillClass} ${actionMotionClass} bg-state-danger-bg text-state-danger`}
                            onClick={() =>
                              updateMora(Math.round(originalMora * factor * 100) / 100)
                            }
                          >
                            {label}
                          </button>
                        ))}
                        {lateFeeOverride !== null && (
                          <button
                            type="button"
                            className={`${outlineClass} ${actionMotionClass}`}
                            onClick={() => updateMora(null)}
                          >
                            Restaurar original
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </section>
              )}

              <fieldset className="space-y-3 border-t border-border-soft pt-4">
                <legend className="mb-3 flex flex-wrap items-center gap-2 text-[13px] font-bold">
                  Método de pago
                  {portfolioDefaultMethod !== 'Efectivo' && loan.portfolio?.name && (
                    <span className="rounded-full bg-primary-soft px-2.5 py-1 text-[11px] font-semibold text-primary">
                      Por defecto · {loan.portfolio.name}
                    </span>
                  )}
                </legend>
                <div className="flex flex-wrap gap-2">
                  {paymentMethods.map(({ label, icon: Icon }) => (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={paymentMethod === label}
                      onClick={() => setPaymentMethod(label)}
                      className={`${pillClass} ${actionMotionClass} ${paymentMethod === label ? 'bg-action-primary text-action-foreground shadow-sm shadow-emerald-500/20' : 'bg-surface-subtle text-text-primary hover:bg-surface-muted-ui'}`}
                    >
                      <Icon className="size-3.5" />
                      {label}
                    </button>
                  ))}
                </div>
              </fieldset>

              <section
                className="space-y-3 border-t border-border-soft pt-4"
                aria-label="Fecha, Caja y GPS"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                  <div className="min-w-0 space-y-2">
                    <label htmlFor="payment-date" className="text-[13px] font-semibold">
                      Fecha del cobro
                    </label>
                    <DatePickerInput
                      id="payment-date"
                      value={paymentDate}
                      onChange={(value) => {
                        setPaymentDate(value);
                        if (settling) {
                          const nextDue = dueNowForLoan(loan, value);
                          setAmount(nextDue > 0 ? moneyInput(nextDue) : '');
                        }
                        exitPayoffMode();
                      }}
                      className={polymetInputClass}
                    />
                  </div>
                  <CountInCashToggle
                    checked={affectsBalance}
                    onChange={setAffectsBalance}
                    disabled={saving || quoting || refreshRequired}
                    direction="in"
                  />
                </div>
                {activeCashAccounts.length > 1 && affectsBalance && (
                  <fieldset className="space-y-2">
                    <legend className="text-[13px] font-semibold">Cuenta destino</legend>
                    <div className="flex flex-wrap gap-2">
                      {activeCashAccounts.map((account) => {
                        const selected = effectiveAccountId === account.id;
                        const AccountIcon = account.type === 'BANK' ? Landmark : Banknote;
                        return (
                          <button
                            key={account.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => setSelectedAccountId(account.id)}
                            className={`${pillClass} ${actionMotionClass} ${selected ? 'bg-action-primary text-action-foreground shadow-action' : 'bg-surface-subtle text-text-secondary hover:bg-surface-muted-ui'}`}
                          >
                            <AccountIcon className="size-3.5" />
                            {account.name}
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                )}
              </section>

              <section className="border-t border-border-soft pt-4">
                <button
                  type="button"
                  aria-expanded={advancedOpen}
                  aria-controls="payment-options"
                  onClick={() => setAdvancedOpen((value) => !value)}
                  className={`flex w-full flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface-subtle px-4 py-3 text-left hover:bg-surface-muted-ui ${actionMotionClass}`}
                >
                  <span className="text-[13px] font-bold">Opciones de cobro</span>
                  <span className="flex items-center gap-2">
                    <span className="rounded-full bg-card px-2.5 py-1 text-[11px] font-semibold text-text-secondary shadow-soft">
                      {activeOptionsLabel}
                      {discountNumber > 0 ? ` · Descuento ${fmt(discountNumber)}` : ''}
                      {gpsEnabled && gpsStatus === 'ready' ? ' · GPS activo' : ''}
                    </span>
                    <ChevronDown
                      className={`size-4 transition-transform ${advancedOpen ? 'rotate-180' : ''}`}
                    />
                  </span>
                </button>
                {advancedOpen && (
                  <div id="payment-options" className="mt-4 space-y-4">
                    <fieldset>
                      <legend className="mb-3 text-[13px] font-bold">Aplicación del pago</legend>
                      <div className="grid gap-2 sm:grid-cols-3">
                        {applicationModes.map((mode) => (
                          <button
                            type="button"
                            key={mode.value}
                            aria-pressed={applicationMode === mode.value}
                            onClick={() => changeMode(mode.value)}
                            className={`rounded-2xl border p-3 text-left ${actionMotionClass} ${applicationMode === mode.value ? 'border-violet-300 bg-violet-50 ring-2 ring-violet-500/20 dark:border-violet-500/40 dark:bg-violet-500/15' : 'border-border-soft bg-surface-subtle/60 hover:border-violet-300 dark:hover:border-violet-500/40'}`}
                          >
                            <span className="block text-xs font-bold">{mode.label}</span>
                            <span className="mt-1 block text-[11px] leading-4 text-text-secondary">
                              {mode.description}
                            </span>
                          </button>
                        ))}
                      </div>
                    </fieldset>
                    {canWaiveLateFees && (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <AmountField
                          id="payment-discount-amount"
                          label="Descuento en recibo (RD$)"
                          value={discountAmount}
                          placeholder="0.00"
                          onChange={changeDiscountAmount}
                        />
                        <label
                          htmlFor="payment-discount-reason"
                          className="block space-y-2 text-[13px] font-semibold"
                        >
                          <span>Motivo</span>
                          <input
                            id="payment-discount-reason"
                            type="text"
                            placeholder="Nota en recibo · la mora se edita arriba"
                            value={discountReason}
                            onChange={(event) => setDiscountReason(event.target.value)}
                            className={polymetInputClass}
                          />
                        </label>
                        {invalidDiscount && (
                          <p className="text-xs text-state-danger sm:col-span-2">
                            El descuento no puede superar la deuda pendiente.
                          </p>
                        )}
                      </div>
                    )}
                    {!hasMora && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface-subtle px-4 py-3">
                        <div className="flex items-center gap-2 text-[13px] font-semibold">
                          <Pencil className="size-3.5 text-text-muted" />
                          Ajuste de mora
                        </div>
                        <button
                          type="button"
                          className={`${pillClass} ${actionMotionClass} bg-card text-primary shadow-soft`}
                          onClick={() => setMoraEditing(true)}
                        >
                          <Pencil className="size-3.5" />
                          Agregar / editar mora
                        </button>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface-subtle px-4 py-3">
                      <div className="flex items-center gap-2 text-[13px] font-semibold">
                        <MapPin className="size-3.5 text-text-muted" />
                        Ubicación GPS
                      </div>
                      <button
                        type="button"
                        aria-pressed={gpsEnabled}
                        onClick={handleToggleGps}
                        title={
                          gpsCoords
                            ? `Lat ${gpsCoords.latitude.toFixed(5)}, Lng ${gpsCoords.longitude.toFixed(5)}`
                            : 'Adjuntar coordenadas GPS del cobro'
                        }
                        className={`${pillClass} ${actionMotionClass} ${gpsEnabled && gpsStatus === 'ready' ? 'bg-action-primary text-action-foreground shadow-action' : gpsStatus === 'locating' ? 'bg-primary-soft text-primary' : 'bg-card text-text-secondary shadow-soft hover:bg-surface-muted-ui'}`}
                      >
                        <MapPin className="size-3.5" />
                        {gpsStatus === 'locating'
                          ? 'GPS…'
                          : gpsEnabled && gpsStatus === 'ready'
                            ? 'GPS activo'
                            : 'GPS'}
                      </button>
                    </div>
                  </div>
                )}
              </section>
            </fieldset>
            {!loanOpen && (
              <p role="status" className="text-sm text-text-muted">
                Este préstamo no admite nuevos cobros.
              </p>
            )}
          </div>

          <section
            aria-label="Acciones de cobro"
            className="rounded-panel bg-card p-4 shadow-card dark:ring-1 dark:ring-white/5"
          >
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={!canSubmit}
                className={`${pillClass} h-11 flex-1 justify-center px-6 shadow-md shadow-emerald-500/25 sm:flex-none ${buttonVariants.primary}`}
              >
                <CheckCircle2 className="size-4" />
                {saving ? 'Procesando…' : 'Procesar pago'}
                <ShortcutBadge keys={['Mod', 'Enter']} tone="onPrimary" />
              </button>
              <button
                type="button"
                disabled={saving || quoting || refreshRequired || !loanOpen || !paymentDate}
                onClick={() => {
                  void settleLoan();
                }}
                className={`${pillClass} ${actionMotionClass} bg-primary-soft text-primary hover:bg-primary-border`}
              >
                <CircleDollarSign className="size-4" />
                {quoting ? 'Cotizando…' : 'Saldar'}
              </button>
              <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
                {payoffQuote && payoffQuote.earnedInterest > 0 && !settling && (
                  <button
                    type="button"
                    disabled={saving || quoting || refreshRequired || !loanOpen}
                    onClick={() => {
                      setAdvancedOpen(true);
                      const earned = Number(payoffQuote.earnedInterest);
                      exitPayoffMode();
                      setApplicationMode('REDUCE_INSTALLMENT');
                      setInterestAmount(moneyInput(earned));
                      setPrincipalAmount(moneyInput(0));
                      setAmount(moneyInput(earned + effectiveMora));
                      setShiftInstallments(canShiftSchedule);
                      setError(null);
                    }}
                    className={`${pillClass} ${actionMotionClass} bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-500/10 dark:text-amber-300 dark:hover:bg-amber-500/20`}
                  >
                    <CircleDollarSign className="size-4" />
                    Solo interés hoy
                  </button>
                )}
                <Link
                  href={`/prestamos/${loan.id}?agreement=1`}
                  className={`${pillClass} ${actionMotionClass} bg-violet-50 text-violet-700 hover:bg-violet-100 dark:bg-violet-500/10 dark:text-violet-300 dark:hover:bg-violet-500/20`}
                >
                  <Handshake className="size-4" />
                  Acuerdo de pago
                </Link>
              </div>
            </div>
          </section>
        </form>
      </div>
      <LoanPaymentInspectModal
        modal={modal}
        loan={loan}
        clientName={clientName}
        saving={saving}
        refreshRequired={refreshRequired}
        onClose={() => setModal(null)}
        onRestoreFocus={() => dialogOpener.current?.focus()}
        onViewReceipt={(payment) => setReceiptPayment(payment)}
        onEditPayment={(payment) => setEditingPayment(payment)}
      />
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
        paymentSequence={
          receiptPayment ? getLoanPaymentSequence(loan.payments, receiptPayment.id) : undefined
        }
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
          toast.success('Recibo actualizado correctamente.');
        }}
      />
    </div>
  );
}

function HeroMetric({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium text-white/75">{label}</p>
      <div className="mt-0.5 break-words text-sm font-bold tabular-nums sm:text-base">{children}</div>
    </div>
  );
}
