import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  LoanHistoricalSection,
  LoanLateFeeSection,
  type LoanHistoricalSectionProps,
  type LoanLateFeeSectionProps,
} from './loan-optional-sections';

const source = readFileSync(new URL('./loan-optional-sections.tsx', import.meta.url), 'utf8');
const noop = () => {};
const lateFeeProps: LoanLateFeeSectionProps = {
  portfolioReady: true,
  noLateFeePortfolio: false,
  lateFeeEnabled: true,
  onLateFeeEnabledChange: noop,
  lateFeeMode: 'PER_INSTALLMENT',
  onLateFeeModeChange: noop,
  lateFeeCalculation: 'PERCENTAGE',
  onLateFeeCalculationChange: noop,
  lateFeeValue: '5',
  onLateFeeValueChange: noop,
  lateFeeGraceDays: '5',
  onLateFeeGraceDaysChange: noop,
};
const historicalProps: LoanHistoricalSectionProps = {
  historicalLoan: true,
  onHistoricalLoanChange: noop,
  loanStartDate: '2026-01-15',
  onLoanStartDateChange: noop,
  paidInstallments: '3',
  onPaidInstallmentsChange: noop,
  maxInstallments: 12,
  paidPrincipal: 12000,
  paidInterest: 1500,
  paidLateFee: '1200.50',
  onPaidLateFeeChange: noop,
};

test('exports both client sections and their public props contracts', () => {
  assert.match(source, /^['"]use client['"]/);
  for (const name of ['LoanLateFeeSection', 'LoanHistoricalSection']) {
    assert.match(source, new RegExp(`export function ${name}\\b`));
    assert.match(source, new RegExp(`export interface ${name}Props\\b`));
  }
  assert.equal(typeof LoanLateFeeSection, 'function');
  assert.equal(typeof LoanHistoricalSection, 'function');
});

test('uses the Polymet controls, card surface, animation and shared formatters', () => {
  for (const name of ['PolymetPillGroup', 'ChevronDown', 'AnimatePresence', 'motion.div', 'DatePickerInput']) {
    assert.ok(source.includes(`<${name}`), `${name} must be rendered`);
  }
  assert.match(source, /role=['"]switch['"]/);
  assert.match(source, /aria-checked=/);
  assert.match(source, /aria-expanded=/);
  assert.match(source, /rounded-2xl border border-border-soft bg-card shadow-xs/);
  assert.match(source, /formatDop\(/);
  assert.match(source, /polymetInputClass/);
});

test('excludes legacy controls, hardcoded colors and broken Spanish encoding', () => {
  assert.doesNotMatch(source, /<\s*\/?\s*(?:details|summary)\b/i);
  assert.doesNotMatch(source, /type\s*=\s*['"]checkbox['"]/i);
  assert.doesNotMatch(source, /\u2304/);
  assert.doesNotMatch(source, /#[\da-f]{3,8}\b/i);
  assert.doesNotMatch(source, /\bbg-(?:black|text-primary)\b/);
  assert.doesNotMatch(source, /\balert\s*\(/);
  assert.doesNotMatch(source, /\uFFFD|\u00C3[\u0080-\u00BF]|\u00C2[\u0080-\u00BF]|\u00E2\u20AC/);
  assert.match(source, /Mora automática/);
  assert.match(source, /Préstamo histórico/);
  assert.match(source, /Interés pagado/);
});

test('active late fees expose live summaries, pill groups and numeric fields', () => {
  const markup = renderToStaticMarkup(createElement(LoanLateFeeSection, lateFeeProps));
  assert.match(markup, /5% por cuota · tras 5 días/);
  assert.match(markup, /role="switch" aria-checked="true"/);
  assert.match(markup, /role="group" aria-label="Modalidad"/);
  assert.match(markup, /Porcentaje de mora/);
  const daily = renderToStaticMarkup(createElement(LoanLateFeeSection, {
    ...lateFeeProps,
    lateFeeMode: 'DAILY',
    lateFeeCalculation: 'AMOUNT',
    lateFeeValue: '200',
    lateFeeGraceDays: '3',
  }));
  assert.match(daily, /RD\$ 200 diaria · tras 3 días/);
  assert.match(daily, /Monto de mora/);
});

test('loading and disabled late fees keep their fields closed', () => {
  const loading = renderToStaticMarkup(createElement(LoanLateFeeSection, {
    ...lateFeeProps, portfolioReady: false,
  }));
  assert.match(loading, /Cargando política de la cartera…/);
  assert.match(loading, /role="switch"[^>]*disabled=""/);
  assert.doesNotMatch(loading, /<input\b/);
  const disabled = renderToStaticMarkup(createElement(LoanLateFeeSection, {
    ...lateFeeProps, lateFeeEnabled: false,
  }));
  assert.match(disabled, /Desactivada/);
  assert.match(disabled, /aria-checked="false"/);
  assert.doesNotMatch(disabled, /<input\b/);
});

test('no-late-fee policy replaces the switch and always exposes its status', () => {
  for (const message of [undefined, 'Política de cartera aplicada']) {
    const markup = renderToStaticMarkup(createElement(LoanLateFeeSection, {
      ...lateFeeProps, noLateFeePortfolio: true, noLateFeeMessage: message,
    }));
    assert.match(markup, /Fecha fija · Sin mora/);
    assert.match(markup, /role="status"/);
    assert.ok(markup.includes(message ?? 'mora desactivada automáticamente para esta cartera'));
    assert.doesNotMatch(markup, /role="switch"|<input\b/);
  }
});

test('historical loans show date, bounds, formatted amounts and validation errors', () => {
  const markup = renderToStaticMarkup(createElement(LoanHistoricalSection, {
    ...historicalProps,
    loanStartDateError: 'Revisa la fecha de entrega',
    paidInstallmentsError: 'Revisa las cuotas cobradas',
  }));
  assert.match(markup, /3 cuotas cobradas · desde 2026-01-15/);
  assert.match(markup, /aria-haspopup="dialog"/);
  assert.match(markup, /type="number" min="0" max="12" step="1"/);
  assert.match(markup, /aria-invalid="true"/);
  assert.match(markup, /Revisa la fecha de entrega/);
  assert.match(markup, /Revisa las cuotas cobradas/);
  assert.match(markup, /value="1,200.50"/);
  assert.match(markup, /RD\$ 12,000.00/);
  assert.match(markup, /RD\$ 1,500.00/);
});

test('historical off and incomplete states have clear summaries', () => {
  const disabled = renderToStaticMarkup(createElement(LoanHistoricalSection, {
    ...historicalProps, historicalLoan: false,
  }));
  assert.match(disabled, /Registra fecha real y cuotas ya cobradas/);
  assert.match(disabled, /aria-checked="false"/);
  assert.doesNotMatch(disabled, /<input\b|Capital pagado/);
  const incomplete = renderToStaticMarkup(createElement(LoanHistoricalSection, {
    ...historicalProps, loanStartDate: '', paidInstallments: '',
  }));
  assert.match(incomplete, /Activo · registra fecha y cuotas/);
});
