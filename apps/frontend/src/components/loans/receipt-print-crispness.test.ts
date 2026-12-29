import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const paymentModalSource = readFileSync(new URL('./loan-payment-receipt-modal.tsx', import.meta.url), 'utf8');
const paymentHelpersSource = readFileSync(new URL('./loan-payment-receipt.helpers.ts', import.meta.url), 'utf8');
const paymentSource = `${paymentModalSource}\n${paymentHelpersSource}`;
const disbursementSource = readFileSync(new URL('./loan-disbursement-receipt-modal.tsx', import.meta.url), 'utf8');
const manualSource = readFileSync(new URL('../receipts/manual-receipt.helpers.ts', import.meta.url), 'utf8');

for (const [name, source] of [
  ['payment', paymentSource],
  ['disbursement', disbursementSource],
  ['manual', manualSource],
] as const) {
  test(`${name} receipt uses normal text with bold emphasis and crisp black sans-serif ink`, () => {
    assert.doesNotMatch(source, /Courier New/i);
    assert.match(source, /'Arial',\s*Helvetica,\s*sans-serif/);
    assert.match(source, /color:\s*['"]?#000000\b/);
    assert.match(source, /background:\s*['"]?#ffffff\b/);
    assert.match(source, /(?:font-weight:\s*|fontWeight:\s*)400\b/);
    assert.match(source, /(?:font-weight:\s*|fontWeight:\s*)[78]00\b/);
    assert.doesNotMatch(source, /(?:font-weight:\s*|fontWeight:\s*)600\b/);
    assert.match(source, /(?:box-sizing:\s*|boxSizing:\s*')border-box/);
    assert.match(source, /text-rendering:\s*geometricPrecision/);
    assert.match(source, /-webkit-font-smoothing:\s*none/);
    assert.match(source, /(?:font-variant-numeric:\s*|fontVariantNumeric:\s*')tabular-nums/);
    assert.doesNotMatch(source, /#edf7f1|#5d6d64|#d8e1dc|#17231d/i);
  });
}

for (const [name, source] of [
  ['payment', paymentSource],
  ['disbursement', disbursementSource],
] as const) {
  test(`${name} PDF export uses lossless PNG at scale four on white`, () => {
    assert.match(source, /image:\s*\{\s*type:\s*'png' as const,\s*quality:\s*1\s*\}/);
    assert.match(source, /html2canvas:\s*\{\s*scale:\s*4,\s*useCORS:\s*true,\s*backgroundColor:\s*'#ffffff'\s*\}/);
    assert.doesNotMatch(source, /jpe?g/i);
  });

  test(`${name} thermal receipt fits inside a 76mm page without shrink-to-fit`, () => {
    assert.match(source, /size:\s*76mm auto/);
    assert.match(source, /width:\s*'?72mm/);
    assert.match(source, /padding:\s*'?3mm 2\.5mm/);
    assert.match(source, /margin:\s*'?0 auto/);
    assert.match(source, /1\.5px dashed #000000/);
    assert.doesNotMatch(source, /1px (?:dashed|solid)/);
    assert.match(source, /-webkit-print-color-adjust:\s*exact/);
    assert.match(source, /print-color-adjust:\s*exact/);
  });
}

test('payment receipt keeps a normal 13px base and a bold 21px amount', () => {
  assert.match(paymentSource, /font-size:13px;font-weight:400;line-height:1\.42/);
  assert.match(paymentSource, /font-size:21px;font-weight:800/);
});

test('disbursement receipt emphasizes the amount while words and signature labels remain normal', () => {
  assert.match(disbursementSource, /fontSize: '13px',\s*fontWeight: 400/);
  assert.match(disbursementSource, /fontSize: '18px', fontWeight: 800/);
  assert.match(disbursementSource, /fontSize: '11\.5px', fontWeight: 400/);
  assert.equal((disbursementSource.match(/border: '1\.5px solid #000000'/g) ?? []).length, 2);
});

test('loan receipts use simple codes in every output without exposing the payment UUID', () => {
  assert.match(paymentSource, /paymentSequence\?: number/);
  assert.match(paymentSource, /formatLoanCode\(loanNumber\)/);
  assert.match(paymentSource, /formatLoanPaymentReceiptCode\(loanNumber, paymentSequence, payment.id\)/);
  // Internal identity is allowed only as the React key and the formatter fallbacks.
  assert.equal((paymentModalSource.match(/payment\.id/g) ?? []).length, 2);
  assert.match(paymentHelpersSource, /formatLoanPaymentReceiptCode\(/);
  assert.match(paymentSource, /buildReceiptPdfFilename\('Recibo_Pago', clientName, receiptCode\)/);
  assert.match(paymentSource, /`Recibo #\$\{receiptCode\}`/);
  assert.match(paymentSource, /`Préstamo #\$\{loanCode\}`/);
  assert.match(disbursementSource, /formatLoanDisbursementReceiptCode\(issuance.receiptNumber\)/);
  assert.match(disbursementSource, /formatLoanCode\(loan.number\)/);
  assert.match(disbursementSource, /buildReceiptPdfFilename\('Recibo_Desembolso', receipt\.snapshot\.client\.name, receiptCode\)/);
});

test('loan payment receipt omits empty metadata and zero allocations', () => {
  assert.doesNotMatch(paymentSource, /Recibido por|Sin referencia|Sin especificar|Total recibido/);
  assert.match(paymentSource, /payment.reference\?\.trim\(\)/);
  assert.match(paymentSource, /payment.notes\?\.trim\(\)/);
  assert.match(paymentSource, /\.filter\(\(item\) => item.amount > 0\)/);
  assert.match(paymentSource, /breakdown.length > 0/);
  assert.match(paymentSource, /method \? \[\['Método', method\]\] : \[\]/);
  assert.match(paymentSource, /fetchClientCache\('settings', getSettings, 300_000\)/);
  assert.match(paymentSource, /company\?\.companyName\?\.trim\(\) \|\| (?:fallbackCompanyName|companyName)/);
});
