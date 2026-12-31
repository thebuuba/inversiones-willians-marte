'use client';

import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Download, MessageCircle, Pencil, Printer, Trash2, X } from 'lucide-react';
import type { LoanDetailPayment } from '@/lib/api/loans';
import { getSettings, type SystemSettings } from '@/lib/api/settings';
import { fetchClientCache } from '@/lib/client-cache';
import { buildReceiptPdfFilename, formatLoanCode, formatLoanPaymentReceiptCode } from '@/lib/codes';
import { formatDop } from '@/lib/currency';
import { printHtmlDocument } from '@/lib/print-document';
import { buildPaymentReceiptWhatsApp, openWhatsAppLink } from '@/lib/whatsapp-smart';
import { useReceiptModalShortcuts } from '@/lib/use-keyboard-shortcuts';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import {
  buildLoanPaymentReceiptMarkup,
  buildSingleLoanPaymentReceiptPrintHtml,
  formatPaymentMethodLabel,
} from './loan-payment-receipt.helpers';

export interface LoanPaymentReceiptModalProps {
  open: boolean;
  onClose: () => void;
  onEdit?: (payment: LoanDetailPayment) => void;
  onDelete?: (payment: LoanDetailPayment) => void;
  payment: LoanDetailPayment | null;
  loanNumber: number;
  paymentSequence?: number;
  clientName: string;
  clientIdentification?: string | null;
  clientPhone?: string | null;
  remainingBalance: number;
  companyName?: string;
}

const money = (value: number) => formatDop(value, { space: true, decimals: 2 });
const actionClass = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition disabled:opacity-50';

export function LoanPaymentReceiptModal(props: LoanPaymentReceiptModalProps) {
  if (!props.open || !props.payment) return null;
  return <PaymentReceipt key={props.payment.id} {...props} payment={props.payment} />;
}

function PaymentReceipt({
  onClose, onEdit, onDelete, payment, loanNumber, paymentSequence, clientName,
  clientIdentification, clientPhone, remainingBalance, companyName = 'Inversiones Willians Marte',
}: LoanPaymentReceiptModalProps & { payment: LoanDetailPayment }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [company, setCompany] = useState<SystemSettings | null>(null);
  useEffect(() => {
    let active = true;
    fetchClientCache('settings', getSettings, 300_000).then((settings) => { if (active) setCompany(settings); }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  const loanCode = formatLoanCode(loanNumber);
  const receiptCode = formatLoanPaymentReceiptCode(loanNumber, paymentSequence, payment.id);
  const reference = payment.reference?.trim();
  const notes = payment.notes?.trim();
  const date = new Date(`${payment.paymentDate.slice(0, 10)}T12:00:00`).toLocaleDateString('es-DO', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
  const method = formatPaymentMethodLabel(payment.paymentMethod);
  const allocations = payment.allocations ?? [];
  const breakdown = [
    { label: 'Capital', amount: allocations.filter((item) => item.type === 'PRINCIPAL').reduce((sum, item) => sum + Number(item.amount), 0) },
    { label: 'Interés', amount: allocations.filter((item) => item.type === 'INTEREST').reduce((sum, item) => sum + Number(item.amount), 0) },
    { label: 'Mora', amount: allocations.filter((item) => item.type === 'PENALTY').reduce((sum, item) => sum + Number(item.amount), 0) },
  ].filter((item) => item.amount > 0);
  const details = [
    ['Fecha', date],
    ['Préstamo', `#${loanCode}`],
    ['Cliente', clientName],
    ...(method ? [['Método', method]] : []),
    ...(reference ? [['Referencia', reference]] : []),
  ];
  let phone = clientPhone?.replace(/\D/g, '') ?? '';
  if (phone.length === 10 && /^(809|829|849)/.test(phone)) phone = `1${phone}`;
  if (phone.startsWith('00')) phone = phone.slice(2);

  const printableReceipt = {
    payment,
    loanNumber,
    paymentSequence,
    clientName,
    clientIdentification,
    clientPhone,
    remainingBalance,
  };

  // Use standalone, escaped markup for both exports; no app styles or controls enter the receipt.
  function receiptMarkup() {
    return buildLoanPaymentReceiptMarkup(printableReceipt, company, companyName);
  }

  function handlePrint() {
    setError(null);
    const { title, html } = buildSingleLoanPaymentReceiptPrintHtml(
      printableReceipt,
      company,
      companyName,
    );
    if (!printHtmlDocument(html, { title })) {
      setError('No se pudo abrir el diálogo de impresión en este dispositivo.');
    }
  }

  async function handleDownload() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const content = document.createElement('div');
      content.innerHTML = receiptMarkup();
      const html2pdf = (await import('html2pdf.js')).default;
      await html2pdf().set({
        margin: 0,
        filename: buildReceiptPdfFilename('Recibo_Pago', clientName, receiptCode),
        image: { type: 'png' as const, quality: 1 },
        html2canvas: { scale: 4, useCORS: true, backgroundColor: '#ffffff' },
        jsPDF: { unit: 'mm', format: [76, 210] as [number, number], orientation: 'portrait' as const },
      }).from(content).save();
    } catch {
      setError('No se pudo descargar el PDF. Inténtalo de nuevo.');
    } finally {
      setBusy(false);
    }
  }

  useReceiptModalShortcuts({
    enabled: true,
    onPrint: handlePrint,
    onDownload: () => { void handleDownload(); },
  });

  async function handleWhatsApp() {
    const result = await buildPaymentReceiptWhatsApp({
      phone: clientPhone,
      clientName,
      receiptNumber: receiptCode,
      loanNumber: loanCode,
      amount: Number(payment.amount),
      paymentMethod: method ?? 'Efectivo',
      paymentDate: payment.paymentDate,
      remainingBalance,
      settings: company
        ? {
            companyName: company.companyName,
            whatsappTemplates: company.whatsappTemplates,
          }
        : undefined,
    });
    const fallbackUrl = phone
      ? `https://wa.me/${phone}?text=${encodeURIComponent(result.text)}`
      : null;
    const targetUrl = result.url ?? fallbackUrl;
    if (targetUrl) {
      openWhatsAppLink(targetUrl);
    }
  }

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-foreground/45 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[92dvh] w-[min(94vw,600px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[20px] border border-border-soft bg-card text-text-primary shadow-modal outline-none">
          <header className="iwm-liquidity-gradient flex shrink-0 items-start justify-between gap-3 p-5 text-white">
            <div className="min-w-0">
              <Dialog.Title className="text-lg font-extrabold tracking-tight">Recibo de pago</Dialog.Title>
              <Dialog.Description className="mt-1 text-xs text-white/80 tabular-nums">Recibo #{receiptCode} · Préstamo #{loanCode} · {clientName}</Dialog.Description>
            </div>
            <div className="flex shrink-0 flex-wrap justify-end gap-2">
              {onEdit && <button type="button" onClick={() => onEdit(payment)} className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-white/25 bg-white/12 px-3 text-xs font-semibold text-white hover:bg-white/20"><Pencil className="size-3.5" aria-hidden="true" />Editar recibo</button>}
              {onDelete && <button type="button" onClick={() => onDelete(payment)} className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-rose-200/40 bg-rose-500/20 px-3 text-xs font-semibold text-white hover:bg-rose-500/35"><Trash2 className="size-3.5" aria-hidden="true" />Eliminar</button>}
              <Dialog.Close aria-label="Cerrar recibo" className="flex size-8 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"><X className="size-4" aria-hidden="true" /></Dialog.Close>
            </div>
          </header>
          <div className="space-y-4 overflow-y-auto bg-card p-5">
            <section className="rounded-2xl bg-surface-subtle p-4" aria-label="Resumen del cobro">
              <p className="text-xs font-medium text-text-muted">Monto recibido</p>
              <p className="mt-1 break-words text-2xl font-extrabold tabular-nums">{money(payment.amount)}</p>
              <dl className="mt-4 space-y-3 text-sm">
                {details.map(([label, value]) => (
                  <div key={label} className="flex flex-wrap justify-between gap-x-4 gap-y-1"><dt className="text-text-muted">{label}</dt><dd className={`min-w-0 break-words tabular-nums ${label === 'Cliente' ? 'font-bold' : 'font-normal'}`}>{value}</dd></div>
                ))}
              </dl>
            </section>
            <div className="flex justify-between gap-4 text-sm"><span>Saldo pendiente</span><strong className="tabular-nums">{money(remainingBalance)}</strong></div>
            {breakdown.length > 0 && <dl className={`grid gap-3 rounded-2xl border border-border-soft p-4 ${breakdown.length > 1 ? 'sm:grid-cols-3' : ''}`}>
              {breakdown.map((item) => <div key={item.label}><dt className="text-xs text-text-muted">{item.label}</dt><dd className="mt-1 text-sm font-normal tabular-nums">{money(item.amount)}</dd></div>)}
            </dl>}
            {notes && <div className="rounded-2xl bg-surface-subtle p-4"><p className="text-xs font-semibold text-text-muted">Notas</p><p className="mt-1 whitespace-pre-wrap break-words text-sm">{notes}</p></div>}
            <p className="text-center text-xs text-text-secondary">Gracias por su pago.</p>
            {error && <p role="alert" className="rounded-2xl bg-state-danger-bg p-4 text-sm text-state-danger">{error}</p>}
          </div>
          <footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-border-soft bg-card p-4">
            <button type="button" onClick={handlePrint} className={`${actionClass} bg-primary-soft text-primary hover:bg-primary-border`}><Printer className="size-4" aria-hidden="true" />Imprimir<ShortcutBadge keys={['P']} tone="soft" /></button>
            <button type="button" onClick={handleDownload} disabled={busy} aria-busy={busy} className={`${actionClass} bg-action-primary text-action-foreground shadow-action hover:bg-action-primary-hover`}><Download className="size-4" aria-hidden="true" />{busy ? 'Descargando…' : 'Descargar PDF'}<ShortcutBadge keys={['D']} tone="onPrimary" /></button>
            {Boolean(clientPhone?.trim()) && phone.length >= 7 && <button type="button" onClick={() => void handleWhatsApp()} className={`${actionClass} bg-primary-soft text-primary hover:bg-primary-border`}><MessageCircle className="size-4" aria-hidden="true" />WhatsApp</button>}
            <Dialog.Close className={`${actionClass} border border-border-soft bg-card text-text-secondary hover:bg-surface-subtle`}>Cerrar<ShortcutBadge keys={['Esc']} tone="subtle" /></Dialog.Close>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
