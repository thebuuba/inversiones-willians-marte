import assert from 'node:assert/strict';
import test from 'node:test';
import type { LoanDetailPayment } from '@/lib/api/loans';
import {
  buildBatchLoanPaymentReceiptsPrintHtml,
  buildLoanPaymentReceiptMarkup,
  buildSingleLoanPaymentReceiptPrintHtml,
  formatPaymentMethodLabel,
  type PrintableLoanPaymentReceipt,
} from './loan-payment-receipt.helpers.ts';

function makePayment(overrides: Partial<LoanDetailPayment> = {}): LoanDetailPayment {
  return {
    id: 'pay-1',
    amount: 5500,
    paymentDate: '2026-12-25',
    paymentMethod: 'BANK_TRANSFER',
    reference: 'REF-001',
    notes: 'Pago de nómina',
    allocations: [
      { id: 'alloc-1', scheduleId: 'sch-1', type: 'PRINCIPAL', amount: 4000 },
      { id: 'alloc-2', scheduleId: 'sch-1', type: 'INTEREST', amount: 1500 },
      { id: 'alloc-3', scheduleId: 'sch-1', type: 'PENALTY', amount: 0 },
    ],
    ...overrides,
  } as LoanDetailPayment;
}

function makeReceipt(
  overrides: Partial<PrintableLoanPaymentReceipt> = {},
): PrintableLoanPaymentReceipt {
  return {
    payment: makePayment(),
    loanId: 'loan-1',
    loanNumber: 12,
    paymentSequence: 3,
    clientName: 'María Pérez',
    clientIdentification: '001-1234567-8',
    clientPhone: '809-555-0101',
    remainingBalance: 14500,
    ...overrides,
  };
}

test('formatPaymentMethodLabel maps known codes case-insensitively and preserves unknown labels', () => {
  assert.equal(formatPaymentMethodLabel('CASH'), 'Efectivo');
  assert.equal(formatPaymentMethodLabel('cash'), 'Efectivo');
  assert.equal(formatPaymentMethodLabel('BANK_TRANSFER'), 'Transferencia');
  assert.equal(formatPaymentMethodLabel('BANK_DEPOSIT'), 'Depósito bancario');
  assert.equal(formatPaymentMethodLabel('CARD'), 'Tarjeta de crédito');
  assert.equal(formatPaymentMethodLabel('Tarjeta'), 'Tarjeta de crédito');
  assert.equal(formatPaymentMethodLabel('CHEQUE'), 'Cheque');
  assert.equal(formatPaymentMethodLabel('OTHER'), 'Otro');
  assert.equal(formatPaymentMethodLabel('Efectivo'), 'Efectivo');
  assert.equal(formatPaymentMethodLabel('   '), null);
  assert.equal(formatPaymentMethodLabel(null), null);
  assert.equal(formatPaymentMethodLabel(undefined), null);
});

test('buildLoanPaymentReceiptMarkup renders thermal 72mm receipt with company info and skips zero allocations', () => {
  const markup = buildLoanPaymentReceiptMarkup(makeReceipt(), {
    companyName: 'IWM Finanzas',
    companyTaxId: '1-30-12345-6',
    companyPhone: '809-555-0000',
    companyAddress: 'Av. Principal #10',
  });

  assert.match(markup, /width:72mm/);
  assert.match(markup, /background:#ffffff;color:#000000/);
  assert.match(markup, /'Arial',Helvetica,sans-serif/);
  assert.match(markup, /font-size:13px;font-weight:400;line-height:1\.42/);
  assert.match(markup, /font-size:21px;font-weight:800/);
  assert.match(markup, /1\.5px dashed #000000/);
  assert.match(markup, /IWM Finanzas/);
  assert.match(markup, /RNC: 1-30-12345-6/);
  assert.match(markup, /Tel: 809-555-0000/);
  assert.match(markup, /Av\. Principal #10/);
  assert.match(markup, /RECIBO DE PAGO/);
  assert.match(markup, /No\. 3/);
  assert.match(markup, /María Pérez/);
  assert.match(markup, /Transferencia/);
  assert.match(markup, /REF-001/);
  assert.match(markup, /Capital/);
  assert.match(markup, /Interés/);
  assert.doesNotMatch(markup, /<td>Mora<\/td>|>Mora</);
  assert.match(markup, /Saldo pendiente/);
  assert.match(markup, /Nota: Pago de nómina/);
  assert.match(markup, /Gracias por su pago\./);
});

test('buildLoanPaymentReceiptMarkup escapes dynamic HTML strings and omits empty metadata', () => {
  const receipt = makeReceipt({
    clientName: '<script>alert("xss")</script>',
    payment: makePayment({
      paymentMethod: null,
      reference: '   ',
      notes: 'O\'Brien & <b>Co</b>',
      allocations: [],
    }),
  });
  const markup = buildLoanPaymentReceiptMarkup(receipt, {
    companyName: 'A & B <Corp>',
    companyTaxId: '',
    companyPhone: '',
    companyAddress: '',
  });

  assert.doesNotMatch(markup, /<script>/);
  assert.match(markup, /&lt;script&gt;alert\(&quot;xss&quot;\)&lt;\/script&gt;/);
  assert.match(markup, /A &amp; B &lt;Corp&gt;/);
  assert.match(markup, /O&#039;Brien &amp; &lt;b&gt;Co&lt;\/b&gt;/);
  assert.doesNotMatch(markup, /Método|Referencia|RNC:|Tel:/);
});

test('buildSingleLoanPaymentReceiptPrintHtml builds standalone 76mm print document with escaped title', () => {
  const receipt = makeReceipt({
    clientName: 'Ana & Luis <Test>',
    loanNumber: 7,
    paymentSequence: 2,
  });
  const result = buildSingleLoanPaymentReceiptPrintHtml(receipt, null, 'Mi Empresa');

  assert.equal(result.title, 'Recibo #2 · Ana & Luis <Test> · Préstamo #7');
  assert.match(result.html, /^<!doctype html><html lang="es">/);
  assert.match(result.html, /@page\{size:76mm auto;margin:0\}/);
  assert.match(result.html, /<title>Recibo #2 · Ana &amp; Luis &lt;Test&gt; · Préstamo #7<\/title>/);
  assert.match(result.html, /Mi Empresa/);
  assert.doesNotMatch(result.html, /class="receipt-page"/);
});

test('buildBatchLoanPaymentReceiptsPrintHtml handles empty, single, and multiple receipts with page breaks', () => {
  const empty = buildBatchLoanPaymentReceiptsPrintHtml([]);
  assert.equal(empty.title, 'Recibos de pago');
  assert.match(empty.html, /<body><\/body>/);

  const first = makeReceipt({
    loanNumber: 12,
    paymentSequence: 3,
    clientName: 'María Pérez',
    payment: makePayment({ id: 'pay-1', amount: 3000 }),
  });
  const single = buildBatchLoanPaymentReceiptsPrintHtml([first]);
  assert.equal(single.title, 'Recibo #3 · María Pérez · Préstamo #12');
  assert.doesNotMatch(single.html, /class="receipt-page"/);

  const second = makeReceipt({
    loanId: 'loan-2',
    loanNumber: 15,
    paymentSequence: 1,
    clientName: 'María Pérez',
    remainingBalance: 8000,
    payment: makePayment({ id: 'pay-2', amount: 2500, reference: 'REF-002' }),
  });
  const batchSameClient = buildBatchLoanPaymentReceiptsPrintHtml([first, second]);
  assert.equal(batchSameClient.title, 'Recibos de pago (2) · María Pérez');
  assert.equal(
    (batchSameClient.html.match(/<section class="receipt-page">/g) ?? []).length,
    2,
  );
  assert.match(
    batchSameClient.html,
    /@media print\{[^}]*\.receipt-page:not\(:last-child\)\{[^}]*page-break-after:always;break-after:page/,
  );
  assert.match(batchSameClient.html, /border-bottom:1\.5px dashed #000000/);
  assert.match(batchSameClient.html, /No\. 3/);
  assert.match(batchSameClient.html, /No\. 1/);
  assert.match(batchSameClient.html, /REF-002/);

  const third = makeReceipt({
    loanId: 'loan-3',
    loanNumber: 20,
    paymentSequence: 1,
    clientName: 'Carlos Gómez',
    payment: makePayment({ id: 'pay-3', amount: 1000 }),
  });
  const batchMixed = buildBatchLoanPaymentReceiptsPrintHtml([first, third]);
  assert.equal(batchMixed.title, 'Recibos de pago (2)');
  assert.equal((batchMixed.html.match(/<section class="receipt-page">/g) ?? []).length, 2);
});
