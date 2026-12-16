import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCreateInvestmentPayload,
  getInitialQuickInvestmentRate,
} from './quick-new-investment.helpers.ts';

test('getInitialQuickInvestmentRate prefers the active investment rate', () => {
  const rate = getInitialQuickInvestmentRate([
    { status: 'CLOSED', rate: 5 },
    { status: 'ACTIVE', rate: 4 },
  ]);

  assert.equal(rate, '4');
});

test('getInitialQuickInvestmentRate falls back to a closed investment rate', () => {
  const rate = getInitialQuickInvestmentRate([
    { status: 'CLOSED', rate: 0 },
    { status: 'CLOSED', rate: 3.5 },
  ]);

  assert.equal(rate, '3.5');
});

test('getInitialQuickInvestmentRate defaults to 3 without usable rates', () => {
  assert.equal(getInitialQuickInvestmentRate(), '3');
  assert.equal(getInitialQuickInvestmentRate([]), '3');
  assert.equal(getInitialQuickInvestmentRate([{ status: 'ACTIVE', rate: 0 }]), '3');
});

test('buildCreateInvestmentPayload parses capital, rate and monthly payment', () => {
  const result = buildCreateInvestmentPayload({
    capitalInput: 'RD$ 250,000',
    rateInput: '3.5',
    startDate: '2026-01-15',
    term: '12m',
  });

  assert.deepEqual(result, {
    ok: true,
    payload: {
      capital: 250000,
      rate: 3.5,
      monthlyPayment: 8750,
      startDate: '2026-01-15',
      term: '12m',
    },
  });
});

test('buildCreateInvestmentPayload rejects an invalid capital', () => {
  const result = buildCreateInvestmentPayload({
    capitalInput: '0',
    rateInput: '3.5',
    startDate: '2026-01-15',
    term: '12m',
  });

  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.error, 'Ingresa un capital inicial válido mayor que cero.');
  }
});

test('buildCreateInvestmentPayload rejects an invalid rate', () => {
  for (const rateInput of ['0', '150']) {
    const result = buildCreateInvestmentPayload({
      capitalInput: '250000',
      rateInput,
      startDate: '2026-01-15',
      term: '12m',
    });

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.error, 'Ingresa una tasa mensual válida entre 0.01% y 100%.');
    }
  }
});

test('buildCreateInvestmentPayload rejects an empty start date', () => {
  const result = buildCreateInvestmentPayload({
    capitalInput: '250000',
    rateInput: '3.5',
    startDate: '   ',
    term: '12m',
  });

  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.error, 'Selecciona la fecha de inicio de la inversión.');
  }
});

test('buildCreateInvestmentPayload trims notes and defaults the term', () => {
  const result = buildCreateInvestmentPayload({
    capitalInput: '100000',
    rateInput: '2',
    startDate: '2026-02-01',
    term: '',
    notes: '  Renovación  ',
  });

  assert.deepEqual(result, {
    ok: true,
    payload: {
      capital: 100000,
      rate: 2,
      monthlyPayment: 2000,
      startDate: '2026-02-01',
      term: '12m',
      notes: 'Renovación',
    },
  });
});
