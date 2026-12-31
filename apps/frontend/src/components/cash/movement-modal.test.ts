import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { toSentenceCase } from './cash-utils';
import { isCashMovementEditable } from '@/lib/api/cash';

const source = readFileSync(new URL('./movement-modal.tsx', import.meta.url), 'utf8');

test('toSentenceCase capitalizes the first letter in Spanish without altering intentional uppercase', () => {
  assert.equal(toSentenceCase('yeison diaz'), 'Yeison diaz');
  assert.equal(toSentenceCase('compra de agua'), 'Compra de agua');
  assert.equal(toSentenceCase('álvaro pérez'), 'Álvaro pérez');
  assert.equal(toSentenceCase('  pago BHD'), '  Pago BHD');
  assert.equal(toSentenceCase(''), '');
  assert.match(source, /toSentenceCase\(event\.target\.value\)/);
});

test('manual movements keep a silent default category without category UI', () => {
  assert.match(source, /type: 'in'/);
  assert.match(source, /category: 'Otro'/);
  assert.doesNotMatch(source, /Categoría|Categorías de gasto|<datalist|CASH_EXPENSE_CATEGORIES|const categories|categoryInputRef|updateValue\('category'/);
  assert.match(source, /Dinero externo al negocio/);
  assert.match(source, /Descripción \(opcional\)/);
});

test('amount controls accept numeric input and preset increments', () => {
  assert.match(source, /formatCurrencyInput\(event\.target\.value\)/);
  assert.match(source, /\[500, 1000, 2000, 5000\]/);
  assert.match(source, /inputMode="decimal"/);
});

test('manual movements use a clean centered Polymet modal', () => {
  assert.doesNotMatch(source, /iwm-collection-hero-gradient/);
  assert.match(source, /flex items-center justify-between gap-4 border-b border-border-soft bg-card px-6 py-4/);
  assert.match(source, /fixed inset-0[^\n]*items-center justify-center/);
  assert.match(source, /bg-slate-950\/45 backdrop-blur-xs/);
  assert.match(source, /rounded-\[20px\] bg-card shadow-modal/);
  assert.match(source, /Nueva entrada/);
  assert.match(source, /Nueva salida/);
  assert.match(source, /Efectivo en oficina/);
});

test('office cash is resolved silently with a fixed cash method', () => {
  assert.doesNotMatch(source, /Cuenta \/ Banco|Método|<select/);
  assert.match(source, /method: 'Efectivo'/);
  assert.match(source, /accountId: resolvedDefaultAccountId/);
  assert.match(source, /account\.type === 'CASH' && account\.isDefault/);
  assert.match(source, /account\.type === 'CASH'\)\?\.id \?\?/);
  assert.match(source, /defaultType = 'in'/);
  assert.match(
    source,
    /key=\{\s*editingMovement\s*\?\s*`edit-\$\{editingMovement\.sourceType\}-\$\{editingMovement\.id\}`\s*:\s*defaultType\s*\}/,
  );
});

test('opening schedules person focus and cancels pending focus on unmount', () => {
  assert.match(source, /useEffect\(\(\) => \{[\s\S]*?window\.requestAnimationFrame\(\(\) => \{\s*personInputRef\.current\?\.focus\(\);\s*personInputRef\.current\?\.select\(\);/);
  assert.match(source, /window\.cancelAnimationFrame\(frame\)/);
  assert.match(source, /\}, \[isOpen\]\)/);
});

test('Enter advances person to amount and submits immediately from amount', () => {
  assert.match(
    source,
    /ref=\{personInputRef\}\s*onKeyDown=\{\(event\) => \{\s*if \(\s*event\.key === 'Enter' &&\s*!event\.metaKey &&\s*!event\.ctrlKey &&\s*!event\.nativeEvent\.isComposing\s*\) \{\s*event\.preventDefault\(\);\s*amountInputRef\.current\?\.focus\(\);\s*amountInputRef\.current\?\.select\(\);/,
  );
  assert.match(
    source,
    /ref=\{amountInputRef\}\s*onKeyDown=\{\(event\) => \{\s*if \(\s*event\.key === 'Enter' &&\s*!event\.metaKey &&\s*!event\.ctrlKey &&\s*!event\.nativeEvent\.isComposing\s*\) \{\s*event\.preventDefault\(\);\s*formRef\.current\?\.requestSubmit\(\);/,
  );
  assert.match(source, /ref=\{formRef\}/);
  assert.match(source, /keys=\{\['Enter'\]\} tone="onPrimary"/);
});

test('Alt+E and Alt+S (including macOS Option key codes) toggle direction while preserving values and allowing Shift capitals', () => {
  assert.match(source, /if \(!isOpen \|\| saving\) return/);
  assert.match(source, /window\.addEventListener\('keydown', handleDirectionShortcut\)/);
  assert.match(source, /window\.removeEventListener\('keydown', handleDirectionShortcut\)/);
  assert.match(source, /setValues\(\(current\) => \(\{ \.\.\.current, \[key\]: value \}\)\)/);
  const handler = source.match(/function handleDirectionShortcut\(event: KeyboardEvent\) \{([\s\S]*?)\n    \}/)?.[1];
  assert.ok(handler);
  const run = new Function('event', 'values', 'updateValue', handler);
  const values = { type: 'in', person: 'Carmen Reyes', amount: '1,000', category: 'Otro' };
  let prevented = 0;
  const press = (key: string, modifiers = {}) => run(
    { key, altKey: true, preventDefault: () => prevented++, ...modifiers },
    values,
    (key: keyof typeof values, value: string) => { values[key] = value; },
  );
  press('ß', { code: 'KeyS' });
  assert.equal(values.type, 'out');
  assert.equal(prevented, 1);
  press('Dead', { code: 'KeyE' });
  assert.equal(values.type, 'in');
  assert.equal(prevented, 2);
  press('s');
  assert.equal(values.type, 'out');
  press('e');
  assert.equal(values.type, 'in');
  assert.equal(prevented, 4);
  for (const modifiers of [
    { altKey: false, shiftKey: true, code: 'KeyS' },
    { ctrlKey: true, code: 'KeyS' },
    { metaKey: true, code: 'KeyS' },
    { altKey: false, code: 'KeyS' },
  ]) {
    press('S', modifiers);
    assert.equal(values.type, 'in');
  }
  assert.equal(prevented, 4);
  assert.equal(values.person, 'Carmen Reyes');
  assert.equal(values.amount, '1,000');
  assert.equal(values.category, 'Otro');
  assert.doesNotMatch(source, /<ShortcutBadge keys=\{\['Shift'/);
});

test('quick choices return focus to their field for the Enter flow', () => {
  assert.match(source, /updateValue\('amount', formatCurrencyInput\(String\(amountNumber \+ increment\)\)\);\s*amountInputRef\.current\?\.focus\(\);/);
});

test('income and expense controls use solid vibrant action green and rose', () => {
  for (const color of ['emerald', 'rose']) {
    assert.ok(source.includes(`border-${color}-500/45 bg-${color}-500/10`));
    assert.ok(source.includes(`bg-${color}-500/12 text-${color}-700 hover:bg-${color}-500/20 dark:text-${color}-300`));
  }
  for (const tone of ['md', 'sm']) {
    assert.ok(source.includes(`bg-action-primary text-action-foreground shadow-${tone} shadow-emerald-500/25`));
    assert.ok(source.includes(`bg-rose-500 text-white shadow-${tone} shadow-rose-500/25`));
  }
  assert.ok(source.includes('bg-action-primary text-action-foreground shadow-lg shadow-emerald-500/25 hover:bg-action-primary-hover'));
  assert.ok(source.includes('bg-rose-500 text-white shadow-lg shadow-rose-500/25 hover:bg-rose-600'));
  assert.match(source, /rounded-full \$\{income \? 'bg-action-primary text-action-foreground shadow-sm shadow-emerald-500\/25' : 'bg-rose-500 text-white shadow-sm shadow-rose-500\/25'\}/);
  assert.match(source, /text-rose-600 dark:text-rose-400/);
  assert.match(source, /border-transparent bg-surface-subtle hover:bg-surface-subtle\/80/);
  assert.match(source, /keys=\{\['Enter'\]\} tone="onPrimary"/);
});

const sessionSource = readFileSync(new URL('./cash-session-modal.tsx', import.meta.url), 'utf8');

test('session opening uses office cash and closing tickets omit account details', () => {
  assert.doesNotMatch(sessionSource, /Cuenta \/ Banco|<select|<span>Cuenta<\/span>/);
  assert.match(sessionSource, /account\.type === 'CASH' && account\.isDefault/);
  assert.match(sessionSource, /account\.type === 'CASH'\)\?\.id \?\?/);
  assert.match(sessionSource, /accountId: accountId \|\| undefined/);
});

test('cash modals avoid forbidden styles and imperative alerts', () => {
  for (const modalSource of [source, sessionSource]) {
    assert.doesNotMatch(modalSource, /#[\da-f]{3,8}\b/i);
    assert.doesNotMatch(modalSource, /bg-text-primary|bg-black|bg-surface-muted-ui|iwm-cash-card-gradient|\balert\s*\(/);
  }
});

test('movement modal supports editing manual and system movements', () => {
  assert.match(source, /editingMovement\?: CashLedgerMovement \| null;/);
  assert.match(source, /'Editar entrada'/);
  assert.match(source, /'Editar salida'/);
  assert.match(source, /'Editar movimiento'/);
  assert.match(source, /'Guardar cambios'/);
  assert.match(source, /'Guardando\.\.\.'/);
  assert.match(source, /category: editingMovement\?\.category \|\| values\.category/);
});

test('system movement edit mode shows read-only summary and toggles affectsBalance only', () => {
  assert.match(
    source,
    /const isSystemEdit = Boolean\(\s*editingMovement && editingMovement\.sourceType\.toUpperCase\(\) !== 'MANUAL',/,
  );
  assert.match(source, /Define si este movimiento cuenta en el cuadre de caja/);
  assert.match(source, /rounded-2xl bg-surface-subtle p-4/);
  assert.match(source, /formatDop\(editingMovement\.amount, \{ decimals: 2 \}\)/);
  assert.match(source, /Sí cuenta en el cuadre de caja\./);
  assert.match(source, /No suma ni resta en el cuadre de caja\./);
  assert.match(source, /if \(isSystemEdit\) return;/);
  assert.match(source, /if \(isSystemEdit && editingMovement\)/);
  assert.match(source, /affectsBalance: values\.affectsBalance/);
});

test('isCashMovementEditable allows only supported source types', () => {
  for (const sourceType of ['MANUAL', 'PAYMENT', 'INVESTOR_PAYMENT', 'INVESTMENT_CAPITAL', 'manual']) {
    assert.equal(isCashMovementEditable(sourceType), true);
  }
  for (const sourceType of ['LOAN', 'LOAN_CAPITAL', 'INVESTMENT', 'TRANSFER', '']) {
    assert.equal(isCashMovementEditable(sourceType), false);
  }
});

test('movement modal guards IME composition, disables close while saving, and preserves edited metadata', () => {
  assert.match(source, /if \(event\.isComposing\) return;/);
  assert.match(
    source,
    /aria-label="Cerrar"[\s\S]*?disabled=\{saving\}/,
  );
  assert.match(source, /accountId: editingMovement\?\.accountId \|\| resolvedDefaultAccountId/);
  assert.match(source, /method: editingMovement\?\.paymentMethod \|\| 'Efectivo'/);
  assert.match(source, /setSubmitted\(true\);\s*setSubmitError\(''\);\s*if \(saving\) return;/);
});
