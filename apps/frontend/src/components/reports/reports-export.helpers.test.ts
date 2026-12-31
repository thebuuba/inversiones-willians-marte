import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  BusinessIntelligenceReport,
  DashboardHomeInvestorSummary,
  DashboardOverview,
  PortfolioPerformanceItem,
} from '../../lib/api/dashboard.ts';
import type { ExcelSheet } from '../../lib/excel-io.ts';
import {
  buildExecutiveReportWorkbook,
  compactMoney,
  getPnlDateRange,
  normalizeCashFlow,
  normalizePnl,
  normalizeSettlement,
  toIsoDate,
  type NormalizedCashFlow,
  type NormalizedPnl,
  type NormalizedSettlement,
} from './reports-export.helpers.ts';

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

function assertClose(actual: number, expected: number, epsilon = 1e-9) {
  assert.ok(Number.isFinite(actual), `expected a finite number, received ${actual}`);
  assert.ok(
    Math.abs(actual - expected) <= epsilon,
    `expected ${actual} to be within ${epsilon} of ${expected}`,
  );
}

function sheetByName(sheets: ExcelSheet[], name: string): ExcelSheet {
  const sheet = sheets.find((candidate) => candidate.name === name);
  assert.ok(sheet, `expected sheet "${name}" to exist`);
  return sheet;
}

function columnKeys(sheet: ExcelSheet): string[] {
  return sheet.columns.map((column) => column.key);
}

function columnHeaders(sheet: ExcelSheet): string[] {
  return sheet.columns.map((column) => column.header);
}

const overviewFixture = deepFreeze<DashboardOverview>({
  dashboard: {
    activeLoans: 12,
    totalClients: 10,
    collectionsToday: 5_000,
    portfolioBalance: 1_000_000,
    totalContracted: 1_500_000,
    overdueLoans: 2,
  },
  portfolio: [
    { status: 'CURRENT', count: 10, balance: 900_000, principal: 950_000 },
    { status: 'LATE', count: 2, balance: 100_000, principal: 120_000 },
  ],
  monthlyCollections: [
    { month: '2025-01', collected: 120_000, expected: 150_000 },
    { month: '2025-02', collected: 80_000, expected: 90_000 },
  ],
  dailyIncome: [
    { date: '2025-02-01', label: '01 feb', capital: 10_000, interest: 2_000, lateFee: 500 },
    { date: '2025-02-02', label: '02 feb', capital: 5_000, interest: 1_000, lateFee: 250 },
  ],
  overdueAging: [
    { label: '1-30 días', amount: 30_000, count: 2 },
    { label: '31-60 días', amount: 15_000, count: 1 },
    { label: '61-90 días', amount: 5_000, count: 1 },
  ],
  weeklyMovement: [{ day: 'Lun', nuevos: 2, cerrados: 1 }],
  upcomingPayments: [
    {
      id: 'p1',
      loanId: 'l1',
      phone: '8095550101',
      clientName: 'Cliente Uno',
      dueDate: '2025-02-10',
      amount: 4_500,
      status: 'PENDING',
    },
  ],
  collectionPriorities: [
    {
      loanId: 'l1',
      loanNumber: 101,
      clientId: 1,
      clientName: 'Cliente Uno',
      phone: '8095550101',
      balance: 50_000,
      overdueAmount: 10_000,
      daysOverdue: 15,
      overdueInstallments: 1,
      lastContactAt: null,
      score: 88,
      level: 'HIGH',
      reasons: ['Mora temprana'],
      suggestedAction: 'Llamar',
    },
  ],
});

const pnlFixture = deepFreeze<NormalizedPnl>({
  from: '2025-02-01',
  to: '2025-02-28',
  interestCollected: 80_000,
  lateFeesCollected: 6_000,
  closingFeesCollected: 2_500,
  otherIncome: 1_500,
  totalIncome: 90_000,
  investorInterestPaid: 22_500,
  operatingExpenses: 17_000,
  expensesByCategory: [
    { category: 'Nómina', amount: 12_000 },
    { category: 'Alquiler', amount: 5_000 },
  ],
  totalExpenses: 39_500,
  netProfit: 50_500,
  netMarginPct: 56.11,
});

const cashFixture = deepFreeze<NormalizedCashFlow>({
  from: '2025-02-01',
  to: '2025-02-03',
  totalExpectedInflow: 130_000,
  totalExpectedInvestorOutflow: 45_000,
  netProjected: 85_000,
  overdueBacklog: 50_000,
  openingBalance: 200_000,
  projectedEndingBalance: 285_000,
  days: [
    { date: '2025-02-01', expectedInflow: 50_000, expectedInvestorOutflow: 20_000 },
    { date: '2025-02-02', expectedInflow: 45_000, expectedInvestorOutflow: 15_000 },
    { date: '2025-02-03', expectedInflow: 35_000, expectedInvestorOutflow: 10_000 },
  ],
});

const settlementRaw = deepFreeze({
  date: '2025-02-28',
  collectors: [
    {
      collectorId: 'c1',
      collectorName: 'Ana Pérez',
      paymentsCount: '3',
      cashCollected: '600',
      transferCollected: '400',
      commissionRate: '5',
      expectedToHandIn: 9_000,
    },
    {
      userId: 'u2',
      name: 'Luis Gómez',
      totalCollected: '2000',
      cashCollected: '1500',
      transferCollected: '500',
      commissionRate: 2.5,
      estimatedCommission: '75',
    },
  ],
});

const settlementFixture = deepFreeze<NormalizedSettlement>(normalizeSettlement(settlementRaw));

const portfolioPerformanceFixture: PortfolioPerformanceItem[] = [
  {
    portfolioId: 'pf-1',
    portfolioName: 'Cartera Norte',
    activeLoans: 8,
    totalPrincipal: 500_000,
    totalBalance: 420_000,
    overdueLoans: 1,
    overdueBalance: 20_000,
    delinquencyRatePct: 4.76,
    avgMonthlyRatePct: 6.5,
    collected30d: 75_000,
    interestCollected30d: 30_000,
  },
  {
    portfolioId: null,
    portfolioName: 'Sin cartera',
    activeLoans: 4,
    totalPrincipal: 250_000,
    totalBalance: 180_000,
    overdueLoans: 0,
    overdueBalance: 0,
    delinquencyRatePct: 0,
    avgMonthlyRatePct: 5.25,
    collected30d: 40_000,
    interestCollected30d: 15_000,
  },
];

const intelligenceFixture = deepFreeze<BusinessIntelligenceReport>({
  cashAvailable: 125_000,
  collectionReliabilityFactor: 0.92,
  horizons: [
    {
      days: 7,
      expectedInflows: 60_000,
      adjustedInflows: 55_200,
      investorInterestDue: 22_500,
      scheduledWithdrawals: 0,
      totalOutflows: 22_500,
      projectedCash: 157_700,
      netGap: 32_700,
      coveragePct: 245.33,
      status: 'HEALTHY',
    },
  ],
  idleCashAlert: { active: true, idleAmount: 50_000, message: 'Caja ociosa' },
  alertHeadline: 'Liquidez saludable',
  portfolioPerformance: portfolioPerformanceFixture,
  paymentDayRisk: [
    {
      day: 15,
      activeLoans: 12,
      overdueLoans: 1,
      delinquencyRatePct: 8.33,
      overdueBalance: 20_000,
    },
  ],
});

const investorsFixture = deepFreeze<DashboardHomeInvestorSummary>({
  activeCount: 4,
  pendingCount: 1,
  totalCapital: 750_000,
  monthlyObligation: 22_500,
  pendingAmount: 5_000,
  weightedRate: 3,
  pending: [
    {
      investor: { id: 'inv-1', name: 'Inversionista Uno' },
      pendingAmount: 5_000,
      pendingMonths: 1,
      monthlyReturn: 1_500,
    },
  ],
  upcoming: [
    {
      investor: { id: 'inv-2', name: 'Inversionista Dos' },
      nextDueDate: '2025-03-01',
      daysUntilDue: 10,
      monthlyReturn: 3_000,
    },
  ],
  scheduledWithdrawals: [
    {
      investmentId: 'wi-1',
      investor: { id: 'inv-3', name: 'Inversionista Tres' },
      amount: 100_000,
      timing: { shortDateLabel: '15 mar' },
    },
  ],
  scheduledWithdrawalsCount: 1,
  scheduledWithdrawalsTotal: 100_000,
});

// ---------------------------------------------------------------------------
// Date helpers
// ---------------------------------------------------------------------------

test('getPnlDateRange computes all four presets across leap, month, and year boundaries', () => {
  assert.deepEqual(getPnlDateRange('this_month', new Date(2024, 1, 29)), {
    from: '2024-02-01',
    to: '2024-02-29',
  });
  assert.deepEqual(getPnlDateRange('this_month', new Date(2025, 6, 15)), {
    from: '2025-07-01',
    to: '2025-07-15',
  });

  assert.deepEqual(getPnlDateRange('last_month', new Date(2024, 2, 31)), {
    from: '2024-02-01',
    to: '2024-02-29',
  });
  assert.deepEqual(getPnlDateRange('last_month', new Date(2025, 0, 15)), {
    from: '2024-12-01',
    to: '2024-12-31',
  });
  assert.deepEqual(getPnlDateRange('last_month', new Date(2025, 2, 1)), {
    from: '2025-02-01',
    to: '2025-02-28',
  });

  assert.deepEqual(getPnlDateRange('last_90d', new Date(2024, 1, 29)), {
    from: '2023-12-02',
    to: '2024-02-29',
  });
  assert.deepEqual(getPnlDateRange('last_90d', new Date(2025, 0, 1)), {
    from: '2024-10-04',
    to: '2025-01-01',
  });
  assert.deepEqual(getPnlDateRange('last_90d', new Date(2025, 0, 15)), {
    from: '2024-10-18',
    to: '2025-01-15',
  });

  assert.deepEqual(getPnlDateRange('this_year', new Date(2024, 1, 29)), {
    from: '2024-01-01',
    to: '2024-02-29',
  });
  assert.deepEqual(getPnlDateRange('this_year', new Date(2025, 11, 31)), {
    from: '2025-01-01',
    to: '2025-12-31',
  });
});

test('getPnlDateRange and toIsoDate do not mutate their Date inputs', () => {
  const reference = new Date(2024, 2, 31, 23, 59, 30, 123);
  const before = reference.getTime();

  for (const preset of ['this_month', 'last_month', 'last_90d', 'this_year'] as const) {
    getPnlDateRange(preset, reference);
    assert.equal(reference.getTime(), before);
  }

  assert.equal(toIsoDate(reference), '2024-03-31');
  assert.equal(reference.getTime(), before);
});

test('toIsoDate formats local calendar dates with zero padding', () => {
  assert.equal(toIsoDate(new Date(2025, 0, 5)), '2025-01-05');
  assert.equal(toIsoDate(new Date(2025, 9, 10)), '2025-10-10');
  assert.equal(toIsoDate(new Date(2024, 1, 29)), '2024-02-29');
  assert.equal(toIsoDate(new Date(2024, 11, 31)), '2024-12-31');
});

test('compactMoney formats amounts in thousands and millions', () => {
  assert.equal(compactMoney(0), 'RD$0');
  assert.equal(compactMoney(950), 'RD$950');
  assert.equal(compactMoney(999), 'RD$999');
  assert.equal(compactMoney(1_000), 'RD$1k');
  assert.equal(compactMoney(1_499), 'RD$1k');
  assert.equal(compactMoney(1_500), 'RD$2k');
  assert.equal(compactMoney(12_345), 'RD$12k');
  assert.equal(compactMoney(999_999), 'RD$1000k');
  assert.equal(compactMoney(1_000_000), 'RD$1.0M');
  assert.equal(compactMoney(2_345_678), 'RD$2.3M');
  assert.equal(compactMoney(-1_500_000), 'RD$-1.5M');
});

// ---------------------------------------------------------------------------
// Normalizers
// ---------------------------------------------------------------------------

test('normalizePnl handles nested payloads, numeric strings, and derived totals', () => {
  const raw = deepFreeze({
    from: '2025-02-01',
    to: '2025-02-28',
    income: {
      interestCollected: '1000.50',
      lateFeesCollected: '200',
      closingFeesCollected: '50',
      otherCashIncome: '25.25',
    },
    expenses: {
      investorInterestPaid: '150.75',
      operatingByCategory: [
        { category: 'Nómina', amount: '300.25' },
        { category: 'Servicios', amount: '100' },
        {},
      ],
    },
  });

  const result = normalizePnl(raw);
  assert.deepEqual(result, {
    from: '2025-02-01',
    to: '2025-02-28',
    interestCollected: 1000.5,
    lateFeesCollected: 200,
    closingFeesCollected: 50,
    otherIncome: 25.25,
    totalIncome: 1275.75,
    investorInterestPaid: 150.75,
    operatingExpenses: 400.25,
    expensesByCategory: [
      { category: 'Nómina', amount: 300.25 },
      { category: 'Servicios', amount: 100 },
      { category: 'Otros gastos', amount: 0 },
    ],
    totalExpenses: 551,
    netProfit: 724.75,
    netMarginPct: (724.75 / 1275.75) * 100,
  });
});

test('normalizePnl supports flat payloads, category maps, aliases, and explicit overrides', () => {
  const flat = normalizePnl({
    from: '2025-01-01',
    to: '2025-01-31',
    interestCollected: '100',
    lateFeesCollected: 20,
    closingFeesCollected: 5,
    otherIncome: '5',
    investorInterestPaid: 10,
    operatingExpenses: 20,
    expensesByCategory: { Nómina: '12', Servicios: 8, Ignorado: 'no-numérico' },
    netMarginPct: '76.92',
  });

  assert.equal(flat.interestCollected, 100);
  assert.equal(flat.otherIncome, 5);
  assert.equal(flat.totalIncome, 130);
  assert.equal(flat.operatingExpenses, 20);
  assert.deepEqual(flat.expensesByCategory, [
    { category: 'Nómina', amount: 12 },
    { category: 'Servicios', amount: 8 },
    { category: 'Ignorado', amount: 0 },
  ]);
  assert.equal(flat.totalExpenses, 30);
  assert.equal(flat.netProfit, 100);
  assert.equal(flat.netMarginPct, 76.92);

  const withCategoryTotal = normalizePnl({
    interestCollected: 500,
    expenses: {
      investorInterestPaid: 50,
      operatingExpensesTotal: '125',
      expensesByCategory: { Renta: '100', Varios: '25' },
    },
  });
  assert.equal(withCategoryTotal.operatingExpenses, 125);
  assert.equal(withCategoryTotal.totalExpenses, 175);
  assert.equal(withCategoryTotal.netProfit, 325);
  assertClose(withCategoryTotal.netMarginPct, 65);
});

test('normalizePnl reads summary payloads and lets top-level fields override summary', () => {
  const summaryOnly = normalizePnl({
    summary: {
      from: '2025-03-01',
      to: '2025-03-31',
      income: { interestCollected: '250', totalIncome: '250' },
      expenses: { investorInterestPaid: '50', operatingExpensesTotal: '25', totalExpenses: '75' },
      netProfit: '175',
      netMarginPct: '70',
    },
  });
  assert.equal(summaryOnly.from, '2025-03-01');
  assert.equal(summaryOnly.to, '2025-03-31');
  assert.equal(summaryOnly.totalIncome, 250);
  assert.equal(summaryOnly.operatingExpenses, 25);
  assert.equal(summaryOnly.totalExpenses, 75);
  assert.equal(summaryOnly.netProfit, 175);
  assert.equal(summaryOnly.netMarginPct, 70);

  const overridden = normalizePnl({
    summary: { totalIncome: 500, totalExpenses: 200, netProfit: 300 },
    totalIncome: '700',
    totalExpenses: '250',
    netProfit: '450',
    netMarginPct: '64.28',
  });
  assert.equal(overridden.totalIncome, 700);
  assert.equal(overridden.totalExpenses, 250);
  assert.equal(overridden.netProfit, 450);
  assert.equal(overridden.netMarginPct, 64.28);
});

test('normalizePnl safely handles malformed and non-finite inputs', () => {
  const empty = normalizePnl(null);
  assert.deepEqual(empty, {
    from: '',
    to: '',
    interestCollected: 0,
    lateFeesCollected: 0,
    closingFeesCollected: 0,
    otherIncome: 0,
    totalIncome: 0,
    investorInterestPaid: 0,
    operatingExpenses: 0,
    expensesByCategory: [],
    totalExpenses: 0,
    netProfit: 0,
    netMarginPct: 0,
  });
  assert.equal(normalizePnl('basura').totalIncome, 0);
  assert.equal(normalizePnl([]).from, '');

  const weird = normalizePnl(
    deepFreeze({
      from: 42,
      to: null,
      income: 'not-an-object',
      expenses: {
        investorInterestPaid: 'NaN',
        operatingExpenses: Number.POSITIVE_INFINITY,
        operatingByCategory: [null, 'texto', { category: 99, amount: 'Infinity' }],
      },
      totalIncome: '   ',
      totalExpenses: 'no-numérico',
      netMarginPct: 'no-numérico',
    }),
  );
  assert.equal(weird.from, '');
  assert.equal(weird.to, '');
  assert.equal(weird.totalIncome, 0);
  assert.equal(weird.totalExpenses, 0);
  assert.equal(weird.netProfit, 0);
  assert.equal(weird.netMarginPct, 0);
  assert.equal(weird.investorInterestPaid, 0);
  assert.equal(weird.operatingExpenses, 0);
  assert.deepEqual(weird.expensesByCategory, [
    { category: 'Otros gastos', amount: 0 },
    { category: 'Otros gastos', amount: 0 },
    { category: 'Otros gastos', amount: 0 },
  ]);
});

test('normalizeCashFlow handles summary payloads, aliases, and derived totals', () => {
  const raw = deepFreeze({
    summary: {
      from: '2025-02-01',
      to: '2025-02-02',
      totalExpectedInflows: '1500',
      totalExpectedOutflows: '500',
      openingBalance: '1000',
    },
    overdueBacklog: '250',
    days: [
      { date: '2025-02-01', expectedInflows: '600', expectedInvestorPayouts: '100' },
      { date: '2025-02-02', expectedInflow: '700.5', expectedInvestorOutflow: '200.5' },
    ],
  });

  assert.deepEqual(normalizeCashFlow(raw), {
    from: '2025-02-01',
    to: '2025-02-02',
    totalExpectedInflow: 1500,
    totalExpectedInvestorOutflow: 500,
    netProjected: 1000,
    overdueBacklog: 250,
    openingBalance: 1000,
    projectedEndingBalance: 2000,
    days: [
      { date: '2025-02-01', expectedInflow: 600, expectedInvestorOutflow: 100 },
      { date: '2025-02-02', expectedInflow: 700.5, expectedInvestorOutflow: 200.5 },
    ],
  });
});

test('normalizeCashFlow derives totals from days using both field aliases', () => {
  const result = normalizeCashFlow({
    days: [
      { date: '2025-01-01', expectedInflow: 100, expectedInvestorOutflow: 30 },
      { date: '2025-01-02', expectedInflows: '50', expectedInvestorPayouts: '20' },
    ],
    netCashFlow: '90',
    openingBalance: 25,
  });

  assert.equal(result.totalExpectedInflow, 150);
  assert.equal(result.totalExpectedInvestorOutflow, 50);
  assert.equal(result.netProjected, 90);
  assert.equal(result.openingBalance, 25);
  assert.equal(result.projectedEndingBalance, 125);
  assert.equal(result.overdueBacklog, 0);
  assert.equal(result.from, '');
  assert.equal(result.to, '');
});

test('normalizeCashFlow safely handles malformed payloads and day entries', () => {
  const empty = normalizeCashFlow(null);
  assert.deepEqual(empty, {
    from: '',
    to: '',
    totalExpectedInflow: 0,
    totalExpectedInvestorOutflow: 0,
    netProjected: 0,
    overdueBacklog: 0,
    openingBalance: 0,
    projectedEndingBalance: 0,
    days: [],
  });

  const weird = normalizeCashFlow({ from: 1, days: 'no-array' });
  assert.deepEqual(weird.days, []);
  assert.equal(weird.from, '');

  const dirtyDays = normalizeCashFlow({
    days: [
      null,
      'x',
      {
        date: 123,
        expectedInflow: 'bad',
        expectedInflows: Number.NaN,
        expectedInvestorPayouts: 'Infinity',
      },
    ],
  });
  assert.deepEqual(dirtyDays.days, [
    { date: '', expectedInflow: 0, expectedInvestorOutflow: 0 },
    { date: '', expectedInflow: 0, expectedInvestorOutflow: 0 },
    { date: '', expectedInflow: 0, expectedInvestorOutflow: 0 },
  ]);
  assert.equal(dirtyDays.totalExpectedInflow, 0);
  assert.equal(dirtyDays.totalExpectedInvestorOutflow, 0);
  assert.equal(dirtyDays.projectedEndingBalance, 0);
});

test('normalizeSettlement derives commissions from total times rate and ignores expectedToHandIn', () => {
  const raw = deepFreeze({
    date: '2025-02-28',
    collectors: [
      {
        collectorId: 'c1',
        collectorName: 'Ana Pérez',
        paymentsCount: '3',
        cashCollected: '600',
        transferCollected: '400',
        commissionRate: '5',
        expectedToHandIn: 9_000,
      },
      {
        userId: 'u2',
        name: 'Luis Gómez',
        totalCollected: '2000',
        cashCollected: '1500',
        transferCollected: '500',
        commissionRate: 2.5,
        estimatedCommission: '75',
      },
      {
        id: 'custom-id',
        collectorName: 'Marta Díaz',
        cashCollected: 100,
        transferCollected: 50,
        commissionRate: 10,
      },
      {},
    ],
  });

  const result = normalizeSettlement(raw);
  assert.deepEqual(result, {
    date: '2025-02-28',
    collectors: [
      {
        id: 'c1',
        name: 'Ana Pérez',
        paymentsCount: 3,
        cashCollected: 600,
        transferCollected: 400,
        totalCollected: 1000,
        commissionRate: 5,
        estimatedCommission: 50,
      },
      {
        id: 'u2',
        name: 'Luis Gómez',
        paymentsCount: 0,
        cashCollected: 1500,
        transferCollected: 500,
        totalCollected: 2000,
        commissionRate: 2.5,
        estimatedCommission: 75,
      },
      {
        id: 'custom-id',
        name: 'Marta Díaz',
        paymentsCount: 0,
        cashCollected: 100,
        transferCollected: 50,
        totalCollected: 150,
        commissionRate: 10,
        estimatedCommission: 15,
      },
      {
        id: 'colector',
        name: 'Cobrador',
        paymentsCount: 0,
        cashCollected: 0,
        transferCollected: 0,
        totalCollected: 0,
        commissionRate: 0,
        estimatedCommission: 0,
      },
    ],
    totalCollected: 3150,
    totalCash: 2200,
    totalTransfer: 950,
    totalCommissions: 140,
  });
});

test('normalizeSettlement supports summary wrappers, flat totals, and malformed inputs', () => {
  const summary = normalizeSettlement({
    summary: {
      date: '2025-03-01',
      totalCollected: '500',
      totalCash: '300',
      totalTransfer: '200',
      totalCommissions: '25',
    },
    collectors: [
      {
        name: 'Carla',
        totalCollected: '400',
        cashCollected: '250',
        transferCollected: '150',
        commissionRate: '5',
      },
    ],
  });
  assert.equal(summary.date, '2025-03-01');
  assert.equal(summary.totalCollected, 500);
  assert.equal(summary.totalCash, 300);
  assert.equal(summary.totalTransfer, 200);
  assert.equal(summary.totalCommissions, 25);
  assert.equal(summary.collectors[0].estimatedCommission, 20);

  const flat = normalizeSettlement({
    date: '2025-03-02',
    cashCollected: '350',
    transferCollected: '150',
    collectors: [
      { name: 'Sin total', cashCollected: '350', transferCollected: '150', commissionRate: '4' },
    ],
  });
  assert.equal(flat.collectors[0].totalCollected, 500);
  assert.equal(flat.collectors[0].estimatedCommission, 20);
  assert.equal(flat.totalCollected, 500);
  assert.equal(flat.totalCash, 350);
  assert.equal(flat.totalTransfer, 150);
  assert.equal(flat.totalCommissions, 20);

  const expectedOnly = normalizeSettlement({
    collectors: [
      { name: 'Solo entrega', totalCollected: 1000, commissionRate: 0, expectedToHandIn: 850 },
    ],
  });
  assert.equal(expectedOnly.collectors[0].estimatedCommission, 0);
  assert.equal(expectedOnly.totalCommissions, 0);

  const empty = normalizeSettlement(null);
  assert.deepEqual(empty, {
    date: '',
    collectors: [],
    totalCollected: 0,
    totalCash: 0,
    totalTransfer: 0,
    totalCommissions: 0,
  });

  const weird = normalizeSettlement({ date: 123, collectors: 'x', totalCollected: 'bad' });
  assert.equal(weird.date, '');
  assert.deepEqual(weird.collectors, []);
  assert.equal(weird.totalCollected, 0);

  const dirtyCollectors = normalizeSettlement({
    collectors: [
      null,
      {
        name: 123,
        commissionRate: 'x',
        totalCollected: 'nope',
        estimatedCommission: 'bad',
      },
      { collectorId: 'c9', totalCollected: '100', commissionRate: '10' },
    ],
  });
  assert.equal(dirtyCollectors.collectors.length, 3);
  assert.equal(dirtyCollectors.collectors[0].id, 'colector');
  assert.equal(dirtyCollectors.collectors[0].name, 'Cobrador');
  assert.equal(dirtyCollectors.collectors[1].name, 'Cobrador');
  assert.equal(dirtyCollectors.collectors[1].estimatedCommission, 0);
  assert.equal(dirtyCollectors.collectors[2].id, 'c9');
  assert.equal(dirtyCollectors.collectors[2].name, 'Cobrador');
  assert.equal(dirtyCollectors.collectors[2].estimatedCommission, 10);
});

test('normalizers leave raw payloads untouched and return independent category arrays', () => {
  const pnlRaw = {
    from: '2025-01-01',
    to: '2025-01-31',
    income: { interestCollected: '100' },
    expenses: { operatingByCategory: [{ category: 'Renta', amount: '10' }] },
  };
  const cashRaw = {
    days: [{ date: '2025-01-01', expectedInflow: '100', expectedInvestorPayouts: '30' }],
  };
  const settlementRawInput = {
    date: '2025-01-31',
    collectors: [{ collectorId: 'c1', totalCollected: '100', commissionRate: '5' }],
  };
  const pnlSnapshot = structuredClone(pnlRaw);
  const cashSnapshot = structuredClone(cashRaw);
  const settlementSnapshot = structuredClone(settlementRawInput);

  const normalizedPnl = normalizePnl(pnlRaw);
  normalizeCashFlow(cashRaw);
  normalizeSettlement(settlementRawInput);

  assert.deepEqual(pnlRaw, pnlSnapshot);
  assert.deepEqual(cashRaw, cashSnapshot);
  assert.deepEqual(settlementRawInput, settlementSnapshot);

  normalizedPnl.expensesByCategory[0].amount = 999;
  assert.equal(pnlRaw.expenses.operatingByCategory[0].amount, '10');
});

// ---------------------------------------------------------------------------
// Executive workbook
// ---------------------------------------------------------------------------

test('buildExecutiveReportWorkbook returns all six sheets in fixed order when full data is provided', () => {
  const workbook = buildExecutiveReportWorkbook({
    overview: overviewFixture,
    pnl: pnlFixture,
    cash: cashFixture,
    settlement: settlementFixture,
    intelligence: intelligenceFixture,
    investors: investorsFixture,
  });

  assert.deepEqual(
    workbook.map((sheet) => sheet.name),
    [
      'Resumen Ejecutivo',
      'Estado de Resultados',
      'Proyección de Flujo',
      'Rendimiento por Cartera',
      'Antigüedad de Mora',
      'Cuadre de Cobradores',
    ],
  );
});

test('buildExecutiveReportWorkbook keeps required sheets ready and omits optional cash and settlement sheets', () => {
  const minimal = buildExecutiveReportWorkbook({ overview: null });
  assert.deepEqual(
    minimal.map((sheet) => sheet.name),
    ['Resumen Ejecutivo', 'Estado de Resultados', 'Rendimiento por Cartera', 'Antigüedad de Mora'],
  );
  assert.deepEqual(sheetByName(minimal, 'Estado de Resultados').rows, []);
  assert.deepEqual(sheetByName(minimal, 'Rendimiento por Cartera').rows, []);
  assert.deepEqual(sheetByName(minimal, 'Antigüedad de Mora').rows, []);

  const noOptional = buildExecutiveReportWorkbook({
    overview: overviewFixture,
    intelligence: { ...intelligenceFixture, portfolioPerformance: [] },
  });
  assert.deepEqual(
    noOptional.map((sheet) => sheet.name),
    ['Resumen Ejecutivo', 'Estado de Resultados', 'Rendimiento por Cartera', 'Antigüedad de Mora'],
  );
  assert.deepEqual(sheetByName(noOptional, 'Rendimiento por Cartera').rows, []);

  const withPnlAndCash = buildExecutiveReportWorkbook({
    overview: overviewFixture,
    pnl: pnlFixture,
    cash: cashFixture,
  });
  assert.deepEqual(
    withPnlAndCash.map((sheet) => sheet.name),
    [
      'Resumen Ejecutivo',
      'Estado de Resultados',
      'Proyección de Flujo',
      'Rendimiento por Cartera',
      'Antigüedad de Mora',
    ],
  );

  const settlementOnly = buildExecutiveReportWorkbook({
    overview: null,
    settlement: settlementFixture,
  });
  assert.deepEqual(
    settlementOnly.map((sheet) => sheet.name),
    [
      'Resumen Ejecutivo',
      'Estado de Resultados',
      'Rendimiento por Cartera',
      'Antigüedad de Mora',
      'Cuadre de Cobradores',
    ],
  );
});

test('Resumen Ejecutivo lists exact labels, headers, keys, and values', () => {
  const workbook = buildExecutiveReportWorkbook({
    overview: overviewFixture,
    pnl: pnlFixture,
    investors: investorsFixture,
  });
  const sheet = sheetByName(workbook, 'Resumen Ejecutivo');

  assert.deepEqual(columnKeys(sheet), ['indicador', 'valor', 'detalle']);
  assert.deepEqual(columnHeaders(sheet), ['Indicador', 'Valor (RD$)', 'Detalle']);
  assert.deepEqual(
    sheet.rows.map((row) => row.indicador),
    [
      'Balance cartera',
      'Capital sano',
      'Mora vencida',
      'Cobrado 30d',
      'Cobrado 12m',
      'Ingresos del período',
      'Gastos del período',
      'Ganancia neta',
      'Pasivo Inversionistas',
      'Obligación mensual',
    ],
  );

  const valueByLabel = new Map(sheet.rows.map((row) => [String(row.indicador), row.valor]));
  assert.equal(valueByLabel.get('Balance cartera'), 1_000_000);
  assert.equal(valueByLabel.get('Capital sano'), 950_000);
  assert.equal(valueByLabel.get('Mora vencida'), 50_000);
  assert.equal(valueByLabel.get('Cobrado 30d'), 18_750);
  assert.equal(valueByLabel.get('Cobrado 12m'), 200_000);
  assert.equal(valueByLabel.get('Ingresos del período'), 90_000);
  assert.equal(valueByLabel.get('Gastos del período'), 39_500);
  assert.equal(valueByLabel.get('Ganancia neta'), 50_500);
  assert.equal(valueByLabel.get('Pasivo Inversionistas'), 750_000);
  assert.equal(valueByLabel.get('Obligación mensual'), 22_500);

  for (const row of sheet.rows) {
    assert.equal(typeof row.detalle, 'string');
    assert.ok(String(row.detalle).length > 0);
  }
});

test('Resumen Ejecutivo clamps healthy capital and omits optional PnL and investor rows', () => {
  const constrainedOverview: DashboardOverview = {
    ...overviewFixture,
    dashboard: { ...overviewFixture.dashboard, portfolioBalance: 30_000 },
    overdueAging: [{ label: '1-30 días', amount: 50_000, count: 2 }],
  };
  const workbook = buildExecutiveReportWorkbook({ overview: constrainedOverview });
  const sheet = sheetByName(workbook, 'Resumen Ejecutivo');

  assert.deepEqual(
    sheet.rows.map((row) => row.indicador),
    ['Balance cartera', 'Capital sano', 'Mora vencida', 'Cobrado 30d', 'Cobrado 12m'],
  );
  const valueByLabel = new Map(sheet.rows.map((row) => [String(row.indicador), row.valor]));
  assert.equal(valueByLabel.get('Capital sano'), 0);
  assert.equal(valueByLabel.get('Mora vencida'), 50_000);

  const emptyWorkbook = buildExecutiveReportWorkbook({ overview: null });
  const emptySheet = sheetByName(emptyWorkbook, 'Resumen Ejecutivo');
  assert.deepEqual(
    emptySheet.rows.map((row) => row.indicador),
    ['Balance cartera', 'Capital sano', 'Mora vencida', 'Cobrado 30d', 'Cobrado 12m'],
  );
  assert.deepEqual(
    emptySheet.rows.map((row) => row.valor),
    [0, 0, 0, 0, 0],
  );
});

test('Estado de Resultados preserves row keys, categories, and totals', () => {
  const workbook = buildExecutiveReportWorkbook({
    overview: overviewFixture,
    pnl: pnlFixture,
  });
  const sheet = sheetByName(workbook, 'Estado de Resultados');

  assert.deepEqual(columnKeys(sheet), ['concepto', 'monto', 'tipo', 'porcentaje']);
  assert.deepEqual(columnHeaders(sheet), ['Concepto', 'Monto (RD$)', 'Tipo', 'Porcentaje (%)']);
  assert.deepEqual(
    sheet.rows.map((row) => row.concepto),
    [
      'Intereses cobrados',
      'Moras cobradas',
      'Gastos de cierre',
      'Otros ingresos',
      'Total ingresos',
      'Rendimientos a inversionistas',
      'Nómina',
      'Alquiler',
      'Total gastos',
      'Ganancia neta',
      'Margen neto (%)',
    ],
  );

  const byConcept = new Map(sheet.rows.map((row) => [String(row.concepto), row]));
  assert.equal(byConcept.get('Intereses cobrados')?.monto, 80_000);
  assert.equal(byConcept.get('Intereses cobrados')?.tipo, 'Ingreso');
  assert.equal(byConcept.get('Moras cobradas')?.monto, 6_000);
  assert.equal(byConcept.get('Gastos de cierre')?.monto, 2_500);
  assert.equal(byConcept.get('Otros ingresos')?.monto, 1_500);
  assert.equal(byConcept.get('Total ingresos')?.monto, 90_000);
  assert.equal(byConcept.get('Total ingresos')?.tipo, 'Total');
  assert.equal(byConcept.get('Rendimientos a inversionistas')?.monto, 22_500);
  assert.equal(byConcept.get('Rendimientos a inversionistas')?.tipo, 'Gasto');
  assert.equal(byConcept.get('Nómina')?.monto, 12_000);
  assert.equal(byConcept.get('Nómina')?.tipo, 'Gasto operativo');
  assert.equal(byConcept.get('Alquiler')?.monto, 5_000);
  assert.equal(byConcept.get('Alquiler')?.tipo, 'Gasto operativo');
  assert.equal(byConcept.get('Total gastos')?.monto, 39_500);
  assert.equal(byConcept.get('Ganancia neta')?.monto, 50_500);
  assert.equal(byConcept.get('Ganancia neta')?.tipo, 'Resultado');
  assert.equal(byConcept.get('Margen neto (%)')?.porcentaje, 56.11);
  assert.equal(byConcept.get('Margen neto (%)')?.tipo, 'Resultado');

  const incomeTotal = sheet.rows
    .filter((row) => row.tipo === 'Ingreso')
    .reduce((sum, row) => sum + Number(row.monto), 0);
  assert.equal(incomeTotal, byConcept.get('Total ingresos')?.monto);

  const expenseTotal = sheet.rows
    .filter((row) => row.tipo === 'Gasto' || row.tipo === 'Gasto operativo')
    .reduce((sum, row) => sum + Number(row.monto), 0);
  assert.equal(expenseTotal, byConcept.get('Total gastos')?.monto);

  assert.equal(
    Number(byConcept.get('Total ingresos')?.monto) - Number(byConcept.get('Total gastos')?.monto),
    byConcept.get('Ganancia neta')?.monto,
  );
});

test('Estado de Resultados emits a single operating expenses row when categories are empty', () => {
  const pnlWithoutCategories: NormalizedPnl = {
    ...pnlFixture,
    expensesByCategory: [],
    operatingExpenses: 17_500,
  };
  const workbook = buildExecutiveReportWorkbook({
    overview: null,
    pnl: pnlWithoutCategories,
  });
  const sheet = sheetByName(workbook, 'Estado de Resultados');
  const operatingRows = sheet.rows.filter((row) => row.tipo === 'Gasto operativo');

  assert.deepEqual(operatingRows, [
    { concepto: 'Gastos operativos', monto: 17_500, tipo: 'Gasto operativo' },
  ]);
});

test('Proyección de Flujo maps daily rows and totals using column keys', () => {
  const workbook = buildExecutiveReportWorkbook({
    overview: overviewFixture,
    cash: cashFixture,
  });
  const sheet = sheetByName(workbook, 'Proyección de Flujo');

  assert.deepEqual(columnKeys(sheet), [
    'fecha',
    'cobrosEsperados',
    'pagosInversionistas',
    'flujoNeto',
  ]);
  assert.deepEqual(columnHeaders(sheet), [
    'Fecha',
    'Cobros esperados',
    'Pagos a inversionistas',
    'Flujo neto',
  ]);
  assert.equal(sheet.rows.length, cashFixture.days.length + 1);

  cashFixture.days.forEach((day, index) => {
    const row = sheet.rows[index];
    assert.equal(row.fecha, day.date);
    assert.equal(row.cobrosEsperados, day.expectedInflow);
    assert.equal(row.pagosInversionistas, day.expectedInvestorOutflow);
    assert.equal(row.flujoNeto, day.expectedInflow - day.expectedInvestorOutflow);
  });

  const totalsRow = sheet.rows[sheet.rows.length - 1];
  assert.equal(totalsRow.fecha, 'Totales');
  assert.equal(totalsRow.cobrosEsperados, cashFixture.totalExpectedInflow);
  assert.equal(totalsRow.pagosInversionistas, cashFixture.totalExpectedInvestorOutflow);
  assert.equal(totalsRow.flujoNeto, cashFixture.netProjected);

  const detailRows = sheet.rows.slice(0, -1);
  const columnSum = (key: 'cobrosEsperados' | 'pagosInversionistas' | 'flujoNeto') =>
    detailRows.reduce((sum, row) => sum + Number(row[key]), 0);
  assert.equal(columnSum('cobrosEsperados'), totalsRow.cobrosEsperados);
  assert.equal(columnSum('pagosInversionistas'), totalsRow.pagosInversionistas);
  assert.equal(columnSum('flujoNeto'), totalsRow.flujoNeto);
});

test('Rendimiento por Cartera maps intelligence performance rows with exact Spanish headers', () => {
  const workbook = buildExecutiveReportWorkbook({
    overview: overviewFixture,
    intelligence: intelligenceFixture,
  });
  const sheet = sheetByName(workbook, 'Rendimiento por Cartera');

  assert.deepEqual(columnKeys(sheet), [
    'cartera',
    'prestamosActivos',
    'balance',
    'tasaPromedio',
    'cobrado30d',
    'interes30d',
    'moraPct',
  ]);
  assert.deepEqual(columnHeaders(sheet), [
    'Cartera',
    'Préstamos activos',
    'Balance',
    'Tasa prom. %',
    'Cobrado 30d',
    'Interés 30d',
    'Mora %',
  ]);
  assert.deepEqual(sheet.rows, [
    {
      cartera: 'Cartera Norte',
      prestamosActivos: 8,
      balance: 420_000,
      tasaPromedio: 6.5,
      cobrado30d: 75_000,
      interes30d: 30_000,
      moraPct: 4.76,
    },
    {
      cartera: 'Sin cartera',
      prestamosActivos: 4,
      balance: 180_000,
      tasaPromedio: 5.25,
      cobrado30d: 40_000,
      interes30d: 15_000,
      moraPct: 0,
    },
  ]);
});

test('Antigüedad de Mora maps buckets with percentage participation over total aging amount', () => {
  const workbook = buildExecutiveReportWorkbook({ overview: overviewFixture });
  const sheet = sheetByName(workbook, 'Antigüedad de Mora');

  assert.deepEqual(columnKeys(sheet), ['tramo', 'prestamos', 'monto', 'participacion']);
  assert.deepEqual(columnHeaders(sheet), ['Tramo', 'Préstamos', 'Monto RD$', 'Participación %']);
  assert.deepEqual(sheet.rows, [
    { tramo: '1-30 días', prestamos: 2, monto: 30_000, participacion: 60 },
    { tramo: '31-60 días', prestamos: 1, monto: 15_000, participacion: 30 },
    { tramo: '61-90 días', prestamos: 1, monto: 5_000, participacion: 10 },
  ]);

  const total = sheet.rows.reduce((sum, row) => sum + Number(row.monto), 0);
  const participation = sheet.rows.reduce((sum, row) => sum + Number(row.participacion), 0);
  assert.equal(total, 50_000);
  assertClose(participation, 100);
  for (const row of sheet.rows) {
    const share = Number(row.participacion);
    assert.ok(share >= 0 && share <= 100);
  }
});

test('Antigüedad de Mora yields zero participation when total aging amount is zero', () => {
  const zeroOverview: DashboardOverview = {
    ...overviewFixture,
    overdueAging: [{ label: 'Sin mora', amount: 0, count: 0 }],
  };
  const sheet = sheetByName(
    buildExecutiveReportWorkbook({ overview: zeroOverview }),
    'Antigüedad de Mora',
  );
  assert.deepEqual(sheet.rows, [
    { tramo: 'Sin mora', prestamos: 0, monto: 0, participacion: 0 },
  ]);
});

test('Cuadre de Cobradores maps collector rows and totals without using expectedToHandIn', () => {
  const workbook = buildExecutiveReportWorkbook({
    overview: null,
    settlement: settlementFixture,
  });
  const sheet = sheetByName(workbook, 'Cuadre de Cobradores');

  assert.deepEqual(columnKeys(sheet), [
    'cobrador',
    'cobros',
    'efectivo',
    'transferencia',
    'totalCobrado',
    'tasaComision',
    'comisionEstimada',
  ]);
  assert.deepEqual(columnHeaders(sheet), [
    'Cobrador',
    'Cobros (#)',
    'Efectivo',
    'Transferencia',
    'Total cobrado',
    'Tasa comisión (%)',
    'Comisión estimada (RD$)',
  ]);
  assert.deepEqual(sheet.rows, [
    {
      cobrador: 'Ana Pérez',
      cobros: 3,
      efectivo: 600,
      transferencia: 400,
      totalCobrado: 1000,
      tasaComision: 5,
      comisionEstimada: 50,
    },
    {
      cobrador: 'Luis Gómez',
      cobros: 0,
      efectivo: 1500,
      transferencia: 500,
      totalCobrado: 2000,
      tasaComision: 2.5,
      comisionEstimada: 75,
    },
    {
      cobrador: 'Totales',
      cobros: 3,
      efectivo: 2100,
      transferencia: 900,
      totalCobrado: 3000,
      comisionEstimada: 125,
    },
  ]);

  const detailRows = sheet.rows.slice(0, -1);
  const totalsRow = sheet.rows[sheet.rows.length - 1];
  const columnSum = (key: 'cobros' | 'efectivo' | 'transferencia' | 'totalCobrado' | 'comisionEstimada') =>
    detailRows.reduce((sum, row) => sum + Number(row[key]), 0);
  assert.equal(columnSum('cobros'), totalsRow.cobros);
  assert.equal(columnSum('efectivo'), totalsRow.efectivo);
  assert.equal(columnSum('transferencia'), totalsRow.transferencia);
  assert.equal(columnSum('totalCobrado'), totalsRow.totalCobrado);
  assert.equal(columnSum('comisionEstimada'), totalsRow.comisionEstimada);
  assert.equal(totalsRow.comisionEstimada, 125);
  assert.notEqual(totalsRow.comisionEstimada, 9_000);
  assert.equal(detailRows[0].comisionEstimada, 50);
  assert.notEqual(detailRows[0].comisionEstimada, 9_000);
});
