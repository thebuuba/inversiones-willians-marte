'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ReceiptText, X } from 'lucide-react';
import type { LoanPayoffQuote } from '@inversiones/shared';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { polymetInputClass } from '@/components/ui/polymet-form-primitives';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { getPayoffQuote, type LoanDetail } from '@/lib/api/loans';
import {
  fetchClientCache,
  invalidateClientCache,
  readClientCache,
} from '@/lib/client-cache';
import { useCacheRevalidationVersion } from '@/lib/use-client-cache';
import { formatDop } from '@/lib/currency';

const fmt = (value: number | string) => formatDop(value, { decimals: 2, space: true });
const outlinePill =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-full border border-border-soft bg-card px-3.5 py-2 text-xs font-semibold text-text-primary shadow-soft transition hover:border-primary hover:text-primary disabled:opacity-50';
const primaryPill =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-action-primary px-5 py-2.5 text-sm font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:opacity-50';

export function DataRow({
  label,
  value,
  tone = 'text-text-primary',
}: {
  label: string;
  value: ReactNode;
  tone?: string;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 border-b border-border-soft py-3 last:border-b-0">
      <span className="text-sm text-text-muted">{label}</span>
      <span className={`min-w-0 break-words text-right text-sm font-semibold tabular-nums ${tone}`}>
        {value}
      </span>
    </div>
  );
}

export function PayoffPanel({
  loan,
  payoffDate,
  onDateChange,
  inModal = false,
}: {
  loan: LoanDetail;
  payoffDate: string;
  onDateChange: (value: string) => void;
  inModal?: boolean;
}) {
  const [attempt, setAttempt] = useState(0);
  const payoffKey = `loan-payoff:${loan.id}:${payoffDate}`;
  const cacheVersion = useCacheRevalidationVersion(payoffKey);
  const cachedQuote = readClientCache<LoanPayoffQuote>(payoffKey);
  const [result, setResult] = useState<{
    key: string;
    date: string;
    quote?: LoanPayoffQuote;
    error?: string;
  } | null>(() => cachedQuote ? { key: payoffKey, date: payoffDate, quote: cachedQuote.data } : null);
  const payoffQuote = cachedQuote?.data ?? (result?.key === payoffKey ? result.quote : undefined);
  const error = result?.key === payoffKey ? result.error : undefined;

  useEffect(() => {
    if (loan.status === 'PAID' || !payoffDate) return;
    const cached = readClientCache<LoanPayoffQuote>(payoffKey);
    if (cached && !cached.stale) return;
    let active = true;
    fetchClientCache(
      `loan-payoff:${loan.id}:${payoffDate}`,
      () => getPayoffQuote(loan.id, payoffDate),
      30_000,
    )
      .then((quote) => {
        if (active) setResult({ key: payoffKey, date: payoffDate, quote });
      })
      .catch(() => {
        if (active)
          setResult({ key: payoffKey, date: payoffDate, error: 'No se pudo calcular el saldo para esta fecha.' });
      });
    return () => {
      active = false;
    };
  }, [loan.id, loan.status, payoffDate, payoffKey, attempt, cacheVersion]);

  return (
    <section
      id="saldo-anticipado"
      className={`min-w-0 scroll-mt-6 ${inModal ? '' : 'lg:border-l lg:border-border-soft lg:pl-6'}`}
    >
      {!inModal && (
        <h2 className="flex items-center gap-3 text-[15px] font-bold">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
            <ReceiptText className="size-4" aria-hidden="true" />
          </span>
          Cotizador de saldo / Saldar préstamo
        </h2>
      )}
      {loan.status === 'PAID' ? (
        <p className={`text-sm text-state-success ${inModal ? '' : 'mt-4'}`}>
          Préstamo completamente saldado.
        </p>
      ) : (
        <>
          <div className="my-4">
            <div className="min-w-0">
              <p className="mb-1.5 text-xs font-semibold text-text-secondary">Fecha de saldo</p>
              <DatePickerInput
                value={payoffDate}
                onChange={onDateChange}
                className={polymetInputClass}
              />
            </div>
          </div>
          {!payoffDate ? (
            <p className="text-sm text-text-muted">Selecciona una fecha para cotizar el saldo.</p>
          ) : error ? (
            <div role="alert" className="space-y-3 text-sm text-state-danger">
              <p>{error}</p>
              <button
                type="button"
                className={outlinePill}
                onClick={() => {
                  invalidateClientCache(`loan-payoff:${loan.id}:${payoffDate}`);
                  setResult(null);
                  setAttempt((value) => value + 1);
                }}
              >
                Reintentar cotización
              </button>
            </div>
          ) : !payoffQuote ? (
            <div
              role="status"
              aria-label="Calculando saldo"
              className="space-y-3"
            >
              {[0, 1, 2, 3].map((item) => (
                <div key={item} className="flex items-center justify-between gap-4 py-2">
                  <SkeletonBone className="h-3.5 w-32" />
                  <SkeletonBone className="h-5 w-24" />
                </div>
              ))}
            </div>
          ) : (
            <div aria-live="polite">
              <DataRow label="Capital pendiente" value={fmt(payoffQuote.capitalOutstanding)} />
              <DataRow label="Interés al corte" value={fmt(payoffQuote.earnedInterest)} />
              <DataRow
                label="Interés futuro descontado"
                value={fmt(payoffQuote.unearnedInterestDiscount)}
                tone="text-primary"
              />
              <DataRow label="Días generados" value={payoffQuote.daysGenerated} />
              <DataRow label="Interés diario" value={fmt(payoffQuote.dailyInterest)} />
              <DataRow
                label="Mora pendiente"
                value={fmt(payoffQuote.fees)}
                tone={payoffQuote.fees > 0 ? 'text-state-danger' : 'text-text-primary'}
              />
              <DataRow
                label="Total para saldar"
                value={
                  <ScaledMoney
                    value={Number(payoffQuote.totalToPay)}
                    decimals={2}
                    className="text-xl font-extrabold text-primary"
                  />
                }
              />
            </div>
          )}
          <Link href={`/prestamos/cobrar?loanId=${loan.id}`} className={`${primaryPill} mt-5`}>
            Ir a saldar en cobros
          </Link>
        </>
      )}
    </section>
  );
}

export interface LoanPayoffModalProps {
  open: boolean;
  onClose: () => void;
  loan: LoanDetail;
  payoffDate: string;
  onDateChange: (value: string) => void;
}

export function LoanPayoffModal({
  open,
  onClose,
  loan,
  payoffDate,
  onDateChange,
}: LoanPayoffModalProps) {
  if (!open) return null;

  return (
    <Dialog.Root
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-foreground/45 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[92dvh] w-[min(94vw,520px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-panel border border-border-soft bg-card text-text-primary shadow-modal outline-none">
          <header className="flex shrink-0 items-start justify-between gap-3 border-b border-border-soft p-5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                <ReceiptText className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <Dialog.Title className="text-base font-extrabold tracking-tight">
                  Saldar / Cotizar
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 text-xs text-text-muted tabular-nums">
                  Préstamo #{loan.loanNumber}
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close
              aria-label="Cerrar cotizador"
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-secondary transition hover:bg-surface-muted-ui"
            >
              <X className="size-4" aria-hidden="true" />
            </Dialog.Close>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto p-6">
            <PayoffPanel
              loan={loan}
              payoffDate={payoffDate}
              onDateChange={onDateChange}
              inModal
            />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
