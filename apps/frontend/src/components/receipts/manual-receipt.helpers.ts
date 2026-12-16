export type ReceiptTemplate = 'pos' | 'vertical' | 'horizontal';

export interface ManualReceiptData {
  receiptNumber: string;
  issueDate: string;
  recipientName: string;
  recipientId: string;
  amount: string;
  concept: string;
  paymentMethod: string;
  reference: string;
  notes: string;
  issuedBy: string;
  companyName: string;
  companyTaxId: string;
  companyPhone: string;
  companyAddress: string;
}

export function parseReceiptAmount(value: string): number {
  const normalized = value.replace(/[^\d.,-]/g, '').replace(/,/g, '');
  const amount = Number(normalized);
  return Number.isFinite(amount) ? Math.max(0, amount) : 0;
}

export function formatReceiptAmount(value: string): string {
  return new Intl.NumberFormat('es-DO', {
    style: 'currency',
    currency: 'DOP',
    minimumFractionDigits: 2,
  }).format(parseReceiptAmount(value));
}

export function formatReceiptDate(value: string): string {
  if (!value) return '';
  return new Intl.DateTimeFormat('es-DO', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(new Date(`${value}T12:00:00`));
}

export function escapeReceiptHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export function buildReceiptPrintDocument(
  data: ManualReceiptData,
  template: ReceiptTemplate,
  amountInWords: string,
): string {
  const value = (input: string, fallback = '-') => escapeReceiptHtml(input.trim() || fallback);
  const optionalRow = (label: string, input: string) =>
    input.trim() ? `<div class="row"><span>${label}</span><strong>${value(input)}</strong></div>` : '';
  const page = template === 'pos'
    ? 'size: 80mm auto; margin: 4mm;'
    : template === 'horizontal'
      ? 'size: letter landscape; margin: 12mm;'
      : 'size: letter portrait; margin: 14mm;';

  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>Recibo ${value(data.receiptNumber)}</title>
<style>
  @page { ${page} }
  * { box-sizing: border-box; }
  body { margin: 0; color: #000000; background: #ffffff; font-family: ${template === 'pos' ? "'Arial', Helvetica, sans-serif" : "'Segoe UI', Arial, Helvetica, sans-serif"}; font-size: ${template === 'pos' ? '13px' : '14px'}; font-weight: 600; line-height: 1.42; font-variant-numeric: tabular-nums; text-rendering: geometricPrecision; -webkit-font-smoothing: none; }
  .receipt { ${template === 'pos' ? 'width: 72mm; box-sizing: border-box;' : 'width: 100%; min-height: 100%;'} margin: 0 auto; overflow-wrap: anywhere; }
  header { ${template === 'pos' ? 'text-align: center; border-bottom: 1.5px dashed #000000;' : 'display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #0D9488;'} padding-bottom: 14px; margin-bottom: 18px; }
  h1 { margin: 0; font-size: ${template === 'pos' ? '15px' : '24px'}; font-weight: 800; }
  h2 { margin: ${template === 'pos' ? '12px 0 2px' : '0'}; font-size: ${template === 'pos' ? '14px' : '20px'}; font-weight: 800; color: #000000; }
  strong { font-weight: 700; }
  p { margin: 3px 0; }
  .meta { ${template === 'pos' ? 'text-align: center;' : 'text-align: right;'} }
  .amount { margin: 18px 0; padding: 14px; border: 2px solid #000000; background: #ffffff; text-align: center; }
  .amount strong { display: block; font-size: ${template === 'pos' ? '21px' : '28px'}; font-weight: 900; }
  .amount small { display: block; margin-top: 6px; font-weight: 700; text-transform: uppercase; line-height: 1.4; }
  .details { display: grid; ${template === 'horizontal' ? 'grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); column-gap: 34px;' : ''} }
  .row { display: flex; justify-content: space-between; gap: 18px; padding: 8px 0; border-bottom: ${template === 'pos' ? '1.5px dashed #000000' : '1.5px solid #000000'}; }
  .row span { color: ${template === 'pos' ? '#000000' : '#1E293B'}; font-weight: 700; }
  .row strong { min-width: 0; color: #000000; font-weight: 700; text-align: right; overflow-wrap: anywhere; }
  .concept { margin-top: 18px; padding: 14px; border: 1.5px solid #000000; }
  .concept strong { display: block; margin-bottom: 6px; color: ${template === 'pos' ? '#000000' : '#1E293B'}; font-weight: ${template === 'pos' ? '800' : '700'}; }
  .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-top: ${template === 'pos' ? '55px' : '80px'}; text-align: center; }
  .signature { border-top: 1.5px solid #000000; padding-top: 7px; }
  footer { margin-top: 28px; text-align: center; color: #000000; font-size: 11.5px; font-weight: 700; }
  ${template === 'pos' ? '.signatures { grid-template-columns: 1fr; gap: 45px; } .details { display: block; }' : ''}
  @media print { body { print-color-adjust: exact; -webkit-print-color-adjust: exact; } }
</style></head><body><main class="receipt">
  <header>
    <div><h1>${value(data.companyName, 'Inversiones Willians Marte')}</h1>${data.companyTaxId.trim() ? `<p>RNC: ${value(data.companyTaxId)}</p>` : ''}${data.companyPhone.trim() ? `<p>Tel: ${value(data.companyPhone)}</p>` : ''}${data.companyAddress.trim() ? `<p>${value(data.companyAddress)}</p>` : ''}</div>
    <div class="meta"><h2>RECIBO</h2><p>No. ${value(data.receiptNumber)}</p><p>${value(formatReceiptDate(data.issueDate))}</p></div>
  </header>
  <section class="amount"><strong>${escapeReceiptHtml(formatReceiptAmount(data.amount))}</strong><small>${value(amountInWords)}</small></section>
  <section class="details">
    <div class="row"><span>Recibido de</span><strong>${value(data.recipientName)}</strong></div>
    ${optionalRow('Cédula / RNC', data.recipientId)}
    <div class="row"><span>Método de pago</span><strong>${value(data.paymentMethod)}</strong></div>
    ${optionalRow('Referencia', data.reference)}
  </section>
  <section class="concept"><strong>Concepto</strong><p>${value(data.concept)}</p>${data.notes.trim() ? `<p><small>${value(data.notes)}</small></p>` : ''}</section>
  <section class="signatures"><div class="signature">Entregado por</div><div class="signature">Recibido por${data.issuedBy.trim() ? `<br><small>${value(data.issuedBy)}</small>` : ''}</div></section>
  <footer>Documento generado manualmente</footer>
</main></body></html>`;
}
