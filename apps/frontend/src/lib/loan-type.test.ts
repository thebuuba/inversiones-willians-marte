import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatMonthlyInterestRate,
  getLoanFrequencyLabel,
  getLoanTypeLabel,
  getMonthlyInterestRate,
} from './loan-type.ts';

test('uses the three current loan type labels', () => {
  assert.equal(getLoanTypeLabel('INDEFINITE', 10), 'Indefinido');
  assert.equal(getLoanTypeLabel('REDUCING', 0), 'Sin intereses');
  assert.equal(getLoanTypeLabel('FIXED', 10), 'Tasa fija');
  assert.equal(getLoanTypeLabel('REDUCING', 10), 'Tasa fija');
  assert.equal(getLoanTypeLabel('INDEFINITE', 0), 'Indefinido');
  assert.equal(getLoanTypeLabel('FIXED', -1), 'Sin intereses');
});

test('returns the localized label for each supported payment frequency', () => {
  assert.equal(getLoanFrequencyLabel('DAILY'), 'Diario');
  assert.equal(getLoanFrequencyLabel('WEEKLY'), 'Semanal');
  assert.equal(getLoanFrequencyLabel('BIWEEKLY'), 'Quincenal');
  assert.equal(getLoanFrequencyLabel('FORTNIGHTLY'), 'Quincenal');
  assert.equal(getLoanFrequencyLabel('MONTHLY'), 'Mensual');
  assert.equal(getLoanFrequencyLabel('QUARTERLY'), 'Trimestral');
});

test('normalizes lowercase and surrounding whitespace', () => {
  assert.equal(getLoanFrequencyLabel(' monthly '), 'Mensual');
});

test('returns an em dash for missing or unsupported payment frequencies', () => {
  assert.equal(getLoanFrequencyLabel(''), '—');
  assert.equal(getLoanFrequencyLabel(null), '—');
  assert.equal(getLoanFrequencyLabel(undefined), '—');
  assert.equal(getLoanFrequencyLabel('UNKNOWN'), '—');
});

const rateCases: [number | string, string | null | undefined, number, string][] = [
  [102, 'MONTHLY', 8.5, '8.5%'],
  [120, 'MONTHLY', 10, '10%'],
  [18, 'MONTHLY', 1.5, '1.5%'],
  [78, 'WEEKLY', 6, '6%'],
  [65, 'BIWEEKLY', 5, '5%'],
  [65, 'FORTNIGHTLY', 5, '5%'],
  ['102', 'MONTHLY', 8.5, '8.5%'],
  ['78', 'WEEKLY', 6, '6%'],
  [102, 'DAILY', 8.5, '8.5%'],
  [102, 'QUARTERLY', 8.5, '8.5%'],
  [102, undefined, 8.5, '8.5%'],
  [102, null, 8.5, '8.5%'],
  [102, 'UNKNOWN', 8.5, '8.5%'],
  [100, 'MONTHLY', 8.33, '8.33%'],
  [100, 'WEEKLY', 7.69, '7.69%'],
  [0, 'MONTHLY', 0, '0%'],
  [-12, 'MONTHLY', 0, '0%'],
  ['-13', 'WEEKLY', 0, '0%'],
  ['invalid', 'MONTHLY', 0, '0%'],
  ['', 'MONTHLY', 0, '0%'],
  [NaN, 'MONTHLY', 0, '0%'],
  [Infinity, 'WEEKLY', 0, '0%'],
  [-Infinity, 'BIWEEKLY', 0, '0%'],
  ['Infinity', 'MONTHLY', 0, '0%'],
];

for (const [annualRate, frequency, monthlyRate, formatted] of rateCases) {
  test(`converts and formats ${String(annualRate)} at ${String(frequency)}`, () => {
    assert.equal(getMonthlyInterestRate(annualRate, frequency), monthlyRate);
    assert.equal(formatMonthlyInterestRate(annualRate, frequency), formatted);
  });
}
