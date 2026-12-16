import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const loanDetailSource = readFileSync(
  new URL('./loan-detail-page.tsx', import.meta.url),
  'utf8',
);

test('loan detail page follows Polymet Fintech tokens without hardcoded colors or alert()', () => {
  assert.doesNotMatch(loanDetailSource, /bg-text-primary/);
  assert.doesNotMatch(loanDetailSource, /bg-black/);
  assert.doesNotMatch(
    loanDetailSource,
    /#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})\b/i,
  );
  assert.doesNotMatch(loanDetailSource, /alert\(/);
});

test('loan detail page integrates inline receipt editing, portfolio assignment and receipt modals', () => {
  assert.match(loanDetailSource, /\bLoanPaymentReceiptModal\b/);
  assert.match(loanDetailSource, /\bEditPaymentReceiptModal\b/);
  assert.match(loanDetailSource, /\bLoanDisbursementReceiptModal\b/);
  assert.match(loanDetailSource, /\bupdateLoan\b/);
  assert.match(loanDetailSource, /\bgetPortfolios\b/);
});

test('loan detail page renders luminous hero, rounded panels, client profile link and clean UTF-8', () => {
  assert.match(loanDetailSource, /iwm-client-hero-gradient/);
  assert.match(loanDetailSource, /rounded-panel/);
  assert.match(loanDetailSource, /\/clientes\/\$\{loan\.clientId\}/);
  assert.doesNotMatch(
    loanDetailSource,
    /\uFFFD|\u00C3[\u00A1\u00A9\u00AD\u00B3\u00BA\u00B1]|\u00E2\u20AC/,
  );
});

test('loan detail page renders a colorful installment strip with paid, overdue and upcoming states', () => {
  assert.match(loanDetailSource, /Progreso de cuotas/);
  assert.match(loanDetailSource, /bg-emerald-500/);
  assert.match(loanDetailSource, /bg-rose-500/);
  assert.match(loanDetailSource, /border-amber-400/);
});
