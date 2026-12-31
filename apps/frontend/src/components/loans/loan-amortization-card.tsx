'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { CalendarDays, Check } from 'lucide-react';
import { formatDop } from '@/lib/currency';
import { formatShortDate } from '@/lib/date-format';
import { getInstallmentIsoDate } from './new-loan-form.helpers';

export interface LoanAmortizationRow {
  number: number;
  payment: number;
  principal: number;
  interest: number;
  balance: number;
}

export interface LoanAmortizationCardProps {
  schedule: LoanAmortizationRow[];
  totalPayment: number;
  totalPrincipal: number;
  totalInterest: number;
  term: number;
  firstPaymentDate: string;
  paymentFrequency: 'MONTHLY' | 'FORTNIGHTLY' | 'WEEKLY';
  amortizationType?: 'SIMPLE' | 'INDEFINITE' | 'NO_INTEREST';
  paidInstallments: number;
}

const columns = 'grid grid-cols-[86px_minmax(112px,1.15fr)_repeat(4,minmax(92px,1fr))] gap-3';
const money = (value: number) => formatDop(value, { space: true, decimals: 2 });
const frequencyLabels = { MONTHLY: 'Mensual', FORTNIGHTLY: 'Quincenal', WEEKLY: 'Semanal' };
const modeLabels = {
  SIMPLE: 'Plan de cuotas',
  INDEFINITE: 'Interés por período',
  NO_INTEREST: 'Sin interés',
};

export function LoanAmortizationCard({
  schedule,
  totalPayment,
  totalPrincipal,
  totalInterest,
  term,
  firstPaymentDate,
  paymentFrequency,
  amortizationType = 'SIMPLE',
  paidInstallments,
}: LoanAmortizationCardProps) {
  const reducedMotion = useReducedMotion();
  const remainingBalance = amortizationType === 'INDEFINITE'
    ? schedule[schedule.length - 1]?.balance ?? 0
    : 0;
  const metrics = [
    { label: 'Capital', value: totalPrincipal, dot: 'bg-action-primary' },
    { label: 'Intereses', value: totalInterest, dot: 'bg-state-warning-dot' },
    { label: 'Total a pagar', value: totalPayment, dot: 'bg-state-success-dot' },
  ];

  return (
    <motion.section
      aria-label="Calendario de cuotas"
      initial={reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reducedMotion ? 0 : 0.3, ease: 'easeOut' }}
      className="overflow-hidden rounded-panel border border-border-soft/70 bg-card shadow-card dark:ring-1 dark:ring-white/5"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 pb-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
            <CalendarDays className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-bold tracking-tight text-text-primary">Calendario de cuotas</h2>
            <p className="mt-0.5 text-xs text-text-muted">
              {modeLabels[amortizationType]} · {frequencyLabels[paymentFrequency]}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary tabular-nums">
            {`${term} ${term === 1 ? 'cuota' : 'cuotas'}`}
          </span>
          {paidInstallments > 0 && (
            <span className="rounded-full bg-emerald-500/12 px-3 py-1 text-xs font-bold text-state-success tabular-nums">
              {`${paidInstallments} ${paidInstallments === 1 ? 'pagada' : 'pagadas'}`}
            </span>
          )}
        </div>
      </header>

      <dl className="grid grid-cols-1 gap-2.5 px-5 pb-4 sm:grid-cols-3">
        {metrics.map(({ label, value, dot }) => (
          <div key={label} className="rounded-2xl border border-border-soft/60 bg-surface-subtle/75 px-3.5 py-2.5">
            <dt className="flex items-center gap-1.5 text-xs font-medium text-text-secondary">
              <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${dot}`} />
              {label}
            </dt>
            <dd className="mt-1 text-sm font-bold text-text-primary tabular-nums">{money(value)}</dd>
          </div>
        ))}
      </dl>

      <div className="overflow-x-auto border-t border-border-soft/80" tabIndex={0} role="region" aria-label="Detalle de cuotas">
        {/* One horizontal canvas keeps the fixed total aligned with every column. */}
        <div className="min-w-[666px]" role="table" aria-label="Amortización del préstamo">
          <div className="max-h-[380px] overflow-y-auto" role="rowgroup">
            <div role="row" className={`${columns} sticky top-0 z-10 border-b border-border-soft bg-surface-subtle/95 px-5 py-2.5 text-[11px] font-bold tracking-[0.08em] text-text-muted uppercase backdrop-blur-sm`}>
              {['Cuota', 'Fecha', 'Interés', 'Capital', 'A pagar', 'Saldo'].map((label, index) => (
                <span key={label} role="columnheader" className={index > 1 ? 'text-right' : ''}>{label}</span>
              ))}
            </div>
            <div className="divide-y divide-border-soft/60">
              {schedule.map((row, index) => {
                const paid = index < paidInstallments;
                const date = formatShortDate(getInstallmentIsoDate(firstPaymentDate, row.number, paymentFrequency));
                return (
                  <div key={row.number} role="row" className={`${columns} items-center px-5 py-3 text-xs ${paid ? 'bg-emerald-500/[0.05]' : 'bg-card transition-colors hover:bg-surface-subtle/50'}`}>
                    <div role="cell">
                      <span
                        aria-label={paid ? `${row.number}/${term}, pagada` : undefined}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${paid ? 'bg-emerald-500/12 text-state-success' : 'bg-surface-subtle text-text-primary'}`}
                      >
                        {paid && <Check className="size-3 shrink-0" aria-hidden="true" />}
                        {`${row.number}/${term}`}
                      </span>
                    </div>
                    <span role="cell" className="whitespace-nowrap text-text-secondary tabular-nums">{date}</span>
                    <span role="cell" className="text-right font-semibold whitespace-nowrap text-amber-700 tabular-nums dark:text-amber-300">{money(row.interest)}</span>
                    <span role="cell" className="text-right font-semibold whitespace-nowrap text-primary tabular-nums">{money(row.principal)}</span>
                    <span role="cell" className="text-right font-bold whitespace-nowrap text-text-primary tabular-nums">{money(row.payment)}</span>
                    <span role="cell" className="text-right font-medium whitespace-nowrap text-text-secondary tabular-nums">{money(row.balance)}</span>
                  </div>
                );
              })}
            </div>
            {schedule.length === 0 && (
              <p className="px-5 py-8 text-sm text-text-muted" role="status">No hay cuotas para mostrar.</p>
            )}
          </div>
          <div data-summary="true" role="row" className={`${columns} sticky bottom-0 items-center border-t border-border-soft bg-surface-subtle/75 px-5 py-3 text-xs`}>
            <div role="cell"><span className="inline-flex rounded-full bg-primary-soft px-2.5 py-0.5 font-bold text-primary">Total</span></div>
            <span role="cell" className="text-text-muted">—</span>
            <span role="cell" className="text-right font-semibold whitespace-nowrap text-amber-700 tabular-nums dark:text-amber-300">{money(totalInterest)}</span>
            <span role="cell" className="text-right font-semibold whitespace-nowrap text-primary tabular-nums">{money(totalPrincipal)}</span>
            <span role="cell" className="text-right font-bold whitespace-nowrap text-text-primary tabular-nums">{money(totalPayment)}</span>
            <span role="cell" className="text-right font-medium whitespace-nowrap text-text-secondary tabular-nums">{money(remainingBalance)}</span>
          </div>
        </div>
      </div>
    </motion.section>
  );
}
