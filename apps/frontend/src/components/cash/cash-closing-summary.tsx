'use client';

import { AlertTriangle, FileText, Printer } from 'lucide-react';
import type { CashLedgerDay } from '@/lib/api/cash';
import { formatDop } from '@/lib/currency';
import { BentoCard, Skeleton } from './cash-bento';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';

interface CashClosingSummaryProps {
  ledger: CashLedgerDay;
  loading: boolean;
  error: string;
  onPrint: () => void;
  onRetry: () => void;
}

export function CashClosingSummary({ ledger, loading, error, onPrint, onRetry }: CashClosingSummaryProps) {
  const { totals } = ledger;
  const externalMovements = ledger.movements.filter((movement) => !movement.affectsBalance);
  const externalAmount = externalMovements.reduce((sum, movement) => sum + movement.amount, 0);
  const finalBalance = totals.openingBalance + totals.income - totals.expense;

  return (
    <BentoCard className="flex flex-col p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-500/12 text-state-success"><FileText aria-hidden="true" className="size-5" /></span>
          <h2 className="text-[15px] font-bold tracking-tight text-text-primary">Resumen de cierre</h2>
        </div>
        <span className="rounded-full bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary">Pre-cierre</span>
      </div>

      {loading ? (
        <div className="mt-5 space-y-3" role="status">
          <span className="sr-only">Cargando cierre del día...</span>
          {[0, 1, 2].map((row) => <Skeleton className="h-6 w-full" key={row} />)}
          <Skeleton className="h-16 w-full" />
        </div>
      ) : error ? (
        <div className="mt-4 rounded-2xl bg-state-danger-bg p-3" role="alert">
          <p className="text-xs font-semibold text-state-danger">No se pudo cargar el cierre del día.</p>
          <button className="mt-2 rounded-full bg-primary px-3 py-2 text-xs font-semibold text-text-inverse shadow-action hover:bg-primary-hover" onClick={onRetry} type="button">Reintentar</button>
        </div>
      ) : (
        <>
          <dl className="mt-5 space-y-3 text-sm">
            <div className="flex justify-between gap-3 text-text-secondary">
              <dt>Apertura</dt>
              <dd className="text-right font-semibold tabular-nums text-text-primary">{formatDop(totals.openingBalance, { decimals: 2 })}</dd>
            </div>
            <div className="flex justify-between gap-3 text-text-secondary">
              <dt>+ Entradas</dt>
              <dd className="text-right font-semibold tabular-nums text-primary">+{formatDop(totals.income, { decimals: 2 })}</dd>
            </div>
            <div className="flex justify-between gap-3 text-text-secondary">
              <dt>− Salidas</dt>
              <dd className="text-right font-semibold tabular-nums text-state-warning">−{formatDop(totals.expense, { decimals: 2 })}</dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-primary/15 bg-primary-soft/70 px-4 py-3">
              <dt className="text-xs font-semibold text-primary">Saldo final del día</dt>
              <dd className="break-words text-right text-lg font-bold tabular-nums text-primary">{formatDop(finalBalance, { decimals: 2 })}</dd>
            </div>
          </dl>
          {ledger.movements.length === 0 && <p className="mt-3 text-xs text-text-muted">Sin movimientos: se conserva el saldo de apertura.</p>}
          {externalMovements.length > 0 && (
            <div className="mt-3 flex items-start gap-2 rounded-2xl bg-state-warning-bg px-3 py-2">
              <AlertTriangle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-state-warning" />
              <p className="text-xs font-medium leading-relaxed tabular-nums text-state-warning">{externalMovements.length} movimiento(s) externo(s) por {formatDop(externalAmount, { decimals: 2 })} no afectan el cuadre.</p>
            </div>
          )}
          <div className="mt-auto pt-5">
            <button className="flex h-10 w-full items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-text-inverse shadow-action transition hover:bg-primary-hover" onClick={onPrint} type="button">
              <Printer aria-hidden="true" className="size-4" />Imprimir cuadre
              <ShortcutBadge keys={['Mod', 'P']} tone="onPrimary" />
            </button>
          </div>
        </>
      )}
    </BentoCard>
  );
}
