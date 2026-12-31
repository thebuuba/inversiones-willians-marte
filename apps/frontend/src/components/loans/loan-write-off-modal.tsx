'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { AlertTriangle, ArchiveX, RotateCcw, X } from 'lucide-react';
import {
  restoreWriteOffLoan,
  writeOffLoan,
  type LoanDetail,
} from '@/lib/api/loans';
import { invalidateAfterLoanMutation } from '@/lib/cache-invalidation';
import { formatLoanCode } from '@/lib/codes';
import { formatDop } from '@/lib/currency';
import { toast } from '@/lib/toast';
import { polymetTextareaClass } from '@/components/ui/polymet-form-primitives';

export interface LoanWriteOffModalProps {
  open: boolean;
  onClose: () => void;
  loan: LoanDetail;
  onCompleted: () => Promise<void> | void;
}

export function LoanWriteOffModal(props: LoanWriteOffModalProps) {
  if (!props.open) return null;
  return <WriteOffDialog key={`${props.loan.id}:${props.loan.status}`} {...props} />;
}

function WriteOffDialog({ onClose, loan, onCompleted }: LoanWriteOffModalProps) {
  const id = useId();
  const submitting = useRef(false);
  const isRestore = loan.status === 'WRITTEN_OFF';
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clientName = `${loan.client.firstName} ${loan.client.lastName}`.trim();
  const loanCode = formatLoanCode(loan.loanNumber);
  const trimmedReason = reason.trim();
  const canSubmit = isRestore ? !busy : trimmedReason.length >= 3 && !busy;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    if (!isRestore && trimmedReason.length < 3) {
      setError('Indica un motivo de al menos 3 caracteres.');
      return;
    }

    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      if (isRestore) {
        await restoreWriteOffLoan(loan.id);
      } else {
        await writeOffLoan(loan.id, trimmedReason);
      }
      invalidateAfterLoanMutation({
        loanId: loan.id,
        clientId: loan.clientId,
        portfolioId: loan.portfolio?.id,
      });
      toast.success(
        isRestore
          ? 'Préstamo reactivado correctamente.'
          : 'Préstamo marcado como castigado.',
      );
      await onCompleted();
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
            : isRestore
              ? 'No se pudo reactivar el préstamo.'
              : 'No se pudo castigar el préstamo.',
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
              <span
                className={`flex size-10 shrink-0 items-center justify-center rounded-full ${
                  isRestore
                    ? 'bg-primary-soft text-primary'
                    : 'bg-state-danger-bg text-state-danger'
                }`}
              >
                {isRestore ? (
                  <RotateCcw className="size-5" aria-hidden="true" />
                ) : (
                  <ArchiveX className="size-5" aria-hidden="true" />
                )}
              </span>
              <div className="min-w-0">
                <Dialog.Title className="text-base font-extrabold tracking-tight">
                  {isRestore ? 'Reactivar préstamo' : 'Castigar préstamo'}
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 text-xs text-text-muted tabular-nums">
                  Préstamo #{loanCode} · {clientName}
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close
              disabled={busy}
              aria-label="Cerrar ventana"
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-secondary transition hover:bg-surface-muted-ui disabled:opacity-50"
            >
              <X className="size-4" aria-hidden="true" />
            </Dialog.Close>
          </header>

          <form onSubmit={handleSubmit} aria-busy={busy} className="flex min-h-0 flex-1 flex-col">
            <div className="space-y-4 overflow-y-auto p-5">
              <div className="flex items-center justify-between gap-4 rounded-2xl bg-surface-subtle p-4">
                <div>
                  <p className="text-xs font-medium text-text-muted">Balance pendiente</p>
                  <p className="mt-0.5 text-xl font-extrabold text-text-primary tabular-nums">
                    {formatDop(Number(loan.balance), { space: true, decimals: 2 })}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-medium text-text-muted">Capital original</p>
                  <p className="mt-0.5 text-sm font-bold text-text-primary tabular-nums">
                    {formatDop(Number(loan.principal), { space: true, decimals: 2 })}
                  </p>
                </div>
              </div>

              {isRestore ? (
                <div className="space-y-2 rounded-2xl bg-primary-soft/70 p-4 text-xs text-text-primary">
                  <p className="font-semibold text-primary">
                    El préstamo volverá a la cartera activa según el estado de sus cuotas.
                  </p>
                  {loan.writtenOffReason && (
                    <p className="text-text-secondary">
                      Motivo previo: <span className="font-semibold">{loan.writtenOffReason}</span>
                    </p>
                  )}
                </div>
              ) : (
                <>
                  <div className="flex items-start gap-2.5 rounded-2xl bg-state-warning-bg p-3.5 text-xs text-state-warning">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <p>
                      El préstamo pasará a estado castigado por incobrabilidad y saldrá de la
                      cartera activa, conservando su historial para futura recuperación.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor={`${id}-reason`}
                      className="mb-1.5 block text-xs font-bold text-text-secondary"
                    >
                      Motivo del castigo
                    </label>
                    <textarea
                      id={`${id}-reason`}
                      required
                      minLength={3}
                      rows={3}
                      disabled={busy}
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                      placeholder="Ej. Incobrable tras gestión judicial agotada"
                      className={polymetTextareaClass}
                    />
                  </div>
                </>
              )}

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
                className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-full px-5 py-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  isRestore
                    ? 'bg-action-primary text-action-foreground shadow-action hover:bg-action-primary-hover'
                    : 'bg-state-danger text-text-inverse hover:opacity-90'
                }`}
              >
                {busy
                  ? isRestore
                    ? 'Reactivando…'
                    : 'Procesando…'
                  : isRestore
                    ? 'Reactivar préstamo'
                    : 'Confirmar castigo'}
              </button>
            </footer>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
