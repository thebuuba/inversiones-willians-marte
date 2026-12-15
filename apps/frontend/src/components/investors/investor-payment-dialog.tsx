'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowUpRight, X } from 'lucide-react';
import type { InvestorInvestmentDetail, InvestorPaymentItem } from '@inversiones/shared';
import { InvestorPaymentForm } from './register-investor-payment-page';
import { PaymentReceiptModal } from './payment-receipt-modal';

interface InvestorPaymentDialogProps {
  investmentId: string | null;
  onClose: () => void;
  onPaid: () => void;
}

export function InvestorPaymentDialog({
  investmentId,
  onClose,
  onPaid,
}: InvestorPaymentDialogProps) {
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const [receipt, setReceipt] = useState<{
    payment: InvestorPaymentItem;
    investment: InvestorInvestmentDetail;
  } | null>(null);

  function handlePaid(payment: InvestorPaymentItem, investment: InvestorInvestmentDetail) {
    setReceipt({ payment, investment });
    onClose();
    onPaid();
  }

  return (
    <>
      <Dialog.Root
        open={!!investmentId}
        onOpenChange={(open) => {
          if (!open && !busy && !uncertain) onClose();
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px]" />
          <Dialog.Content
            onOpenAutoFocus={() => {
              opener.current =
                document.activeElement instanceof HTMLElement ? document.activeElement : null;
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (!receipt) opener.current?.focus();
            }}
            onEscapeKeyDown={(event) => {
              if (busy || uncertain) event.preventDefault();
            }}
            onPointerDownOutside={(event) => {
              if (busy || uncertain) event.preventDefault();
            }}
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-xl flex-col border-l border-border-soft bg-card text-text-primary shadow-modal outline-none"
          >
            <div className="flex items-start justify-between gap-3 border-b border-border-soft px-5 py-4 sm:px-6">
              <div>
                <Dialog.Title className="text-lg font-bold text-text-primary">
                  Pagar intereses
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 text-xs text-text-secondary">
                  Revisa la aplicación por período. El recibo se abrirá al registrar el pago.
                </Dialog.Description>
              </div>
              <div className="flex items-center gap-1.5">
                {investmentId ? (
                  <Link
                    href={`/inversionistas/pago?investmentId=${investmentId}`}
                    onClick={onClose}
                    className="inline-flex h-9 items-center gap-1 rounded-xl border border-border-soft bg-surface-subtle px-2.5 text-xs font-semibold text-text-secondary transition hover:text-text-primary"
                  >
                    Mesa completa
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                ) : null}
                <Dialog.Close
                  disabled={busy || uncertain}
                  aria-label="Cerrar pago"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border-soft bg-surface-subtle text-text-secondary transition hover:text-text-primary disabled:opacity-50"
                >
                  <X className="h-4 w-4" />
                </Dialog.Close>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
              {investmentId && (
                <InvestorPaymentForm
                  key={investmentId}
                  embedded
                  investmentId={investmentId}
                  onClose={onClose}
                  onBusyChange={setBusy}
                  onUncertainChange={setUncertain}
                  onPaid={handlePaid}
                />
              )}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root
        open={!!receipt}
        onOpenChange={(open) => {
          if (!open) setReceipt(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Content
            className="fixed inset-0 z-50"
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              opener.current?.focus();
            }}
          >
            <Dialog.Title className="sr-only">Recibo del pago</Dialog.Title>
            <Dialog.Description className="sr-only">
              Pago registrado. Puedes imprimir o descargar el recibo.
            </Dialog.Description>
            {receipt?.investment.investor && (
              <PaymentReceiptModal
                newlyCreated
                payment={receipt.payment}
                investor={receipt.investment.investor}
                investment={receipt.investment}
                onClose={() => setReceipt(null)}
              />
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
