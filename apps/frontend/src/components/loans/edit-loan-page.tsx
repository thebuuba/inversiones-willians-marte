'use client';

import { toast } from '@/lib/toast';

import { PagePanelSkeleton } from '@/components/ui/polymet-skeleton';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronDown, FileText, FolderOpen, Landmark, Loader2, Plus, Save, Settings2, X } from 'lucide-react';
import { isNoLateFeePortfolio, type PaymentFrequency, type UpdateLoanDto } from '@inversiones/shared';
import { formatLoanCode } from '@/lib/codes';
import { getLoan, updateLoan, type LoanDetail } from '@/lib/api/loans';
import { createPortfolio, getPortfolios, type PortfolioItem } from '@/lib/api/portfolios';
import { usePermissions } from '@/lib/use-permissions';
import { invalidateAfterLoanMutation, invalidateAfterPortfolioMutation } from '@/lib/cache-invalidation';
import { invalidateCachePrefix, useCacheRevalidationVersion } from '@/lib/use-client-cache';
import { useShortcutAction } from '@/lib/use-keyboard-shortcuts';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import { fetchClientCache, readClientCache, writeClientCache } from '@/lib/client-cache';
import { formatDop } from '@/lib/currency';
import { getLoanFrequencyLabel, getMonthlyInterestRate } from '@/lib/loan-type';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { polymetInputClass, polymetTextareaClass } from '@/components/ui/polymet-form-primitives';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';
import { cn } from '@/lib/utils';
import { LoanLateFeeSection } from './loan-optional-sections';
import { LoanScheduleEditorCard } from './loan-schedule-editor-card';
import {
  buildInitialScheduleDrafts,
  summarizeScheduleDrafts,
} from './loan-schedule-editor.helpers';

const fmt = (n: number | string) => formatDop(n, { decimals: 2, space: true });

type EditableLoanPayload = UpdateLoanDto & {
  principal?: number;
  customPayment?: number;
  term?: number;
  paymentFrequency?: PaymentFrequency;
  startDate?: string;
  firstPaymentDate?: string;
};

const statusOptions = [
  { value: 'ACTIVE', label: 'Activo' },
  { value: 'PAID', label: 'Pagado' },
  { value: 'OVERDUE', label: 'Vencido' },
  { value: 'RESTRUCTURED', label: 'Reestructurado' },
  { value: 'WRITTEN_OFF', label: 'Castigado' },
];

const frequencyOptions: ReadonlyArray<{ value: PaymentFrequency; label: string }> = [
  { value: 'MONTHLY', label: 'Mensual' },
  { value: 'BIWEEKLY', label: 'Quincenal' },
  { value: 'WEEKLY', label: 'Semanal' },
  { value: 'DAILY', label: 'Diario' },
  { value: 'QUARTERLY', label: 'Trimestral' },
];

function normalizePaymentFrequency(value?: string | null): PaymentFrequency {
  const normalized = (value ?? '').trim().toUpperCase();
  if (normalized === 'FORTNIGHTLY' || normalized === 'BIWEEKLY') return 'BIWEEKLY';
  if (normalized === 'WEEKLY') return 'WEEKLY';
  if (normalized === 'DAILY') return 'DAILY';
  if (normalized === 'QUARTERLY') return 'QUARTERLY';
  return 'MONTHLY';
}

function toDateInputValue(value?: string | null): string {
  if (!value) return '';
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value);
  return match ? match[1] : '';
}

function getInitialFirstPaymentDate(loan: LoanDetail | null): string {
  if (!loan) return '';
  const hasLocked = loan.schedule.some((row) => row.status === 'PAID' || row.status === 'PARTIAL');
  const target = hasLocked
    ? loan.schedule.find(
        (row) => row.status !== 'PAID' && row.status !== 'PARTIAL' && row.status !== 'CANCELLED',
      )
    : loan.schedule[0];
  return toDateInputValue(target?.dueDate);
}

type PortfolioOption = {
  id: string;
  name: string;
  color?: string | null;
  noLateFee?: boolean;
};

function extractApiErrorMessage(err: unknown): string | null {
  const data = (
    err as { response?: { data?: { error?: string; message?: string | string[] } } } | null | undefined
  )?.response?.data;
  const apiMessage = data?.message ?? data?.error;
  if (Array.isArray(apiMessage)) {
    const joined = apiMessage
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .join(' ');
    return joined || null;
  }
  if (typeof apiMessage === 'string' && apiMessage.trim().length > 0) {
    return apiMessage.trim();
  }
  return null;
}

function getCurrentInstallmentAmount(loan: LoanDetail): number | null {
  const target =
    loan.schedule.find(
      (row) => row.status !== 'PAID' && row.status !== 'PARTIAL' && row.status !== 'CANCELLED',
    ) ?? loan.schedule[0];
  if (!target) return null;
  const parsed = Number(target.amount);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function EditLoanPage({ loanId }: { loanId: string }) {
  return <EditLoanForm key={loanId} loanId={loanId} />;
}

function EditLoanForm({ loanId }: { loanId: string }) {
  const router = useRouter();
  const { can } = usePermissions();
  const isAdmin = can('loans.editConditions');
  const [loan, setLoan] = useState<LoanDetail | null>(() => readClientCache<LoanDetail>(`loan:${loanId}`)?.data ?? null);
  const edited = useRef(false);
  const hydratedLoanId = useRef<string | null>(readClientCache<LoanDetail>(`loan:${loanId}`)?.data ? loanId : null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loading, setLoading] = useState(() => !readClientCache(`loan:${loanId}`));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [notes, setNotes] = useState(loan?.notes ?? '');
  const [status, setStatus] = useState(loan?.status ?? 'ACTIVE');
  const [portfolioId, setPortfolioId] = useState(loan?.portfolio?.id ?? '');
  const [portfolios, setPortfolios] = useState<PortfolioItem[] | null>(() =>
    isAdmin ? readClientCache<PortfolioItem[]>('portfolios:lite')?.data ?? null : null,
  );
  const [portfolioError, setPortfolioError] = useState(false);
  const [portfolioAttempt, setPortfolioAttempt] = useState(0);
  const portfolioVersion = useCacheRevalidationVersion('portfolios:lite');
  const [creatingPortfolio, setCreatingPortfolio] = useState(false);
  const [newPortfolioName, setNewPortfolioName] = useState('');
  const [creatingPortfolioSaving, setCreatingPortfolioSaving] = useState(false);
  const [creatingPortfolioError, setCreatingPortfolioError] = useState<string | null>(null);
  const newPortfolioInputRef = useRef<HTMLInputElement>(null);
  const [principal, setPrincipal] = useState(() => (loan ? String(Number(loan.principal)) : ''));
  const [interestRate, setInterestRate] = useState(() =>
    loan ? String(getMonthlyInterestRate(loan.interestRate, loan.paymentFreq)) : '',
  );
  const [customPayment, setCustomPayment] = useState('');
  const [term, setTerm] = useState(() => (loan ? String(loan.term) : ''));
  const [paymentFrequency, setPaymentFrequency] = useState<PaymentFrequency>(() =>
    normalizePaymentFrequency(loan?.paymentFreq),
  );
  const [startDate, setStartDate] = useState(() => toDateInputValue(loan?.startDate));
  const [firstPaymentDate, setFirstPaymentDate] = useState(() => getInitialFirstPaymentDate(loan));
  const [lateFeeEnabled, setLateFeeEnabled] = useState(loan?.lateFeeEnabled ?? false);
  const [lateFeeMode, setLateFeeMode] = useState<'PER_INSTALLMENT' | 'DAILY'>(loan?.lateFeeMode ?? 'PER_INSTALLMENT');
  const [lateFeeCalculation, setLateFeeCalculation] = useState<'PERCENTAGE' | 'AMOUNT'>(
    loan?.lateFeeCalculation ?? 'PERCENTAGE',
  );
  const [lateFeeValue, setLateFeeValue] = useState(String(Number(loan?.lateFeeValue ?? 5)));
  const [lateFeeGraceDays, setLateFeeGraceDays] = useState(String(loan?.lateFeeGraceDays ?? 5));
  const [scheduleDrafts, setScheduleDrafts] = useState(() =>
    loan ? buildInitialScheduleDrafts(loan) : [],
  );

  const canEditFinancials = Boolean(isAdmin && loan && loan.status !== 'PAID');
  const hasGlobalConditionChanges = Boolean(
    loan &&
      canEditFinancials &&
      (Number(principal) !== Number(loan.principal) ||
        Number(interestRate) !== getMonthlyInterestRate(loan.interestRate, loan.paymentFreq) ||
        customPayment.trim() !== '' ||
        Number(term) !== loan.term ||
        paymentFrequency !== normalizePaymentFrequency(loan.paymentFreq) ||
        startDate !== toDateInputValue(loan.startDate) ||
        firstPaymentDate !== getInitialFirstPaymentDate(loan)),
  );
  const scheduleSummary = loan ? summarizeScheduleDrafts(loan, scheduleDrafts) : null;

  useEffect(() => {
    const cached = readClientCache<LoanDetail>(`loan:${loanId}`);
    if (loadAttempt === 0 && cached && !cached.stale) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setLoading(!readClientCache(`loan:${loanId}`));
      setError(null);
    });
    getLoan(loanId)
      .then((data) => {
        if (!active) return;
        writeClientCache(`loan:${loanId}`, data, 60_000);
        setLoan(data);
        if (hydratedLoanId.current === loanId && edited.current) return;
        hydratedLoanId.current = loanId;
        setNotes(data.notes ?? '');
        setStatus(data.status);
        setPortfolioId(data.portfolio?.id ?? '');
        setPrincipal(String(Number(data.principal)));
        setInterestRate(String(getMonthlyInterestRate(data.interestRate, data.paymentFreq)));
        setCustomPayment('');
        setTerm(String(data.term));
        setPaymentFrequency(normalizePaymentFrequency(data.paymentFreq));
        setStartDate(toDateInputValue(data.startDate));
        setFirstPaymentDate(getInitialFirstPaymentDate(data));
        setLateFeeEnabled(data.lateFeeEnabled ?? false);
        setLateFeeMode(data.lateFeeMode ?? 'PER_INSTALLMENT');
        setLateFeeCalculation(data.lateFeeCalculation ?? 'PERCENTAGE');
        setLateFeeValue(String(Number(data.lateFeeValue ?? 5)));
        setLateFeeGraceDays(String(data.lateFeeGraceDays ?? 5));
        setScheduleDrafts(buildInitialScheduleDrafts(data));
      })
      .catch(() => { if (active) setError('No se pudo cargar el préstamo.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [loanId, loadAttempt]);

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
      return () => {
        active = false;
      };
    }
    fetchClientCache('portfolios:lite', () => getPortfolios({ lite: true }), 60_000)
      .then((items) => {
        if (!active) return;
        setPortfolios(items);
        setPortfolioError(false);
      })
      .catch(() => {
        if (active) setPortfolioError(true);
      });
    return () => {
      active = false;
    };
  }, [isAdmin, portfolioAttempt, portfolioVersion]);

  useEffect(() => {
    if (creatingPortfolio) newPortfolioInputRef.current?.focus();
  }, [creatingPortfolio]);

  const handlePortfolioChange = (nextPortfolioId: string) => {
    if (!isAdmin) return;
    edited.current = true;
    setPortfolioId(nextPortfolioId);
  };

  const handleCreatePortfolio = async () => {
    const trimmedName = newPortfolioName.trim();
    if (trimmedName.length < 2 || creatingPortfolioSaving) return;
    setCreatingPortfolioSaving(true);
    setCreatingPortfolioError(null);
    try {
      const created = await createPortfolio({ name: trimmedName });
      setPortfolios((prev) => (prev ? [created, ...prev.filter((item) => item.id !== created.id)] : [created]));
      setPortfolioError(false);
      handlePortfolioChange(created.id);
      setNewPortfolioName('');
      setCreatingPortfolio(false);
      invalidateAfterPortfolioMutation();
      toast.success(`Cartera "${created.name}" creada y seleccionada.`);
    } catch (err) {
      setCreatingPortfolioError(extractApiErrorMessage(err) ?? 'No se pudo crear la cartera.');
    } finally {
      setCreatingPortfolioSaving(false);
    }
  };

  const handleSave = async () => {
    if (!loan) return;
    const hasPayments =
      loan.payments.length > 0 ||
      loan.schedule.some((row) => row.status === 'PAID' || row.status === 'PARTIAL');
    const lockedInstallments = loan.schedule.filter(
      (row) => row.status === 'PAID' || row.status === 'PARTIAL',
    ).length;
    const canEditPrincipal = canEditFinancials && !hasPayments;
    const isIndefinite = loan.interestType === 'INDEFINITE';
    const minTerm = Math.max(1, lockedInstallments + 1);

    const financialChanges: Partial<EditableLoanPayload> = {};
    const portfolioChanged = isAdmin && portfolioId !== (loan.portfolio?.id ?? '');
    if (portfolioChanged) {
      financialChanges.portfolioId = portfolioId || null;
    }

    if (canEditFinancials) {
      const initialPrincipal = Number(loan.principal);
      if (canEditPrincipal && principal.trim() !== '') {
        const parsedPrincipal = Number(principal);
        if (!Number.isFinite(parsedPrincipal) || parsedPrincipal < 1) {
          setError('El capital debe ser un monto válido mayor o igual a 1.');
          return;
        }
        if (parsedPrincipal !== initialPrincipal) {
          financialChanges.principal = parsedPrincipal;
        }
      }

      const initialRate = getMonthlyInterestRate(loan.interestRate, loan.paymentFreq);
      if (interestRate.trim() !== '') {
        const parsedRate = Number(interestRate);
        if (!Number.isFinite(parsedRate) || parsedRate < 0) {
          setError('La tasa mensual debe ser un número válido mayor o igual a 0.');
          return;
        }
        if (parsedRate !== initialRate) {
          financialChanges.interestRate = parsedRate;
        }
      }

      if (customPayment.trim() !== '') {
        const parsedCustomPayment = Number(customPayment);
        if (!Number.isFinite(parsedCustomPayment) || parsedCustomPayment < 1) {
          setError('El monto de cuota debe ser mayor o igual a 1.');
          return;
        }
        financialChanges.customPayment = parsedCustomPayment;
      }

      if (!isIndefinite && term.trim() !== '') {
        const parsedTerm = Number(term);
        if (!Number.isInteger(parsedTerm) || parsedTerm < minTerm || parsedTerm > 360) {
          setError(`La cantidad de cuotas debe ser un número entero entre ${minTerm} y 360.`);
          return;
        }
        if (parsedTerm !== loan.term) {
          financialChanges.term = parsedTerm;
        }
      }

      const initialFrequency = normalizePaymentFrequency(loan.paymentFreq);
      if (paymentFrequency !== initialFrequency) {
        financialChanges.paymentFrequency = paymentFrequency;
      }

      const initialStartDate = toDateInputValue(loan.startDate);
      if (startDate && startDate !== initialStartDate) {
        financialChanges.startDate = startDate;
      }

      const initialFirstPaymentDate = getInitialFirstPaymentDate(loan);
      if (firstPaymentDate && firstPaymentDate !== initialFirstPaymentDate) {
        financialChanges.firstPaymentDate = firstPaymentDate;
      }
    }

    const selectedPortfolioForSave =
      portfolios?.find((p) => p.id === portfolioId) ??
      (portfolioId === loan.portfolio?.id ? loan.portfolio : null);
    const noLateFeeForSave = isNoLateFeePortfolio(selectedPortfolioForSave);

    if (!hasGlobalConditionChanges && scheduleSummary && scheduleSummary.changedCount > 0) {
      if (scheduleSummary.hasErrors) {
        setError(
          scheduleSummary.duplicateDateIds.size > 0
            ? 'No puede haber dos cuotas con la misma fecha de vencimiento.'
            : 'Revisa las fechas y montos de las cuotas modificadas antes de guardar.',
        );
        return;
      }
    }
    const scheduleChanges =
      !hasGlobalConditionChanges && scheduleSummary && scheduleSummary.changedCount > 0
        ? { scheduleUpdates: scheduleSummary.payload }
        : {};

    setSaving(true);
    setError(null);
    try {
      await updateLoan(loanId, {
        notes: notes.trim() || undefined,
        lateFeeEnabled: noLateFeeForSave ? false : lateFeeEnabled,
        lateFeeMode,
        lateFeeCalculation,
        lateFeeValue: Number(lateFeeValue),
        lateFeeGraceDays: Number(lateFeeGraceDays),
        ...financialChanges,
        ...scheduleChanges,
      });
      invalidateAfterLoanMutation({
        loanId,
        clientId: loan.clientId,
        portfolioId: portfolioChanged ? undefined : (portfolioId || loan.portfolio?.id),
        includeCash: financialChanges.principal !== undefined,
      });
      toast.success('Préstamo actualizado correctamente.');
      router.push(`/prestamos/${loanId}`);
    } catch (err) {
      setError(extractApiErrorMessage(err) ?? 'Error al guardar los cambios.');
    } finally {
      setSaving(false);
    }
  };

  useShortcutAction(
    'submit',
    () => {
      if (!saving && loan) void handleSave();
    },
    { enabled: Boolean(loan) && !saving, priority: 10 },
  );

  if (loading) {
    return (
      <PagePanelSkeleton variant="form" tone="client" label="Cargando préstamo" />
    );
  }

  if (!loan) {
    return (
      <main onChangeCapture={() => { edited.current = true; }} className="min-h-screen bg-page p-5">
        <div className="w-full rounded-panel bg-card p-6 shadow-card">
          <p role="alert" className="text-sm font-medium text-state-danger">
            {error ?? 'Préstamo no encontrado.'}
          </p>
          <button
            type="button"
            className="mt-4 mr-4 rounded-full bg-action-primary px-5 py-3 text-sm font-semibold text-action-foreground shadow-action"
            onClick={() => {
              setLoading(true);
              setError(null);
              setLoadAttempt((value) => value + 1);
            }}
          >
            Reintentar
          </button>
          <Link
            className="mt-4 inline-flex rounded-full bg-primary-soft px-5 py-3 text-sm font-bold text-primary"
            href={`/prestamos/${loanId}`}
          >
            Volver al préstamo
          </Link>
        </div>
      </main>
    );
  }

  const nextInstallment = loan.schedule.find(
    (row) => row.status !== 'PAID' && row.status !== 'CANCELLED',
  );
  const hasPayments =
    loan.payments.length > 0 ||
    loan.schedule.some((row) => row.status === 'PAID' || row.status === 'PARTIAL');
  const lockedInstallments = loan.schedule.filter(
    (row) => row.status === 'PAID' || row.status === 'PARTIAL',
  ).length;
  const canEditPrincipal = canEditFinancials && !hasPayments;
  const isIndefinite = loan.interestType === 'INDEFINITE';
  const minTerm = Math.max(1, lockedInstallments + 1);
  const currentInstallment = getCurrentInstallmentAmount(loan);
  const selectedPortfolio: PortfolioOption | null =
    portfolios?.find((p) => p.id === portfolioId) ??
    (portfolioId === loan.portfolio?.id ? loan.portfolio : null);
  const noLateFeePortfolio = isNoLateFeePortfolio(selectedPortfolio);
  const portfolioOptions: PortfolioOption[] = portfolios
    ? loan.portfolio && !portfolios.some((p) => p.id === loan.portfolio?.id)
      ? [loan.portfolio, ...portfolios]
      : portfolios
    : loan.portfolio
      ? [loan.portfolio]
      : [];
  const portfolioReady = !isAdmin || portfolios !== null || portfolioError;
  const scheduleDisabled = !canEditFinancials || hasGlobalConditionChanges;
  const scheduleDisabledReason = !isAdmin
    ? 'Solo un administrador puede modificar las cuotas del préstamo.'
    : loan.status === 'PAID'
      ? 'Este préstamo está pagado y sus cuotas no pueden modificarse.'
      : hasGlobalConditionChanges
        ? 'Modificaste condiciones generales del préstamo. Al guardar se recalculará el calendario automáticamente; para editar cuotas individuales, guarda primero o deja las condiciones generales sin cambios.'
        : null;
  const showSchedulePreview = Boolean(
    scheduleSummary && !hasGlobalConditionChanges && scheduleSummary.changedCount > 0,
  );

  return (
    <main onChangeCapture={() => { edited.current = true; }} className="min-h-screen w-full bg-page text-text-primary">
      <div className="w-full space-y-5 px-4 pb-10 pt-2 sm:px-6 xl:px-8">
        <Link
          className="inline-flex items-center gap-2 rounded-full bg-card px-4 py-2.5 text-sm font-semibold text-primary shadow-soft transition hover:bg-primary-soft"
          href={`/prestamos/${loanId}`}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver al préstamo
        </Link>

        <header className="iwm-client-hero-gradient rounded-panel p-6 text-white shadow-xl shadow-teal-900/20">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3.5">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white/15">
                <Landmark className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h1 className="text-xl font-bold tracking-tight tabular-nums sm:text-2xl">
                  Editar préstamo #{formatLoanCode(loan.loanNumber)}
                </h1>
                <p className="mt-0.5 break-words text-sm text-white/80">
                  {loan.client.firstName} {loan.client.lastName} · {selectedPortfolio?.name ?? 'Sin cartera'}
                </p>
              </div>
            </div>
            <dl className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-2.5 rounded-full bg-white/15 px-4 py-2">
                <dt className="text-xs text-white/80">Capital original</dt>
                <dd className="text-sm font-bold tabular-nums">
                  <ScaledMoney value={Number(loan.principal)} decimals={2} />
                </dd>
              </div>
              <div className="flex items-center gap-2.5 rounded-full bg-white/15 px-4 py-2">
                <dt className="text-xs text-white/80">Balance pendiente</dt>
                <dd className="text-sm font-bold tabular-nums">
                  <ScaledMoney value={Number(loan.balance)} decimals={2} />
                </dd>
              </div>
            </dl>
          </div>
        </header>

        <div className="grid items-start gap-6 xl:grid-cols-12">
          <div className="min-w-0 rounded-panel bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5 xl:col-span-8">
            <div className="space-y-6">
              {error && (
                <div role="alert" className="rounded-2xl bg-state-danger-bg px-4 py-3 text-sm text-state-danger">
                  {error}
                </div>
              )}

              <section aria-labelledby="edit-loan-portfolio-title" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-violet-500/12 text-violet-700 dark:text-violet-300">
                      <FolderOpen className="size-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h2 id="edit-loan-portfolio-title" className="text-[15px] font-bold text-text-primary">
                        Cartera asignada
                      </h2>
                      {!isAdmin && (
                        <p className="text-xs text-text-muted">
                          Solo un administrador puede cambiar la cartera asignada.
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold',
                        selectedPortfolio
                          ? 'bg-primary-soft text-primary'
                          : 'bg-surface-subtle text-text-secondary',
                      )}
                    >
                      {selectedPortfolio && (
                        <span
                          aria-hidden="true"
                          className={cn('size-2 shrink-0 rounded-full', !selectedPortfolio.color && 'bg-action-primary')}
                          style={selectedPortfolio.color ? { backgroundColor: selectedPortfolio.color } : undefined}
                        />
                      )}
                      {selectedPortfolio?.name ?? 'Sin cartera'}
                    </span>
                    {noLateFeePortfolio && (
                      <span className="inline-flex items-center rounded-full bg-violet-500/12 px-2.5 py-1 text-xs font-semibold text-violet-700 dark:text-violet-300">
                        Fecha fija · Sin mora
                      </span>
                    )}
                  </div>
                </div>

                {isAdmin ? (
                  <div className="space-y-3">
                    {portfolioError && (
                      <div
                        role="alert"
                        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-state-danger-bg px-4 py-3 text-xs font-semibold text-state-danger"
                      >
                        <span>No se pudieron cargar todas las carteras disponibles.</span>
                        <button
                          type="button"
                          onClick={() => {
                            invalidateCachePrefix('portfolios:');
                            setPortfolioError(false);
                            setPortfolioAttempt((attempt) => attempt + 1);
                          }}
                          className="rounded-full bg-card px-3 py-1 font-semibold text-state-danger shadow-soft transition hover:opacity-90"
                        >
                          Reintentar
                        </button>
                      </div>
                    )}

                    {portfolios === null && !portfolioError ? (
                      <div
                        id="edit-loan-portfolio"
                        role="status"
                        aria-label="Cargando carteras"
                        aria-busy="true"
                        className="flex flex-wrap items-center gap-2"
                      >
                        <SkeletonBone className="h-10 w-28 rounded-full" />
                        <SkeletonBone className="h-10 w-36 rounded-full" />
                        <SkeletonBone className="h-10 w-32 rounded-full" />
                      </div>
                    ) : (
                      <div
                        id="edit-loan-portfolio"
                        role="radiogroup"
                        aria-labelledby="edit-loan-portfolio-title"
                        className="flex flex-wrap items-center gap-2"
                      >
                        <button
                          type="button"
                          role="radio"
                          aria-checked={portfolioId === ''}
                          onClick={() => handlePortfolioChange('')}
                          className={cn(
                            'inline-flex min-h-10 items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition',
                            portfolioId === ''
                              ? 'border-primary bg-primary-soft text-primary shadow-soft ring-1 ring-primary/20'
                              : 'border-border-soft bg-surface-subtle text-text-secondary hover:border-primary/40 hover:bg-card hover:text-text-primary',
                          )}
                        >
                          {portfolioId === '' && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
                          Sin cartera
                        </button>

                        {portfolioOptions.map((option) => {
                          const selected = portfolioId === option.id;
                          const optionNoLateFee = isNoLateFeePortfolio(option);
                          return (
                            <button
                              key={option.id}
                              type="button"
                              role="radio"
                              aria-checked={selected}
                              onClick={() => handlePortfolioChange(option.id)}
                              className={cn(
                                'inline-flex min-h-10 items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition',
                                selected
                                  ? 'border-primary bg-primary-soft text-primary shadow-soft ring-1 ring-primary/20'
                                  : 'border-border-soft bg-surface-subtle text-text-primary hover:border-primary/40 hover:bg-card',
                              )}
                            >
                              {selected ? (
                                <Check className="size-3.5 shrink-0" aria-hidden="true" />
                              ) : (
                                <span
                                  aria-hidden="true"
                                  className={cn('size-2.5 shrink-0 rounded-full', !option.color && 'bg-action-primary')}
                                  style={option.color ? { backgroundColor: option.color } : undefined}
                                />
                              )}
                              <span>{option.name}</span>
                              {optionNoLateFee && (
                                <span className="rounded-full bg-violet-500/12 px-2 py-0.5 text-[10px] font-bold text-violet-700 dark:text-violet-300">
                                  Sin mora
                                </span>
                              )}
                            </button>
                          );
                        })}

                        {!creatingPortfolio && (
                          <button
                            type="button"
                            onClick={() => {
                              setCreatingPortfolio(true);
                              setCreatingPortfolioError(null);
                            }}
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-dashed border-border-strong-ui bg-card px-4 py-2 text-xs font-semibold text-text-secondary transition hover:border-primary hover:text-primary"
                          >
                            <Plus className="size-3.5" aria-hidden="true" />
                            Nueva
                          </button>
                        )}
                      </div>
                    )}

                    {creatingPortfolio && (
                      <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-surface-subtle p-3">
                        <input
                          ref={newPortfolioInputRef}
                          type="text"
                          aria-label="Nombre de la nueva cartera"
                          placeholder="Ej. Cartera Personal"
                          value={newPortfolioName}
                          onChange={(e) => {
                            setNewPortfolioName(e.target.value);
                            if (creatingPortfolioError) setCreatingPortfolioError(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleCreatePortfolio();
                            }
                            if (e.key === 'Escape') {
                              setCreatingPortfolio(false);
                              setNewPortfolioName('');
                              setCreatingPortfolioError(null);
                            }
                          }}
                          className={cn(polymetInputClass, 'h-10 min-w-[200px] flex-1 rounded-full bg-card px-4 text-xs')}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setCreatingPortfolio(false);
                            setNewPortfolioName('');
                            setCreatingPortfolioError(null);
                          }}
                          className="inline-flex h-10 items-center gap-1 rounded-full border border-border-soft bg-card px-3.5 text-xs font-semibold text-text-secondary transition hover:border-primary/40 hover:text-text-primary"
                        >
                          <X className="size-3.5" aria-hidden="true" />
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={newPortfolioName.trim().length < 2 || creatingPortfolioSaving}
                          onClick={() => void handleCreatePortfolio()}
                          className="inline-flex h-10 items-center gap-1.5 rounded-full bg-action-primary px-4 text-xs font-semibold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:opacity-50"
                        >
                          {creatingPortfolioSaving ? (
                            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Check className="size-3.5" aria-hidden="true" />
                          )}
                          {creatingPortfolioSaving ? 'Creando...' : 'Crear'}
                        </button>
                        {creatingPortfolioError && (
                          <p role="alert" className="w-full text-xs font-medium text-state-danger">
                            {creatingPortfolioError}
                          </p>
                        )}
                      </div>
                    )}

                    {portfolios !== null && !portfolioError && portfolioOptions.length === 0 && (
                      <p className="text-xs text-text-muted">
                        Aún no hay carteras creadas. Usa “Nueva” para crear la primera y asignarla aquí.
                      </p>
                    )}
                  </div>
                ) : (
                  <div
                    id="edit-loan-portfolio"
                    className="flex flex-wrap items-center gap-2"
                    aria-labelledby="edit-loan-portfolio-title"
                  >
                    <span className="inline-flex min-h-10 items-center gap-2 rounded-full border border-border-soft bg-surface-subtle px-4 py-2 text-xs font-semibold text-text-secondary">
                      {selectedPortfolio?.color && (
                        <span
                          aria-hidden="true"
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: selectedPortfolio.color }}
                        />
                      )}
                      {selectedPortfolio?.name ?? 'Sin cartera'}
                    </span>
                  </div>
                )}
              </section>

              <div className="flex items-center gap-3 border-t border-border-soft pt-6">
                <span className="flex size-10 items-center justify-center rounded-full bg-primary-soft text-primary">
                  <Settings2 className="size-5" aria-hidden="true" />
                </span>
                <h2 className="text-[15px] font-bold text-text-primary">Condiciones financieras</h2>
              </div>
              <div
                onClickCapture={() => { edited.current = true; }}
                className="grid gap-4 sm:grid-cols-2"
              >
                <div>
                  <label htmlFor="edit-loan-status" className="mb-1.5 block text-sm font-semibold text-text-secondary">
                    Estado
                  </label>
                  <div className="relative">
                    <select
                      id="edit-loan-status"
                      value={status}
                      disabled
                      onChange={(e) => setStatus(e.target.value)}
                      className={cn(polymetInputClass, 'cursor-not-allowed appearance-none rounded-full pr-10 disabled:text-text-secondary')}
                    >
                      {statusOptions.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      aria-hidden="true"
                      className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-text-muted"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="edit-loan-rate" className="mb-1.5 block text-sm font-semibold text-text-secondary">
                    Tasa mensual (%)
                  </label>
                  <input
                    id="edit-loan-rate"
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={!canEditFinancials}
                    value={interestRate}
                    onChange={(e) => setInterestRate(e.target.value)}
                    className={cn(
                      polymetInputClass,
                      'rounded-full tabular-nums',
                      !canEditFinancials && 'cursor-not-allowed disabled:text-text-secondary',
                    )}
                  />
                </div>

                <div>
                  <label htmlFor="edit-loan-principal" className="mb-1.5 block text-sm font-semibold text-text-secondary">
                    Capital (RD$)
                  </label>
                  <input
                    id="edit-loan-principal"
                    type="number"
                    step="0.01"
                    min="1"
                    disabled={!canEditPrincipal}
                    value={principal}
                    onChange={(e) => setPrincipal(e.target.value)}
                    className={cn(
                      polymetInputClass,
                      'rounded-full tabular-nums',
                      !canEditPrincipal && 'cursor-not-allowed disabled:text-text-secondary',
                    )}
                  />
                </div>

                <div>
                  <label htmlFor="edit-loan-custom-payment" className="mb-1.5 block text-sm font-semibold text-text-secondary">
                    Monto de cuota (RD$, opcional)
                  </label>
                  <input
                    id="edit-loan-custom-payment"
                    type="number"
                    step="0.01"
                    min="1"
                    disabled={!canEditFinancials}
                    value={customPayment}
                    onChange={(e) => setCustomPayment(e.target.value)}
                    placeholder={currentInstallment ? `Actual: ${fmt(currentInstallment)}` : 'Ej. 2,500.00'}
                    className={cn(
                      polymetInputClass,
                      'rounded-full tabular-nums',
                      !canEditFinancials && 'cursor-not-allowed disabled:text-text-secondary',
                    )}
                  />
                </div>

                {!isIndefinite && (
                  <div>
                    <label htmlFor="edit-loan-term" className="mb-1.5 block text-sm font-semibold text-text-secondary">
                      Cantidad de cuotas
                    </label>
                    <input
                      id="edit-loan-term"
                      type="number"
                      step="1"
                      min={minTerm}
                      max={360}
                      disabled={!canEditFinancials}
                      value={term}
                      onChange={(e) => setTerm(e.target.value)}
                      className={cn(
                        polymetInputClass,
                        'rounded-full tabular-nums',
                        !canEditFinancials && 'cursor-not-allowed disabled:text-text-secondary',
                      )}
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="edit-loan-frequency" className="mb-1.5 block text-sm font-semibold text-text-secondary">
                    Frecuencia
                  </label>
                  <div className="relative">
                    <select
                      id="edit-loan-frequency"
                      value={paymentFrequency}
                      disabled={!canEditFinancials}
                      onChange={(e) => setPaymentFrequency(e.target.value as PaymentFrequency)}
                      className={cn(
                        polymetInputClass,
                        'appearance-none rounded-full pr-10',
                        !canEditFinancials && 'cursor-not-allowed disabled:text-text-secondary',
                      )}
                    >
                      {frequencyOptions.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      aria-hidden="true"
                      className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-text-muted"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="edit-loan-start-date" className="mb-1.5 block text-sm font-semibold text-text-secondary">
                    Fecha de entrega
                  </label>
                  {canEditFinancials ? (
                    <DatePickerInput
                      id="edit-loan-start-date"
                      value={startDate}
                      onChange={setStartDate}
                      placeholder="yyyy-mm-dd"
                      className={cn(polymetInputClass, 'rounded-full tabular-nums')}
                    />
                  ) : (
                    <input
                      id="edit-loan-start-date"
                      type="text"
                      value={startDate}
                      readOnly
                      disabled
                      className={cn(polymetInputClass, 'cursor-not-allowed rounded-full tabular-nums disabled:text-text-secondary')}
                    />
                  )}
                </div>

                <div>
                  <label htmlFor="edit-loan-first-payment-date" className="mb-1.5 block text-sm font-semibold text-text-secondary">
                    {hasPayments ? 'Próxima cuota pendiente' : 'Primera cuota'}
                  </label>
                  {canEditFinancials ? (
                    <DatePickerInput
                      id="edit-loan-first-payment-date"
                      value={firstPaymentDate}
                      onChange={setFirstPaymentDate}
                      placeholder="yyyy-mm-dd"
                      className={cn(polymetInputClass, 'rounded-full tabular-nums')}
                    />
                  ) : (
                    <input
                      id="edit-loan-first-payment-date"
                      type="text"
                      value={firstPaymentDate}
                      readOnly
                      disabled
                      className={cn(polymetInputClass, 'cursor-not-allowed rounded-full tabular-nums disabled:text-text-secondary')}
                    />
                  )}
                </div>
              </div>
              <p className="-mt-3 text-xs text-text-muted tabular-nums">
                {!isAdmin
                  ? 'Solo un administrador puede modificar las condiciones financieras del préstamo.'
                  : loan.status === 'PAID'
                    ? 'Este préstamo está pagado y sus condiciones financieras no pueden modificarse.'
                    : hasPayments
                      ? `El capital no puede editarse porque existen pagos registrados. Las ${lockedInstallments} cuota${lockedInstallments === 1 ? '' : 's'} pagadas o parciales se conservan y solo se recalculan las cuotas pendientes.`
                      : 'Al guardar cambios financieros se recalculará el calendario de cuotas. El estado sigue controlado por cobros o reestructuración.'}
              </p>

              <div className="border-t border-border-soft pt-6">
                <LoanScheduleEditorCard
                  loan={loan}
                  drafts={scheduleDrafts}
                  onChangeDrafts={(next) => {
                    edited.current = true;
                    setScheduleDrafts(next);
                  }}
                  disabled={scheduleDisabled}
                  disabledReason={scheduleDisabledReason}
                  idPrefix="edit-loan-schedule"
                />
              </div>

              <div onClickCapture={() => { edited.current = true; }}>
                <LoanLateFeeSection
                  portfolioReady={portfolioReady}
                  noLateFeePortfolio={noLateFeePortfolio}
                  lateFeeEnabled={lateFeeEnabled}
                  onLateFeeEnabledChange={setLateFeeEnabled}
                  lateFeeMode={lateFeeMode}
                  onLateFeeModeChange={setLateFeeMode}
                  lateFeeCalculation={lateFeeCalculation}
                  onLateFeeCalculationChange={setLateFeeCalculation}
                  lateFeeValue={lateFeeValue}
                  onLateFeeValueChange={setLateFeeValue}
                  lateFeeGraceDays={lateFeeGraceDays}
                  onLateFeeGraceDaysChange={setLateFeeGraceDays}
                />
              </div>

              <div>
                <label htmlFor="edit-loan-notes" className="mb-3 flex items-center gap-3 text-sm font-semibold text-text-secondary">
                  <span className="flex size-10 items-center justify-center rounded-full bg-primary-soft text-primary">
                    <FileText className="size-5" aria-hidden="true" />
                  </span>
                  Notas
                </label>
                <textarea
                  id="edit-loan-notes"
                  rows={4}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Notas del préstamo..."
                  className={cn(polymetTextareaClass, 'rounded-2xl px-5 py-4')}
                />
              </div>
            </div>
          </div>
          <aside className="min-w-0 space-y-6 xl:sticky xl:top-[84px] xl:col-span-4">
            <section
              className="iwm-client-hero-gradient rounded-panel p-6 text-white shadow-card"
              aria-label="Vista previa del contrato"
            >
              <p className="text-xs font-semibold uppercase tracking-wider text-white/80">
                Contrato · Vista previa
              </p>
              <h2 className="mt-5 text-sm font-medium">Próxima cuota del calendario</h2>
              <p className="mt-2 break-words text-3xl font-bold tracking-tight tabular-nums">
                {showSchedulePreview && scheduleSummary
                  ? scheduleSummary.nextPendingRow
                    ? fmt(scheduleSummary.nextPendingRow.remaining)
                    : 'Sin cuotas pendientes'
                  : nextInstallment
                  ? fmt(
                      Math.max(
                        0,
                        Number(nextInstallment.amount) - Number(nextInstallment.paidAmount ?? 0),
                      ),
                    )
                  : 'Sin cuotas pendientes'}
              </p>
              {showSchedulePreview && scheduleSummary && (
                <p className="mt-2 text-xs font-bold text-white/80 tabular-nums">
                  Cuotas editadas: {scheduleSummary.changedCount}
                </p>
              )}
              <dl className="mt-5 divide-y divide-white/20 text-sm tabular-nums">
                <div className="flex flex-wrap justify-between gap-2 py-3">
                  <dt>Total intereses del contrato</dt>
                  <dd className="font-bold">
                    {fmt(
                      showSchedulePreview && scheduleSummary
                        ? scheduleSummary.totalInterest
                        : Math.max(0, Number(loan.totalAmount) - Number(loan.principal)),
                    )}
                  </dd>
                </div>
                <div className="flex flex-wrap justify-between gap-2 py-3">
                  <dt>Total a pagar</dt>
                  <dd className="font-bold">
                    {fmt(
                      showSchedulePreview && scheduleSummary
                        ? scheduleSummary.totalAmount
                        : loan.totalAmount,
                    )}
                  </dd>
                </div>
                <div className="flex flex-wrap justify-between gap-2 py-3">
                  <dt>Vencimiento</dt>
                  <dd className="font-bold">
                    {showSchedulePreview && scheduleSummary
                      ? scheduleSummary.endDate
                        ? new Date(`${scheduleSummary.endDate}T00:00:00`).toLocaleDateString('es-DO')
                        : 'Sin fecha'
                      : loan.interestType === 'INDEFINITE'
                      ? 'Sin fecha final'
                      : loan.endDate
                        ? new Date(loan.endDate).toLocaleDateString('es-DO')
                        : 'Sin fecha'}
                  </dd>
                </div>
                <div className="flex flex-wrap justify-between gap-2 py-3">
                  <dt>Tasa a guardar</dt>
                  <dd className="font-bold">{interestRate || '—'}%</dd>
                </div>
                <div className="flex flex-wrap justify-between gap-2 py-3">
                  <dt>Frecuencia</dt>
                  <dd className="font-bold">{getLoanFrequencyLabel(paymentFrequency)}</dd>
                </div>
                {customPayment.trim() !== '' && Number(customPayment) > 0 && (
                  <div className="flex flex-wrap justify-between gap-2 py-3">
                    <dt>Cuota solicitada</dt>
                    <dd className="font-bold">{fmt(Number(customPayment))}</dd>
                  </div>
                )}
                <div className="flex flex-wrap justify-between gap-2 py-3">
                  <dt>Cartera</dt>
                  <dd className="font-bold">{selectedPortfolio?.name ?? 'Sin cartera'}</dd>
                </div>
                <div className="flex flex-wrap justify-between gap-2 py-3">
                  <dt>Mora</dt>
                  <dd className="font-bold">
                    {noLateFeePortfolio
                      ? 'Sin mora'
                      : lateFeeEnabled
                        ? lateFeeCalculation === 'PERCENTAGE'
                          ? `${lateFeeValue}%`
                          : fmt(Number(lateFeeValue))
                        : 'Desactivada'}
                  </dd>
                </div>
              </dl>
              <p className="mt-4 text-xs leading-relaxed text-white/80">
                {canEditFinancials
                  ? 'Los importes mostrados corresponden al calendario vigente. Al guardar cambios financieros se recalcularán las cuotas pendientes.'
                  : 'Los importes corresponden al calendario vigente y no pueden modificarse desde esta cuenta.'}
              </p>
            </section>
            <div className="flex flex-wrap items-center gap-3 rounded-panel bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5">
              <Link
                className="inline-flex min-h-11 items-center rounded-full border border-border-soft bg-card px-5 py-3 text-sm font-semibold text-text-secondary hover:bg-surface-subtle"
                href={`/prestamos/${loanId}`}
              >
                Cancelar
              </Link>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-action-primary px-6 py-3 text-sm font-semibold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                {saving ? 'Guardando...' : 'Guardar cambios'}
                <ShortcutBadge keys={['Mod', 'Enter']} tone="onPrimary" />
              </button>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}
