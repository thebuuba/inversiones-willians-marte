import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  formatKeyToken,
  formatShortcutLabel,
  hasOpenModal,
  SHORTCUT_GROUPS,
} from '../../lib/keyboard-shortcuts';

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
    '1800',
  ]) {
    assert.ok(providerSource.includes(snippet), `Missing provider behavior: ${snippet}`);
  }
  assert.doesNotMatch(providerSource, /\/inversionistas\/pago/);
  assert.doesNotMatch(providerSource, /case\s+'F9':/);
});

test('Caja contextual shortcuts bind E to cash-in and S to cash-out', () => {
  assert.match(
    providerSource,
    /lower === 'e' && !event\.shiftKey\) \{\s*if \(triggerShortcutHandler\('cash-in'\)\) event\.preventDefault\(\);/,
  );
  assert.match(
    providerSource,
    /lower === 's' && !event\.shiftKey\) \{\s*if \(triggerShortcutHandler\('cash-out'\)\) event\.preventDefault\(\);/,
  );
  assert.doesNotMatch(providerSource, /lower === 'i' && !event\.shiftKey\)/);

  const cashGroup = SHORTCUT_GROUPS.find((group) => group.id === 'cash');
  assert.ok(cashGroup, 'Missing cash shortcut group');
  assert.ok(
    cashGroup.items.some(
      (item) => item.keys.length === 1 && item.keys[0] === 'E' && item.label === 'Registrar entrada de efectivo',
    ),
    'SHORTCUT_GROUPS must document E for Registrar entrada de efectivo',
  );
  assert.ok(
    cashGroup.items.some(
      (item) => item.keys.length === 1 && item.keys[0] === 'S' && item.label === 'Registrar salida de efectivo',
    ),
    'SHORTCUT_GROUPS must document S for Registrar salida de efectivo',
  );
});

test('hasOpenModal detects open Radix menus and listboxes', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const withDocument = (querySelector: (selector: string) => unknown) => {
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      writable: true,
      value: { querySelector },
    });
    try {
      return hasOpenModal();
    } finally {
      if (descriptor) Object.defineProperty(globalThis, 'document', descriptor);
      else delete (globalThis as { document?: unknown }).document;
    }
  };

  const queried: string[] = [];
  const hasMenu = withDocument((selector) => {
    queried.push(selector);
    return selector.includes('[role="menu"][data-state="open"]') ? {} : null;
  });
  assert.equal(hasMenu, true);
  assert.ok(queried.some((selector) => selector.includes('[role="menu"][data-state="open"]')));

  const hasListbox = withDocument((selector) =>
    selector.includes('[role="listbox"][data-state="open"]') ? {} : null,
  );
  assert.equal(hasListbox, true);
});

test('KeyboardShortcutsProvider blocks F4-F8 behind modals or editable fields and clears G mode', () => {
  assert.match(
    providerSource,
    /\(key === 'F4' \|\| key === 'F6' \|\| key === 'F7' \|\| key === 'F8'\) &&\s*\(hasOpenModal\(\) \|\| isEditableTarget\(event\.target\)\)/,
  );
  assert.match(
    providerSource,
    /isEditableTarget\(event\.target\) \|\|\s*hasOpenModal\(\) \|\|\s*event\.ctrlKey \|\|\s*event\.metaKey \|\|\s*event\.altKey\s*\) \{\s*clearGoMode\(\);\s*return;/,
  );
  assert.match(providerSource, /clearGoMode\(\);\s*return;\s*\}\s*\/\/ Function keys/);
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
