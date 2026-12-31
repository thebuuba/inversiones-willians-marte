'use client';

import { invalidateAfterLoanMutation } from '@/lib/cache-invalidation';

import { PagePanelSkeleton, SkeletonBone, TableRowSkeleton } from '@/components/ui/polymet-skeleton';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  Banknote,
  Calculator,
  CalendarDays,
  Check,
  ChevronDown,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { todayInOffice } from '@/components/cash/cash-utils';
import { getLoanProducts, type LoanProductItem } from '@/lib/api/loan-products';
import { createLoan, getPayoffQuote } from '@/lib/api/loans';
import { approveRequest } from '@/lib/api/requests';
import { sanitizeInitialLoanAmount } from '@/components/requests/request-to-loan.helpers';
import { getClient, getClients, getClientBasic } from '@/lib/api/clients';
import { getInvestors } from '@/lib/api/investors';
import type { PortfolioItem } from '@/lib/api/portfolios';
import { getDrMarketRates, type DrMarketRates } from '@/lib/api/settings';
import { usePermissions } from '@/lib/use-permissions';
import { fetchClientCache, invalidateClientCache, readClientCache } from '@/lib/client-cache';
import { useClientCache } from '@/lib/use-client-cache';
import { useShortcutAction } from '@/lib/use-keyboard-shortcuts';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import { LoanIntelligenceCard } from '@/components/intelligence/financial-advisor-cards';
import { ClientCreditIntelligenceCard } from '@/components/intelligence/client-credit-intelligence-card';
import {
  analyzeNewLoanOffer,
  computeClientPunctualityScore,
  computeFundingCostSnapshot,
} from '@/lib/financial-intelligence';
import { formatDop } from '@/lib/currency';
import { formatShortDate } from '@/lib/date-format';
import {
  buildLoanQuickSuggestions,
  buildSeasonalPortfolioPlan,
  calculateShortFirstPeriodInterest,
  canCalculateLoan,
  computeSchedule,
  countRemainingInstallments,
  formatCreateLoanError,
  formatSolvedInterestRate,
  getInstallmentIsoDate,
  getLoanSummaryTotals,
  getNextPaymentIsoDate,
  getPeriodicInterestRate,
  getPreviousPaymentIsoDate,
  normalizeLoanTerm,
  parseNumber,
  parseStrictNumber,
  resolveMatchingLoanProduct,
  solveMonthlyRateFromCustomPayment,
  solveRate,
  type AmortizationType,
  type LoanTermUnit,
} from './new-loan-form.helpers';
import { CarterasCard } from './carteras-card';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import {
  PolymetFormHeader,
  PolymetPillGroup,
  polymetInputClass,
  polymetTextareaClass,
} from '@/components/ui/polymet-form-primitives';
import {
  COLLATERAL_TYPE_LABELS,
  getPortfolioPolicy,
  isNoLateFeePortfolio,
} from '@inversiones/shared';
import type {
  Client,
  CollateralType,
  CreateLoanCollateralDto,
  LoanOperationType,
  LoanPayoffQuote,
  LoanReceipt,
  LoanSummary,
} from '@inversiones/shared';
import { LoanDisbursementReceiptModal } from './loan-disbursement-receipt-modal';
import { LoanAmortizationCard } from './loan-amortization-card';
import { LoanHistoricalSection, LoanLateFeeSection } from './loan-optional-sections';

function getDefaultFirstPaymentDate(
  frequency: 'MONTHLY' | 'FORTNIGHTLY' | 'WEEKLY' = 'MONTHLY',
): string {
  return getNextPaymentIsoDate(todayInOffice(), frequency);
}

function formatCurrency(value: number): string {
  return formatDop(value);
}

function formatNumberInput(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (!digits) return '';
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function TextInput({
  label,
  value,
  onChange,
  prefix,
  suffix,
  className = '',
  readOnly = false,
  error,
  hint,
}: {
  label: string;
  value: string;
  onChange?: (value: string) => void;
  prefix?: string;
  suffix?: string;
  className?: string;
  readOnly?: boolean;
  error?: string;
  hint?: string;
}) {
  return (
    <label className={`block ${className}`}>
      {label && <span className="mb-1.5 block text-xs font-bold text-text-secondary">{label}</span>}
      <div
        className={`flex items-center rounded-xl border bg-surface-subtle px-4 py-3 text-sm font-semibold text-text-primary transition focus-within:ring-4 focus-within:ring-primary/15 ${
          error
            ? 'border-state-danger focus-within:border-state-danger focus-within:ring-state-danger-bg'
            : 'border-transparent focus-within:border-primary'
        }`}
      >
        {prefix && <span className="mr-2 shrink-0 text-xs text-text-secondary">{prefix}</span>}
        <input
          className="h-full min-w-0 flex-1 bg-transparent outline-none"
          onChange={onChange ? (event) => onChange(event.target.value) : undefined}
          value={value}
          readOnly={readOnly}
          aria-invalid={!!error}
        />
        {suffix && <span className="ml-2 shrink-0 text-xs text-text-secondary">{suffix}</span>}
      </div>
      {error ? (
        <span className="mt-1 block text-xs font-medium text-state-danger">{error}</span>
      ) : hint ? (
        <span className="mt-1 block text-xs font-medium text-text-muted">{hint}</span>
      ) : null}
    </label>
  );
}

function ClientSearchCard({
  selectedClient,
  onSelectClient,
}: {
  selectedClient: Client | null;
  onSelectClient: (client: Client) => void;
}) {
  const [changingClient, setChangingClient] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Client[]>([]);
  const [searchError, setSearchError] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchAttempt, setSearchAttempt] = useState(0);
  const showSearch = !selectedClient || changingClient;

  useEffect(() => {
    if (!showSearch || query.length < 2) return;
    let active = true;
    const timer = setTimeout(() => {
      setSearching(true);
      setSearchError(false);
      getClients(query)
        .then((r) => {
          if (active) setResults(r.data);
        })
        .catch(() => {
          if (active) {
            setResults([]);
            setSearchError(true);
          }
        })
        .finally(() => {
          if (active) setSearching(false);
        });
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, showSearch, searchAttempt]);

  function handleSelect(client: Client) {
    onSelectClient(client);
    setChangingClient(false);
    setQuery('');
    setResults([]);
  }

  return (
    <section
      aria-label="Cliente"
      className="flex h-full min-w-0 flex-col justify-center gap-3 rounded-panel bg-card p-4 shadow-card dark:ring-1 dark:ring-white/5"
    >
      {selectedClient && !showSearch ? (
        <div className="flex min-w-0 items-center gap-3">
          <h2 className="sr-only">Cliente</h2>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-violet-500/12 text-sm font-extrabold text-violet-700 dark:text-violet-300">
            {selectedClient.firstName.charAt(0)}
            {selectedClient.lastName.charAt(0)}
          </span>
          <div className="min-w-0 flex-1">
            <p
              className="truncate text-sm font-bold text-text-primary"
              title={`${selectedClient.firstName} ${selectedClient.lastName}`}
            >
              {selectedClient.firstName} {selectedClient.lastName}
            </p>
            <p className="mt-0.5 break-words text-xs text-text-secondary tabular-nums">
              {selectedClient.identification ?? 'Sin cédula'} ·{' '}
              {selectedClient.phone ?? 'Sin teléfono'}
            </p>
          </div>
          <button
            className="shrink-0 rounded-full bg-primary-soft px-3 py-1.5 text-xs font-bold text-primary transition hover:bg-primary/15 focus-visible:outline-2 focus-visible:outline-primary"
            onClick={() => setChangingClient(true)}
            type="button"
          >
            Cambiar
          </button>
        </div>
      ) : (
        <div className="flex min-w-0 items-center gap-3">
          <header className="shrink-0">
            <span className="flex size-10 items-center justify-center rounded-full bg-primary-soft text-primary">
              <UserRound className="size-4" aria-hidden="true" />
            </span>
            <h2 className="sr-only">Cliente</h2>
          </header>
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 size-3.5 -translate-y-1/2 text-text-secondary"
              aria-hidden="true"
            />
            <input
              autoFocus
              className={`${polymetInputClass} pl-9`}
              aria-label="Buscar cliente por nombre, cédula o teléfono"
              aria-describedby="client-search-hint"
              placeholder="Buscar nombre, cédula o teléfono…"
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setResults([]);
                setSearchError(false);
                setSearching(e.target.value.length >= 2);
              }}
            />
            {query.length >= 2 && (
              <div className="absolute inset-x-0 top-full z-20 mt-2 max-h-[200px] space-y-1 overflow-y-auto rounded-2xl border border-border-soft bg-card p-2 shadow-modal">
                {searching && (
                  <div
                    aria-label="Buscando clientes"
                    role="status"
                    aria-busy="true"
                  >
                    <SkeletonBone className="h-10 w-full rounded-xl" />
                  </div>
                )}
                {searchError && (
                  <p role="alert" className="text-sm text-state-danger">
                    No se pudieron cargar los clientes.{' '}
                    <button
                      type="button"
                      className="underline"
                      onClick={() => setSearchAttempt((value) => value + 1)}
                    >
                      Reintentar
                    </button>
                  </p>
                )}
                {!searching && !searchError && query.length >= 2 && !results.length && (
                  <p className="text-sm text-text-secondary">
                    Sin coincidencias. Prueba otro nombre o cédula.
                  </p>
                )}

                {results.length > 0 && (
                  <div className="space-y-1">
                    {results.map((c) => (
                      <button
                        key={c.id}
                        className="w-full rounded-xl bg-surface-subtle p-3 text-left text-xs transition hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-primary"
                        onClick={() => handleSelect(c)}
                        type="button"
                      >
                        <p className="font-bold text-text-primary">
                          {c.firstName} {c.lastName}
                        </p>
                        <p className="mt-0.5 text-text-secondary tabular-nums">
                          {c.identification ?? '—'} · {c.phone ?? '—'}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          {selectedClient && (
            <button
              className="shrink-0 rounded-full bg-primary-soft px-3 py-1.5 text-xs font-bold text-primary transition hover:bg-primary/15 focus-visible:outline-2 focus-visible:outline-primary"
              onClick={() => setChangingClient(false)}
              type="button"
            >
              Cancelar
            </button>
          )}
          <p id="client-search-hint" className="sr-only">
            Escribe al menos dos caracteres para buscar.
          </p>
        </div>
      )}
    </section>
  );
}

type ReplacementType = Exclude<LoanOperationType, 'NORMAL'>;

function ReplacementOptions({
  selectedClient,
  selectedType,
  selectedCount,
  onApply,
  children,
}: {
  selectedClient: Client | null;
  selectedType: ReplacementType | null;
  selectedCount: number;
  onApply: (type: ReplacementType, loanIds: string[], total: number) => void;
  children: ReactNode;
}) {
  const [openType, setOpenType] = useState<ReplacementType | null>(null);
  const [loans, setLoans] = useState<LoanSummary[]>([]);
  const [quotes, setQuotes] = useState<Record<string, LoanPayoffQuote>>({});
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    if (!openType) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpenType(null);
        setSelectedIds([]);
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [openType]);

  useEffect(() => {
    if (!openType || !selectedClient) return;
    let active = true;
    const payoffDate = new Date().toLocaleDateString('en-CA', {
      timeZone: 'America/Santo_Domingo',
    });
    getClient(selectedClient.id)
      .then(async (client) => {
        const activeLoans = client.loans.filter((loan) =>
          ['ACTIVE', 'OVERDUE'].includes(loan.status),
        );
        const loanQuotes = await Promise.all(
          activeLoans.map(
            async (loan) => [loan.id, await getPayoffQuote(loan.id, payoffDate)] as const,
          ),
        );
        if (!active) return;
        setLoans(activeLoans);
        setQuotes(Object.fromEntries(loanQuotes));
      })
      .catch(() => {
        if (active) setError('No se pudieron cargar los préstamos activos.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [openType, selectedClient, loadAttempt]);

  function close() {
    setOpenType(null);
    setSelectedIds([]);
  }

  function open(type: ReplacementType) {
    setLoans([]);
    setQuotes({});
    setSelectedIds([]);
    setError('');
    setLoading(true);
    setOpenType(type);
    setLoadAttempt((value) => value + 1);
  }

  const selectedTotal = selectedIds.reduce((total, id) => total + (quotes[id]?.totalToPay ?? 0), 0);

  const options = [
    {
      type: 'REENGAGEMENT' as const,
      label: 'Reenganche',
      icon: RotateCcw,
    },
    {
      type: 'REFINANCE' as const,
      label: 'Refinanciar',
      icon: RefreshCw,
    },
  ];

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        {children}
        {selectedClient && (
          <div className="flex flex-wrap gap-2">
            {options.map((option) => {
              const Icon = option.icon;
              const active = openType ? openType === option.type : selectedType === option.type;
              return (
                <button
                  key={option.type}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold transition focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-40 ${active ? 'bg-action-primary text-action-foreground shadow-action' : 'bg-surface-subtle text-text-secondary hover:bg-primary-soft hover:text-primary'}`}
                  aria-pressed={active}
                  aria-expanded={openType === option.type}
                  aria-controls="replacement-loan-selection"
                  disabled={!selectedClient}
                  onClick={() => (openType === option.type ? close() : open(option.type))}
                  type="button"
                >
                  <Icon className="size-3.5" aria-hidden="true" />
                  <span>
                    {option.label}
                    {selectedType === option.type && (
                      <span className="ml-1 tabular-nums">({selectedCount})</span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </header>

      {openType && selectedClient && (
        <section
          id="replacement-loan-selection"
          aria-label={`Seleccionar préstamos para ${openType === 'REENGAGEMENT' ? 'reenganche' : 'refinanciamiento'}`}
          className="rounded-2xl bg-surface-subtle p-4"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold">
              {openType === 'REENGAGEMENT'
                ? 'Préstamos para reenganche'
                : 'Préstamos para refinanciar'}
            </h3>
            <button
              type="button"
              onClick={close}
              className="rounded-full px-3 py-1.5 text-xs font-bold text-primary focus-visible:outline-2 focus-visible:outline-primary"
            >
              Cancelar
            </button>
          </div>
          <div className="space-y-4" aria-live="polite">
            {loading ? (
              <div role="status" className="space-y-3">
                <span className="sr-only">Cargando préstamos activos...</span>
                <TableRowSkeleton rows={2} />
              </div>
            ) : error ? (
              <p
                role="alert"
                className="rounded-control-comfortable bg-state-danger-bg p-4 text-sm font-medium text-state-danger"
              >
                {error}{' '}
                <button
                  type="button"
                  onClick={() => open(openType)}
                  className="rounded-full font-bold underline focus-visible:outline-2 focus-visible:outline-primary"
                >
                  Reintentar
                </button>
              </p>
            ) : loans.length === 0 ? (
              <p className="rounded-control-comfortable bg-surface-subtle p-5 text-center text-sm font-medium text-text-secondary">
                Este cliente no tiene préstamos activos.
              </p>
            ) : (
              <>
                <div className="flex items-center gap-3 rounded-control-comfortable bg-primary-soft p-4 text-sm font-bold text-primary-accent">
                  <Banknote className="h-5 w-5 text-primary-accent" />
                  Este cliente cuenta con {loans.length} préstamo(s) activo(s)
                </div>
                {loans.map((loan) => {
                  const quote = quotes[loan.id];
                  const checked = selectedIds.includes(loan.id);
                  const remainingInstallments = loan.schedule
                    ? countRemainingInstallments(loan.schedule)
                    : loan.term;
                  return (
                    <label
                      key={loan.id}
                      className={`grid cursor-pointer grid-cols-2 items-center gap-3 rounded-2xl border p-4 text-sm transition sm:grid-cols-[auto_repeat(5,minmax(0,1fr))] ${checked ? 'border-primary bg-primary-soft ring-2 ring-primary-soft' : 'border-transparent bg-surface-subtle hover:bg-primary-soft'}`}
                    >
                      <input
                        checked={checked}
                        className="h-5 w-5 accent-action-primary"
                        onChange={() =>
                          setSelectedIds((ids) =>
                            checked ? ids.filter((id) => id !== loan.id) : [...ids, loan.id],
                          )
                        }
                        type="checkbox"
                      />
                      <span>
                        <small className="block font-bold uppercase text-text-muted">
                          Préstamo
                        </small>
                        <strong className="text-text-primary">#{loan.loanNumber}</strong>
                      </span>
                      <span>
                        <small className="block font-bold uppercase text-text-muted">Inicio</small>
                        <strong className="text-text-primary">
                          {new Date(loan.startDate).toLocaleDateString('es-DO')}
                        </strong>
                      </span>
                      <span>
                        <small className="block font-bold uppercase text-text-muted">
                          Total a saldar
                        </small>
                        <strong className="text-text-primary">
                          {quote ? formatCurrency(quote.totalToPay) : '...'}
                        </strong>
                      </span>
                      <span>
                        <small className="block font-bold uppercase text-text-muted">
                          Capital restante
                        </small>
                        <strong className="text-text-primary">
                          {quote ? formatCurrency(quote.capitalOutstanding) : '...'}
                        </strong>
                      </span>
                      <span>
                        <small className="block font-bold uppercase text-text-muted">
                          {loan.interestType === 'INDEFINITE' ? 'Modalidad' : 'Cuotas restantes'}
                        </small>
                        <strong className="text-text-primary">
                          {loan.interestType === 'INDEFINITE'
                            ? 'Indefinido'
                            : `${remainingInstallments}/${loan.term}`}
                        </strong>
                      </span>
                    </label>
                  );
                })}
              </>
            )}
          </div>

          <footer className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-border-soft pt-4">
            <p className="text-sm font-bold text-text-primary">
              Total a saldar: {formatCurrency(selectedTotal)}
            </p>
            <button
              className="h-11 rounded-full bg-action-primary px-5 text-sm font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:opacity-40"
              disabled={selectedIds.length === 0}
              onClick={() => {
                onApply(openType, selectedIds, selectedTotal);
                close();
              }}
              type="button"
            >
              Aplicar {openType === 'REENGAGEMENT' ? 'reenganche' : 'refinanciamiento'}
            </button>
          </footer>
        </section>
      )}
    </>
  );
}

const amortizationOptions: { label: string; value: AmortizationType }[] = [
  { label: 'Interés simple', value: 'SIMPLE' },
  { label: 'Plazo indefinido', value: 'INDEFINITE' },
  { label: 'Sin interés', value: 'NO_INTEREST' },
];

const freqOptions: { label: string; value: 'MONTHLY' | 'FORTNIGHTLY' | 'WEEKLY' }[] = [
  { label: 'Mensual', value: 'MONTHLY' },
  { label: 'Quincenal', value: 'FORTNIGHTLY' },
  { label: 'Semanal', value: 'WEEKLY' },
];

const collateralTypeOptions = (
  Object.entries(COLLATERAL_TYPE_LABELS) as Array<[CollateralType, string]>
).map(([value, label]) => ({ value, label }));

function getTermUnitForFrequency(frequency: 'MONTHLY' | 'FORTNIGHTLY' | 'WEEKLY'): LoanTermUnit {
  if (frequency === 'WEEKLY') return 'weeks';
  if (frequency === 'FORTNIGHTLY') return 'fortnights';
  return 'months';
}

function toApiPaymentFrequency(frequency: 'MONTHLY' | 'FORTNIGHTLY' | 'WEEKLY') {
  return frequency === 'FORTNIGHTLY' ? 'BIWEEKLY' : frequency;
}

function MainInfoCard({
  header,
  replacementSummary,
  intelligence,
  quickSuggestions,
  amount,
  onAmountChange,
  amountReadOnly,
  customInterestRate,
  onCustomInterestRateChange,
  term,
  onTermChange,
  amortizationType,
  onAmortizationTypeChange,
  paymentFrequency,
  onPaymentFrequencyChange,
  firstPaymentDate,
  onFirstPaymentDateChange,
  customPayment,
  onCustomPaymentChange,
  purpose,
  onPurposeChange,
  errors,
  prorateToggle,
  children,
}: {
  header: ReactNode;
  replacementSummary?: ReactNode;
  intelligence: ReactNode;
  quickSuggestions?: ReactNode;
  amount: string;
  onAmountChange: (v: string) => void;
  amountReadOnly?: boolean;
  customInterestRate: string;
  onCustomInterestRateChange: (v: string) => void;
  term: string;
  onTermChange: (v: string) => void;
  amortizationType: AmortizationType;
  onAmortizationTypeChange: (v: AmortizationType) => void;
  paymentFrequency: 'MONTHLY' | 'FORTNIGHTLY' | 'WEEKLY';
  onPaymentFrequencyChange: (v: 'MONTHLY' | 'FORTNIGHTLY' | 'WEEKLY') => void;
  firstPaymentDate: string;
  onFirstPaymentDateChange: (v: string) => void;
  customPayment: string;
  onCustomPaymentChange: (v: string) => void;
  purpose: string;
  onPurposeChange: (v: string) => void;
  errors?: Record<string, string>;
  prorateToggle?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-5 rounded-panel bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5">
      {header}
      {replacementSummary}
      <div className="space-y-5">
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(240px,310px)]">
          <div className="space-y-4">
            <div className="space-y-2">
              <p className="text-xs font-bold text-text-secondary">Amortización</p>
              <PolymetPillGroup
                ariaLabel="Amortización"
                options={amortizationOptions}
                value={amortizationType}
                onChange={(value) => onAmortizationTypeChange(value as AmortizationType)}
              />
              {errors?.amortizationType && (
                <p className="text-xs text-state-danger">{errors.amortizationType}</p>
              )}
            </div>
            <div className="space-y-2">
              <p className="text-xs font-bold text-text-secondary">Frecuencia</p>
              <PolymetPillGroup
                ariaLabel="Frecuencia de pago"
                options={freqOptions}
                value={paymentFrequency}
                onChange={(value) => onPaymentFrequencyChange(value as typeof paymentFrequency)}
              />
              {errors?.paymentFrequency && (
                <p className="text-xs text-state-danger">{errors.paymentFrequency}</p>
              )}
            </div>
          </div>
          <div className="min-w-0 lg:w-full">{intelligence}</div>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <TextInput
            label="Monto a prestar (RD$)"
            value={formatNumberInput(amount)}
            onChange={(v) => onAmountChange(v.replace(/,/g, ''))}
            prefix="RD$"
            error={errors?.amount}
            readOnly={amountReadOnly}
          />
          <TextInput
            label="Porcentaje de interés (%)"
            value={customInterestRate}
            onChange={onCustomInterestRateChange}
            suffix="%"
            error={errors?.interestRate}
          />
          {amortizationType !== 'INDEFINITE' && (
            <TextInput
              label="Cantidad de cuotas"
              onChange={onTermChange}
              value={term}
              error={errors?.term}
            />
          )}
          <div className="block">
            <label
              htmlFor="loan-first-payment-date"
              className="mb-1.5 block text-xs font-bold text-text-secondary"
            >
              Primera cuota
            </label>
            <DatePickerInput
              id="loan-first-payment-date"
              value={firstPaymentDate}
              onChange={onFirstPaymentDateChange}
              invalid={!!errors?.firstPaymentDate}
              className={`${polymetInputClass} tabular-nums`}
            />
            {errors?.firstPaymentDate && (
              <span className="mt-1 block text-xs font-medium text-state-danger">
                {errors.firstPaymentDate}
              </span>
            )}
          </div>
          <TextInput
            label="Monto de cuota (opcional)"
            value={formatNumberInput(customPayment)}
            onChange={(v) => onCustomPaymentChange(v.replace(/,/g, ''))}
            prefix="RD$"
            error={errors?.customPayment}
            hint={
              amortizationType === 'SIMPLE' &&
              parseNumber(amount) > 0 &&
              parseNumber(term) > 0 &&
              parseNumber(customPayment) > 0 &&
              parseNumber(customPayment) * parseNumber(term) < parseNumber(amount)
                ? `Mínimo para ${term} cuotas: ${formatCurrency(Math.ceil(parseNumber(amount) / parseNumber(term) / 100) * 100)}`
                : undefined
            }
          />
          {quickSuggestions && (
            <div
              className={`flex flex-col justify-end${amortizationType === 'INDEFINITE' ? ' md:col-span-2' : ''}`}
            >
              {quickSuggestions}
            </div>
          )}
        </div>
        {prorateToggle}
        <label className="block">
          <span className="mb-1.5 block text-xs font-bold text-text-secondary">
            Descripción / propósito
          </span>
          <textarea
            className={polymetTextareaClass}
            placeholder="Ej. Capital de trabajo para negocio familiar..."
            value={purpose}
            onChange={(e) => onPurposeChange(e.target.value)}
          />
        </label>
      </div>
      {children}
    </section>
  );
}

function NewLoanStepTwo({
  historicalLoan,
  onHistoricalLoanChange,
  loanStartDate,
  onLoanStartDateChange,
  amount,
  term,
  onAmountChange,
  onTermChange,
  selectedClient,
  onSelectClient,
  paymentFrequency,
  onPaymentFrequencyChange,
  purpose,
  onPurposeChange,
  customInterestRate,
  onCustomInterestRateChange,
  customPayment,
  onCustomPaymentChange,
  amortizationType,
  onAmortizationTypeChange,
  firstPaymentDate,
  onFirstPaymentDateChange,
  prorateFirstPeriodInterest,
  onProrateFirstPeriodInterestChange,
  selectedPortfolioId,
  selectedPortfolio,
  onSelectPortfolio,
  productAvailable,
  saving,
  onSave,
  operationType,
  sourceLoanIds,
  settlementTotal,
  onApplyReplacement,
  paidInstallments,
  onPaidInstallmentsChange,
  paidLateFee,
  onPaidLateFeeChange,
  lateFeeEnabled,
  onLateFeeEnabledChange,
  lateFeeMode,
  onLateFeeModeChange,
  lateFeeCalculation,
  onLateFeeCalculationChange,
  lateFeeValue,
  onLateFeeValueChange,
  lateFeeGraceDays,
  onLateFeeGraceDaysChange,
  generateReceipt,
  onGenerateReceiptChange,
  isAdmin,
  overrideCreditLimit,
  onOverrideCreditLimitChange,
  closingFeeMode,
  onClosingFeeModeChange,
  closingFeeInput,
  onClosingFeeInputChange,
  skipNonWorkingDays,
  onSkipNonWorkingDaysChange,
  guarantorName,
  onGuarantorNameChange,
  guarantorIdentification,
  onGuarantorIdentificationChange,
  guarantorPhone,
  onGuarantorPhoneChange,
  guarantorRelation,
  onGuarantorRelationChange,
  collateralType,
  onCollateralTypeChange,
  collateralDescription,
  onCollateralDescriptionChange,
  collateralIdentifier,
  onCollateralIdentifierChange,
  collateralEstimatedValue,
  onCollateralEstimatedValueChange,
  collateralNotes,
  onCollateralNotesChange,
}: {
  historicalLoan: boolean;
  onHistoricalLoanChange: (value: boolean) => void;
  loanStartDate: string;
  onLoanStartDateChange: (value: string) => void;
  amount: string;
  term: string;
  onAmountChange: (value: string) => void;
  onTermChange: (value: string) => void;
  selectedClient: Client | null;
  onSelectClient: (client: Client) => void;
  paymentFrequency: 'MONTHLY' | 'FORTNIGHTLY' | 'WEEKLY';
  onPaymentFrequencyChange: (v: 'MONTHLY' | 'FORTNIGHTLY' | 'WEEKLY') => void;
  purpose: string;
  onPurposeChange: (v: string) => void;
  customInterestRate: string;
  onCustomInterestRateChange: (v: string) => void;
  customPayment: string;
  onCustomPaymentChange: (v: string) => void;
  amortizationType: AmortizationType;
  onAmortizationTypeChange: (v: AmortizationType) => void;
  firstPaymentDate: string;
  onFirstPaymentDateChange: (v: string) => void;
  prorateFirstPeriodInterest: boolean;
  onProrateFirstPeriodInterestChange: (value: boolean) => void;
  selectedPortfolioId: string | null;
  selectedPortfolio: PortfolioItem | null;
  onSelectPortfolio: (id: string | null, portfolio?: PortfolioItem | null) => void;
  productAvailable: boolean;
  saving: boolean;
  onSave: (options?: { prorateFirstPeriodInterest?: boolean }) => void;
  operationType: ReplacementType | null;
  sourceLoanIds: string[];
  settlementTotal: number;
  onApplyReplacement: (type: ReplacementType, loanIds: string[], total: number) => void;
  paidInstallments: string;
  onPaidInstallmentsChange: (value: string) => void;
  paidLateFee: string;
  onPaidLateFeeChange: (value: string) => void;
  lateFeeEnabled: boolean;
  onLateFeeEnabledChange: (value: boolean) => void;
  lateFeeMode: 'PER_INSTALLMENT' | 'DAILY';
  onLateFeeModeChange: (value: 'PER_INSTALLMENT' | 'DAILY') => void;
  lateFeeCalculation: 'PERCENTAGE' | 'AMOUNT';
  onLateFeeCalculationChange: (value: 'PERCENTAGE' | 'AMOUNT') => void;
  lateFeeValue: string;
  onLateFeeValueChange: (value: string) => void;
  lateFeeGraceDays: string;
  onLateFeeGraceDaysChange: (value: string) => void;
  generateReceipt: boolean;
  onGenerateReceiptChange: (value: boolean) => void;
  isAdmin: boolean;
  overrideCreditLimit: boolean;
  onOverrideCreditLimitChange: (value: boolean) => void;
  closingFeeMode: 'AMOUNT' | 'RATE';
  onClosingFeeModeChange: (value: 'AMOUNT' | 'RATE') => void;
  closingFeeInput: string;
  onClosingFeeInputChange: (value: string) => void;
  skipNonWorkingDays: boolean;
  onSkipNonWorkingDaysChange: (value: boolean) => void;
  guarantorName: string;
  onGuarantorNameChange: (value: string) => void;
  guarantorIdentification: string;
  onGuarantorIdentificationChange: (value: string) => void;
  guarantorPhone: string;
  onGuarantorPhoneChange: (value: string) => void;
  guarantorRelation: string;
  onGuarantorRelationChange: (value: string) => void;
  collateralType: CollateralType;
  onCollateralTypeChange: (value: CollateralType) => void;
  collateralDescription: string;
  onCollateralDescriptionChange: (value: string) => void;
  collateralIdentifier: string;
  onCollateralIdentifierChange: (value: string) => void;
  collateralEstimatedValue: string;
  onCollateralEstimatedValueChange: (value: string) => void;
  collateralNotes: string;
  onCollateralNotesChange: (value: string) => void;
}) {
  const rate = customInterestRate || '0';
  const rawRate = parseStrictNumber(rate) ?? 0;
  const customPaymentVal = parseNumber(customPayment);
  const termUnit = getTermUnitForFrequency(paymentFrequency);

  const [showSchedule, setShowSchedule] = useState(false);
  const [guarantorOpen, setGuarantorOpen] = useState(false);
  const noLateFeePortfolio = isNoLateFeePortfolio(selectedPortfolio);
  const [errors, setErrors] = useState<Record<string, string>>({});

  function clearDateErrors(
    keys: ReadonlyArray<'loanStartDate' | 'firstPaymentDate' | 'paidInstallments'>,
  ) {
    setErrors((current) => {
      if (!keys.some((key) => current[key])) return current;
      const next = { ...current };
      for (const key of keys) {
        delete next[key];
      }
      return next;
    });
  }
  const { can } = usePermissions();
  const canViewInvestors = can('investors.view');
  const funding = useClientCache(
    canViewInvestors ? 'investors' : 'investors-disabled',
    canViewInvestors ? getInvestors : async () => [],
    60_000,
  );
  const [marketRates, setMarketRates] = useState<DrMarketRates | null>(
    () => readClientCache<DrMarketRates>('dr-market-rates')?.data ?? null,
  );
  useEffect(() => {
    const cached = readClientCache<DrMarketRates>('dr-market-rates');
    if (cached && !cached.stale) return;

    let active = true;
    fetchClientCache('dr-market-rates', () => getDrMarketRates(), 6 * 60 * 60 * 1000)
      .then((rates) => {
        if (active) setMarketRates(rates);
      })
      .catch(() => {
        // Keep cached rates or the explicit reference context when unavailable.
      });
    return () => {
      active = false;
    };
  }, []);
  const clientProfile = useClientCache(
    selectedClient ? `client:${selectedClient.id}` : 'loan-advisor:no-client',
    () => (selectedClient ? getClient(selectedClient.id) : Promise.resolve(null)),
    60_000,
  );
  const fundingSnapshot = useMemo(
    () => (funding.data ? computeFundingCostSnapshot(funding.data) : null),
    [funding.data],
  );
  const loanAdvice = useMemo(
    () =>
      analyzeNewLoanOffer({
        principal: parseStrictNumber(amount) ?? 0,
        monthlyRate: parseStrictNumber(customInterestRate) ?? 0,
        term: parseStrictNumber(term) ?? 0,
        paymentFrequency,
        amortizationType,
        fundingCostMonthlyPct: fundingSnapshot?.effectiveMonthlyCostPct,
        marketRates,
        clientPunctualityScore: computeClientPunctualityScore(clientProfile.data?.loans),
        clientMonthlyIncome: clientProfile.data?.monthlyIncome,
        clientActiveLoansCount: clientProfile.data?.loans.filter((loan) =>
          ['ACTIVE', 'OVERDUE'].includes(loan.status),
        ).length,
      }),
    [
      amount,
      customInterestRate,
      term,
      paymentFrequency,
      amortizationType,
      fundingSnapshot,
      marketRates,
      clientProfile.data,
    ],
  );

  const quickSuggestions = useMemo(
    () =>
      buildLoanQuickSuggestions({
        principal: parseNumber(amount),
        amortizationType,
        paymentFrequency,
        recommendedRate: loanAdvice?.recommendedRate,
      }),
    [amount, amortizationType, paymentFrequency, loanAdvice?.recommendedRate],
  );

  const effectiveLoanStartDate = historicalLoan ? loanStartDate : todayInOffice();
  const portfolioPolicy = useMemo(
    () => getPortfolioPolicy(selectedPortfolio),
    [selectedPortfolio],
  );
  const seasonalPlan = useMemo(
    () =>
      portfolioPolicy.kind === 'REGALIA' || portfolioPolicy.kind === 'SUELDO_14'
        ? buildSeasonalPortfolioPlan({
            kind: portfolioPolicy.kind,
            startDate: effectiveLoanStartDate,
            firstPaymentDate,
            paymentFrequency,
          })
        : null,
    [portfolioPolicy.kind, effectiveLoanStartDate, firstPaymentDate, paymentFrequency],
  );
  const shortFirstPeriod = useMemo(
    () =>
      calculateShortFirstPeriodInterest({
        principal: parseStrictNumber(amount) ?? 0,
        monthlyRate: rawRate,
        paymentFrequency,
        startDate: effectiveLoanStartDate,
        firstPaymentDate,
        amortizationType,
      }),
    [
      amount,
      rawRate,
      paymentFrequency,
      effectiveLoanStartDate,
      firstPaymentDate,
      amortizationType,
    ],
  );
  const applyShortFirstPeriod = shortFirstPeriod.eligible && prorateFirstPeriodInterest;

  function validate(): boolean {
    const newErrors: Record<string, string> = {};
    const parsedAmount = parseStrictNumber(amount);
    if (!parsedAmount || parsedAmount <= 0) newErrors.amount = 'Ingresa un monto válido';
    if (operationType === 'REENGAGEMENT' && (parsedAmount ?? 0) <= settlementTotal) {
      newErrors.amount = 'El monto debe superar las deudas a saldar';
    }

    const parsedRate = parseStrictNumber(customInterestRate);
    const parsedCustomPayment = parseStrictNumber(customPayment);
    if (
      amortizationType !== 'NO_INTEREST' &&
      (parsedRate === null || parsedRate < 0) &&
      (!parsedCustomPayment || parsedCustomPayment <= 0)
    ) {
      newErrors.interestRate = 'Ingresa un interés o monto de cuota';
    }

    if (amortizationType !== 'INDEFINITE') {
      const parsedTerm = normalizeLoanTerm(term, termUnit);
      if (!parsedTerm || parsedTerm <= 0) newErrors.term = 'Ingresa un plazo válido';
    }

    if (!amortizationType) newErrors.amortizationType = 'Selecciona un tipo de amortización';

    if (!paymentFrequency) newErrors.paymentFrequency = 'Selecciona una frecuencia';

    const dateValid =
      /^\d{4}-\d{2}-\d{2}$/.test(firstPaymentDate) &&
      !Number.isNaN(new Date(`${firstPaymentDate}T00:00:00Z`).getTime());
    if (!dateValid) newErrors.firstPaymentDate = 'Selecciona una fecha válida';
    if (
      historicalLoan &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(loanStartDate) ||
        Number.isNaN(new Date(`${loanStartDate}T00:00:00Z`).getTime()))
    ) {
      newErrors.loanStartDate = 'Selecciona una fecha válida';
    } else if (historicalLoan && loanStartDate > firstPaymentDate) {
      newErrors.loanStartDate = 'La entrega debe ser anterior a la primera cuota';
    }
    const paidCount = Number(paidInstallments || 0);
    if (!Number.isInteger(paidCount) || paidCount < 0 || paidCount > summary.months) {
      newErrors.paidInstallments = `Debe ser un número entre 0 y ${summary.months}`;
    }
    if (parseNumber(paidLateFee) > 0 && paidCount === 0) {
      newErrors.paidInstallments = 'Indica al menos una cuota cobrada';
    }
    const closingRaw = parseStrictNumber(closingFeeInput) ?? 0;
    const closingAmount =
      closingRaw > 0 && parsedAmount !== null
        ? closingFeeMode === 'RATE'
          ? Math.round(parsedAmount * (closingRaw / 100) * 100) / 100
          : closingRaw
        : 0;
    if (closingAmount > 0 && parsedAmount !== null && closingAmount >= parsedAmount) {
      newErrors.closingFee = 'Los gastos de cierre deben ser menores al capital';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }

  function handleCalculate() {
    if (validate()) {
      setShowSchedule(true);
      requestAnimationFrame(() => {
        document.getElementById('loan-payment-schedule')?.scrollIntoView({
          block: 'start',
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'auto'
            : 'smooth',
        });
      });
    } else setShowSchedule(false);
  }

  const { adjustedRate, summary } = useMemo(() => {
    const principal = parseStrictNumber(amount) ?? 0;
    const normalizedTerm = normalizeLoanTerm(term, termUnit);
    const months = normalizedTerm;
    const periodicRate = getPeriodicInterestRate(rawRate, paymentFrequency);

    if (amortizationType === 'NO_INTEREST') {
      const payment = months > 0 ? principal / months : 0;
      return {
        adjustedRate: 0,
        summary: { principal, months, payment, total: principal, interest: 0 },
      };
    }

    if (amortizationType === 'INDEFINITE') {
      const rate = periodicRate / 100;
      const payment = customPaymentVal > 0 ? customPaymentVal : principal * rate;
      return {
        adjustedRate: periodicRate,
        summary: { principal, months: 1, payment, total: payment, interest: payment },
      };
    }

    const fixedInterest = principal * (periodicRate / 100);
    const principalPart = months > 0 ? principal / months : 0;
    const calcPayment = fixedInterest + principalPart;
    const hasCustomPayment = customPaymentVal > 0;

    if (hasCustomPayment) {
      const solvedRate = solveRate(principal, customPaymentVal, months) * 100;
      const adjusted = solvedRate > 0 ? solvedRate : rawRate;
      const payment = customPaymentVal;
      const total = payment * months;
      return {
        adjustedRate: adjusted,
        summary: { principal, months, payment, total, interest: Math.max(0, total - principal) },
      };
    }

    const payment = calcPayment;
    const total = payment * months;
    return {
      adjustedRate: periodicRate,
      summary: { principal, months, payment, total, interest: Math.max(0, total - principal) },
    };
  }, [amount, rawRate, term, termUnit, paymentFrequency, amortizationType, customPaymentVal]);

  const effectiveRate = adjustedRate;

  const scheduleData = useMemo(
    () =>
      computeSchedule(
        summary.principal,
        effectiveRate,
        summary.months,
        amortizationType,
        customPayment,
      ),
    [summary.principal, effectiveRate, summary.months, amortizationType, customPayment],
  );
  const summaryTotals = getLoanSummaryTotals(summary.principal, scheduleData.totalInterest);
  const displayInterest = applyShortFirstPeriod
    ? amortizationType === 'INDEFINITE'
      ? shortFirstPeriod.proratedInterest
      : summaryTotals.interest + shortFirstPeriod.proratedInterest
    : amortizationType === 'INDEFINITE'
      ? summary.payment
      : summaryTotals.interest;
  const displayTotal = applyShortFirstPeriod
    ? summary.principal + displayInterest
    : amortizationType === 'INDEFINITE'
      ? summary.principal + summary.payment
      : summaryTotals.total;
  const displayFirstPayment = applyShortFirstPeriod
    ? shortFirstPeriod.proratedInterest
    : amortizationType === 'INDEFINITE'
      ? summary.payment
      : (scheduleData.schedule[0]?.payment ?? 0);
  const indefiniteAdjustedSchedule =
    applyShortFirstPeriod && amortizationType === 'INDEFINITE'
      ? [
          {
            number: 1,
            payment: shortFirstPeriod.proratedInterest,
            principal: 0,
            interest: shortFirstPeriod.proratedInterest,
            balance: Math.round(summary.principal * 100) / 100,
          },
        ]
      : scheduleData.schedule;
  const previewFirstPaymentDate =
    applyShortFirstPeriod && amortizationType !== 'INDEFINITE'
      ? shortFirstPeriod.nextRegularDate
      : firstPaymentDate;
  const paidCount = Number(paidInstallments || 0);
  const paidRows = Number.isInteger(paidCount) ? scheduleData.schedule.slice(0, paidCount) : [];
  const paidPrincipal = paidRows.reduce((sum, row) => sum + row.principal, 0);
  const paidInterest = paidRows.reduce((sum, row) => sum + row.interest, 0);
  const historicalDataValid =
    (!historicalLoan || Number.isInteger(paidCount)) &&
    paidCount >= 0 &&
    paidCount <= summary.months &&
    (parseNumber(paidLateFee) === 0 || paidCount > 0);
  const lateFeeDataValid =
    noLateFeePortfolio ||
    !lateFeeEnabled ||
    (parseStrictNumber(lateFeeValue) !== null &&
      parseNumber(lateFeeValue) >= 0 &&
      Number.isInteger(Number(lateFeeGraceDays)) &&
      Number(lateFeeGraceDays) >= 0);
  const calculationReady =
    canCalculateLoan({
      amount,
      interestRate: customInterestRate,
      term,
      termUnit,
      amortizationType,
      paymentFrequency,
      firstPaymentDate,
      customPayment,
    }) &&
    (operationType !== 'REENGAGEMENT' || parseNumber(amount) > settlementTotal) &&
    historicalDataValid &&
    lateFeeDataValid;

  const portfolioReady = !selectedPortfolioId || selectedPortfolio?.id === selectedPortfolioId;

  const effectiveClient = clientProfile.data ?? selectedClient;
  const isClientBlacklisted = Boolean(effectiveClient?.blacklisted);
  const blacklistReason = effectiveClient?.blacklistReason?.trim() || null;
  const clientCreditLimit =
    effectiveClient?.creditLimit != null && Number.isFinite(Number(effectiveClient.creditLimit))
      ? Number(effectiveClient.creditLimit)
      : null;
  const listClientBalance = (selectedClient as (Client & { balance?: number }) | null)?.balance;
  const activeClientDebt = clientProfile.data?.loans
    ? clientProfile.data.loans
        .filter((item) => ['ACTIVE', 'OVERDUE'].includes(item.status))
        .reduce((sum, item) => sum + (Number(item.balance) || 0), 0)
    : Number.isFinite(Number(listClientBalance))
      ? Number(listClientBalance)
      : 0;

  const requestedPrincipal = parseNumber(amount);
  const projectedCreditExposure = activeClientDebt + requestedPrincipal;
  const exceedsCreditLimit =
    clientCreditLimit !== null &&
    clientCreditLimit > 0 &&
    requestedPrincipal > 0 &&
    projectedCreditExposure > clientCreditLimit;
  const creditLimitBlocked = exceedsCreditLimit && !(isAdmin && overrideCreditLimit);

  const rawClosingFeeValue = parseStrictNumber(closingFeeInput) ?? 0;
  const computedClosingFeeAmount =
    rawClosingFeeValue > 0
      ? closingFeeMode === 'RATE'
        ? Math.round(requestedPrincipal * (rawClosingFeeValue / 100) * 100) / 100
        : rawClosingFeeValue
      : 0;
  const closingFeeInvalid =
    computedClosingFeeAmount > 0 &&
    requestedPrincipal > 0 &&
    computedClosingFeeAmount >= requestedPrincipal;
  const netDisbursedAmount = Math.max(
    0,
    requestedPrincipal - settlementTotal - computedClosingFeeAmount,
  );
  const hasGuarantorOrCollateral = Boolean(
    guarantorName.trim() || collateralDescription.trim(),
  );

  const prorateToggle = shortFirstPeriod.eligible ? (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition ${
        applyShortFirstPeriod
          ? 'border-primary bg-primary-soft/60 ring-2 ring-primary/15'
          : 'border-border-soft bg-surface-subtle hover:border-primary/40'
      }`}
    >
      <input
        type="checkbox"
        checked={prorateFirstPeriodInterest}
        onChange={(event) => onProrateFirstPeriodInterestChange(event.target.checked)}
        className="mt-0.5 size-4 shrink-0 accent-action-primary"
      />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[13px] font-bold text-text-primary">
            Primer corte solo interés generado (
            <span className="tabular-nums">{shortFirstPeriod.elapsedDays}</span>{' '}
            {shortFirstPeriod.elapsedDays === 1 ? 'día' : 'días'})
          </span>
          <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary tabular-nums">
            {formatCurrency(shortFirstPeriod.proratedInterest)}
          </span>
        </span>
        <span className="mt-1 block text-xs leading-relaxed text-text-secondary">
          El {formatShortDate(firstPaymentDate)} paga solo interés corrido (~
          <span className="tabular-nums">{formatCurrency(shortFirstPeriod.dailyInterest)}</span>
          /día) y las cuotas completas inician el{' '}
          {formatShortDate(shortFirstPeriod.nextRegularDate)}.
        </span>
      </span>
    </label>
  ) : null;

  return (
    <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0 space-y-6">
        <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2">
          <ClientSearchCard selectedClient={selectedClient} onSelectClient={onSelectClient} />
          <CarterasCard
            selectedPortfolioId={selectedPortfolioId}
            onSelectPortfolio={onSelectPortfolio}
          />
        </div>
        {selectedClient ? (
          <ClientCreditIntelligenceCard
            clientId={selectedClient.id}
            variant="compact"
            onApplySuggestedAmount={(suggestedAmount) =>
              onAmountChange(formatNumberInput(String(suggestedAmount)))
            }
          />
        ) : null}
        {selectedClient && isClientBlacklisted && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-2xl border border-state-danger/25 bg-state-danger-bg p-4 text-xs text-state-danger"
          >
            <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div className="min-w-0 space-y-1">
              <p className="font-bold">Cliente bloqueado en lista negra</p>
              <p>
                {blacklistReason
                  ? `Motivo: ${blacklistReason}. No se permite registrar un nuevo préstamo.`
                  : 'Este cliente tiene una restricción activa y no puede recibir nuevos préstamos.'}
              </p>
            </div>
          </div>
        )}
        {selectedClient && !isClientBlacklisted && exceedsCreditLimit && clientCreditLimit !== null && (
          <div
            role="alert"
            className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-state-warning/30 bg-state-warning-bg p-4 text-xs text-state-warning"
          >
            <div className="flex min-w-0 flex-1 items-start gap-2.5">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0 space-y-1">
                <p className="font-bold">Límite de crédito excedido</p>
                <p className="tabular-nums">
                  Límite asignado: {formatCurrency(clientCreditLimit)} · Balance activo más este
                  préstamo: {formatCurrency(projectedCreditExposure)} (exceso{' '}
                  {formatCurrency(projectedCreditExposure - clientCreditLimit)}).
                </p>
                {!isAdmin && (
                  <p className="font-semibold">
                    Un administrador debe autorizar operaciones sobre el límite de crédito.
                  </p>
                )}
              </div>
            </div>
            {isAdmin && (
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-card px-3.5 py-2 text-xs font-bold text-text-primary shadow-soft">
                <input
                  type="checkbox"
                  checked={overrideCreditLimit}
                  onChange={(event) => onOverrideCreditLimitChange(event.target.checked)}
                  className="size-4 accent-action-primary"
                />
                <span>Autorizar sobre límite</span>
              </label>
            )}
          </div>
        )}
        <MainInfoCard
          header={
            <ReplacementOptions
              key={selectedClient?.id ?? 'no-client'}
              onApply={onApplyReplacement}
              selectedClient={selectedClient}
              selectedCount={sourceLoanIds.length}
              selectedType={operationType}
            >
              <div className="flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-state-success-bg text-state-success">
                  <Calculator className="size-5" aria-hidden="true" />
                </span>
                <h2 className="text-[15px] font-bold">Condiciones financieras</h2>
              </div>
            </ReplacementOptions>
          }
          replacementSummary={
            operationType && (
              <div className="grid grid-cols-1 gap-3 rounded-2xl bg-primary-soft p-4 text-sm md:grid-cols-3">
                <p>
                  <span className="block text-xs font-bold text-text-secondary">Operación</span>
                  <strong>
                    {operationType === 'REENGAGEMENT' ? 'Reenganche' : 'Refinanciamiento'}
                  </strong>
                </p>
                <p>
                  <span className="block text-xs font-bold text-text-secondary">
                    Deudas a saldar
                  </span>
                  <ScaledMoney value={settlementTotal} className="font-bold" />
                </p>
                <p>
                  <span className="block text-xs font-bold text-text-secondary">
                    Efectivo a entregar
                  </span>
                  <ScaledMoney
                    value={Math.max(0, parseNumber(amount) - settlementTotal)}
                    className="font-bold text-primary"
                  />
                </p>
              </div>
            )
          }
          intelligence={
            loanAdvice !== null &&
            parseNumber(amount) > 0 &&
            calculationReady && (
              <div className="space-y-3">
                {funding.loading && !funding.data ? (
                  <div role="status" aria-busy="true" className="flex items-center gap-3 rounded-2xl bg-card p-3">
                    <SkeletonBone className="size-8 shrink-0" />
                    <SkeletonBone className="h-3.5 w-40 max-w-full" />
                    <span className="sr-only">Cargando asesor financiero...</span>
                  </div>
                ) : (
                  <LoanIntelligenceCard
                    advice={loanAdvice}
                    onApplyPreset={(preset) => {
                      onAmortizationTypeChange('SIMPLE');
                      onCustomInterestRateChange(String(preset.rate));
                      onTermChange(String(preset.term));
                      onPaymentFrequencyChange(preset.frequency);
                      onCustomPaymentChange('');
                    }}
                  />
                )}
                {funding.error && (
                  <p
                    role="alert"
                    className="rounded-2xl bg-state-warning-bg px-3.5 py-2.5 text-xs text-state-warning"
                  >
                    No se pudo actualizar el costo del fondeo.{' '}
                    {funding.data
                      ? 'Se usan los últimos datos disponibles.'
                      : 'La guía usa un costo de referencia.'}{' '}
                    <button
                      type="button"
                      onClick={funding.retry}
                      className="rounded-full font-bold underline focus-visible:outline-2 focus-visible:outline-primary"
                    >
                      Reintentar
                    </button>
                  </p>
                )}
                {selectedClient && clientProfile.loading && !clientProfile.data && (
                  <p role="status" className="text-xs text-text-muted">
                    Cargando historial e ingresos para personalizar la guía...
                  </p>
                )}
                {selectedClient && clientProfile.error && (
                  <p
                    role="alert"
                    className="rounded-2xl bg-state-warning-bg px-3.5 py-2.5 text-xs text-state-warning"
                  >
                    No se pudo actualizar el perfil del cliente.{' '}
                    {clientProfile.data
                      ? 'Se usa el último perfil disponible.'
                      : 'La guía aún no incluye su historial ni sus ingresos.'}{' '}
                    <button
                      type="button"
                      onClick={clientProfile.retry}
                      className="rounded-full font-bold underline focus-visible:outline-2 focus-visible:outline-primary"
                    >
                      Reintentar
                    </button>
                  </p>
                )}
              </div>
            )
          }
          quickSuggestions={
            quickSuggestions.length > 0 ? (
              <motion.div
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24 }}
              >
                <p className="text-xs font-bold text-text-secondary mb-1.5">
                  Sugerencias rápidas
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {quickSuggestions.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="rounded-full border border-border-soft bg-surface-subtle/80 px-3 py-1.5 text-[11px] font-semibold text-text-primary transition hover:border-primary hover:bg-primary-soft hover:text-primary tabular-nums"
                      onClick={() => {
                        onCustomInterestRateChange(String(item.rate));
                        if (item.term !== null) onTermChange(String(item.term));
                        onCustomPaymentChange('');
                      }}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </motion.div>
            ) : null
          }
          amount={amount}
          amountReadOnly={operationType === 'REFINANCE'}
          onAmountChange={onAmountChange}
          customInterestRate={customInterestRate}
          onCustomInterestRateChange={onCustomInterestRateChange}
          term={term}
          onTermChange={onTermChange}
          amortizationType={amortizationType}
          onAmortizationTypeChange={onAmortizationTypeChange}
          paymentFrequency={paymentFrequency}
          onPaymentFrequencyChange={(nextFrequency) => {
            clearDateErrors(['firstPaymentDate', 'loanStartDate']);
            onPaymentFrequencyChange(nextFrequency);
          }}
          firstPaymentDate={firstPaymentDate}
          onFirstPaymentDateChange={(nextDate) => {
            clearDateErrors(['firstPaymentDate', 'loanStartDate']);
            onFirstPaymentDateChange(nextDate);
          }}
          customPayment={customPayment}
          onCustomPaymentChange={onCustomPaymentChange}
          purpose={purpose}
          onPurposeChange={onPurposeChange}
          errors={errors}
          prorateToggle={prorateToggle}
        >
          {seasonalPlan && (
            <section
              aria-label="Guía de cartera estacional"
              className="rounded-2xl border border-primary/20 bg-primary-soft/60 p-4"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-card text-primary">
                  <CalendarDays className="size-4" aria-hidden="true" />
                </span>
                <p className="text-[13px] font-bold text-text-primary">
                  {portfolioPolicy.kind === 'REGALIA'
                    ? 'Regalía de diciembre · Sin mora'
                    : 'Sueldo 14 (nov–dic) · Sin mora'}
                </p>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-text-secondary">
                Los préstamos de esta cartera suelen ser Indefinidos. Si no se salda en la fecha
                estimada, las cuotas e intereses siguen corriendo normalmente.
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {seasonalPlan.options.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className="rounded-full border border-border-soft bg-card px-3 py-1.5 text-[11px] font-semibold text-text-primary transition hover:border-primary hover:bg-primary-soft hover:text-primary tabular-nums focus-visible:outline-2 focus-visible:outline-primary"
                    onClick={() => {
                      if (amortizationType === 'INDEFINITE') {
                        onAmortizationTypeChange('SIMPLE');
                      }
                      onTermChange(String(option.termCount));
                      onCustomPaymentChange('');
                    }}
                  >
                    Hasta {option.label} ({option.termCount}{' '}
                    {option.termCount === 1 ? 'cuota' : 'cuotas'})
                  </button>
                ))}
                {amortizationType !== 'INDEFINITE' && (
                  <button
                    type="button"
                    className="rounded-full bg-action-primary px-3 py-1.5 text-[11px] font-semibold text-action-foreground transition hover:bg-action-primary-hover focus-visible:outline-2 focus-visible:outline-primary"
                    onClick={() => onAmortizationTypeChange('INDEFINITE')}
                  >
                    Usar Indefinido (recomendado)
                  </button>
                )}
              </div>
            </section>
          )}
          <div className="grid grid-cols-1 gap-4 border-t border-border-soft pt-5 md:grid-cols-2">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="loan-closing-fee-input"
                  className="text-xs font-bold text-text-secondary"
                >
                  Gastos de cierre (opcional)
                </label>
                <div
                  role="group"
                  aria-label="Modo de gastos de cierre"
                  className="inline-flex rounded-full bg-surface-subtle p-0.5 text-[11px] font-bold"
                >
                  {(
                    [
                      { value: 'AMOUNT', label: 'RD$' },
                      { value: 'RATE', label: '%' },
                    ] as const
                  ).map((modeOption) => (
                    <button
                      key={modeOption.value}
                      type="button"
                      aria-pressed={closingFeeMode === modeOption.value}
                      onClick={() => onClosingFeeModeChange(modeOption.value)}
                      className={`rounded-full px-2.5 py-0.5 transition ${
                        closingFeeMode === modeOption.value
                          ? 'bg-action-primary text-action-foreground'
                          : 'text-text-secondary hover:text-primary'
                      }`}
                    >
                      {modeOption.label}
                    </button>
                  ))}
                </div>
              </div>
              <div
                className={`flex items-center rounded-xl border bg-surface-subtle px-3.5 py-2.5 text-sm font-semibold text-text-primary transition focus-within:ring-4 focus-within:ring-primary/15 ${
                  closingFeeInvalid || errors.closingFee
                    ? 'border-state-danger focus-within:border-state-danger'
                    : 'border-transparent focus-within:border-primary'
                }`}
              >
                {closingFeeMode === 'AMOUNT' && (
                  <span className="mr-2 shrink-0 text-xs text-text-secondary">RD$</span>
                )}
                <input
                  id="loan-closing-fee-input"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0"
                  value={
                    closingFeeMode === 'AMOUNT'
                      ? formatNumberInput(closingFeeInput)
                      : closingFeeInput
                  }
                  onChange={(event) =>
                    onClosingFeeInputChange(event.target.value.replace(/,/g, ''))
                  }
                  className="h-full min-w-0 flex-1 bg-transparent tabular-nums outline-none"
                />
                {closingFeeMode === 'RATE' && (
                  <span className="ml-2 shrink-0 text-xs text-text-secondary">%</span>
                )}
              </div>
              {closingFeeInvalid || errors.closingFee ? (
                <p className="text-xs font-medium text-state-danger">
                  {errors.closingFee ?? 'Los gastos de cierre deben ser menores al capital'}
                </p>
              ) : computedClosingFeeAmount > 0 && requestedPrincipal > 0 ? (
                <p className="text-xs font-semibold text-primary tabular-nums">
                  Neto a entregar:{' '}
                  {formatDop(netDisbursedAmount, { space: true, decimals: 2 })}
                  {closingFeeMode === 'RATE'
                    ? ` (cierre ${formatDop(computedClosingFeeAmount, { space: true, decimals: 2 })})`
                    : ''}
                </p>
              ) : null}
            </div>

            <div className="flex items-end">
              <label
                className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border p-3.5 transition ${
                  skipNonWorkingDays
                    ? 'border-primary bg-primary-soft/60 ring-2 ring-primary/15'
                    : 'border-border-soft bg-surface-subtle/70 hover:border-primary/40'
                }`}
              >
                <span className="min-w-0">
                  <span className="block text-xs font-bold text-text-primary">
                    Saltar domingos y feriados RD
                  </span>
                  <span className="mt-0.5 block text-[11px] text-text-muted">
                    Mueve vencimientos al siguiente día laborable.
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={skipNonWorkingDays}
                  onChange={(event) => onSkipNonWorkingDaysChange(event.target.checked)}
                  className="size-4 shrink-0 accent-action-primary"
                />
              </label>
            </div>
          </div>

          <div className="space-y-3 border-t border-border-soft pt-5">
            <LoanHistoricalSection
              historicalLoan={historicalLoan}
              onHistoricalLoanChange={(value) => {
                clearDateErrors(['loanStartDate', 'firstPaymentDate', 'paidInstallments']);
                onHistoricalLoanChange(value);
              }}
              loanStartDate={loanStartDate}
              onLoanStartDateChange={(nextDate) => {
                clearDateErrors(['loanStartDate', 'firstPaymentDate']);
                onLoanStartDateChange(nextDate);
              }}
              loanStartDateError={errors.loanStartDate}
              paidInstallments={paidInstallments}
              onPaidInstallmentsChange={(value) => {
                clearDateErrors(['paidInstallments']);
                onPaidInstallmentsChange(value);
              }}
              paidInstallmentsError={errors.paidInstallments}
              maxInstallments={summary.months}
              paidPrincipal={paidPrincipal}
              paidInterest={paidInterest}
              paidLateFee={paidLateFee}
              onPaidLateFeeChange={(value) => {
                clearDateErrors(['paidInstallments']);
                onPaidLateFeeChange(value);
              }}
            />
            <LoanLateFeeSection
              portfolioReady={portfolioReady}
              noLateFeePortfolio={noLateFeePortfolio}
              noLateFeeMessage="Fecha fija · Sin mora (mora desactivada automáticamente para esta cartera)"
              lateFeeEnabled={lateFeeEnabled}
              onLateFeeEnabledChange={onLateFeeEnabledChange}
              lateFeeMode={lateFeeMode}
              onLateFeeModeChange={onLateFeeModeChange}
              lateFeeCalculation={lateFeeCalculation}
              onLateFeeCalculationChange={onLateFeeCalculationChange}
              lateFeeValue={lateFeeValue}
              onLateFeeValueChange={onLateFeeValueChange}
              lateFeeGraceDays={lateFeeGraceDays}
              onLateFeeGraceDaysChange={onLateFeeGraceDaysChange}
            />

            <section
              aria-label="Garante y garantía (opcional)"
              className="rounded-2xl border border-border-soft bg-card shadow-xs transition hover:border-primary/30"
            >
              <button
                type="button"
                aria-expanded={guarantorOpen}
                onClick={() => setGuarantorOpen((current) => !current)}
                className="flex w-full items-center justify-between gap-3 p-4 text-left"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary"
                  >
                    <ShieldCheck className="size-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-text-primary">
                      Garante y garantía (opcional)
                    </span>
                    <span className="block truncate text-xs text-text-muted">
                      {hasGuarantorOrCollateral
                        ? [
                            guarantorName.trim() ? `Garante: ${guarantorName.trim()}` : null,
                            collateralDescription.trim()
                              ? `${COLLATERAL_TYPE_LABELS[collateralType]}: ${collateralDescription.trim()}`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')
                        : 'Registra fiador solidario o bien en garantía'}
                    </span>
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-secondary"
                >
                  <ChevronDown
                    className={`size-4 transition-transform ${guarantorOpen ? 'rotate-180' : ''}`}
                  />
                </span>
              </button>

              {guarantorOpen && (
                <div className="space-y-4 border-t border-border-soft/80 px-4 pb-4 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-text-secondary">Garante del préstamo</p>
                    {effectiveClient?.guarantorName && !guarantorName.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          onGuarantorNameChange(effectiveClient.guarantorName ?? '');
                          onGuarantorIdentificationChange(
                            effectiveClient.guarantorIdentification ?? '',
                          );
                          onGuarantorPhoneChange(effectiveClient.guarantorPhone ?? '');
                          onGuarantorRelationChange(effectiveClient.guarantorRelation ?? '');
                        }}
                        className="rounded-full bg-primary-soft px-3 py-1 text-[11px] font-bold text-primary transition hover:bg-primary-border"
                      >
                        Usar garante del cliente
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <TextInput
                      label="Nombre del garante"
                      value={guarantorName}
                      onChange={onGuarantorNameChange}
                    />
                    <TextInput
                      label="Cédula del garante"
                      value={guarantorIdentification}
                      onChange={onGuarantorIdentificationChange}
                    />
                    <TextInput
                      label="Teléfono del garante"
                      value={guarantorPhone}
                      onChange={onGuarantorPhoneChange}
                    />
                    <TextInput
                      label="Parentesco / relación"
                      value={guarantorRelation}
                      onChange={onGuarantorRelationChange}
                    />
                  </div>

                  <div className="space-y-3 border-t border-border-soft pt-3.5">
                    <p className="text-xs font-bold text-text-secondary">
                      Garantía / colateral inicial
                    </p>
                    <PolymetPillGroup
                      ariaLabel="Tipo de garantía"
                      options={collateralTypeOptions}
                      value={collateralType}
                      onChange={(next) => onCollateralTypeChange(next as CollateralType)}
                    />
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      <TextInput
                        label="Descripción de la garantía"
                        value={collateralDescription}
                        onChange={onCollateralDescriptionChange}
                        className="md:col-span-2"
                      />
                      <TextInput
                        label="Serie / placa / identificador"
                        value={collateralIdentifier}
                        onChange={onCollateralIdentifierChange}
                      />
                      <TextInput
                        label="Valor estimado (RD$)"
                        value={formatNumberInput(collateralEstimatedValue)}
                        onChange={(val) =>
                          onCollateralEstimatedValueChange(val.replace(/,/g, ''))
                        }
                        prefix="RD$"
                      />
                      <TextInput
                        label="Notas de custodia (opcional)"
                        value={collateralNotes}
                        onChange={onCollateralNotesChange}
                        className="md:col-span-2"
                      />
                    </div>
                  </div>
                </div>
              )}
            </section>
          </div>
        </MainInfoCard>

        {showSchedule && calculationReady && (
          <div id="loan-payment-schedule" className="scroll-mt-24 space-y-4">
            {applyShortFirstPeriod && amortizationType !== 'INDEFINITE' && (
              <div
                className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-border-soft bg-card px-5 py-3.5 text-xs shadow-card dark:ring-1 dark:ring-white/5"
                aria-label="Ajuste de primer corte"
              >
                <span className="inline-flex items-center gap-2 rounded-full bg-state-warning-bg px-3 py-1 font-bold text-state-warning">
                  <CalendarDays className="size-3.5" aria-hidden="true" />
                  Ajuste · {shortFirstPeriod.elapsedDays}d
                </span>
                <span className="text-text-secondary tabular-nums">
                  {formatShortDate(firstPaymentDate)}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="text-text-secondary">Interés</span>
                  <span className="font-bold text-state-warning tabular-nums">
                    {formatCurrency(shortFirstPeriod.proratedInterest)}
                  </span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="text-text-secondary">Capital</span>
                  <span className="font-bold text-text-primary tabular-nums">
                    {formatCurrency(0)}
                  </span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="text-text-secondary">Saldo</span>
                  <span className="font-bold text-text-primary tabular-nums">
                    {formatCurrency(summary.principal)}
                  </span>
                </span>
              </div>
            )}
            <LoanAmortizationCard
              schedule={
                applyShortFirstPeriod && amortizationType === 'INDEFINITE'
                  ? indefiniteAdjustedSchedule
                  : scheduleData.schedule
              }
              totalPayment={
                applyShortFirstPeriod && amortizationType === 'INDEFINITE'
                  ? shortFirstPeriod.proratedInterest
                  : scheduleData.totalPayment
              }
              totalPrincipal={
                applyShortFirstPeriod && amortizationType === 'INDEFINITE'
                  ? 0
                  : scheduleData.totalPrincipal
              }
              totalInterest={
                applyShortFirstPeriod && amortizationType === 'INDEFINITE'
                  ? shortFirstPeriod.proratedInterest
                  : scheduleData.totalInterest
              }
              term={summary.months}
              firstPaymentDate={previewFirstPaymentDate}
              paymentFrequency={paymentFrequency}
              amortizationType={amortizationType}
              paidInstallments={paidCount}
            />
          </div>
        )}
      </div>
      <aside className="min-w-0 space-y-5 xl:sticky xl:top-[84px]">
        <section
          className="iwm-client-hero-gradient relative overflow-hidden rounded-panel p-6 text-white shadow-xl shadow-teal-900/20"
          aria-label="Vista previa del préstamo"
          aria-live="polite"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 size-48 rounded-full bg-white/10"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-16 -left-12 size-44 rounded-full bg-white/8"
          />
          <div className="relative">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-white/75">
              VISTA PREVIA · PRÉSTAMO
            </p>
            <h2 className="mt-6 text-sm font-semibold text-white/90">
              {applyShortFirstPeriod
                ? 'Primer corte (interés)'
                : amortizationType === 'INDEFINITE'
                  ? 'Interés por período'
                  : 'Cuota estimada'}
            </h2>
            <div className="mb-6 mt-2 break-words">
              {calculationReady ? (
                <ScaledMoney
                  value={displayFirstPayment}
                  decimals={0}
                  className="block text-3xl font-extrabold tracking-tight text-white"
                  prefixClassName="text-white/75"
                />
              ) : (
                <span className="block text-3xl font-extrabold text-white">—</span>
              )}
            </div>
            <dl className="space-y-2.5 border-t border-white/15 pt-4 text-xs">
              <div className="flex flex-wrap justify-between gap-2">
                <dt className="text-white/75">Capital</dt>
                <dd className="font-bold text-white tabular-nums">
                  {calculationReady ? (
                    <ScaledMoney
                      value={summary.principal}
                      decimals={2}
                      prefixClassName="text-white/75"
                    />
                  ) : (
                    '—'
                  )}
                </dd>
              </div>
              <div className="flex flex-wrap justify-between gap-2">
                <dt className="text-white/75">Total intereses</dt>
                <dd className="font-bold text-white tabular-nums">
                  {calculationReady ? (
                    <ScaledMoney
                      value={displayInterest}
                      decimals={2}
                      prefixClassName="text-white/75"
                    />
                  ) : (
                    '—'
                  )}
                </dd>
              </div>
              <div className="flex flex-wrap justify-between gap-2">
                <dt className="text-white/75">
                  {amortizationType === 'INDEFINITE'
                    ? 'Capital + próximo interés'
                    : 'Total a pagar'}
                </dt>
                <dd className="font-bold text-white tabular-nums">
                  {calculationReady ? (
                    <ScaledMoney
                      value={displayTotal}
                      decimals={2}
                      prefixClassName="text-white/75"
                    />
                  ) : (
                    '—'
                  )}
                </dd>
              </div>
              <div className="flex flex-wrap justify-between gap-2">
                <dt className="text-white/75">Vencimiento</dt>
                <dd className="font-bold text-white tabular-nums">
                  {!calculationReady
                    ? '—'
                    : amortizationType === 'INDEFINITE'
                      ? 'Sin fecha final'
                      : getInstallmentIsoDate(
                          previewFirstPaymentDate,
                          summary.months,
                          paymentFrequency,
                        )}
                </dd>
              </div>
            </dl>
            {calculationReady ? (
              <button
                type="button"
                onClick={handleCalculate}
                aria-expanded={showSchedule}
                aria-controls="loan-payment-schedule"
                className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-white/15 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-white"
              >
                <ReceiptText className="size-4" aria-hidden="true" />
                Ver calendario de cuotas
              </button>
            ) : (
              <p className="mt-5 text-xs leading-relaxed text-white/75">
                Completa las condiciones financieras para calcular el préstamo.
              </p>
            )}
          </div>
        </section>
        <section className="space-y-4 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-surface-subtle p-3.5">
            <input
              checked={generateReceipt}
              className="mt-0.5 size-4 shrink-0 accent-action-primary"
              onChange={(event) => onGenerateReceiptChange(event.target.checked)}
              type="checkbox"
            />
            <span>
              <span className="block text-sm font-bold">Generar recibo</span>
              <span className="mt-1 block text-xs leading-relaxed text-text-secondary">
                Abrir el recibo de desembolso al guardar el préstamo.
              </span>
            </span>
          </label>
          {calculationReady && !productAvailable && (
            <p
              role="alert"
              className="rounded-xl bg-state-warning-bg p-3 text-xs text-state-warning"
            >
              No hay un producto compatible con este monto, plazo y amortización. Revisa las
              condiciones o la configuración de productos.
            </p>
          )}
          {!portfolioReady && (
            <p role="status" className="text-xs text-text-secondary">
              Cargando política de la cartera…
            </p>
          )}
          <button
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-action-primary text-sm font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
            disabled={
              !calculationReady ||
              !selectedClient ||
              !productAvailable ||
              !portfolioReady ||
              isClientBlacklisted ||
              creditLimitBlocked ||
              closingFeeInvalid ||
              saving
            }
            onClick={() => {
              if (validate()) {
                onSave({ prorateFirstPeriodInterest: applyShortFirstPeriod });
              }
            }}
            type="button"
          >
            <Check className="size-4" aria-hidden="true" />
            {saving ? 'Guardando...' : 'Guardar préstamo'}
            <ShortcutBadge keys={['Mod', 'Enter']} tone="onPrimary" />
          </button>
          {!selectedClient && (
            <p className="text-xs text-text-muted">
              Selecciona un cliente para guardar el préstamo.
            </p>
          )}
        </section>
      </aside>
    </div>
  );
}
function Header({ clientId, sourceRequestId }: {
  clientId: number | null;
  sourceRequestId: string | null;
}) {
  const backHref = sourceRequestId ? '/solicitudes' : clientId ? `/clientes/${clientId}` : '/inicio';
  return <PolymetFormHeader backHref={backHref} backLabel="Volver" title="Crear préstamo" />;
}

export function NewLoanPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { can } = usePermissions();
  const isAdmin = can('loans.overrideCreditLimit');
  const sourceRequestId = searchParams.get('solicitud')?.trim() || null;
  const cachedProducts = readClientCache<LoanProductItem[]>('loan-products');
  const [loadedProducts, setProducts] = useState<LoanProductItem[]>([]);
  const products = loadedProducts.length ? loadedProducts : (cachedProducts?.data ?? loadedProducts);
  const [productsError, setProductsError] = useState('');
  const [productsAttempt, setProductsAttempt] = useState(0);
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [amount, setAmount] = useState(() => sanitizeInitialLoanAmount(searchParams.get('monto')));
  const [term, setTerm] = useState('');
  const [paymentFrequency, setPaymentFrequency] = useState<'MONTHLY' | 'FORTNIGHTLY' | 'WEEKLY'>(
    'MONTHLY',
  );
  const [purpose, setPurpose] = useState('');
  const [customInterestRate, setCustomInterestRate] = useState('');
  const [customPayment, setCustomPayment] = useState('');
  const customPaymentRef = useRef('');
  const [amortizationType, setAmortizationType] = useState<AmortizationType>('SIMPLE');
  const [firstPaymentDate, setFirstPaymentDate] = useState(() => getDefaultFirstPaymentDate());
  const firstPaymentAutoSyncedRef = useRef(true);
  const [prorateFirstPeriodInterest, setProrateFirstPeriodInterest] = useState(false);
  const [historicalLoan, setHistoricalLoan] = useState(false);
  const [loanStartDate, setLoanStartDate] = useState(() => todayInOffice());
  const [selectedPortfolioId, setSelectedPortfolioId] = useState<string | null>(() =>
    searchParams.get('portfolioId'),
  );
  const [selectedPortfolio, setSelectedPortfolio] = useState<PortfolioItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [generateReceipt, setGenerateReceipt] = useState(true);
  const [createdReceipt, setCreatedReceipt] = useState<LoanReceipt | null>(null);
  const [receiptClientId, setReceiptClientId] = useState<number | null>(null);
  const [loadingProducts, setLoadingProducts] = useState(!cachedProducts);
  const [operationType, setOperationType] = useState<ReplacementType | null>(null);
  const [sourceLoanIds, setSourceLoanIds] = useState<string[]>([]);
  const [settlementTotal, setSettlementTotal] = useState(0);
  const [paidInstallments, setPaidInstallments] = useState('0');
  const [paidLateFee, setPaidLateFee] = useState('0');
  const [lateFeeEnabled, setLateFeeEnabled] = useState(true);
  const [lateFeeMode, setLateFeeMode] = useState<'PER_INSTALLMENT' | 'DAILY'>('PER_INSTALLMENT');
  const [lateFeeCalculation, setLateFeeCalculation] = useState<'PERCENTAGE' | 'AMOUNT'>(
    'PERCENTAGE',
  );
  const [lateFeeValue, setLateFeeValue] = useState('5');
  const [lateFeeGraceDays, setLateFeeGraceDays] = useState('5');
  const [overrideCreditLimit, setOverrideCreditLimit] = useState(false);
  const [closingFeeMode, setClosingFeeMode] = useState<'AMOUNT' | 'RATE'>('AMOUNT');
  const [closingFeeInput, setClosingFeeInput] = useState('');
  const [skipNonWorkingDays, setSkipNonWorkingDays] = useState(false);
  const [guarantorName, setGuarantorName] = useState('');
  const [guarantorIdentification, setGuarantorIdentification] = useState('');
  const [guarantorPhone, setGuarantorPhone] = useState('');
  const [guarantorRelation, setGuarantorRelation] = useState('');
  const [collateralType, setCollateralType] = useState<CollateralType>('VEHICLE');
  const [collateralDescription, setCollateralDescription] = useState('');
  const [collateralIdentifier, setCollateralIdentifier] = useState('');
  const [collateralEstimatedValue, setCollateralEstimatedValue] = useState('');
  const [collateralNotes, setCollateralNotes] = useState('');

  useEffect(() => {
    let active = true;
    const cached = readClientCache<LoanProductItem[]>('loan-products');
    if (cached && !cached.stale) {
      queueMicrotask(() => {
        if (!active) return;
        setProducts(cached.data);
        setLoadingProducts(false);
        setProductsError(cached.data.length ? '' : 'No hay productos disponibles para crear un préstamo.');
      });
      return () => { active = false; };
    }
    fetchClientCache('loan-products', getLoanProducts, 300_000)
      .then((data) => {
        if (!active) return;
        setProducts(data);
        setProductsError(data.length ? '' : 'No hay productos disponibles para crear un préstamo.');
      })
      .catch(() => {
        if (!active) return;
        setProductsError(
          'No se pudieron cargar los productos de préstamo. Verifica la conexión con el backend.',
        );
      })
      .finally(() => {
        if (active) setLoadingProducts(false);
      });
    return () => {
      active = false;
    };
  }, [productsAttempt]);

  useEffect(() => {
    let active = true;
    const clientId = searchParams.get('cliente');
    if (clientId) {
      getClientBasic(clientId)
        .then((client) => { if (active) setSelectedClient(client); })
        .catch(() => { if (active) setSaveError('No se pudo cargar el cliente. Búscalo para continuar.'); });
    }
    return () => { active = false; };
  }, [searchParams]);

  function syncInterestRateFromCustomPayment(
    nextAmount: string,
    nextTerm: string,
    nextCustomPayment: string,
    nextAmortizationType: AmortizationType,
    nextFrequency: 'MONTHLY' | 'FORTNIGHTLY' | 'WEEKLY',
  ) {
    const parsedPayment = parseStrictNumber(nextCustomPayment);
    if (!parsedPayment || parsedPayment <= 0) return;

    const solvedMonthlyRate = solveMonthlyRateFromCustomPayment({
      principal: parseStrictNumber(nextAmount) ?? 0,
      customPayment: parsedPayment,
      term: normalizeLoanTerm(nextTerm, getTermUnitForFrequency(nextFrequency)),
      amortizationType: nextAmortizationType,
      paymentFrequency: nextFrequency,
    });

    if (solvedMonthlyRate !== null) {
      setCustomInterestRate(formatSolvedInterestRate(solvedMonthlyRate));
    }
  }

  function handleAmountChange(nextAmount: string) {
    setAmount(nextAmount);
    syncInterestRateFromCustomPayment(
      nextAmount,
      term,
      customPaymentRef.current,
      amortizationType,
      paymentFrequency,
    );
  }

  function handleTermChange(nextTerm: string) {
    setTerm(nextTerm);
    syncInterestRateFromCustomPayment(
      amount,
      nextTerm,
      customPaymentRef.current,
      amortizationType,
      paymentFrequency,
    );
  }

  function handlePaymentFrequencyChange(nextFrequency: 'MONTHLY' | 'FORTNIGHTLY' | 'WEEKLY') {
    setPaymentFrequency(nextFrequency);
    syncInterestRateFromCustomPayment(
      amount,
      term,
      customPaymentRef.current,
      amortizationType,
      nextFrequency,
    );
    if (firstPaymentAutoSyncedRef.current) {
      const baseStartDate = historicalLoan ? loanStartDate : todayInOffice();
      setFirstPaymentDate(getNextPaymentIsoDate(baseStartDate, nextFrequency));
      setProrateFirstPeriodInterest(false);
    }
  }

  function handleFirstPaymentDateChange(nextDate: string) {
    firstPaymentAutoSyncedRef.current = false;
    setFirstPaymentDate(nextDate);
  }

  function handleLoanStartDateChange(nextStartDate: string) {
    setLoanStartDate(nextStartDate);
    setFirstPaymentDate(getNextPaymentIsoDate(nextStartDate, paymentFrequency));
    firstPaymentAutoSyncedRef.current = true;
    setProrateFirstPeriodInterest(false);
  }

  function handleCustomPaymentChange(nextCustomPayment: string) {
    customPaymentRef.current = nextCustomPayment;
    setCustomPayment(nextCustomPayment);
    syncInterestRateFromCustomPayment(
      amount,
      term,
      nextCustomPayment,
      amortizationType,
      paymentFrequency,
    );
  }

  function handleCustomInterestRateChange(nextInterestRate: string) {
    setCustomInterestRate(nextInterestRate);
    if (customPaymentRef.current) {
      customPaymentRef.current = '';
      setCustomPayment('');
    }
  }

  function handleAmortizationTypeChange(value: AmortizationType) {
    setAmortizationType(value);
    if (value === 'INDEFINITE' && !firstPaymentDate) {
      setFirstPaymentDate(getDefaultFirstPaymentDate(paymentFrequency));
    }
    if (value === 'NO_INTEREST') {
      setCustomInterestRate('0');
      if (customPaymentRef.current) {
        customPaymentRef.current = '';
        setCustomPayment('');
      }
      return;
    }
    syncInterestRateFromCustomPayment(
      amount,
      term,
      customPaymentRef.current,
      value,
      paymentFrequency,
    );
  }

  function handleHistoricalLoanChange(value: boolean) {
    setHistoricalLoan(value);
    if (value) {
      if (firstPaymentDate && firstPaymentDate <= loanStartDate) {
        setLoanStartDate(getPreviousPaymentIsoDate(firstPaymentDate, paymentFrequency));
        setProrateFirstPeriodInterest(false);
      }
      return;
    }
    const today = todayInOffice();
    setPaidInstallments('0');
    setPaidLateFee('0');
    setLoanStartDate(today);
    setProrateFirstPeriodInterest(false);
    if (firstPaymentAutoSyncedRef.current || firstPaymentDate <= today) {
      setFirstPaymentDate(getNextPaymentIsoDate(today, paymentFrequency));
      firstPaymentAutoSyncedRef.current = true;
    }
  }

  function handleSelectClient(client: Client) {
    setSelectedClient(client);
    setOverrideCreditLimit(false);
    if (operationType) setAmount('');
    setOperationType(null);
    setSourceLoanIds([]);
    setSettlementTotal(0);
  }

  function handleApplyReplacement(type: ReplacementType, loanIds: string[], total: number) {
    setOperationType(type);
    setSourceLoanIds(loanIds);
    setSettlementTotal(total);
    if (type === 'REFINANCE') setAmount(String(total));
    else if (parseNumber(amount) <= total) setAmount('');
  }

  const termUnit = getTermUnitForFrequency(paymentFrequency);

  const resolvedProduct = useMemo(
    () =>
      resolveMatchingLoanProduct(
        products,
        parseNumber(amount) || 0,
        amortizationType === 'INDEFINITE' ? 1 : Math.max(1, normalizeLoanTerm(term, termUnit)),
        amortizationType,
      ),
    [products, amount, term, termUnit, amortizationType],
  );

  const calculationReady = canCalculateLoan({
    amount,
    interestRate: customInterestRate,
    term,
    termUnit,
    amortizationType,
    paymentFrequency,
    firstPaymentDate,
    customPayment,
  });

  async function handleCreate(options?: { prorateFirstPeriodInterest?: boolean }) {
    const principal = parseStrictNumber(amount);
    if (saving || !selectedClient || !calculationReady || principal === null) return;
    if (selectedClient.blacklisted) {
      setSaveError(
        selectedClient.blacklistReason
          ? `Cliente bloqueado en lista negra: ${selectedClient.blacklistReason}`
          : 'Este cliente está bloqueado en lista negra y no puede recibir préstamos.',
      );
      return;
    }
    if (!resolvedProduct) {
      setSaveError(
        'No hay un producto compatible con este monto, plazo y amortización. Revisa la configuración de productos.',
      );
      return;
    }
    if (selectedPortfolioId && selectedPortfolio?.id !== selectedPortfolioId) {
      setSaveError('Espera a que se cargue la política de la cartera antes de guardar.');
      return;
    }
    const rawClosingVal = parseStrictNumber(closingFeeInput) ?? 0;
    const computedClosingAmount =
      rawClosingVal > 0
        ? closingFeeMode === 'RATE'
          ? Math.round(principal * (rawClosingVal / 100) * 100) / 100
          : rawClosingVal
        : 0;
    if (computedClosingAmount >= principal) {
      setSaveError('Los gastos de cierre deben ser menores al monto del préstamo.');
      return;
    }
    const trimmedCollateralDesc = collateralDescription.trim();
    const parsedCollateralVal = parseStrictNumber(collateralEstimatedValue);
    const collateralsPayload: CreateLoanCollateralDto[] | undefined = trimmedCollateralDesc
      ? [
          {
            type: collateralType,
            description: trimmedCollateralDesc,
            serialOrPlate: collateralIdentifier.trim() || undefined,
            estimatedValue:
              parsedCollateralVal && parsedCollateralVal > 0 ? parsedCollateralVal : undefined,
            notes: collateralNotes.trim() || undefined,
          },
        ]
      : undefined;
    const interestRate = parseStrictNumber(customInterestRate);
    const payment = parseStrictNumber(customPayment);
    setSaving(true);
    setSaveError('');
    try {
      const totalTerm = amortizationType === 'INDEFINITE' ? 1 : normalizeLoanTerm(term, termUnit);
      const created = await createLoan({
        clientId: selectedClient.id,
        productId: resolvedProduct.id,
        principal,
        interestRate: amortizationType === 'NO_INTEREST' ? 0 : (interestRate ?? undefined),
        term: totalTerm,
        startDate: historicalLoan ? loanStartDate : todayInOffice(),
        firstPaymentDate,
        portfolioId: selectedPortfolioId ?? undefined,
        amortizationType:
          amortizationType === 'SIMPLE'
            ? 'FIXED'
            : amortizationType === 'INDEFINITE'
              ? 'INDEFINITE'
              : 'REDUCING',
        paymentFrequency: toApiPaymentFrequency(paymentFrequency),
        customPayment: payment && payment > 0 ? payment : undefined,
        notes: purpose || undefined,
        operationType: operationType ?? undefined,
        sourceLoanIds: sourceLoanIds.length ? sourceLoanIds : undefined,
        paidInstallments: historicalLoan ? Number(paidInstallments || 0) : 0,
        paidLateFee: historicalLoan ? parseNumber(paidLateFee) : 0,
        lateFeeEnabled: isNoLateFeePortfolio(selectedPortfolio) ? false : lateFeeEnabled,
        lateFeeMode,
        lateFeeCalculation,
        lateFeeValue: parseNumber(lateFeeValue),
        lateFeeGraceDays: Number(lateFeeGraceDays),
        generateReceipt,
        prorateFirstPeriodInterest: options?.prorateFirstPeriodInterest ? true : undefined,
        ...(computedClosingAmount > 0
          ? closingFeeMode === 'RATE'
            ? { closingFeeRate: rawClosingVal, closingFeeAmount: computedClosingAmount }
            : { closingFeeAmount: computedClosingAmount }
          : {}),
        ...(skipNonWorkingDays ? { skipNonWorkingDays: true } : {}),
        ...(isAdmin && overrideCreditLimit ? { overrideCreditLimit: true } : {}),
        ...(guarantorName.trim() ? { guarantorName: guarantorName.trim() } : {}),
        ...(guarantorIdentification.trim()
          ? { guarantorIdentification: guarantorIdentification.trim() }
          : {}),
        ...(guarantorPhone.trim() ? { guarantorPhone: guarantorPhone.trim() } : {}),
        ...(guarantorRelation.trim() ? { guarantorRelation: guarantorRelation.trim() } : {}),
        ...(collateralsPayload ? { collaterals: collateralsPayload } : {}),
      });
      if (sourceRequestId) {
        await approveRequest(sourceRequestId).catch(() => undefined);
        invalidateClientCache('requests:all');
        invalidateClientCache('sidebar-requests-count');
      }
      invalidateAfterLoanMutation({ clientId: selectedClient.id, portfolioId: selectedPortfolioId });
      if (created.receipt) {
        setReceiptClientId(selectedClient.id);
        setCreatedReceipt(created.receipt);
      } else {
        router.push(`/clientes/${selectedClient.id}?_=${Date.now()}`);
      }
    } catch (error) {
      setSaveError(formatCreateLoanError(error));
    } finally {
      setSaving(false);
    }
  }

  useShortcutAction(
    'submit',
    () => {
      if (
        !saving &&
        selectedClient &&
        !selectedClient.blacklisted &&
        calculationReady &&
        resolvedProduct &&
        (!selectedPortfolioId || selectedPortfolio?.id === selectedPortfolioId)
      ) {
        void handleCreate({ prorateFirstPeriodInterest });
      }
    },
    { enabled: !loadingProducts && !productsError && !saving && !createdReceipt, priority: 10 },
  );

  return (
    <main className="min-h-screen w-full bg-page px-4 pb-12 pt-2 font-sans text-text-primary tabular-nums sm:px-6 xl:px-8">
      <div className="w-full min-w-0">
        <Header clientId={selectedClient?.id ?? null} sourceRequestId={sourceRequestId} />

        {loadingProducts && (
          <PagePanelSkeleton variant="form" tone="client" embedded label="Cargando formulario de préstamo" />
        )}

        {productsError && (
          <p
            role="alert"
            className="mb-6 rounded-2xl bg-state-danger-bg px-4 py-3 text-sm font-medium text-state-danger"
          >
            {productsError}
            <button
              type="button"
              className="ml-3 underline"
              onClick={() => {
                setLoadingProducts(true);
                setProductsError('');
                setProductsAttempt((value) => value + 1);
              }}
            >
              Reintentar
            </button>
          </p>
        )}

        {saveError && (
          <p
            role="alert"
            className="mb-6 rounded-2xl bg-state-danger-bg px-4 py-3 text-sm font-medium text-state-danger"
          >
            {saveError}
          </p>
        )}

        {!loadingProducts && !productsError && (
          <NewLoanStepTwo
            historicalLoan={historicalLoan}
            onHistoricalLoanChange={handleHistoricalLoanChange}
            loanStartDate={loanStartDate}
            onLoanStartDateChange={handleLoanStartDateChange}
            amount={amount}
            onAmountChange={handleAmountChange}
            onSelectClient={handleSelectClient}
            onTermChange={handleTermChange}
            selectedClient={selectedClient}
            term={term}
            paymentFrequency={paymentFrequency}
            onPaymentFrequencyChange={handlePaymentFrequencyChange}
            purpose={purpose}
            onPurposeChange={setPurpose}
            customInterestRate={customInterestRate}
            onCustomInterestRateChange={handleCustomInterestRateChange}
            customPayment={customPayment}
            onCustomPaymentChange={handleCustomPaymentChange}
            amortizationType={amortizationType}
            onAmortizationTypeChange={handleAmortizationTypeChange}
            firstPaymentDate={firstPaymentDate}
            onFirstPaymentDateChange={handleFirstPaymentDateChange}
            prorateFirstPeriodInterest={prorateFirstPeriodInterest}
            onProrateFirstPeriodInterestChange={setProrateFirstPeriodInterest}
            selectedPortfolioId={selectedPortfolioId}
            selectedPortfolio={selectedPortfolio}
            onSelectPortfolio={(id, portfolio) => {
              const previousPolicy = getPortfolioPolicy(selectedPortfolio);
              const nextPolicy = getPortfolioPolicy(portfolio);
              const wasSeasonal =
                previousPolicy.kind === 'REGALIA' || previousPolicy.kind === 'SUELDO_14';
              const isSeasonal =
                nextPolicy.kind === 'REGALIA' || nextPolicy.kind === 'SUELDO_14';
              setSelectedPortfolioId(id);
              setSelectedPortfolio(portfolio ?? null);
              if (isSeasonal && !wasSeasonal) {
                handleAmortizationTypeChange('INDEFINITE');
              }
            }}
            productAvailable={!!resolvedProduct}
            saving={saving}
            onSave={handleCreate}
            operationType={operationType}
            sourceLoanIds={sourceLoanIds}
            settlementTotal={settlementTotal}
            onApplyReplacement={handleApplyReplacement}
            paidInstallments={paidInstallments}
            onPaidInstallmentsChange={setPaidInstallments}
            paidLateFee={paidLateFee}
            onPaidLateFeeChange={setPaidLateFee}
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
            generateReceipt={generateReceipt}
            onGenerateReceiptChange={setGenerateReceipt}
            isAdmin={isAdmin}
            overrideCreditLimit={overrideCreditLimit}
            onOverrideCreditLimitChange={setOverrideCreditLimit}
            closingFeeMode={closingFeeMode}
            onClosingFeeModeChange={setClosingFeeMode}
            closingFeeInput={closingFeeInput}
            onClosingFeeInputChange={setClosingFeeInput}
            skipNonWorkingDays={skipNonWorkingDays}
            onSkipNonWorkingDaysChange={setSkipNonWorkingDays}
            guarantorName={guarantorName}
            onGuarantorNameChange={setGuarantorName}
            guarantorIdentification={guarantorIdentification}
            onGuarantorIdentificationChange={setGuarantorIdentification}
            guarantorPhone={guarantorPhone}
            onGuarantorPhoneChange={setGuarantorPhone}
            guarantorRelation={guarantorRelation}
            onGuarantorRelationChange={setGuarantorRelation}
            collateralType={collateralType}
            onCollateralTypeChange={setCollateralType}
            collateralDescription={collateralDescription}
            onCollateralDescriptionChange={setCollateralDescription}
            collateralIdentifier={collateralIdentifier}
            onCollateralIdentifierChange={setCollateralIdentifier}
            collateralEstimatedValue={collateralEstimatedValue}
            onCollateralEstimatedValueChange={setCollateralEstimatedValue}
            collateralNotes={collateralNotes}
            onCollateralNotesChange={setCollateralNotes}
          />
        )}
        {createdReceipt && (
          <LoanDisbursementReceiptModal
            onClose={() => {
              setCreatedReceipt(null);
              if (receiptClientId) router.push(`/clientes/${receiptClientId}?_=${Date.now()}`);
            }}
            receipt={createdReceipt}
          />
        )}
      </div>
    </main>
  );
}
