import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  InvestorInvestmentDetail,
  InvestorItem,
  InvestorPaymentItem,
} from '@inversiones/shared';
import { resolveInvestorReceiptCapital, resolveReceiptPendingSummary } from './payment-receipt.helpers.ts';

const investment: InvestorInvestmentDetail = {
  id: 'investment-1',
  investorId: 'investor-1',
  code: 'INV-1',
  capital: 100000,
  monthlyPayment: 2000,
  rate: 2,
  status: 'ACTIVE',
  createdById: 'user-1',
  createdAt: '2026-01-01',
  updatedAt: '2026-03-01',
};
const investor: InvestorItem = {
  id: 'investor-1',
  code: 'I-1',
  name: 'Inversionista',
  capital: 80000,
  monthlyPayment: 1600,
  rate: 2,
  status: 'ACTIVE',
  createdById: 'user-1',
  createdAt: '2026-01-01',
  updatedAt: '2026-03-01',
};
const payment: InvestorPaymentItem = {
  id: 'payment-1',
  receiptNumber: 1,
  investorId: investor.id,
  investmentId: investment.id,
  amount: 2000,
  periodMonth: 3,
  periodYear: 2026,
  paymentDate: '2026-03-01',
  receivedById: 'user-1',
  createdAt: '2026-03-01',
};
const period = (periodMonth: number, balance = 2000, periodYear = 2026) => ({
  periodMonth,
  periodYear,
  dueDate: `${periodYear}-${String(periodMonth).padStart(2, '0')}-01`,
  amount: 2000,
  paidAmount: 2000 - balance,
  balance,
});

test('prefers investment capital, including zero, over investor totals', () => {
  assert.equal(resolveInvestorReceiptCapital(investment, investor), 100000);
  assert.equal(resolveInvestorReceiptCapital({ ...investment, capital: 0 }, investor), 0);
});

test('falls back to investor totalCapital or capital and rejects invalid values', () => {
  assert.equal(resolveInvestorReceiptCapital(null, { ...investor, totalCapital: 120000 }), 120000);
  assert.equal(resolveInvestorReceiptCapital(undefined, investor), 80000);
  assert.equal(resolveInvestorReceiptCapital({ ...investment, capital: NaN }, investor), 80000);
  assert.equal(resolveInvestorReceiptCapital({ ...investment, capital: -1 }, investor), 80000);
  assert.equal(resolveInvestorReceiptCapital(), null);
  assert.equal(resolveInvestorReceiptCapital(null, null), null);
  assert.equal(resolveInvestorReceiptCapital(null, { ...investor, capital: Infinity }), null);
  assert.equal(resolveInvestorReceiptCapital(null, { ...investor, totalCapital: -1 }), null);
});

test('lists all refreshed pending months chronologically with partial balances and exact total', () => {
  assert.deepEqual(
    resolveReceiptPendingSummary({ ...investment, pendingPeriods: [period(5), period(4, 500.25)] }, payment),
    {
      periods: [
        { key: '2026-4', label: 'Abril 2026', balance: 500.25, isPartial: true },
        { key: '2026-5', label: 'Mayo 2026', balance: 2000, isPartial: false },
      ],
      pendingCount: 2,
      totalPendingAmount: 2500.25,
    },
  );
});

test('subtracts and sums allocations from stale periods only for a newly created payment', () => {
  const stale = { ...investment, pendingPeriods: [period(5), period(4), period(3)] };
  const allocatedPayment = {
    ...payment,
    amount: 2500.25,
    allocations: [
      { periodMonth: 3, periodYear: 2026, amount: 1500 },
      { periodMonth: 3, periodYear: 2026, amount: 500 },
      { periodMonth: 4, periodYear: 2026, amount: 500.25 },
    ],
  };
  assert.deepEqual(resolveReceiptPendingSummary(stale, allocatedPayment, true), {
    periods: [
      { key: '2026-4', label: 'Abril 2026', balance: 1499.75, isPartial: true },
      { key: '2026-5', label: 'Mayo 2026', balance: 2000, isPartial: false },
    ],
    pendingCount: 2,
    totalPendingAmount: 3499.75,
  });
  assert.equal(resolveReceiptPendingSummary(stale, allocatedPayment)?.totalPendingAmount, 6000);
});

test('does not subtract again when refreshed payments already contain the new payment', () => {
  const refreshed = {
    ...investment,
    payments: [payment],
    pendingPeriods: [period(3, 500), period(4)],
  };
  assert.deepEqual(
    resolveReceiptPendingSummary(refreshed, payment, true),
    resolveReceiptPendingSummary(refreshed, payment),
  );
  assert.equal(resolveReceiptPendingSummary(refreshed, payment, true)?.totalPendingAmount, 2500);
});

test('uses the original payment period when allocations are absent', () => {
  const summary = resolveReceiptPendingSummary(
    { ...investment, pendingPeriods: [period(3), period(4)] }, payment, true,
  );
  assert.deepEqual(summary?.periods.map((p) => p.key), ['2026-4']);
  assert.equal(summary?.totalPendingAmount, 2000);
});

test('returns Al día totals when all periods are paid', () => {
  assert.deepEqual(resolveReceiptPendingSummary({ ...investment, pendingPeriods: [] }, payment), {
    periods: [], pendingCount: 0, totalPendingAmount: 0,
  });
});

test('falls back to aggregate pending amounts without subtracting a reflected payment', () => {
  const aggregate = { ...investment, pendingAmount: 4500.25, pendingMonths: 3 };
  assert.deepEqual(resolveReceiptPendingSummary(aggregate, payment, true), {
    periods: [], pendingCount: 3, totalPendingAmount: 2500.25,
  });
  assert.equal(resolveReceiptPendingSummary({ ...aggregate, payments: [payment] }, payment, true)?.totalPendingAmount, 4500.25);
  assert.deepEqual(resolveReceiptPendingSummary({ ...investment, pendingAmount: 500 }, payment, true), {
    periods: [], pendingCount: 0, totalPendingAmount: 0,
  });
  assert.equal(resolveReceiptPendingSummary({ ...investment, pendingAmount: 500 }, payment)?.pendingCount, 1);
});

test('sorts pending periods across year boundaries', () => {
  const summary = resolveReceiptPendingSummary(
    { ...investment, pendingPeriods: [period(1), period(12, 2000, 2025)] }, payment,
  );
  assert.deepEqual(summary?.periods.map((p) => p.key), ['2025-12', '2026-1']);
});

test('returns null when investment details are unavailable', () => {
  assert.equal(resolveReceiptPendingSummary(null, payment), null);
  assert.equal(resolveReceiptPendingSummary(undefined, payment), null);
});
