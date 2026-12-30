'use client';

import { useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Banknote, X } from 'lucide-react';
import type { InvestorInvestmentDetail, InvestorPaymentItem } from '@inversiones/shared';
import {
  InvestorPaymentForm,
  type InvestorWithdrawalReceiptData,
} from './register-investor-payment-page';
import { CapitalAdditionReceiptModal } from './capital-addition-receipt-modal';
import { PaymentReceiptModal } from './payment-receipt-modal';

interface InvestorPaymentDialogProps {
  investmentId: string | null;
  initialIncludeCapitalWithdrawal?: boolean;
  onClose: () => void;
  onPaid: () => void;
}

export function InvestorPaymentDialog({
  investmentId,
  initialIncludeCapitalWithdrawal = false,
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
  const [withdrawalReceipt, setWithdrawalReceipt] =
    useState<InvestorWithdrawalReceiptData | null>(null);

  function handlePaid(payment: InvestorPaymentItem, investment: InvestorInvestmentDetail) {
    setReceipt({ payment, investment });
    onClose();
    onPaid();
  }

  function handleWithdrawn(data: InvestorWithdrawalReceiptData) {
    setWithdrawalReceipt(data);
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
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs" />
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
            className="fixed left-1/2 top-1/2 z-50 flex max-h-[92dvh] w-[min(95vw,820px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[20px] border border-border-soft bg-card text-text-primary shadow-modal outline-none"
          >
            <div className="iwm-investor-hero-gradient relative shrink-0 overflow-hidden px-6 py-4 text-white">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-10 -top-12 size-32 rounded-full bg-white/10"
              />
              <div className="relative z-10 flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-white">
                    <Banknote className="size-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <Dialog.Title className="whitespace-nowrap text-lg font-extrabold tracking-tight text-white">
                      {initialIncludeCapitalWithdrawal ? 'Entregar retiro' : 'Pagar intereses'}
                    </Dialog.Title>
                    <Dialog.Description className="truncate text-xs text-white/80">
                      {initialIncludeCapitalWithdrawal
                        ? 'Confirma la entrega de capital e intereses. El recibo se abrirá al registrar.'
                        : 'Revisa la aplicación por período. El recibo se abrirá al registrar el pago.'}
                    </Dialog.Description>
                  </div>
                </div>
                <Dialog.Close
                  disabled={busy || uncertain}
                  aria-label="Cerrar pago"
                  className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 disabled:opacity-50"
                >
                  <X className="size-4" aria-hidden="true" />
                </Dialog.Close>
              </div>
            </div>

            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              {investmentId && (
                <InvestorPaymentForm
                  key={`${investmentId}-${initialIncludeCapitalWithdrawal ? 'w' : 'i'}`}
                  embedded
                  investmentId={investmentId}
                  initialIncludeCapitalWithdrawal={initialIncludeCapitalWithdrawal}
                  onClose={onClose}
                  onBusyChange={setBusy}
                  onUncertainChange={setUncertain}
                  onPaid={handlePaid}
                  onWithdrawn={handleWithdrawn}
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
      {withdrawalReceipt && withdrawalReceipt.investment.investor && (
        <CapitalAdditionReceiptModal
          movement={withdrawalReceipt.movement}
          investor={withdrawalReceipt.investment.investor}
          investment={withdrawalReceipt.investment}
          previousCapital={withdrawalReceipt.previousCapital}
          previousMonthlyPayment={withdrawalReceipt.previousMonthlyPayment}
          resultingCapital={withdrawalReceipt.resultingCapital}
          resultingMonthlyPayment={withdrawalReceipt.resultingMonthlyPayment}
          onClose={() => {
            const nextPayment = withdrawalReceipt.interestPayment ?? null;
            const inv = withdrawalReceipt.investment;
            setWithdrawalReceipt(null);
            if (nextPayment) {
              setReceipt({ payment: nextPayment, investment: inv });
            }
          }}
        />
      )}
    </>
  );
}
