import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('./portfolios-page.tsx', import.meta.url), 'utf8');

test('shows a newly created portfolio without navigating or keeping the stale list cache', () => {
  assert.match(source, /setCreatedPortfolios/);
  assert.match(source, /invalidateAfterPortfolioMutation\(/);
  assert.doesNotMatch(source, /router\.push\(`\/carteras\/\$\{portfolio\.id\}`\)/);
});

test('requires confirmation and refreshes the list after deleting a portfolio', () => {
  const start = source.indexOf('async function handleDelete');
  const handler = source.slice(start, source.indexOf('\n  return (', start));

  assert.doesNotMatch(source, /window\.confirm/);
  assert.match(source, /open=\{Boolean\(pendingDelete\)\}/);
  assert.match(source, /<Dialog.Title[^>]*>Eliminar cartera<\/Dialog.Title>/);
  assert.match(source, /setPendingDelete\(portfolio\)/);
  assert.match(source, /if \(pendingDelete\) void handleDelete\(pendingDelete\)/);
  assert.match(source, /await deletePortfolio\(portfolio\.id\)/);
  assert.match(source, /can\('portfolios\.delete'\)/);
  assert.match(source, /setDeletedPortfolioIds/);
  assert.ok(
    handler.indexOf('setDeletedPortfolioIds') <
      handler.indexOf('await deletePortfolio(portfolio.id)'),
  );
  assert.match(source, /restored\.delete\(portfolio\.id\)/);
});

test('animates portfolio insertion, removal, and grid reordering', () => {
  assert.match(source, /<AnimatePresence initial=\{false\} mode="popLayout">/);
  assert.match(source, /<motion\.article/);
  assert.match(source, /layout="position"/);
  assert.match(source, /forwardRef<HTMLElement, PortfolioCardProps>/);
  assert.match(source, /delay: Math\.min\(index \* 0\.045, 0\.2\)/);
  assert.match(source, /<MotionConfig reducedMotion="user">/);
});

test('configures default payment method on creation and displays non-cash badges on cards', () => {
  assert.match(source, /OFFICE_PAYMENT_METHODS/);
  assert.match(source, /inferDefaultPaymentMethodForPortfolio/);
  assert.match(source, /Método de cobro por defecto/);
  assert.match(source, /defaultMethod !== 'Efectivo'/);
  assert.match(source, /setMethodTouched\(true\)/);
  assert.match(source, /if \(!methodTouched\)/);
  assert.match(source, /defaultPaymentMethod,/);
});


test('directory uses open header, static pastel metrics and the approved action primitive', () => {
  assert.doesNotMatch(source, /iwm-client-hero-gradient/);
  assert.match(source, /aria-label="Resumen de carteras"/);
  const summary = source.slice(source.indexOf('<section aria-label="Resumen de carteras"'), source.indexOf('{error ?'));
  assert.doesNotMatch(summary, /<Link|<button|hover:-translate/);
  for (const label of ['Saldo en carteras', 'Capital colocado', 'Préstamos en cartera', 'Fecha fija · Sin mora']) {
    assert.ok(summary.includes(label));
  }
  assert.match(source, /actionMotionClass/);
  assert.match(source, /roundActionTones.delete/);
  assert.match(source, /bg-action-primary/);
  assert.match(source, /onMouseEnter=\{\(\) => prefetchPortfolioDetail\(portfolio.id\)\}/);
});

test('creation retains concrete identity colors and exposes selected templates without changing inferred policy', () => {
  assert.match(source, /aria-pressed=\{selectedTemplate === key\}/);
  assert.match(source, /setSelectedTemplate\(template\)/);
  assert.match(source, /setSelectedTemplate\(null\)/);
  assert.match(source, /checked=\{noLateFee \|\| automaticPolicy\}/);
  assert.match(source, /disabled=\{saving \|\| automaticPolicy\}/);
  assert.match(source, /name: name.trim\(\),\s*description: savedDescription \|\| undefined,\s*color,\s*defaultPaymentMethod,/);
  assert.match(source, /style=\{\{ backgroundColor: option \}\}/);
  assert.match(source, /enabled: canManagePortfolios && !createOpen && !pendingDelete && !deletingId/);
});


test('creation dialog keeps header and submit actions fixed while only fields scroll', () => {
  const start = source.indexOf('<Dialog.Content');
  const dialog = source.slice(start, source.indexOf('</Dialog.Content>', start));
  assert.match(dialog, /flex max-h-\[90dvh\][^"]*flex-col overflow-hidden/);
  assert.match(dialog, /flex shrink-0 items-start/);
  assert.match(dialog, /min-h-0 flex-1 space-y-5 overflow-y-auto/);
  assert.match(dialog, /data-portfolio-create-footer/);
  assert.match(dialog, /flex shrink-0 flex-wrap items-center justify-end/);
  assert.match(dialog, /nameInputRef.current\?\.focus\(\{ preventScroll: true \}\)/);
  assert.ok(dialog.indexOf('data-portfolio-create-body') < dialog.indexOf('data-portfolio-create-footer'));
  assert.ok(dialog.indexOf('data-portfolio-create-footer') < dialog.indexOf('Crear cartera'));
});
