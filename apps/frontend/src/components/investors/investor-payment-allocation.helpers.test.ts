import assert from 'node:assert/strict';
import test from 'node:test';
import { simulateInvestorPaymentAllocation } from './investor-payment-allocation.helpers.ts';

test('applies investor payment FIFO to oldest pending periods first', () => {
  const preview = simulateInvestorPaymentAllocation(
    [
      { periodYear: 2026, periodMonth: 9, balance: 52000 },
      { periodYear: 2026, periodMonth: 8, balance: 41000 },
    ],
    60000,
  );

  assert.equal(preview.appliedTotal, 60000);
  assert.equal(preview.remainingPending, 33000);
  assert.equal(preview.coveredFullCount, 1);
  assert.equal(preview.coveredPartialCount, 1);
  assert.deepEqual(preview.items, [
    {
      periodYear: 2026,
      periodMonth: 8,
      periodBalance: 41000,
      appliedAmount: 41000,
      remainingAfter: 0,
      status: 'FULL',
    },
    {
      periodYear: 2026,
      periodMonth: 9,
      periodBalance: 52000,
      appliedAmount: 19000,
      remainingAfter: 33000,
      status: 'PARTIAL',
    },
  ]);
});

test('caps applied total at total pending interest when amount exceeds balance', () => {
  const preview = simulateInvestorPaymentAllocation(
    [{ periodYear: 2026, periodMonth: 8, balance: 15000 }],
    25000,
  );

  assert.equal(preview.appliedTotal, 15000);
  assert.equal(preview.remainingPending, 0);
  assert.equal(preview.coveredFullCount, 1);
});

test('leaves all periods untouched for zero or invalid amounts', () => {
  const preview = simulateInvestorPaymentAllocation(
    [{ periodYear: 2026, periodMonth: 8, balance: 15000 }],
    Number.NaN,
  );

  assert.equal(preview.appliedTotal, 0);
  assert.equal(preview.remainingPending, 15000);
  assert.equal(preview.items[0]?.status, 'UNTOUCHED');
});
