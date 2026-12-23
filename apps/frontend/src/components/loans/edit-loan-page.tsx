'use client';

import { invalidateAfterLoanMutation } from '@/lib/cache-invalidation';
import { toast } from '@/lib/toast';

import { PagePanelSkeleton } from '@/components/ui/polymet-skeleton';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronDown, FileText, Landmark, Loader2, Save, Settings2 } from 'lucide-react';
import { isNoLateFeePortfolio, type PaymentFrequency, type UpdateLoanDto } from '@inversiones/shared';
import { formatLoanCode } from '@/lib/codes';
import { getLoan, updateLoan, type LoanDetail } from '@/lib/api/loans';
import { getPortfolios, type PortfolioItem } from '@/lib/api/portfolios';
import { useAuth } from '@/lib/auth-context';
import { invalidateCachePrefix } from '@/lib/use-client-cache';
import { useShortcutAction } from '@/lib/use-keyboard-shortcuts';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import { fetchClientCache, readClientCache, writeClientCache } from '@/lib/client-cache';
import { formatDop } from '@/lib/currency';
import { getLoanFrequencyLabel, getMonthlyInterestRate } from '@/lib/loan-type';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { polymetInputClass, polymetTextareaClass } from '@/components/ui/polymet-form-primitives';
import { cn } from '@/lib/utils';
import { LoanLateFeeSection } from './loan-optional-sections';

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
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [loan, setLoan] = useState<LoanDetail | null>(() => readClientCache<LoanDetail>(`loan:${loanId}`)?.data ?? null);
  const edited = useRef(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loading, setLoading] = useState(() => !readClientCache(`loan:${loanId}`));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [notes, setNotes] = useState(loan?.notes ?? '');
  const [status, setStatus] = useState(loan?.status ?? 'ACTIVE');
  const [portfolioId, setPortfolioId] = useState(loan?.portfolio?.id ?? '');
  const [portfolios, setPortfolios] = useState<PortfolioItem[] | null>(() =>
    isAdmin ? readClientCache<PortfolioItem[]>('portfolios:with-loans')?.data ?? null : null,
  );
  const [portfolioError, setPortfolioError] = useState(false);
  const [portfolioAttempt, setPortfolioAttempt] = useState(0);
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
        if (edited.current) return;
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
      })
      .catch(() => { if (active) setError('No se pudo cargar el préstamo.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [loanId, loadAttempt]);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    const cached = readClientCache<PortfolioItem[]>('portfolios:with-loans');
    if (portfolioAttempt === 0 && cached && !cached.stale) {
      queueMicrotask(() => {
        if (active) setPortfolios(cached.data);
      });
      return () => {
        active = false;
      };
    }
    fetchClientCache('portfolios:with-loans', () => getPortfolios(), 60_000)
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
  }, [isAdmin, portfolioAttempt]);

  const handleSave = async () => {
    if (!loan) return;
    const hasPayments =
      loan.payments.length > 0 ||
      loan.schedule.some((row) => row.status === 'PAID' || row.status === 'PARTIAL');
    const lockedInstallments = loan.schedule.filter(
      (row) => row.status === 'PAID' || row.status === 'PARTIAL',
    ).length;
    const canEditFinancials = isAdmin && loan.status !== 'PAID';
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
      const apiMessage = (err as { response?: { data?: { message?: string | string[] } } })
        ?.response?.data?.message;
      setError(
        Array.isArray(apiMessage)
          ? apiMessage.join(' ')
          : apiMessage || 'Error al guardar los cambios.',
      );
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
            className="mt-4 mr-4 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-text-inverse shadow-action"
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
  const canEditFinancials = isAdmin && loan.status !== 'PAID';
  const canEditPrincipal = canEditFinancials && !hasPayments;
  const isIndefinite = loan.interestType === 'INDEFINITE';
  const minTerm = Math.max(1, lockedInstallments + 1);
  const currentInstallment = getCurrentInstallmentAmount(loan);
  const selectedPortfolio =
    portfolios?.find((p) => p.id === portfolioId) ??
    (portfolioId === loan.portfolio?.id ? loan.portfolio : null);
  const noLateFeePortfolio = isNoLateFeePortfolio(selectedPortfolio);
  const portfolioOptions: Array<{ id: string; name: string }> = portfolios
    ? loan.portfolio && !portfolios.some((p) => p.id === loan.portfolio?.id)
      ? [loan.portfolio, ...portfolios]
      : portfolios
    : loan.portfolio
      ? [loan.portfolio]
      : [];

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

              <div className="flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-full bg-primary-soft text-primary">
                  <Settings2 className="size-5" aria-hidden="true" />
                </span>
                <h2 className="text-[15px] font-bold text-text-primary">Condiciones financieras</h2>
              </div>
              <div
                onClickCapture={() => { edited.current = true; }}
                className="grid gap-4 sm:grid-cols-2"
              >
                <div className="sm:col-span-2">
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor="edit-loan-portfolio" className="text-sm font-semibold text-text-secondary">
                      Cartera asignada
                    </label>
                    {noLateFeePortfolio && (
                      <span className="rounded-full bg-violet-500/12 px-2.5 py-0.5 text-xs font-semibold text-violet-700 dark:text-violet-300">
                        Fecha fija · Sin mora
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <select
                      id="edit-loan-portfolio"
                      value={portfolioId}
                      disabled={!isAdmin}
                      onChange={(e) => setPortfolioId(e.target.value)}
                      className={cn(
                        polymetInputClass,
                        'appearance-none rounded-full pr-10',
                        !isAdmin && 'cursor-not-allowed disabled:text-text-secondary',
                      )}
                    >
                      <option value="">Sin cartera</option>
                      {portfolioOptions.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      aria-hidden="true"
                      className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-text-muted"
                    />
                  </div>
                  {isAdmin && portfolioError ? (
                    <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 text-xs text-state-danger">
                      <span>No se pudieron cargar todas las carteras disponibles.</span>
                      <button
                        type="button"
                        onClick={() => {
                          invalidateCachePrefix('portfolios:');
                          setPortfolioError(false);
                          setPortfolioAttempt((attempt) => attempt + 1);
                        }}
                        className="rounded-full bg-state-danger-bg px-3 py-1 font-semibold text-state-danger transition hover:opacity-90"
                      >
                        Reintentar
                      </button>
                    </div>
                  ) : !isAdmin ? (
                    <p className="mt-1.5 text-xs text-text-muted">
                      Solo un administrador puede cambiar la cartera asignada.
                    </p>
                  ) : isAdmin && portfolios === null ? (
                    <p role="status" className="mt-1.5 text-xs text-text-muted">
                      Cargando carteras…
                    </p>
                  ) : null}
                </div>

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

              <div onClickCapture={() => { edited.current = true; }}>
                <LoanLateFeeSection
                  portfolioReady={true}
                  noLateFeePortfolio={isNoLateFeePortfolio(selectedPortfolio)}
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
                {nextInstallment
                  ? fmt(
                      Math.max(
                        0,
                        Number(nextInstallment.amount) - Number(nextInstallment.paidAmount ?? 0),
                      ),
                    )
                  : 'Sin cuotas pendientes'}
              </p>
              <dl className="mt-5 divide-y divide-white/20 text-sm tabular-nums">
                <div className="flex flex-wrap justify-between gap-2 py-3">
                  <dt>Total intereses del contrato</dt>
                  <dd className="font-bold">
                    {fmt(Math.max(0, Number(loan.totalAmount) - Number(loan.principal)))}
                  </dd>
                </div>
                <div className="flex flex-wrap justify-between gap-2 py-3">
                  <dt>Total a pagar</dt>
                  <dd className="font-bold">{fmt(loan.totalAmount)}</dd>
                </div>
                <div className="flex flex-wrap justify-between gap-2 py-3">
                  <dt>Vencimiento</dt>
                  <dd className="font-bold">
                    {loan.interestType === 'INDEFINITE'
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
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-text-inverse shadow-action transition hover:bg-primary-hover disabled:opacity-50"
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
