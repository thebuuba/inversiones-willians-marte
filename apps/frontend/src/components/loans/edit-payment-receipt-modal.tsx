'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { CountInCashToggle } from '@/components/ui/count-in-cash-toggle';
import { formatLoanCode } from '@/lib/codes';
import type { LoanDetailPayment } from '@/lib/api/loans';
import { updatePayment, type UpdatePaymentDto } from '@/lib/api/payments';
import { formatCurrencyInput, formatDop, parseCurrencyInput } from '@/lib/currency';

export interface EditPaymentReceiptModalProps {
  open: boolean;
  onClose: () => void;
  payment: LoanDetailPayment | null;
  loanNumber: number;
  clientName: string;
  onSaved: () => Promise<void> | void;
}

const paymentMethods = ['Efectivo', 'Depósito bancario', 'Tarjeta de crédito', 'Cheque', 'Otro'];
const inputClass = 'w-full rounded-xl border border-transparent bg-surface-subtle px-4 py-3 text-sm text-text-primary outline-none focus:border-primary focus:ring-4 focus:ring-primary/20 disabled:opacity-60';

export function EditPaymentReceiptModal(props: EditPaymentReceiptModalProps) {
  // Unmount on close and key by receipt so each editing session starts with server values.
  if (!props.open || !props.payment) return null;
  return <EditPaymentForm key={props.payment.id} {...props} payment={props.payment} />;
}

function EditPaymentForm({
  payment, loanNumber, clientName, onClose, onSaved,
}: EditPaymentReceiptModalProps & { payment: LoanDetailPayment }) {
  const id = useId();
  const submitting = useRef(false);
  const [amount, setAmount] = useState(() => formatCurrencyInput(String(payment.amount)));
  const [paymentDate, setPaymentDate] = useState(() => payment.paymentDate.slice(0, 10));
  const [paymentMethod, setPaymentMethod] = useState(payment.paymentMethod);
  const [reference, setReference] = useState(payment.reference ?? '');
  const [notes, setNotes] = useState(payment.notes ?? '');
  const [affectsBalance, setAffectsBalance] = useState(payment.affectsBalance ?? true);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const parsedAmount = parseCurrencyInput(amount);
  const delta = Math.round((parsedAmount - Number(payment.amount)) * 100) / 100;
  const financialChange = delta !== 0 || paymentDate !== payment.paymentDate.slice(0, 10);
  const methods = payment.paymentMethod && !paymentMethods.includes(payment.paymentMethod)
    ? [...paymentMethods, payment.paymentMethod] : paymentMethods;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    if (!saved && (!Number.isFinite(parsedAmount) || parsedAmount <= 0)) {
      setError('Ingresa un monto recibido mayor que cero.');
      return;
    }
    if (!saved && !/^\d{4}-\d{2}-\d{2}$/.test(paymentDate)) {
      setError('Selecciona una fecha válida para el cobro.');
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError(null);
    let paymentWasSaved = saved;
    try {
      if (!saved) {
        const dto: UpdatePaymentDto = {
          amount: parsedAmount,
          paymentDate,
          paymentMethod,
          reference: reference.trim() || null,
          notes: notes.trim() || null,
          affectsBalance,
        };
        await updatePayment(payment.id, dto);
        paymentWasSaved = true;
        setSaved(true);
      }
      await onSaved();
      onClose();
    } catch (cause) {
      if (paymentWasSaved) {
        setError('El recibo se guardó, pero no se pudo actualizar la vista. Reintenta actualizar.');
      } else {
        const data = (cause as { response?: { data?: { message?: unknown; error?: unknown } } } | null)?.response?.data;
        const message = data?.message ?? data?.error;
        setError(Array.isArray(message) ? message.map(String).join(', ') : typeof message === 'string' ? message : 'No se pudo guardar el recibo. Revisa los datos e inténtalo de nuevo.');
      }
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open && !submitting.current) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-foreground/45 backdrop-blur-[2px]" />
        <Dialog.Content
          onEscapeKeyDown={(event) => { if (submitting.current) event.preventDefault(); }}
          onPointerDownOutside={(event) => { if (submitting.current) event.preventDefault(); }}
          className="fixed left-1/2 top-1/2 z-50 flex max-h-[92dvh] w-[min(94vw,600px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[20px] border border-border-soft bg-card text-text-primary shadow-modal outline-none"
        >
          <header className="iwm-liquidity-gradient flex shrink-0 items-start justify-between gap-3 p-5 text-white">
            <div className="min-w-0">
              <Dialog.Title className="text-lg font-extrabold tracking-tight">Editar recibo de cobro</Dialog.Title>
              <Dialog.Description className="mt-1 text-xs text-white/80 tabular-nums">Préstamo #{formatLoanCode(loanNumber)} · {clientName}</Dialog.Description>
            </div>
            <Dialog.Close disabled={busy} aria-label="Cerrar edición del recibo" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 disabled:opacity-50"><X className="size-4" aria-hidden="true" /></Dialog.Close>
          </header>
          <form onSubmit={handleSubmit} aria-busy={busy} className="flex min-h-0 flex-1 flex-col">
            <div className="space-y-4 overflow-y-auto p-5">
              <fieldset disabled={busy || saved} className="min-w-0 space-y-4">
                <div>
                  <label htmlFor={`${id}-amount`} className="mb-2 block text-[13px] font-semibold">Monto recibido (RD$)</label>
                  <input id={`${id}-amount`} inputMode="decimal" autoComplete="off" required value={amount} onChange={(event) => setAmount(formatCurrencyInput(event.target.value))} className={`${inputClass} tabular-nums`} />
                </div>
                <div>
                  <label htmlFor={`${id}-date`} className="mb-2 block text-[13px] font-semibold">Fecha del cobro</label>
                  <DatePickerInput id={`${id}-date`} value={paymentDate} onChange={setPaymentDate} className={`${inputClass} tabular-nums`} />
                </div>
                {financialChange && <div role="status" className="rounded-2xl bg-state-warning-bg p-4 text-sm text-state-warning">
                  {delta !== 0 && <p className="mb-2 font-semibold tabular-nums">Cambio de monto: {delta > 0 ? '+' : '−'}{formatDop(Math.abs(delta), { space: true, decimals: 2 })}</p>}
                  <p>Al modificar el monto o la fecha, las cuotas y el saldo pendiente se recalcularán automáticamente y el cambio quedará en auditoría.</p>
                </div>}
                <fieldset>
                  <legend className="mb-2 text-[13px] font-semibold">Método de pago</legend>
                  <div className="flex flex-wrap gap-2">
                    {methods.map((method) => <button key={method} type="button" aria-pressed={paymentMethod === method} onClick={() => setPaymentMethod(method)} className={`min-h-9 rounded-full px-4 py-2 text-xs font-semibold transition ${paymentMethod === method ? 'bg-action-primary text-action-foreground shadow-action' : 'bg-surface-subtle text-text-secondary hover:bg-surface-muted-ui'}`}>{method}</button>)}
                  </div>
                </fieldset>
                <div>
                  <label htmlFor={`${id}-reference`} className="mb-2 block text-[13px] font-semibold">Referencia / Comprobante</label>
                  <input id={`${id}-reference`} value={reference} onChange={(event) => setReference(event.target.value)} className={inputClass} />
                </div>
                <div>
                  <label htmlFor={`${id}-notes`} className="mb-2 block text-[13px] font-semibold">Notas</label>
                  <textarea id={`${id}-notes`} rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} className={`${inputClass} resize-y`} />
                </div>
                <CountInCashToggle
                  checked={affectsBalance}
                  onChange={setAffectsBalance}
                  disabled={busy || saved}
                  direction="in"
                />
              </fieldset>
              {error && <p role="alert" className="rounded-2xl bg-state-danger-bg p-4 text-sm text-state-danger">{error}</p>}
            </div>
            <footer className="flex shrink-0 flex-wrap justify-end gap-3 border-t border-border-soft bg-card p-4">
              <Dialog.Close disabled={busy} className="min-h-11 rounded-full border border-border-soft bg-card px-5 py-2 text-sm font-semibold text-text-secondary hover:bg-surface-subtle disabled:opacity-50">Cancelar</Dialog.Close>
              <button type="submit" disabled={busy} className="min-h-11 rounded-full bg-action-primary px-5 py-2 text-sm font-semibold text-action-foreground shadow-action hover:bg-action-primary-hover disabled:opacity-50">{busy ? 'Guardando…' : saved ? 'Reintentar actualizar' : 'Guardar cambios'}</button>
            </footer>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
