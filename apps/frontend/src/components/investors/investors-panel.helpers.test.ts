import assert from 'node:assert/strict';
import test from 'node:test';
import type { InvestorInvestmentSummary, InvestorItem } from '@inversiones/shared';
import {
  formatInvestorCurrency,
  getInvestorOverview,
  getInvestorPriorityBuckets,
  getScheduledInvestorWithdrawals,
  getScheduledWithdrawalTiming,
} from './investors-panel.helpers.ts';

test('formats investor capital with comma thousands separators', () => {
  assert.equal(formatInvestorCurrency(3300000), 'RD$3,300,000');
  assert.equal(formatInvestorCurrency('3300000'), 'RD$3,300,000');
});

test('weights the return by capital and distinguishes unavailable gains from zero', () => {
  const overview = getInvestorOverview([
    { capital: 100000, monthlyPayment: 4000, yearGainsPaid: 12000 },
    { capital: 300000, monthlyPayment: 6000, yearGainsPaid: 18000 },
  ]);
  assert.deepEqual(overview, { capital: 400000, rate: 2.5, yearGains: 30000 });
  assert.equal(getInvestorOverview([{ capital: 0, monthlyPayment: 0 }]).yearGains, null);
  assert.deepEqual(getInvestorOverview([]), { capital: 0, rate: 0, yearGains: 0 });
});

function makeInvestment(
  overrides: Partial<InvestorInvestmentSummary> & { id: string },
): InvestorInvestmentSummary {
  return {
    investorId: 'investor',
    code: overrides.id.toUpperCase(),
    capital: 100000,
    monthlyPayment: 2000,
    rate: 2,
    status: 'ACTIVE',
    createdById: 'user-1',
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeInvestor(overrides: Partial<InvestorItem> & { id: string }): InvestorItem {
  return {
    name: `Investor ${overrides.id}`,
    code: overrides.id.toUpperCase(),
    status: 'ACTIVE',
    capital: 100000,
    monthlyPayment: 2000,
    rate: 2,
    createdById: 'user-1',
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
    ...overrides,
  };
}

test('sorts pending investors by pending months, pending amount and capital, excluding withdrawn and up-to-date investors', () => {
  const today = new Date('2026-06-15T16:00:00.000Z');
  const investors = [
    makeInvestor({
      id: 'withdrawn',
      status: 'WITHDRAWN',
      capital: 999999,
      investments: [
        makeInvestment({
          id: 'withdrawn-inv',
          investorId: 'withdrawn',
          pendingAmount: 9999,
          pendingMonths: 6,
        }),
      ],
    }),
    makeInvestor({
      id: 'up-to-date',
      investments: [
        makeInvestment({ id: 'current-inv', investorId: 'up-to-date' }),
        makeInvestment({
          id: 'closed-inv',
          investorId: 'up-to-date',
          status: 'CLOSED',
          pendingAmount: 5000,
          pendingMonths: 5,
        }),
      ],
    }),
    makeInvestor({
      id: 'one-month',
      capital: 50000,
      totalCapital: 60000,
      monthlyPayment: 1000,
      totalMonthlyReturn: 1200,
      investments: [
        makeInvestment({
          id: 'one-month-inv',
          investorId: 'one-month',
          pendingAmount: 1000,
          pendingMonths: 1,
        }),
      ],
    }),
    makeInvestor({
      id: 'two-months-low',
      capital: 10000,
      investments: [
        makeInvestment({
          id: 'two-months-low-inv',
          investorId: 'two-months-low',
          pendingAmount: 500,
          pendingMonths: 2,
        }),
      ],
    }),
    makeInvestor({
      id: 'two-months-high-small-cap',
      capital: 20000,
      investments: [
        makeInvestment({
          id: 'two-months-high-small-cap-inv',
          investorId: 'two-months-high-small-cap',
          pendingAmount: 900,
          pendingMonths: 2,
        }),
      ],
    }),
    makeInvestor({
      id: 'two-months-high-large-cap',
      capital: 30000,
      totalCapital: 40000,
      totalMonthlyReturn: 800,
      investments: [
        makeInvestment({
          id: 'two-months-high-large-cap-inv',
          investorId: 'two-months-high-large-cap',
          pendingAmount: 900,
          pendingMonths: 2,
        }),
      ],
    }),
  ];

  const { pending } = getInvestorPriorityBuckets(investors, today);

  assert.deepEqual(
    pending.map((row) => row.investor.id),
    [
      'two-months-high-large-cap',
      'two-months-high-small-cap',
      'two-months-low',
      'one-month',
    ],
  );
  assert.equal(pending[0].capital, 40000);
  assert.equal(pending[0].monthlyReturn, 800);
  assert.equal(pending[0].pendingAmount, 900);
  assert.equal(pending[0].pendingMonths, 2);
  assert.equal(pending[3].capital, 60000);
  assert.equal(pending[3].monthlyReturn, 1200);
});

test('prioritizes up-to-date investors by nearest upcoming due date, caps at the limit and falls back to startDate anniversaries', () => {
  const today = new Date('2026-06-15T16:00:00.000Z');

  const mixedInvestors = [
    makeInvestor({
      id: 'u1',
      totalCapital: 100000,
      totalMonthlyReturn: 1000,
      investments: [
        makeInvestment({
          id: 'u1-inv',
          investorId: 'u1',
          nextDueDate: '2026-06-20',
          pendingAmount: 0,
          pendingMonths: 0,
        }),
      ],
    }),
    makeInvestor({
      id: 'u2',
      totalCapital: 100000,
      totalMonthlyReturn: 500,
      investments: [
        makeInvestment({
          id: 'u2-inv',
          investorId: 'u2',
          nextDueDate: '2026-06-16',
          pendingAmount: 0,
          pendingMonths: 0,
        }),
      ],
    }),
    makeInvestor({
      id: 'u3',
      totalCapital: 100000,
      totalMonthlyReturn: 5000,
      investments: [
        makeInvestment({
          id: 'u3-inv',
          investorId: 'u3',
          nextDueDate: '2026-06-25',
          pendingAmount: 0,
          pendingMonths: 0,
        }),
      ],
    }),
    makeInvestor({
      id: 'u4',
      totalCapital: 100000,
      totalMonthlyReturn: 9000,
      investments: [
        makeInvestment({
          id: 'u4-inv',
          investorId: 'u4',
          nextDueDate: '2026-07-10',
          pendingAmount: 0,
          pendingMonths: 0,
        }),
      ],
    }),
    makeInvestor({
      id: 'p1',
      totalCapital: 100000,
      totalMonthlyReturn: 100,
      investments: [
        makeInvestment({
          id: 'p1-inv',
          investorId: 'p1',
          nextDueDate: '2026-06-15',
          pendingAmount: 500,
          pendingMonths: 1,
        }),
      ],
    }),
    makeInvestor({
      id: 'p2',
      totalCapital: 100000,
      totalMonthlyReturn: 100,
      investments: [
        makeInvestment({
          id: 'p2-inv',
          investorId: 'p2',
          nextDueDate: '2026-06-17',
          pendingAmount: 500,
          pendingMonths: 2,
        }),
      ],
    }),
  ];

  const defaultResult = getInvestorPriorityBuckets(mixedInvestors, today);
  assert.deepEqual(
    defaultResult.upcoming.map((row) => row.investor.id),
    ['u2', 'u1', 'u3'],
  );
  assert.equal(defaultResult.upcoming.length, 3);
  assert.deepEqual(
    defaultResult.upcoming.map((row) => row.daysUntilDue),
    [1, 5, 10],
  );
  assert.deepEqual(
    defaultResult.upcoming.map((row) => row.nextDueDate),
    ['2026-06-16', '2026-06-20', '2026-06-25'],
  );

  const expandedResult = getInvestorPriorityBuckets(mixedInvestors, today, 5);
  assert.deepEqual(
    expandedResult.upcoming.map((row) => row.investor.id),
    ['u2', 'u1', 'u3', 'u4', 'p1'],
  );
  assert.equal(expandedResult.upcoming[4].daysUntilDue, 0);

  const allPendingInvestors = [
    makeInvestor({
      id: 's1',
      totalCapital: 100000,
      totalMonthlyReturn: 1000,
      investments: [
        makeInvestment({
          id: 's1-inv',
          investorId: 's1',
          nextDueDate: '2026-05-15',
          startDate: '2026-01-20',
          pendingAmount: 500,
          pendingMonths: 1,
        }),
      ],
    }),
    makeInvestor({
      id: 's2',
      totalCapital: 100000,
      totalMonthlyReturn: 1000,
      investments: [
        makeInvestment({
          id: 's2-inv',
          investorId: 's2',
          startDate: '2026-01-31',
          pendingAmount: 500,
          pendingMonths: 1,
        }),
      ],
    }),
    makeInvestor({
      id: 's3',
      totalCapital: 100000,
      totalMonthlyReturn: 1000,
      startDate: '2026-02-10',
      investments: [
        makeInvestment({
          id: 's3-inv',
          investorId: 's3',
          pendingAmount: 500,
          pendingMonths: 1,
        }),
      ],
    }),
  ];

  const fallbackResult = getInvestorPriorityBuckets(allPendingInvestors, today, 3);
  assert.deepEqual(
    fallbackResult.upcoming.map((row) => row.investor.id),
    ['s1', 's2', 's3'],
  );
  assert.deepEqual(
    fallbackResult.upcoming.map((row) => row.nextDueDate),
    ['2026-06-20', '2026-06-30', '2026-07-10'],
  );
  assert.deepEqual(
    fallbackResult.upcoming.map((row) => row.daysUntilDue),
    [5, 15, 25],
  );
});

test('collects and sorts scheduled investor withdrawals by urgency and date', () => {
  const today = new Date('2026-06-15T16:00:00.000Z');
  const investors = [
    makeInvestor({
      id: 'later',
      name: 'Carlos',
      investments: [
        makeInvestment({
          id: 'inv-later',
          investorId: 'later',
          capital: 200000,
          scheduledWithdrawalDate: '2026-07-15T12:00:00.000Z',
          scheduledWithdrawalAmount: 100000,
          scheduledWithdrawalNotes: 'Parcial en julio',
        }),
      ],
    }),
    makeInvestor({
      id: 'today-inv',
      name: 'María',
      investments: [
        makeInvestment({
          id: 'inv-today',
          investorId: 'today-inv',
          capital: 150000,
          scheduledWithdrawalDate: '2026-06-15T12:00:00.000Z',
          scheduledWithdrawalAmount: 150000,
        }),
      ],
    }),
    makeInvestor({
      id: 'closed-inv',
      name: 'Cerrado',
      investments: [
        makeInvestment({
          id: 'inv-closed',
          investorId: 'closed-inv',
          status: 'CLOSED',
          capital: 0,
          scheduledWithdrawalDate: '2026-06-14T12:00:00.000Z',
          scheduledWithdrawalAmount: 50000,
        }),
      ],
    }),
  ];

  const rows = getScheduledInvestorWithdrawals(investors, today);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].investmentId, 'inv-today');
  assert.equal(rows[0].timing.urgency, 'today');
  assert.equal(rows[0].timing.countdownLabel, 'Entrega hoy');
  assert.equal(rows[0].isFullWithdrawal, true);
  assert.equal(rows[1].investmentId, 'inv-later');
  assert.equal(rows[1].timing.urgency, 'upcoming');
  assert.equal(rows[1].timing.daysUntil, 30);
  assert.equal(rows[1].isFullWithdrawal, false);

  const overdue = getScheduledWithdrawalTiming('2026-06-13T12:00:00.000Z', today);
  assert.equal(overdue?.urgency, 'overdue');
  assert.equal(overdue?.countdownLabel, 'Atrasado 2 días');
});
