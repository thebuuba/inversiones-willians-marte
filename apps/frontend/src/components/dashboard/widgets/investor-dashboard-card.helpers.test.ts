import test from 'node:test';
import assert from 'node:assert/strict';
import type { InvestorInvestmentSummary, InvestorItem } from '@inversiones/shared';
import {
  formatInvestorDueCountdown,
  formatInvestorShortDate,
  getFeaturedInvestorsForDashboard,
  getInvestorCoverageMetrics,
  getInvestorDashboardSummary,
} from './investor-dashboard-card.helpers.ts';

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

test('returns all zeros and no upcoming rows for an empty list', () => {
  assert.deepEqual(getInvestorDashboardSummary([]), {
    activeCount: 0,
    pendingCount: 0,
    totalCapital: 0,
    monthlyObligation: 0,
    pendingAmount: 0,
    weightedRate: 0,
    pending: [],
    upcoming: [],
    scheduledWithdrawals: [],
    scheduledWithdrawalsCount: 0,
    scheduledWithdrawalsTotal: 0,
  });
});

test('counts only active investors for totals, pending and capped upcoming rows', () => {
  const today = new Date('2026-06-15T16:00:00.000Z');
  const investors = [
    makeInvestor({
      id: 'a',
      totalCapital: 100000,
      totalMonthlyReturn: 2000,
      investments: [
        makeInvestment({
          id: 'a-inv',
          investorId: 'a',
          nextDueDate: '2026-06-20',
          pendingAmount: 500,
          pendingMonths: 1,
        }),
      ],
    }),
    makeInvestor({
      id: 'b',
      totalCapital: 200000,
      totalMonthlyReturn: 4000,
      investments: [makeInvestment({ id: 'b-inv', investorId: 'b', nextDueDate: '2026-06-16' })],
    }),
    makeInvestor({
      id: 'c',
      totalCapital: 150000,
      totalMonthlyReturn: 3000,
      investments: [makeInvestment({ id: 'c-inv', investorId: 'c', nextDueDate: '2026-06-25' })],
    }),
    makeInvestor({
      id: 'd',
      totalCapital: 50000,
      totalMonthlyReturn: 1000,
      investments: [makeInvestment({ id: 'd-inv', investorId: 'd', nextDueDate: '2026-07-01' })],
    }),
    makeInvestor({
      id: 'withdrawn',
      status: 'WITHDRAWN',
      totalCapital: 999999,
      totalMonthlyReturn: 9999,
      investments: [
        makeInvestment({
          id: 'withdrawn-inv',
          investorId: 'withdrawn',
          nextDueDate: '2026-06-16',
          pendingAmount: 9999,
          pendingMonths: 3,
        }),
      ],
    }),
  ];

  const summary = getInvestorDashboardSummary(investors, today, 3);

  assert.equal(summary.activeCount, 4);
  assert.equal(summary.totalCapital, 500000);
  assert.equal(summary.monthlyObligation, 10000);
  assert.equal(summary.weightedRate, 2);
  assert.equal(summary.pendingCount, 1);
  assert.equal(summary.pendingAmount, 500);
  assert.equal(summary.upcoming.length, 3);
  assert.deepEqual(
    summary.upcoming.map((row) => row.investor.id),
    ['b', 'c', 'd'],
  );
});

test('formats due countdowns and short dates in Spanish', () => {
  assert.equal(formatInvestorDueCountdown(0), 'Hoy');
  assert.equal(formatInvestorDueCountdown(1), 'Mañana');
  assert.equal(formatInvestorDueCountdown(5), 'En 5 días');
  assert.equal(formatInvestorShortDate('2026-12-20'), '20 dic');
});

test('features the two most urgent pending investors first', () => {
  const first = makeInvestor({ id: 'first', name: 'Ana Pérez' });
  const second = makeInvestor({ id: 'second', name: 'Luis Díaz' });
  const third = makeInvestor({ id: 'third', name: 'Marta Cruz' });

  const featured = getFeaturedInvestorsForDashboard({
    pending: [
      {
        investor: first,
        capital: 100000,
        monthlyReturn: 2000,
        pendingAmount: 4000,
        pendingMonths: 2,
      },
      {
        investor: second,
        capital: 100000,
        monthlyReturn: 2000,
        pendingAmount: 2000,
        pendingMonths: 1,
      },
      {
        investor: third,
        capital: 100000,
        monthlyReturn: 2000,
        pendingAmount: 1000,
        pendingMonths: 1,
      },
    ],
    upcoming: [],
  });

  assert.deepEqual(
    featured.map(({ kind, investorId, badgeLabel }) => ({ kind, investorId, badgeLabel })),
    [
      { kind: 'pending', investorId: 'first', badgeLabel: 'Atrasado' },
      { kind: 'pending', investorId: 'second', badgeLabel: 'Pendiente' },
    ],
  );
});

test('fills a pending slot with the next non-duplicated upcoming investor', () => {
  const pendingInvestor = makeInvestor({ id: 'pending', name: 'Ana Pérez' });
  const upcomingInvestor = makeInvestor({ id: 'upcoming', name: 'Luis Díaz' });

  const featured = getFeaturedInvestorsForDashboard({
    pending: [
      {
        investor: pendingInvestor,
        capital: 100000,
        monthlyReturn: 2000,
        pendingAmount: 2000,
        pendingMonths: 1,
      },
    ],
    upcoming: [
      {
        investor: pendingInvestor,
        capital: 100000,
        monthlyReturn: 2000,
        nextDueDate: '2026-12-20',
        daysUntilDue: 2,
        pendingMonths: 1,
      },
      {
        investor: upcomingInvestor,
        capital: 100000,
        monthlyReturn: 2500,
        nextDueDate: '2026-12-21',
        daysUntilDue: 3,
        pendingMonths: 0,
      },
    ],
  });

  assert.deepEqual(
    featured.map(({ kind, investorId }) => ({ kind, investorId })),
    [
      { kind: 'pending', investorId: 'pending' },
      { kind: 'upcoming', investorId: 'upcoming' },
    ],
  );
});

test('features up to two upcoming investors when no payments are pending', () => {
  const first = makeInvestor({ id: 'first', name: 'Ana Pérez' });
  const second = makeInvestor({ id: 'second', name: 'Luis Díaz' });
  const third = makeInvestor({ id: 'third', name: 'Marta Cruz' });
  const upcoming = [first, second, third].map((investor, index) => ({
    investor,
    capital: 100000,
    monthlyReturn: 2000 + index * 500,
    nextDueDate: `2026-12-${20 + index}`,
    daysUntilDue: index + 1,
    pendingMonths: 0,
  }));

  const featured = getFeaturedInvestorsForDashboard({ pending: [], upcoming });

  assert.deepEqual(
    featured.map(({ kind, investorId }) => ({ kind, investorId })),
    [
      { kind: 'upcoming', investorId: 'first' },
      { kind: 'upcoming', investorId: 'second' },
    ],
  );
});

test('returns zero coverage metrics when there are no active investors', () => {
  assert.deepEqual(getInvestorCoverageMetrics({ activeCount: 0, pendingCount: 0 }), {
    upToDateCount: 0,
    upToDatePct: 0,
    pendingDisplayCount: 0,
  });
});

test('calculates coverage when some active investors are pending', () => {
  assert.deepEqual(getInvestorCoverageMetrics({ activeCount: 100, pendingCount: 80 }), {
    upToDateCount: 20,
    upToDatePct: 20,
    pendingDisplayCount: 80,
  });
});

test('returns full coverage when all active investors are up to date', () => {
  assert.deepEqual(getInvestorCoverageMetrics({ activeCount: 100, pendingCount: 0 }), {
    upToDateCount: 100,
    upToDatePct: 100,
    pendingDisplayCount: 0,
  });
});

test('clamps up-to-date coverage when pending investors exceed active investors', () => {
  assert.deepEqual(getInvestorCoverageMetrics({ activeCount: 3, pendingCount: 5 }), {
    upToDateCount: 0,
    upToDatePct: 0,
    pendingDisplayCount: 5,
  });
});
