'use client';

import {
  AlertTriangle,
  ArrowLeftRight,
  Banknote,
  CircleHelp,
  CreditCard,
  FileText,
  Printer,
  type LucideIcon,
} from 'lucide-react';
import type { CashLedgerDay } from '@/lib/api/cash';
import { formatDop, formatSignedDop } from '@/lib/currency';
import { cn } from '@/lib/utils';
import { BentoCard, Skeleton } from './cash-bento';
import { groupMovementsByMethod, type PaymentMethod } from './cash-utils';

const METHOD_ICONS: Record<PaymentMethod, LucideIcon> = {
  Efectivo: Banknote,
  Transferencia: ArrowLeftRight,
  Cheque: FileText,
  Tarjeta: CreditCard,
  'Sin especificar': CircleHelp,
};

function netLabel(value: number) {
  if (Math.abs(value) < 0.005) return formatDop(0, { decimals: 2 });
  return formatSignedDop(Math.abs(value), { decimals: 2, negative: value < 0 });
}

interface CashClosingSummaryProps {
  ledger: CashLedgerDay;
  loading: boolean;
  error: string;
  onPrint: () => void;
  onRetry: () => void;
}

export function CashClosingSummary({
  ledger,
  loading,
  error,
  onPrint,
  onRetry,
}: CashClosingSummaryProps) {
  const { totals } = ledger;
  const methods = groupMovementsByMethod(ledger.movements);
  const externalMovements = ledger.movements.filter((movement) => !movement.affectsBalance);
  const externalAmount = externalMovements.reduce((sum, movement) => sum + movement.amount, 0);
  const finalBalance = totals.openingBalance + totals.income - totals.expense;

  return (
    <BentoCard className="flex flex-col p-5 xl:col-span-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
            <FileText aria-hidden="true" className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-text-primary">
              Cuadre y cierre diario
            </h2>
            <p className="mt-0.5 text-xs text-text-muted">Desglose por método de pago</p>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-primary-soft px-2.5 py-1 text-[11px] font-semibold text-primary">
          Pre-cierre
        </span>
      </div>

      {loading ? (
        <div className="mt-4 space-y-2" role="status">
          <span className="sr-only">Cargando cuadre del día...</span>
          {[0, 1, 2, 3, 4].map((row) => (
            <Skeleton className="h-10 w-full" key={row} />
          ))}
        </div>
      ) : error ? (
        <div className="mt-4 rounded-xl bg-state-danger-bg px-3 py-3" role="alert">
          <p className="text-xs font-semibold text-state-danger">
            No se pudo cargar el cuadre del día.
          </p>
          <button
            className="mt-2 h-8 rounded-full bg-primary px-3 text-xs font-semibold text-text-inverse shadow-action transition hover:bg-primary-hover"
            onClick={onRetry}
            type="button"
          >
            Reintentar
          </button>
        </div>
      ) : (
        <>
          <ul className="mt-3 divide-y divide-border-soft">
            {methods.map((method) => {
              const Icon = METHOD_ICONS[method.method];
              return (
                <li
                  className={cn(
                    'flex items-center justify-between gap-3 py-2',
                    method.count === 0 && 'opacity-45',
                  )}
                  key={method.method}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-semibold text-text-primary">
                        {method.method}
                      </span>
                      <span className="block text-[11px] text-text-muted tabular-nums">
                        {method.count} mov.
                      </span>
                    </span>
                  </div>
                  <span
                    className={cn(
                      'shrink-0 text-xs font-bold tabular-nums',
                      method.net < 0 ? 'text-state-warning' : 'text-text-primary',
                    )}
                  >
                    {netLabel(method.net)}
                  </span>
                </li>
              );
            })}
          </ul>

          <dl className="mt-3 space-y-2 border-t border-border-soft pt-3 text-sm">
            <div className="flex justify-between gap-3 text-text-secondary">
              <dt>Apertura</dt>
              <dd className="font-semibold text-text-primary tabular-nums">
                {formatDop(totals.openingBalance, { decimals: 2 })}
              </dd>
            </div>
            <div className="flex justify-between gap-3 text-text-secondary">
              <dt>Entradas (+)</dt>
              <dd className="font-semibold text-primary tabular-nums">
                +{formatDop(totals.income, { decimals: 2 })}
              </dd>
            </div>
            <div className="flex justify-between gap-3 text-text-secondary">
              <dt>Salidas (−)</dt>
              <dd className="font-semibold text-state-warning tabular-nums">
                −{formatDop(totals.expense, { decimals: 2 })}
              </dd>
            </div>
            <div className="flex justify-between gap-3 border-t border-border-soft pt-2.5 font-bold text-text-primary">
              <dt>Saldo final</dt>
              <dd className="tabular-nums">{formatDop(finalBalance, { decimals: 2 })}</dd>
            </div>
          </dl>

          {externalMovements.length > 0 && (
            <div className="mt-3 flex items-start gap-2 rounded-xl bg-state-warning-bg px-3 py-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-state-warning" />
              <p className="text-[11px] font-medium leading-relaxed text-state-warning tabular-nums">
                {externalMovements.length} movimiento(s) externo(s) por{' '}
                {formatDop(externalAmount, { decimals: 2 })} no afectan el cuadre.
              </p>
            </div>
          )}

          <button
            className="mt-4 flex h-10 w-full items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-text-inverse shadow-action transition hover:bg-primary-hover"
            onClick={onPrint}
            type="button"
          >
            <Printer className="h-4 w-4" />
            Imprimir cuadre
          </button>
          <p className="mt-2 text-center text-[11px] text-text-muted">
            El cuadre se confirma al imprimir el cierre.
          </p>
        </>
      )}
    </BentoCard>
  );
}
