'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowRight, Calculator, CalendarDays } from 'lucide-react';
import { LoanAmortizationCard } from '@/components/loans/loan-amortization-card';
import {
  computeSchedule,
  getPeriodicInterestRate,
  type LoanPaymentFrequency,
} from '@/components/loans/new-loan-form.helpers';
import { getNextMonthIsoDate } from '@/components/ui/date-picker.helpers';
import { PolymetPillGroup, polymetInputClass } from '@/components/ui/polymet-form-primitives';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { cn } from '@/lib/utils';

const amountPresets = [10000, 25000, 50000, 100000] as const;
const inputClass = cn(polymetInputClass, 'mt-1.5 tabular-nums');

export default function SimuladorPage() {
  const [principal, setPrincipal] = useState('25000');
  const [rate, setRate] = useState('10');
  const [installments, setInstallments] = useState('12');
  const [amortizationType, setAmortizationType] = useState<'SIMPLE' | 'NO_INTEREST'>('SIMPLE');
  const [frequency, setFrequency] = useState<LoanPaymentFrequency>('MONTHLY');
  const [defaultFirstDate] = useState(() => getNextMonthIsoDate());
  const amount = Number(principal);
  const periodicRate = amortizationType === 'NO_INTEREST' ? 0 : Number(rate);
  const term = Number(installments);
  const valid =
    Number.isFinite(amount) && amount > 0 &&
    (amortizationType === 'NO_INTEREST' || rate.trim() !== '') &&
    Number.isFinite(periodicRate) && periodicRate >= 0 &&
    Number.isInteger(term) && term > 0 && term <= 360 &&
    Number.isFinite(amount * (1 + periodicRate / 100) * term);

  const result = useMemo(
    () => valid
      ? computeSchedule(amount, getPeriodicInterestRate(periodicRate, frequency), term, amortizationType)
      : null,
    [amount, periodicRate, frequency, term, amortizationType, valid],
  );

  return (
    <div className="min-h-screen w-full space-y-6 bg-page px-4 pb-10 pt-2 text-text-primary sm:px-6">
      <header className="iwm-client-hero-gradient rounded-panel p-6 text-white shadow-xl shadow-teal-900/20">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Simulador</h1>
            <p className="mt-2 text-sm text-white/80">Explora las condiciones y visualiza cada cuota antes de prestar.</p>
          </div>
          <Link href="/prestamos/nuevo" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-bold text-teal-900 shadow-soft transition hover:bg-white/90">
            Crear préstamo real <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[400px_minmax(0,1fr)]">
        <div className="space-y-5 xl:sticky xl:top-[84px]">
          <section aria-labelledby="simulator-conditions" className="rounded-panel bg-card p-6 shadow-card border border-border-soft/70 dark:ring-1 dark:ring-white/5">
            <div className="mb-6 flex items-center gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                <Calculator className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h2 id="simulator-conditions" className="text-[15px] font-bold">Condiciones a simular</h2>
                <p className="mt-1 text-xs text-text-muted">Ajusta tu próximo plan de pagos</p>
              </div>
            </div>
            <div className="space-y-5">
              <fieldset className="space-y-2">
                <legend className="mb-2 text-xs font-semibold text-text-secondary">Amortización</legend>
                <PolymetPillGroup
                  ariaLabel="Amortización"
                  options={[{ value: 'SIMPLE', label: 'Interés simple' }, { value: 'NO_INTEREST', label: 'Sin interés' }]}
                  value={amortizationType}
                  onChange={(next) => {
                    if (next === 'SIMPLE' || next === 'NO_INTEREST') setAmortizationType(next);
                  }}
                />
              </fieldset>
              <fieldset className="space-y-2">
                <legend className="mb-2 text-xs font-semibold text-text-secondary">Frecuencia</legend>
                <PolymetPillGroup
                  ariaLabel="Frecuencia de pago"
                  options={[
                    { value: 'MONTHLY', label: 'Mensual' },
                    { value: 'FORTNIGHTLY', label: 'Quincenal' },
                    { value: 'WEEKLY', label: 'Semanal' },
                  ]}
                  value={frequency}
                  onChange={(next) => {
                    if (next === 'MONTHLY' || next === 'FORTNIGHTLY' || next === 'WEEKLY') setFrequency(next);
                  }}
                />
              </fieldset>
              <div>
                <label className="block text-xs font-semibold text-text-secondary">
                  Monto (RD$)
                  <input type="number" min="0.01" step="0.01" value={principal} onChange={(e) => setPrincipal(e.target.value)} className={inputClass} />
                </label>
                <div role="group" aria-label="Montos sugeridos" className="mt-2.5 flex flex-wrap gap-2">
                  {amountPresets.map((preset) => (
                    <button key={preset} type="button" aria-pressed={amount === preset} onClick={() => setPrincipal(String(preset))} className={cn('min-h-9 rounded-full px-3 py-2 text-xs font-semibold tabular-nums transition', amount === preset ? 'bg-action-primary text-action-foreground shadow-action' : 'bg-surface-subtle text-text-secondary hover:bg-primary-soft hover:text-primary')}>
                      RD$ {preset.toLocaleString('en-US')}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-text-secondary">
                  Tasa mensual (%)
                  <input type="number" min="0" step="0.01" value={amortizationType === 'NO_INTEREST' ? '0' : rate} disabled={amortizationType === 'NO_INTEREST'} onChange={(e) => setRate(e.target.value)} className={cn(inputClass, 'disabled:cursor-not-allowed disabled:opacity-60')} />
                </label>
                <label className="block text-xs font-semibold text-text-secondary">
                  Cuotas
                  <input type="number" min="1" max="360" step="1" value={installments} onChange={(e) => setInstallments(e.target.value)} className={inputClass} />
                </label>
              </div>
              {!valid && <p role="alert" className="rounded-2xl bg-state-danger-bg p-3 text-xs font-semibold text-state-danger">Ingresa un monto positivo, una tasa válida y entre 1 y 360 cuotas.</p>}
            </div>
          </section>

          <section aria-label="Resultado de la simulación" className="iwm-client-hero-gradient rounded-panel p-5 text-white shadow-xl shadow-teal-900/20" aria-live="polite">
            <p className="text-xs font-semibold text-white/85">Cuota estimada</p>
            <p className="mt-2 break-words text-3xl font-bold tracking-tight tabular-nums">
              {result ? <ScaledMoney value={result.payment} decimals={2} /> : '—'}
            </p>
            <dl className="mt-5 grid grid-cols-2 gap-2.5">
              {[
                { label: 'Interés total', value: result?.totalInterest },
                { label: 'Total a pagar', value: result?.totalPayment },
              ].map(({ label, value }) => (
                <div key={label} className="min-w-0 rounded-2xl bg-white/12 p-3 backdrop-blur-sm">
                  <dt className="text-xs text-white/80">{label}</dt>
                  <dd className="mt-1 break-words text-sm font-bold tabular-nums">{value === undefined ? '—' : <ScaledMoney value={value} decimals={2} />}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-xs leading-relaxed text-white/80">Simulación referencial. No crea préstamos ni modifica saldos.</p>
          </section>
        </div>

        <div className="min-w-0">
          {valid && result ? (
            <LoanAmortizationCard
              schedule={result.schedule}
              totalPayment={result.totalPayment}
              totalPrincipal={result.totalPrincipal}
              totalInterest={result.totalInterest}
              term={term}
              firstPaymentDate={defaultFirstDate}
              paymentFrequency={frequency}
              amortizationType={amortizationType}
              paidInstallments={0}
            />
          ) : (
            <section role="status" className="rounded-panel bg-card p-10 text-center shadow-card border border-border-soft/70 dark:ring-1 dark:ring-white/5">
              <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-primary-soft text-primary"><CalendarDays className="size-6" aria-hidden="true" /></span>
              <h2 className="mt-4 text-[15px] font-bold">Tu calendario empieza aquí</h2>
              <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-text-muted">Completa las condiciones con valores válidos para ver las fechas, el capital y el interés de cada cuota.</p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
