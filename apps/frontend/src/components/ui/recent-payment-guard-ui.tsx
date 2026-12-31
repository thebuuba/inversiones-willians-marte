'use client';

import { AlertTriangle, X } from 'lucide-react';
import { useRef } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { formatDop } from '@/lib/currency';
import { isSamePaymentAmount, type RecentPaymentMatch } from '@/lib/recent-payment-guard';

const formatDate = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString('es-DO', {
    day: '2-digit', month: 'short', year: 'numeric',
  });

export function RecentPaymentBanner({ match, currentAmount }: {
  match: RecentPaymentMatch | null;
  currentAmount?: number;
}) {
  if (!match) return null;
  const sameAmount = currentAmount !== undefined && isSamePaymentAmount(match.amount, currentAmount);
  return (
    <div role="status" className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-amber-900 dark:text-amber-200">
      <div className="flex items-center gap-2 text-sm font-bold">
        <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
        Pago reciente detectado
        {sameAmount && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs">Mismo monto</span>}
      </div>
      <p className="mt-1.5 text-sm tabular-nums">
        Ya se registró un pago de {formatDop(match.amount, { space: true, decimals: 2 })}{' '}
        {match.timeAgoLabel} ({formatDate(match.paymentDate)}). Verifica antes de aplicar otro pago para evitar duplicados.
      </p>
    </div>
  );
}

export function RecentPaymentConfirmModal({
  open, match, currentAmount, targetDate, targetLabel, busy, onCancel, onConfirm,
}: {
  open: boolean;
  match: RecentPaymentMatch | null;
  currentAmount: number;
  targetDate: string;
  targetLabel: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const cancelButton = useRef<HTMLButtonElement>(null);
  if (!match) return null;
  const sameAmount = isSamePaymentAmount(match.amount, currentAmount);
  return (
    <Dialog.Root open={open} onOpenChange={(nextOpen) => { if (!nextOpen && !busy) onCancel(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[70] bg-slate-950/45 backdrop-blur-xs" />
        <Dialog.Content
          role="alertdialog"
          className="fixed left-1/2 top-1/2 z-[70] max-h-[90dvh] w-[min(92vw,460px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[20px] border border-border-soft bg-card font-sans text-text-primary shadow-modal outline-none"
          onEscapeKeyDown={(event) => { if (busy) event.preventDefault(); }}
          onPointerDownOutside={(event) => event.preventDefault()}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            cancelButton.current?.focus();
          }}
        >
          <header className="relative flex gap-3 p-5 pr-12">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300">
              <AlertTriangle aria-hidden="true" className="size-5" />
            </span>
            <div>
              <Dialog.Title className="text-base font-bold">Posible pago duplicado</Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-text-secondary">
                Ya existe un pago reciente en {targetLabel}.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button type="button" aria-label="Cerrar confirmación" disabled={busy} className="absolute right-4 top-4 rounded-full p-1.5 text-text-secondary hover:bg-surface-subtle disabled:opacity-50">
                <X aria-hidden="true" className="size-4" />
              </button>
            </Dialog.Close>
          </header>
          <div className="space-y-3 px-5 pb-5 tabular-nums">
            <div className="rounded-2xl bg-surface-subtle p-3.5">
              <p className="text-xs font-semibold text-text-secondary">Último pago registrado</p>
              <p className="mt-1 text-lg font-bold">{formatDop(match.amount, { space: true, decimals: 2 })}</p>
              <p className="mt-1 text-xs text-text-secondary">
                {match.timeAgoLabel} · {formatDate(match.paymentDate)}{match.paymentMethod ? ` · ${match.paymentMethod}` : ''}
              </p>
            </div>
            <div className="rounded-2xl bg-surface-subtle p-3.5">
              <p className="text-xs font-semibold text-text-secondary">Pago que vas a registrar ahora</p>
              <p className="mt-1 text-lg font-bold">{formatDop(currentAmount, { space: true, decimals: 2 })}</p>
              <p className="mt-1 text-xs text-text-secondary">Fecha: {formatDate(targetDate)}</p>
            </div>
            {sameAmount && <p className="rounded-2xl bg-amber-500/10 p-3.5 text-sm font-semibold text-amber-900 dark:text-amber-200">El monto coincide exactamente con el último pago registrado.</p>}
          </div>
          <footer className="flex justify-end gap-2 border-t border-border-soft p-5">
            <button ref={cancelButton} type="button" disabled={busy} onClick={onCancel} className="rounded-full border border-border-soft bg-card px-4 py-2.5 text-sm font-semibold text-text-secondary hover:bg-surface-subtle">Cancelar</button>
            <button type="button" disabled={busy} onClick={onConfirm} className="rounded-full bg-action-primary px-5 py-2.5 text-sm font-bold text-action-foreground shadow-action hover:bg-action-primary-hover disabled:opacity-50">Sí, aplicar pago</button>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
