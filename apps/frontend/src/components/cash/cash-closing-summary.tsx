'use client';

import { AlertTriangle, FileText, Lock, Printer } from 'lucide-react';
import type { CashSessionItem } from '@inversiones/shared';
import type { CashLedgerDay } from '@/lib/api/cash';
import { cn } from '@/lib/utils';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import { BentoCard, Skeleton } from './cash-bento';

interface CashClosingSummaryProps {
  ledger: CashLedgerDay;
  loading: boolean;
  error: string;
  onPrint: () => void;
  onRetry: () => void;
  openSession?: CashSessionItem | null;
  latestClosed?: CashSessionItem | null;
  sessionsLoading?: boolean;
  sessionsError?: string;
  onRetrySessions?: () => void;
  weekNet?: number;
  canCloseCash?: boolean;
  onOpenSession?: () => void;
  onCloseSession?: () => void;
  printDisabled?: boolean;
}

export function CashClosingSummary({
  ledger,
  loading,
  error,
  onPrint,
  onRetry,
  openSession,
  latestClosed,
  sessionsLoading = false,
  sessionsError = '',
  onRetrySessions,
  weekNet,
  canCloseCash = false,
  onCloseSession,
  printDisabled = false,
}: CashClosingSummaryProps) {
  const { totals } = ledger;
  const externalMovements = ledger.movements.filter((movement) => !movement.affectsBalance);
  const externalAmount = externalMovements.reduce((sum, movement) => sum + movement.amount, 0);
  const finalBalance = totals.openingBalance + totals.income - totals.expense;
  const isCashOpen = Boolean(openSession) || (!latestClosed && ledger.movements.length > 0);
  const difference =
    latestClosed?.actualClosingBalance != null
      ? (latestClosed.difference ??
        Number(
          (latestClosed.actualClosingBalance - latestClosed.expectedClosingBalance).toFixed(2),
        ))
      : null;
  const sessionLabel = sessionsLoading
    ? 'Cargando...'
    : sessionsError
      ? 'Sin datos'
      : latestClosed
        ? 'Cerrada'
        : isCashOpen
          ? 'Abierta'
          : 'En espera';
  const sessionClass = sessionsLoading
    ? 'bg-surface-subtle text-text-muted'
    : sessionsError
      ? 'bg-state-danger-bg text-state-danger'
      : latestClosed
        ? 'bg-surface-subtle text-text-secondary'
        : isCashOpen
          ? 'bg-state-success-bg text-state-success'
          : 'bg-surface-subtle text-text-muted';

  return (
    <BentoCard className="flex flex-col rounded-b-2xl p-5 xl:h-full xl:overflow-y-auto modal-scroll">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-500/12 text-state-success">
            <FileText aria-hidden="true" className="size-5" />
          </span>
          <h2 className="text-[15px] font-bold tracking-tight text-text-primary">
            Resumen de cierre
          </h2>
        </div>
        <span
          role={sessionsLoading ? 'status' : undefined}
          className={cn('rounded-full px-2.5 py-1 text-xs font-semibold', sessionClass)}
        >
          {sessionLabel}
        </span>
      </div>

      {sessionsError && (
        <div
          role="alert"
          className="mt-3 rounded-2xl bg-state-danger-bg p-3 text-xs text-state-danger"
        >
          <p>{sessionsError}</p>
          <button
            className="mt-2 rounded-full bg-card px-3 py-1.5 font-semibold text-text-primary shadow-soft hover:bg-surface-subtle"
            onClick={onRetrySessions}
            type="button"
          >
            Reintentar
          </button>
        </div>
      )}

      {loading ? (
        <div className="mt-5 space-y-3" role="status">
          <span className="sr-only">Cargando cierre del día...</span>
          {[0, 1, 2].map((row) => (
            <Skeleton className="h-6 w-full" key={row} />
          ))}
          <Skeleton className="h-16 w-full" />
        </div>
      ) : error ? (
        <div className="mt-4 rounded-2xl bg-state-danger-bg p-3" role="alert">
          <p className="text-xs font-semibold text-state-danger">
            No se pudo cargar el cierre del día.
          </p>
          <button
            className="mt-2 rounded-full bg-action-primary px-3 py-2 text-xs font-semibold text-action-foreground shadow-action hover:bg-action-primary-hover"
            onClick={onRetry}
            type="button"
          >
            Reintentar
          </button>
        </div>
      ) : (
        <>
          <dl className="mt-5 space-y-3 text-sm">
            <div className="flex justify-between gap-3 text-text-secondary">
              <dt>Apertura</dt>
              <dd className="text-right font-semibold text-text-primary">
                <ScaledMoney
                  value={totals.openingBalance}
                  decimals={2}
                  sign={totals.openingBalance < 0 ? '−' : undefined}
                />
              </dd>
            </div>
            <div className="flex justify-between gap-3 text-state-success">
              <dt>+ Entradas</dt>
              <dd className="text-right font-semibold">
                <ScaledMoney value={totals.income} decimals={2} sign="+" />
              </dd>
            </div>
            <div className="flex justify-between gap-3 text-state-danger">
              <dt>− Salidas</dt>
              <dd className="text-right font-semibold">
                <ScaledMoney value={totals.expense} decimals={2} sign="−" />
              </dd>
            </div>
            <div
              className={cn(
                'flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3',
                finalBalance >= 0
                  ? 'border-primary/15 bg-primary-soft text-primary'
                  : 'border-state-danger/30 bg-state-danger-bg text-state-danger',
              )}
            >
              <dt className="text-xs font-semibold">Saldo final del día</dt>
              <dd className="break-words text-right text-lg font-bold">
                <ScaledMoney
                  value={finalBalance}
                  decimals={2}
                  sign={finalBalance < 0 ? '−' : undefined}
                />
              </dd>
            </div>
          </dl>

          {!sessionsLoading &&
            !sessionsError &&
            latestClosed &&
            latestClosed.actualClosingBalance != null && (
              <dl className="mt-3 flex flex-wrap justify-between gap-3 rounded-2xl bg-surface-subtle p-3 text-xs">
                <div>
                  <dt className="text-text-muted">Contado</dt>
                  <dd className="mt-1 font-semibold text-text-primary">
                    <ScaledMoney
                      value={latestClosed.actualClosingBalance}
                      decimals={2}
                      sign={latestClosed.actualClosingBalance < 0 ? '−' : undefined}
                    />
                  </dd>
                </div>
                <div className="text-right">
                  <dt className="text-text-muted">Diferencia</dt>
                  <dd
                    className={cn(
                      'mt-1 font-semibold',
                      difference === 0
                        ? 'text-state-success'
                        : difference != null && difference < 0
                          ? 'text-state-danger'
                          : 'text-state-warning',
                    )}
                  >
                    {difference === 0 ? (
                      'Cuadrada'
                    ) : difference != null ? (
                      <ScaledMoney
                        value={difference}
                        decimals={2}
                        sign={difference < 0 ? '−' : '+'}
                      />
                    ) : (
                      '—'
                    )}
                  </dd>
                </div>
              </dl>
            )}

          {typeof weekNet === 'number' && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border-soft pt-3 text-xs">
              <span className="text-text-muted">Últimos 7 días</span>
              <span
                className={cn(
                  'font-semibold',
                  weekNet >= 0 ? 'text-state-success' : 'text-state-danger',
                )}
              >
                <ScaledMoney value={weekNet} decimals={2} sign={weekNet < 0 ? '−' : undefined} />
              </span>
            </div>
          )}
          {ledger.movements.length === 0 &&
            (openSession || latestClosed ? (
              <p className="mt-3 text-xs text-text-muted">
                Sin movimientos: se conserva el saldo de apertura.
              </p>
            ) : (
              <p className="mt-3 text-xs text-text-muted">
                La caja se abre automáticamente con la primera entrada o salida del día.
              </p>
            ))}
          {externalMovements.length > 0 && (
            <div className="mt-3 flex items-start gap-2 rounded-2xl bg-state-warning-bg px-3 py-2">
              <AlertTriangle
                aria-hidden="true"
                className="mt-0.5 size-3.5 shrink-0 text-state-warning"
              />
              <p className="text-xs font-medium leading-relaxed tabular-nums text-state-warning">
                {externalMovements.length} movimiento(s) externo(s) por{' '}
                <ScaledMoney value={externalAmount} decimals={2} /> no afectan el cuadre.
              </p>
            </div>
          )}
        </>
      )}
      <div className="mt-auto space-y-2 pt-5">
        {canCloseCash && isCashOpen && (
          <button
            className="flex h-10 w-full items-center justify-center gap-2 rounded-full bg-action-primary text-sm font-semibold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
            disabled={sessionsLoading || Boolean(sessionsError) || !onCloseSession}
            onClick={onCloseSession}
            type="button"
          >
            <Lock aria-hidden="true" className="size-4" />
            Cerrar / Arqueo
          </button>
        )}
        <button
          className={cn(
            'flex h-10 w-full items-center justify-center gap-2 rounded-full text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50',
            canCloseCash && isCashOpen
              ? 'border border-border-soft bg-card text-text-primary hover:bg-surface-subtle'
              : 'bg-action-primary text-action-foreground shadow-action hover:bg-action-primary-hover',
          )}
          disabled={loading || Boolean(error) || printDisabled}
          onClick={onPrint}
          type="button"
        >
          <Printer aria-hidden="true" className="size-4" />
          Imprimir cuadre
          <ShortcutBadge
            keys={['Mod', 'P']}
            tone={canCloseCash && isCashOpen ? 'subtle' : 'onPrimary'}
          />
        </button>
      </div>
    </BentoCard>
  );
}
