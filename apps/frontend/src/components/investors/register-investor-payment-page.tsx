'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { findRecentPayment } from '@/lib/recent-payment-guard';
import { RecentPaymentBanner, RecentPaymentConfirmModal } from '@/components/ui/recent-payment-guard-ui';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import {
  polymetInputClass,
  polymetTextareaClass,
} from '@/components/ui/polymet-form-primitives';
import {
  ArrowLeft,
  ArrowLeftRight,
  Banknote,
  CalendarDays,
  CheckCircle2,
  CreditCard,
  Eye,
  FileText,
  Percent,
  ReceiptText,
  Search,
  TrendingUp,
  UserRound,
  Wallet,
} from 'lucide-react';
import { formatInvestmentCode, formatInvestorCode, formatInvestorReceiptCode } from '@/lib/codes';
import { getInvestor, getInvestors } from '@/lib/api/investors';
import { getInvestment } from '@/lib/api/investments';
import { createInvestorPayment } from '@/lib/api/investor-payments';
import { formatDop, formatCurrencyInput, parseCurrencyInput } from '@/lib/currency';
import { invalidateCache, invalidateCachePrefix } from '@/lib/use-client-cache';
import { fetchClientCache, readClientCache, writeClientCache } from '@/lib/client-cache';
import { formatBusinessDateInput } from '@/lib/date-format';
import type {
  InvestorInvestmentDetail,
  InvestorInvestmentSummary,
  InvestorItem,
  InvestorPaymentItem,
} from '@inversiones/shared';
import { PaymentReceiptModal } from './payment-receipt-modal';
import { formatPaymentPeriods } from './payment-period-label';
import { simulateInvestorPaymentAllocation } from './investor-payment-allocation.helpers';

const fmt = (n: number | string) => formatDop(n, { decimals: 2 });
const fmtDate = (s: string | Date) =>
  new Date(s).toLocaleDateString('es-DO', {
    timeZone: 'UTC',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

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

export function RegisterInvestorPaymentPage() {
  const searchParams = useSearchParams();
  return (
    <InvestorPaymentForm
      investorId={searchParams.get('investorId')}
      investmentId={searchParams.get('investmentId')}
    />
  );
}

interface InvestorPaymentFormProps {
  investorId?: string | null;
  investmentId?: string | null;
  embedded?: boolean;
  onClose?: () => void;
  onBusyChange?: (busy: boolean) => void;
  onUncertainChange?: (uncertain: boolean) => void;
  onPaid?: (payment: InvestorPaymentItem, investment: InvestorInvestmentDetail) => void;
}

export function InvestorPaymentForm({
  investorId,
  investmentId,
  embedded = false,
  onClose,
  onBusyChange,
  onUncertainChange,
  onPaid,
}: InvestorPaymentFormProps) {
  const cachedInvestors = readClientCache<InvestorItem[]>('investors')?.data;
  const cachedInvestment = investmentId
    ? readClientCache<InvestorInvestmentDetail>(`investment:${investmentId}`)?.data ?? null
    : null;
  const [investorsList, setInvestorsList] = useState<InvestorItem[]>(cachedInvestors ?? []);
  const [investorQuery, setInvestorQuery] = useState('');
  const [pickerOpen, setPickerOpen] = useState(!investmentId);

  const [selectedInvestorId, setSelectedInvestorId] = useState<string | null>(
    investorId ?? cachedInvestment?.investorId ?? null,
  );
  const [selectedInvestmentId, setSelectedInvestmentId] = useState<string | null>(
    investmentId ?? null,
  );

  const [investor, setInvestor] = useState<InvestorItem | null>(
    cachedInvestment?.investor ?? null,
  );
  const [availableInvestments, setAvailableInvestments] = useState<InvestorInvestmentSummary[]>([]);
  const [investment, setInvestment] = useState<InvestorInvestmentDetail | null>(cachedInvestment);
  const [loading, setLoading] = useState(Boolean(investmentId && !cachedInvestment));
  const [loadingInvestment, setLoadingInvestment] = useState(false);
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
  const [receiptToView, setReceiptToView] = useState<InvestorPaymentItem | null>(null);
  const [receiptsOpen, setReceiptsOpen] = useState(false);

  function applyInvestmentState(invst: InvestorInvestmentDetail) {
    setInvestment(invst);
    setAmount(invst.pendingAmount ? formatCurrencyInput(String(invst.pendingAmount)) : '');
    setSubmitted(false);
    setError(null);
    setCreatedPayment(null);
    requestId.current = null;
    if (invst.currentPeriodMonth && invst.currentPeriodYear) {
      setPeriodMonth(invst.currentPeriodMonth);
      setPeriodYear(invst.currentPeriodYear);
    }
  }

  // Load directory when standalone so the user can always pick or switch investor/investment.
  useEffect(() => {
    if (embedded) return;
    let active = true;
    const cached = readClientCache<InvestorItem[]>('investors');
    if (cached && !cached.stale) {
      queueMicrotask(() => {
        if (active) setInvestorsList(cached.data);
      });
      return () => {
        active = false;
      };
    }
    fetchClientCache('investors', () => getInvestors(), 60_000)
      .then((list) => {
        if (active) setInvestorsList(list);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [embedded]);

  // Initial load from URL props or selection.
  useEffect(() => {
    let active = true;

    async function loadSelection() {
      if (selectedInvestmentId) {
        const cachedInvst = readClientCache<InvestorInvestmentDetail>(
          `investment:${selectedInvestmentId}`,
        );
        if (cachedInvst) {
          applyInvestmentState(cachedInvst.data);
          if (cachedInvst.data.investor) {
            setInvestor(cachedInvst.data.investor);
            setSelectedInvestorId(cachedInvst.data.investor.id);
          }
          setPayments(cachedInvst.data.payments ?? []);
          setPickerOpen(false);
          setLoading(false);
        } else {
          setLoadingInvestment(true);
        }

        try {
          const invst =
            cachedInvst && !cachedInvst.stale
              ? cachedInvst.data
              : await fetchClientCache(
                  `investment:${selectedInvestmentId}`,
                  () => getInvestment(selectedInvestmentId),
                  30_000,
                );
          if (!active) return;
          applyInvestmentState(invst);
          if (invst.investor) {
            setInvestor(invst.investor);
            setSelectedInvestorId(invst.investor.id);
          }
          setPayments(invst.payments ?? []);
          setPickerOpen(false);

          if (invst.investor?.id && !embedded) {
            const investorKey = `investor:${invst.investor.id}`;
            const cachedFullInvestor =
              readClientCache<InvestorItem>(investorKey)?.data ??
              readClientCache<InvestorItem[]>('investors')?.data.find(
                (item) => item.id === invst.investor?.id,
              );
            if (cachedFullInvestor) {
              setInvestor(cachedFullInvestor);
              setAvailableInvestments(
                (cachedFullInvestor.investments ?? []).filter((item) => item.status === 'ACTIVE'),
              );
            } else {
              void fetchClientCache(investorKey, () => getInvestor(invst.investor!.id), 30_000)
                .then((fullInvestor) => {
                  if (!active || !fullInvestor) return;
                  setInvestor(fullInvestor);
                  setAvailableInvestments(
                    (fullInvestor.investments ?? []).filter((item) => item.status === 'ACTIVE'),
                  );
                })
                .catch(() => undefined);
            }
          }
        } catch {
          if (active && !cachedInvst) {
            setInvestment(null);
            setError('No se pudo cargar la inversión seleccionada.');
          }
        } finally {
          if (active) {
            setLoading(false);
            setLoadingInvestment(false);
          }
        }
        return;
      }

      if (selectedInvestorId) {
        const investorKey = `investor:${selectedInvestorId}`;
        const cachedInv =
          readClientCache<InvestorItem>(investorKey)?.data ??
          readClientCache<InvestorItem[]>('investors')?.data.find(
            (item) => item.id === selectedInvestorId,
          ) ??
          null;
        if (!cachedInv) setLoadingInvestment(true);
        try {
          const inv =
            cachedInv ??
            (await fetchClientCache(investorKey, () => getInvestor(selectedInvestorId), 30_000));
          if (!active) return;
          setInvestor(inv);
          const activeList = (inv.investments ?? []).filter((item) => item.status === 'ACTIVE');
          setAvailableInvestments(activeList);
          if (activeList.length === 1 && activeList[0]) {
            setSelectedInvestmentId(activeList[0].id);
            return;
          }
          setInvestment(null);
          setPickerOpen(true);
        } catch {
          if (active) {
            setInvestor(null);
            setInvestment(null);
            setError('No se pudo cargar el inversionista.');
          }
        } finally {
          if (active) {
            setLoading(false);
            setLoadingInvestment(false);
          }
        }
        return;
      }

      if (active) {
        setLoading(false);
        setPickerOpen(true);
      }
    }

    void loadSelection();
    return () => {
      active = false;
    };
  }, [selectedInvestmentId, selectedInvestorId, embedded]);

  const filteredInvestors = useMemo(() => {
    const q = investorQuery.trim().toLocaleLowerCase();
    const list = investorsList.filter((inv) => inv.status === 'ACTIVE');
    if (!q) return list.slice(0, 8);
    return list
      .filter((inv) =>
        [inv.name, inv.code, formatInvestorCode(inv.code), inv.cedula ?? '', inv.phone ?? ''].some((val) =>
          val.toLocaleLowerCase().includes(q),
        ),
      )
      .slice(0, 8);
  }, [investorQuery, investorsList]);

  const cuota = investment ? Number(investment.monthlyPayment) : 0;
  const pendingAmount = investment?.pendingAmount ?? 0;
  const amountNumber = parseCurrencyInput(amount);
  const safeAmount = Number.isFinite(amountNumber) && amountNumber > 0 ? amountNumber : 0;
  const allocationPreview = useMemo(
    () => simulateInvestorPaymentAllocation(investment?.pendingPeriods ?? [], safeAmount),
    [investment?.pendingPeriods, safeAmount],
  );
  const invalidAmount =
    submitted &&
    (!Number.isFinite(amountNumber) || amountNumber <= 0 || amountNumber > pendingAmount);
  const exceedsPending = Number.isFinite(amountNumber) && amountNumber > pendingAmount;

  function applyPreset(value: number) {
    const capped = Math.min(Math.max(0, value), pendingAmount);
    setAmount(capped > 0 ? formatCurrencyInput(String(capped)) : '');
    setError(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    setError(null);
    if (!investor || !investment) return;
    if (
      !Number.isFinite(amountNumber) ||
      amountNumber <= 0 ||
      amountNumber > pendingAmount ||
      !paymentDate
    ) {
      setError('Ingresa un monto mayor que cero y que no supere el interés pendiente.');
      return;
    }
    if (saving || createdPayment || inFlight.current) return;
    if (recentPayment) {
      setConfirmDuplicateOpen(true);
      return;
    }
    void executePayment();
  }

  async function executePayment() {
    if (!investor || !investment || saving || createdPayment || inFlight.current) return;
    if (!Number.isFinite(amountNumber) || amountNumber <= 0 || amountNumber > pendingAmount || !paymentDate) return;
    setConfirmDuplicateOpen(false);
    inFlight.current = true;
    requestId.current ??= crypto.randomUUID();

    setSaving(true);
    onBusyChange?.(true);
    try {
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
      });
      setUncertain(false);
      onUncertainChange?.(false);
      invalidateCache('investors');
      invalidateCache(`investor:${investor.id}`);
      invalidateCache(`investment:${investment.id}`);
      invalidateCachePrefix('cash:');
      invalidateCachePrefix('cash-week:');
      invalidateCachePrefix('dashboard-cash-');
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
      <div
        className={`w-full font-sans ${embedded ? 'min-h-40 bg-transparent p-0' : 'min-h-screen bg-page px-4 py-6 sm:px-6'}`}
      >
        <div className="w-full space-y-4">
          <div className="h-24 animate-pulse rounded-2xl bg-surface-subtle" />
          <div className={embedded ? 'space-y-4' : 'grid grid-cols-1 gap-4 xl:grid-cols-12'}>
            <div className={`h-80 animate-pulse bg-surface-subtle ${embedded ? 'rounded-2xl' : 'rounded-panel xl:col-span-8'}`} />
            <div className={`h-40 animate-pulse bg-surface-subtle ${embedded ? 'rounded-2xl' : 'rounded-panel xl:col-span-4'}`} />
          </div>
        </div>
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
    <div className="space-y-5">
      <RecentPaymentBanner match={recentPayment} currentAmount={safeAmount} />
      {/* Quick Amount Presets */}
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="investor-payment-amount"
            className="text-[13px] font-semibold text-text-primary"
          >
            Monto a pagar (RD$)
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={pendingAmount <= 0 || saving}
              onClick={() => applyPreset(pendingAmount)}
              className="rounded-full bg-primary-soft px-3 py-1 text-[11px] font-bold text-primary tabular-nums transition hover:bg-primary hover:text-text-inverse disabled:opacity-40"
            >
              Todo pendiente ({fmt(pendingAmount)})
            </button>
            {cuota > 0 && cuota < pendingAmount ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => applyPreset(cuota)}
                className="rounded-full bg-surface-subtle px-3 py-1 text-[11px] font-semibold text-text-secondary tabular-nums transition hover:bg-surface-muted-ui hover:text-text-primary disabled:opacity-40"
              >
                1 mes ({fmt(cuota)})
              </button>
            ) : null}
          </div>
        </div>

        <div
          className={`flex h-12 items-center rounded-xl bg-surface-subtle transition focus-within:bg-card focus-within:ring-2 ${
            invalidAmount || exceedsPending ? 'ring-2 ring-state-danger/40' : 'focus-within:ring-primary/15'
          }`}
        >
          <span className="pl-3.5 text-xs font-semibold text-text-muted">
            RD$
          </span>
          <input
            id="investor-payment-amount"
            autoFocus={embedded}
            className="h-full min-w-0 flex-1 bg-transparent px-3.5 text-lg font-extrabold tabular-nums text-text-primary outline-none placeholder:text-text-muted"
            type="text"
            inputMode="decimal"
            placeholder="0.00"
            value={amount}
            onChange={(event) => {
              setAmount(formatCurrencyInput(event.target.value));
              setError(null);
            }}
            disabled={saving || uncertain || pendingAmount <= 0}
          />
        </div>
        {exceedsPending ? (
          <p className="mt-1.5 text-xs font-semibold text-state-danger">
            El monto excede el interés pendiente ({fmt(pendingAmount)}). No se permiten pagos por
            adelantado.
          </p>
        ) : null}
      </div>

      {/* Live FIFO Period Breakdown */}
      <div className="rounded-2xl bg-surface-subtle/75 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold text-text-primary">Aplicación por período (FIFO)</p>
          <span className="text-[11px] font-medium text-text-muted">
            Meses más antiguos primero
          </span>
        </div>

        {allocationPreview.items.length === 0 ? (
          <p role="status" className="mt-2.5 flex items-center gap-2 text-xs font-semibold text-primary">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            Esta inversión está al día y no tiene intereses pendientes por pagar.
          </p>
        ) : (
          <ul className="mt-3 max-h-48 divide-y divide-border-soft overflow-y-auto">
            {allocationPreview.items.map((item) => (
              <li
                key={`${item.periodYear}-${item.periodMonth}`}
                className="flex flex-wrap items-center justify-between gap-3 py-2 text-xs tabular-nums"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-text-primary">
                    {MONTHS[item.periodMonth - 1]} {item.periodYear}
                  </span>
                  <span className="ml-2 text-text-muted">Pendiente {fmt(item.periodBalance)}</span>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {item.status === 'FULL' ? (
                    <span className="rounded-full bg-state-success-bg px-2 py-0.5 text-[10.5px] font-semibold text-state-success">
                      Saldado · {fmt(item.appliedAmount)}
                    </span>
                  ) : item.status === 'PARTIAL' ? (
                    <span className="rounded-full bg-state-warning-bg px-2 py-0.5 text-[10.5px] font-semibold text-state-warning">
                      Abono {fmt(item.appliedAmount)} · resta {fmt(item.remainingAfter)}
                    </span>
                  ) : (
                    <span className="rounded-full bg-surface-muted-ui px-2 py-0.5 text-[10.5px] font-medium text-text-muted">
                      Sin cubrir
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Payment Date + Reference */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-[13px] font-semibold text-text-primary">
            Fecha del pago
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

      {/* Payment Method Segmented Pills */}
      <div>
        <span className="mb-1.5 block text-[13px] font-semibold text-text-primary">
          Método de pago
        </span>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Método de pago">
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
                className={`flex h-10 items-center justify-center gap-1.5 rounded-full text-xs font-semibold transition ${
                  active
                    ? 'bg-primary text-text-inverse shadow-sm'
                    : 'bg-surface-subtle text-text-secondary hover:bg-surface-muted-ui hover:text-text-primary'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {method.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Notes */}
      <label className="block">
        <span className="mb-1.5 block text-[13px] font-semibold text-text-primary">
          Notas
        </span>
        <textarea
          rows={2}
          maxLength={400}
          className={polymetTextareaClass}
          placeholder="Observaciones del pago (opcional)..."
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          disabled={saving || uncertain}
        />
      </label>

      {error ? (
        <p
          role="alert"
          className="rounded-xl border border-state-danger/30 bg-state-danger-bg px-3.5 py-2.5 text-xs font-semibold text-state-danger"
        >
          {error}
        </p>
      ) : null}
    </div>
  );

  // Embedded mode inside the centered payment modal.
  if (embedded) {
    if (!investor || !investment) {
      return (
        <div className="rounded-2xl bg-surface-subtle p-6 text-center">
          <p className="text-sm font-semibold text-text-primary">
            {error ?? 'Inversión no disponible.'}
          </p>
        </div>
      );
    }

    return (
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="iwm-liquidity-gradient relative overflow-hidden rounded-2xl p-4 text-white shadow-sm">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-8 -top-10 size-28 rounded-full bg-white/10"
          />
          <div className="relative z-10 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="break-words text-[11px] font-semibold uppercase tracking-[0.1em] text-white/75">
                {investor.name} · #{formatInvestmentCode(investment.code)}
              </p>
              <ScaledMoney
                value={pendingAmount}
                decimals={2}
                className="mt-1 block text-2xl font-extrabold leading-none tracking-tight text-white"
                prefixClassName="text-white/75"
                centsClassName="text-white/75"
              />
              <p className="mt-1.5 text-xs text-white/80 tabular-nums">
                Interés pendiente acumulado · Cuota mensual {fmt(cuota)}
              </p>
            </div>
            <span className="shrink-0 whitespace-nowrap rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold text-white tabular-nums backdrop-blur-xs">
              Resta: {fmt(allocationPreview.remainingPending)}
            </span>
          </div>
        </div>

        {formFields}
        {duplicateConfirmation}

        <div className="flex flex-col-reverse gap-2.5 border-t border-border-soft pt-4 sm:flex-row sm:justify-end">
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
              pendingAmount <= 0 ||
              investment.status !== 'ACTIVE' ||
              exceedsPending ||
              safeAmount <= 0
            }
            className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-primary px-5 text-xs font-bold text-text-inverse shadow-action transition hover:bg-primary-hover disabled:opacity-50"
          >
            <Banknote className="h-4 w-4" />
            {saving ? 'Registrando...' : 'Registrar pago y ver recibo'}
          </button>
        </div>
      </form>
    );
  }

  // Standalone full-width Bento Payment Desk at /inversionistas/pago
  return (
    <>
      <div className="min-h-screen w-full space-y-4 bg-page px-4 pb-10 pt-2 font-sans text-text-primary sm:px-6">
        <div className="w-full space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-secondary transition hover:text-text-primary"
              href={investor ? `/inversionistas/${investor.id}` : '/inversionistas'}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {investor ? `Volver a ${investor.name}` : 'Volver a inversionistas'}
            </Link>
            {investment && !pickerOpen ? (
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="rounded-full border border-border-soft bg-card px-3 py-1.5 text-xs font-semibold text-text-primary shadow-soft transition hover:bg-surface-subtle"
              >
                Cambiar inversión
              </button>
            ) : null}
          </div>

          <header>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
              Finanzas · Inversionistas
            </p>
            <h1 className="mt-1 text-[24px] font-bold tracking-[-0.02em]">
              Mesa de pagos a inversionistas
            </h1>
            <p className="mt-0.5 text-xs text-text-secondary">
              Selecciona una inversión, revisa los períodos pendientes y registra el pago con recibo
              inmediato.
            </p>
          </header>

          {/* Interactive Investor + Investment Picker (always reachable!) */}
          {(pickerOpen || !investment) && (
            <section className="rounded-panel border border-border-soft bg-card p-5 shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-text-primary">
                    1. Selecciona inversionista e inversión
                  </h2>
                  <p className="text-xs text-text-secondary">
                    Elige cualquier inversionista activo para ver sus inversiones disponibles.
                  </p>
                </div>
                {investment ? (
                  <button
                    type="button"
                    onClick={() => setPickerOpen(false)}
                    className="text-xs font-semibold text-primary hover:underline"
                  >
                    Ocultar selector
                  </button>
                ) : null}
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="lg:col-span-6">
                  <label className="flex h-10 items-center gap-2 rounded-xl border border-border-soft bg-surface-subtle px-3 focus-within:border-primary focus-within:bg-card">
                    <Search className="h-4 w-4 text-text-muted" />
                    <input
                      type="text"
                      className="min-w-0 flex-1 bg-transparent text-xs font-medium outline-none placeholder:text-text-muted"
                      placeholder="Buscar inversionista por nombre, código o cédula..."
                      value={investorQuery}
                      onChange={(e) => setInvestorQuery(e.target.value)}
                    />
                  </label>
                  <div className="mt-2.5 max-h-56 space-y-1.5 overflow-y-auto">
                    {filteredInvestors.length === 0 ? (
                      <p className="rounded-xl bg-surface-subtle p-4 text-center text-xs text-text-muted">
                        No se encontraron inversionistas activos.
                      </p>
                    ) : (
                      filteredInvestors.map((inv) => {
                        const active = selectedInvestorId === inv.id;
                        return (
                          <button
                            key={inv.id}
                            type="button"
                            onClick={() => {
                              setSelectedInvestorId(inv.id);
                              setSelectedInvestmentId(null);
                            }}
                            className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition ${
                              active
                                ? 'border-primary/30 bg-primary-soft text-primary'
                                : 'border-border-soft bg-surface-subtle/60 text-text-primary hover:bg-surface-subtle'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span
                                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                                  active ? 'bg-primary/10 text-primary' : 'bg-primary-soft text-primary'
                                }`}
                              >
                                <UserRound className="h-4 w-4" />
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-xs font-bold">{inv.name}</p>
                                <p
                                  className={`text-[11px] tabular-nums ${
                                    active ? 'text-primary' : 'text-text-muted'
                                  }`}
                                >
                                  #{formatInvestorCode(inv.code)} · Cap. {fmt(inv.totalCapital ?? inv.capital)}
                                </p>
                              </div>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="lg:col-span-6">
                  <p className="mb-2 text-xs font-semibold text-text-secondary">
                    {investor
                      ? `Inversiones activas de ${investor.name}`
                      : 'Inversiones disponibles'}
                  </p>
                  {loadingInvestment ? (
                    <div className="space-y-2">
                      <div className="h-14 animate-pulse rounded-xl bg-surface-muted-ui" />
                      <div className="h-14 animate-pulse rounded-xl bg-surface-muted-ui" />
                    </div>
                  ) : !investor ? (
                    <div className="flex h-40 items-center justify-center rounded-2xl border border-dashed border-border-strong-ui bg-surface-subtle/50 p-4 text-center text-xs text-text-muted">
                      Selecciona un inversionista a la izquierda para elegir su inversión.
                    </div>
                  ) : availableInvestments.length === 0 ? (
                    <div className="flex h-40 items-center justify-center rounded-2xl bg-surface-subtle p-4 text-center text-xs text-text-muted">
                      Este inversionista no tiene inversiones activas.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {availableInvestments.map((invst) => {
                        const active = selectedInvestmentId === invst.id;
                        return (
                          <button
                            key={invst.id}
                            type="button"
                            onClick={() => setSelectedInvestmentId(invst.id)}
                            className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition ${
                              active
                                ? 'border-primary bg-primary-soft/60'
                                : 'border-border-soft bg-surface-subtle/60 hover:border-border-strong-ui hover:bg-card'
                            }`}
                          >
                            <div>
                              <p className="text-xs font-bold text-text-primary">#{formatInvestmentCode(invst.code)}</p>
                              <p className="mt-0.5 text-[11px] text-text-secondary tabular-nums">
                                Cap. {fmt(invst.capital)} · {invst.rate}% · Cuota{' '}
                                {fmt(invst.monthlyPayment)}
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="text-[10.5px] font-semibold uppercase text-text-muted">
                                Pendiente
                              </p>
                              <p className="text-sm font-bold text-primary tabular-nums">
                                {fmt(invst.pendingAmount ?? 0)}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* Active Investment Strip + 8+4 Bento Payment Desk */}
          {investor && investment ? (
            <>
              <div className="flex w-full flex-wrap items-center gap-3 rounded-panel border border-border-soft bg-card px-4 py-3 shadow-card">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                  <TrendingUp className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1">
                  <h2 className="text-sm font-bold text-text-primary">{investor.name}</h2>
                  <Link
                    href={`/inversiones/${investment.id}`}
                    className="text-xs font-semibold text-primary hover:underline tabular-nums"
                  >
                    #{formatInvestmentCode(investment.code)}
                  </Link>
                  <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                    {investment.status === 'ACTIVE' ? 'Activa' : 'Retirada'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs text-text-secondary tabular-nums">
                  <span>
                    Capital: <strong className="text-text-primary">{fmt(investment.capital)}</strong>
                  </span>
                  <span>
                    Tasa: <strong className="text-text-primary">{investment.rate}%</strong>
                  </span>
                  <span>
                    Cuota: <strong className="text-primary">{fmt(cuota)}/mes</strong>
                  </span>
                </div>
              </div>

              <form onSubmit={handleSubmit}>
                <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
                  {/* Left 8 cols: Form */}
                  <div className="rounded-panel border border-border-soft bg-card p-5 shadow-card sm:p-6 xl:col-span-8">
                    <div className="mb-5 flex items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                        <Banknote className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div>
                        <h2 className="text-base font-bold text-text-primary">
                          Registrar pago de interés
                        </h2>
                        <p className="mt-0.5 text-xs text-text-secondary">
                          Puedes pagar el total pendiente o hacer un abono parcial. El recibo se
                          abre automáticamente al guardar.
                        </p>
                      </div>
                    </div>

                    {formFields}
                  </div>

                  {/* Right 4 cols: Sticky Live Receipt Preview */}
                  <aside className="space-y-4 xl:sticky xl:top-[84px] xl:col-span-4">
                    <div className="iwm-investor-hero-gradient rounded-panel p-5 text-white shadow-card">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/80">
                            Vista previa del pago
                          </p>
                          <p className="mt-1.5 text-[32px] font-bold leading-none tracking-[-0.03em] tabular-nums">
                            {fmt(safeAmount)}
                          </p>
                        </div>
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20">
                          <Wallet className="h-4 w-4" aria-hidden="true" />
                        </span>
                      </div>

                      <dl className="mt-4 space-y-2 border-t border-white/20 pt-3.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <dt className="text-white/80">Pendiente actual</dt>
                          <dd className="font-bold tabular-nums">{fmt(pendingAmount)}</dd>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <dt className="text-white/80">Quedará pendiente</dt>
                          <dd className="font-bold tabular-nums">
                            {fmt(allocationPreview.remainingPending)}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <dt className="text-white/80">Períodos cubiertos</dt>
                          <dd className="font-bold tabular-nums">
                            {allocationPreview.coveredFullCount} completos
                            {allocationPreview.coveredPartialCount > 0
                              ? ` · ${allocationPreview.coveredPartialCount} parcial`
                              : ''}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <dt className="text-white/80">Método / Fecha</dt>
                          <dd className="font-semibold tabular-nums">
                            {paymentMethod} · {paymentDate}
                          </dd>
                        </div>
                      </dl>

                      <button
                        type="submit"
                        disabled={
                          saving ||
                          !!createdPayment ||
                          pendingAmount <= 0 ||
                          investment.status !== 'ACTIVE' ||
                          exceedsPending ||
                          safeAmount <= 0
                        }
                        className="mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-white px-4 text-sm font-bold text-violet-700 shadow-md transition hover:bg-white/95 disabled:opacity-50"
                      >
                        <Banknote className="h-4 w-4" />
                        {saving ? 'Registrando pago...' : 'Confirmar pago y ver recibo'}
                      </button>
                    </div>

                    <div className="rounded-panel border border-border-soft bg-card p-4 shadow-card">
                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div className="rounded-xl bg-surface-subtle p-3">
                          <span className="inline-flex items-center gap-1 text-text-muted">
                            <Percent className="h-3.5 w-3.5" /> Tasa
                          </span>
                          <p className="mt-1 font-bold text-text-primary tabular-nums">
                            {investment.rate}% mensual
                          </p>
                        </div>
                        <div className="rounded-xl bg-surface-subtle p-3">
                          <span className="inline-flex items-center gap-1 text-text-muted">
                            <CalendarDays className="h-3.5 w-3.5" /> Vencimiento
                          </span>
                          <p className="mt-1 font-bold text-text-primary tabular-nums">
                            {investment.nextDueDate ? fmtDate(investment.nextDueDate) : '—'}
                          </p>
                        </div>
                      </div>
                    </div>
                  </aside>
                </div>
              </form>

              {/* Receipts Section below */}
              <div className="mt-2 rounded-panel border border-border-soft bg-card p-5 shadow-card">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <ReceiptText className="h-4 w-4 text-primary" />
                    <h3 className="text-sm font-bold text-text-primary">
                      Recibos de inversión #{formatInvestmentCode(investment.code)}
                    </h3>
                    <span className="rounded-full bg-surface-subtle px-2.5 py-0.5 text-xs font-semibold text-text-secondary tabular-nums">
                      {payments.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReceiptsOpen((open) => !open)}
                    className="rounded-full bg-surface-subtle px-3.5 py-1.5 text-xs font-semibold text-text-primary transition hover:bg-surface-muted-ui"
                  >
                    {receiptsOpen ? 'Ocultar recibos' : 'Recibos'}
                  </button>
                </div>

                {receiptsOpen && (
                  <div className="mt-4 space-y-2">
                    {payments.length === 0 ? (
                      <p className="rounded-xl bg-surface-subtle py-6 text-center text-xs text-text-muted">
                        Aún no hay recibos registrados para esta inversión.
                      </p>
                    ) : (
                      payments.map((payment) => (
                        <div
                          key={payment.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-soft bg-surface-subtle/60 px-4 py-3 text-xs"
                        >
                          <div>
                            <p className="font-bold text-text-primary">
                              Recibo #{formatInvestorReceiptCode(payment.receiptNumber)} ·{' '}
                              {formatPaymentPeriods(payment)}
                            </p>
                            <p className="mt-0.5 text-text-muted tabular-nums">
                              {fmtDate(payment.paymentDate)}
                              {payment.paymentMethod ? ` · ${payment.paymentMethod}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-sm font-bold text-primary tabular-nums">
                              {fmt(payment.amount)}
                            </span>
                            <button
                              type="button"
                              onClick={() => setReceiptToView(payment)}
                              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border-soft bg-card px-3 font-semibold text-text-primary hover:bg-surface-subtle"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Ver
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>

      {duplicateConfirmation}
      {createdPayment && investor && investment && (
        <PaymentReceiptModal
          newlyCreated
          payment={createdPayment}
          investor={investor}
          investment={investment}
          onClose={() => setCreatedPayment(null)}
        />
      )}

      {receiptToView && investor && investment && (
        <PaymentReceiptModal
          payment={receiptToView}
          investor={investor}
          investment={investment}
          onClose={() => setReceiptToView(null)}
        />
      )}
    </>
  );
}
