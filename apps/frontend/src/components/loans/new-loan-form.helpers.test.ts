import assert from 'node:assert/strict';
import test from 'node:test';
import {
  type LoanCalculationFields,
  type LoanProductCandidate,
  buildLoanQuickSuggestions,
  canCalculateLoan,
  countRemainingInstallments,
  computeSchedule,
  formatCreateLoanError,
  getInstallmentIsoDate,
  getPeriodicInterestRate,
  normalizeLoanTerm,
  parseStrictNumber,
  getLoanSummaryTotals,
  resolveMatchingLoanProduct,
  shouldShowCalculatedLoanActions,
} from './new-loan-form.helpers.ts';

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

test('keeps every fixed amortization payment identical through the final installment', () => {
  const result = computeSchedule(100000, 3, 12, 'SIMPLE');

  assert.deepEqual(new Set(result.schedule.map((row) => row.payment)), new Set([11300]));
  assert.equal(
    result.schedule.reduce((sum, row) => sum + row.principal, 0),
    100000,
  );
  assert.equal(result.schedule.at(-1)?.balance, 0);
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
      { term: 6, rate: 11, installment: 27700, label: '6 meses · RD$ 27,700 · 11%' },
      { term: 12, rate: 10, installment: 18300, label: '12 meses · RD$ 18,300 · 10%' },
      { term: 18, rate: 9, installment: 14600, label: '18 meses · RD$ 14,600 · 9%' },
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
