import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatInvestmentCode,
  formatInvestorCode,
  formatInvestorReceiptCode,
  formatLoanCode,
  formatLoanDisbursementReceiptCode,
  formatLoanPaymentReceiptCode,
  getLoanPaymentSequence,
} from './codes.ts';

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
