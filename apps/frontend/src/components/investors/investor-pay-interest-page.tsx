'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  ArrowDownRight,
  ArrowLeft,
  ArrowLeftRight,
  Banknote,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  FileText,
  ReceiptText,
  X,
} from 'lucide-react';
import type {
  InvestorInvestmentDetail,
  InvestorInvestmentMovementItem,
  InvestorItem,
  InvestorPaymentItem,
} from '@inversiones/shared';
import { usePermissions } from '@/lib/use-permissions';
import { getInvestor } from '@/lib/api/investors';
import { getInvestment, withdrawInvestmentCapital } from '@/lib/api/investments';
import { createInvestorPayment } from '@/lib/api/investor-payments';
import { formatInvestmentCode } from '@/lib/codes';
import { formatDop, formatCurrencyInput, parseCurrencyInput } from '@/lib/currency';
import { invalidateAfterInvestorMutation } from '@/lib/cache-invalidation';
import { fetchClientCache, readClientCache, writeClientCache } from '@/lib/client-cache';
import { formatBusinessDateInput, formatShortDate } from '@/lib/date-format';
import { findRecentPayment } from '@/lib/recent-payment-guard';
import {
  RecentPaymentBanner,
  RecentPaymentConfirmModal,
} from '@/components/ui/recent-payment-guard-ui';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { CountInCashToggle } from '@/components/ui/count-in-cash-toggle';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { PagePanelSkeleton } from '@/components/ui/polymet-skeleton';
import { PaymentReceiptModal } from './payment-receipt-modal';
import { CapitalAdditionReceiptModal } from './capital-addition-receipt-modal';
import { formatPaymentPeriods } from './payment-period-label';
import { simulateInvestorPaymentAllocation } from './investor-payment-allocation.helpers';
import { getScheduledWithdrawalTiming } from './investors-panel.helpers';

const fmt = (n: number | string) => formatDop(n, { decimals: 2 });

const MONTHS_SHORT = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

const PAYMENT_METHODS = [
  { value: 'Efectivo', label: 'Efectivo', icon: Banknote },
  { value: 'Transferencia', label: 'Transferencia', icon: ArrowLeftRight },
  { value: 'Cheque', label: 'Cheque', icon: FileText },
  { value: 'Tarjeta', label: 'Tarjeta', icon: CreditCard },
] as const;

const currentYear = new Date().getFullYear();
const currentMonth = new Date().getMonth() + 1;

interface InvestorWithdrawalReceiptData {
  movement: InvestorInvestmentMovementItem;
  investment: InvestorInvestmentDetail;
  previousCapital: number;
  previousMonthlyPayment: number;
  resultingCapital: number;
  resultingMonthlyPayment: number;
  interestPayment?: InvestorPaymentItem | null;
}

const pageClass =
  'min-h-screen w-full space-y-5 bg-page px-4 pb-10 pt-2 font-sans text-text-primary sm:px-6 xl:px-8';
const secondaryPillClass =
  'inline-flex h-10 items-center justify-center gap-2 rounded-full border border-border-soft bg-card px-4 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle hover:text-text-primary focus-visible:outline-2 focus-visible:outline-indigo-500';
const fieldInputClass =
  'h-11 w-full rounded-xl border border-transparent bg-surface-subtle px-3.5 text-sm font-medium text-text-primary outline-none transition placeholder:text-text-muted focus:bg-card focus:ring-2 focus:ring-indigo-500/25 disabled:opacity-60';
const fieldTextareaClass =
  'w-full resize-none rounded-xl border border-transparent bg-surface-subtle px-3.5 py-2.5 text-sm font-medium text-text-primary outline-none transition placeholder:text-text-muted focus:bg-card focus:ring-2 focus:ring-indigo-500/25 disabled:opacity-60';

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'IN';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export function InvestorPayInterestPage({ investorId }: { investorId: string }) {
  const searchParams = useSearchParams();
  return (
    <InvestorPaymentLoader
      key={investorId}
      investorId={investorId}
      requestedInvestmentId={searchParams.get('investmentId')}
      initialWithdrawal={searchParams.get('mode') === 'withdrawal'}
      from={searchParams.get('from')}
    />
  );
}

function InvestorPaymentLoader({
  investorId,
  requestedInvestmentId,
  initialWithdrawal,
  from,
}: {
  investorId: string;
  requestedInvestmentId: string | null;
  initialWithdrawal: boolean;
  from: string | null;
}) {
  const [investor, setInvestor] = useState(
    () => readClientCache<InvestorItem>(`investor:${investorId}`)?.data ?? null,
  );
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selection, setSelection] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchClientCache(`investor:${investorId}`, () => getInvestor(investorId), 30_000)
      .then((data) => {
        if (active) {
          setInvestor(data);
          setLoadError(false);
        }
      })
      .catch(() => {
        if (active) setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, [investorId, attempt]);

  if (loadError) {
    return (
      <LoadFailure
        onRetry={() => {
          setLoadError(false);
          setAttempt((n) => n + 1);
        }}
      />
    );
  }

  if (!investor) {
    return <PagePanelSkeleton variant="form" tone="investor" label="Cargando pago de intereses" />;
  }

  const investments = investor.investments ?? [];
  const activeInvestments = investments.filter((item) => item.status === 'ACTIVE');

  if (!activeInvestments.length) {
    return (
      <main className={pageClass}>
        <nav aria-label="Navegación de regreso" className="flex items-center gap-2">
          <Link
            href={`/inversionistas/${investorId}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-border-soft bg-card px-3.5 py-1.5 text-xs font-semibold text-text-secondary transition hover:border-indigo-500/35 hover:text-indigo-700 dark:hover:text-indigo-300"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            Volver a {investor.name}
          </Link>
        </nav>

        <header className="iwm-investor-hero-gradient relative overflow-hidden rounded-panel px-6 py-5 text-white shadow-xl shadow-indigo-950/20">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-12 size-40 rounded-full bg-white/10"
          />
          <div className="relative flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3.5">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-white/18 text-sm font-bold text-white ring-1 ring-white/25">
                {initialsOf(investor.name)}
              </span>
              <div className="min-w-0">
                <h1 className="truncate text-lg font-bold leading-tight text-white">
                  {investor.name}
                </h1>
                <p className="mt-0.5 text-xs font-medium text-white/80">Sin inversiones activas</p>
              </div>
            </div>
            <Link
              href={`/inversionistas/${investorId}`}
              className="inline-flex h-9 items-center justify-center rounded-full bg-white px-4 text-xs font-semibold text-indigo-700 transition hover:bg-white/95"
            >
              Ver perfil
            </Link>
          </div>
        </header>

        <section className="rounded-panel bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5">
          <div className="space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-text-primary">Sin inversiones activas</h2>
              <p className="text-sm text-text-secondary">
                {investor.name} no tiene inversiones activas para registrar pagos o devolver capital.
              </p>
            </div>
            <Link className={secondaryPillClass} href={`/inversionistas/${investorId}`}>
              Volver al perfil
            </Link>
          </div>
        </section>
      </main>
    );
  }

  const preferred = investments.find((item) => item.id === (selection ?? requestedInvestmentId));
  const activeInvestmentId =
    preferred?.id ??
    activeInvestments.find((item) => (item.pendingAmount ?? 0) > 0)?.id ??
    activeInvestments[0]?.id ??
    investments[0].id;

  return (
    <InvestmentPaymentLoader
      key={`${activeInvestmentId}:${initialWithdrawal}`}
      investor={investor}
      investmentId={activeInvestmentId}
      initialWithdrawal={initialWithdrawal}
      from={from}
      onSelect={setSelection}
    />
  );
}

function LoadFailure({ onRetry }: { onRetry: () => void }) {
  return (
    <main className={pageClass}>
      <section
        role="alert"
        className="space-y-3 rounded-panel bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5"
      >
        <h1 className="text-xl font-extrabold tracking-tight text-text-primary">
          No se pudo cargar el pago
        </h1>
        <p className="text-sm text-text-secondary">
          No pudimos obtener los datos actualizados de la inversión.
        </p>
        <button type="button" className={secondaryPillClass} onClick={onRetry}>
          Reintentar
        </button>
      </section>
    </main>
  );
}

function InvestmentPaymentLoader({
  investor,
  investmentId,
  initialWithdrawal,
  from,
  onSelect,
}: {
  investor: InvestorItem;
  investmentId: string;
  initialWithdrawal: boolean;
  from: string | null;
  onSelect: (id: string) => void;
}) {
  const [detail, setDetail] = useState<InvestorInvestmentDetail | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    fetchClientCache(`investment:${investmentId}`, () => getInvestment(investmentId), 30_000)
      .then((data) => {
        if (active) {
          if (data.investorId !== investor.id) {
            setLoadError(true);
            return;
          }
          setDetail(data);
          setLoadError(false);
        }
      })
      .catch(() => {
        if (active) setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, [investmentId, investor.id, attempt]);

  if (loadError) {
    return (
      <LoadFailure
        onRetry={() => {
          setLoadError(false);
          setAttempt((n) => n + 1);
        }}
      />
    );
  }

  if (!detail) {
    return <PagePanelSkeleton variant="form" tone="investor" label="Cargando pago de intereses" />;
  }

  return (
    <InvestorPaymentWorkspace
      initialInvestment={detail}
      investor={investor}
      initialIncludeCapitalWithdrawal={initialWithdrawal}
      from={from}
      onSelect={onSelect}
    />
  );
}

function InvestorPaymentWorkspace({
  initialInvestment,
  investor,
  initialIncludeCapitalWithdrawal,
  from,
  onSelect,
}: {
  initialInvestment: InvestorInvestmentDetail;
  investor: InvestorItem;
  initialIncludeCapitalWithdrawal: boolean;
  from: string | null;
  onSelect: (id: string) => void;
}) {
  const { can } = usePermissions();
  const canWithdraw = can('investors.manage');
  const cachedInvestment = initialInvestment;
  const [investment, setInvestment] = useState<InvestorInvestmentDetail>(cachedInvestment);
  const [payments, setPayments] = useState<InvestorPaymentItem[]>(cachedInvestment?.payments ?? []);

  const requestId = useRef<string | null>(null);

  const [periodMonth] = useState(cachedInvestment?.currentPeriodMonth ?? currentMonth);
  const [periodYear] = useState(cachedInvestment?.currentPeriodYear ?? currentYear);
  const [amount, setAmount] = useState(() =>
    cachedInvestment?.pendingAmount
      ? formatCurrencyInput(String(cachedInvestment.pendingAmount))
      : '',
  );
  const [paymentDate, setPaymentDate] = useState(() => formatBusinessDateInput());
  const [paymentMethod, setPaymentMethod] = useState<string>(PAYMENT_METHODS[0].value);
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [receiptsDialogOpen, setReceiptsDialogOpen] = useState(false);
  const [affectsBalance, setAffectsBalance] = useState(true);
  const [allowCustomInterest, setAllowCustomInterest] = useState(false);
  const [includeCapitalWithdrawal, setIncludeCapitalWithdrawal] = useState(
    initialIncludeCapitalWithdrawal && canWithdraw && initialInvestment.status === 'ACTIVE',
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
  const [completed, setCompleted] = useState(false);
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

  const [receipt, setReceipt] = useState<{
    payment: InvestorPaymentItem;
    investment: InvestorInvestmentDetail;
    newlyCreated?: boolean;
  } | null>(null);
  const [refreshFailed, setRefreshFailed] = useState(false);

  const activeInvestmentId = investment.id;
  const activeInvestments = useMemo(
    () => (investor.investments ?? []).filter((item) => item.status === 'ACTIVE'),
    [investor.investments],
  );
  const sortedPayments = useMemo(
    () =>
      [...payments].sort(
        (a, b) => new Date(b.paymentDate).getTime() - new Date(a.paymentDate).getTime(),
      ),
    [payments],
  );

  const backHref =
    from === 'inversionistas'
      ? '/inversionistas'
      : from === 'inversion'
        ? `/inversiones/${activeInvestmentId}`
        : from === 'agenda'
          ? '/agenda'
          : `/inversionistas/${investor.id}`;
  const backLabel =
    from === 'inversionistas'
      ? 'Volver a inversionistas'
      : from === 'inversion'
        ? 'Volver a la inversión'
        : from === 'agenda'
          ? 'Volver a agenda'
          : `Volver a ${investor.name ?? 'inversionista'}`;

  const navigationLocked = saving || uncertain;
  const locked = navigationLocked || completed;
  const capitalOnlyUncertain =
    uncertain && includeCapitalWithdrawal && (!amount.trim() || parseCurrencyInput(amount) === 0);

  async function refreshDetail() {
    try {
      const refreshed = await getInvestment(investment.id);
      writeClientCache(`investment:${investment.id}`, refreshed, 30_000);
      setInvestment(refreshed);
      setPayments(refreshed.payments ?? []);
      setRefreshFailed(false);
    } catch {
      setRefreshFailed(true);
    }
  }

  const cuota = investment ? Number(investment.monthlyPayment) : 0;
  const currentCapital = investment ? Number(investment.capital) : 0;
  const currentRate = investment ? Number(investment.rate) : 0;
  const pendingAmount = investment?.pendingAmount ?? 0;
  const pendingMonths = investment?.pendingMonths ?? investment?.pendingPeriods?.length ?? 0;
  const statusPillLabel =
    pendingMonths > 0
      ? `${pendingMonths} ${pendingMonths === 1 ? 'mes pendiente' : 'meses pendientes'}`
      : pendingAmount > 0
        ? 'Interés pendiente'
        : 'Al día';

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
    (!Number.isFinite(capitalWithdrawalNumber) || capitalWithdrawalNumber <= 0 || exceedsCapital);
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
  const totalDeliveryAmount = Math.round((safeAmount + safeCapitalWithdrawal) * 100) / 100;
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

  const showModeSwitcher = canWithdraw && investment.status === 'ACTIVE' && currentCapital > 0;
  const hasMultipleInvestments = activeInvestments.length > 1;

  function applyPreset(value: number) {
    const capped = customInterestActive
      ? Math.max(0, value)
      : Math.min(Math.max(0, value), pendingAmount);
    setAmount(capped > 0 ? formatCurrencyInput(String(capped)) : '');
    setError(null);
  }

  function enableCapitalWithdrawalWithAmount(targetAmount: number) {
    setIncludeCapitalWithdrawal(true);
    setCapitalWithdrawalAmount(targetAmount > 0 ? formatCurrencyInput(String(targetAmount)) : '');
    setError(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    setError(null);
    if (!investor || !investment || capitalOnlyUncertain) return;
    if (includeCapitalWithdrawal) {
      if (!canWithdraw) return;
      if (
        !Number.isFinite(capitalWithdrawalNumber) ||
        capitalWithdrawalNumber <= 0 ||
        exceedsCapital ||
        !paymentDate
      ) {
        setError(`Ingresa un monto de capital a devolver válido (máximo ${fmt(currentCapital)}).`);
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
    if (saving || completed || createdPayment || createdWithdrawalReceipt || inFlight.current) {
      return;
    }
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
      completed ||
      createdPayment ||
      createdWithdrawalReceipt ||
      inFlight.current ||
      capitalOnlyUncertain
    ) {
      return;
    }
    if (!paymentDate) return;
    if (includeCapitalWithdrawal) {
      if (!canWithdraw) return;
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
        setCompleted(true);
        setUncertain(false);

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
          setCreatedWithdrawalReceipt({
            movement: createdMovement,
            investment: updated,
            previousCapital,
            previousMonthlyPayment,
            resultingCapital: Number(updated.capital),
            resultingMonthlyPayment: Number(updated.monthlyPayment),
            interestPayment: createdInterestPayment,
          });
        } else if (createdInterestPayment) {
          setCreatedPayment(createdInterestPayment);
          setReceipt({ payment: createdInterestPayment, investment: updated, newlyCreated: true });
        }
        void refreshDetail();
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
      setCompleted(true);
      setUncertain(false);

      invalidateAfterInvestorMutation({ investorId: investor.id, investmentId: investment.id });
      setCreatedPayment(payment);
      setPayments((items) => [payment, ...items.filter((item) => item.id !== payment.id)]);
      setReceipt({ payment, investment, newlyCreated: true });
      void refreshDetail();
    } catch (err: unknown) {
      const status =
        typeof err === 'object' && err !== null && 'response' in err
          ? (err as { response?: { status?: number } }).response?.status
          : undefined;
      const resultUncertain = status === undefined || status >= 500;
      setUncertain(resultUncertain);
      if (!resultUncertain) requestId.current = null;

      const msg =
        typeof err === 'object' && err !== null && 'response' in err
          ? String(
              (err as { response?: { data?: { message?: string } } }).response?.data?.message ??
                'Error al registrar el pago',
            )
          : 'Error al registrar el pago';
      setError(
        resultUncertain
          ? includeCapitalWithdrawal && safeAmount === 0
            ? 'No se pudo confirmar la entrega. Consulta los movimientos antes de registrar otra devolución de capital.'
            : 'No se pudo confirmar la respuesta del servidor. Reintenta este mismo pago; el sistema evita duplicarlo.'
          : msg,
      );
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const paymentDeskCard = (
    <section className="rounded-panel bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5">
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Card Header: Title + Compact Segmented Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-soft pb-4">
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold tracking-tight text-text-primary">
              {includeCapitalWithdrawal ? 'Devolver capital' : 'Registrar pago de intereses'}
            </h2>
            <p className="mt-0.5 text-xs text-text-secondary tabular-nums">
              Inversión #{formatInvestmentCode(investment.code)} · {investor.name}
            </p>
          </div>

          {showModeSwitcher && (
            <div
              role="tablist"
              aria-label="Tipo de operación"
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface-subtle p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={!includeCapitalWithdrawal}
                disabled={locked}
                onClick={() => {
                  setIncludeCapitalWithdrawal(false);
                  setError(null);
                }}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold transition ${
                  !includeCapitalWithdrawal
                    ? 'iwm-investor-hero-gradient text-white shadow-sm'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                <Banknote className="size-3.5 shrink-0" aria-hidden="true" />
                Pagar intereses
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={includeCapitalWithdrawal}
                disabled={locked}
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
                className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold transition ${
                  includeCapitalWithdrawal
                    ? 'iwm-investor-hero-gradient text-white shadow-sm'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                <ArrowDownRight className="size-3.5 shrink-0" aria-hidden="true" />
                Devolver capital
              </button>
            </div>
          )}
        </div>

        {/* Contextual Banners */}
        <RecentPaymentBanner match={recentPayment} currentAmount={safeAmount} />

        {scheduledWithdrawalMeta && (
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${
              scheduledWithdrawalMeta.urgency === 'overdue' ||
              scheduledWithdrawalMeta.urgency === 'today'
                ? 'border-state-danger/30 bg-state-danger-bg/70'
                : 'border-amber-400/35 bg-state-warning-bg/75'
            }`}
          >
            <div className="flex min-w-0 items-start gap-2.5">
              <CalendarClock
                className={`mt-0.5 size-4 shrink-0 ${
                  scheduledWithdrawalMeta.urgency === 'overdue' ||
                  scheduledWithdrawalMeta.urgency === 'today'
                    ? 'text-state-danger'
                    : 'text-state-warning'
                }`}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-xs font-bold text-text-primary tabular-nums">
                  Retiro programado: {fmt(investment.scheduledWithdrawalAmount ?? currentCapital)} ·{' '}
                  {scheduledWithdrawalMeta.shortDateLabel} ({scheduledWithdrawalMeta.countdownLabel}
                  )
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
                disabled={locked || !canWithdraw}
                onClick={() =>
                  enableCapitalWithdrawalWithAmount(
                    Number(investment.scheduledWithdrawalAmount ?? currentCapital),
                  )
                }
                className="iwm-investor-hero-gradient inline-flex h-8 shrink-0 items-center rounded-full px-3.5 text-xs font-bold text-white shadow-sm transition hover:opacity-95 disabled:opacity-50"
              >
                Aplicar retiro
              </button>
            )}
          </div>
        )}

        {completed && !refreshFailed && (
          <p
            role="status"
            className="flex items-center gap-2 rounded-2xl bg-state-success-bg px-4 py-3 text-xs font-semibold text-state-success"
          >
            <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
            Operación registrada correctamente. Puedes consultar el recibo desde el botón Ver
            recibos.
          </p>
        )}

        {refreshFailed && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-state-warning-bg px-4 py-3 text-xs font-semibold text-state-warning"
          >
            <span>El pago se registró. Falta actualizar el detalle de la inversión.</span>
            <button
              type="button"
              onClick={() => void refreshDetail()}
              className="inline-flex h-8 items-center rounded-full bg-card px-3 text-xs font-semibold text-text-primary shadow-soft transition hover:bg-surface-subtle"
            >
              Reintentar
            </button>
          </div>
        )}

        {capitalOnlyUncertain && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl bg-state-warning-bg px-4 py-3 text-xs font-semibold text-state-warning"
          >
            <span>
              La entrega está pendiente de verificación. El reenvío está bloqueado para evitar
              duplicados.
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void refreshDetail()}
                className="inline-flex h-8 items-center rounded-full bg-card px-3 text-xs font-semibold text-text-primary shadow-soft transition hover:bg-surface-subtle"
              >
                Reintentar consulta
              </button>
              <Link
                href={`/inversiones/${investment.id}`}
                className="inline-flex h-8 items-center rounded-full bg-card px-3 text-xs font-semibold text-text-primary shadow-soft transition hover:bg-surface-subtle"
              >
                Ver movimientos
              </Link>
            </div>
          </div>
        )}

        {/* Balanced 2-Column Internal Grid */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
          {/* Left Half: Amount & Allocation / Impact */}
          <div className="min-w-0 space-y-4">
            {includeCapitalWithdrawal ? (
              <>
                <div>
                  <label
                    htmlFor="investor-payment-capital-withdrawal"
                    className="block text-sm font-bold text-text-primary"
                  >
                    Capital a devolver (RD$)
                  </label>
                  <div
                    className={`mt-2 flex h-14 items-center rounded-2xl bg-surface-subtle px-4 transition focus-within:bg-card focus-within:ring-2 ${
                      invalidCapitalWithdrawal || exceedsCapital
                        ? 'ring-2 ring-state-danger/35'
                        : 'focus-within:ring-indigo-500/25'
                    }`}
                  >
                    <span className="text-sm font-semibold text-text-muted">RD$</span>
                    <input
                      id="investor-payment-capital-withdrawal"
                      autoFocus={false}
                      type="text"
                      inputMode="decimal"
                      disabled={locked}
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
                          disabled={locked}
                          onClick={() =>
                            setCapitalWithdrawalAmount(
                              formatCurrencyInput(String(investment.scheduledWithdrawalAmount)),
                            )
                          }
                          className="rounded-full bg-state-warning-bg px-3 py-1 text-xs font-bold text-state-warning tabular-nums transition hover:opacity-85 disabled:opacity-40"
                        >
                          Programado ({fmt(investment.scheduledWithdrawalAmount)})
                        </button>
                      )}
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() =>
                        setCapitalWithdrawalAmount(formatCurrencyInput(String(currentCapital)))
                      }
                      className="rounded-full bg-indigo-500/12 px-3 py-1 text-xs font-bold text-indigo-700 tabular-nums transition hover:bg-indigo-500/20 disabled:opacity-40 dark:text-indigo-300"
                    >
                      Todo el capital ({fmt(currentCapital)})
                    </button>
                  </div>
                  {exceedsCapital && (
                    <p className="mt-2 text-xs font-semibold text-state-danger">
                      Supera el capital disponible ({fmt(currentCapital)}).
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="investor-payment-amount"
                      className="text-xs font-semibold text-text-secondary"
                    >
                      Interés acordado (opcional)
                    </label>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {pendingAmount > 0 && (
                        <button
                          type="button"
                          disabled={locked}
                          onClick={() => applyPreset(pendingAmount)}
                          className="rounded-full bg-indigo-500/12 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700 tabular-nums transition hover:bg-indigo-500/20 dark:text-indigo-300"
                        >
                          Pendiente ({fmt(pendingAmount)})
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => {
                          setAmount('');
                          setError(null);
                        }}
                        className="rounded-full bg-surface-subtle px-2.5 py-0.5 text-[11px] font-semibold text-text-secondary transition hover:bg-surface-muted-ui hover:text-text-primary"
                      >
                        RD$ 0
                      </button>
                    </div>
                  </div>
                  <div
                    className={`mt-1.5 flex h-11 items-center rounded-xl bg-surface-subtle px-3.5 transition focus-within:bg-card focus-within:ring-2 ${
                      invalidAmount ? 'ring-2 ring-state-danger/35' : 'focus-within:ring-indigo-500/25'
                    }`}
                  >
                    <span className="text-xs font-semibold text-text-muted">RD$</span>
                    <input
                      id="investor-payment-amount"
                      type="text"
                      inputMode="decimal"
                      disabled={locked}
                      value={amount}
                      onChange={(event) => {
                        setAmount(formatCurrencyInput(event.target.value));
                        setError(null);
                      }}
                      placeholder="0.00 (solo capital)"
                      className="h-full min-w-0 flex-1 bg-transparent px-2.5 text-base font-extrabold tabular-nums text-text-primary outline-none placeholder:text-text-muted"
                    />
                  </div>
                </div>

                {/* Capital -> New Capital / New Monthly Payment Impact Strip */}
                <div className="space-y-2.5 rounded-2xl bg-surface-subtle/75 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-text-primary">Impacto en la inversión</p>
                    {isFullCapitalWithdrawal && (
                      <span className="inline-flex rounded-full bg-state-warning-bg px-2.5 py-0.5 text-[11px] font-bold text-state-warning">
                        Cierra inversión
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-xl bg-card p-3 shadow-soft dark:ring-1 dark:ring-white/5">
                      <p className="text-[11px] font-semibold text-text-muted">Capital resultante</p>
                      <p className="mt-1 text-xs text-text-secondary tabular-nums">
                        {fmt(currentCapital)} →{' '}
                        <span className="text-sm font-extrabold text-indigo-700 dark:text-indigo-300">
                          {fmt(resultingCapital)}
                        </span>
                      </p>
                    </div>
                    <div className="rounded-xl bg-card p-3 shadow-soft dark:ring-1 dark:ring-white/5">
                      <p className="text-[11px] font-semibold text-text-muted">
                        Nueva cuota mensual
                      </p>
                      <p className="mt-1 text-xs text-text-secondary tabular-nums">
                        {fmt(cuota)} →{' '}
                        <span className="text-sm font-extrabold text-text-primary">
                          {fmt(resultingMonthlyPayment)}
                        </span>
                      </p>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div>
                  <label
                    htmlFor="investor-payment-amount"
                    className="block text-sm font-bold text-text-primary"
                  >
                    Monto de interés a pagar (RD$)
                  </label>
                  <div
                    className={`mt-2 flex h-14 items-center rounded-2xl bg-surface-subtle px-4 transition focus-within:bg-card focus-within:ring-2 ${
                      invalidAmount || exceedsPending
                        ? 'ring-2 ring-state-danger/35'
                        : 'focus-within:ring-indigo-500/25'
                    }`}
                  >
                    <span className="text-sm font-semibold text-text-muted">RD$</span>
                    <input
                      id="investor-payment-amount"
                      autoFocus={false}
                      className="h-full min-w-0 flex-1 bg-transparent px-3 text-2xl font-extrabold tabular-nums text-text-primary outline-none placeholder:text-text-muted"
                      type="text"
                      inputMode="decimal"
                      placeholder="0.00"
                      value={amount}
                      onChange={(event) => {
                        setAmount(formatCurrencyInput(event.target.value));
                        setError(null);
                      }}
                      disabled={locked || (!customInterestActive && pendingAmount <= 0)}
                    />
                  </div>

                  {/* Single Clean Row of Preset Pills */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {pendingAmount > 0 && (
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => applyPreset(pendingAmount)}
                        className="rounded-full bg-indigo-500/12 px-3 py-1 text-xs font-bold text-indigo-700 tabular-nums transition hover:bg-indigo-500/20 disabled:opacity-40 dark:text-indigo-300"
                      >
                        Todo pendiente ({fmt(pendingAmount)})
                      </button>
                    )}
                    {cuota > 0 && cuota < pendingAmount && (
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => applyPreset(cuota)}
                        className="rounded-full bg-surface-subtle px-3 py-1 text-xs font-semibold text-text-secondary tabular-nums transition hover:bg-surface-muted-ui hover:text-text-primary disabled:opacity-40"
                      >
                        1 mes ({fmt(cuota)})
                      </button>
                    )}
                    <button
                      type="button"
                      aria-pressed={allowCustomInterest}
                      disabled={locked}
                      onClick={() => {
                        setAllowCustomInterest((prev) => !prev);
                        setError(null);
                      }}
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                        allowCustomInterest
                          ? 'bg-indigo-500/15 text-indigo-700 ring-1 ring-inset ring-indigo-500/30 dark:text-indigo-300'
                          : 'bg-surface-subtle text-text-secondary hover:bg-surface-muted-ui hover:text-text-primary'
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
                      Puedes registrar el interés acordado aunque no haya corte vencido.
                    </p>
                  ) : null}
                </div>

                {/* Inline FIFO Allocation Strip */}
                <div className="rounded-2xl bg-surface-subtle/75 p-4">
                  <p className="text-xs font-bold text-text-primary">Aplicación por período (FIFO)</p>
                  {allocationPreview.items.length > 0 ? (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      {allocationPreview.items.map((item) => {
                        const periodLabel = `${MONTHS_SHORT[item.periodMonth - 1]} ${item.periodYear}`;
                        if (item.status === 'FULL') {
                          return (
                            <span
                              key={`${item.periodYear}-${item.periodMonth}`}
                              title={`${periodLabel}: Saldado (${fmt(item.appliedAmount)})`}
                              className="inline-flex items-center rounded-full bg-state-success-bg px-2.5 py-1 text-[11px] font-semibold text-state-success tabular-nums"
                            >
                              {periodLabel} · Saldado
                            </span>
                          );
                        }
                        if (item.status === 'PARTIAL') {
                          return (
                            <span
                              key={`${item.periodYear}-${item.periodMonth}`}
                              title={`${periodLabel}: Abono ${fmt(item.appliedAmount)}, resta ${fmt(item.remainingAfter)}`}
                              className="inline-flex items-center rounded-full bg-state-warning-bg px-2.5 py-1 text-[11px] font-semibold text-state-warning tabular-nums"
                            >
                              {periodLabel} · Abono ({fmt(item.appliedAmount)})
                            </span>
                          );
                        }
                        return (
                          <span
                            key={`${item.periodYear}-${item.periodMonth}`}
                            title={`${periodLabel}: Pendiente ${fmt(item.periodBalance)}`}
                            className="inline-flex items-center rounded-full bg-card px-2.5 py-1 text-[11px] font-medium text-text-muted tabular-nums ring-1 ring-inset ring-border-soft"
                          >
                            {periodLabel} · Pendiente
                          </span>
                        );
                      })}
                    </div>
                  ) : (
                    <p
                      role="status"
                      className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-state-success-bg px-3 py-1 text-xs font-semibold text-state-success"
                    >
                      <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                      Al día — sin cortes vencidos
                    </p>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Right Half: Method, Date, Reference, Notes & Cash Toggle */}
          <div className="min-w-0 space-y-4">
            <div>
              <span className="mb-2 block text-xs font-semibold text-text-secondary">
                Método de pago
              </span>
              <div
                className="grid grid-cols-2 gap-2"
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
                      disabled={locked}
                      onClick={() => setPaymentMethod(method.value)}
                      className={`flex h-10 items-center justify-center gap-1.5 rounded-full text-xs font-semibold transition ${
                        active
                          ? 'iwm-investor-hero-gradient text-white shadow-sm'
                          : 'bg-surface-subtle text-text-secondary hover:bg-surface-muted-ui hover:text-text-primary'
                      }`}
                    >
                      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{method.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="investor-payment-date"
                className="block text-xs font-semibold text-text-secondary"
              >
                Fecha del pago
              </label>
              <div
                className={locked ? 'pointer-events-none opacity-60' : undefined}
                aria-disabled={locked || undefined}
              >
                <DatePickerInput
                  id="investor-payment-date"
                  value={paymentDate}
                  displayValue={formatShortDate(paymentDate)}
                  onChange={setPaymentDate}
                  placeholder="Seleccionar fecha"
                  className={`${fieldInputClass} tabular-nums`}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="investor-payment-reference"
                className="block text-xs font-semibold text-text-secondary"
              >
                Referencia / Comprobante
              </label>
              <input
                id="investor-payment-reference"
                type="text"
                maxLength={120}
                className={fieldInputClass}
                placeholder="Ej. Transferencia #48291 (opcional)"
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                disabled={locked}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="investor-payment-notes"
                className="block text-xs font-semibold text-text-secondary"
              >
                Notas
              </label>
              <textarea
                id="investor-payment-notes"
                rows={2}
                maxLength={400}
                className={fieldTextareaClass}
                placeholder="Observaciones adicionales (opcional)..."
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                disabled={locked}
              />
            </div>

            <CountInCashToggle
              checked={affectsBalance}
              onChange={setAffectsBalance}
              disabled={locked}
              direction="out"
            />
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-xl border border-state-danger/25 bg-state-danger-bg px-3.5 py-2.5 text-xs font-semibold text-state-danger"
          >
            {error}
          </p>
        )}

        {/* Clean Action Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-soft pt-5">
          <p className="text-xs font-semibold text-text-secondary tabular-nums">
            {includeCapitalWithdrawal ? 'Total a entregar: ' : 'Resta después del pago: '}
            <span className="text-sm font-extrabold text-text-primary">
              {fmt(
                includeCapitalWithdrawal ? totalDeliveryAmount : allocationPreview.remainingPending,
              )}
            </span>
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={backHref}
              aria-disabled={navigationLocked}
              onClick={(event) => {
                if (navigationLocked) event.preventDefault();
              }}
              className={secondaryPillClass}
            >
              Cancelar
            </Link>
            <button
              type="submit"
              disabled={
                saving ||
                completed ||
                capitalOnlyUncertain ||
                !!createdPayment ||
                !!createdWithdrawalReceipt ||
                investment.status !== 'ACTIVE' ||
                (includeCapitalWithdrawal
                  ? safeCapitalWithdrawal <= 0 || exceedsCapital || amountNumber < 0
                  : (!customInterestActive && pendingAmount <= 0) ||
                    exceedsPending ||
                    safeAmount <= 0)
              }
              className="iwm-investor-hero-gradient inline-flex h-10 items-center justify-center gap-2 rounded-full px-5 text-xs font-bold text-white shadow-lg shadow-indigo-950/20 transition hover:opacity-95 disabled:opacity-50"
            >
              <Banknote className="size-4" aria-hidden="true" />
              {saving
                ? 'Registrando...'
                : includeCapitalWithdrawal
                  ? `Confirmar entrega (${fmt(totalDeliveryAmount)})`
                  : 'Registrar pago'}
            </button>
          </div>
        </div>
      </form>
    </section>
  );

  return (
    <main className={pageClass}>
      {/* Sleek Minimal Top Nav */}
      <nav aria-label="Navegación de regreso" className="flex flex-wrap items-center gap-2">
        <Link
          href={backHref}
          aria-disabled={navigationLocked}
          onClick={(event) => {
            if (navigationLocked) event.preventDefault();
          }}
          className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-border-soft bg-card px-3.5 py-1.5 text-xs font-semibold text-text-secondary transition hover:border-indigo-500/35 hover:text-indigo-700 dark:hover:text-indigo-300"
        >
          <ArrowLeft className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{backLabel}</span>
        </Link>
      </nav>

      {/* Full-Width Indigo Hero Banner */}
      <header className="iwm-investor-hero-gradient relative overflow-hidden rounded-panel px-6 py-4 text-white shadow-xl shadow-indigo-950/20">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-16 size-48 rounded-full bg-white/10"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-16 left-1/3 size-40 rounded-full bg-white/5"
        />
        <div className="relative space-y-3.5">
          <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-white/18 text-sm font-bold text-white ring-1 ring-white/25">
                {initialsOf(investor.name)}
              </span>
              <div className="min-w-0 space-y-1">
                <h1 className="sr-only">
                  {includeCapitalWithdrawal ? 'Devolver capital' : 'Pagar intereses'}
                </h1>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-lg font-bold leading-tight text-white">
                    {investor.name}
                  </span>
                  <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-white">
                    #{formatInvestmentCode(investment.code)}
                  </span>
                  <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-white">
                    {statusPillLabel}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setReceiptsDialogOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/15 px-3.5 text-xs font-semibold text-white ring-1 ring-inset ring-white/25 transition hover:bg-white/25"
              >
                <ReceiptText className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="tabular-nums">Ver recibos ({payments.length})</span>
              </button>
              <Link
                href={`/inversionistas/${investor.id}`}
                aria-disabled={navigationLocked}
                onClick={(event) => {
                  if (navigationLocked) event.preventDefault();
                }}
                className="inline-flex h-9 items-center justify-center rounded-full bg-white px-4 text-xs font-semibold text-indigo-700 transition hover:bg-white/95"
              >
                Ver perfil
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 border-t border-white/15 pt-3.5 sm:grid-cols-4">
            <HeroMetric label="Interés pendiente">
              <ScaledMoney value={pendingAmount} decimals={2} />
            </HeroMetric>
            <HeroMetric label="Cuota mensual">
              <ScaledMoney value={cuota} decimals={2} />
            </HeroMetric>
            <HeroMetric label="Capital activo">
              <ScaledMoney value={currentCapital} decimals={2} />
            </HeroMetric>
            <HeroMetric label="Tasa mensual">
              <span className="tabular-nums">{currentRate}% mensual</span>
            </HeroMetric>
          </div>
        </div>
      </header>

      {/* Main Content: Vertical Investment Sidebar (when >1) + Payment Desk Card */}
      {hasMultipleInvestments ? (
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[310px_minmax(0,1fr)]">
          <aside className="rounded-panel bg-card p-4 shadow-card dark:ring-1 dark:ring-white/5 xl:sticky xl:top-[84px]">
            <div className="flex items-center justify-between gap-2 px-1">
              <h2 className="text-sm font-bold text-text-primary">Inversiones activas</h2>
              <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-indigo-500/12 px-2 text-xs font-bold tabular-nums text-indigo-700 dark:text-indigo-300">
                {activeInvestments.length}
              </span>
            </div>

            <div className="mt-3 max-h-[520px] space-y-2 overflow-y-auto pr-0.5">
              {activeInvestments.map((item) => {
                const selected = item.id === investment.id;
                const itemPending = selected
                  ? pendingAmount
                  : Number(item.pendingAmount ?? 0);
                const itemCapital = selected ? currentCapital : Number(item.capital);
                const itemCuota = selected ? cuota : Number(item.monthlyPayment);
                const itemPendingMonths = selected
                  ? pendingMonths
                  : Number(item.pendingMonths ?? item.pendingPeriods?.length ?? 0);

                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={navigationLocked}
                    aria-pressed={selected}
                    onClick={() => onSelect(item.id)}
                    className={`w-full rounded-2xl border p-3.5 text-left transition disabled:opacity-60 ${
                      selected
                        ? 'border-indigo-500/40 bg-indigo-500/10 ring-1 ring-inset ring-indigo-500/30'
                        : 'border-border-soft bg-surface-subtle/40 hover:border-indigo-500/25 hover:bg-surface-subtle'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold tabular-nums text-text-primary">
                        #{formatInvestmentCode(item.code)}
                      </span>
                      {itemPending > 0 ? (
                        <span
                          className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                            itemPendingMonths >= 2
                              ? 'bg-state-danger-bg text-state-danger'
                              : 'bg-state-warning-bg text-state-warning'
                          }`}
                        >
                          Pendiente {formatDop(itemPending, { decimals: 0 })}
                        </span>
                      ) : (
                        <span className="inline-flex shrink-0 items-center rounded-full bg-state-success-bg px-2 py-0.5 text-[11px] font-bold text-state-success">
                          Al día
                        </span>
                      )}
                    </div>

                    <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-border-soft/70 pt-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-text-muted">Capital</p>
                        <ScaledMoney
                          value={itemCapital}
                          decimals={0}
                          className="mt-0.5 block text-xs font-bold text-text-primary"
                        />
                      </div>
                      <div className="min-w-0 text-right">
                        <p className="text-[11px] font-medium text-text-muted">Cuota / mes</p>
                        <ScaledMoney
                          value={itemCuota}
                          decimals={0}
                          className="mt-0.5 block text-xs font-bold text-text-primary"
                        />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          <div className="min-w-0">{paymentDeskCard}</div>
        </div>
      ) : (
        paymentDeskCard
      )}

      {/* Ver recibos Radix Dialog */}
      <Dialog.Root open={receiptsDialogOpen} onOpenChange={setReceiptsDialogOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[70] bg-slate-950/45 backdrop-blur-xs" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-[71] max-h-[85vh] w-[min(92vw,560px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[20px] border border-border-soft bg-card p-6 shadow-modal outline-none dark:ring-1 dark:ring-white/10">
            <div className="flex items-start justify-between gap-4 border-b border-border-soft pb-4">
              <div>
                <Dialog.Title className="text-base font-bold text-text-primary">
                  Recibos de la inversión #{formatInvestmentCode(investment.code)}
                </Dialog.Title>
                <Dialog.Description className="mt-1 text-xs text-text-secondary">
                  Historial de pagos registrados para {investor.name} ({payments.length}).
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Cerrar recibos"
                  className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-secondary transition hover:bg-surface-muted-ui hover:text-text-primary"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </Dialog.Close>
            </div>

            <div className="mt-4">
              {sortedPayments.length > 0 ? (
                <ul className="divide-y divide-border-soft">
                  {sortedPayments.map((payment) => (
                    <li
                      key={payment.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-text-primary">
                          {formatPaymentPeriods(payment)}
                        </p>
                        <p className="mt-0.5 text-xs text-text-muted tabular-nums">
                          {formatShortDate(payment.paymentDate)}
                          {payment.paymentMethod ? ` · ${payment.paymentMethod}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <ScaledMoney
                          value={Number(payment.amount)}
                          decimals={2}
                          className="text-sm font-bold text-text-primary"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setReceiptsDialogOpen(false);
                            setReceipt({ payment, investment });
                          }}
                          className="inline-flex h-8 items-center rounded-full bg-indigo-500/12 px-3 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-500/20 dark:text-indigo-300"
                        >
                          Ver recibo
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-2xl bg-surface-subtle/70 px-4 py-8 text-center text-xs font-medium text-text-muted">
                  Todavía no hay pagos registrados en esta inversión.
                </p>
              )}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <RecentPaymentConfirmModal
        open={confirmDuplicateOpen}
        match={recentPayment}
        currentAmount={includeCapitalWithdrawal ? totalDeliveryAmount : safeAmount}
        targetDate={paymentDate}
        targetLabel={`Inversión #${formatInvestmentCode(investment.code)} · ${investor.name}`}
        busy={saving}
        onCancel={() => setConfirmDuplicateOpen(false)}
        onConfirm={() => void executePayment()}
      />

      {receipt && (
        <PaymentReceiptModal
          payment={receipt.payment}
          investor={investor}
          investment={receipt.investment}
          newlyCreated={receipt.newlyCreated}
          onClose={() => setReceipt(null)}
        />
      )}

      {createdWithdrawalReceipt && (
        <CapitalAdditionReceiptModal
          movement={createdWithdrawalReceipt.movement}
          investor={investor}
          investment={createdWithdrawalReceipt.investment}
          previousCapital={createdWithdrawalReceipt.previousCapital}
          previousMonthlyPayment={createdWithdrawalReceipt.previousMonthlyPayment}
          resultingCapital={createdWithdrawalReceipt.resultingCapital}
          resultingMonthlyPayment={createdWithdrawalReceipt.resultingMonthlyPayment}
          onClose={() => {
            if (createdWithdrawalReceipt.interestPayment) {
              setReceipt({
                payment: createdWithdrawalReceipt.interestPayment,
                investment: createdWithdrawalReceipt.investment,
                newlyCreated: true,
              });
            }
            setCreatedPayment(createdWithdrawalReceipt.interestPayment ?? null);
            setCreatedWithdrawalReceipt(null);
          }}
        />
      )}
    </main>
  );
}

function HeroMetric({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium text-white/75">{label}</p>
      <div className="mt-0.5 break-words text-base font-bold text-white sm:text-lg">{children}</div>
    </div>
  );
}
