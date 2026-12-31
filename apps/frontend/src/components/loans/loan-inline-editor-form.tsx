'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { CalendarDays, LayoutDashboard, Pencil } from 'lucide-react';
import { isNoLateFeePortfolio, type UpdateLoanDto } from '@inversiones/shared';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { polymetInputClass, polymetTextareaClass } from '@/components/ui/polymet-form-primitives';
import { updateLoan, type LoanDetail } from '@/lib/api/loans';
import { getPortfolios, type PortfolioItem } from '@/lib/api/portfolios';
import { invalidateAfterLoanMutation } from '@/lib/cache-invalidation';
import {
  fetchClientCache,
  invalidateClientCache,
  readClientCache,
} from '@/lib/client-cache';
import { useCacheRevalidationVersion } from '@/lib/use-client-cache';
import { formatDop } from '@/lib/currency';
import { getMonthlyInterestRate } from '@/lib/loan-type';
import { LoanScheduleEditorCard } from './loan-schedule-editor-card';
import {
  buildInitialScheduleDrafts,
  summarizeScheduleDrafts,
} from './loan-schedule-editor.helpers';

const empty = '—';
const outlinePill =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-full border border-border-soft bg-card px-3.5 py-2 text-xs font-semibold text-text-primary shadow-soft transition hover:border-primary hover:text-primary disabled:opacity-50';
const primaryPill =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-action-primary px-5 py-2.5 text-sm font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:opacity-50';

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
  const data = (
    cause as { response?: { data?: { error?: string; message?: string | string[] } } } | null | undefined
  )?.response?.data;
  const maybeMessage = data?.message ?? data?.error;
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

export function Field({ label, children }: { label: string; children: ReactNode }) {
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
            className={`min-h-10 rounded-full px-4 py-2 text-xs font-semibold transition ${value === option.value ? 'bg-action-primary text-action-foreground shadow-action' : 'bg-surface-subtle text-text-secondary hover:text-primary'}`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function LoanInlineEditorForm({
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
    () => readClientCache<PortfolioItem[]>('portfolios:lite')?.data ?? null,
  );
  const [portfolioError, setPortfolioError] = useState(false);
  const [portfolioAttempt, setPortfolioAttempt] = useState(0);
  const portfolioVersion = useCacheRevalidationVersion('portfolios:lite');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scheduleDrafts, setScheduleDrafts] = useState(() => buildInitialScheduleDrafts(loan));
  const submitting = useRef(false);

  const hasGlobalConditionChanges =
    canEditConditions &&
    (Number(principal) !== Number(initialPrincipal) ||
      Number(monthlyRate) !== Number(initialMonthlyRate) ||
      customPayment.trim() !== '' ||
      Number(term) !== Number(initialTerm) ||
      paymentFrequency !== initialPaymentFrequency ||
      startDate !== initialStartDate ||
      firstPaymentDate !== initialFirstPaymentDate);
  const scheduleSummary = summarizeScheduleDrafts(loan, scheduleDrafts);
  const scheduleDisabledReason = !isAdmin
    ? 'Solo un administrador puede modificar las cuotas del préstamo.'
    : loan.status === 'PAID'
      ? 'Este préstamo está pagado y sus cuotas no pueden modificarse.'
      : hasGlobalConditionChanges
        ? 'Modificaste condiciones generales del préstamo. Al guardar se recalculará el calendario automáticamente; para editar cuotas individuales, guarda primero o deja las condiciones generales sin cambios.'
        : null;

  const selectedPortfolio =
    portfolios?.find((item) => item.id === portfolioId) ??
    (portfolioId === loan.portfolio?.id ? loan.portfolio : null);
  const noLateFeePortfolio = isNoLateFeePortfolio(selectedPortfolio);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    const cached = readClientCache<PortfolioItem[]>('portfolios:lite');
    if (
      portfolioAttempt === 0 &&
      portfolioVersion === 0 &&
      cached &&
      !cached.stale &&
      cached.data.length > 0
    ) {
      queueMicrotask(() => {
        if (active) {
          setPortfolios(cached.data);
          setPortfolioError(false);
        }
      });
      return () => { active = false; };
    }
    fetchClientCache('portfolios:lite', () => getPortfolios({ lite: true }), 60_000)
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
  }, [isAdmin, portfolioAttempt, portfolioVersion]);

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
    const portfolioChanged = isAdmin && portfolioId !== (loan.portfolio?.id ?? '');
    if (!saved && isAdmin) {
      if (portfolioChanged) dto.portfolioId = portfolioId || null;
      dto.lateFeeEnabled = noLateFeePortfolio ? false : lateFeeEnabled;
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

    if (!hasGlobalConditionChanges && scheduleSummary.changedCount > 0) {
      if (scheduleSummary.hasErrors) {
        setError(
          scheduleSummary.duplicateDateIds.size > 0
            ? 'No puede haber dos cuotas con la misma fecha de vencimiento.'
            : 'Revisa las fechas y montos de las cuotas modificadas antes de guardar.',
        );
        return;
      }
      dto.scheduleUpdates = scheduleSummary.payload;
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
        invalidateAfterLoanMutation({
          loanId: loan.id,
          clientId: loan.clientId,
          portfolioId: portfolioChanged ? undefined : (portfolioId || loan.portfolio?.id),
        });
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
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="loan-portfolio-title" className="flex items-center gap-3 text-[15px] font-bold">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-violet-500/12 text-violet-700 dark:text-violet-300">
                  <LayoutDashboard className="size-4" aria-hidden="true" />
                </span>
                Cartera asignada
              </h2>
              {noLateFeePortfolio && (
                <span className="rounded-full bg-violet-500/12 px-2.5 py-0.5 text-xs font-semibold text-violet-700 dark:text-violet-300">
                  Fecha fija · Sin mora
                </span>
              )}
            </div>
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
                        invalidateClientCache('portfolios:lite');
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

          <div className="border-t border-border-soft pt-6">
            <LoanScheduleEditorCard
              loan={loan}
              drafts={scheduleDrafts}
              onChangeDrafts={setScheduleDrafts}
              disabled={!canEditConditions || hasGlobalConditionChanges}
              disabledReason={scheduleDisabledReason}
              idPrefix={`inline-schedule-${loan.id}`}
            />
          </div>

          <section className="border-t border-border-soft pt-6" aria-labelledby="loan-fees-title">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="loan-fees-title" className="flex items-center gap-3 text-[15px] font-bold">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-amber-400/15 text-amber-700 dark:text-amber-300">
                  <CalendarDays className="size-4" aria-hidden="true" />
                </span>
                Reglas de mora
              </h2>
              {noLateFeePortfolio && (
                <span className="rounded-full bg-violet-500/12 px-2.5 py-0.5 text-xs font-semibold text-violet-700 dark:text-violet-300">
                  Fecha fija · Sin mora
                </span>
              )}
            </div>
            {!isAdmin && (
              <p className="mt-2 text-xs text-text-muted">
                Solo administradores pueden cambiar las reglas de mora.
              </p>
            )}
            {noLateFeePortfolio && (
              <p
                role="status"
                className="mt-3 rounded-xl border border-violet-500/15 bg-violet-500/10 px-3.5 py-2.5 text-xs font-semibold text-violet-700 dark:text-violet-300"
              >
                Fecha fija · Sin mora (mora desactivada automáticamente para esta cartera)
              </p>
            )}
            <fieldset disabled={!isAdmin || noLateFeePortfolio} className="mt-4 min-w-0 space-y-4 disabled:opacity-70">
              <label className="inline-flex cursor-pointer items-center gap-3 text-sm font-semibold">
                <input
                  type="checkbox"
                  role="switch"
                  checked={noLateFeePortfolio ? false : lateFeeEnabled}
                  onChange={(event) => setLateFeeEnabled(event.target.checked)}
                  className="size-4 accent-action-primary"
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
