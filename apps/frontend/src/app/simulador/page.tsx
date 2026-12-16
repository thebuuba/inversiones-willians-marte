'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowRight, Calculator, CalendarDays } from 'lucide-react';
import { computeSchedule } from '@/components/loans/new-loan-form.helpers';
import { formatDop } from '@/lib/currency';
import { Card } from '@/components/ui/card';
import { polymetInputClass } from '@/components/ui/polymet-form-primitives';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { cn } from '@/lib/utils';

const inputClass =
  cn(polymetInputClass, 'mt-1.5 rounded-full tabular-nums');

export default function SimuladorPage() {
  const [principal, setPrincipal] = useState('25000');
  const [rate, setRate] = useState('10');
  const [installments, setInstallments] = useState('12');
  const amount = Number(principal);
  const periodicRate = Number(rate);
  const term = Number(installments);
  const valid =
    Number.isFinite(amount) &&
    amount > 0 &&
    Number.isFinite(periodicRate) &&
    periodicRate >= 0 &&
    Number.isInteger(term) &&
    term > 0 &&
    term <= 360;

  const result = useMemo(
    () =>
      valid
        ? computeSchedule(amount, periodicRate, term, periodicRate === 0 ? 'NO_INTEREST' : 'SIMPLE')
        : null,
    [amount, periodicRate, term, valid],
  );

  return (
    <div className="min-h-screen w-full space-y-6 bg-page px-4 pb-10 pt-2 text-text-primary sm:px-6">
      <header className="iwm-client-hero-gradient rounded-panel p-6 text-white shadow-xl shadow-teal-900/20">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Simulador</h1>
            <p className="mt-2 text-sm text-white/80">
              Explora cuotas, intereses y el plan de pagos de tu próximo préstamo.
            </p>
          </div>
          <Link
            href="/prestamos/nuevo"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-bold text-primary shadow-soft transition hover:bg-white/90"
          >
            Crear préstamo real
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        <Card className="rounded-panel bg-card p-6 shadow-card xl:col-span-4">
          <div className="mb-4 flex items-center gap-2.5">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
              <Calculator className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-[15px] font-semibold text-text-primary">Parámetros</h2>
              <p className="text-xs text-text-muted">Ajusta monto, tasa y plazo</p>
            </div>
          </div>

          <div className="space-y-4">
            <label className="block text-xs font-semibold text-text-secondary">
              Monto (RD$)
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={principal}
                onChange={(e) => setPrincipal(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block text-xs font-semibold text-text-secondary">
              Interés por cuota (%)
              <input
                type="number"
                min="0"
                step="0.01"
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block text-xs font-semibold text-text-secondary">
              Número de cuotas
              <input
                type="number"
                min="1"
                max="360"
                step="1"
                value={installments}
                onChange={(e) => setInstallments(e.target.value)}
                className={inputClass}
              />
            </label>
          </div>

          {!valid && (
            <p role="alert" className="mt-4 rounded-2xl bg-state-danger-bg px-4 py-3 text-xs font-semibold text-state-danger">
              Ingresa un monto, tasa y número de cuotas válidos (máximo 360).
            </p>
          )}

          <div className="iwm-client-hero-gradient mt-6 rounded-panel p-5 text-white shadow-card" aria-live="polite">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-white/85">
              Cuota estimada
            </p>
            <p className="mt-1 text-[28px] font-bold leading-none tracking-[-0.03em] tabular-nums">
              {result ? <ScaledMoney value={Number(result.payment)} decimals={2} /> : '—'}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="min-w-0 rounded-2xl bg-white/12 px-3 py-3">
                <p className="text-[10.5px] text-white/80">Interés total</p>
                <p className="mt-0.5 text-xs font-bold tabular-nums">
                  {result ? <ScaledMoney value={Number(result.totalInterest)} decimals={2} /> : '—'}
                </p>
              </div>
              <div className="min-w-0 rounded-2xl bg-white/12 px-3 py-3">
                <p className="text-[10.5px] text-white/80">Total a pagar</p>
                <p className="mt-0.5 text-xs font-bold tabular-nums">
                  {result ? <ScaledMoney value={Number(result.totalPayment)} decimals={2} /> : '—'}
                </p>
              </div>
            </div>
          </div>
        </Card>

        <Card className="overflow-hidden rounded-panel bg-card shadow-card xl:col-span-8">
          <div className="flex items-center gap-3 border-b border-border-soft p-6">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
              <CalendarDays className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-[15px] font-bold text-text-primary">Tabla de amortización</h2>
              <p className="mt-1 text-xs text-text-muted">
                Simulación referencial — no crea préstamos ni modifica saldos.
              </p>
            </div>
          </div>
          <div className="max-h-[560px] overflow-auto" tabIndex={0} role="region" aria-label="Tabla de amortización">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead className="sticky top-0 z-10 bg-surface-subtle text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                <tr>
                  <th className="px-5 py-3">Cuota</th>
                  <th className="px-5 py-3 text-right">Pago</th>
                  <th className="px-5 py-3 text-right">Capital</th>
                  <th className="px-5 py-3 text-right">Interés</th>
                  <th className="px-5 py-3 text-right">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-soft tabular-nums">
                {!result && (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-text-muted">
                      Completa los parámetros con valores válidos para ver las cuotas.
                    </td>
                  </tr>
                )}
                {result?.schedule.map((row) => (
                  <tr key={row.number} className="hover:bg-surface-subtle/60">
                    <td className="px-5 py-2.5 font-semibold text-text-primary">#{row.number}</td>
                    <td className="px-5 py-2.5 text-right font-semibold text-text-primary">
                      {formatDop(row.payment, { decimals: 2 })}
                    </td>
                    <td className="px-5 py-2.5 text-right text-text-secondary">
                      {formatDop(row.principal, { decimals: 2 })}
                    </td>
                    <td className="px-5 py-2.5 text-right text-primary">
                      {formatDop(row.interest, { decimals: 2 })}
                    </td>
                    <td className="px-5 py-2.5 text-right font-medium text-text-primary">
                      {formatDop(row.balance, { decimals: 2 })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}
