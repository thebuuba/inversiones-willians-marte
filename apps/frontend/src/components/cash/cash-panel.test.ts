import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const files = [
  'cash-panel.tsx',
  'cash-bento.tsx',
  'cash-hero-card.tsx',
  'cash-movement-ledger.tsx',
  'cash-closing-summary.tsx',
  'cash-session-modal.tsx',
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

test('treasury fits desktop viewport with full-width scrollable ledger without duplicated closing rail', () => {
  const panel = sources['cash-panel.tsx'];
  const ledgerSource = sources['cash-movement-ledger.tsx'];
  assert.ok(panel.includes('xl:h-[calc(100dvh-76px)]'));
  assert.ok(panel.includes('xl:overflow-hidden'));
  const hero = panel.indexOf('<CashHeroCard');
  const ledger = panel.indexOf('<MovementLedger');
  assert.ok(hero >= 0 && hero < ledger);
  assert.doesNotMatch(panel, /CashChannelStrip|CashWeeklyFlow|CashAccountsBar|CashClosingSummary/);
  assert.doesNotMatch(panel, /Transferir entre cuentas|Nueva cuenta/);
  assert.ok(ledgerSource.includes('overflow-y-auto modal-scroll'));
  assert.ok(ledgerSource.includes('hidden shrink-0 gap-3 border-b border-border-soft bg-surface-subtle'));
  assert.ok(
    ledgerSource.indexOf('<span>Persona y concepto</span>') <
      ledgerSource.indexOf('ref={listScrollRef}'),
  );
  for (const file of files) {
    assert.doesNotMatch(sources[file], /xl:grid-cols-12|xl:col-span-(?:4|5|7|8)\b/);
  }
});

test('header renders Caja title, Spanish DatePickerInput, Acciones menu, and four ScaledMoney KPI cards with green inflows and red outflows', () => {
  const panel = sources['cash-panel.tsx'];
  const hero = sources['cash-hero-card.tsx'];
  assert.match(panel, />Caja<\/h1>/);
  assert.match(panel, /<DatePickerInput\b/);
  assert.match(panel, /Acciones/);
  assert.match(panel, /bg-action-primary/);
  assert.match(panel, /bg-rose-500/);
  assert.match(panel, /<ShortcutBadge keys=\{\['E'\]\} tone="onPrimary" \/>/);
  assert.match(panel, /<ShortcutBadge keys=\{\['S'\]\} tone="onPrimary" \/>/);
  assert.doesNotMatch(panel, /Sesión de caja del día/);
  for (const label of [
    'Saldo disponible en caja',
    'Apertura',
    'Entradas',
    'Salidas',
  ]) {
    assert.ok(hero.includes(label), `Missing hero content: ${label}`);
  }
  assert.doesNotMatch(hero, /Saldo inicial|Sin variación hoy|mov\./);
  assert.match(hero, /grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4/);
  assert.match(hero, /rounded-panel bg-card p-4 shadow-card/);
  assert.match(hero, /<ScaledMoney\b/);
  assert.match(hero, /bg-action-primary/);
  assert.match(hero, /bg-rose-500/);
  assert.match(hero, /valueClassName="text-state-success"/);
  assert.match(hero, /valueClassName="text-state-danger"/);
  assert.doesNotMatch(hero, /type="date"|Imprimir cierre|<h1\b/);
});

test('ledger has structured desktop columns, filters and two direct empty-state actions', () => {
  const ledger = sources['cash-movement-ledger.tsx'];
  assert.ok(ledger.includes('md:grid-cols-[128px_minmax(0,1.6fr)_minmax(150px,0.95fr)_128px_76px]'));
  assert.ok(ledger.includes('whitespace-nowrap text-xs font-semibold tabular-nums text-text-muted'));
  for (const label of ['Movimientos del día', 'Hora', 'Persona y concepto', 'Categoría y método', 'Monto', '+ Registrar entrada', '− Registrar salida']) {
    assert.ok(ledger.includes(label), `Missing ledger content: ${label}`);
  }
  for (const value of ['all', 'in', 'out', 'external']) {
    assert.ok(ledger.includes(`value: '${value}'`));
  }
  assert.match(ledger, /onChange=\{\(event\) => onSearchChange\(event\.target\.value\)\}/);
  assert.doesNotMatch(ledger, /Todas las categorías/);
  assert.doesNotMatch(ledger, /\{dateLabel\}/);
  assert.ok(ledger.indexOf('Buscar persona o concepto...') < ledger.indexOf('FILTER_TABS.map'));
  assert.match(ledger, /onClick=\{onNewIncome\}/);
  assert.match(ledger, /onClick=\{onNewExpense\}/);
  assert.match(ledger, /bg-action-primary/);
  assert.match(ledger, /bg-rose-500/);
  assert.match(ledger, /bg-action-primary text-action-foreground/);
  assert.match(ledger, /bg-rose-500 text-white/);
  assert.match(ledger, /!movement\.affectsBalance && 'opacity-60'/);
  assert.match(ledger, /<ShortcutBadge keys=\{\['E'\]\} tone="onPrimary" \/>/);
  assert.match(ledger, /<ShortcutBadge keys=\{\['S'\]\} tone="onPrimary" \/>/);
  assert.match(ledger, /formatOfficeTime\(movement\.movementDate\)/);
  assert.match(ledger, /por \{movement\.registeredBy\}/);
  assert.match(ledger, /<Tag label=\{movement\.category\}/);
  assert.match(ledger, /formatSignedDop\(movement\.amount/);
  assert.match(ledger, /await onDelete\(pendingDelete\)/);
  assert.match(ledger, /overflow-x-auto/);
});

test('closing focuses on the equation, automatic session status, and printing without manual Abrir caja', () => {
  const panel = sources['cash-panel.tsx'];
  const closing = sources['cash-closing-summary.tsx'];
  for (const label of ['Abierta', 'Cuadrada', 'En espera']) {
    assert.ok(panel.includes(label), `Missing panel session status: ${label}`);
  }
  assert.doesNotMatch(panel, /Abrir caja|Sin abrir/);
  assert.doesNotMatch(closing, /Abrir caja|Sin abrir/);
  for (const label of [
    'Resumen de cierre',
    'Abierta',
    'Cerrada',
    'En espera',
    'Apertura',
    '+ Entradas',
    '− Salidas',
    'Saldo final del día',
    'Imprimir cuadre',
  ]) {
    assert.ok(closing.includes(label), `Missing closing content: ${label}`);
  }
  assert.match(closing, /totals\.openingBalance \+ totals\.income - totals\.expense/);
  assert.doesNotMatch(closing, /Por método|summarizeCashByMethod/);
  assert.match(closing, /text-state-success/);
  assert.match(closing, /text-state-danger/);
  assert.match(closing, /onClick=\{onPrint\}/);
  assert.match(closing, /externalMovements\.length > 0/);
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
  assert.match(
    modal,
    /key=\{\s*editingMovement\s*\?\s*`edit-\$\{editingMovement\.sourceType\}-\$\{editingMovement\.id\}`\s*:\s*defaultType\s*\}/,
  );
  assert.match(modal, /\.\.\.initialValues, type: defaultType/);
  for (const pattern of [/type: 'in'/, /category: 'Otro'/, /formatCurrencyInput\(event\.target\.value\)/, /\[500, 1000, 2000, 5000\]/, /inputMode="decimal"/]) {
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
  assert.equal(panel.split('invalidateAfterCashMutation()').length - 1, 3);
  assert.match(panel, /if \(loading \|\| error \|\| !ledgerData\) return/);
  assert.match(panel, /buildCashClosingPrintDocument\(\{ \.\.\.ledger, date \}, companyName/);
  assert.match(panel, /printHtmlDocument\(\s*buildCashClosingPrintDocument/);
  assert.match(panel, /useShortcutAction\('print', handlePrint/);
  assert.doesNotMatch(panel, /window\.open\(/);
});

test('movement editing is wired through the ledger and modal', () => {
  const panel = sources['cash-panel.tsx'];
  const ledger = sources['cash-movement-ledger.tsx'];
  assert.match(panel, /updateCashMovement/);
  assert.match(panel, /editingMovement/);
  assert.match(panel, /onEdit=\{handleEditMovement\}/);
  assert.match(panel, /canEdit=\{canCreateMovement\}/);
  assert.match(panel, /editingMovement=\{editingMovement\}/);
  assert.match(ledger, /isCashMovementEditable/);
  assert.match(ledger, /Editar movimiento/);
  assert.match(ledger, /onEdit/);
  assert.match(ledger, /canEdit/);
});

test('treasury widgets expose loading and retry states instead of silent error zeroes', () => {
  for (const file of ['cash-hero-card.tsx', 'cash-movement-ledger.tsx', 'cash-closing-summary.tsx']) {
    assert.match(sources[file], /role="status"/);
    assert.match(sources[file], /role="alert"/);
    assert.match(sources[file], /Reintentar/);
  }
  assert.match(sources['cash-hero-card.tsx'], /error \? \(\s*'—'/);
});

test('ledger renders fixed footer actions after scroll container and formats times in 12-hour format', () => {
  const ledger = sources['cash-movement-ledger.tsx'];
  const scrollIndex = ledger.indexOf('ref={listScrollRef}');
  const footerIndex = ledger.indexOf('<footer className="flex shrink-0');
  const printIndex = ledger.indexOf('Imprimir cuadre');
  const closeIndex = ledger.indexOf('Editar cuadre');
  assert.ok(scrollIndex >= 0 && footerIndex > scrollIndex);
  assert.ok(printIndex > footerIndex);
  assert.ok(closeIndex > footerIndex);
  assert.ok(ledger.includes('Cuadrar'));
  assert.doesNotMatch(ledger, /Cerrar \/ Arqueo/);

  const sessionModal = sources['cash-session-modal.tsx'];
  assert.ok(sessionModal.includes('w-[min(94vw,720px)]'));
  assert.ok(sessionModal.includes('denomination >= 50'));
  assert.ok(sessionModal.includes('Conteo de billetes'));
  assert.doesNotMatch(sessionModal, /Conteo de billetes y monedas/);
  assert.ok(sessionModal.includes('toSentenceCase(formatOfficeDate(date))'));
  assert.ok(sessionModal.includes('grid-cols-[72px_auto_minmax(0,1fr)]'));
  assert.ok(sessionModal.includes('Imprimir arqueo'));
  assert.match(sessionModal, /buildCashClosingPrintDocument/);
  assert.doesNotMatch(sessionModal, /buildClosingTicketDocument/);
  assert.match(sources['cash-panel.tsx'], /ledger=\{\{ \.\.\.ledger, date \}\}/);
  assert.match(sources['cash-panel.tsx'], /companyName=\{companyName\}/);
  assert.ok(sessionModal.includes('Guardar cuadre'));
  assert.ok(sessionModal.includes("'Cuadrar'"));
  assert.doesNotMatch(sessionModal, /Cerrar caja e imprimir/);
  const handleCloseStart = sessionModal.indexOf('async function handleClose');
  const handleCloseEnd = sessionModal.indexOf('const isOpenMode');
  assert.ok(handleCloseStart >= 0 && handleCloseEnd > handleCloseStart);
  assert.doesNotMatch(sessionModal.slice(handleCloseStart, handleCloseEnd), /printHtmlDocument/);

  const utils = readFileSync(new URL('./cash-utils.ts', import.meta.url), 'utf-8');
  assert.match(utils, /hour12:\s*true/);
});

test('cash panel avoids stale keepPreviousData, unused accounts fetch, and duplicate post-mutation reloads', () => {
  const panel = sources['cash-panel.tsx'];
  assert.doesNotMatch(panel, /getCashAccounts/);
  assert.doesNotMatch(
    panel,
    /useClientCache\(\s*`cash:\$\{date\}`[\s\S]*?'No se pudo cargar el libro de caja\.',\s*true/,
  );
  assert.match(panel, /mutationErrorState\.date === date \? mutationErrorState\.message : ''/);
  assert.match(panel, /useShortcutAction\('cash-today'[\s\S]*?enabled: shortcutsEnabled/);
  assert.match(panel, /useShortcutAction\('cash-prev-day'[\s\S]*?enabled: shortcutsEnabled/);
  assert.match(panel, /useShortcutAction\('cash-next-day'[\s\S]*?enabled: shortcutsEnabled/);
  assert.match(panel, /const handleEditMovement = useCallback/);
  assert.match(panel, /const handleCloseMovementModal = useCallback/);
});

test('ledger tracks unfiltered totalCount for auto-scroll and aligns Cuadrada tolerance', () => {
  const ledger = sources['cash-movement-ledger.tsx'];
  assert.match(ledger, /const effectiveCount = totalCount \?\? orderedMovements\.length;/);
  assert.match(ledger, /prevScrollStateRef\.current = \{ date, count: effectiveCount \};/);
  assert.match(ledger, /deleting=\{deletingId === movement\.id\}/);
  assert.match(ledger, /const isBalanced = Math\.abs\(diff\) < 0\.005;/);
});

test('session modal preserves legacy denominations and checks printHtmlDocument result', () => {
  const sessionModal = sources['cash-session-modal.tsx'];
  assert.match(sessionModal, /const hasLegacyDenominations = Boolean/);
  assert.match(sessionModal, /Number\(key\) < 50 && Number\(quantity\) > 0/);
  assert.match(sessionModal, /if \(\s*!printHtmlDocument\(/);
  assert.match(sessionModal, /setManualTotal\(formatCurrencyInput\(String\(denominationTotal\)\)\)/);
});
