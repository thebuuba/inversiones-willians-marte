'use client';

import { useId, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AlertCircle, ChevronDown, History } from 'lucide-react';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import {
  PolymetField,
  PolymetPillGroup,
  polymetInputClass,
} from '@/components/ui/polymet-form-primitives';
import { formatCurrencyInput, formatDop } from '@/lib/currency';
import { cn } from '@/lib/utils';

export interface LoanLateFeeSectionProps {
  portfolioReady: boolean;
  noLateFeePortfolio: boolean;
  noLateFeeMessage?: string;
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
}

export interface LoanHistoricalSectionProps {
  historicalLoan: boolean;
  onHistoricalLoanChange: (value: boolean) => void;
  loanStartDate: string;
  onLoanStartDateChange: (value: string) => void;
  loanStartDateError?: string;
  paidInstallments: string;
  onPaidInstallmentsChange: (value: string) => void;
  paidInstallmentsError?: string;
  maxInstallments: number;
  paidPrincipal: number;
  paidInterest: number;
  paidLateFee: string;
  onPaidLateFeeChange: (value: string) => void;
}

const cardClass =
  'rounded-2xl border border-border-soft bg-card shadow-xs transition hover:border-primary/30';
const pillInputClass =
  'flex h-11 items-center gap-2 rounded-xl border border-border-soft/70 bg-surface-subtle px-3.5 text-sm text-text-secondary transition focus-within:border-primary focus-within:bg-card focus-within:ring-4 focus-within:ring-primary/12';
const bareInputClass =
  'h-full min-w-0 w-full bg-transparent font-medium text-text-primary tabular-nums outline-none placeholder:text-text-muted';
const focusClass =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25';

function OptionalSectionHeader({
  id,
  title,
  subtitle,
  icon,
  tone,
  enabled,
  disabled = false,
  open,
  onExpand,
  onToggle,
  status,
}: {
  id: string;
  title: string;
  subtitle: string;
  icon: ReactNode;
  tone: 'violet' | 'amber';
  enabled: boolean;
  disabled?: boolean;
  open: boolean;
  onExpand: () => void;
  onToggle: () => void;
  status?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 p-4">
      <button
        type="button"
        className={cn('flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left', focusClass)}
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        disabled={disabled || !enabled}
        onClick={onExpand}
      >
        <span
          aria-hidden="true"
          className={cn(
            'flex size-10 shrink-0 items-center justify-center rounded-full',
            tone === 'violet'
              ? 'bg-violet-500/12 text-violet-600 dark:text-violet-300'
              : 'bg-amber-400/20 text-amber-800 dark:text-amber-300',
          )}
        >
          {icon}
        </span>
        <span className="min-w-0">
          <span id={`${id}-title`} className="block text-sm font-bold text-text-primary">
            {title}
          </span>
          <span className="block truncate text-xs text-text-muted tabular-nums" title={subtitle}>
            {subtitle}
          </span>
        </span>
      </button>
      <div className="flex shrink-0 items-center gap-2.5">
        {status ?? (
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label={title}
            disabled={disabled}
            onClick={onToggle}
            className={cn(
              'flex h-6 w-11 items-center rounded-full p-0.5 transition-colors disabled:opacity-50',
              focusClass,
              enabled ? 'bg-action-primary' : 'bg-border-soft dark:bg-white/15',
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'size-5 rounded-full bg-white shadow-sm transition-transform motion-reduce:transition-none',
                enabled ? 'translate-x-5' : 'translate-x-0',
              )}
            />
          </button>
        )}
        <button
          type="button"
          aria-label={`${open ? 'Contraer' : 'Expandir'} ${title}`}
          aria-expanded={open}
          aria-controls={`${id}-panel`}
          disabled={disabled || !enabled}
          onClick={onExpand}
          className={cn(
            'flex size-8 items-center justify-center rounded-full bg-surface-subtle text-text-secondary transition hover:bg-primary-soft hover:text-primary disabled:opacity-50',
            focusClass,
          )}
        >
          <ChevronDown
            aria-hidden="true"
            className={cn('size-4 transition-transform motion-reduce:transition-none', open && 'rotate-180')}
          />
        </button>
      </div>
    </div>
  );
}

function OptionalSectionBody({
  id,
  open,
  children,
}: {
  id: string;
  open: boolean;
  children: ReactNode;
}) {
  const reducedMotion = useReducedMotion();

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          key={`${id}-panel`}
          id={`${id}-panel`}
          role="region"
          aria-labelledby={`${id}-title`}
          initial={{ opacity: 0, height: 0, overflow: 'hidden' }}
          animate={{ opacity: 1, height: 'auto', transitionEnd: { overflow: 'visible' } }}
          exit={{ opacity: 0, height: 0, overflow: 'hidden' }}
          transition={{ duration: reducedMotion ? 0 : 0.2 }}
        >
          <div className="space-y-4 border-t border-border-soft/80 px-4 pb-4 pt-4">
            {children}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function LoanLateFeeSection({
  portfolioReady,
  noLateFeePortfolio,
  noLateFeeMessage,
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
}: LoanLateFeeSectionProps) {
  const id = useId();
  const [expanded, setExpanded] = useState(true);
  const enabled = lateFeeEnabled && !noLateFeePortfolio;
  const open = portfolioReady && enabled && expanded;
  const valueSummary = lateFeeValue.trim()
    ? lateFeeCalculation === 'PERCENTAGE'
      ? `${lateFeeValue}%`
      : formatDop(lateFeeValue.replace(/,/g, ''), { space: true })
    : 'Configura el valor de mora';
  const subtitle = !portfolioReady
    ? 'Cargando política de la cartera…'
    : noLateFeePortfolio
      ? 'Fecha fija · Sin mora'
      : lateFeeEnabled
        ? `${valueSummary} ${lateFeeMode === 'DAILY' ? 'diaria' : 'por cuota'} · ${
            lateFeeGraceDays.trim()
              ? `tras ${lateFeeGraceDays} ${Number(lateFeeGraceDays) === 1 ? 'día' : 'días'}`
              : 'configura los días de gracia'
          }`
        : 'Desactivada';

  return (
    <section className={cardClass} aria-labelledby={`${id}-title`} aria-busy={!portfolioReady}>
      <OptionalSectionHeader
        id={id}
        title="Mora automática"
        subtitle={subtitle}
        icon={<AlertCircle className="size-5" />}
        tone="violet"
        enabled={enabled}
        disabled={!portfolioReady}
        open={open}
        onExpand={() => setExpanded(!expanded)}
        onToggle={() => {
          setExpanded(!lateFeeEnabled);
          onLateFeeEnabledChange(!lateFeeEnabled);
        }}
        status={noLateFeePortfolio ? (
          <span className="rounded-full bg-violet-500/10 px-2.5 py-1 text-xs font-semibold text-violet-700 dark:text-violet-300">
            Sin mora
          </span>
        ) : undefined}
      />
      {noLateFeePortfolio && (
        <div className="px-4 pb-4">
          <p
            role="status"
            className="rounded-xl border border-violet-500/15 bg-violet-500/10 px-3.5 py-2.5 text-xs font-semibold text-violet-700 dark:text-violet-300"
          >
            {noLateFeeMessage ?? 'Fecha fija · Sin mora (mora desactivada automáticamente para esta cartera)'}
          </p>
        </div>
      )}
      <OptionalSectionBody id={id} open={open}>
        <div className="grid gap-4 md:grid-cols-2">
          <PolymetField label="Modalidad">
            <PolymetPillGroup
              ariaLabel="Modalidad"
              value={lateFeeMode}
              options={[
                { value: 'PER_INSTALLMENT', label: 'Por cuota' },
                { value: 'DAILY', label: 'Diaria' },
              ]}
              onChange={(value) => onLateFeeModeChange(value === 'DAILY' ? 'DAILY' : 'PER_INSTALLMENT')}
            />
          </PolymetField>
          <PolymetField label="Tipo de cálculo">
            <PolymetPillGroup
              ariaLabel="Tipo de cálculo"
              value={lateFeeCalculation}
              options={[
                { value: 'PERCENTAGE', label: 'Porcentaje' },
                { value: 'AMOUNT', label: 'Monto fijo' },
              ]}
              onChange={(value) => onLateFeeCalculationChange(value === 'AMOUNT' ? 'AMOUNT' : 'PERCENTAGE')}
            />
          </PolymetField>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <PolymetField
            label={lateFeeCalculation === 'PERCENTAGE' ? 'Porcentaje de mora' : 'Monto de mora'}
            htmlFor={`${id}-value`}
          >
            <div className={pillInputClass}>
              {lateFeeCalculation === 'AMOUNT' && <span aria-hidden="true">RD$</span>}
              <input
                id={`${id}-value`}
                type="text"
                inputMode="decimal"
                className={bareInputClass}
                value={lateFeeValue}
                onChange={(event) => onLateFeeValueChange(event.target.value)}
              />
              {lateFeeCalculation === 'PERCENTAGE' && <span aria-hidden="true">%</span>}
            </div>
          </PolymetField>
          <PolymetField label="Aplicar luego de" htmlFor={`${id}-grace`}>
            <div className={pillInputClass}>
              <input
                id={`${id}-grace`}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                className={bareInputClass}
                value={lateFeeGraceDays}
                onChange={(event) => onLateFeeGraceDaysChange(event.target.value.replace(/\D/g, ''))}
              />
              <span aria-hidden="true">días</span>
            </div>
          </PolymetField>
        </div>
      </OptionalSectionBody>
    </section>
  );
}

export function LoanHistoricalSection({
  historicalLoan,
  onHistoricalLoanChange,
  loanStartDate,
  onLoanStartDateChange,
  loanStartDateError,
  paidInstallments,
  onPaidInstallmentsChange,
  paidInstallmentsError,
  maxInstallments,
  paidPrincipal,
  paidInterest,
  paidLateFee,
  onPaidLateFeeChange,
}: LoanHistoricalSectionProps) {
  const id = useId();
  const [expanded, setExpanded] = useState(true);
  const open = historicalLoan && expanded;
  const subtitle = historicalLoan
    ? loanStartDate && paidInstallments.trim()
      ? `${paidInstallments} ${Number(paidInstallments) === 1 ? 'cuota cobrada' : 'cuotas cobradas'} · desde ${loanStartDate}`
      : 'Activo · registra fecha y cuotas'
    : 'Registra fecha real y cuotas ya cobradas';

  return (
    <section className={cardClass} aria-labelledby={`${id}-title`}>
      <OptionalSectionHeader
        id={id}
        title="Préstamo histórico"
        subtitle={subtitle}
        icon={<History className="size-5" />}
        tone="amber"
        enabled={historicalLoan}
        open={open}
        onExpand={() => setExpanded(!expanded)}
        onToggle={() => {
          setExpanded(!historicalLoan);
          onHistoricalLoanChange(!historicalLoan);
        }}
      />
      <OptionalSectionBody id={id} open={open}>
        <div className="grid gap-4 md:grid-cols-3">
          <div aria-describedby={loanStartDateError ? `${id}-date-error` : undefined}>
            <PolymetField label="Fecha de entrega" htmlFor={`${id}-date`}>
              <DatePickerInput
                id={`${id}-date`}
                value={loanStartDate}
                onChange={onLoanStartDateChange}
                invalid={Boolean(loanStartDateError)}
                className={`${polymetInputClass} tabular-nums`}
              />
              {loanStartDateError && (
                <p id={`${id}-date-error`} role="alert" className="text-xs text-state-danger">
                  {loanStartDateError}
                </p>
              )}
            </PolymetField>
          </div>
          <PolymetField label="Cuotas cobradas" htmlFor={`${id}-installments`}>
            <input
              id={`${id}-installments`}
              type="number"
              min={0}
              max={maxInstallments}
              step={1}
              className={cn(polymetInputClass, 'tabular-nums', paidInstallmentsError && 'border-state-danger')}
              value={paidInstallments}
              onChange={(event) => onPaidInstallmentsChange(event.target.value)}
              aria-invalid={Boolean(paidInstallmentsError)}
              aria-describedby={paidInstallmentsError ? `${id}-installments-error` : undefined}
            />
            {paidInstallmentsError && (
              <p id={`${id}-installments-error`} role="alert" className="text-xs text-state-danger">
                {paidInstallmentsError}
              </p>
            )}
          </PolymetField>
          <PolymetField label="Mora pagada" htmlFor={`${id}-paid-late-fee`}>
            <div className={pillInputClass}>
              <span aria-hidden="true">RD$</span>
              <input
                id={`${id}-paid-late-fee`}
                type="text"
                inputMode="decimal"
                className={bareInputClass}
                value={formatCurrencyInput(paidLateFee)}
                onChange={(event) => onPaidLateFeeChange(event.target.value.replace(/,/g, ''))}
              />
            </div>
          </PolymetField>
        </div>
        <dl className="grid grid-cols-2 gap-3">
          {[
            { label: 'Capital pagado', value: paidPrincipal },
            { label: 'Interés pagado', value: paidInterest },
          ].map((metric) => (
            <div key={metric.label} className="min-w-0 rounded-xl border border-border-soft/60 bg-surface-subtle/75 px-3.5 py-2.5">
              <dt className="text-xs text-text-muted">{metric.label}</dt>
              <dd className="mt-1 break-words text-sm font-bold text-text-primary tabular-nums">
                {Number.isFinite(metric.value) ? formatDop(metric.value, { space: true, decimals: 2 }) : '—'}
              </dd>
            </div>
          ))}
        </dl>
      </OptionalSectionBody>
    </section>
  );
}
