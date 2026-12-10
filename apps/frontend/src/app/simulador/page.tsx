'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowRight, Calculator } from 'lucide-react';
import { computeSchedule } from '@/components/loans/new-loan-form.helpers';
import { formatDop } from '@/lib/currency';
import { Card } from '@/components/ui/card';
import { PanelHeader } from '@/components/ui/panel-header';

const inputClass =
  'mt-1.5 h-10 w-full rounded-xl border border-border-strong-ui bg-surface-subtle px-3.5 text-sm font-medium text-text-primary tabular-nums outline-none transition focus:border-primary focus:bg-card focus:ring-2 focus:ring-primary-soft';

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
    <div className="min-h-screen w-full space-y-4 bg-page px-4 pb-10 pt-2 text-text-primary sm:px-6">
      <PanelHeader
        eyebrow="Herramientas"
        title="Simulador de préstamo"
        description="Calcula cuotas, interés total y tabla de amortización antes de crear un préstamo."
        actions={
          <Link
            href="/prestamos/nuevo"
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-text-primary px-4 text-xs font-semibold text-text-inverse transition hover:opacity-90"
          >
            Crear préstamo real
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Card className="h-fit p-5 sm:p-6 xl:col-span-4">
          <div className="mb-4 flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-soft text-primary">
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
            <p className="mt-4 rounded-xl bg-danger-bg px-3 py-2 text-xs font-semibold text-danger">
              Ingresa un monto, tasa y número de cuotas válidos (máximo 360).
            </p>
          )}

          <div className="iwm-cash-card-gradient mt-5 rounded-2xl p-4 text-white">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-white/85">
              Cuota estimada
            </p>
            <p className="mt-1 text-[28px] font-bold leading-none tracking-[-0.03em] tabular-nums">
              {formatDop(Number(result?.payment ?? 0), { decimals: 2 })}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-black/15 px-3 py-2">
                <p className="text-[10.5px] text-white/80">Interés total</p>
                <p className="mt-0.5 text-xs font-bold tabular-nums">
                  {formatDop(Number(result?.totalInterest ?? 0), { decimals: 2 })}
                </p>
              </div>
              <div className="rounded-xl bg-black/15 px-3 py-2">
                <p className="text-[10.5px] text-white/80">Total a pagar</p>
                <p className="mt-0.5 text-xs font-bold tabular-nums">
                  {formatDop(Number(result?.totalPayment ?? 0), { decimals: 2 })}
                </p>
              </div>
            </div>
          </div>
        </Card>

        <Card className="overflow-hidden xl:col-span-8">
          <div className="border-b border-border-soft px-5 py-4">
            <h2 className="text-[15px] font-semibold text-text-primary">Tabla de amortización</h2>
            <p className="text-xs text-text-muted">
              Simulación referencial — no crea préstamos ni modifica saldos.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[500px] text-left text-sm">
              <thead className="bg-surface-subtle text-xs font-semibold text-text-muted">
                <tr>
                  <th className="px-5 py-3">Cuota</th>
                  <th className="px-5 py-3 text-right">Pago</th>
                  <th className="px-5 py-3 text-right">Capital</th>
                  <th className="px-5 py-3 text-right">Interés</th>
                  <th className="px-5 py-3 text-right">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-soft tabular-nums">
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
