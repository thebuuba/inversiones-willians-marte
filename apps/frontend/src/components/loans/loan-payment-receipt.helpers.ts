import type { LoanDetailPayment } from '@/lib/api/loans';
import type { SystemSettings } from '@/lib/api/settings';
import { formatLoanCode, formatLoanPaymentReceiptCode } from '@/lib/codes';
import { formatDop } from '@/lib/currency';
import { escapeHtml } from '@/lib/utils';

export interface PrintableLoanPaymentReceipt {
  payment: LoanDetailPayment;
  loanId?: string;
  loanNumber: number;
  paymentSequence?: number;
  clientName: string;
  clientIdentification?: string | null;
  clientPhone?: string | null;
  remainingBalance: number;
}

type CompanyPrintInfo = Pick<
  SystemSettings,
  'companyName' | 'companyTaxId' | 'companyPhone' | 'companyAddress'
>;

const DEFAULT_COMPANY_NAME = 'Inversiones Willians Marte';
const money = (value: number) => formatDop(value, { space: true, decimals: 2 });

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

export function formatPaymentMethodLabel(method?: string | null): string | null {
  const trimmed = method?.trim();
  if (!trimmed) return null;
  return methodLabels[trimmed] ?? methodLabels[trimmed.toUpperCase()] ?? trimmed;
}

export function buildLoanPaymentReceiptMarkup(
  receipt: PrintableLoanPaymentReceipt,
  company?: CompanyPrintInfo | null,
  fallbackCompanyName = DEFAULT_COMPANY_NAME,
): string {
  const { payment, loanNumber, paymentSequence, clientName, remainingBalance } = receipt;
  const businessName = company?.companyName?.trim() || fallbackCompanyName;
  const loanCode = formatLoanCode(loanNumber);
  const receiptCode = formatLoanPaymentReceiptCode(loanNumber, paymentSequence, payment.id);
  const reference = payment.reference?.trim();
  const notes = payment.notes?.trim();
  const date = new Date(`${payment.paymentDate.slice(0, 10)}T12:00:00`).toLocaleDateString('es-DO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const method = formatPaymentMethodLabel(payment.paymentMethod);
  const allocations = payment.allocations ?? [];
  const breakdown = [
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
  const details: Array<[string, string]> = [
    ['Fecha', date],
    ['Préstamo', `#${loanCode}`],
    ['Cliente', clientName],
    ...(method ? [['Método', method] as [string, string]] : []),
    ...(reference ? [['Referencia', reference] as [string, string]] : []),
  ];

  const row = (label: string, value: string, bold = false) =>
    `<tr><td style="padding:3px 0;vertical-align:top;font-weight:400">${escapeHtml(label)}</td><td style="padding:3px 0;text-align:right;overflow-wrap:anywhere;font-weight:${bold ? 700 : 400}">${escapeHtml(value)}</td></tr>`;

  return `<div style="box-sizing:border-box;width:72mm;margin:0 auto;padding:3mm 2.5mm;background:#ffffff;color:#000000;font-family:'Arial',Helvetica,sans-serif;font-size:13px;font-weight:400;line-height:1.42;font-variant-numeric:tabular-nums;text-rendering:geometricPrecision;-webkit-font-smoothing:none;-webkit-print-color-adjust:exact;print-color-adjust:exact;overflow-wrap:anywhere">
      <header style="text-align:center">
        <h2 style="margin:0;font-size:15px;font-weight:700">${escapeHtml(businessName)}</h2>
        ${company?.companyTaxId ? `<div style="font-size:11.5px">RNC: ${escapeHtml(company.companyTaxId)}</div>` : ''}
        ${company?.companyPhone ? `<div style="font-size:11.5px">Tel: ${escapeHtml(company.companyPhone)}</div>` : ''}
        ${company?.companyAddress ? `<div style="font-size:11.5px">${escapeHtml(company.companyAddress)}</div>` : ''}
        <h3 style="margin:10px 0 2px;font-size:13.5px;font-weight:700">RECIBO DE PAGO</h3>
        <p style="margin:0 0 8px;font-size:12px">No. ${escapeHtml(receiptCode)}</p>
      </header>
      <table style="width:100%;border-collapse:collapse;table-layout:fixed;border-top:1.5px dashed #000000;border-bottom:1.5px dashed #000000">${details.map(([label, value]) => row(label, value, label === 'Cliente')).join('')}</table>
      <div style="text-align:center;padding:10px 0;border-bottom:1.5px dashed #000000">
        <div style="font-size:11px;letter-spacing:0.06em">MONTO PAGADO</div>
        <div style="font-size:21px;font-weight:800">${escapeHtml(money(payment.amount))}</div>
      </div>
      ${breakdown.length > 0 ? `<table style="width:100%;border-collapse:collapse">${breakdown.map((item) => row(item.label, money(item.amount))).join('')}</table>` : ''}
      <table style="width:100%;border-collapse:collapse;border-top:1.5px dashed #000000">${row('Saldo pendiente', money(remainingBalance), true)}</table>
      ${notes ? `<p style="white-space:pre-wrap;font-size:11.5px">Nota: ${escapeHtml(notes)}</p>` : ''}
      <p style="text-align:center;font-size:11.5px;font-weight:400">Gracias por su pago.</p>
    </div>`;
}

export function buildSingleLoanPaymentReceiptPrintHtml(
  receipt: PrintableLoanPaymentReceipt,
  company?: CompanyPrintInfo | null,
  fallbackCompanyName = DEFAULT_COMPANY_NAME,
): { title: string; html: string } {
  const loanCode = formatLoanCode(receipt.loanNumber);
  const receiptCode = formatLoanPaymentReceiptCode(
    receipt.loanNumber,
    receipt.paymentSequence,
    receipt.payment.id,
  );
  const title = [`Recibo #${receiptCode}`, receipt.clientName, `Préstamo #${loanCode}`].join(' · ');
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>@page{size:76mm auto;margin:0}html,body{margin:0;padding:0;width:76mm;background:#ffffff;color:#000000;-webkit-print-color-adjust:exact;print-color-adjust:exact;text-rendering:geometricPrecision;-webkit-font-smoothing:none}*{box-sizing:border-box}</style></head><body>${buildLoanPaymentReceiptMarkup(receipt, company, fallbackCompanyName)}</body></html>`;
  return { title, html };
}

export function buildBatchLoanPaymentReceiptsPrintHtml(
  receipts: readonly PrintableLoanPaymentReceipt[],
  company?: CompanyPrintInfo | null,
  fallbackCompanyName = DEFAULT_COMPANY_NAME,
): { title: string; html: string } {
  if (receipts.length === 0) {
    const title = 'Recibos de pago';
    const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>@page{size:76mm auto;margin:0}html,body{margin:0;padding:0;width:76mm;background:#ffffff;color:#000000;-webkit-print-color-adjust:exact;print-color-adjust:exact;text-rendering:geometricPrecision;-webkit-font-smoothing:none}*{box-sizing:border-box}</style></head><body></body></html>`;
    return { title, html };
  }

  if (receipts.length === 1) {
    return buildSingleLoanPaymentReceiptPrintHtml(receipts[0], company, fallbackCompanyName);
  }

  const clientNames = Array.from(
    new Set(receipts.map((item) => item.clientName.trim()).filter(Boolean)),
  );
  const title =
    clientNames.length === 1
      ? `Recibos de pago (${receipts.length}) · ${clientNames[0]}`
      : `Recibos de pago (${receipts.length})`;

  const body = receipts
    .map(
      (receipt) =>
        `<section class="receipt-page">${buildLoanPaymentReceiptMarkup(receipt, company, fallbackCompanyName)}</section>`,
    )
    .join('');

  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>@page{size:76mm auto;margin:0}html,body{margin:0;padding:0;width:76mm;background:#ffffff;color:#000000;-webkit-print-color-adjust:exact;print-color-adjust:exact;text-rendering:geometricPrecision;-webkit-font-smoothing:none}*{box-sizing:border-box}.receipt-page{margin:0;padding:0}.receipt-page:not(:last-child){border-bottom:1.5px dashed #000000;padding-bottom:6mm;margin-bottom:4mm;page-break-after:always;break-after:page}@media print{.receipt-page:not(:last-child){border-bottom:1.5px dashed #000000;padding-bottom:4mm;margin-bottom:0;page-break-after:always;break-after:page}}</style></head><body>${body}</body></html>`;
  return { title, html };
}
