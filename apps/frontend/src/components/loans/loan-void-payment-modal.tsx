'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { AlertTriangle, Ban, X } from 'lucide-react';
import type { LoanDetailPayment } from '@/lib/api/loans';
import { voidPayment } from '@/lib/api/payments';
import { invalidateAfterLoanMutation } from '@/lib/cache-invalidation';
import { formatLoanCode, formatLoanPaymentReceiptCode } from '@/lib/codes';
import { formatDop } from '@/lib/currency';
import { toast } from '@/lib/toast';
import { polymetTextareaClass } from '@/components/ui/polymet-form-primitives';

export interface LoanVoidPaymentModalProps {
  open: boolean;
  onClose: () => void;
  payment: LoanDetailPayment | null;
  paymentSequence?: number;
  loanId: string;
  loanNumber: number;
  clientId: number;
  clientName: string;
  portfolioId?: string | null;
  onVoided: () => Promise<void> | void;
}

export function LoanVoidPaymentModal(props: LoanVoidPaymentModalProps) {
  if (!props.open || !props.payment) return null;
  return <VoidPaymentDialog key={props.payment.id} {...props} payment={props.payment} />;
}

function VoidPaymentDialog({
  onClose,
  payment,
  paymentSequence,
  loanId,
  loanNumber,
  clientId,
  clientName,
  portfolioId,
  onVoided,
}: LoanVoidPaymentModalProps & { payment: LoanDetailPayment }) {
  const id = useId();
  const submitting = useRef(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loanCode = formatLoanCode(loanNumber);
  const receiptCode = formatLoanPaymentReceiptCode(loanNumber, paymentSequence, payment.id);
  const dateLabel = new Date(`${payment.paymentDate.slice(0, 10)}T12:00:00`).toLocaleDateString(
    'es-DO',
    {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    },
  );
  const trimmedReason = reason.trim();
  const canSubmit = trimmedReason.length >= 3 && !busy;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    if (trimmedReason.length < 3) {
      setError('Indica un motivo de al menos 3 caracteres.');
      return;
    }

    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      await voidPayment(payment.id, trimmedReason);
      invalidateAfterLoanMutation({
        loanId,
        clientId,
        portfolioId: portfolioId ?? null,
      });
      toast.success('Cobro anulado correctamente.');
      await onVoided();
      onClose();
    } catch (cause) {
      const data = (cause as { response?: { data?: { message?: unknown; error?: unknown } } })
        ?.response?.data;
      const message = data?.message ?? data?.error;
      setError(
        Array.isArray(message)
          ? message.map(String).join(', ')
          : typeof message === 'string' && message.trim()
            ? message
            : 'No se pudo anular el cobro. Inténtalo de nuevo.',
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <Dialog.Root
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !submitting.current) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-foreground/45 backdrop-blur-[2px]" />
        <Dialog.Content
          onEscapeKeyDown={(event) => {
            if (submitting.current) event.preventDefault();
          }}
          onPointerDownOutside={(event) => {
            if (submitting.current) event.preventDefault();
          }}
          className="fixed left-1/2 top-1/2 z-50 flex max-h-[92dvh] w-[min(94vw,480px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[20px] border border-border-soft bg-card text-text-primary shadow-modal outline-none"
        >
          <header className="flex shrink-0 items-start justify-between gap-3 border-b border-border-soft p-5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-state-danger-bg text-state-danger">
                <Ban className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <Dialog.Title className="text-base font-extrabold tracking-tight">
                  Anular cobro
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 text-xs text-text-muted tabular-nums">
                  Recibo #{receiptCode} · Préstamo #{loanCode} · {clientName}
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close
              disabled={busy}
              aria-label="Cerrar anulación de cobro"
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-secondary transition hover:bg-surface-muted-ui disabled:opacity-50"
            >
              <X className="size-4" aria-hidden="true" />
            </Dialog.Close>
          </header>

          <form onSubmit={handleSubmit} aria-busy={busy} className="flex min-h-0 flex-1 flex-col">
            <div className="space-y-4 overflow-y-auto p-5">
              <div className="flex items-center justify-between gap-4 rounded-2xl bg-surface-subtle p-4">
                <div>
                  <p className="text-xs font-medium text-text-muted">Monto del recibo</p>
                  <p className="mt-0.5 text-xl font-extrabold text-text-primary tabular-nums">
                    {formatDop(Number(payment.amount), { space: true, decimals: 2 })}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-medium text-text-muted">Fecha</p>
                  <p className="mt-0.5 text-sm font-bold text-text-primary tabular-nums">
                    {dateLabel}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2.5 rounded-2xl bg-state-warning-bg p-3.5 text-xs text-state-warning">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <p>
                  Se revertirá la aplicación sobre cuotas, moras y saldo del préstamo, así como su
                  movimiento en caja, dejando constancia en auditoría.
                </p>
              </div>

              <div>
                <label
                  htmlFor={`${id}-reason`}
                  className="mb-1.5 block text-xs font-bold text-text-secondary"
                >
                  Motivo de anulación
                </label>
                <textarea
                  id={`${id}-reason`}
                  required
                  minLength={3}
                  rows={3}
                  disabled={busy}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="Ej. Monto digitado en préstamo equivocado"
                  className={polymetTextareaClass}
                />
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-2xl bg-state-danger-bg p-3.5 text-xs font-medium text-state-danger"
                >
                  {error}
                </p>
              )}
            </div>

            <footer className="flex shrink-0 flex-wrap justify-end gap-2.5 border-t border-border-soft bg-card p-4">
              <Dialog.Close
                disabled={busy}
                className="inline-flex min-h-10 items-center justify-center rounded-full border border-border-soft bg-card px-5 py-2 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle disabled:opacity-50"
              >
                Cancelar
              </Dialog.Close>
              <button
                type="submit"
                disabled={!canSubmit}
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-full bg-state-danger px-5 py-2 text-xs font-bold text-text-inverse transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? 'Anulando…' : 'Confirmar anulación'}
              </button>
            </footer>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
