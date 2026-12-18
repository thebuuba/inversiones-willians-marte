import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildReceiptPdfFilename,
  formatInvestmentCode,
  formatInvestorCode,
  formatInvestorReceiptCode,
  formatLoanCode,
  formatLoanDisbursementReceiptCode,
  formatLoanPaymentReceiptCode,
  getLoanPaymentSequence,
} from './codes.ts';

test('builds receipt PDF filenames with normal and accented Spanish names', () => {
  assert.equal(buildReceiptPdfFilename('Recibo_Pago', 'Juan Bonilla', '2'), 'Recibo_Pago_Juan_Bonilla_2.pdf');
  assert.equal(buildReceiptPdfFilename('Recibo_Desembolso', '  José María Peña  ', '3'), 'Recibo_Desembolso_Jose_Maria_Pena_3.pdf');
});

test('sanitizes filesystem characters in receipt names and codes', () => {
  assert.equal(buildReceiptPdfFilename('Recibo_Pago', 'Ana / Luis: *?', '2'), 'Recibo_Pago_Ana_Luis_2.pdf');
  assert.equal(buildReceiptPdfFilename('Recibo_Pago', 'Ana', ' / Cód: 2 *? '), 'Recibo_Pago_Ana_Cod_2.pdf');
});

test('falls back to the receipt code when the person name is empty', () => {
  for (const name of ['', '   ', null, undefined, '/:*?']) {
    assert.equal(buildReceiptPdfFilename('Recibo_Pago', name, '2'), 'Recibo_Pago_2.pdf');
  }
});

test('falls back to zero when the sanitized receipt code is empty', () => {
  for (const code of ['', '   ', '/:*?']) {
    assert.equal(buildReceiptPdfFilename('Recibo_Pago', 'Ana', code), 'Recibo_Pago_Ana_0.pdf');
    assert.equal(buildReceiptPdfFilename('Recibo_Pago', null, code), 'Recibo_Pago_0.pdf');
  }
});

test('limits sanitized receipt names and codes to 60 characters each', () => {
  assert.equal(
    buildReceiptPdfFilename('Recibo_Pago', 'Á'.repeat(61), '9'.repeat(61)),
    `Recibo_Pago_${'A'.repeat(60)}_${'9'.repeat(60)}.pdf`,
  );
});

test('formats loan and disbursement codes as plain sequential numbers from 1 to infinity', () => {
  assert.equal(formatLoanCode(1), '1');
  assert.equal(formatLoanCode(48), '48');
  assert.equal(formatLoanCode(1250), '1250');
  assert.equal(formatLoanDisbursementReceiptCode(48), '48');
  assert.equal(formatLoanDisbursementReceiptCode(5), '5');
  assert.doesNotMatch(formatLoanCode(48), /-/);
  assert.doesNotMatch(formatLoanDisbursementReceiptCode(48), /-/);
});

test('formats loan payment receipt codes as plain numbers without dashes or raw UUIDs', () => {
  assert.equal(formatLoanPaymentReceiptCode(48, 1), '1');
  assert.equal(formatLoanPaymentReceiptCode(48, 12), '12');
  const fallback = formatLoanPaymentReceiptCode(48, undefined, 'f47ac10b-58cc-4372-a567-0e02b2c3d479');
  assert.match(fallback, /^[1-9]\d*$/);
  assert.doesNotMatch(fallback, /-|f47ac10b/i);
});

test('computes stable chronological payment sequence per loan', () => {
  const payments = [
    { id: 'pay-b', paymentDate: '2026-11-15T12:00:00Z' },
    { id: 'pay-a', paymentDate: '2026-10-15T12:00:00Z' },
    { id: 'pay-c', paymentDate: '2026-12-15T12:00:00Z' },
  ];
  assert.equal(getLoanPaymentSequence(payments, 'pay-a'), 1);
  assert.equal(getLoanPaymentSequence(payments, 'pay-b'), 2);
  assert.equal(getLoanPaymentSequence(payments, 'pay-c'), 3);
  assert.equal(getLoanPaymentSequence(payments, 'missing'), undefined);
});

test('formats investor, investment and investor receipt codes as plain numbers without dashes', () => {
  assert.equal(formatInvestorCode('INV-0006'), '6');
  assert.equal(formatInvestorCode('INV-0122'), '122');
  assert.equal(formatInvestorCode('INV-1234'), '1234');
  assert.equal(formatInvestmentCode('INV-0122-01'), '1');
  assert.equal(formatInvestmentCode('INV-0006-02'), '2');
  assert.equal(formatInvestmentCode('INV-0006-12'), '12');
  assert.equal(formatInvestorReceiptCode(1), '1');
  assert.equal(formatInvestorReceiptCode(45), '45');
  assert.equal(formatInvestorReceiptCode(1200), '1200');
  assert.doesNotMatch(formatInvestmentCode('INV-0122-01'), /-/);
  assert.doesNotMatch(formatInvestorReceiptCode(45), /-/);
});
