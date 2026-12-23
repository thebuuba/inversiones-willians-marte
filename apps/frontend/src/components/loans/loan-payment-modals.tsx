'use client';

import type { ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Pencil, X } from 'lucide-react';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import type { LoanDetail, LoanDetailPayment } from '@/lib/api/loans';
import {
  formatLoanCode,
  formatLoanPaymentReceiptCode,
  getLoanPaymentSequence,
} from '@/lib/codes';
import { fmtDate, outlineClass, pillClass, today } from './loan-payment-picker';

export function CollectionModal({
  open,
  title,
  description,
  onOpenChange,
  onRestoreFocus,
  children,
}: {
  open: boolean;
  title: string;
  description: string;
  onOpenChange: (open: boolean) => void;
  onRestoreFocus: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-sm" />
        <Dialog.Content
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            onRestoreFocus();
          }}
          className="fixed left-1/2 top-1/2 z-50 flex max-h-[85dvh] w-[calc(100%-2rem)] max-w-4xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[20px] bg-card font-sans text-text-primary shadow-modal tabular-nums focus:outline-none"
        >
          <div className="iwm-collection-hero-gradient flex items-start justify-between gap-4 p-6 text-white">
            <div>
              <Dialog.Title className="text-lg font-bold">{title}</Dialog.Title>
              <Dialog.Description className="mt-1 text-xs text-white/80">
                {description}
              </Dialog.Description>
            </div>
            <Dialog.Close
              aria-label="Cerrar"
              className="rounded-full bg-white/15 p-2 text-white transition hover:bg-white/25"
            >
              <X className="size-5" />
            </Dialog.Close>
          </div>
          <div className="min-h-0 overflow-y-auto">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function LoanPaymentInspectModal({
  modal,
  loan,
  clientName,
  saving,
  refreshRequired,
  onClose,
  onRestoreFocus,
  onViewReceipt,
  onEditPayment,
}: {
  modal: 'schedule' | 'receipts' | null;
  loan: LoanDetail;
  clientName: string;
  saving: boolean;
  refreshRequired: boolean;
  onClose: () => void;
  onRestoreFocus: () => void;
  onViewReceipt: (payment: LoanDetailPayment) => void;
  onEditPayment: (payment: LoanDetailPayment) => void;
}) {
  return (
    <CollectionModal
      open={modal !== null}
      title={modal === 'schedule' ? 'Ver cuotas' : 'Ver recibos'}
      description={`Préstamo #${formatLoanCode(loan.loanNumber)} · ${clientName}`}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      onRestoreFocus={onRestoreFocus}
    >
      {modal === 'schedule' ? (
        <div className="overflow-x-auto">
          <table className="w-full whitespace-nowrap text-left text-xs">
            <thead className="bg-surface-subtle text-xs uppercase text-text-muted">
              <tr>
                {['#', 'Vencimiento', 'Monto', 'Pagado', 'Pendiente', 'Estado'].map(
                  (label, index) => (
                    <th
                      key={label}
                      scope="col"
                      className={`px-4 py-3 ${index >= 2 && index <= 4 ? 'text-right' : ''}`}
                    >
                      {label}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-border-soft">
              {loan.schedule.map((row, index) => {
                const paid = Number(row.paidAmount ?? 0);
                const state =
                  row.status === 'PAID'
                    ? { label: 'Pagada', style: 'bg-state-success-bg text-state-success' }
                    : row.status === 'CANCELLED'
                      ? { label: 'Cancelada', style: 'bg-state-neutral-bg text-state-neutral' }
                      : row.status === 'PARTIAL'
                        ? { label: 'Parcial', style: 'bg-state-warning-bg text-state-warning' }
                        : row.status === 'OVERDUE' || row.dueDate.slice(0, 10) < today()
                          ? { label: 'Vencida', style: 'bg-state-danger-bg text-state-danger' }
                          : {
                              label: 'Pendiente',
                              style: 'bg-state-warning-bg text-state-warning',
                            };
                return (
                  <tr key={row.id} className="hover:bg-surface-subtle">
                    <td className="px-4 py-3">{index + 1}</td>
                    <td className="px-4 py-3">{fmtDate(row.dueDate)}</td>
                    <td className="px-4 py-3 text-right">
                      <ScaledMoney value={Number(row.amount)} decimals={2} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <ScaledMoney value={paid} decimals={2} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <ScaledMoney value={Math.max(0, Number(row.amount) - paid)} decimals={2} />
                    </td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2 py-1 font-semibold ${state.style}`}>
                        {state.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {loan.schedule.length === 0 && (
            <p className="p-8 text-center text-sm text-text-muted">
              Este préstamo no tiene cuotas registradas.
            </p>
          )}
        </div>
      ) : (
        <div className="divide-y divide-border-soft">
          {[...loan.payments]
            .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate))
            .map((payment) => (
              <div
                key={payment.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-6"
              >
                <div>
                  <p className="text-sm font-bold">
                    <ScaledMoney value={Number(payment.amount)} decimals={2} />
                  </p>
                  <p className="mt-1 text-xs text-text-muted">
                    {fmtDate(payment.paymentDate)} · {payment.paymentMethod ?? 'Sin método'}
                  </p>
                  <p className="mt-1 break-all text-xs text-text-muted">
                    Recibo #{formatLoanPaymentReceiptCode(loan.loanNumber, getLoanPaymentSequence(loan.payments, payment.id), payment.id)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={`${pillClass} bg-primary-soft text-primary`}
                    onClick={() => {
                      onClose();
                      onViewReceipt(payment);
                    }}
                  >
                    Ver recibo / Imprimir
                  </button>
                  <button
                    type="button"
                    disabled={saving || refreshRequired}
                    className={outlineClass}
                    onClick={() => {
                      onClose();
                      onEditPayment(payment);
                    }}
                  >
                    <Pencil className="size-3.5" />
                    Editar
                  </button>
                </div>
              </div>
            ))}
          {loan.payments.length === 0 && (
            <p className="p-8 text-center text-sm text-text-muted">
              Todavía no hay recibos en este préstamo.
            </p>
          )}
        </div>
      )}
    </CollectionModal>
  );
}
