'use client';

import { PagePanelSkeleton } from '@/components/ui/polymet-skeleton';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { findRecentPayment } from '@/lib/recent-payment-guard';
import { RecentPaymentBanner, RecentPaymentConfirmModal } from '@/components/ui/recent-payment-guard-ui';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { polymetInputClass } from '@/components/ui/polymet-form-primitives';
import { CountInCashToggle } from '@/components/ui/count-in-cash-toggle';
import {
  ArrowDownRight,
  ArrowLeftRight,
  ArrowRight,
  Banknote,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  FileText,
} from 'lucide-react';
import { formatInvestmentCode } from '@/lib/codes';
import { getInvestment, withdrawInvestmentCapital } from '@/lib/api/investments';
import { createInvestorPayment } from '@/lib/api/investor-payments';
import { formatDop, formatCurrencyInput, parseCurrencyInput } from '@/lib/currency';
import { invalidateAfterInvestorMutation } from '@/lib/cache-invalidation';
import { fetchClientCache, readClientCache, writeClientCache } from '@/lib/client-cache';
import { formatBusinessDateInput } from '@/lib/date-format';
import type {
  InvestorInvestmentDetail,
  InvestorInvestmentMovementItem,
  InvestorItem,
  InvestorPaymentItem,
} from '@inversiones/shared';
import { simulateInvestorPaymentAllocation } from './investor-payment-allocation.helpers';
import { getScheduledWithdrawalTiming } from './investors-panel.helpers';

const fmt = (n: number | string) => formatDop(n, { decimals: 2 });
const MONTHS = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const PAYMENT_METHODS = [
  { value: 'Efectivo', label: 'Efectivo', icon: Banknote },
  { value: 'Transferencia', label: 'Transferencia', icon: ArrowLeftRight },
  { value: 'Cheque', label: 'Cheque', icon: FileText },
  { value: 'Tarjeta', label: 'Tarjeta', icon: CreditCard },
] as const;

const currentYear = new Date().getFullYear();
const currentMonth = new Date().getMonth() + 1;

export interface InvestorWithdrawalReceiptData {
  movement: InvestorInvestmentMovementItem;
  investment: InvestorInvestmentDetail;
  previousCapital: number;
  previousMonthlyPayment: number;
  resultingCapital: number;
  resultingMonthlyPayment: number;
  interestPayment?: InvestorPaymentItem | null;
}

interface InvestorPaymentFormProps {
  investmentId?: string | null;
  initialIncludeCapitalWithdrawal?: boolean;
  embedded?: boolean;
  onClose?: () => void;
  onBusyChange?: (busy: boolean) => void;
  onUncertainChange?: (uncertain: boolean) => void;
  onPaid?: (payment: InvestorPaymentItem, investment: InvestorInvestmentDetail) => void;
  onWithdrawn?: (receipt: InvestorWithdrawalReceiptData) => void;
}

export function InvestorPaymentForm({
  investmentId,
  initialIncludeCapitalWithdrawal = false,
  embedded = false,
  onClose,
  onBusyChange,
  onUncertainChange,
  onPaid,
  onWithdrawn,
}: InvestorPaymentFormProps) {
  const cachedInvestment = investmentId
    ? readClientCache<InvestorInvestmentDetail>(`investment:${investmentId}`)?.data ?? null
    : null;
  const [investor, setInvestor] = useState<InvestorItem | null>(
    cachedInvestment?.investor ?? null,
  );
  const [investment, setInvestment] = useState<InvestorInvestmentDetail | null>(cachedInvestment);
  const [loading, setLoading] = useState(Boolean(investmentId && !cachedInvestment));
  const [payments, setPayments] = useState<InvestorPaymentItem[]>(cachedInvestment?.payments ?? []);

  const requestId = useRef<string | null>(null);

  const [periodMonth, setPeriodMonth] = useState(
    cachedInvestment?.currentPeriodMonth ?? currentMonth,
  );
  const [periodYear, setPeriodYear] = useState(cachedInvestment?.currentPeriodYear ?? currentYear);
  const [amount, setAmount] = useState(() =>
    cachedInvestment?.pendingAmount
      ? formatCurrencyInput(String(cachedInvestment.pendingAmount))
      : '',
  );
  const [paymentDate, setPaymentDate] = useState(() => formatBusinessDateInput());
  const [paymentMethod, setPaymentMethod] = useState<string>(PAYMENT_METHODS[0].value);
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [affectsBalance, setAffectsBalance] = useState(true);
  const [allowCustomInterest, setAllowCustomInterest] = useState(false);
  const [includeCapitalWithdrawal, setIncludeCapitalWithdrawal] = useState(
    initialIncludeCapitalWithdrawal,
  );
  const [capitalWithdrawalAmount, setCapitalWithdrawalAmount] = useState(() => {
    if (!initialIncludeCapitalWithdrawal || !cachedInvestment) return '';
    const defaultCap =
      cachedInvestment.scheduledWithdrawalAmount != null &&
      cachedInvestment.scheduledWithdrawalAmount > 0
        ? cachedInvestment.scheduledWithdrawalAmount
        : Number(cachedInvestment.capital);
    return defaultCap > 0 ? formatCurrencyInput(String(defaultCap)) : '';
  });

  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const [confirmDuplicateOpen, setConfirmDuplicateOpen] = useState(false);
  const recentPayment = useMemo(
    () => findRecentPayment(payments, { targetDate: paymentDate }),
    [payments, paymentDate],
  );
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [createdPayment, setCreatedPayment] = useState<InvestorPaymentItem | null>(null);
  const [createdWithdrawalReceipt, setCreatedWithdrawalReceipt] =
    useState<InvestorWithdrawalReceiptData | null>(null);

  const applyInvestmentState = useCallback(
    (invst: InvestorInvestmentDetail) => {
      setInvestment(invst);
      setAmount(invst.pendingAmount ? formatCurrencyInput(String(invst.pendingAmount)) : '');
      setSubmitted(false);
      setError(null);
      setCreatedPayment(null);
      setCreatedWithdrawalReceipt(null);
      requestId.current = null;
      if (invst.currentPeriodMonth && invst.currentPeriodYear) {
        setPeriodMonth(invst.currentPeriodMonth);
        setPeriodYear(invst.currentPeriodYear);
      }
      if (
        initialIncludeCapitalWithdrawal &&
        invst.status === 'ACTIVE' &&
        Number(invst.capital) > 0
      ) {
        setIncludeCapitalWithdrawal(true);
        const defaultCap =
          invst.scheduledWithdrawalAmount != null && invst.scheduledWithdrawalAmount > 0
            ? invst.scheduledWithdrawalAmount
            : Number(invst.capital);
        setCapitalWithdrawalAmount(defaultCap > 0 ? formatCurrencyInput(String(defaultCap)) : '');
      } else if (invst.status !== 'ACTIVE' || Number(invst.capital) <= 0) {
        setIncludeCapitalWithdrawal(false);
        setCapitalWithdrawalAmount('');
      }
    },
    [initialIncludeCapitalWithdrawal],
  );

  // Hydrate the investment supplied by the payment dialog.
  useEffect(() => {
    let active = true;

    async function loadInvestment() {
      if (!investmentId) return;
      const cached = readClientCache<InvestorInvestmentDetail>(`investment:${investmentId}`);
      if (cached) {
        applyInvestmentState(cached.data);
        setInvestor(cached.data.investor ?? null);
        setPayments(cached.data.payments ?? []);
        setLoading(false);
      }

      try {
        const detail = cached && !cached.stale
          ? cached.data
          : await fetchClientCache(
              `investment:${investmentId}`,
              () => getInvestment(investmentId),
              30_000,
            );
        if (!active) return;
        applyInvestmentState(detail);
        setInvestor(detail.investor ?? null);
        setPayments(detail.payments ?? []);
      } catch {
        if (active && !cached) {
          setInvestment(null);
          setError('No se pudo cargar la inversión seleccionada.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadInvestment();
    return () => { active = false; };
  }, [investmentId, applyInvestmentState]);

  const cuota = investment ? Number(investment.monthlyPayment) : 0;
  const currentCapital = investment ? Number(investment.capital) : 0;
  const currentRate = investment ? Number(investment.rate) : 0;
  const pendingAmount = investment?.pendingAmount ?? 0;
  const amountNumber = amount.trim() ? parseCurrencyInput(amount) : 0;
  const safeAmount = Number.isFinite(amountNumber) && amountNumber > 0 ? amountNumber : 0;
  const capitalWithdrawalNumber = capitalWithdrawalAmount.trim()
    ? parseCurrencyInput(capitalWithdrawalAmount)
    : 0;
  const safeCapitalWithdrawal =
    includeCapitalWithdrawal &&
    Number.isFinite(capitalWithdrawalNumber) &&
    capitalWithdrawalNumber > 0
      ? capitalWithdrawalNumber
      : 0;
  const exceedsCapital =
    includeCapitalWithdrawal &&
    Number.isFinite(capitalWithdrawalNumber) &&
    Math.round(capitalWithdrawalNumber * 100) > Math.round(currentCapital * 100);
  const invalidCapitalWithdrawal =
    submitted &&
    includeCapitalWithdrawal &&
    (!Number.isFinite(capitalWithdrawalNumber) ||
      capitalWithdrawalNumber <= 0 ||
      exceedsCapital);
  const resultingCapital =
    includeCapitalWithdrawal && safeCapitalWithdrawal > 0 && !exceedsCapital
      ? Math.max(0, Math.round((currentCapital - safeCapitalWithdrawal) * 100) / 100)
      : currentCapital;
  const resultingMonthlyPayment =
    resultingCapital > 0 ? Math.round(resultingCapital * currentRate) / 100 : 0;
  const isFullCapitalWithdrawal =
    includeCapitalWithdrawal &&
    safeCapitalWithdrawal > 0 &&
    Math.round(safeCapitalWithdrawal * 100) === Math.round(currentCapital * 100);
  const totalDeliveryAmount =
    Math.round((safeAmount + safeCapitalWithdrawal) * 100) / 100;
  const customInterestActive = allowCustomInterest || includeCapitalWithdrawal;
  const allocationPreview = useMemo(
    () => simulateInvestorPaymentAllocation(investment?.pendingPeriods ?? [], safeAmount),
    [investment?.pendingPeriods, safeAmount],
  );
  const exceedsPending =
    !customInterestActive &&
    Number.isFinite(amountNumber) &&
    Math.round(amountNumber * 100) > Math.round(pendingAmount * 100);
  const invalidAmount =
    submitted &&
    (includeCapitalWithdrawal
      ? !Number.isFinite(amountNumber) || amountNumber < 0
      : !Number.isFinite(amountNumber) || amountNumber <= 0 || exceedsPending);
  const scheduledWithdrawalMeta =
    investment?.status === 'ACTIVE' && investment.scheduledWithdrawalDate
      ? getScheduledWithdrawalTiming(investment.scheduledWithdrawalDate)
      : null;

  function applyPreset(value: number) {
    const capped = customInterestActive
      ? Math.max(0, value)
      : Math.min(Math.max(0, value), pendingAmount);
    setAmount(capped > 0 ? formatCurrencyInput(String(capped)) : '');
    setError(null);
  }

  function enableCapitalWithdrawalWithAmount(targetAmount: number) {
    setIncludeCapitalWithdrawal(true);
    setCapitalWithdrawalAmount(
      targetAmount > 0 ? formatCurrencyInput(String(targetAmount)) : '',
    );
    setError(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    setError(null);
    if (!investor || !investment) return;
    if (includeCapitalWithdrawal) {
      if (
        !Number.isFinite(capitalWithdrawalNumber) ||
        capitalWithdrawalNumber <= 0 ||
        exceedsCapital ||
        !paymentDate
      ) {
        setError(
          `Ingresa un monto de capital a devolver válido (máximo ${fmt(currentCapital)}).`,
        );
        return;
      }
      if (!Number.isFinite(amountNumber) || amountNumber < 0) {
        setError('El monto de interés acordado debe ser cero o mayor.');
        return;
      }
    } else if (
      !Number.isFinite(amountNumber) ||
      amountNumber <= 0 ||
      exceedsPending ||
      !paymentDate
    ) {
      setError(
        customInterestActive
          ? 'Ingresa un monto de interés acordado mayor que cero.'
          : 'Ingresa un monto mayor que cero y que no supere el interés pendiente.',
      );
      return;
    }
    if (saving || createdPayment || createdWithdrawalReceipt || inFlight.current) return;
    if (recentPayment) {
      setConfirmDuplicateOpen(true);
      return;
    }
    void executePayment();
  }

  async function executePayment() {
    if (
      !investor ||
      !investment ||
      saving ||
      createdPayment ||
      createdWithdrawalReceipt ||
      inFlight.current
    ) {
      return;
    }
    if (!paymentDate) return;
    if (includeCapitalWithdrawal) {
      if (
        !Number.isFinite(capitalWithdrawalNumber) ||
        capitalWithdrawalNumber <= 0 ||
        exceedsCapital ||
        !Number.isFinite(amountNumber) ||
        amountNumber < 0
      ) {
        return;
      }
    } else if (!Number.isFinite(amountNumber) || amountNumber <= 0 || exceedsPending) {
      return;
    }

    setConfirmDuplicateOpen(false);
    inFlight.current = true;
    requestId.current ??= crypto.randomUUID();

    setSaving(true);
    onBusyChange?.(true);
    try {
      if (includeCapitalWithdrawal) {
        const previousCapital = currentCapital;
        const previousMonthlyPayment = cuota;
        const previousPaymentIds = new Set(payments.map((item) => item.id));
        const previousMovementIds = new Set((investment.movements ?? []).map((item) => item.id));
        const updated = await withdrawInvestmentCapital(investment.id, {
          amount: Math.round(capitalWithdrawalNumber * 100) / 100,
          movementDate: paymentDate,
          interestAmount: safeAmount > 0 ? Math.round(safeAmount * 100) / 100 : undefined,
          paymentMethod,
          reference: reference.trim() || undefined,
          notes: notes.trim() || undefined,
          affectsBalance,
          requestId: requestId.current,
          clearScheduledWithdrawal: true,
        });
        setUncertain(false);
        onUncertainChange?.(false);
        invalidateAfterInvestorMutation({ investorId: investor.id, investmentId: investment.id });
        writeClientCache(`investment:${investment.id}`, updated, 30_000);
        setInvestment(updated);
        setPayments(updated.payments ?? payments);
        const createdMovement =
          updated.movements?.find((item) => !previousMovementIds.has(item.id)) ??
          updated.movements?.[0];
        const createdInterestPayment =
          safeAmount > 0
            ? (updated.payments?.find((item) => !previousPaymentIds.has(item.id)) ??
              updated.payments?.[0] ??
              null)
            : null;
        if (createdMovement) {
          const receiptData: InvestorWithdrawalReceiptData = {
            movement: createdMovement,
            investment: updated,
            previousCapital,
            previousMonthlyPayment,
            resultingCapital: Number(updated.capital),
            resultingMonthlyPayment: Number(updated.monthlyPayment),
            interestPayment: createdInterestPayment,
          };
          setCreatedWithdrawalReceipt(receiptData);
          onWithdrawn?.(receiptData);
        } else if (createdInterestPayment) {
          onPaid?.(createdInterestPayment, updated);
        }
        return;
      }

      const payment = await createInvestorPayment({
        requestId: requestId.current,
        investorId: investor.id,
        investmentId: investment.id,
        amount: amountNumber,
        periodMonth,
        periodYear,
        paymentDate,
        paymentMethod,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
        affectsBalance,
        allowCustomAmount: allowCustomInterest || undefined,
      });
      setUncertain(false);
      onUncertainChange?.(false);
      invalidateAfterInvestorMutation({ investorId: investor.id, investmentId: investment.id });
      const refreshed = await getInvestment(investment.id).catch(() => investment);
      writeClientCache(`investment:${investment.id}`, refreshed, 30_000);
      setInvestment(refreshed);
      setPayments(refreshed.payments ?? [payment, ...payments]);
      setCreatedPayment(payment);
      onPaid?.(payment, refreshed);
    } catch (err: unknown) {
      const status =
        typeof err === 'object' && err !== null && 'response' in err
          ? (err as { response?: { status?: number } }).response?.status
          : undefined;
      const resultUncertain = status === undefined || status >= 500;
      setUncertain(resultUncertain);
      onUncertainChange?.(resultUncertain);
      const msg =
        typeof err === 'object' && err !== null && 'response' in err
          ? String(
              (err as { response?: { data?: { message?: string } } }).response?.data?.message ??
                'Error al registrar el pago',
            )
          : 'Error al registrar el pago';
      setError(
        resultUncertain
          ? 'No se pudo confirmar la respuesta del servidor. Reintenta este mismo pago; el sistema evita duplicarlo.'
          : msg,
      );
    } finally {
      inFlight.current = false;
      setSaving(false);
      onBusyChange?.(false);
    }
  }

  if (loading) {
    return (
      <div className="w-full space-y-4">
        <PagePanelSkeleton variant="form" tone="investor" embedded={embedded} label="Cargando pago a inversionista" />
      </div>
    );
  }

  const duplicateConfirmation = (
    <RecentPaymentConfirmModal
      open={confirmDuplicateOpen}
      match={recentPayment}
      currentAmount={safeAmount}
      targetDate={paymentDate}
      targetLabel={investment ? `Inversión #${formatInvestmentCode(investment.code)} · ${investor?.name ?? ''}` : (investor?.name ?? 'esta inversión')}
      busy={saving}
      onCancel={() => setConfirmDuplicateOpen(false)}
      onConfirm={() => void executePayment()}
    />
  );

  const formFields = investment && investor && (
    <div className="space-y-4">
      <RecentPaymentBanner match={recentPayment} currentAmount={safeAmount} />

      {scheduledWithdrawalMeta && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${
            scheduledWithdrawalMeta.urgency === 'overdue' ||
            scheduledWithdrawalMeta.urgency === 'today'
              ? 'border-state-danger/30 bg-state-danger-bg/70'
              : 'border-amber-400/35 bg-amber-400/12'
          }`}
        >
          <div className="flex min-w-0 items-start gap-2.5">
            <CalendarClock
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                scheduledWithdrawalMeta.urgency === 'overdue' ||
                scheduledWithdrawalMeta.urgency === 'today'
                  ? 'text-state-danger'
                  : 'text-amber-700 dark:text-amber-300'
              }`}
            />
            <div className="min-w-0">
              <p className="text-xs font-bold text-text-primary tabular-nums">
                Retiro programado:{' '}
                {fmt(investment.scheduledWithdrawalAmount ?? currentCapital)} ·{' '}
                {scheduledWithdrawalMeta.shortDateLabel} ({scheduledWithdrawalMeta.countdownLabel})
              </p>
              {investment.scheduledWithdrawalNotes && (
                <p className="mt-0.5 text-xs text-text-secondary">
                  {investment.scheduledWithdrawalNotes}
                </p>
              )}
            </div>
          </div>
          {!includeCapitalWithdrawal && (
            <button
              type="button"
              disabled={saving || uncertain}
              onClick={() =>
                enableCapitalWithdrawalWithAmount(
                  Number(investment.scheduledWithdrawalAmount ?? currentCapital),
                )
              }
              className="inline-flex h-8 shrink-0 items-center rounded-full bg-action-primary px-3.5 text-xs font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover"
            >
              Aplicar retiro
            </button>
          )}
        </div>
      )}

      {/* 2-Column Bento Layout */}
      <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-[minmax(0,1.25fr)_minmax(0,0.95fr)]">
        {/* Left Column: Fast Payment Controls */}
        <div className="min-w-0 space-y-4">
          {investment.status === 'ACTIVE' && currentCapital > 0 && (
            <div
              role="tablist"
              aria-label="Tipo de operación"
              className="grid grid-cols-2 gap-1 rounded-full bg-surface-subtle p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={!includeCapitalWithdrawal}
                disabled={saving || uncertain}
                onClick={() => {
                  setIncludeCapitalWithdrawal(false);
                  setError(null);
                }}
                className={`flex h-9 items-center justify-center gap-1.5 rounded-full text-xs font-bold transition ${
                  !includeCapitalWithdrawal
                    ? 'bg-card text-primary shadow-soft'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                <Banknote className="h-3.5 w-3.5" aria-hidden="true" />
                Pagar intereses
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={includeCapitalWithdrawal}
                disabled={saving || uncertain}
                onClick={() => {
                  setIncludeCapitalWithdrawal(true);
                  if (!capitalWithdrawalAmount.trim()) {
                    const defaultCap =
                      investment.scheduledWithdrawalAmount != null &&
                      investment.scheduledWithdrawalAmount > 0
                        ? investment.scheduledWithdrawalAmount
                        : currentCapital;
                    setCapitalWithdrawalAmount(formatCurrencyInput(String(defaultCap)));
                  }
                  setError(null);
                }}
                className={`flex h-9 items-center justify-center gap-1.5 rounded-full text-xs font-bold transition ${
                  includeCapitalWithdrawal
                    ? 'bg-card text-primary shadow-soft'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
                Devolver capital
              </button>
            </div>
          )}

          {/* Hero Amount Input Card */}
          <div className="rounded-2xl border border-border-soft bg-surface-subtle/55 p-4">
            {includeCapitalWithdrawal ? (
              <div className="space-y-3.5">
                <div>
                  <label
                    htmlFor="investor-payment-capital-withdrawal"
                    className="block text-[13px] font-semibold text-text-primary"
                  >
                    Capital a devolver (RD$)
                  </label>
                  <div
                    className={`mt-2 flex h-13 items-center rounded-xl border bg-card transition focus-within:ring-2 ${
                      invalidCapitalWithdrawal || exceedsCapital
                        ? 'border-state-danger/50 ring-2 ring-state-danger/20'
                        : 'border-border-soft focus-within:border-primary/40 focus-within:ring-primary/15'
                    }`}
                  >
                    <span className="pl-3.5 text-sm font-semibold text-text-muted">RD$</span>
                    <input
                      id="investor-payment-capital-withdrawal"
                      autoFocus={embedded}
                      type="text"
                      inputMode="decimal"
                      disabled={saving || uncertain}
                      value={capitalWithdrawalAmount}
                      onChange={(event) => {
                        setCapitalWithdrawalAmount(formatCurrencyInput(event.target.value));
                        setError(null);
                      }}
                      placeholder="0.00"
                      className="h-full min-w-0 flex-1 bg-transparent px-3 text-2xl font-extrabold tabular-nums text-text-primary outline-none placeholder:text-text-muted"
                    />
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {investment.scheduledWithdrawalAmount != null &&
                      investment.scheduledWithdrawalAmount > 0 &&
                      Math.round(investment.scheduledWithdrawalAmount * 100) !==
                        Math.round(currentCapital * 100) && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            setCapitalWithdrawalAmount(
                              formatCurrencyInput(String(investment.scheduledWithdrawalAmount)),
                            )
                          }
                          className="rounded-full bg-amber-400/25 px-3 py-1 text-xs font-bold text-amber-950 tabular-nums transition hover:bg-amber-400/35 dark:text-amber-200"
                        >
                          Programado ({fmt(investment.scheduledWithdrawalAmount)})
                        </button>
                      )}
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        setCapitalWithdrawalAmount(formatCurrencyInput(String(currentCapital)))
                      }
                      className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary tabular-nums transition hover:bg-action-primary-hover hover:text-action-foreground disabled:opacity-40"
                    >
                      Todo ({fmt(currentCapital)})
                    </button>
                  </div>
                  {exceedsCapital && (
                    <p className="mt-2 text-xs font-semibold text-state-danger">
                      Supera el capital disponible ({fmt(currentCapital)}).
                    </p>
                  )}
                </div>

                <div className="border-t border-border-soft pt-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="investor-payment-amount"
                      className="text-xs font-semibold text-text-secondary"
                    >
                      Interés acordado (opcional)
                    </label>
                    <div className="flex flex-wrap items-center gap-1">
                      {pendingAmount > 0 && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => applyPreset(pendingAmount)}
                          className="rounded-full bg-primary-soft px-2.5 py-0.5 text-[11px] font-bold text-primary tabular-nums transition hover:bg-action-primary-hover hover:text-action-foreground"
                        >
                          Pendiente ({fmt(pendingAmount)})
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => {
                          setAmount('');
                          setError(null);
                        }}
                        className="rounded-full bg-surface-muted-ui px-2.5 py-0.5 text-[11px] font-semibold text-text-secondary transition hover:bg-card hover:text-text-primary"
                      >
                        RD$ 0
                      </button>
                    </div>
                  </div>
                  <div
                    className={`mt-1.5 flex h-10 items-center rounded-xl border bg-card transition focus-within:ring-2 ${
                      invalidAmount
                        ? 'border-state-danger/50 ring-2 ring-state-danger/20'
                        : 'border-border-soft focus-within:border-primary/40 focus-within:ring-primary/15'
                    }`}
                  >
                    <span className="pl-3 text-xs font-semibold text-text-muted">RD$</span>
                    <input
                      id="investor-payment-amount"
                      type="text"
                      inputMode="decimal"
                      disabled={saving || uncertain}
                      value={amount}
                      onChange={(event) => {
                        setAmount(formatCurrencyInput(event.target.value));
                        setError(null);
                      }}
                      placeholder="0.00 (solo capital)"
                      className="h-full min-w-0 flex-1 bg-transparent px-2.5 text-base font-extrabold tabular-nums text-text-primary outline-none placeholder:text-text-muted"
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] text-text-muted">
                    Escribe el interés acordado o deja en RD$ 0 para devolver solo el capital.
                  </p>
                </div>
              </div>
            ) : (
              <div>
                <label
                  htmlFor="investor-payment-amount"
                  className="block text-[13px] font-semibold text-text-primary"
                >
                  Monto de interés a pagar (RD$)
                </label>
                <div
                  className={`mt-2 flex h-13 items-center rounded-xl border bg-card transition focus-within:ring-2 ${
                    invalidAmount || exceedsPending
                      ? 'border-state-danger/50 ring-2 ring-state-danger/20'
                      : 'border-border-soft focus-within:border-primary/40 focus-within:ring-primary/15'
                  }`}
                >
                  <span className="pl-3.5 text-sm font-semibold text-text-muted">RD$</span>
                  <input
                    id="investor-payment-amount"
                    autoFocus={embedded}
                    className="h-full min-w-0 flex-1 bg-transparent px-3 text-2xl font-extrabold tabular-nums text-text-primary outline-none placeholder:text-text-muted"
                    type="text"
                    inputMode="decimal"
                    placeholder="0.00"
                    value={amount}
                    onChange={(event) => {
                      setAmount(formatCurrencyInput(event.target.value));
                      setError(null);
                    }}
                    disabled={saving || uncertain || (!customInterestActive && pendingAmount <= 0)}
                  />
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  {pendingAmount > 0 && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => applyPreset(pendingAmount)}
                      className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary tabular-nums transition hover:bg-action-primary-hover hover:text-action-foreground disabled:opacity-40"
                    >
                      Todo pendiente ({fmt(pendingAmount)})
                    </button>
                  )}
                  {cuota > 0 && cuota < pendingAmount ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => applyPreset(cuota)}
                      className="rounded-full bg-card px-3 py-1 text-xs font-semibold text-text-secondary tabular-nums ring-1 ring-inset ring-border-soft transition hover:bg-surface-muted-ui hover:text-text-primary disabled:opacity-40"
                    >
                      1 mes ({fmt(cuota)})
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setAllowCustomInterest((prev) => !prev);
                      setError(null);
                    }}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                      allowCustomInterest
                        ? 'bg-amber-400/25 text-amber-950 dark:text-amber-200'
                        : 'bg-card text-text-secondary ring-1 ring-inset ring-border-soft hover:bg-surface-muted-ui hover:text-text-primary'
                    }`}
                  >
                    {allowCustomInterest ? 'Monto acordado activo' : 'Monto acordado'}
                  </button>
                </div>
                {exceedsPending ? (
                  <p className="mt-2 text-xs font-semibold text-state-danger">
                    Supera el interés pendiente ({fmt(pendingAmount)}). Si acordaron otro monto,
                    activa <strong>Monto acordado</strong> arriba.
                  </p>
                ) : allowCustomInterest ? (
                  <p className="mt-2 text-xs text-text-muted">
                    Modo monto acordado activo: puedes registrar el interés acordado aunque el corte
                    no haya vencido.
                  </p>
                ) : null}
              </div>
            )}
          </div>

          {/* Payment Method Pills */}
          <div>
            <span className="mb-1.5 block text-[13px] font-semibold text-text-primary">
              Método de pago
            </span>
            <div
              className="grid grid-cols-2 gap-1.5 sm:grid-cols-4"
              role="radiogroup"
              aria-label="Método de pago"
            >
              {PAYMENT_METHODS.map((method) => {
                const Icon = method.icon;
                const active = paymentMethod === method.value;
                return (
                  <button
                    key={method.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={saving || uncertain}
                    onClick={() => setPaymentMethod(method.value)}
                    className={`flex h-9 items-center justify-center gap-1.5 rounded-full text-xs font-semibold transition ${
                      active
                        ? 'bg-action-primary text-action-foreground shadow-sm'
                        : 'bg-surface-subtle text-text-secondary hover:bg-surface-muted-ui hover:text-text-primary'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{method.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Date + Reference */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-[13px] font-semibold text-text-primary">
                {includeCapitalWithdrawal ? 'Fecha de entrega' : 'Fecha del pago'}
              </span>
              <input
                type="date"
                className={`${polymetInputClass} tabular-nums`}
                value={paymentDate}
                onChange={(event) => setPaymentDate(event.target.value)}
                disabled={saving || uncertain}
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-[13px] font-semibold text-text-primary">
                Referencia / Comprobante
              </span>
              <input
                type="text"
                maxLength={120}
                className={polymetInputClass}
                placeholder="Ej. Transferencia #48291"
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                disabled={saving || uncertain}
              />
            </label>
          </div>

          {/* Notes */}
          <label className="block">
            <span className="mb-1.5 block text-[13px] font-semibold text-text-primary">Notas</span>
            <textarea
              rows={2}
              maxLength={400}
              className="w-full resize-none rounded-xl border border-transparent bg-surface-subtle px-3.5 py-2.5 text-sm font-medium text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary/40 focus:bg-card focus:ring-2 focus:ring-primary/15"
              placeholder="Observaciones (opcional)..."
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              disabled={saving || uncertain}
            />
          </label>

          <CountInCashToggle
            checked={affectsBalance}
            onChange={setAffectsBalance}
            disabled={saving || uncertain}
            direction="out"
          />

          {error ? (
            <p
              role="alert"
              className="rounded-xl border border-state-danger/30 bg-state-danger-bg px-3.5 py-2.5 text-xs font-semibold text-state-danger"
            >
              {error}
            </p>
          ) : null}
        </div>

        {/* Right Column: Live Smart Summary & FIFO Rail */}
        <div className="min-w-0 space-y-4 md:sticky md:top-0">
          {/* Compact Emerald Summary Card */}
          <div className="iwm-liquidity-gradient relative overflow-hidden rounded-2xl p-4 text-white shadow-sm">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-8 -top-10 size-28 rounded-full bg-white/10"
            />
            <div className="relative z-10">
              <p className="truncate text-[11px] font-semibold uppercase tracking-[0.1em] text-white/75">
                {investor.name} · #{formatInvestmentCode(investment.code)}
              </p>

              {includeCapitalWithdrawal ? (
                <>
                  <p className="mt-2.5 text-xs font-medium text-white/80">Total a entregar</p>
                  <ScaledMoney
                    value={totalDeliveryAmount}
                    decimals={2}
                    className="mt-0.5 block text-2xl font-extrabold leading-none tracking-tight text-white"
                    prefixClassName="text-white/75"
                    centsClassName="text-white/75"
                  />
                  <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-semibold text-white/95 tabular-nums">
                    <span className="rounded-full bg-white/15 px-2.5 py-1">
                      Capital {fmt(safeCapitalWithdrawal)}
                    </span>
                    <span className="rounded-full bg-white/15 px-2.5 py-1">
                      Interés {fmt(safeAmount)}
                    </span>
                  </div>
                  {isFullCapitalWithdrawal && (
                    <div className="mt-3 rounded-xl bg-white/15 px-3 py-2 text-xs font-semibold text-white">
                      Devolución total · cierra esta inversión
                    </div>
                  )}
                </>
              ) : (
                <>
                  <p className="mt-2.5 text-xs font-medium text-white/80">Interés pendiente</p>
                  <ScaledMoney
                    value={pendingAmount}
                    decimals={2}
                    className="mt-0.5 block text-2xl font-extrabold leading-none tracking-tight text-white"
                    prefixClassName="text-white/75"
                    centsClassName="text-white/75"
                  />
                  <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-semibold text-white/95 tabular-nums">
                    <span className="rounded-full bg-white/15 px-2.5 py-1">
                      Cuota {fmt(cuota)}/mes
                    </span>
                    <span className="rounded-full bg-white/15 px-2.5 py-1">
                      Capital {fmt(currentCapital)}
                    </span>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-white/15 px-3 py-2 text-xs font-semibold tabular-nums">
                    <span className="text-white/85">Saldo restante tras este pago</span>
                    <span className="shrink-0 font-extrabold text-white">
                      {fmt(allocationPreview.remainingPending)}
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Live FIFO Allocation OR Capital Impact Card */}
          {includeCapitalWithdrawal ? (
            <div className="rounded-2xl border border-border-soft bg-surface-subtle/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-text-primary">Impacto en la inversión</p>
                {isFullCapitalWithdrawal && (
                  <span className="rounded-full bg-amber-400/25 px-2.5 py-0.5 text-[11px] font-bold text-amber-950 dark:text-amber-200">
                    Cierra inversión
                  </span>
                )}
              </div>

              <div className="mt-3 divide-y divide-border-soft text-xs tabular-nums">
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <span className="font-medium text-text-secondary">Capital</span>
                  <span className="flex items-center gap-1.5 font-bold text-text-primary">
                    <span className="text-text-muted line-through decoration-border-strong-ui">
                      {fmt(currentCapital)}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                    <span className="text-primary">{fmt(resultingCapital)}</span>
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <span className="font-medium text-text-secondary">Mensualidad</span>
                  <span className="flex items-center gap-1.5 font-bold text-text-primary">
                    <span className="text-text-muted">{fmt(cuota)}/mes</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                    <span>{fmt(resultingMonthlyPayment)}/mes</span>
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <span className="font-medium text-text-secondary">Tasa mensual</span>
                  <span className="font-bold text-text-primary">{currentRate}%</span>
                </div>
              </div>

              {exceedsCapital ? (
                <p className="mt-2 rounded-xl bg-state-danger-bg px-3 py-2 text-xs font-semibold text-state-danger">
                  Ajusta el capital a devolver al máximo disponible ({fmt(currentCapital)}).
                </p>
              ) : safeCapitalWithdrawal === 0 ? (
                <p className="mt-2 text-[11px] text-text-muted">
                  Ingresa el monto de capital para previsualizar el nuevo saldo y mensualidad.
                </p>
              ) : null}
            </div>
          ) : (
            <div className="rounded-2xl border border-border-soft bg-surface-subtle/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-text-primary">Aplicación por período (FIFO)</p>
                {allocationPreview.items.length > 0 ? (
                  <span className="rounded-full bg-card px-2 py-0.5 text-[11px] font-bold text-primary tabular-nums ring-1 ring-inset ring-border-soft">
                    {allocationPreview.coveredFullCount}/{allocationPreview.items.length}
                  </span>
                ) : (
                  <span className="text-[11px] font-medium text-text-muted">
                    Más antiguos primero
                  </span>
                )}
              </div>

              {allocationPreview.items.length === 0 ? (
                <div
                  role="status"
                  className="mt-3 flex flex-col items-start gap-2.5 rounded-xl bg-state-success-bg/70 p-3 text-xs font-semibold text-state-success"
                >
                  <span className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Esta inversión está al día y no tiene cortes vencidos pendientes.
                  </span>
                  {!customInterestActive && (
                    <button
                      type="button"
                      onClick={() => setAllowCustomInterest(true)}
                      className="rounded-full bg-card px-3 py-1 text-xs font-bold text-primary shadow-soft transition hover:bg-action-primary-hover hover:text-action-foreground"
                    >
                      Pagar monto acordado
                    </button>
                  )}
                </div>
              ) : (
                <ul className="mt-2.5 max-h-56 divide-y divide-border-soft overflow-y-auto pr-0.5">
                  {allocationPreview.items.map((item) => (
                    <li
                      key={`${item.periodYear}-${item.periodMonth}`}
                      className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 py-2.5 text-xs tabular-nums"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-text-primary">
                          {MONTHS[item.periodMonth - 1]} {item.periodYear}
                        </p>
                        <p className="text-[11px] text-text-muted">
                          Pendiente {fmt(item.periodBalance)}
                        </p>
                      </div>
                      <div className="shrink-0">
                        {item.status === 'FULL' ? (
                          <span className="inline-flex rounded-full bg-state-success-bg px-2 py-0.5 text-[11px] font-semibold text-state-success">
                            Saldado · {fmt(item.appliedAmount)}
                          </span>
                        ) : item.status === 'PARTIAL' ? (
                          <span className="inline-flex rounded-full bg-state-warning-bg px-2 py-0.5 text-[11px] font-semibold text-state-warning">
                            Abono {fmt(item.appliedAmount)} · resta {fmt(item.remainingAfter)}
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full bg-surface-muted-ui px-2 py-0.5 text-[11px] font-medium text-text-muted">
                            Sin cubrir
                          </span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  if (!investor || !investment) {
    return (
      <div className="p-6">
        <div className="rounded-2xl bg-surface-subtle p-6 text-center">
          <p className="text-sm font-semibold text-text-primary">
            {error ?? 'Inversión no disponible.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
        {formFields}
      </div>

      {duplicateConfirmation}

      {/* Sticky Bottom Action Bar */}
      <div className="shrink-0 border-t border-border-soft bg-card px-6 py-3.5">
        <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <p className="hidden min-w-0 truncate text-xs text-text-secondary tabular-nums sm:block">
            {includeCapitalWithdrawal ? 'Entrega total' : 'Pago a registrar'}:{' '}
            <strong className="font-extrabold text-text-primary">
              {fmt(includeCapitalWithdrawal ? totalDeliveryAmount : safeAmount)}
            </strong>{' '}
            · {paymentMethod}
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={saving || uncertain}
              className="h-10 rounded-full border border-border-soft bg-card px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={
                saving ||
                !!createdPayment ||
                !!createdWithdrawalReceipt ||
                investment.status !== 'ACTIVE' ||
                (includeCapitalWithdrawal
                  ? safeCapitalWithdrawal <= 0 || exceedsCapital || amountNumber < 0
                  : (!customInterestActive && pendingAmount <= 0) ||
                    exceedsPending ||
                    safeAmount <= 0)
              }
              className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-action-primary px-5 text-xs font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:opacity-50"
            >
              <Banknote className="h-4 w-4" aria-hidden="true" />
              {saving
                ? 'Registrando...'
                : includeCapitalWithdrawal
                  ? `Confirmar entrega (${fmt(totalDeliveryAmount)})`
                  : 'Registrar pago y ver recibo'}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
