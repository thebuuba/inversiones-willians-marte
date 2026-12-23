import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const files = [
  'cash-panel.tsx',
  'cash-bento.tsx',
  'cash-hero-card.tsx',
  'cash-movement-ledger.tsx',
  'cash-closing-summary.tsx',
  'movement-modal.tsx',
] as const;

const sources = Object.fromEntries(
  files.map((file) => {
    const bytes = readFileSync(new URL(`./${file}`, import.meta.url));
    return [file, new TextDecoder('utf-8', { fatal: true }).decode(bytes)];
  }),
);

for (const file of files) {
  test(`${file}: uses Luminous Polymet tokens and clean UTF-8`, () => {
    const source = sources[file];
    assert.doesNotMatch(source, /\bbg-(?:text-primary|black|surface-muted-ui)\b/);
    assert.doesNotMatch(source, /\biwm-cash-card-gradient\b/);
    assert.doesNotMatch(source, /#[\da-f]{3,8}\b/i);
    assert.doesNotMatch(source, /\balert\s*\(/);
    assert.doesNotMatch(source, /\uFFFD|\u00C3[\u0080-\u00BF]|\u00C2[\u0080-\u00BF]|\u00E2\u20AC/);
  });
}

test('treasury uses header KPIs with a ledger and compact sticky closing rail without channel strip or weekly pulse', () => {
  const panel = sources['cash-panel.tsx'];
  assert.ok(panel.includes('min-h-screen w-full space-y-5 bg-page px-4 pb-10 pt-2 font-sans text-text-primary sm:px-6 xl:px-8'));
  const hero = panel.indexOf('<CashHeroCard');
  const ledger = panel.indexOf('<MovementLedger');
  const closing = panel.indexOf('<CashClosingSummary');
  assert.ok(hero >= 0 && hero < ledger && ledger < closing);
  assert.doesNotMatch(panel, /CashChannelStrip|CashWeeklyFlow/);
  assert.ok(panel.includes('xl:grid-cols-[minmax(0,1fr)_320px]'));
  for (const file of files) {
    assert.doesNotMatch(sources[file], /xl:grid-cols-12|xl:col-span-(?:4|5|7|8)\b/);
  }
});

test('hero renders four separated KPI cards cleanly at the top while date navigation and actions live in the ledger', () => {
  const hero = sources['cash-hero-card.tsx'];
  const ledger = sources['cash-movement-ledger.tsx'];
  assert.match(hero, />Caja<\/h1>/);
  for (const label of [
    'Saldo disponible en caja',
    'Apertura',
    'Saldo inicial',
    'Entradas',
    'Salidas',
    'Sin variación hoy',
  ]) {
    assert.ok(hero.includes(label), `Missing hero content: ${label}`);
  }
  assert.match(hero, /grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4/);
  assert.match(hero, /rounded-panel bg-card p-4 shadow-card/);
  assert.doesNotMatch(hero, /type="date"|Imprimir cierre/);
  for (const handler of ['onNewIncome', 'onNewExpense', 'onPreviousDate', 'onNextDate', 'onToday']) {
    assert.ok(ledger.includes(`onClick={${handler}}`), `Missing ledger action: ${handler}`);
  }
  assert.match(ledger, /type="date"/);
  assert.equal([...ledger.matchAll(/<Calendar\b/g)].length, 1);
});

test('ledger has structured desktop columns, filters and two direct empty-state actions', () => {
  const ledger = sources['cash-movement-ledger.tsx'];
  assert.ok(ledger.includes('md:grid-cols-[96px_minmax(0,1.6fr)_minmax(150px,0.95fr)_128px_40px]'));
  for (const label of ['Movimientos del día', 'Hora', 'Persona y concepto', 'Categoría y método', 'Monto', '+ Registrar entrada', '− Registrar salida']) {
    assert.ok(ledger.includes(label), `Missing ledger content: ${label}`);
  }
  for (const value of ['all', 'in', 'out', 'external']) {
    assert.ok(ledger.includes(`value: '${value}'`));
  }
  assert.match(ledger, /onChange=\{\(event\) => onSearchChange\(event\.target\.value\)\}/);
  assert.match(ledger, /onChange=\{\(event\) => onCategoryChange\(event\.target\.value\)\}/);
  assert.match(ledger, /onClick=\{onNewIncome\}/);
  assert.match(ledger, /onClick=\{onNewExpense\}/);
  assert.match(ledger, /formatOfficeTime\(movement\.movementDate\)/);
  assert.match(ledger, /por \{movement\.registeredBy\}/);
  assert.match(ledger, /<Tag label=\{movement\.category\}/);
  assert.match(ledger, /formatSignedDop\(movement\.amount/);
  assert.match(ledger, /await onDelete\(pendingDelete\)/);
  assert.match(ledger, /overflow-x-auto/);
});

test('closing focuses on the equation and printing without repeating payment channels', () => {
  const closing = sources['cash-closing-summary.tsx'];
  for (const label of ['Resumen de cierre', 'Pre-cierre', 'Apertura', '+ Entradas', '− Salidas', 'Saldo final del día', 'Imprimir cuadre']) {
    assert.ok(closing.includes(label), `Missing closing content: ${label}`);
  }
  assert.match(closing, /totals\.openingBalance \+ totals\.income - totals\.expense/);
  assert.match(closing, /border border-primary\/15 bg-primary-soft\/70/);
  assert.match(closing, /onClick=\{onPrint\}/);
  assert.match(closing, /externalMovements\.length > 0/);
  assert.doesNotMatch(closing, /groupMovementsByMethod|METHOD_ICONS/);
});

test('dialogs remain centered and movement forms reset with the requested direction', () => {
  for (const file of ['cash-movement-ledger.tsx', 'movement-modal.tsx']) {
    assert.match(sources[file], /fixed inset-0 [^"]*items-center justify-center/);
    assert.match(sources[file], /bg-slate-950\/45 backdrop-blur-xs/);
    assert.match(sources[file], /rounded-\[20px\] [^"]*bg-card [^"]*shadow-modal/);
  }
  const modal = sources['movement-modal.tsx'];
  assert.match(modal, /defaultType\?: 'in' \| 'out'/);
  assert.match(modal, /defaultType = 'in'/);
  assert.match(modal, /if \(!props\.isOpen\) return null/);
  assert.match(modal, /key=\{defaultType\}/);
  assert.match(modal, /\.\.\.initialValues, type: defaultType/);
  for (const pattern of [/type: 'in'/, /category: 'Otro'/, /updateValue\('category'/, /formatCurrencyInput\(event\.target\.value\)/, /\[500, 1000, 2000, 5000\]/, /inputMode="decimal"/]) {
    assert.match(modal, pattern);
  }
  assert.match(sources['cash-panel.tsx'], /defaultType=\{defaultType\}/);
});

test('daily fetching, mutation invalidation, filtering and the print document stay wired', () => {
  const panel = sources['cash-panel.tsx'];
  assert.match(panel, /getCashLedger\(date\)/);
  assert.match(panel, /`cash:\$\{date\}`/);
  assert.match(panel, /filterCashMovements\(ledger\.movements, filter, search, category\)/);
  assert.match(panel, /await createManualCashMovement\(/);
  assert.match(panel, /buildManualCashMovementDate\(date\)/);
  assert.match(panel, /await deleteCashMovement\(movement\.id, movement\.sourceType\)/);
  assert.equal(panel.split('invalidateAfterCashMutation()').length - 1, 2);
  assert.match(panel, /if \(loading \|\| error \|\| !ledgerData\) return/);
  assert.match(panel, /buildCashClosingPrintDocument\(\{ \.\.\.ledger, date \}, companyName\)/);
  assert.match(panel, /printHtmlDocument\(buildCashClosingPrintDocument/);
  assert.match(panel, /useShortcutAction\('print', handlePrint/);
  assert.doesNotMatch(panel, /window\.open\(/);
});

test('treasury widgets expose loading and retry states instead of silent error zeroes', () => {
  for (const file of ['cash-hero-card.tsx', 'cash-movement-ledger.tsx', 'cash-closing-summary.tsx']) {
    assert.match(sources[file], /role="status"/);
    assert.match(sources[file], /role="alert"/);
    assert.match(sources[file], /Reintentar/);
  }
  assert.match(sources['cash-hero-card.tsx'], /error \? '—' : formatDop/);
});
