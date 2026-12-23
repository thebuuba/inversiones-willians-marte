import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { formatKeyToken, formatShortcutLabel } from '../../lib/keyboard-shortcuts';

const read = (path: string) =>
  new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(new URL(path, import.meta.url)));

const modalSource = read('./keyboard-shortcuts-modal.tsx');
const providerSource = read('./keyboard-shortcuts-provider.tsx');
const searchSource = read('./global-search.tsx');
const appShellSource = read('./app-shell.tsx');

test('keyboard shortcuts modal and provider follow Polymet IWM tokens and clean Spanish UTF-8', () => {
  for (const [name, source] of [
    ['keyboard-shortcuts-modal.tsx', modalSource],
    ['keyboard-shortcuts-provider.tsx', providerSource],
  ] as const) {
    assert.doesNotMatch(
      source,
      /#[\da-f]{3,8}\b|\bbg-(?:black|text-primary|surface-muted-ui)\b|\b(?:alert|confirm|prompt)\s*\(|\uFFFD|Ã[\u0080-\u00bf]/i,
      `${name} must not contain raw hex colors, prohibited bg utilities, blocking dialogs, or encoding artifacts`,
    );
  }

  for (const token of [
    'rounded-[20px]',
    'rounded-2xl',
    'rounded-xl',
    'rounded-full',
    'bg-card',
    'bg-surface-subtle',
    'border-border-soft',
    'shadow-modal',
    'tabular-nums',
    'iwm-client-hero-gradient',
    'dark:ring-1 dark:ring-white/5',
  ]) {
    assert.ok(modalSource.includes(token), `Missing Polymet token in modal: ${token}`);
  }

  for (const copy of [
    'Atajos de teclado',
    'Buscar atajo…',
    'macOS / Escritorio',
    'Windows / Escritorio',
    'luego',
    'adminOnly',
  ]) {
    assert.ok(modalSource.includes(copy), `Missing modal feature/copy: ${copy}`);
  }

  assert.match(modalSource, /<dialog[\s\S]*aria-labelledby="keyboard-shortcuts-title"/);
  assert.match(modalSource, /isMacPlatform\(\)/);
  assert.match(providerSource, /fixed bottom-5 right-5 z-50 rounded-full|fixed bottom-5 right-5 z-50 flex[\s\S]*rounded-full/);
  assert.match(providerSource, /I Inicio · P Préstamos · C Clientes · J Caja · O Cobranza · V Inversionistas/);
});

test('OS-aware keycap formatting renders Mac and Windows labels accurately', () => {
  assert.equal(formatShortcutLabel(['Mod', 'K'], true), '⌘K');
  assert.equal(formatShortcutLabel(['Mod', 'K'], false), 'Ctrl+K');
  assert.equal(formatKeyToken('Mod', true), '⌘');
  assert.equal(formatKeyToken('Mod', false), 'Ctrl');
  assert.equal(formatKeyToken('Enter', true), '↵');
  assert.equal(formatKeyToken('Enter', false), 'Enter');
});

test('KeyboardShortcutsProvider wires global chords, function keys, receipt modal keys, and G navigation', () => {
  for (const snippet of [
    "useShortcutAction('open-shortcuts-help'",
    "useShortcutAction('toggle-sidebar'",
    "triggerShortcutHandler('submit')",
    "triggerShortcutHandler('print')",
    "triggerShortcutHandler('download-pdf')",
    "triggerShortcutHandler('search')",
    "triggerShortcutHandler('open-global-search')",
    "triggerShortcutHandler('new')",
    "triggerShortcutHandler('cash-in')",
    "triggerShortcutHandler('cash-out')",
    "triggerShortcutHandler('cash-today')",
    "triggerShortcutHandler('cash-prev-day')",
    "triggerShortcutHandler('cash-next-day')",
    'focusPageSearchInput()',
    'isEditableTarget(event.target)',
    'hasOpenModal()',
    'GO_TO_SHORTCUTS',
    "router.push('/prestamos/cobrar')",
    "router.push('/prestamos/nuevo')",
    "router.push('/caja')",
    "router.push('/clientes/nuevo')",
    "router.push('/inversionistas/pago')",
    '1800',
  ]) {
    assert.ok(providerSource.includes(snippet), `Missing provider behavior: ${snippet}`);
  }
});

test('GlobalSearch supports F3, OS-aware Ctrl/Cmd+K badge, quick actions, and keyboard navigation', () => {
  assert.match(searchSource, /useShortcutAction\('open-global-search'/);
  assert.match(searchSource, /isMacPlatform\(\)/);
  assert.match(searchSource, /mac \? '⌘K' : 'Ctrl\+K'/);
  assert.match(searchSource, /ArrowDown/);
  assert.match(searchSource, /ArrowUp/);
  assert.match(searchSource, /Escape/);
  for (const action of [
    'Cobrar préstamo',
    'Nuevo préstamo',
    'Caja del día',
    'Nuevo cliente',
    'Pago a inversionista',
    'Recibo manual',
    'Ver atajos de teclado',
  ]) {
    assert.ok(searchSource.includes(action), `Missing quick action in GlobalSearch: ${action}`);
  }
  for (const role of ["CLIENT: 'Cliente'", "LOAN: 'Préstamo'", "INVESTOR: 'Inversionista'", "BORROWER: 'Prestatario'"]) {
    assert.ok(searchSource.includes(role), `Missing role label: ${role}`);
  }
});

test('AppShell wires KeyboardShortcutsProvider and topbar shortcuts button without legacy ⌘J', () => {
  assert.match(
    appShellSource,
    /import \{ KeyboardShortcutsProvider \} from '@\/components\/layout\/keyboard-shortcuts-provider'/,
  );
  assert.match(appShellSource, /<KeyboardShortcutsProvider onToggleSidebar=\{toggleSidebarCollapsed\} \/>/);
  assert.match(appShellSource, /title="Atajos de teclado \(\?\)"/);
  assert.match(appShellSource, /aria-label="Atajos de teclado"/);
  assert.match(appShellSource, /triggerShortcutHandler\('open-shortcuts-help'\)/);
  assert.doesNotMatch(appShellSource, /⌘J|handleCollectShortcut|href="\/prestamos\/cobrar"/);
});
