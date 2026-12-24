import assert from 'node:assert/strict';
import test from 'node:test';
import {
  type LoanCalculationFields,
  type LoanPaymentFrequency,
  type LoanProductCandidate,
  buildLoanQuickSuggestions,
  buildSeasonalPortfolioPlan,
  calculateShortFirstPeriodInterest,
  canCalculateLoan,
  countRemainingInstallments,
  computeSchedule,
  formatCreateLoanError,
  formatSolvedInterestRate,
  getInstallmentIsoDate,
  getMonthlyRateFromPeriodicRate,
  getNextPaymentIsoDate,
  getPeriodicInterestRate,
  getPreviousPaymentIsoDate,
  normalizeLoanTerm,
  parseStrictNumber,
  getLoanSummaryTotals,
  resolveMatchingLoanProduct,
  roundToNearestPeso,
  shouldShowCalculatedLoanActions,
  solveRate,
  solveMonthlyRateFromCustomPayment,
} from './new-loan-form.helpers.ts';

test('solves periodic rates above the initial search bound for short loans', () => {
  assert.equal(solveRate(1000, 1750, 1), 0.75);
  assert.equal(solveRate(1000, 4000, 1), 3);
  assert.equal(solveRate(1000, 10000, 1), 9);
});

test('returns zero when a periodic rate cannot be positive', () => {
  for (const [principal, payment, term] of [
    [0, 100, 12],
    [-1000, 100, 12],
    [1000, 0, 12],
    [1000, -100, 12],
    [1000, 100, 0],
    [1000, 100, -12],
    [15000, 1250, 12],
    [15000, 1000, 12],
  ]) {
    assert.equal(solveRate(principal, payment, term), 0);
  }
});

test('solves the periodic rate to four decimal places', () => {
  assert.equal(solveRate(15000, 1700, 12), 0.0508);
});

const customPaymentLoan = {
  principal: 15000,
  customPayment: 1700,
  term: 12,
  amortizationType: 'SIMPLE' as const,
  paymentFrequency: 'MONTHLY' as const,
};

test('converts periodic percentage rates to monthly rates for every frequency', () => {
  assert.equal(getMonthlyRateFromPeriodicRate(5.04, 'MONTHLY'), 5.04);
  assert.equal(getMonthlyRateFromPeriodicRate(5.04, 'FORTNIGHTLY'), 10.08);
  assert.equal(getMonthlyRateFromPeriodicRate(5.04, 'WEEKLY'), 20.16);
  assert.equal(getMonthlyRateFromPeriodicRate(0, 'WEEKLY'), 0);
});

test('formats solved rates to two decimals without trailing zeros', () => {
  for (const [rate, expected] of [
    [10, '10'],
    [5.5, '5.5'],
    [5.04, '5.04'],
    [0, '0'],
    [5.044, '5.04'],
    [5.046, '5.05'],
    [9.999, '10'],
  ] as const) {
    assert.equal(formatSolvedInterestRate(rate), expected);
  }
});

test('solves monthly SIMPLE interest from a manual installment and closes the schedule', () => {
  const monthlyRate = solveMonthlyRateFromCustomPayment(customPaymentLoan);
  assert.equal(monthlyRate, 5.08);
  assert.ok(Math.abs(monthlyRate - 5.04) < 0.05);

  for (const rate of [monthlyRate, 5.04]) {
    const result = computeSchedule(15000, rate, 12, 'SIMPLE', '1700');
    assert.equal(result.schedule.length, 12);
    assert.equal(result.schedule.at(-1)?.balance, 0);
    assert.equal(result.totalPrincipal, 15000);
    assert.ok(Math.abs(result.schedule.at(-1)!.payment - 1700) <= 100);
  }
});

test('scales solved SIMPLE rates to monthly interest for fortnightly and weekly payments', () => {
  assert.equal(
    solveMonthlyRateFromCustomPayment({ ...customPaymentLoan, paymentFrequency: 'FORTNIGHTLY' }),
    10.16,
  );
  assert.equal(
    solveMonthlyRateFromCustomPayment({ ...customPaymentLoan, paymentFrequency: 'WEEKLY' }),
    20.32,
  );
});

test('distinguishes SIMPLE break-even installments from payments below principal', () => {
  assert.equal(
    solveMonthlyRateFromCustomPayment({ ...customPaymentLoan, customPayment: 1250 }),
    0,
  );
  assert.equal(
    solveMonthlyRateFromCustomPayment({ ...customPaymentLoan, customPayment: 1249.99 }),
    null,
  );
});

test('rejects invalid principal and custom payments for every amortization type', () => {
  for (const amortizationType of ['SIMPLE', 'INDEFINITE', 'NO_INTEREST'] as const) {
    for (const invalid of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      assert.equal(
        solveMonthlyRateFromCustomPayment({
          ...customPaymentLoan,
          amortizationType,
          principal: invalid,
        }),
        null,
      );
      assert.equal(
        solveMonthlyRateFromCustomPayment({
          ...customPaymentLoan,
          amortizationType,
          customPayment: invalid,
        }),
        null,
      );
    }
  }
});

test('rejects invalid SIMPLE terms and positive rates that round to zero', () => {
  for (const term of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    assert.equal(solveMonthlyRateFromCustomPayment({ ...customPaymentLoan, term }), null);
  }
  assert.equal(
    solveMonthlyRateFromCustomPayment({ ...customPaymentLoan, customPayment: 1250.01 }),
    null,
  );
});

test('solves high-rate SIMPLE loans beyond the original search bound', () => {
  assert.equal(
    solveMonthlyRateFromCustomPayment({
      ...customPaymentLoan,
      principal: 1000,
      customPayment: 4000,
      term: 1,
    }),
    300,
  );
});

test('solves INDEFINITE monthly interest for each payment frequency without requiring a term', () => {
  const cases: [LoanPaymentFrequency, number][] = [
    ['MONTHLY', 1500],
    ['FORTNIGHTLY', 750],
    ['WEEKLY', 375],
  ];
  for (const [paymentFrequency, customPayment] of cases) {
    assert.equal(
      solveMonthlyRateFromCustomPayment({
        ...customPaymentLoan,
        amortizationType: 'INDEFINITE',
        term: Number.NaN,
        paymentFrequency,
        customPayment,
      }),
      10,
    );
  }
});

test('rounds INDEFINITE monthly interest after converting the periodic percentage', () => {
  assert.equal(
    solveMonthlyRateFromCustomPayment({
      ...customPaymentLoan,
      amortizationType: 'INDEFINITE',
      customPayment: 377.6,
      paymentFrequency: 'FORTNIGHTLY',
    }),
    5.03,
  );
});

test('returns zero for NO_INTEREST without requiring a valid term', () => {
  assert.equal(
    solveMonthlyRateFromCustomPayment({
      ...customPaymentLoan,
      amortizationType: 'NO_INTEREST',
      term: Number.NaN,
    }),
    0,
  );
});

test('counts only installments that remain collectible', () => {
  assert.equal(
    countRemainingInstallments([
      { status: 'PAID' },
      { status: 'CANCELLED' },
      { status: 'PENDING' },
      { status: 'PARTIAL' },
      { status: 'OVERDUE' },
    ]),
    3,
  );
});

const validLoan: LoanCalculationFields = {
  amount: '25000',
  interestRate: '12',
  term: '12',
  termUnit: 'months',
  amortizationType: 'SIMPLE',
  paymentFrequency: 'MONTHLY',
  firstPaymentDate: '2026-06-15',
};

test('enables calculation only when every required loan field is valid', () => {
  assert.equal(canCalculateLoan(validLoan), true);

  assert.equal(canCalculateLoan({ ...validLoan, amount: '' }), false);
  assert.equal(canCalculateLoan({ ...validLoan, amount: '0' }), false);
  assert.equal(canCalculateLoan({ ...validLoan, amount: '1e2' }), false);
  assert.equal(canCalculateLoan({ ...validLoan, interestRate: '' }), false);
  assert.equal(canCalculateLoan({ ...validLoan, interestRate: '-1' }), false);
  assert.equal(canCalculateLoan({ ...validLoan, interestRate: '1e2' }), false);
  assert.equal(canCalculateLoan({ ...validLoan, term: '0' }), false);
  assert.equal(canCalculateLoan({ ...validLoan, term: '1e2' }), false);
  assert.equal(
    canCalculateLoan({ ...validLoan, term: '1', termUnit: 'weeks', paymentFrequency: 'WEEKLY' }),
    true,
  );
  assert.equal(canCalculateLoan({ ...validLoan, amortizationType: '' }), false);
  assert.equal(canCalculateLoan({ ...validLoan, paymentFrequency: '' }), false);
  assert.equal(canCalculateLoan({ ...validLoan, firstPaymentDate: '' }), false);
  assert.equal(canCalculateLoan({ ...validLoan, firstPaymentDate: 'fecha-invalida' }), false);
});

test('normalizes the visible loan term as an installment count', () => {
  assert.equal(normalizeLoanTerm('1', 'weeks'), 1);
  assert.equal(normalizeLoanTerm('4', 'weeks'), 4);
  assert.equal(normalizeLoanTerm('24', 'fortnights'), 24);
  assert.equal(normalizeLoanTerm('12', 'months'), 12);
});

test('rejects exponent notation in visible numeric inputs', () => {
  assert.equal(parseStrictNumber('1e2'), null);
});

test('generates one schedule row for every installment in the term', () => {
  const result = computeSchedule(25000, 12, 12);

  assert.equal(result.schedule.length, 12);
});

test('keeps every fixed amortization payment identical through the final installment at exact peso', () => {
  const result = computeSchedule(100000, 3, 12, 'SIMPLE');

  assert.equal(result.payment, 11333);
  assert.deepEqual(new Set(result.schedule.map((row) => row.payment)), new Set([11333]));
  assert.equal(
    Math.round(result.schedule.reduce((sum, row) => sum + row.principal, 0) * 100) / 100,
    100000,
  );
  assert.equal(result.schedule.at(-1)?.balance, 0);
});

test('computes exact-peso INDEFINITE installments and honors customPayment override', () => {
  assert.equal(roundToNearestPeso(0), 0);
  assert.equal(roundToNearestPeso(-50), 0);
  assert.equal(roundToNearestPeso(0.456), 0.46);
  assert.equal(roundToNearestPeso(140.4), 140);

  assert.equal(computeSchedule(1000, 4, 1, 'INDEFINITE').payment, 40);
  assert.equal(computeSchedule(2000, 7, 1, 'INDEFINITE').payment, 140);
  assert.equal(computeSchedule(2000, 6.5, 1, 'INDEFINITE').payment, 130);
  assert.equal(computeSchedule(2500, 6, 1, 'INDEFINITE').payment, 150);

  const customIndefinite = computeSchedule(25000, 7, 1, 'INDEFINITE', '1650');
  assert.equal(customIndefinite.payment, 1650);
  assert.equal(customIndefinite.schedule[0]?.payment, 1650);
  assert.equal(customIndefinite.totalInterest, 1650);
});

test('keeps fortnightly terms as the requested number of installments', () => {
  const result = computeSchedule(25000, 6, normalizeLoanTerm('24', 'fortnights'));

  assert.equal(result.schedule.length, 24);
});

test('converts monthly interest to the selected payment frequency', () => {
  assert.equal(getPeriodicInterestRate(6, 'MONTHLY'), 6);
  assert.equal(getPeriodicInterestRate(6, 'FORTNIGHTLY'), 3);
  assert.equal(getPeriodicInterestRate(6, 'WEEKLY'), 1.5);
});

test('prorates the interest generated by a short first period', () => {
  const result = calculateShortFirstPeriodInterest({
    principal: 15000,
    monthlyRate: 8,
    paymentFrequency: 'MONTHLY',
    startDate: '2026-12-10',
    firstPaymentDate: '2026-12-15',
    amortizationType: 'SIMPLE',
  });

  assert.deepEqual(result, {
    eligible: true,
    elapsedDays: 5,
    periodDays: 30,
    dailyInterest: 40,
    proratedInterest: 200,
    nextRegularDate: '2027-01-15',
  });
});

test('does not prorate when the first period is already complete', () => {
  const result = calculateShortFirstPeriodInterest({
    principal: 15000,
    monthlyRate: 8,
    paymentFrequency: 'MONTHLY',
    startDate: '2026-11-15',
    firstPaymentDate: '2026-12-15',
    amortizationType: 'SIMPLE',
  });

  assert.equal(result.eligible, false);
  assert.equal(result.elapsedDays, 30);
  assert.equal(result.dailyInterest, 0);
  assert.equal(result.proratedInterest, 0);
  assert.equal(result.nextRegularDate, '2027-01-15');
});

test('never prorates NO_INTEREST loans', () => {
  const result = calculateShortFirstPeriodInterest({
    principal: 15000,
    monthlyRate: 8,
    paymentFrequency: 'MONTHLY',
    startDate: '2026-12-10',
    firstPaymentDate: '2026-12-15',
    amortizationType: 'NO_INTEREST',
  });

  assert.equal(result.eligible, false);
  assert.equal(result.elapsedDays, 5);
  assert.equal(result.proratedInterest, 0);
});

test('scales the short period to the selected payment frequency', () => {
  const weekly = calculateShortFirstPeriodInterest({
    principal: 10000,
    monthlyRate: 8,
    paymentFrequency: 'WEEKLY',
    startDate: '2026-12-10',
    firstPaymentDate: '2026-12-13',
    amortizationType: 'INDEFINITE',
  });

  assert.equal(weekly.eligible, true);
  assert.equal(weekly.elapsedDays, 3);
  assert.equal(weekly.periodDays, 7);
  assert.equal(weekly.dailyInterest, 28.57);
  assert.equal(weekly.proratedInterest, 86);
  assert.equal(weekly.nextRegularDate, '2026-12-20');

  const sameDay = calculateShortFirstPeriodInterest({
    principal: 10000,
    monthlyRate: 8,
    paymentFrequency: 'WEEKLY',
    startDate: '2026-12-13',
    firstPaymentDate: '2026-12-13',
    amortizationType: 'SIMPLE',
  });

  assert.equal(sameDay.eligible, false);
  assert.equal(sameDay.elapsedDays, 0);
});

test('rounds short first-period prorated interest to exact pesos without forced hundred minimum', () => {
  const small = calculateShortFirstPeriodInterest({
    principal: 2000,
    monthlyRate: 7,
    paymentFrequency: 'MONTHLY',
    startDate: '2026-12-10',
    firstPaymentDate: '2026-12-15',
    amortizationType: 'INDEFINITE',
  });
  assert.equal(small.eligible, true);
  assert.equal(small.elapsedDays, 5);
  assert.equal(small.proratedInterest, 23);

  const cases = [
    { principal: 1000, expected: 40 },
    { principal: 3500, expected: 140 },
    { principal: 4000, expected: 160 },
  ];

  for (const { principal, expected } of cases) {
    const result = calculateShortFirstPeriodInterest({
      principal,
      monthlyRate: 12,
      paymentFrequency: 'MONTHLY',
      startDate: '2026-12-05',
      firstPaymentDate: '2026-12-15',
      amortizationType: 'SIMPLE',
    });

    assert.equal(result.eligible, true);
    assert.equal(result.elapsedDays, 10);
    assert.equal(result.proratedInterest, expected);
  }
});

test('uses lower per-installment interest for fortnightly schedules', () => {
  const monthlySchedule = computeSchedule(25000, getPeriodicInterestRate(6, 'MONTHLY'), 24);
  const fortnightlySchedule = computeSchedule(25000, getPeriodicInterestRate(6, 'FORTNIGHTLY'), 24);

  assert.ok(fortnightlySchedule.schedule[0].interest < monthlySchedule.schedule[0].interest);
  assert.ok(fortnightlySchedule.schedule[0].payment < monthlySchedule.schedule[0].payment);
});

test('does not allow custom regular payments to create negative principal amortization', () => {
  const result = computeSchedule(1000, 10, 2, 'SIMPLE', '50');

  assert.equal(result.schedule[0].payment, 50);
  assert.equal(result.schedule[0].principal, 0);
  assert.equal(result.schedule[0].balance, 1000);
  assert.equal(result.schedule[1].principal, 1000);
  assert.equal(result.schedule[1].balance, 0);
  assert.equal(result.totalPrincipal, 1000);
});

test('adjusts the final custom installment to close the remaining balance', () => {
  const result = computeSchedule(30000, 4, 12, 'SIMPLE', '2000');

  assert.equal(result.schedule.length, 12);
  assert.deepEqual(
    result.schedule.slice(0, -1).map((row) => row.payment),
    Array.from({ length: 11 }, () => 2000),
  );
  assert.equal(result.schedule.at(-1)?.balance, 0);
  assert.ok((result.schedule.at(-1)?.payment ?? 0) > 2000);

  const summedPayment = result.schedule.reduce((sum, row) => sum + row.payment, 0);
  const summedPrincipal = result.schedule.reduce((sum, row) => sum + row.principal, 0);
  const summedInterest = result.schedule.reduce((sum, row) => sum + row.interest, 0);

  assert.equal(result.totalPayment, Math.round(summedPayment * 100) / 100);
  assert.equal(result.totalPrincipal, Math.round(summedPrincipal * 100) / 100);
  assert.equal(result.totalInterest, Math.round(summedInterest * 100) / 100);
  assert.equal(result.totalPrincipal, 30000);
});

test('rounds integer custom installment allocation to whole pesos', () => {
  const result = computeSchedule(30000, 4, 12, 'SIMPLE', '2000');

  assert.equal(result.schedule[2].interest, 1135);
  assert.equal(result.schedule[2].principal, 865);
  assert.equal(result.schedule[2].balance, 27503);
  assert.equal(result.totalInterest, Math.round(result.totalInterest));
  assert.equal(result.totalPayment, Math.round(result.totalPayment));
});

test('derives installment dates from first payment date and payment frequency', () => {
  assert.equal(getInstallmentIsoDate('2026-06-08', 1, 'MONTHLY'), '2026-06-08');
  assert.equal(getInstallmentIsoDate('2026-06-08', 2, 'MONTHLY'), '2026-07-08');
  assert.equal(getInstallmentIsoDate('2026-01-31', 2, 'MONTHLY'), '2026-02-28');
  assert.equal(getInstallmentIsoDate('2026-06-08', 2, 'FORTNIGHTLY'), '2026-06-23');
  assert.equal(getInstallmentIsoDate('2026-06-08', 2, 'WEEKLY'), '2026-06-15');
});

test('plans Regalía targets in the current year from the first monthly payment', () => {
  const plan = buildSeasonalPortfolioPlan({
    kind: 'REGALIA',
    startDate: '2027-03-05',
    firstPaymentDate: '2027-04-05',
    paymentFrequency: 'MONTHLY',
  });

  assert.deepEqual(plan, {
    kind: 'REGALIA',
    targetYear: 2027,
    defaultTargetIsoDate: '2027-12-05',
    defaultTermCount: 9,
    options: [
      { id: 'dec-5', label: '5 dic 2027', isoDate: '2027-12-05', termCount: 9 },
      { id: 'dec-15', label: '15 dic 2027', isoDate: '2027-12-15', termCount: 9 },
      { id: 'dec-20', label: '20 dic 2027', isoDate: '2027-12-20', termCount: 9 },
    ],
  });
});

test('rolls late-December Regalía planning into the following year', () => {
  const plan = buildSeasonalPortfolioPlan({
    kind: 'REGALIA',
    startDate: '2026-12-22',
    paymentFrequency: 'MONTHLY',
  });

  assert.equal(plan.targetYear, 2027);
  assert.deepEqual(
    plan.options.map(({ label, isoDate }) => ({ label, isoDate })),
    [
      { label: '5 dic 2027', isoDate: '2027-12-05' },
      { label: '15 dic 2027', isoDate: '2027-12-15' },
      { label: '20 dic 2027', isoDate: '2027-12-20' },
    ],
  );
  assert.equal(plan.defaultTargetIsoDate, '2027-12-05');
  assert.equal(plan.defaultTermCount, plan.options[0].termCount);
});

test('plans Sueldo 14 options across November and December with fortnightly terms', () => {
  const plan = buildSeasonalPortfolioPlan({
    kind: 'SUELDO_14',
    startDate: '2027-08-15',
    paymentFrequency: 'FORTNIGHTLY',
  });

  assert.equal(plan.targetYear, 2027);
  assert.deepEqual(plan.options, [
    { id: 'nov-15', label: '15 nov 2027', isoDate: '2027-11-15', termCount: 6 },
    { id: 'nov-30', label: '30 nov 2027', isoDate: '2027-11-30', termCount: 7 },
    { id: 'dec-5', label: '5 dic 2027', isoDate: '2027-12-05', termCount: 7 },
    { id: 'dec-15', label: '15 dic 2027', isoDate: '2027-12-15', termCount: 8 },
  ]);
  assert.equal(plan.defaultTargetIsoDate, '2027-12-05');
  assert.equal(plan.defaultTermCount, 7);
  assert.ok(plan.options.every(({ termCount }) => termCount >= 1));
});

test('omits elapsed Sueldo 14 targets while retaining future dates in the target year', () => {
  const plan = buildSeasonalPortfolioPlan({
    kind: 'SUELDO_14',
    startDate: '2027-11-20',
    paymentFrequency: 'MONTHLY',
  });

  assert.equal(plan.targetYear, 2027);
  assert.deepEqual(
    plan.options.map(({ id, isoDate }) => ({ id, isoDate })),
    [
      { id: 'nov-30', isoDate: '2027-11-30' },
      { id: 'dec-5', isoDate: '2027-12-05' },
      { id: 'dec-15', isoDate: '2027-12-15' },
    ],
  );
  assert.equal(plan.defaultTargetIsoDate, '2027-12-05');
  assert.equal(plan.defaultTermCount, 1);
});

test('alternates fortnightly dates by month halves from the first payment day', () => {
  assert.equal(getInstallmentIsoDate('2026-06-30', 1, 'FORTNIGHTLY'), '2026-06-30');
  assert.equal(getInstallmentIsoDate('2026-06-30', 2, 'FORTNIGHTLY'), '2026-07-15');
  assert.equal(getInstallmentIsoDate('2026-06-30', 3, 'FORTNIGHTLY'), '2026-07-30');
  assert.equal(getInstallmentIsoDate('2026-06-30', 4, 'FORTNIGHTLY'), '2026-08-15');
  assert.equal(getInstallmentIsoDate('2026-06-30', 5, 'FORTNIGHTLY'), '2026-08-30');
});

test('does not generate schedule rows for an empty normalized term', () => {
  const result = computeSchedule(25000, 12, normalizeLoanTerm('', 'weeks'));

  assert.equal(result.schedule.length, 0);
});

test('shows calculated loan actions only after calculating the loan', () => {
  assert.equal(shouldShowCalculatedLoanActions(false), false);
  assert.equal(shouldShowCalculatedLoanActions(true), true);
});

test('builds loan summary totals from the amortization totals', () => {
  assert.deepEqual(getLoanSummaryTotals(12000, 400), {
    interest: 400,
    total: 12400,
  });
});

const LOAN_PRODUCT_CANDIDATES: LoanProductCandidate[] = [
  {
    id: 'comercial',
    name: 'Préstamo Comercial',
    interestType: 'FIXED',
    minAmount: 10000,
    maxAmount: 5000000,
    maxTerm: 60,
  },
  {
    id: 'personal',
    name: 'Préstamo Personal',
    interestType: 'FIXED',
    minAmount: 1000,
    maxAmount: 500000,
    maxTerm: 48,
  },
  {
    id: 'diario',
    name: 'Préstamo Diario',
    interestType: 'REDUCING',
    minAmount: 500,
    maxAmount: 50000,
    maxTerm: 30,
  },
];

test('picks Préstamo Personal for RD$ 8,500 over Préstamo Comercial', () => {
  const match = resolveMatchingLoanProduct(LOAN_PRODUCT_CANDIDATES, 8500, 12, 'SIMPLE');

  assert.equal(match?.id, 'personal');
  assert.equal(match?.name, 'Préstamo Personal');
});

test('picks Préstamo Diario for RD$ 500', () => {
  const match = resolveMatchingLoanProduct(LOAN_PRODUCT_CANDIDATES, 500, 12);

  assert.equal(match?.id, 'diario');
});

test('picks Préstamo Comercial for RD$ 1,000,000', () => {
  const match = resolveMatchingLoanProduct(LOAN_PRODUCT_CANDIDATES, 1000000, 12, 'SIMPLE');

  assert.equal(match?.id, 'comercial');
});

test('prefers the aligned interest type among matching products', () => {
  const products: LoanProductCandidate[] = [
    { id: 'fijo', name: 'Fijo', interestType: 'FIXED', minAmount: 1000, maxAmount: 100000, maxTerm: 24 },
    {
      id: 'indefinido',
      name: 'Indefinido',
      interestType: 'INDEFINITE',
      minAmount: 1000,
      maxAmount: 100000,
      maxTerm: 24,
    },
  ];

  assert.equal(resolveMatchingLoanProduct(products, 5000, 12, 'INDEFINITE')?.id, 'indefinido');
  assert.equal(resolveMatchingLoanProduct(products, 5000, 12, 'SIMPLE')?.id, 'fijo');
});

test('falls back when no product satisfies all constraints', () => {
  assert.equal(resolveMatchingLoanProduct([], 8500, 12), null);

  const amountFallback = resolveMatchingLoanProduct(LOAN_PRODUCT_CANDIDATES, 8500, 999);
  assert.equal(amountFallback?.id, 'personal');

  const smallestMinFallback = resolveMatchingLoanProduct(LOAN_PRODUCT_CANDIDATES, 100, 12);
  assert.equal(smallestMinFallback?.id, 'diario');
});

test('translates "Principal is below minimum of 10000" into clear Spanish', () => {
  const message = formatCreateLoanError({
    response: { data: { message: 'Principal is below minimum of 10000' } },
  });

  assert.equal(message, 'El monto mínimo permitido es RD$ 10,000.');
  assert.equal(
    formatCreateLoanError({
      response: { data: { error: 'Term exceeds maximum of 24' } },
    }),
    'El plazo supera el máximo permitido de 24 cuotas.',
  );
  assert.equal(
    formatCreateLoanError({ response: { data: {} } }),
    'No se pudo guardar el préstamo. Verifica los datos e inténtalo de nuevo.',
  );
  assert.equal(
    formatCreateLoanError({
      response: { data: { message: 'Error inesperado del servidor' } },
    }),
    'Error inesperado del servidor',
  );
});

test('builds SIMPLE quick suggestions with term-based rates and amortized installments', () => {
  const suggestions = buildLoanQuickSuggestions({
    principal: 100000,
    amortizationType: 'SIMPLE',
    paymentFrequency: 'MONTHLY',
    recommendedRate: 10,
  });

  assert.deepEqual(
    suggestions.map(({ term, rate, installment, label }) => ({
      term,
      rate,
      installment,
      label,
    })),
    [
      { term: 6, rate: 11, installment: 27667, label: '6 meses · RD$ 27,667 · 11%' },
      { term: 12, rate: 10, installment: 18333, label: '12 meses · RD$ 18,333 · 10%' },
      { term: 18, rate: 9, installment: 14556, label: '18 meses · RD$ 14,556 · 9%' },
    ],
  );
  assert.ok(suggestions.every((item) => item.amortizationType === 'SIMPLE'));
});

test('builds INDEFINITE quick suggestions from deduplicated periodic interest rates', () => {
  const suggestions = buildLoanQuickSuggestions({
    principal: 50000,
    amortizationType: 'INDEFINITE',
    paymentFrequency: 'MONTHLY',
    recommendedRate: 7,
  });

  assert.deepEqual(
    suggestions.map(({ rate, term, installment, label }) => ({
      rate,
      term,
      installment,
      label,
    })),
    [
      { rate: 5, term: null, installment: 2500, label: '5% · RD$ 2,500/mes' },
      { rate: 7, term: null, installment: 3500, label: '7% · RD$ 3,500/mes' },
      { rate: 9, term: null, installment: 4500, label: '9% · RD$ 4,500/mes' },
    ],
  );

  const clamped = buildLoanQuickSuggestions({
    principal: 50000,
    amortizationType: 'INDEFINITE',
    paymentFrequency: 'FORTNIGHTLY',
    recommendedRate: 1,
  });
  assert.deepEqual(
    clamped.map(({ rate }) => rate),
    [4, 6],
  );
  assert.equal(clamped[0].label, '4% · RD$ 1,000/qna');
});

test('builds distinct exact-peso INDEFINITE suggestions for a small principal', () => {
  const suggestions = buildLoanQuickSuggestions({
    principal: 1000,
    amortizationType: 'INDEFINITE',
    paymentFrequency: 'MONTHLY',
    recommendedRate: 6,
  });

  assert.deepEqual(
    suggestions.map(({ rate, term, installment, label }) => ({
      rate,
      term,
      installment,
      label,
    })),
    [
      { rate: 4, term: null, installment: 40, label: '4% · RD$ 40/mes' },
      { rate: 6, term: null, installment: 60, label: '6% · RD$ 60/mes' },
      { rate: 8, term: null, installment: 80, label: '8% · RD$ 80/mes' },
    ],
  );
});

test('builds NO_INTEREST quick suggestions with frequency-based terms', () => {
  const suggestions = buildLoanQuickSuggestions({
    principal: 12000,
    amortizationType: 'NO_INTEREST',
    paymentFrequency: 'MONTHLY',
  });

  assert.deepEqual(
    suggestions.map(({ term, rate, installment, label }) => ({
      term,
      rate,
      installment,
      label,
    })),
    [
      { term: 3, rate: 0, installment: 4000, label: '3 meses · RD$ 4,000 · 0%' },
      { term: 6, rate: 0, installment: 2000, label: '6 meses · RD$ 2,000 · 0%' },
      { term: 12, rate: 0, installment: 1000, label: '12 meses · RD$ 1,000 · 0%' },
    ],
  );

  const weekly = buildLoanQuickSuggestions({
    principal: 16000,
    amortizationType: 'NO_INTEREST',
    paymentFrequency: 'WEEKLY',
  });
  assert.deepEqual(
    weekly.map(({ term, label }) => ({ term, label })),
    [
      { term: 4, label: '4 semanas · RD$ 4,000 · 0%' },
      { term: 8, label: '8 semanas · RD$ 2,000 · 0%' },
      { term: 16, label: '16 semanas · RD$ 1,000 · 0%' },
    ],
  );
});

test('builds exact-peso NO_INTEREST suggestions for a small principal', () => {
  const suggestions = buildLoanQuickSuggestions({
    principal: 1000,
    amortizationType: 'NO_INTEREST',
    paymentFrequency: 'MONTHLY',
  });

  assert.deepEqual(
    suggestions.map(({ term, rate, installment, label }) => ({
      term,
      rate,
      installment,
      label,
    })),
    [
      { term: 3, rate: 0, installment: 333, label: '3 meses · RD$ 333 · 0%' },
      { term: 6, rate: 0, installment: 167, label: '6 meses · RD$ 167 · 0%' },
      { term: 12, rate: 0, installment: 83, label: '12 meses · RD$ 83 · 0%' },
    ],
  );
});

test('keeps every SIMPLE quick suggestion at exact positive integer pesos', () => {
  const suggestions = buildLoanQuickSuggestions({
    principal: 1000,
    amortizationType: 'SIMPLE',
    paymentFrequency: 'MONTHLY',
    recommendedRate: 10,
  });

  assert.deepEqual(
    suggestions.map(({ term, rate, installment }) => ({ term, rate, installment })),
    [
      { term: 6, rate: 11, installment: 277 },
      { term: 12, rate: 10, installment: 183 },
      { term: 18, rate: 9, installment: 146 },
    ],
  );
});

test('returns no quick suggestions for non-positive principal', () => {
  for (const principal of [0, -100, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.deepEqual(
      buildLoanQuickSuggestions({
        principal,
        amortizationType: 'SIMPLE',
        paymentFrequency: 'MONTHLY',
      }),
      [],
    );
  }
});

test('steps monthly payment dates forward and backward with end-of-month clamping and year rollover', () => {
  assert.equal(getNextPaymentIsoDate('2026-06-15', 'MONTHLY'), '2026-07-15');
  assert.equal(getPreviousPaymentIsoDate('2026-07-15', 'MONTHLY'), '2026-06-15');
  assert.equal(getNextPaymentIsoDate('2026-01-31', 'MONTHLY'), '2026-02-28');
  assert.equal(getNextPaymentIsoDate('2024-01-31', 'MONTHLY'), '2024-02-29');
  assert.equal(getPreviousPaymentIsoDate('2026-03-31', 'MONTHLY'), '2026-02-28');
  assert.equal(getNextPaymentIsoDate('2026-12-23', 'MONTHLY'), '2027-01-23');
  assert.equal(getPreviousPaymentIsoDate('2027-01-23', 'MONTHLY'), '2026-12-23');
});

test('steps fortnightly payment dates across both halves of the month and February clamping', () => {
  assert.equal(getNextPaymentIsoDate('2026-08-05', 'FORTNIGHTLY'), '2026-08-20');
  assert.equal(getPreviousPaymentIsoDate('2026-08-20', 'FORTNIGHTLY'), '2026-08-05');
  assert.equal(getNextPaymentIsoDate('2026-08-15', 'FORTNIGHTLY'), '2026-08-30');
  assert.equal(getPreviousPaymentIsoDate('2026-08-30', 'FORTNIGHTLY'), '2026-08-15');
  assert.equal(getNextPaymentIsoDate('2026-08-20', 'FORTNIGHTLY'), '2026-09-05');
  assert.equal(getPreviousPaymentIsoDate('2026-09-05', 'FORTNIGHTLY'), '2026-08-20');
  assert.equal(getNextPaymentIsoDate('2026-02-15', 'FORTNIGHTLY'), '2026-02-28');
  assert.equal(getPreviousPaymentIsoDate('2026-03-15', 'FORTNIGHTLY'), '2026-02-28');
  assert.equal(getPreviousPaymentIsoDate('2027-01-10', 'FORTNIGHTLY'), '2026-12-25');
});

test('steps weekly payment dates forward and backward by 7 days including boundaries', () => {
  assert.equal(getNextPaymentIsoDate('2026-06-08', 'WEEKLY'), '2026-06-15');
  assert.equal(getPreviousPaymentIsoDate('2026-06-15', 'WEEKLY'), '2026-06-08');
  assert.equal(getNextPaymentIsoDate('2026-12-28', 'WEEKLY'), '2027-01-04');
  assert.equal(getPreviousPaymentIsoDate('2027-01-04', 'WEEKLY'), '2026-12-28');
});

test('returns invalid or empty date strings unchanged when stepping payment dates', () => {
  for (const frequency of ['MONTHLY', 'FORTNIGHTLY', 'WEEKLY'] as const) {
    assert.equal(getNextPaymentIsoDate('', frequency), '');
    assert.equal(getNextPaymentIsoDate('invalid-date', frequency), 'invalid-date');
    assert.equal(getPreviousPaymentIsoDate('', frequency), '');
    assert.equal(getPreviousPaymentIsoDate('2026-02-30', frequency), '2026-02-30');
  }
});
