'use client';

import { Scale } from 'lucide-react';
import type { LoanPayoffQuote, PayoffStrategy } from '@inversiones/shared';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { fmt } from './loan-payment-picker';
import type { computePayoffEconomics } from './payoff-assistant.helpers';

const cents = (value: number) => Math.round(value * 100);

export function LoanPayoffAssistantCard({
  payoffQuote,
  payoffEconomics,
  payoffStrategy,
  amountNumber,
  payoffMin,
  payoffMax,
  onExitPayoffMode,
  onApplyPayoffStrategy,
  onChooseCustomPayoff,
}: {
  payoffQuote: LoanPayoffQuote;
  payoffEconomics: ReturnType<typeof computePayoffEconomics>;
  payoffStrategy: PayoffStrategy;
  amountNumber: number;
  payoffMin: number;
  payoffMax: number;
  onExitPayoffMode: () => void;
  onApplyPayoffStrategy: (strategy: 'FAIR_DAILY' | 'PROTECTED_MINIMUM') => void;
  onChooseCustomPayoff: () => void;
}) {
  const payoffFairTotal = Number(payoffQuote.fairTotalToPay ?? payoffQuote.totalToPay);
  const payoffWaivedInterest = Math.max(
    0,
    cents(payoffFairTotal - payoffEconomics.payoffAmount) / 100,
  );
  const payoffHealth = payoffEconomics.health;
  const payoffOwnerTone =
    payoffHealth === 'below_capital'
      ? 'border-state-danger/30 bg-state-danger-bg'
      : payoffHealth === 'discounted'
        ? 'border-state-warning/30 bg-state-warning-bg'
        : 'border-state-success/30 bg-state-success-bg';
  const payoffOwnerAccent =
    payoffHealth === 'below_capital'
      ? 'text-state-danger'
      : payoffHealth === 'discounted'
        ? 'text-state-warning'
        : 'text-state-success';
  const payoffHealthLabel =
    payoffHealth === 'below_capital'
      ? 'Bajo capital'
      : payoffHealth === 'discounted'
        ? 'Con descuento'
        : 'Óptimo';

  return (
    <section
      aria-live="polite"
      aria-label="Asistente inteligente de saldo justo"
      className="space-y-4 rounded-2xl border border-primary-border bg-primary-soft/40 p-4 sm:p-5"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="flex items-center gap-2 text-[13px] font-bold text-text-primary">
              <span className="flex size-8 items-center justify-center rounded-full bg-action-primary text-action-foreground shadow-action">
                <Scale className="size-4" aria-hidden="true" />
              </span>
              Saldo justo
            </h3>
            <span className="rounded-full bg-card px-2.5 py-1 text-xs font-semibold text-text-secondary tabular-nums">
              {payoffQuote.elapsedLoanDays} días transcurridos
            </span>
          </div>
          <p className="text-xs text-text-secondary">
            Elige cuánto interés corrido cobrar hoy; el préstamo se cierra en su totalidad.
          </p>
        </div>
        <button
          type="button"
          onClick={onExitPayoffMode}
          className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-text-secondary transition hover:bg-card hover:text-primary focus-visible:outline-primary"
        >
          Salir de pronto pago
        </button>
      </header>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {payoffEconomics.hasProtectionTier && (
          <button
            type="button"
            aria-pressed={payoffStrategy === 'PROTECTED_MINIMUM'}
            onClick={() => onApplyPayoffStrategy('PROTECTED_MINIMUM')}
            className={`rounded-2xl border p-3 text-left transition focus-visible:outline-primary ${
              payoffStrategy === 'PROTECTED_MINIMUM'
                ? 'border-primary bg-card shadow-soft ring-2 ring-primary/20'
                : 'border-border-soft bg-card/70 hover:border-primary/40'
            }`}
          >
            <span className="flex flex-wrap items-center gap-2 text-xs font-bold text-text-primary">
              <span>Protegido (mín. {payoffQuote.minInterestDays} días)</span>
              {payoffQuote.recommendedStrategy === 'PROTECTED_MINIMUM' && (
                <span className="rounded-full bg-state-success-bg px-2 py-0.5 text-xs font-bold text-state-success">
                  Recomendado
                </span>
              )}
            </span>
            <ScaledMoney
              value={Number(payoffQuote.protectedTotalToPay)}
              decimals={2}
              className="mt-1.5 block text-sm font-bold text-text-primary"
            />
          </button>
        )}
        <button
          type="button"
          aria-pressed={payoffStrategy === 'FAIR_DAILY'}
          onClick={() => onApplyPayoffStrategy('FAIR_DAILY')}
          className={`rounded-2xl border p-3 text-left transition focus-visible:outline-primary ${
            payoffStrategy === 'FAIR_DAILY'
              ? 'border-primary bg-card shadow-soft ring-2 ring-primary/20'
              : 'border-border-soft bg-card/70 hover:border-primary/40'
          }`}
        >
          <span className="flex flex-wrap items-center gap-2 text-xs font-bold text-text-primary">
            <span>Justo al día ({payoffQuote.daysGenerated}d)</span>
            {payoffQuote.recommendedStrategy === 'FAIR_DAILY' && (
              <span className="rounded-full bg-state-success-bg px-2 py-0.5 text-xs font-bold text-state-success">
                Recomendado
              </span>
            )}
          </span>
          <ScaledMoney
            value={Number(payoffQuote.fairTotalToPay ?? payoffQuote.totalToPay)}
            decimals={2}
            className="mt-1.5 block text-sm font-bold text-text-primary"
          />
        </button>
        <button
          type="button"
          aria-pressed={payoffStrategy === 'CUSTOM_AGREED'}
          onClick={onChooseCustomPayoff}
          className={`rounded-2xl border p-3 text-left transition focus-visible:outline-primary ${
            payoffStrategy === 'CUSTOM_AGREED'
              ? 'border-primary bg-card shadow-soft ring-2 ring-primary/20'
              : 'border-border-soft bg-card/70 hover:border-primary/40'
          }`}
        >
          <span className="block text-xs font-bold text-text-primary">Monto acordado</span>
          <span className="mt-1 block text-xs text-text-secondary">
            Escribe el monto entre {fmt(payoffMin)} y {fmt(payoffMax)}.
          </span>
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-card px-3 py-2 text-xs font-semibold text-text-secondary shadow-soft">
        <span>Ya pagado:</span>
        <ScaledMoney
          value={payoffEconomics.totalPaidSoFar}
          decimals={2}
          className="text-text-primary"
        />
        <span aria-hidden="true">+</span>
        <span>Hoy:</span>
        <ScaledMoney
          value={payoffEconomics.payoffAmount}
          decimals={2}
          className="text-text-primary"
        />
        <span aria-hidden="true">=</span>
        <span>Total</span>
        <ScaledMoney
          value={payoffEconomics.totalReceived}
          decimals={2}
          className="font-bold text-primary"
        />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className={`rounded-2xl border p-3 ${payoffOwnerTone}`}>
          <p
            className={`flex items-center justify-between gap-2 text-xs font-bold uppercase tracking-wide ${payoffOwnerAccent}`}
          >
            <span>Dueño</span>
            <span className="rounded-full bg-card/70 px-2 py-0.5 text-xs font-semibold normal-case tracking-normal">
              {payoffHealthLabel}
            </span>
          </p>
          <dl className="mt-2 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-text-secondary">Capital recuperado 100%</dt>
              <dd className="font-bold text-text-primary">
                <ScaledMoney value={payoffEconomics.originalPrincipal} decimals={2} />
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-text-secondary">Ganancia neta</dt>
              <dd className={`text-right font-bold ${payoffOwnerAccent}`}>
                <ScaledMoney value={payoffEconomics.ownerNetProfit} decimals={2} />
                <span className="ml-1 inline-block text-xs font-semibold text-text-secondary tabular-nums">
                  ~{payoffEconomics.ownerMonthlyYieldPct.toFixed(1)}%/mes
                </span>
              </dd>
            </div>
          </dl>
          {payoffEconomics.health === 'discounted' && (
            <p className="mt-2 rounded-xl bg-card/70 px-2.5 py-1.5 text-xs font-semibold text-state-warning">
              Descuenta <ScaledMoney value={payoffWaivedInterest} decimals={2} /> del interés
              ya corrido.
            </p>
          )}
        </div>
        <div className="rounded-2xl border border-primary-border bg-primary-soft p-3">
          <p className="text-xs font-bold uppercase tracking-wide text-primary">
            Cliente
          </p>
          <div className="mt-2 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-text-secondary">Ahorro frente al contrato</span>
              <span className="font-bold text-primary">
                <ScaledMoney value={payoffEconomics.clientSavings} decimals={2} />
              </span>
            </div>
            <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-xl bg-card/70 px-2.5 py-1.5 text-text-secondary">
              <span>Capital</span>
              <ScaledMoney
                value={Number(payoffQuote.capitalOutstanding)}
                decimals={2}
                className="font-semibold text-text-primary"
              />
              <span aria-hidden="true">·</span>
              <span>Interés hoy</span>
              <ScaledMoney
                value={payoffEconomics.agreedInterestToday}
                decimals={2}
                className="font-semibold text-text-primary"
              />
              {Number(payoffQuote.fees) > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Mora</span>
                  <ScaledMoney
                    value={Number(payoffQuote.fees)}
                    decimals={2}
                    className="font-semibold text-state-danger"
                  />
                </>
              )}
            </p>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-primary-border pt-3 text-sm font-bold">
        <span>Total a saldar hoy</span>
        <ScaledMoney
          value={amountNumber}
          decimals={2}
          className="text-base text-primary"
        />
      </div>
    </section>
  );
}
