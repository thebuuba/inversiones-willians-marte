'use client';

import { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Download, MessageCircle, Pencil, Printer, X } from 'lucide-react';
import type { LoanDetailPayment } from '@/lib/api/loans';
import { formatDop } from '@/lib/currency';

export interface LoanPaymentReceiptModalProps {
  open: boolean;
  onClose: () => void;
  onEdit?: (payment: LoanDetailPayment) => void;
  payment: LoanDetailPayment | null;
  loanNumber: number;
  clientName: string;
  clientIdentification?: string | null;
  clientPhone?: string | null;
  remainingBalance: number;
  companyName?: string;
}

const money = (value: number) => formatDop(value, { space: true, decimals: 2 });
const actionClass = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition disabled:opacity-50';
const methodLabels: Record<string, string> = {
  CASH: 'Efectivo',
  BANK_DEPOSIT: 'Depósito bancario',
  DEPOSIT: 'Depósito bancario',
  CREDIT_CARD: 'Tarjeta de crédito',
  CARD: 'Tarjeta de crédito',
  CHECK: 'Cheque',
  CHEQUE: 'Cheque',
  TRANSFER: 'Transferencia',
  BANK_TRANSFER: 'Transferencia',
  OTHER: 'Otro',
  Tarjeta: 'Tarjeta de crédito',
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!);
}

export function LoanPaymentReceiptModal(props: LoanPaymentReceiptModalProps) {
  if (!props.open || !props.payment) return null;
  return <PaymentReceipt key={props.payment.id} {...props} payment={props.payment} />;
}

function PaymentReceipt({
  onClose, onEdit, payment, loanNumber, clientName, clientIdentification,
  clientPhone, remainingBalance, companyName = 'Inversiones Willians Marte',
}: LoanPaymentReceiptModalProps & { payment: LoanDetailPayment }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const date = new Date(`${payment.paymentDate.slice(0, 10)}T12:00:00`).toLocaleDateString('es-DO', {
    day: '2-digit', month: 'long', year: 'numeric',
  });
  const method = payment.paymentMethod
    ? methodLabels[payment.paymentMethod] ?? payment.paymentMethod
    : 'Sin especificar';
  const allocations = payment.allocations ?? [];
  const breakdown = allocations.length ? [
    { label: 'Capital', amount: allocations.filter((item) => item.type === 'PRINCIPAL').reduce((sum, item) => sum + Number(item.amount), 0) },
    { label: 'Interés', amount: allocations.filter((item) => item.type === 'INTEREST').reduce((sum, item) => sum + Number(item.amount), 0) },
    { label: 'Mora', amount: allocations.filter((item) => item.type === 'PENALTY').reduce((sum, item) => sum + Number(item.amount), 0) },
  ] : [{ label: 'Total recibido', amount: Number(payment.amount) }];
  const details = [
    ['Fecha del cobro', date],
    ['Método de pago', method],
    ['Referencia', payment.reference || 'Sin referencia'],
    ['Recibido por', payment.receivedBy?.name || 'Sin especificar'],
    ['Saldo pendiente actual', money(remainingBalance)],
  ];
  let phone = clientPhone?.replace(/\D/g, '') ?? '';
  if (phone.length === 10 && /^(809|829|849)/.test(phone)) phone = `1${phone}`;
  if (phone.startsWith('00')) phone = phone.slice(2);

  // Use standalone, escaped markup for both exports; no app styles or controls enter the receipt.
  function receiptMarkup() {
    const row = (label: string, value: string) => `<tr><td style="padding:3px 0;vertical-align:top;font-weight:700">${escapeHtml(label)}</td><td style="padding:3px 0;text-align:right;overflow-wrap:anywhere">${escapeHtml(value)}</td></tr>`;
    return `<div style="box-sizing:border-box;width:72mm;margin:0 auto;padding:3mm 2.5mm;background:#ffffff;color:#000000;font-family:'Arial',Helvetica,sans-serif;font-size:13px;font-weight:600;line-height:1.42;font-variant-numeric:tabular-nums;text-rendering:geometricPrecision;-webkit-font-smoothing:none;-webkit-print-color-adjust:exact;print-color-adjust:exact;overflow-wrap:anywhere">
      <h2 style="margin:0;text-align:center;font-size:16px;font-weight:800">${escapeHtml(companyName)}</h2>
      <h3 style="text-align:center;font-weight:800">Recibo de cobro</h3>
      <p>Préstamo #${loanNumber}<br>Cliente: ${escapeHtml(clientName)}${clientIdentification ? `<br>Cédula: ${escapeHtml(clientIdentification)}` : ''}<br>Recibo: ${escapeHtml(payment.id)}</p>
      <p style="text-align:center;font-size:22px;font-weight:900">${escapeHtml(money(payment.amount))}</p>
      <table style="width:100%;border-collapse:collapse;table-layout:fixed">${details.map(([label, value]) => row(label, value)).join('')}</table>
      <hr style="border:0;border-top:1.5px dashed #000000">
      <table style="width:100%;border-collapse:collapse">${breakdown.map((item) => row(item.label, money(item.amount))).join('')}</table>
      ${payment.notes ? `<p style="white-space:pre-wrap"><strong style="font-weight:700">Notas:</strong><br>${escapeHtml(payment.notes)}</p>` : ''}
      <p style="text-align:center">Gracias por su pago.</p>
    </div>`;
  }

  async function handlePrint() {
    setError(null);
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      setError('Permite las ventanas emergentes para imprimir el recibo.');
      return;
    }
    try {
      printWindow.opener = null;
      printWindow.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Recibo de cobro · Préstamo ${loanNumber}</title><style>@page{size:76mm auto;margin:0}html,body{margin:0;padding:0;width:76mm;background:#ffffff;color:#000000;-webkit-print-color-adjust:exact;print-color-adjust:exact;text-rendering:geometricPrecision;-webkit-font-smoothing:none}*{box-sizing:border-box}</style></head><body>${receiptMarkup()}</body></html>`);
      printWindow.document.close();
      printWindow.onafterprint = () => printWindow.close();
      await new Promise((resolve) => setTimeout(resolve, 250));
      if (!printWindow.closed) {
        printWindow.focus();
        printWindow.print();
      }
    } catch {
      printWindow.close();
      setError('No se pudo imprimir el recibo. Inténtalo de nuevo.');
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
        filename: `Recibo_Cobro_${loanNumber}_${payment.id.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`,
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

  function handleWhatsApp() {
    const message = [
      companyName, `Hola, ${clientName}. Confirmamos la recepción de tu pago.`,
      `Préstamo #${loanNumber}`, `Recibo: ${payment.id}`, `Monto recibido: ${money(payment.amount)}`,
      `Fecha: ${date}`, `Método: ${method}`, payment.reference ? `Referencia: ${payment.reference}` : null,
      `Saldo pendiente actual: ${money(remainingBalance)}`, 'Gracias por tu pago.',
    ].filter(Boolean).join('\n');
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
  }

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[92dvh] w-[min(94vw,600px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[20px] border border-border-soft bg-card text-text-primary shadow-modal outline-none">
          <header className="iwm-liquidity-gradient flex shrink-0 items-start justify-between gap-3 p-5 text-white">
            <div className="min-w-0">
              <Dialog.Title className="text-lg font-extrabold tracking-tight">Recibo de cobro</Dialog.Title>
              <Dialog.Description className="mt-1 text-xs text-white/80 tabular-nums">Préstamo #{loanNumber} · {clientName}</Dialog.Description>
            </div>
            <div className="flex shrink-0 flex-wrap justify-end gap-2">
              {onEdit && <button type="button" onClick={() => onEdit(payment)} className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-white/25 bg-white/12 px-3 text-xs font-semibold text-white hover:bg-white/20"><Pencil className="size-3.5" aria-hidden="true" />Editar recibo</button>}
              <Dialog.Close aria-label="Cerrar recibo" className="flex size-8 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"><X className="size-4" aria-hidden="true" /></Dialog.Close>
            </div>
          </header>
          <div className="space-y-4 overflow-y-auto bg-card p-5">
            <section className="rounded-2xl bg-surface-subtle p-4" aria-label="Resumen del cobro">
              <p className="text-xs font-medium text-text-muted">Monto recibido</p>
              <p className="mt-1 break-words text-2xl font-extrabold tabular-nums">{money(payment.amount)}</p>
              <span className="mt-2 inline-flex rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary">{method}</span>
              {clientIdentification && <p className="mt-3 text-xs text-text-secondary tabular-nums">Cédula: {clientIdentification}</p>}
              <dl className="mt-4 space-y-3 text-sm">
                {details.filter(([label]) => label !== 'Método de pago').map(([label, value]) => (
                  <div key={label} className="flex flex-wrap justify-between gap-x-4 gap-y-1"><dt className="text-text-muted">{label}</dt><dd className="min-w-0 break-words font-semibold tabular-nums">{value}</dd></div>
                ))}
              </dl>
            </section>
            <dl className={`grid gap-3 rounded-2xl border border-border-soft p-4 ${breakdown.length > 1 ? 'sm:grid-cols-3' : ''}`}>
              {breakdown.map((item) => <div key={item.label}><dt className="text-xs text-text-muted">{item.label}</dt><dd className="mt-1 text-sm font-bold tabular-nums">{money(item.amount)}</dd></div>)}
            </dl>
            {payment.notes && <div className="rounded-2xl bg-surface-subtle p-4"><p className="text-xs font-semibold text-text-muted">Notas</p><p className="mt-1 whitespace-pre-wrap break-words text-sm">{payment.notes}</p></div>}
            {error && <p role="alert" className="rounded-2xl bg-state-danger-bg p-4 text-sm text-state-danger">{error}</p>}
          </div>
          <footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-border-soft bg-card p-4">
            <button type="button" onClick={handlePrint} className={`${actionClass} bg-primary-soft text-primary hover:bg-primary-border`}><Printer className="size-4" aria-hidden="true" />Imprimir</button>
            <button type="button" onClick={handleDownload} disabled={busy} aria-busy={busy} className={`${actionClass} bg-primary text-text-inverse shadow-action hover:bg-primary-hover`}><Download className="size-4" aria-hidden="true" />{busy ? 'Descargando…' : 'Descargar PDF'}</button>
            {phone && <button type="button" onClick={handleWhatsApp} className={`${actionClass} bg-primary-soft text-primary hover:bg-primary-border`}><MessageCircle className="size-4" aria-hidden="true" />WhatsApp</button>}
            <Dialog.Close className={`${actionClass} border border-border-soft bg-card text-text-secondary hover:bg-surface-subtle`}>Cerrar</Dialog.Close>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
