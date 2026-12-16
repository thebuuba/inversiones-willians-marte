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

test('formats loan and disbursement codes concisely', () => {
  assert.equal(formatLoanCode(1), 'PR-001');
  assert.equal(formatLoanCode(48), 'PR-048');
  assert.equal(formatLoanCode(1250), 'PR-1250');
  assert.equal(formatLoanDisbursementReceiptCode(48), 'RD-048');
  assert.equal(formatLoanDisbursementReceiptCode(5), 'RD-005');
});

test('formats loan payment receipt codes cleanly without exposing raw UUIDs', () => {
  assert.equal(formatLoanPaymentReceiptCode(48, 1), 'RP-048-01');
  assert.equal(formatLoanPaymentReceiptCode(48, 12), 'RP-048-12');
  const fallback = formatLoanPaymentReceiptCode(48, undefined, 'f47ac10b-58cc-4372-a567-0e02b2c3d479');
  assert.match(fallback, /^RP-048-\d{4}$/);
  assert.doesNotMatch(fallback, /f47ac10b/i);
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

test('formats investor, investment and investor receipt codes simply', () => {
  assert.equal(formatInvestorCode('INV-0006'), 'INV-006');
  assert.equal(formatInvestorCode('INV-0122'), 'INV-122');
  assert.equal(formatInvestorCode('INV-1234'), 'INV-1234');
  assert.equal(formatInvestmentCode('INV-0122-01'), 'INV-122-1');
  assert.equal(formatInvestmentCode('INV-0006-02'), 'INV-006-2');
  assert.equal(formatInvestmentCode('INV-0006-12'), 'INV-006-12');
  assert.equal(formatInvestorReceiptCode(1), 'RI-001');
  assert.equal(formatInvestorReceiptCode(45), 'RI-045');
  assert.equal(formatInvestorReceiptCode(1200), 'RI-1200');
});
