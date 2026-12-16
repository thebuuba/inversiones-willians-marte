import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('./new-loan-page.tsx', import.meta.url), 'utf8');

test('loan creation resolves a product for the amount, term and amortization', () => {
  assert.match(source, /useState<LoanProductItem\[\]>\(\[\]\)/);
  assert.match(source, /setProducts\(data\)/);
  assert.match(source, /resolveMatchingLoanProduct\(\s*products,\s*parseNumber\(amount\) \|\| 0,/);
  assert.match(source, /productId: resolvedProduct\.id/);
  assert.doesNotMatch(source, /setSelectedProduct\(data\[0\]\)/);
});

test('loan creation exposes backend validation messages', () => {
  assert.match(source, /catch \(error\)\s*\{\s*setSaveError\(formatCreateLoanError\(error\)\)/);
  assert.match(source, /role="alert"/);
});

test('portfolio selection preserves the route parameter and enforces the no-late-fee policy', () => {
  assert.match(source, /useState<string \| null>\(\s*\(\) =>\s*searchParams\.get\('portfolioId'\)/);
  assert.match(source, /useState<PortfolioItem \| null>\(null\)/);
  assert.match(source, /setSelectedPortfolio\(portfolio \?\? null\)/);
  assert.match(source, /isNoLateFeePortfolio\(selectedPortfolio\)/);
  assert.match(
    source,
    /lateFeeEnabled: isNoLateFeePortfolio\(selectedPortfolio\) \? false : lateFeeEnabled/,
  );
  assert.match(source, /Fecha fija · Sin mora/);
  assert.match(source, /mora desactivada automáticamente para esta cartera/);
});

test('saving refreshes both the portfolio directory and detail caches', () => {
  assert.match(source, /invalidateCache\('portfolios:with-loans'\)/);
  assert.match(source, /invalidateCachePrefix\('portfolio:'\)/);
});

test('preview uses a luminous gradient with explicitly white money and summary text', () => {
  const preview = source.match(
    /<section\s+className="iwm-client-hero-gradient[\s\S]*?<\/section>/,
  )?.[0];
  assert.ok(preview, 'The luminous preview card must exist');
  assert.match(preview, /<ScaledMoney/);
  assert.match(preview, /text-3xl font-extrabold tracking-tight text-white/);
  assert.match(preview, /prefixClassName="text-white\/75"/);
  assert.match(preview, /font-bold text-white tabular-nums/);
  assert.doesNotMatch(preview, /text-text-primary|text-text-secondary|divide-black/);
});

test('form keeps Polymet pills, replacement actions, financial intelligence and receipt flow', () => {
  assert.match(source, /<PolymetPillGroup/);
  assert.match(source, /xl:grid-cols-\[minmax\(0,1fr\)_360px\]/);
  assert.match(source, /<ReplacementOptions/);
  assert.match(source, /<LoanIntelligenceCard/);
  assert.match(source, /<LoanDisbursementReceiptModal/);
  assert.match(source, /Ver calendario de cuotas/);
});

test('loan form avoids black buttons, hardcoded CSS colors, alert() and broken UTF-8', () => {
  assert.doesNotMatch(source, /bg-text-primary|bg-black/);
  assert.doesNotMatch(source, /#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})\b/i);
  assert.doesNotMatch(source, /\balert\s*\(/);
  assert.doesNotMatch(source, /\uFFFD|\u00C3[\u0080-\u00BF]|\u00C2[\u0080-\u00BF]|\u00E2\u20AC/);
  assert.match(source, /Crear préstamo/);
  assert.match(source, /Descripción \/ propósito/);
});
