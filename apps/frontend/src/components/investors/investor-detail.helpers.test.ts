import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  InvestorInvestmentDetail,
  InvestorInvestmentSummary,
  InvestorPaymentItem,
} from '@inversiones/shared';
import {
  buildInvestmentMonthStrip,
  buildInvestorHistoryFeed,
  formatInvestorSince,
  getInvestorCutDaysLabel,
  getNextInvestorCut,
} from './investor-detail.helpers.ts';

function baseInvestment(
  overrides: Partial<InvestorInvestmentSummary> = {},
): InvestorInvestmentSummary {
  return {
    id: 'inv-1',
    investorId: 'investor-1',
    code: 'INV-305',
    capital: 1_000_000,
    monthlyPayment: 30_000,
    rate: 3,
    startDate: '2023-04-01T00:00:00.000Z',
    status: 'ACTIVE',
    createdById: 'user-1',
    createdAt: '2023-04-01T00:00:00.000Z',
    updatedAt: '2026-12-15T00:00:00.000Z',
    nextDueDate: '2027-01-01T00:00:00.000Z',
    pendingAmount: 90_000,
    pendingMonths: 3,
    totalPaid: 1_230_000,
    pendingPeriods: [
      { periodMonth: 10, periodYear: 2026, dueDate: '2026-10-01', amount: 30_000, paidAmount: 0, balance: 30_000 },
      { periodMonth: 11, periodYear: 2026, dueDate: '2026-11-01', amount: 30_000, paidAmount: 0, balance: 30_000 },
      { periodMonth: 12, periodYear: 2026, dueDate: '2026-12-01', amount: 30_000, paidAmount: 0, balance: 30_000 },
    ],
    ...overrides,
  };
}

test('builds 12-month payment strip with paid, pending, and upcoming cut slots', () => {
  const payments: InvestorPaymentItem[] = [
    {
      id: 'pay-1',
      receiptNumber: 1,
      investorId: 'investor-1',
      investmentId: 'inv-1',
      amount: 60_000,
      periodMonth: 8,
      periodYear: 2026,
      paymentDate: '2026-09-01T00:00:00.000Z',
      receivedById: 'user-1',
      createdAt: '2026-09-01T00:00:00.000Z',
      allocations: [
        { periodMonth: 8, periodYear: 2026, amount: 30_000 },
        { periodMonth: 9, periodYear: 2026, amount: 30_000 },
      ],
    },
  ];

  const strip = buildInvestmentMonthStrip(baseInvestment(), payments, new Date('2026-12-15T12:00:00Z'));
  assert.equal(strip.length, 12);
  assert.equal(strip[0].label, 'Feb');
  assert.equal(strip[11].label, 'Ene');
  assert.equal(strip[11].yearLabel, '2027');
  assert.equal(strip[11].status, 'upcoming');
  assert.equal(strip.find((s) => s.key === '2026-8')?.status, 'paid');
  assert.equal(strip.find((s) => s.key === '2026-9')?.status, 'paid');
  assert.equal(strip.find((s) => s.key === '2026-10')?.status, 'pending');
  assert.equal(strip.find((s) => s.key === '2026-11')?.status, 'pending');
  assert.equal(strip.find((s) => s.key === '2026-12')?.status, 'pending');
});

test('merges payments and capital movements chronologically for investor history feed', () => {
  const investment = baseInvestment();
  const detail: InvestorInvestmentDetail = {
    ...investment,
    payments: [
      {
        id: 'pay-sep',
        receiptNumber: 20,
        investorId: 'investor-1',
        investmentId: 'inv-1',
        amount: 30_000,
        periodMonth: 9,
        periodYear: 2026,
        paymentDate: '2026-09-01T00:00:00.000Z',
        paymentMethod: 'Transferencia',
        receivedById: 'user-1',
        createdAt: '2026-09-01T00:00:00.000Z',
      },
    ],
    movements: [
      {
        id: 'mov-add',
        investmentId: 'inv-1',
        type: 'CAPITAL_ADDITION',
        amount: 200_000,
        movementDate: '2026-10-05T00:00:00.000Z',
        notes: 'Depósito BHD',
        createdById: 'user-1',
        createdAt: '2026-10-05T00:00:00.000Z',
      },
    ],
  };

  const feed = buildInvestorHistoryFeed([investment], { 'inv-1': detail });
  assert.equal(feed.length, 2);
  assert.equal(feed[0].id, 'mov-add');
  assert.equal(feed[0].kind, 'capital');
  assert.equal(feed[0].direction, 'in');
  assert.equal(feed[0].previousCapital, 800_000);
  assert.equal(feed[1].id, 'pay-sep');
  assert.equal(feed[1].kind, 'interest');
  assert.equal(feed[1].direction, 'out');
  assert.equal(feed[1].title, 'Interés Sep 2026');
});

test('computes next investor cut and countdown label', () => {
  const cut = getNextInvestorCut(
    [
      baseInvestment({ id: 'inv-2', code: 'INV-306', nextDueDate: '2027-01-15T00:00:00.000Z', monthlyPayment: 15_000 }),
      baseInvestment({ id: 'inv-1', code: 'INV-305', nextDueDate: '2027-01-01T00:00:00.000Z', monthlyPayment: 30_000 }),
    ],
    new Date('2026-12-15T12:00:00Z'),
  );

  assert.ok(cut);
  assert.equal(cut.code, 'INV-305');
  assert.equal(cut.day, 1);
  assert.equal(cut.monthYearShort, 'ENE 27');
  assert.equal(cut.periodLabel, 'Ene 2027');
  assert.equal(cut.shortDateLabel, '1 ene');
  assert.equal(cut.countdownLabel, 'en 17 días');
  assert.equal(cut.amount, 30_000);
});

test('formats investor cut days label and investor since month/year', () => {
  assert.equal(getInvestorCutDaysLabel([baseInvestment()]), 'día 1 de cada mes');
  assert.equal(
    getInvestorCutDaysLabel([
      baseInvestment({ nextDueDate: '2027-01-15T00:00:00.000Z' }),
      baseInvestment({ id: 'inv-2', nextDueDate: '2027-01-01T00:00:00.000Z' }),
    ]),
    'días 1 y 15 de cada mes',
  );
  assert.equal(getInvestorCutDaysLabel([]), 'Sin corte programado');
  assert.equal(formatInvestorSince('2023-04-01T00:00:00.000Z'), 'abril 2023');
});
