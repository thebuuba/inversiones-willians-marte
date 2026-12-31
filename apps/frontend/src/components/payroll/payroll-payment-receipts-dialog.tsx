'use client';

import * as Dialog from '@radix-ui/react-dialog';
import Link from 'next/link';
import {
  AlertTriangle,
  FileText,
  HandCoins,
  Loader2,
  MessageCircle,
  Printer,
  RefreshCw,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { PayrollEntryItem } from '@inversiones/shared';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import { getSettings, type SystemSettings } from '@/lib/api/settings';
import { fetchClientCache, readClientCache } from '@/lib/client-cache';
import { formatLoanCode, formatLoanPaymentReceiptCode } from '@/lib/codes';
import { formatDop } from '@/lib/currency';
import { useReceiptModalShortcuts } from '@/lib/use-keyboard-shortcuts';
import { buildPaymentReceiptWhatsApp, openWhatsAppLink } from '@/lib/whatsapp-smart';
import {
  buildBatchLoanPaymentReceiptsPrintHtml,
  buildSingleLoanPaymentReceiptPrintHtml,
  formatPaymentMethodLabel,
  type PrintableLoanPaymentReceipt,
} from '@/components/loans/loan-payment-receipt.helpers';
import { openPrintWindow } from './payroll-shared';

export interface PayrollPaymentReceiptsDialogProps {
  open: boolean;
  clientName: string;
  clientPhone?: string | null;
  entry: PayrollEntryItem | null;
  receipts: PrintableLoanPaymentReceipt[];
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  onDeliverNow?: (entry: PayrollEntryItem) => void;
  onPrintHandover?: (entry: PayrollEntryItem) => void;
  onClose: () => void;
}

const money = (value: number) => formatDop(value, { space: true, decimals: 2 });

function formatPaymentDate(iso: string): string {
  const datePart = (iso || '').slice(0, 10);
  if (!datePart) return '—';
  return new Date(`${datePart}T12:00:00`).toLocaleDateString('es-DO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function normalizeWhatsAppPhone(value?: string | null): string {
  let phone = value?.replace(/\D/g, '') ?? '';
  if (phone.length === 10 && /^(809|829|849)/.test(phone)) phone = `1${phone}`;
  if (phone.startsWith('00')) phone = phone.slice(2);
  return phone;
}

function getReceiptBreakdown(receipt: PrintableLoanPaymentReceipt) {
  const allocations = receipt.payment.allocations ?? [];
  return [
    {
      label: 'Capital',
      amount: allocations
        .filter((item) => item.type === 'PRINCIPAL')
        .reduce((sum, item) => sum + Number(item.amount), 0),
    },
    {
      label: 'Interés',
      amount: allocations
        .filter((item) => item.type === 'INTEREST')
        .reduce((sum, item) => sum + Number(item.amount), 0),
    },
    {
      label: 'Mora',
      amount: allocations
        .filter((item) => item.type === 'PENALTY')
        .reduce((sum, item) => sum + Number(item.amount), 0),
    },
  ].filter((item) => item.amount > 0);
}

export function PayrollPaymentReceiptsDialog({
  open,
  clientName,
  clientPhone,
  entry,
  receipts,
  loading = false,
  error,
  onRetry,
  onDeliverNow,
  onPrintHandover,
  onClose,
}: PayrollPaymentReceiptsDialogProps) {
  const [company, setCompany] = useState<SystemSettings | null>(
    () => readClientCache<SystemSettings>('settings')?.data ?? null,
  );
  const [printError, setPrintError] = useState('');
  const [actionError, setActionError] = useState('');
  const [whatsAppBusyId, setWhatsAppBusyId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const cached = readClientCache<SystemSettings>('settings');
    if (cached && !cached.stale) return;
    fetchClientCache('settings', getSettings, 300_000)
      .then((settings) => {
        if (active) setCompany(settings);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  function handlePrintAll() {
    if (loading || receipts.length === 0) return;
    setPrintError('');
    const result =
      receipts.length > 1
        ? buildBatchLoanPaymentReceiptsPrintHtml(receipts, company)
        : buildSingleLoanPaymentReceiptPrintHtml(receipts[0], company);
    if (!openPrintWindow(result.html, result.title)) {
      setPrintError('No se pudo abrir el diálogo de impresión en este dispositivo.');
    }
  }

  useReceiptModalShortcuts({
    enabled: open && !loading && receipts.length > 0,
    onPrint: handlePrintAll,
    onClose,
  });

  if (!open) return null;

  function handlePrintOne(receipt: PrintableLoanPaymentReceipt) {
    setPrintError('');
    const result = buildSingleLoanPaymentReceiptPrintHtml(receipt, company);
    if (!openPrintWindow(result.html, result.title)) {
      setPrintError('No se pudo abrir el diálogo de impresión en este dispositivo.');
    }
  }

  async function handleWhatsApp(receipt: PrintableLoanPaymentReceipt) {
    const phone = normalizeWhatsAppPhone(clientPhone ?? receipt.clientPhone);
    if (phone.length < 7 || whatsAppBusyId) return;
    setActionError('');
    setWhatsAppBusyId(receipt.payment.id);
    try {
      const receiptCode = formatLoanPaymentReceiptCode(
        receipt.loanNumber,
        receipt.paymentSequence,
        receipt.payment.id,
      );
      const result = await buildPaymentReceiptWhatsApp({
        phone: clientPhone ?? receipt.clientPhone,
        clientName: clientName || receipt.clientName,
        receiptNumber: receiptCode,
        loanNumber: formatLoanCode(receipt.loanNumber),
        amount: Number(receipt.payment.amount),
        paymentMethod: formatPaymentMethodLabel(receipt.payment.paymentMethod) ?? 'Efectivo',
        paymentDate: receipt.payment.paymentDate,
        remainingBalance: receipt.remainingBalance,
        settings: company
          ? {
              companyName: company.companyName,
              whatsappTemplates: company.whatsappTemplates,
            }
          : undefined,
      });
      const fallbackUrl = `https://wa.me/${phone}?text=${encodeURIComponent(result.text)}`;
      const targetUrl = result.url ?? fallbackUrl;
      if (!openWhatsAppLink(targetUrl)) {
        setActionError('No se pudo abrir WhatsApp.');
      }
    } catch {
      setActionError('No se pudo preparar el mensaje de WhatsApp.');
    } finally {
      setWhatsAppBusyId(null);
    }
  }

  const batchPrintLabel =
    receipts.length > 1 ? `Imprimir los ${receipts.length} recibos` : 'Imprimir recibo';
  const showDeliverButton = Boolean(
    entry && entry.changeAmount > 0 && entry.changeStatus === 'PENDING' && onDeliverNow,
  );
  const showHandoverButton = Boolean(
    entry && entry.changeStatus === 'DELIVERED' && onPrintHandover,
  );

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-foreground/45 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[92dvh] w-[min(94vw,680px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[20px] border border-border-soft bg-card text-text-primary shadow-modal outline-none">
          <header className="iwm-liquidity-gradient flex shrink-0 items-start justify-between gap-3 p-5 text-white">
            <div className="min-w-0">
              <Dialog.Title className="text-lg font-extrabold tracking-tight">
                Recibos de pago
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-xs text-white/80 tabular-nums">
                {clientName} ·{' '}
                {loading
                  ? 'Cargando recibos…'
                  : receipts.length > 1
                    ? `${receipts.length} recibos`
                    : '1 recibo'}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                aria-label="Cerrar recibos"
                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
                type="button"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </Dialog.Close>
          </header>

          <div className="space-y-4 overflow-y-auto bg-card p-5">
            {entry ? (
              <div
                aria-label="Resumen del retiro"
                className="grid grid-cols-3 gap-2 rounded-2xl bg-surface-subtle p-3.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="text-text-muted">Retirado</p>
                  <p className="mt-0.5 truncate font-extrabold text-text-primary tabular-nums">
                    {money(entry.withdrawnAmount)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-text-muted">Aplicado</p>
                  <p className="mt-0.5 truncate font-extrabold text-text-primary tabular-nums">
                    {money(entry.appliedTotal)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-text-muted">Sobrante</p>
                  <p
                    className={`mt-0.5 truncate font-extrabold tabular-nums ${
                      entry.changeAmount > 0
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-text-primary'
                    }`}
                  >
                    {money(entry.changeAmount)}
                  </p>
                </div>
              </div>
            ) : null}

            {loading ? (
              <div aria-label="Cargando recibos" className="space-y-3" role="status">
                <div className="h-24 animate-pulse rounded-2xl bg-surface-muted-ui" />
                <div className="h-24 animate-pulse rounded-2xl bg-surface-muted-ui" />
              </div>
            ) : (
              <>
                {error ? (
                  <div
                    className="flex items-start gap-2 rounded-2xl border border-state-danger/25 bg-state-danger-bg px-4 py-3 text-xs text-state-danger"
                    role="alert"
                  >
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <div className="min-w-0 flex-1 space-y-2">
                      <p className="font-semibold">{error}</p>
                      {onRetry ? (
                        <button
                          className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-card px-3 text-xs font-semibold text-text-primary shadow-soft transition hover:bg-surface-subtle"
                          onClick={onRetry}
                          type="button"
                        >
                          <RefreshCw className="size-3.5" aria-hidden="true" />
                          Reintentar
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {receipts.length > 0 ? (
                  <>
                    <button
                      className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-action-primary px-5 text-sm font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:opacity-60"
                      disabled={loading}
                      onClick={handlePrintAll}
                      type="button"
                    >
                      <Printer className="size-4" aria-hidden="true" />
                      {batchPrintLabel}
                      <ShortcutBadge keys={['P']} tone="onPrimary" />
                    </button>

                    {printError || actionError ? (
                      <p
                        className="rounded-2xl bg-state-danger-bg px-4 py-3 text-xs font-semibold text-state-danger"
                        role="alert"
                      >
                        {printError || actionError}
                      </p>
                    ) : null}

                    <div className="space-y-3">
                      {receipts.map((receipt) => {
                        const loanCode = formatLoanCode(receipt.loanNumber);
                        const receiptCode = formatLoanPaymentReceiptCode(
                          receipt.loanNumber,
                          receipt.paymentSequence,
                          receipt.payment.id,
                        );
                        const method = formatPaymentMethodLabel(receipt.payment.paymentMethod);
                        const reference = receipt.payment.reference?.trim();
                        const breakdown = getReceiptBreakdown(receipt);
                        const phone = normalizeWhatsAppPhone(
                          clientPhone ?? receipt.clientPhone,
                        );
                        const canWhatsApp = phone.length >= 7;
                        const busyWhatsApp = whatsAppBusyId === receipt.payment.id;
                        return (
                          <article
                            className="rounded-2xl bg-surface-subtle p-3.5"
                            key={receipt.payment.id}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-text-secondary">
                                  <span className="rounded-full bg-card px-2 py-0.5 tabular-nums">
                                    Préstamo #{loanCode}
                                  </span>
                                  <span className="rounded-full bg-card px-2 py-0.5 tabular-nums">
                                    Recibo #{receiptCode}
                                  </span>
                                </div>
                                <p className="text-[11px] text-text-muted">
                                  {formatPaymentDate(receipt.payment.paymentDate)}
                                  {method ? ` · ${method}` : ''}
                                  {reference ? ` · ${reference}` : ''}
                                </p>
                              </div>
                              <p className="text-lg font-extrabold text-text-primary tabular-nums">
                                {money(Number(receipt.payment.amount))}
                              </p>
                            </div>

                            {breakdown.length > 0 ? (
                              <div className="mt-3 flex flex-wrap gap-1.5">
                                {breakdown.map((item) => (
                                  <span
                                    className="inline-flex items-center gap-1 rounded-full bg-card px-2 py-0.5 text-[11px] font-semibold text-text-secondary tabular-nums"
                                    key={item.label}
                                  >
                                    <span className="text-text-muted">{item.label}</span>
                                    {money(item.amount)}
                                  </span>
                                ))}
                              </div>
                            ) : null}

                            <div className="mt-3 flex items-center justify-between gap-2 border-t border-border-soft pt-2.5 text-xs">
                              <span className="text-text-muted">Saldo pendiente</span>
                              <span className="font-bold text-text-primary tabular-nums">
                                {money(receipt.remainingBalance)}
                              </span>
                            </div>

                            <div className="mt-3 flex flex-wrap items-center gap-1.5">
                              <button
                                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary-soft px-3 text-xs font-semibold text-primary transition hover:bg-primary-border"
                                onClick={() => handlePrintOne(receipt)}
                                type="button"
                              >
                                <Printer className="size-3.5" aria-hidden="true" />
                                Imprimir
                              </button>
                              {canWhatsApp ? (
                                <button
                                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-card px-3 text-xs font-semibold text-text-secondary transition hover:bg-primary-soft hover:text-primary disabled:opacity-50"
                                  disabled={busyWhatsApp}
                                  onClick={() => void handleWhatsApp(receipt)}
                                  type="button"
                                >
                                  {busyWhatsApp ? (
                                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                                  ) : (
                                    <MessageCircle className="size-3.5" aria-hidden="true" />
                                  )}
                                  WhatsApp
                                </button>
                              ) : null}
                              {receipt.loanId ? (
                                <Link
                                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-card px-3 text-xs font-semibold text-text-secondary transition hover:bg-primary-soft hover:text-primary"
                                  href={`/prestamos/${receipt.loanId}?from=nomina`}
                                >
                                  Ver préstamo
                                </Link>
                              ) : null}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </>
                ) : !error ? (
                  <div className="rounded-2xl bg-surface-subtle px-5 py-8 text-center">
                    <FileText className="mx-auto size-8 text-text-muted" aria-hidden="true" />
                    <p className="mt-3 text-sm font-bold text-text-primary">
                      Sin recibos disponibles
                    </p>
                    <p className="mt-1 text-xs text-text-secondary">
                      Este retiro no tiene pagos de préstamos asociados.
                    </p>
                  </div>
                ) : null}

                {showDeliverButton && entry && onDeliverNow ? (
                  <button
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-amber-400/20 px-3.5 text-xs font-bold text-amber-800 transition hover:bg-amber-400/30 dark:text-amber-300"
                    onClick={() => onDeliverNow(entry)}
                    type="button"
                  >
                    <HandCoins className="size-3.5" aria-hidden="true" />
                    Entregar sobrante
                  </button>
                ) : null}

                {showHandoverButton && entry && onPrintHandover ? (
                  <button
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border-soft bg-card px-3.5 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle hover:text-text-primary"
                    onClick={() => onPrintHandover(entry)}
                    type="button"
                  >
                    <Printer className="size-3.5" aria-hidden="true" />
                    Comprobante de retiro
                  </button>
                ) : null}
              </>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
