import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  LoanAmortizationCard,
  type LoanAmortizationCardProps,
  type LoanAmortizationRow,
} from './loan-amortization-card';

const source = readFileSync(new URL('./loan-amortization-card.tsx', import.meta.url), 'utf8');
const schedule: LoanAmortizationRow[] = [
  { number: 1, payment: 600.25, principal: 500, interest: 100.25, balance: 500 },
  { number: 2, payment: 600.25, principal: 500, interest: 100.25, balance: 0 },
];
const props: LoanAmortizationCardProps = {
  schedule,
  totalPayment: 1200.5,
  totalPrincipal: 1000,
  totalInterest: 200.5,
  term: 2,
  firstPaymentDate: '2027-01-16',
  paymentFrequency: 'MONTHLY',
  amortizationType: 'SIMPLE',
  paidInstallments: 1,
};
const render = (overrides: Partial<LoanAmortizationCardProps> = {}) =>
  renderToStaticMarkup(createElement(LoanAmortizationCard, { ...props, ...overrides }));

test('exports the client card and both public interfaces', () => {
  assert.match(source, /^'use client';/);
  assert.equal(typeof LoanAmortizationCard, 'function');
  for (const name of ['LoanAmortizationRow', 'LoanAmortizationCardProps']) {
    assert.match(source, new RegExp(`export interface ${name}\\b`));
  }
});

test('uses shared formatters, reduced motion, a spaced grid and sticky columns', () => {
  for (const name of ['CalendarDays', 'Check', 'formatShortDate', 'formatDop', 'getInstallmentIsoDate', 'useReducedMotion']) {
    assert.ok(source.includes(name), `${name} must be used`);
  }
  assert.match(source, /<motion\.section/);
  assert.match(source, /initial=\{reducedMotion \? false/);
  const markup = render();
  assert.match(markup, /sticky top-0 z-10/);
  assert.match(markup, /grid-cols-\[86px_minmax\(112px,1\.15fr\)_repeat\(4,minmax\(92px,1fr\)\)\] gap-3/);
  assert.match(markup, /max-h-\[380px\] overflow-y-auto/);
  assert.match(markup, /overflow-x-auto/);
  const metrics = markup.match(/<dl\b[\s\S]*?<\/dl>/)?.[0] ?? '';
  assert.equal((metrics.match(/<dt\b/g) ?? []).length, 3);
  assert.equal((metrics.match(/<dd\b/g) ?? []).length, 3);
  assert.equal((metrics.match(/rounded-2xl/g) ?? []).length, 3);
  for (const label of ['Capital', 'Intereses', 'Total a pagar']) assert.ok(metrics.includes(label));
});

test('excludes legacy styling, hardcoded colors, alerts and broken UTF-8', () => {
  assert.doesNotMatch(source, /-top-3|bg-surface-muted-ui|border-primary-border/);
  assert.doesNotMatch(source, /#[\da-f]{3,8}\b/i);
  assert.doesNotMatch(source, /\bbg-(?:black|text-primary)\b/);
  assert.doesNotMatch(source, /\balert\s*\(/);
  assert.doesNotMatch(source, /\uFFFD|\u00C3[\u0080-\u00BF]|\u00C2[\u0080-\u00BF]|\u00E2\u20AC/);
});

test('SIMPLE SSR formats Spanish dates, exact totals and the paid checkmark pill', () => {
  const markup = render();
  assert.match(markup, /Calendario de cuotas/);
  assert.match(markup, /Plan de cuotas · Mensual/);
  assert.match(markup, /16 ene, 2027/);
  assert.match(markup, /16 feb, 2027/);
  assert.doesNotMatch(markup, /2027-01-16|2027-02-16|NaN|undefined/);
  assert.match(markup, />2 cuotas</);
  assert.match(markup, />1 pagada</);
  assert.match(markup, /aria-label="1\/2, pagada"/);
  assert.equal((markup.match(/lucide-check/g) ?? []).length, 1);
  assert.equal((markup.match(/bg-emerald-500\/\[0\.05\]/g) ?? []).length, 1);
  const footer = markup.slice(markup.indexOf('data-summary='));
  for (const total of ['RD$ 200.50', 'RD$ 1,000.00', 'RD$ 1,200.50', 'RD$ 0.00']) {
    assert.ok(footer.includes(total), `${total} must appear in the summary`);
  }
});

test('INDEFINITE SSR keeps the final outstanding capital in the fixed summary', () => {
  const markup = render({
    amortizationType: 'INDEFINITE',
    schedule: schedule.map((row) => ({ ...row, principal: 0, payment: 100.25, balance: 1000 })),
    totalPrincipal: 0,
    totalPayment: 200.5,
    paidInstallments: 2,
  });
  assert.match(markup, /Interés por período · Mensual/);
  assert.match(markup, /16 ene, 2027/);
  assert.match(markup, />2 pagadas</);
  const footer = markup.slice(markup.indexOf('data-summary='));
  assert.match(footer, /RD\$ 200\.50/);
  assert.match(footer, /RD\$ 1,000\.00<\/span><\/div>/);
});

test('supports no-interest, fortnightly and weekly schedules without a paid badge', () => {
  const fortnightly = render({ amortizationType: 'NO_INTEREST', paymentFrequency: 'FORTNIGHTLY', paidInstallments: 0 });
  assert.match(fortnightly, /Sin interés · Quincenal/);
  assert.match(fortnightly, /1 feb, 2027/);
  assert.doesNotMatch(fortnightly, /pagadas?|lucide-check/);
  const weekly = render({ paymentFrequency: 'WEEKLY', term: 1, schedule: [schedule[0]], paidInstallments: 0 });
  assert.match(weekly, /Plan de cuotas · Semanal/);
  assert.match(weekly, />1 cuota</);
  assert.match(render({ paymentFrequency: 'WEEKLY' }), /23 ene, 2027/);
});

test('shows an explicit empty state and safely handles an empty indefinite schedule', () => {
  const markup = render({ schedule: [], amortizationType: 'INDEFINITE', paidInstallments: 0 });
  assert.match(markup, /No hay cuotas para mostrar/);
  assert.doesNotMatch(markup, /NaN|undefined/);
  assert.match(markup.slice(markup.indexOf('data-summary=')), /RD\$ 0\.00<\/span><\/div>/);
});
