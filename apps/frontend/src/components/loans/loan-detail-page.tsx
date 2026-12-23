'use client';

import { invalidateAfterLoanMutation } from '@/lib/cache-invalidation';

import { PagePanelSkeleton, SkeletonBone } from '@/components/ui/polymet-skeleton';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import {
  ArrowLeft,
  CalendarDays,
  ChevronDown,
  LayoutDashboard,
  MessageCircle,
  Pencil,
  Phone,
  PhoneCall,
  ReceiptText,
  UserRound,
  Wallet,
} from 'lucide-react';
import type { LoanPayoffQuote, LoanReceipt, UpdateLoanDto } from '@inversiones/shared';
import {
  addLoanCapital,
  generateLoanReceipt,
  getLoan,
  getPayoffQuote,
  updateLoan,
  type LoanDetail,
  type LoanDetailPayment,
} from '@/lib/api/loans';
import { formatLoanCode, formatLoanDisbursementReceiptCode, formatLoanPaymentReceiptCode, getLoanPaymentSequence } from '@/lib/codes';
import { getPortfolios, type PortfolioItem } from '@/lib/api/portfolios';
import { useAuth } from '@/lib/auth-context';
import { invalidateCachePrefix } from '@/lib/use-client-cache';
import {
  fetchClientCache,
  invalidateClientCache,
  readClientCache,
  writeClientCache,
} from '@/lib/client-cache';
import { formatDop } from '@/lib/currency';
import {
  formatMonthlyInterestRate,
  getLoanTypeLabel,
  getMonthlyInterestRate,
} from '@/lib/loan-type';
import { getLoanStatusBadgeClass } from '@/lib/loan-status-visuals';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { polymetInputClass, polymetTextareaClass } from '@/components/ui/polymet-form-primitives';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import {
  getLoanDetailTotals,
  getLoanOperationalSummary,
  getScheduleDisplayStatus,
  getScheduleRemaining,
} from './loan-detail.helpers';
import { CollectionManagementPanel } from './collection-management-panel';
import { LoanDisbursementReceiptModal } from './loan-disbursement-receipt-modal';
import { LoanPaymentReceiptModal } from './loan-payment-receipt-modal';
import { EditPaymentReceiptModal } from './edit-payment-receipt-modal';

const fmt = (value: number | string) => formatDop(value, { decimals: 2, space: true });
const fmtDate = (value: string) =>
  new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString('es-DO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
const empty = '—';
const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const canvasClass =
  'min-h-screen w-full bg-page px-4 pb-10 pt-2 font-sans text-text-primary tabular-nums sm:px-6 xl:px-8';
const outlinePill =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-full border border-border-soft bg-card px-3.5 py-2 text-xs font-semibold text-text-primary shadow-soft transition hover:border-primary hover:text-primary disabled:opacity-50';
const primaryPill =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-text-inverse shadow-action transition hover:bg-primary-hover disabled:opacity-50';
const softPill =
  'inline-flex min-h-9 items-center justify-center gap-2 rounded-full bg-primary-soft px-3.5 py-2 text-xs font-semibold text-primary transition hover:bg-primary-border disabled:opacity-50';

type EditablePaymentFrequency = 'MONTHLY' | 'BIWEEKLY' | 'WEEKLY' | 'DAILY' | 'QUARTERLY';
type LoanUpdatePayload = UpdateLoanDto & {
  principal?: number;
  customPayment?: number;
  term?: number;
  paymentFrequency?: EditablePaymentFrequency;
  startDate?: string;
  firstPaymentDate?: string;
};
const paymentFrequencyOptions: Array<{ value: EditablePaymentFrequency; label: string }> = [
  { value: 'MONTHLY', label: 'Mensual' },
  { value: 'BIWEEKLY', label: 'Quincenal' },
  { value: 'WEEKLY', label: 'Semanal' },
  { value: 'DAILY', label: 'Diario' },
  { value: 'QUARTERLY', label: 'Trimestral' },
];
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const isValidIsoDate = (value: string) => {
  if (!ISO_DATE_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
};
function extractApiErrorMessage(cause: unknown): string | null {
  const maybeMessage = (
    cause as { response?: { data?: { message?: string | string[] } } } | null | undefined
  )?.response?.data?.message;
  if (Array.isArray(maybeMessage)) {
    const joined = maybeMessage
      .filter((item) => typeof item === 'string' && item.trim())
      .join(' ');
    return joined || null;
  }
  if (typeof maybeMessage === 'string' && maybeMessage.trim()) {
    return maybeMessage.trim();
  }
  return null;
}

type LoanTab = 'Cuotas' | 'Recibos' | 'Editar' | 'Cobranza' | 'Resumen';
type LoanWithRevision = LoanDetail & { updatedAt?: string };
const loanTabs: Array<{ label: LoanTab; title: string; icon: typeof CalendarDays }> = [
  { label: 'Cuotas', title: 'Calendario de cuotas', icon: CalendarDays },
  { label: 'Recibos', title: 'Recibos y pagos', icon: ReceiptText },
  { label: 'Editar', title: 'Editar y cartera', icon: Pencil },
  { label: 'Cobranza', title: 'Cobranza', icon: PhoneCall },
  { label: 'Resumen', title: 'Resumen y saldo', icon: LayoutDashboard },
];
const loanStatuses = [
  { value: 'ACTIVE', label: 'Activo' },
  { value: 'PAID', label: 'Pagado' },
  { value: 'OVERDUE', label: 'Vencido' },
  { value: 'RESTRUCTURED', label: 'Reestructurado' },
  { value: 'WRITTEN_OFF', label: 'Castigado' },
];
const paymentMethodLabels: Record<string, string> = {
  CASH: 'Efectivo',
  TRANSFER: 'Transferencia',
  BANK_TRANSFER: 'Transferencia',
  DEPOSIT: 'Depósito',
  BANK_DEPOSIT: 'Depósito',
  CARD: 'Tarjeta',
  CREDIT_CARD: 'Tarjeta',
  Tarjeta: 'Tarjeta',
  CHECK: 'Cheque',
  CHEQUE: 'Cheque',
  OTHER: 'Otro',
};
const formatPaymentMethod = (method?: string | null) => {
  const key = method?.trim();
  if (!key) return empty;
  return paymentMethodLabels[key] ?? paymentMethodLabels[key.toUpperCase()] ?? key;
};

function StatusBadge({
  status,
  dueDate,
  graceDays = 5,
  frosted = false,
}: {
  status: string;
  dueDate?: string;
  graceDays?: number;
  frosted?: boolean;
}) {
  const label = dueDate
    ? getScheduleDisplayStatus(status, dueDate, new Date(), graceDays)
    : (loanStatuses.find((item) => item.value === status)?.label ??
      (
        { PARTIAL: 'Parcial', PENDING: 'Pendiente', CANCELLED: 'Cancelado' } as Record<
          string,
          string
        >
      )[status] ??
      status);
  return (
    <span
      className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${frosted ? 'bg-white/18 text-white backdrop-blur-xs' : getLoanStatusBadgeClass(label)}`}
    >
      {label}
    </span>
  );
}

function DataRow({
  label,
  value,
  tone = 'text-text-primary',
}: {
  label: string;
  value: ReactNode;
  tone?: string;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 border-b border-border-soft py-3 last:border-b-0">
      <span className="text-sm text-text-muted">{label}</span>
      <span className={`min-w-0 break-words text-right text-sm font-semibold ${tone}`}>
        {value}
      </span>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-2 block text-[13px] font-semibold text-text-secondary">{label}</span>
      {children}
    </label>
  );
}

function PillOptions<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-[13px] font-semibold text-text-secondary">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
            className={`min-h-10 rounded-full px-4 py-2 text-xs font-semibold transition ${value === option.value ? 'bg-primary text-text-inverse shadow-action' : 'bg-surface-subtle text-text-secondary hover:text-primary'}`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function LoanInlineEditorForm({
  loan,
  isAdmin,
  onSaved,
  children,
}: {
  loan: LoanDetail;
  isAdmin: boolean;
  onSaved: () => Promise<void>;
  children: ReactNode;
}) {
  const hasPayments =
    loan.payments.length > 0 ||
    loan.schedule.some((row) => row.status === 'PAID' || row.status === 'PARTIAL');
  const lockedInstallments = loan.schedule.filter(
    (row) => row.status === 'PAID' || row.status === 'PARTIAL',
  ).length;
  const sortedSchedule = useMemo(
    () => [...loan.schedule].sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [loan.schedule],
  );
  const firstPendingRow = useMemo(
    () =>
      sortedSchedule.find(
        (row) => row.status !== 'PAID' && row.status !== 'PARTIAL' && row.status !== 'CANCELLED',
      ) ?? null,
    [sortedSchedule],
  );
  const firstDueRow = sortedSchedule[0] ?? null;
  const regularScheduleRow = useMemo(() => {
    if (hasPayments) return firstPendingRow ?? sortedSchedule[sortedSchedule.length - 1] ?? null;
    if (sortedSchedule.length >= 2) {
      const firstAmount = Number(sortedSchedule[0]?.amount ?? 0);
      const secondAmount = Number(sortedSchedule[1]?.amount ?? 0);
      if (Math.abs(firstAmount - secondAmount) > 0.01) {
        return sortedSchedule[1] ?? sortedSchedule[0] ?? null;
      }
    }
    return sortedSchedule[0] ?? null;
  }, [hasPayments, firstPendingRow, sortedSchedule]);
  const currentInstallment = regularScheduleRow ? Number(regularScheduleRow.amount) : null;
  const initialPrincipal = String(Number(loan.principal));
  const initialMonthlyRate = String(getMonthlyInterestRate(loan.interestRate, loan.paymentFreq));
  const initialTerm = String(loan.term);
  const initialPaymentFrequency = (
    paymentFrequencyOptions.some((option) => option.value === loan.paymentFreq)
      ? loan.paymentFreq
      : 'MONTHLY'
  ) as EditablePaymentFrequency;
  const initialStartDate = loan.startDate.slice(0, 10);
  const initialFirstPaymentDate =
    (hasPayments ? firstPendingRow?.dueDate : firstDueRow?.dueDate)?.slice(0, 10) ?? '';
  const canEditConditions = isAdmin && loan.status !== 'PAID';
  const canEditPrincipal = canEditConditions && !hasPayments;
  const minTerm = Math.max(1, lockedInstallments + 1);

  const [portfolioId, setPortfolioId] = useState(loan.portfolio?.id ?? '');
  const [principal, setPrincipal] = useState(initialPrincipal);
  const [monthlyRate, setMonthlyRate] = useState(initialMonthlyRate);
  const [customPayment, setCustomPayment] = useState('');
  const [term, setTerm] = useState(initialTerm);
  const [paymentFrequency, setPaymentFrequency] =
    useState<EditablePaymentFrequency>(initialPaymentFrequency);
  const [startDate, setStartDate] = useState(initialStartDate);
  const [firstPaymentDate, setFirstPaymentDate] = useState(initialFirstPaymentDate);
  const [notes, setNotes] = useState(loan.notes ?? '');
  const [lateFeeEnabled, setLateFeeEnabled] = useState(loan.lateFeeEnabled ?? false);
  const [lateFeeMode, setLateFeeMode] = useState<'PER_INSTALLMENT' | 'DAILY'>(
    loan.lateFeeMode ?? 'PER_INSTALLMENT',
  );
  const [lateFeeCalculation, setLateFeeCalculation] = useState<'PERCENTAGE' | 'AMOUNT'>(
    loan.lateFeeCalculation ?? 'PERCENTAGE',
  );
  const [lateFeeValue, setLateFeeValue] = useState(String(loan.lateFeeValue ?? 5));
  const [lateFeeGraceDays, setLateFeeGraceDays] = useState(
    String(loan.lateFeeGraceDays ?? loan.graceDays ?? 5),
  );
  const [portfolios, setPortfolios] = useState<PortfolioItem[] | null>(
    () => readClientCache<PortfolioItem[]>('portfolios:with-loans')?.data ?? null,
  );
  const [portfolioError, setPortfolioError] = useState(false);
  const [portfolioAttempt, setPortfolioAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitting = useRef(false);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    const cached = readClientCache<PortfolioItem[]>('portfolios:with-loans');
    if (cached && !cached.stale) {
      queueMicrotask(() => { if (active) setPortfolios(cached.data); });
      return () => { active = false; };
    }
    fetchClientCache('portfolios:with-loans', () => getPortfolios(), 60_000)
      .then((items) => {
        if (active) {
          setPortfolios(items);
          setPortfolioError(false);
        }
      })
      .catch(() => {
        if (active) setPortfolioError(true);
      });
    return () => {
      active = false;
    };
  }, [isAdmin, portfolioAttempt]);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const value = Number(lateFeeValue);
    const grace = Number(lateFeeGraceDays);
    if (
      !saved &&
      isAdmin &&
      (!lateFeeValue.trim() ||
        !Number.isFinite(value) ||
        value < 0 ||
        !lateFeeGraceDays.trim() ||
        !Number.isInteger(grace) ||
        grace < 0)
    ) {
      setError(
        'Revisa el valor de mora y los días de gracia. Deben ser valores no negativos y los días deben ser enteros.',
      );
      return;
    }

    const dto: LoanUpdatePayload = { notes: notes.trim() };
    if (!saved && isAdmin) {
      if (portfolioId !== (loan.portfolio?.id ?? '')) dto.portfolioId = portfolioId || null;
      dto.lateFeeEnabled = lateFeeEnabled;
      dto.lateFeeMode = lateFeeMode;
      dto.lateFeeCalculation = lateFeeCalculation;
      dto.lateFeeValue = value;
      dto.lateFeeGraceDays = grace;

      if (canEditConditions) {
        if (canEditPrincipal && principal.trim() !== initialPrincipal) {
          const parsedPrincipal = Number(principal);
          if (!principal.trim() || !Number.isFinite(parsedPrincipal) || parsedPrincipal <= 0) {
            setError('Ingresa un capital válido mayor que cero.');
            return;
          }
          if (parsedPrincipal !== Number(initialPrincipal)) {
            dto.principal = parsedPrincipal;
          }
        }

        if (monthlyRate.trim() !== initialMonthlyRate) {
          const parsedRate = Number(monthlyRate);
          if (!monthlyRate.trim() || !Number.isFinite(parsedRate) || parsedRate < 0) {
            setError('Ingresa una tasa mensual válida (0 o mayor).');
            return;
          }
          if (parsedRate !== Number(initialMonthlyRate)) {
            dto.interestRate = parsedRate;
          }
        }

        if (customPayment.trim() !== '') {
          const parsedPayment = Number(customPayment);
          if (!Number.isFinite(parsedPayment) || parsedPayment <= 0) {
            setError('El monto de cuota personalizado debe ser mayor que cero.');
            return;
          }
          dto.customPayment = parsedPayment;
        }

        if (loan.interestType !== 'INDEFINITE' && term.trim() !== initialTerm) {
          const parsedTerm = Number(term);
          if (
            !term.trim() ||
            !Number.isInteger(parsedTerm) ||
            parsedTerm <= lockedInstallments ||
            parsedTerm > 360
          ) {
            setError(
              `La cantidad de cuotas debe ser un entero entre ${minTerm} y 360.`,
            );
            return;
          }
          if (parsedTerm !== Number(initialTerm)) {
            dto.term = parsedTerm;
          }
        }

        if (paymentFrequency !== initialPaymentFrequency) {
          dto.paymentFrequency = paymentFrequency;
        }

        if (startDate !== initialStartDate) {
          if (!isValidIsoDate(startDate)) {
            setError('Selecciona una fecha de entrega válida (YYYY-MM-DD).');
            return;
          }
          dto.startDate = startDate;
        }

        if (firstPaymentDate !== initialFirstPaymentDate) {
          if (!isValidIsoDate(firstPaymentDate)) {
            setError(
              hasPayments
                ? 'Selecciona una fecha válida para la próxima cuota pendiente (YYYY-MM-DD).'
                : 'Selecciona una fecha válida para la primera cuota (YYYY-MM-DD).',
            );
            return;
          }
          dto.firstPaymentDate = firstPaymentDate;
        }
      }
    }

    submitting.current = true;
    setSaving(true);
    setError(null);
    let persisted = saved;
    try {
      if (!saved) {
        await updateLoan(loan.id, dto);
        persisted = true;
        setSaved(true);
        invalidateAfterLoanMutation({ loanId: loan.id, clientId: loan.clientId, portfolioId: loan.portfolio?.id });
        invalidateCachePrefix('loans:');
        invalidateCachePrefix('loan:');
        invalidateCachePrefix('clients:');
        invalidateCachePrefix('client:');
        invalidateCachePrefix('portfolios:');
        invalidateCachePrefix('loan-payoff:');
      }
      await onSaved();
      setSaved(false);
    } catch (cause) {
      const backendMessage = extractApiErrorMessage(cause);
      setError(
        persisted
          ? 'Los cambios se guardaron, pero no se pudo actualizar la vista. Reintenta actualizar.'
          : backendMessage ??
              'No se pudieron guardar los cambios. Revisa los datos e inténtalo de nuevo.',
      );
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleSave} aria-busy={saving} className="space-y-6">
        <fieldset disabled={saving || saved} className="min-w-0 space-y-6">
          <section aria-labelledby="loan-portfolio-title">
            <h2 id="loan-portfolio-title" className="flex items-center gap-3 text-[15px] font-bold">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-violet-500/12 text-violet-700 dark:text-violet-300">
                <LayoutDashboard className="size-4" aria-hidden="true" />
              </span>
              Cartera asignada
            </h2>
            {isAdmin ? (
              <div className="mt-4">
                {portfolioError ? (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center gap-3 text-sm text-state-danger"
                  >
                    No se pudieron cargar las carteras.
                    <button
                      type="button"
                      className={outlinePill}
                      onClick={() => {
                        invalidateClientCache('portfolios:with-loans');
                        setPortfolioError(false);
                        setPortfolioAttempt((attempt) => attempt + 1);
                      }}
                    >
                      Reintentar
                    </button>
                  </div>
                ) : portfolios === null ? (
                  <div
                    role="status"
                    aria-label="Cargando carteras"
                    aria-busy="true"
                  >
                    <SkeletonBone className="h-10 w-full" />
                  </div>
                ) : (
                  <>
                    <PillOptions
                      label="Seleccionar cartera"
                      value={portfolioId}
                      onChange={setPortfolioId}
                      options={[
                        { value: '', label: 'Sin cartera' },
                        ...(!portfolios.some((item) => item.id === loan.portfolio?.id) &&
                        loan.portfolio
                          ? [{ value: loan.portfolio.id, label: loan.portfolio.name }]
                          : []),
                        ...portfolios.map((item) => ({ value: item.id, label: item.name })),
                      ]}
                    />
                    {portfolios.length === 0 && (
                      <p className="mt-2 text-xs text-text-muted">
                        No hay otras carteras disponibles.
                      </p>
                    )}
                  </>
                )}
              </div>
            ) : (
              <div className="mt-3">
                <span className="inline-flex rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary">
                  {loan.portfolio?.name ?? 'Sin cartera'}
                </span>
                <p className="mt-2 text-xs text-text-muted">
                  Solo administradores pueden cambiar la cartera
                </p>
              </div>
            )}
          </section>

          <section
            className="border-t border-border-soft pt-6"
            aria-labelledby="loan-conditions-title"
          >
            <h2 id="loan-conditions-title" className="mb-4 flex items-center gap-3 text-[15px] font-bold">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                <Pencil className="size-4" aria-hidden="true" />
              </span>
              Condiciones y notas
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="min-w-0">
                <Field label="Capital (RD$)">
                  <input
                    className={`${polymetInputClass} ${!canEditPrincipal ? 'opacity-70' : ''}`}
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={principal}
                    onChange={(event) => setPrincipal(event.target.value)}
                    readOnly={!canEditPrincipal}
                  />
                </Field>
                {hasPayments && (
                  <p className="mt-1 text-xs text-text-muted">Con pagos registrados</p>
                )}
              </div>
              <Field label="Tasa mensual (%)">
                <input
                  className={`${polymetInputClass} ${!canEditConditions ? 'opacity-70' : ''}`}
                  type="number"
                  min="0"
                  step="0.01"
                  value={monthlyRate}
                  onChange={(event) => setMonthlyRate(event.target.value)}
                  readOnly={!canEditConditions}
                />
              </Field>
              <Field label="Monto de cuota (RD$, opcional)">
                <input
                  className={`${polymetInputClass} ${!canEditConditions ? 'opacity-70' : ''}`}
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={customPayment}
                  onChange={(event) => setCustomPayment(event.target.value)}
                  placeholder={
                    currentInstallment !== null
                      ? `Actual: ${formatDop(currentInstallment, { space: true })}`
                      : 'Opcional'
                  }
                  readOnly={!canEditConditions}
                />
              </Field>
              {loan.interestType !== 'INDEFINITE' && (
                <Field label="Cantidad de cuotas">
                  <input
                    className={`${polymetInputClass} ${!canEditConditions ? 'opacity-70' : ''}`}
                    type="number"
                    min={minTerm}
                    max={360}
                    step="1"
                    value={term}
                    onChange={(event) => setTerm(event.target.value)}
                    readOnly={!canEditConditions}
                  />
                </Field>
              )}
              <Field label="Frecuencia">
                <select
                  className={`${polymetInputClass} ${!canEditConditions ? 'opacity-70' : ''}`}
                  value={paymentFrequency}
                  onChange={(event) =>
                    setPaymentFrequency(event.target.value as EditablePaymentFrequency)
                  }
                  disabled={!canEditConditions}
                >
                  {paymentFrequencyOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="min-w-0">
                <label
                  htmlFor={`loan-start-date-${loan.id}`}
                  className="mb-2 block text-[13px] font-semibold text-text-secondary"
                >
                  Fecha de entrega
                </label>
                {canEditConditions ? (
                  <DatePickerInput
                    id={`loan-start-date-${loan.id}`}
                    value={startDate}
                    onChange={setStartDate}
                    className={polymetInputClass}
                    placeholder="YYYY-MM-DD"
                  />
                ) : (
                  <input
                    id={`loan-start-date-${loan.id}`}
                    className={`${polymetInputClass} opacity-70`}
                    value={startDate || empty}
                    readOnly
                  />
                )}
              </div>
              <div className="min-w-0">
                <label
                  htmlFor={`loan-first-payment-date-${loan.id}`}
                  className="mb-2 block text-[13px] font-semibold text-text-secondary"
                >
                  {hasPayments ? 'Próxima cuota pendiente' : 'Primera cuota'}
                </label>
                {canEditConditions ? (
                  <DatePickerInput
                    id={`loan-first-payment-date-${loan.id}`}
                    value={firstPaymentDate}
                    onChange={setFirstPaymentDate}
                    className={polymetInputClass}
                    placeholder="YYYY-MM-DD"
                  />
                ) : (
                  <input
                    id={`loan-first-payment-date-${loan.id}`}
                    className={`${polymetInputClass} opacity-70`}
                    value={firstPaymentDate || empty}
                    readOnly
                  />
                )}
              </div>
            </div>
            {hasPayments && loan.status !== 'PAID' && isAdmin && (
              <p className="mt-2 text-xs text-text-muted">
                Los cambios de tasa, cuota, plazo o fecha se aplican solo a las cuotas pendientes;
                los pagos registrados se conservan.
              </p>
            )}
            {!isAdmin && loan.status !== 'PAID' && (
              <p className="mt-2 text-xs text-text-muted">
                Solo administradores pueden cambiar las condiciones financieras.
              </p>
            )}
            <div className="mt-4">
              <Field label="Notas del contrato">
                <textarea
                  className={polymetTextareaClass}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  rows={3}
                />
              </Field>
            </div>
          </section>

          <section className="border-t border-border-soft pt-6" aria-labelledby="loan-fees-title">
            <h2 id="loan-fees-title" className="flex items-center gap-3 text-[15px] font-bold">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-amber-400/15 text-amber-700 dark:text-amber-300">
                <CalendarDays className="size-4" aria-hidden="true" />
              </span>
              Reglas de mora
            </h2>
            {!isAdmin && (
              <p className="mt-2 text-xs text-text-muted">
                Solo administradores pueden cambiar las reglas de mora.
              </p>
            )}
            <fieldset disabled={!isAdmin} className="mt-4 min-w-0 space-y-4 disabled:opacity-70">
              <label className="inline-flex cursor-pointer items-center gap-3 text-sm font-semibold">
                <input
                  type="checkbox"
                  role="switch"
                  checked={lateFeeEnabled}
                  onChange={(event) => setLateFeeEnabled(event.target.checked)}
                  className="size-4 accent-primary"
                />
                Aplicar mora automática
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <PillOptions
                  label="Modo de mora"
                  value={lateFeeMode}
                  onChange={setLateFeeMode}
                  options={[
                    { value: 'PER_INSTALLMENT', label: 'Por cuota' },
                    { value: 'DAILY', label: 'Diaria' },
                  ]}
                />
                <PillOptions
                  label="Cálculo de mora"
                  value={lateFeeCalculation}
                  onChange={setLateFeeCalculation}
                  options={[
                    { value: 'PERCENTAGE', label: 'Porcentaje' },
                    { value: 'AMOUNT', label: 'Monto fijo' },
                  ]}
                />
                <Field
                  label={`Valor de mora (${lateFeeCalculation === 'PERCENTAGE' ? '%' : 'RD$'})`}
                >
                  <input
                    className={polymetInputClass}
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={lateFeeValue}
                    onChange={(event) => setLateFeeValue(event.target.value)}
                  />
                </Field>
                <Field label="Días de gracia">
                  <input
                    className={polymetInputClass}
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={lateFeeGraceDays}
                    onChange={(event) => setLateFeeGraceDays(event.target.value)}
                  />
                </Field>
              </div>
            </fieldset>
          </section>
        </fieldset>
        {error && (
          <p role="alert" className="rounded-2xl bg-state-danger-bg p-4 text-sm text-state-danger">
            {error}
          </p>
        )}
        <button type="submit" disabled={saving} className={primaryPill}>
          {saving ? 'Guardando…' : saved ? 'Reintentar actualizar' : 'Guardar cambios'}
        </button>
      </form>
      {children}
    </div>
  );
}

function PayoffPanel({
  loan,
  payoffDate,
  onDateChange,
}: {
  loan: LoanDetail;
  payoffDate: string;
  onDateChange: (value: string) => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const payoffKey = `loan-payoff:${loan.id}:${payoffDate}`;
  const cachedQuote = readClientCache<LoanPayoffQuote>(payoffKey);
  const [result, setResult] = useState<{
    key: string;
    date: string;
    quote?: LoanPayoffQuote;
    error?: string;
  } | null>(() => cachedQuote ? { key: payoffKey, date: payoffDate, quote: cachedQuote.data } : null);
  const payoffQuote = cachedQuote?.data ?? (result?.key === payoffKey ? result.quote : undefined);
  const error = result?.key === payoffKey ? result.error : undefined;

  useEffect(() => {
    if (loan.status === 'PAID' || !payoffDate) return;
    const cached = readClientCache<LoanPayoffQuote>(payoffKey);
    if (cached && !cached.stale) return;
    let active = true;
    fetchClientCache(
      `loan-payoff:${loan.id}:${payoffDate}`,
      () => getPayoffQuote(loan.id, payoffDate),
      30_000,
    )
      .then((quote) => {
        if (active) setResult({ key: payoffKey, date: payoffDate, quote });
      })
      .catch(() => {
        if (active)
          setResult({ key: payoffKey, date: payoffDate, error: 'No se pudo calcular el saldo para esta fecha.' });
      });
    return () => {
      active = false;
    };
  }, [loan.id, loan.status, payoffDate, payoffKey, attempt]);

  return (
    <section
      id="saldo-anticipado"
      className="min-w-0 scroll-mt-6 lg:border-l lg:border-border-soft lg:pl-6"
    >
      <h2 className="flex items-center gap-3 text-[15px] font-bold">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
          <ReceiptText className="size-4" aria-hidden="true" />
        </span>
        Cotizador de saldo / Saldar préstamo
      </h2>
      {loan.status === 'PAID' ? (
        <p className="mt-4 text-sm text-state-success">Préstamo completamente saldado.</p>
      ) : (
        <>
          <div className="my-4">
            <Field label="Fecha de saldo">
              <DatePickerInput
                value={payoffDate}
                onChange={onDateChange}
                className={polymetInputClass}
              />
            </Field>
          </div>
          {!payoffDate ? (
            <p className="text-sm text-text-muted">Selecciona una fecha para cotizar el saldo.</p>
          ) : error ? (
            <div role="alert" className="space-y-3 text-sm text-state-danger">
              <p>{error}</p>
              <button
                type="button"
                className={outlinePill}
                onClick={() => {
                  invalidateClientCache(`loan-payoff:${loan.id}:${payoffDate}`);
                  setResult(null);
                  setAttempt((value) => value + 1);
                }}
              >
                Reintentar cotización
              </button>
            </div>
          ) : !payoffQuote ? (
            <div
              role="status"
              aria-label="Calculando saldo"
              className="space-y-3"
            >
              {[0, 1, 2, 3].map((item) => (
                <div key={item} className="flex items-center justify-between gap-4 py-2">
                  <SkeletonBone className="h-3.5 w-32" />
                  <SkeletonBone className="h-5 w-24" />
                </div>
              ))}
            </div>
          ) : (
            <div aria-live="polite">
              <DataRow label="Capital pendiente" value={fmt(payoffQuote.capitalOutstanding)} />
              <DataRow label="Interés al corte" value={fmt(payoffQuote.earnedInterest)} />
              <DataRow
                label="Interés futuro descontado"
                value={fmt(payoffQuote.unearnedInterestDiscount)}
                tone="text-primary"
              />
              <DataRow label="Días generados" value={payoffQuote.daysGenerated} />
              <DataRow label="Interés diario" value={fmt(payoffQuote.dailyInterest)} />
              <DataRow
                label="Mora pendiente"
                value={fmt(payoffQuote.fees)}
                tone={payoffQuote.fees > 0 ? 'text-state-danger' : 'text-text-primary'}
              />
              <DataRow
                label="Total para saldar"
                value={
                  <ScaledMoney
                    value={Number(payoffQuote.totalToPay)}
                    decimals={2}
                    className="text-xl font-extrabold text-primary"
                  />
                }
              />
            </div>
          )}
          <Link href={`/prestamos/cobrar?loanId=${loan.id}`} className={`${primaryPill} mt-5`}>
            Ir a saldar en cobros
          </Link>
        </>
      )}
    </section>
  );
}

export function LoanDetailPage({ loanId }: { loanId: string }) {
  return <LoanDetailWorkspace key={loanId} loanId={loanId} />;
}

function LoanDetailWorkspace({ loanId }: { loanId: string }) {
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const cachedInitialLoan = readClientCache<LoanWithRevision>(`loan:${loanId}`);
  const [loan, setLoan] = useState<LoanWithRevision | null>(cachedInitialLoan?.data ?? null);
  const [loading, setLoading] = useState(!cachedInitialLoan);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loanRevision, setLoanRevision] = useState(0);
  const [payoffDate, setPayoffDate] = useState(today);
  const [capitalAmount, setCapitalAmount] = useState('');
  const [capitalDate, setCapitalDate] = useState(today);
  const [capitalNotes, setCapitalNotes] = useState('');
  const [capitalError, setCapitalError] = useState<string | null>(null);
  const [capitalSaving, setCapitalSaving] = useState(false);
  const [capitalSaved, setCapitalSaved] = useState(false);
  const capitalSubmitting = useRef(false);
  const [editorSuccess, setEditorSuccess] = useState(false);
  const [agreementOpen, setAgreementOpen] = useState(searchParams.get('agreement') === '1');
  const [activeTab, setActiveTab] = useState<LoanTab>(
    searchParams.get('agreement') === '1' ? 'Cobranza' : 'Cuotas',
  );
  const [openReceipt, setOpenReceipt] = useState<LoanReceipt | null>(null);
  const [receiptSaving, setReceiptSaving] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const receiptSubmitting = useRef(false);
  const [viewingPayment, setViewingPayment] = useState<LoanDetailPayment | null>(null);
  const [editingPayment, setEditingPayment] = useState<LoanDetailPayment | null>(null);
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const actionsMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!actionsMenuOpen) return;
    const handleOutside = (event: PointerEvent | MouseEvent) => {
      if (!actionsMenuRef.current?.contains(event.target as Node)) {
        setActionsMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActionsMenuOpen(false);
    };
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [actionsMenuOpen]);

  const loadLoan = useCallback(async () => {
    try {
      invalidateClientCache(`loan:${loanId}`);
      const nextLoan = await getLoan(loanId);
      writeClientCache(`loan:${loanId}`, nextLoan, 30_000);
      setLoan(nextLoan);
      setLoadError(null);
      setLoanRevision((value) => value + 1);
    } catch (cause) {
      setLoadError('No se pudo actualizar el detalle del préstamo.');
      throw cause;
    } finally {
      setLoading(false);
    }
  }, [loanId]);

  useEffect(() => {
    let active = true;
    const cached = readClientCache<LoanDetail>(`loan:${loanId}`);
    if (cached && !cached.stale) return;
    fetchClientCache(`loan:${loanId}`, () => getLoan(loanId), 30_000)
      .then((nextLoan) => {
        if (active) {
          setLoan(nextLoan);
          setLoadError(null);
        }
      })
      .catch(() => {
        if (active) setLoadError('No se pudo cargar el detalle del préstamo.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loanId]);

  useEffect(() => {
    const syncTab = () => {
      const tab =
        window.location.hash === '#calendario-cuotas'
          ? 'Cuotas'
          : window.location.hash === '#recibos-pagos'
            ? 'Recibos'
            : null;
      if (tab) setActiveTab(tab);
    };
    const timer = window.setTimeout(() => {
      if (searchParams.get('agreement') === '1') {
        setActiveTab('Cobranza');
        setAgreementOpen(true);
      } else {
        syncTab();
      }
    }, 0);
    window.addEventListener('hashchange', syncTab);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('hashchange', syncTab);
    };
  }, [searchParams]);

  const totals = useMemo(
    () =>
      loan
        ? getLoanDetailTotals({
            principal: Number(loan.principal),
            balance: Number(loan.balance),
            totalAmount: Number(loan.totalAmount),
            term: loan.term,
            payments: loan.payments.map((payment) => ({ amount: Number(payment.amount) })),
            schedule: loan.schedule,
          })
        : null,
    [loan],
  );
  const operational = useMemo(
    () =>
      loan
        ? getLoanOperationalSummary({
            schedule: loan.schedule,
            payments: loan.payments,
            lateFees: loan.lateFees ?? [],
          })
        : null,
    [loan],
  );

  async function handleAddCapital(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!loan || capitalSubmitting.current) return;
    const amount = Number(capitalAmount);
    if (!capitalSaved && (!Number.isFinite(amount) || amount <= 0 || !capitalDate)) {
      setCapitalError('Ingresa un monto válido y una fecha efectiva.');
      return;
    }
    capitalSubmitting.current = true;
    setCapitalSaving(true);
    setCapitalError(null);
    let persisted = capitalSaved;
    try {
      if (!capitalSaved) {
        await addLoanCapital(loan.id, {
          amount,
          effectiveDate: capitalDate,
          notes: capitalNotes.trim() || undefined,
        });
        persisted = true;
        setCapitalSaved(true);
        invalidateAfterLoanMutation({ loanId: loan.id, clientId: loan.clientId, portfolioId: loan.portfolio?.id });
        invalidateCachePrefix('loans:');
        invalidateCachePrefix('loan:');
        invalidateCachePrefix('clients:');
        invalidateCachePrefix('client:');
        invalidateCachePrefix('cash:');
        invalidateCachePrefix('cash-week:');
        invalidateCachePrefix('dashboard-cash-');
        invalidateCachePrefix('portfolios:');
        invalidateCachePrefix('dashboard');
        invalidateCachePrefix('loan-payoff:');
      }
      await loadLoan();
      setCapitalAmount('');
      setCapitalNotes('');
      setCapitalSaved(false);
    } catch {
      setCapitalError(
        persisted
          ? 'El capital se agregó, pero no se pudo actualizar la vista. Reintenta actualizar.'
          : 'No se pudo agregar capital a este préstamo.',
      );
    } finally {
      capitalSubmitting.current = false;
      setCapitalSaving(false);
    }
  }

  async function handleReceipt() {
    if (!loan || receiptSubmitting.current) return;
    if (loan.receipt) {
      setOpenReceipt(loan.receipt);
      return;
    }
    receiptSubmitting.current = true;
    setReceiptSaving(true);
    setReceiptError(null);
    try {
      const receipt = await generateLoanReceipt(loan.id);
      setLoan((current) => (current ? { ...current, receipt } : current));
      invalidateClientCache(`loan:${loan.id}`);
      setOpenReceipt(receipt);
    } catch {
      setReceiptError('No se pudo generar el recibo. Inténtalo de nuevo.');
    } finally {
      receiptSubmitting.current = false;
      setReceiptSaving(false);
    }
  }

  function retryLoan() {
    void loadLoan().catch(() => undefined);
  }

  if (!loan && loading)
    return (
      <PagePanelSkeleton variant="detail" tone="client" label="Cargando préstamo" />
    );
  if (!loan || !totals || !operational)
    return (
      <main className={canvasClass}>
        <section className="rounded-panel bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5">
          <h1 className="text-2xl font-bold tracking-tight">Detalle del préstamo</h1>
          <p role="alert" className="mt-3 text-sm text-state-danger">
            {loadError ?? 'Préstamo no encontrado.'}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" onClick={retryLoan} className={primaryPill}>
              Reintentar
            </button>
            <Link href="/prestamos" className={outlinePill}>
              Volver a préstamos
            </Link>
          </div>
        </section>
      </main>
    );

  const clientName = `${loan.client.firstName} ${loan.client.lastName}`;
  const initials =
    `${loan.client.firstName.charAt(0)}${loan.client.lastName.charAt(0)}`.toUpperCase();
  const frequency =
    (
      {
        DAILY: 'Diario',
        WEEKLY: 'Semanal',
        BIWEEKLY: 'Quincenal',
        MONTHLY: 'Mensual',
        QUARTERLY: 'Trimestral',
      } as Record<string, string>
    )[loan.paymentFreq] ?? loan.paymentFreq;
  const interestType = getLoanTypeLabel(loan.interestType, loan.interestRate);
  const { nextSchedule, lastPayment } = operational;
  const pendingLateFee = (loan.lateFees ?? [])
    .filter((fee) => !fee.paid)
    .reduce((sum, fee) => sum + Math.max(0, Number(fee.amount) - Number(fee.paidAmount ?? 0)), 0);
  const totalScheduled = loan.schedule.reduce((sum, row) => sum + Number(row.amount), 0);
  const allocations = loan.payments.flatMap((payment) => payment.allocations ?? []);
  const capitalPaid = allocations
    .filter((item) => item.type === 'PRINCIPAL')
    .reduce((sum, item) => sum + Number(item.amount), 0);
  const interestPaid = allocations
    .filter((item) => item.type === 'INTEREST')
    .reduce((sum, item) => sum + Number(item.amount), 0);
  const hasAllocationDetails = loan.payments.every((payment) =>
    Boolean(payment.allocations?.length),
  );
  const addedCapital = (loan.capitalMovements ?? []).reduce(
    (sum, movement) => sum + Number(movement.amount),
    0,
  );
  const canAddCapital = loan.status === 'ACTIVE' && loan.interestType === 'INDEFINITE';
  let whatsappPhone = loan.client.phone?.replace(/\D/g, '') ?? '';
  if (/^(809|829|849)\d{7}$/.test(whatsappPhone)) whatsappPhone = `1${whatsappPhone}`;
  if (whatsappPhone.startsWith('00')) whatsappPhone = whatsappPhone.slice(2);

  return (
    <main className={canvasClass}>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <Link
            href={`/clientes/${loan.clientId}`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:text-primary-hover"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            Volver al cliente
          </Link>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-card px-3 py-1 text-xs font-semibold shadow-soft">
              Préstamo #{formatLoanCode(loan.loanNumber)}
            </span>
            <span className="rounded-full bg-surface-subtle px-3 py-1 text-xs text-text-secondary">
              {loan.product.name} · {interestType}
            </span>
          </div>
        </div>
      </header>

      {loadError && (
        <div
          role="alert"
          className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-state-danger-bg p-4 text-sm text-state-danger"
        >
          <p>{loadError} Los datos visibles pueden estar desactualizados.</p>
          <button type="button" className={outlinePill} onClick={retryLoan}>
            Reintentar
          </button>
        </div>
      )}
      {receiptError && (
        <p
          role="alert"
          className="mb-6 rounded-2xl bg-state-danger-bg p-4 text-sm text-state-danger"
        >
          {receiptError}
        </p>
      )}

      <section aria-label="Resumen del préstamo" className="iwm-client-hero-gradient relative z-20 rounded-panel p-6 text-white shadow-xl shadow-teal-900/20">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-panel">
          <div className="absolute -right-12 -top-16 size-56 rounded-full bg-white/10" />
          <div className="absolute -bottom-20 right-24 size-44 rounded-full bg-white/8" />
        </div>
        <div className="relative z-20 flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden="true"
              className="flex size-14 shrink-0 items-center justify-center rounded-[20px] bg-white/18 text-base font-extrabold text-white ring-2 ring-white/25"
            >
              {initials}
            </span>
            <div className="min-w-0">
              <h1 className="[overflow-wrap:anywhere]">
                <Link href={`/clientes/${loan.clientId}`} className="text-2xl font-bold tracking-tight text-white hover:underline">
                  {clientName}
                </Link>
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <StatusBadge status={loan.status} frosted />
                <Link
                  href={`/prestamos/${loan.id}/editar`}
                  className="rounded-full bg-white/18 px-3 py-1 text-xs font-semibold text-white backdrop-blur-xs transition hover:bg-white/25"
                  aria-label={`Editar cartera: ${loan.portfolio?.name ?? 'Sin cartera'}`}
                >
                  {loan.portfolio?.name ?? 'Sin cartera'}
                </Link>
              </div>
              <p className="mt-2 break-words text-xs text-white/80">
                {[loan.client.identification, loan.client.phone, `Tasa ${formatMonthlyInterestRate(loan.interestRate, loan.paymentFreq)} mensual`, frequency].filter(Boolean).join(' · ')}
              </p>
            </div>
          </div>
          <div ref={actionsMenuRef} className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={actionsMenuOpen}
              onClick={() => setActionsMenuOpen((open) => !open)}
              className="inline-flex min-h-10 items-center gap-2 rounded-full bg-white px-5 py-2 text-xs font-bold text-primary shadow-soft transition hover:bg-white/95 dark:text-teal-800"
            >
              Acciones
              <ChevronDown
                className={`size-4 transition-transform ${actionsMenuOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
            {actionsMenuOpen && (
              <div
                role="menu"
                aria-label="Acciones del préstamo"
                className="absolute right-0 top-[calc(100%+8px)] z-40 w-60 rounded-[20px] border border-border-soft bg-card p-1.5 text-text-primary shadow-modal dark:ring-1 dark:ring-white/10"
              >
                {loan.status !== 'PAID' && (
                  <Link
                    href={`/prestamos/cobrar?loanId=${loan.id}`}
                    role="menuitem"
                    onClick={() => setActionsMenuOpen(false)}
                    className="flex w-full items-center gap-2.5 rounded-xl bg-primary-soft/70 px-3 py-2.5 text-left text-xs font-bold text-primary transition hover:bg-primary-soft"
                  >
                    <Wallet className="size-4 shrink-0" aria-hidden="true" />
                    Registrar pago
                  </Link>
                )}
                <Link
                  href={`/prestamos/${loan.id}/editar`}
                  role="menuitem"
                  onClick={() => setActionsMenuOpen(false)}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-text-primary transition hover:bg-surface-subtle ${loan.status !== 'PAID' ? 'mt-0.5' : ''}`}
                >
                  <Pencil className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
                  Editar préstamo
                </Link>
                <button
                  type="button"
                  role="menuitem"
                  disabled={receiptSaving}
                  onClick={() => {
                    setActionsMenuOpen(false);
                    void handleReceipt();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-text-primary transition hover:bg-surface-subtle disabled:opacity-50"
                >
                  <ReceiptText className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
                  {receiptSaving ? 'Generando recibo…' : 'Ver recibo de desembolso'}
                </button>
                <Link
                  href={`/clientes/${loan.clientId}`}
                  role="menuitem"
                  onClick={() => setActionsMenuOpen(false)}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-text-primary transition hover:bg-surface-subtle"
                >
                  <UserRound className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
                  Ver perfil del cliente
                </Link>
                {loan.client.phone && (
                  <>
                    <div className="my-1 border-t border-border-soft" />
                    <a
                      href={`https://wa.me/${whatsappPhone}`}
                      target="_blank"
                      rel="noreferrer"
                      role="menuitem"
                      onClick={() => setActionsMenuOpen(false)}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-text-primary transition hover:bg-surface-subtle"
                    >
                      <MessageCircle className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
                      WhatsApp
                    </a>
                    <a
                      href={`tel:${loan.client.phone}`}
                      role="menuitem"
                      onClick={() => setActionsMenuOpen(false)}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-text-primary transition hover:bg-surface-subtle"
                    >
                      <Phone className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
                      Llamar
                    </a>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
        <dl className="relative z-10 mt-7 grid grid-cols-2 gap-4 border-t border-white/15 pt-5 sm:grid-cols-4">
          <div className="min-w-0">
            <dt className="text-xs text-white/80">Balance pendiente</dt>
            <dd className="mt-1"><ScaledMoney value={Number(loan.balance)} decimals={2} className="text-2xl font-extrabold text-white" prefixClassName="text-white/75" /></dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-white/80">Próxima cuota</dt>
            <dd className="mt-1">
              {loan.status === 'PAID' ? (
                <span className="text-2xl font-extrabold text-emerald-200">Saldado</span>
              ) : nextSchedule ? (
                <ScaledMoney value={getScheduleRemaining(Number(nextSchedule.amount), Number(nextSchedule.paidAmount ?? 0))} decimals={2} className="text-2xl font-extrabold text-emerald-200" prefixClassName="text-emerald-200/75" />
              ) : (
                <span className="text-sm font-bold text-emerald-200">Sin cuota programada</span>
              )}
            </dd>
            <dd className="mt-1 text-xs text-white/80">
              {loan.status === 'PAID' ? 'Préstamo completamente saldado' : nextSchedule ? `Vence el ${fmtDate(nextSchedule.dueDate)}` : 'Consulta el saldo en Resumen'}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-white/80">Capital original</dt>
            <dd className="mt-1"><ScaledMoney value={Number(loan.principal)} decimals={2} className="text-2xl font-extrabold text-white" prefixClassName="text-white/75" /></dd>
            <dd className="mt-1 text-xs text-white/80">{totals.paidInstallments}/{totals.totalInstallments} cuotas</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-white/80">Mora acumulada</dt>
            <dd className="mt-1"><ScaledMoney value={pendingLateFee} decimals={2} className={`text-2xl font-extrabold ${pendingLateFee > 0 ? 'text-rose-200' : 'text-white/90'}`} prefixClassName="text-white/75" /></dd>
            <dd className="mt-1 text-xs text-white/80">{pendingLateFee > 0 ? 'Pendiente de cobro' : 'Al día'}</dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="installment-progress-title" className="mt-6 min-w-0 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-text-inverse shadow-action">
              <CalendarDays className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 id="installment-progress-title" className="text-[15px] font-bold">Progreso de cuotas</h2>
              <p className="mt-1 text-xs text-text-muted">{totals.paidInstallments} de {totals.totalInstallments} pagadas · {totals.progress}%</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setActiveTab('Resumen')} className={softPill}>Saldar / Cotizar</button>
          </div>
        </div>
        <div className="mt-4">
          <div role="progressbar" aria-label="Progreso de pago" aria-valuenow={totals.progress} aria-valuemin={0} aria-valuemax={100} className="h-1.5 overflow-hidden rounded-full bg-surface-subtle">
            <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${totals.progress}%` }} />
          </div>
          <p className="mt-2 text-xs text-text-muted">{fmt(totals.totalPaid)} de {fmt(totalScheduled)} cobrado</p>
        </div>
        {loan.schedule.length === 0 ? (
          <p className="py-6 text-center text-sm text-text-muted">Este préstamo todavía no tiene cuotas programadas.</p>
        ) : (
          <div className="mt-4 overflow-x-auto pb-2 focus-visible:rounded-xl" tabIndex={0} role="region" aria-label="Estado de cada cuota">
            <ol className="flex w-max min-w-full gap-2">
              {loan.schedule.map((item, index) => {
                const status = getScheduleDisplayStatus(item.status, item.dueDate, new Date(), loan.graceDays);
                const isNext = item === nextSchedule && item.status !== 'CANCELLED' && loan.status !== 'PAID';
                const slotClass = item.status === 'PAID'
                  ? 'bg-emerald-500 text-white shadow-sm shadow-emerald-500/25'
                  : item.status === 'CANCELLED'
                    ? 'bg-surface-subtle text-text-muted line-through'
                    : item.status === 'OVERDUE' || status === 'Vencido' || status === 'Atrasado'
                      ? 'bg-rose-500 text-white shadow-md shadow-rose-500/30'
                      : isNext
                        ? 'border-2 border-dashed border-amber-400 bg-amber-400/12 text-amber-700 dark:text-amber-300'
                        : item.status === 'PARTIAL'
                          ? 'bg-amber-400 text-amber-950'
                          : 'bg-surface-subtle text-text-muted';
                return (
                  <li
                    key={item.id}
                    aria-current={isNext ? 'step' : undefined}
                    aria-label={`Cuota ${index + 1}: ${status}${isNext ? ', próxima cuota' : ''}`}
                    title={`Cuota ${index + 1} · ${fmtDate(item.dueDate)} · ${fmt(item.amount)} · ${status}`}
                    className={`flex h-10 min-w-[44px] flex-1 items-center justify-center gap-1 rounded-xl px-2 text-xs font-bold ${slotClass}`}
                  >
                    {item.status === 'PAID' && <span aria-hidden="true">✓</span>}#{index + 1}
                  </li>
                );
              })}
            </ol>
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs font-medium text-text-muted">
          <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-full bg-emerald-500" />Pagada</span>
          <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-full bg-rose-500" />Vencida / Atrasada</span>
          <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-full border border-dashed border-amber-400" />Próxima cuota</span>
          <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-full bg-amber-400" />Parcial</span>
          <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-full bg-surface-muted-ui" />Pendiente</span>
        </div>
      </section>

      <section
        className="mt-6 min-w-0 overflow-hidden rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5"
        aria-label="Espacio de trabajo del préstamo"
      >
        <div className="overflow-x-auto border-b border-border-soft px-5 py-4">
          <nav
            aria-label="Secciones del préstamo"
            className="flex w-max min-w-full gap-1 rounded-full bg-surface-subtle p-1 lg:min-w-0"
          >
            {loanTabs.map((tab) => {
              const Icon = tab.icon;
              const count =
                tab.label === 'Cuotas'
                  ? loan.schedule.length
                  : tab.label === 'Recibos'
                    ? loan.payments.length
                    : null;
              return (
                <button
                  key={tab.label}
                  type="button"
                  aria-pressed={activeTab === tab.label}
                  aria-controls="loan-workspace-content"
                  onClick={() => setActiveTab(tab.label)}
                  className={`inline-flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold transition ${activeTab === tab.label ? 'bg-primary text-text-inverse shadow-action' : 'text-text-muted hover:text-primary'}`}
                >
                  <Icon className="size-4" aria-hidden="true" />
                  {tab.title}
                  {count !== null && (
                    <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${activeTab === tab.label ? 'bg-white/20 text-text-inverse' : 'bg-primary-soft text-primary'}`}>
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div id="loan-workspace-content">
          {activeTab === 'Cuotas' && (
            <section id="calendario-cuotas" className="scroll-mt-6">
              <h2 className="px-6 pt-6 text-[15px] font-bold">Calendario de cuotas</h2>
              {loan.schedule.length === 0 ? (
                <p className="px-6 py-10 text-center text-sm text-text-muted">
                  Este préstamo todavía no tiene cuotas programadas.
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full whitespace-nowrap text-left text-sm">
                    <thead className="border-b border-border-soft text-xs text-text-muted">
                      <tr>
                        {[
                          'Cuota',
                          'Vencimiento',
                          'Monto',
                          'Pagado',
                          'Pendiente',
                          'Estado',
                          'Acción',
                        ].map((label) => (
                          <th key={label} scope="col" className="px-5 py-3 font-semibold">
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-soft">
                      {loan.schedule.map((row, index) => (
                        <tr key={row.id} className="transition hover:bg-surface-subtle/50">
                          <td className="px-5 py-4 font-bold">#{index + 1}</td>
                          <td className="px-5 py-4">{fmtDate(row.dueDate)}</td>
                          <td className="px-5 py-4">{fmt(row.amount)}</td>
                          <td className="px-5 py-4">{fmt(row.paidAmount ?? 0)}</td>
                          <td className="px-5 py-4 font-semibold">
                            {fmt(
                              getScheduleRemaining(Number(row.amount), Number(row.paidAmount ?? 0)),
                            )}
                          </td>
                          <td className="px-5 py-4">
                            <StatusBadge
                              status={row.status}
                              dueDate={row.dueDate}
                              graceDays={loan.graceDays}
                            />
                          </td>
                          <td className="px-5 py-4">
                            {row.status !== 'PAID' &&
                            row.status !== 'CANCELLED' &&
                            loan.status !== 'PAID' ? (
                              <Link
                                href={`/prestamos/cobrar?loanId=${loan.id}`}
                                className={softPill}
                              >
                                Cobrar
                              </Link>
                            ) : (
                              <span className="text-text-muted">{empty}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {activeTab === 'Recibos' && (
            <section id="recibos-pagos" className="scroll-mt-6 p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2.5 text-[15px] font-bold">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                    <ReceiptText className="size-4" aria-hidden="true" />
                  </span>
                  Recibos y pagos
                  <span className="rounded-full bg-surface-subtle px-2.5 py-0.5 text-xs font-bold text-text-secondary tabular-nums">
                    {loan.payments.length}
                  </span>
                </h2>
                <button
                  type="button"
                  onClick={handleReceipt}
                  disabled={receiptSaving}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border-soft bg-surface-subtle px-3.5 text-xs font-bold text-text-primary transition hover:border-primary/40 hover:bg-primary-soft hover:text-primary disabled:opacity-50"
                >
                  <ReceiptText className="size-3.5 shrink-0" aria-hidden="true" />
                  {receiptSaving
                    ? 'Generando…'
                    : loan.receipt
                      ? `Recibo de desembolso #${formatLoanDisbursementReceiptCode(loan.receipt.receiptNumber)}`
                      : 'Generar recibo de desembolso'}
                </button>
              </div>
              {loan.payments.length > 0 ? (
                <div className="overflow-x-auto rounded-2xl border border-border-soft/80">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="border-b border-border-soft bg-surface-subtle/70 text-[11px] font-bold uppercase tracking-wider text-text-muted">
                      <tr>
                        <th scope="col" className="py-2.5 pl-4 pr-3">
                          Recibo
                        </th>
                        <th scope="col" className="px-3 py-2.5">
                          Fecha
                        </th>
                        <th scope="col" className="px-3 py-2.5">
                          Método
                        </th>
                        <th scope="col" className="hidden px-3 py-2.5 lg:table-cell">
                          Aplicación
                        </th>
                        <th scope="col" className="px-3 py-2.5 text-right">
                          Monto
                        </th>
                        <th scope="col" className="py-2.5 pl-3 pr-4 text-right">
                          <span className="sr-only">Acciones</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-soft bg-card">
                      {loan.payments.map((payment) => {
                        const receiptCode = formatLoanPaymentReceiptCode(
                          loan.loanNumber,
                          getLoanPaymentSequence(loan.payments, payment.id),
                          payment.id,
                        );
                        const breakdown = [
                          { type: 'PRINCIPAL', label: 'Cap.' },
                          { type: 'INTEREST', label: 'Int.' },
                          { type: 'PENALTY', label: 'Mora' },
                        ]
                          .map((item) => ({
                            ...item,
                            amount:
                              Math.round(
                                (payment.allocations ?? [])
                                  .filter((allocation) => allocation.type === item.type)
                                  .reduce((sum, allocation) => sum + Number(allocation.amount), 0) *
                                  100,
                              ) / 100,
                          }))
                          .filter((item) => item.amount > 0);
                        return (
                          <tr
                            key={payment.id}
                            className="transition hover:bg-surface-subtle/50"
                          >
                            <td className="whitespace-nowrap py-3 pl-4 pr-3">
                              <button
                                type="button"
                                onClick={() => setViewingPayment(payment)}
                                className="font-bold text-text-primary tabular-nums transition hover:text-primary"
                              >
                                #{receiptCode}
                              </button>
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 text-text-secondary tabular-nums">
                              {fmtDate(payment.paymentDate)}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3">
                              {payment.paymentMethod?.trim() ? (
                                <span className="inline-flex rounded-full bg-surface-subtle px-2.5 py-0.5 text-[11px] font-semibold text-text-secondary">
                                  {formatPaymentMethod(payment.paymentMethod)}
                                </span>
                              ) : (
                                <span className="text-text-muted">{empty}</span>
                              )}
                            </td>
                            <td className="hidden whitespace-nowrap px-3 py-3 text-text-secondary tabular-nums lg:table-cell">
                              {breakdown.length > 0 ? (
                                <span className="inline-flex items-center gap-1.5">
                                  {breakdown.map((item, idx) => (
                                    <span
                                      key={item.type}
                                      className="inline-flex items-center gap-1.5"
                                    >
                                      {idx > 0 && (
                                        <span aria-hidden="true" className="text-text-muted">
                                          ·
                                        </span>
                                      )}
                                      <span
                                        className={
                                          item.type === 'PENALTY'
                                            ? 'font-semibold text-state-danger'
                                            : undefined
                                        }
                                      >
                                        {item.label}{' '}
                                        {formatDop(item.amount, {
                                          space: true,
                                          decimals: Number.isInteger(item.amount) ? 0 : 2,
                                        })}
                                      </span>
                                    </span>
                                  ))}
                                </span>
                              ) : (
                                <span className="text-text-muted">{empty}</span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 text-right text-sm font-extrabold text-primary tabular-nums">
                              {fmt(payment.amount)}
                            </td>
                            <td className="whitespace-nowrap py-3 pl-3 pr-4 text-right">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setViewingPayment(payment)}
                                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary-soft px-3 text-xs font-bold text-primary transition hover:bg-primary hover:text-text-inverse"
                                >
                                  Ver recibo
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingPayment(payment)}
                                  title="Editar pago"
                                  aria-label={`Editar pago del recibo #${receiptCode}`}
                                  className="inline-flex size-8 items-center justify-center rounded-full border border-border-soft bg-card text-text-secondary transition hover:border-primary/40 hover:bg-primary-soft hover:text-primary"
                                >
                                  <Pencil className="size-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="py-10 text-center">
                  <p className="text-sm text-text-muted">Todavía no hay pagos registrados.</p>
                  {loan.status !== 'PAID' && (
                    <Link
                      href={`/prestamos/cobrar?loanId=${loan.id}`}
                      className={`${softPill} mt-4`}
                    >
                      + Registrar primer cobro
                    </Link>
                  )}
                </div>
              )}
            </section>
          )}

          {activeTab === 'Editar' && (
            <div className="p-6">
              {editorSuccess && (
                <p
                  role="status"
                  className="mb-6 rounded-2xl bg-state-success-bg p-4 text-sm font-semibold text-state-success"
                >
                  Cambios guardados correctamente.
                </p>
              )}
              <LoanInlineEditorForm
                key={`${loan.id}:${loan.updatedAt ?? loan.balance}:${loan.portfolio?.id ?? 'none'}:${loanRevision}`}
                loan={loan}
                isAdmin={isAdmin}
                onSaved={async () => {
                  await loadLoan();
                  setEditorSuccess(true);
                }}
              >
                {loan.status !== 'PAID' && (
                  <section className="border-t border-border-soft pt-6">
                    <h2 className="mb-4 flex items-center gap-3 text-[15px] font-bold">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
                        <LayoutDashboard className="size-4" aria-hidden="true" />
                      </span>
                      Sumar capital al préstamo
                    </h2>
                    {!canAddCapital && (
                      <p className="mb-4 text-sm text-text-muted">
                        Las adiciones de capital están disponibles para préstamos activos de tipo
                        indefinido.
                      </p>
                    )}
                    <form
                      onSubmit={handleAddCapital}
                      aria-busy={capitalSaving}
                      className="space-y-4"
                    >
                      <fieldset
                        disabled={!canAddCapital || capitalSaving || capitalSaved}
                        className="grid min-w-0 gap-4 disabled:opacity-60 sm:grid-cols-2"
                      >
                        <Field label="Monto de capital (RD$)">
                          <input
                            className={polymetInputClass}
                            type="number"
                            inputMode="decimal"
                            min="0.01"
                            step="0.01"
                            required
                            value={capitalAmount}
                            onChange={(event) => setCapitalAmount(event.target.value)}
                          />
                        </Field>
                        <Field label="Fecha efectiva">
                          <DatePickerInput
                            className={polymetInputClass}
                            value={capitalDate}
                            onChange={setCapitalDate}
                          />
                        </Field>
                        <div className="sm:col-span-2">
                          <Field label="Notas de la adición">
                            <textarea
                              className={polymetTextareaClass}
                              rows={2}
                              value={capitalNotes}
                              onChange={(event) => setCapitalNotes(event.target.value)}
                            />
                          </Field>
                        </div>
                      </fieldset>
                      {capitalError && (
                        <p role="alert" className="text-sm text-state-danger">
                          {capitalError}
                        </p>
                      )}
                      <button
                        type="submit"
                        className={primaryPill}
                        disabled={!canAddCapital || capitalSaving}
                      >
                        {capitalSaving
                          ? 'Guardando…'
                          : capitalSaved
                            ? 'Reintentar actualizar'
                            : 'Agregar capital'}
                      </button>
                    </form>
                  </section>
                )}
              </LoanInlineEditorForm>
            </div>
          )}

          {activeTab === 'Cobranza' && (
            <div className="p-6">
              <CollectionManagementPanel
                loanId={loan.id}
                phone={loan.client.phone}
                altPhone={loan.client.altPhone}
                agreementOpen={agreementOpen}
                onAgreementClose={() => setAgreementOpen(false)}
              />
            </div>
          )}

          {activeTab === 'Resumen' && (
            <div className="grid grid-cols-1 gap-6 p-6 lg:grid-cols-2">
              <section className="min-w-0">
                <h2 className="mb-3 flex items-center gap-3 text-[15px] font-bold">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-violet-500/12 text-violet-700 dark:text-violet-300">
                    <LayoutDashboard className="size-4" aria-hidden="true" />
                  </span>
                  Contrato y desglose
                </h2>
                <DataRow
                  label="Cliente"
                  value={
                    <Link href={`/clientes/${loan.clientId}`} className="hover:text-primary">
                      {clientName}
                    </Link>
                  }
                />
                <DataRow label="Producto" value={loan.product.name} />
                <DataRow label="Tipo" value={interestType} />
                <DataRow label="Capital original" value={fmt(loan.principal)} />
                {addedCapital > 0 && <DataRow label="Capital añadido" value={fmt(addedCapital)} />}
                <DataRow
                  label="Capital pagado"
                  value={hasAllocationDetails ? fmt(capitalPaid) : 'Desglose no disponible'}
                />
                <DataRow
                  label="Capital pendiente"
                  value={
                    hasAllocationDetails
                      ? fmt(Math.max(0, Number(loan.principal) - capitalPaid))
                      : 'Desglose no disponible'
                  }
                />
                <DataRow
                  label="Intereses cobrados"
                  value={hasAllocationDetails ? fmt(interestPaid) : 'Desglose no disponible'}
                />
                <DataRow label="Total cobrado" value={fmt(totals.totalPaid)} tone="text-primary" />
                <DataRow label="Cuota regular" value={fmt(totals.installment)} />
                <DataRow label="Fecha inicio" value={fmtDate(loan.startDate)} />
                <DataRow
                  label="Fecha final"
                  value={
                    loan.interestType === 'INDEFINITE'
                      ? 'Indefinido'
                      : loan.endDate
                        ? fmtDate(loan.endDate)
                        : empty
                  }
                />
                <DataRow
                  label="Último pago"
                  value={
                    lastPayment
                      ? `${fmt(lastPayment.amount)} · ${fmtDate(lastPayment.paymentDate)}`
                      : 'Sin pagos'
                  }
                />
                <DataRow
                  label="Cuotas vencidas / pendientes"
                  value={`${operational.overdueInstallments} / ${operational.pendingInstallments}`}
                />
                <DataRow label="Cartera" value={loan.portfolio?.name ?? 'Sin cartera'} />
                <DataRow label="Creado por" value={loan.createdBy?.name ?? empty} />
                <DataRow
                  label="Notas"
                  value={<span className="whitespace-pre-wrap">{loan.notes || 'Sin notas'}</span>}
                />
                {Boolean(loan.capitalMovements?.length) && (
                  <div className="mt-6 border-t border-border-soft pt-6">
                    <h3 className="text-sm font-bold">Historial de adiciones de capital</h3>
                    <div className="mt-3 divide-y divide-border-soft">
                      {loan.capitalMovements?.map((movement) => (
                        <div key={movement.id} className="py-3">
                          <div className="flex flex-wrap justify-between gap-2 text-sm">
                            <span className="text-text-muted">
                              {fmtDate(movement.effectiveDate)}
                            </span>
                            <span className="font-bold text-primary">+{fmt(movement.amount)}</span>
                          </div>
                          {movement.notes && (
                            <p className="mt-1 whitespace-pre-wrap break-words text-xs text-text-secondary">
                              {movement.notes}
                            </p>
                          )}
                          {movement.createdBy && (
                            <p className="mt-1 text-xs text-text-muted">
                              Registrado por {movement.createdBy.name}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
              <PayoffPanel
                key={`${loan.id}:${loanRevision}`}
                loan={loan}
                payoffDate={payoffDate}
                onDateChange={setPayoffDate}
              />
            </div>
          )}
        </div>
      </section>

      {openReceipt && (
        <LoanDisbursementReceiptModal
          receipt={openReceipt}
          installmentAmount={
            loan.schedule.length >= 2 &&
            loan.interestType !== 'INDEFINITE' &&
            Number(loan.schedule[0].principalPart) === 0 &&
            Number(loan.schedule[1].principalPart) > 0
              ? Number(loan.schedule[1].amount)
              : loan.schedule[0]
                ? Number(loan.schedule[0].amount)
                : totals.installment
          }
          interestType={loan.interestType}
          onClose={() => setOpenReceipt(null)}
        />
      )}
      <LoanPaymentReceiptModal
        paymentSequence={viewingPayment ? getLoanPaymentSequence(loan.payments, viewingPayment.id) : undefined}
        open={Boolean(viewingPayment)}
        payment={viewingPayment}
        onClose={() => setViewingPayment(null)}
        onEdit={(payment) => {
          setViewingPayment(null);
          setEditingPayment(payment);
        }}
        loanNumber={loan.loanNumber}
        clientName={clientName}
        clientIdentification={loan.client.identification}
        clientPhone={loan.client.phone}
        remainingBalance={Number(loan.balance)}
      />
      <EditPaymentReceiptModal
        open={Boolean(editingPayment)}
        payment={editingPayment}
        onClose={() => setEditingPayment(null)}
        loanNumber={loan.loanNumber}
        clientName={clientName}
        onSaved={async () => {
          invalidateAfterLoanMutation({ loanId: loan.id, clientId: loan.clientId, portfolioId: loan.portfolio?.id });
          invalidateCachePrefix('loans:');
          invalidateCachePrefix('loan:');
          invalidateCachePrefix('clients:');
          invalidateCachePrefix('client:');
          invalidateCachePrefix('dashboard');
          invalidateCachePrefix('portfolios:');
          invalidateCachePrefix('loan-payoff:');
          await loadLoan();
        }}
      />
    </main>
  );
}
