import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const files = [
  'cash-panel.tsx',
  'cash-bento.tsx',
  'cash-hero-card.tsx',
  'cash-channel-strip.tsx',
  'cash-weekly-flow.tsx',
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

test('treasury uses three vertical bands with a ledger and sticky 360px rail', () => {
  const panel = sources['cash-panel.tsx'];
  assert.ok(panel.includes('min-h-screen w-full space-y-5 bg-page px-4 pb-10 pt-2 font-sans text-text-primary sm:px-6 xl:px-8'));
  const hero = panel.indexOf('<CashHeroCard');
  const channels = panel.indexOf('<CashChannelStrip');
  const ledger = panel.indexOf('<MovementLedger');
  const rail = panel.indexOf('<aside');
  const weekly = panel.indexOf('<CashWeeklyFlow');
  const closing = panel.indexOf('<CashClosingSummary');
  assert.ok(hero >= 0 && hero < channels && channels < ledger && ledger < rail && rail < weekly && weekly < closing);
  assert.ok(panel.includes('xl:grid-cols-[minmax(0,1fr)_360px]'));
  assert.ok(panel.includes('xl:sticky xl:top-[84px]'));
  for (const file of files) {
    assert.doesNotMatch(sources[file], /xl:grid-cols-12|xl:col-span-(?:4|5|7|8)\b/);
  }
});

test('hero exposes date navigation and all three instant treasury actions', () => {
  const hero = sources['cash-hero-card.tsx'];
  assert.match(hero, /iwm-collection-hero-gradient relative overflow-hidden rounded-panel/);
  assert.match(hero, />Caja<\/h1>/);
  for (const label of ['Entrada', 'Salida', 'Imprimir cierre', 'Saldo disponible en caja', 'Sin variación hoy']) {
    assert.ok(hero.includes(label), `Missing hero content: ${label}`);
  }
  for (const handler of ['onNewIncome', 'onNewExpense', 'onPrint', 'onPreviousDate', 'onNextDate', 'onToday']) {
    assert.ok(hero.includes(`onClick={${handler}}`), `Missing hero action: ${handler}`);
  }
  assert.match(hero, /type="date"/);
  assert.equal([...hero.matchAll(/<Calendar\b/g)].length, 1);
  assert.match(hero, /relative flex items-center gap-1\.5 px-2/);
  assert.match(hero, /pointer-events-none size-3\.5 shrink-0 text-white\/85/);
  assert.match(hero, /w-\[88px\] cursor-pointer bg-transparent/);
  for (const indicatorStyle of ['absolute', 'inset-0', 'h-full', 'w-full', 'cursor-pointer', 'opacity-0']) {
    assert.ok(hero.includes(`[&::-webkit-calendar-picker-indicator]:${indicatorStyle}`));
  }
  assert.match(hero, /inline-flex items-center gap-0\.5 rounded-full bg-white\/15 p-1 ring-1 ring-white\/15/);
  assert.match(hero, /<Plus aria-hidden="true" className="size-3\.5 stroke-\[2\.5\]" \/>Entrada/);
  assert.match(hero, /<Minus aria-hidden="true" className="size-3\.5 stroke-\[2\.5\]" \/>Salida/);
  assert.equal([...hero.matchAll(/inline-flex h-9 items-center gap-1\.5 rounded-full/g)].length, 3);
  assert.match(hero, /rounded-panel p-5/);
  assert.match(hero, /relative mt-4 grid[^"\n]*pt-4/);
  assert.match(hero, /flex h-full min-w-0 flex-col justify-between/);
  assert.match(hero, /label="Apertura" subtitle="Saldo inicial"/);
  assert.match(hero, /formatOfficeDate\(date\)/);
  assert.match(hero, /text-4xl font-extrabold tracking-tight tabular-nums/);
  assert.match(hero, /rounded-2xl border border-white\/15 bg-white\/12/);
  assert.match(hero, /count=\{incomeCount\}/);
  assert.match(hero, /count=\{expenseCount\}/);
  assert.match(hero, /disabled=\{loading \|\| Boolean\(error\)\}/);
});

test('channel medallions separate business net flows from external totals', () => {
  const channels = sources['cash-channel-strip.tsx'];
  assert.match(channels, /groupMovementsByMethod\(movements\)/);
  assert.match(channels, /grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4/);
  assert.match(channels, /flex min-w-0 items-center gap-3 rounded-2xl[^'\n]*px-3\.5 py-2\.5/);
  assert.match(channels, /flex size-9 shrink-0 items-center justify-center rounded-full/);
  assert.match(channels, /min-w-0 flex-1/);
  assert.match(channels, /!loading && !error && <span[^>]*>\{count\} mov\./);
  assert.match(channels, /mt-0\.5 block truncate text-base font-extrabold tracking-tight tabular-nums/);
  assert.match(channels, /mt-1 h-5 w-24/);
  assert.match(channels, /mt-2 inline-flex flex-wrap items-center gap-1\.5 rounded-full bg-surface-subtle/);
  for (const label of ['Efectivo en gaveta', 'Transferencias', 'Tarjetas y cheques', 'Externos (sin cuadre)']) {
    assert.ok(channels.includes(label), `Missing channel: ${label}`);
  }
  assert.match(channels, /methods: \['Tarjeta', 'Cheque'\]/);
  assert.match(channels, /!movement\.affectsBalance/);
  assert.match(channels, /sum \+ row\.net/);
  assert.match(channels, /sum \+ movement\.amount/);
  assert.match(channels, /aria-pressed=\{filter === 'external'\}/);
  assert.match(channels, /onClick=\{onToggleExternal\}/);
  assert.match(channels, /ring-2 ring-primary/);
  assert.match(channels, /Neto del día/);
  assert.match(channels, /Sin método especificado/);
  assert.match(sources['cash-panel.tsx'], /current === 'external' \? 'all' : 'external'/);
});

test('ledger has structured desktop columns, filters and two direct empty-state actions', () => {
  const ledger = sources['cash-movement-ledger.tsx'];
  assert.ok(ledger.includes('md:grid-cols-[72px_minmax(0,1.4fr)_minmax(150px,0.9fr)_130px_44px]'));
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

test('weekly pulse puts keyboard-accessible day selection before its interactive chart', () => {
  const weekly = sources['cash-weekly-flow.tsx'];
  assert.match(weekly, /Pulso semanal/);
  assert.match(weekly, /Neto semanal/);
  assert.match(weekly, /mt-3 flex items-center justify-between gap-2 rounded-xl bg-primary-soft\/75 px-3 py-1\.5 text-xs/);
  assert.ok(weekly.indexOf('Neto semanal') < weekly.indexOf('aria-label="Días de la semana"'));
  assert.match(weekly, /<YAxis[\s\S]*?width=\{68\}/);
  assert.match(weekly, /margin=\{\{ top: 8, right: 4, bottom: 0, left: 2 \}\}/);
  assert.match(weekly, /`cash-week:\$\{weekStart\}`/);
  assert.ok(weekly.indexOf('aria-label="Días de la semana"') < weekly.indexOf('<BarChart'));
  assert.match(weekly, /rounded-2xl px-1 py-2/);
  assert.match(weekly, /onClick=\{\(\) => onSelectDate\(day\.date\)\}/);
  assert.match(weekly, /h-\[168px\]/);
  assert.match(weekly, /fill="var\(--color-primary\)"/);
  assert.match(weekly, /fill="var\(--color-chart-outflow\)"/);
  assert.equal([...weekly.matchAll(/if \(payload\?\.date\) onSelectDate\(payload\.date\)/g)].length, 2);
  assert.match(weekly, /<table className="sr-only">/);
  assert.match(weekly, /retry\(\)/);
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
  for (const prefix of ['cash:', 'cash-week:', 'dashboard-cash-']) {
    assert.equal(panel.split(`invalidateCachePrefix('${prefix}')`).length - 1, 2);
  }
  assert.match(panel, /if \(loading \|\| error \|\| !ledgerData\) return/);
  assert.match(panel, /buildCashClosingPrintDocument\(\{ \.\.\.ledger, date \}, companyName\)/);
  assert.match(panel, /printWindow\.print\(\)/);
  assert.match(panel, /printWindow\.close\(\)/);
});

test('treasury widgets expose loading and retry states instead of silent error zeroes', () => {
  for (const file of ['cash-hero-card.tsx', 'cash-channel-strip.tsx', 'cash-movement-ledger.tsx', 'cash-weekly-flow.tsx', 'cash-closing-summary.tsx']) {
    assert.match(sources[file], /role="status"/);
    assert.match(sources[file], /role="alert"/);
    assert.match(sources[file], /Reintentar/);
  }
  assert.match(sources['cash-hero-card.tsx'], /error \? '—' : formatDop/);
  assert.match(sources['cash-channel-strip.tsx'], /error \? '—' : formatDop/);
});
