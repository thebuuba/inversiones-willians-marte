import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatKeyToken,
  formatShortcutLabel,
  FUNCTION_SHORTCUTS,
  GO_TO_SHORTCUTS,
  hasShortcutHandler,
  isEditableTarget,
  registerShortcutHandler,
  resetShortcutHandlersForTest,
  SHORTCUT_GROUPS,
  triggerShortcutHandler,
} from './keyboard-shortcuts';

test('formatKeyToken and formatShortcutLabel adapt to macOS vs Windows', () => {
  assert.equal(formatKeyToken('Mod', true), '⌘');
  assert.equal(formatKeyToken('Mod', false), 'Ctrl');
  assert.equal(formatKeyToken('Alt', true), '⌥');
  assert.equal(formatKeyToken('Alt', false), 'Alt');
  assert.equal(formatKeyToken('Shift', true), '⇧');
  assert.equal(formatKeyToken('Shift', false), 'Shift');
  assert.equal(formatKeyToken('Enter', true), '↵');
  assert.equal(formatKeyToken('Enter', false), 'Enter');
  assert.equal(formatKeyToken('Esc', true), 'Esc');
  assert.equal(formatKeyToken('K', false), 'K');

  assert.equal(formatShortcutLabel(['Mod', 'K'], true), '⌘K');
  assert.equal(formatShortcutLabel(['Mod', 'K'], false), 'Ctrl+K');
  assert.equal(formatShortcutLabel(['Mod', 'Enter'], true), '⌘↵');
  assert.equal(formatShortcutLabel(['Mod', 'Enter'], false), 'Ctrl+Enter');
  assert.equal(formatShortcutLabel(['G', 'I'], true), 'G+I');
  assert.equal(formatShortcutLabel(['G', 'I'], false), 'G+I');
});

test('isEditableTarget detects form controls, contenteditable, and ARIA text roles', () => {
  assert.equal(isEditableTarget(null), false);
  assert.equal(isEditableTarget({ tagName: 'DIV' } as unknown as EventTarget), false);
  assert.equal(isEditableTarget({ tagName: 'BUTTON' } as unknown as EventTarget), false);

  assert.equal(isEditableTarget({ tagName: 'INPUT' } as unknown as EventTarget), true);
  assert.equal(isEditableTarget({ tagName: 'textarea' } as unknown as EventTarget), true);
  assert.equal(isEditableTarget({ tagName: 'SELECT' } as unknown as EventTarget), true);
  assert.equal(
    isEditableTarget({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget),
    true,
  );
  assert.equal(
    isEditableTarget({
      tagName: 'DIV',
      getAttribute: (name: string) => (name === 'role' ? 'combobox' : null),
    } as unknown as EventTarget),
    true,
  );
  assert.equal(
    isEditableTarget({
      tagName: 'SPAN',
      closest: (selector: string) =>
        selector.includes('contenteditable') ? { nodeName: 'DIV' } : null,
    } as unknown as EventTarget),
    true,
  );
});

test('registerShortcutHandler respects priority, LIFO tie-breaking, and cleanup', () => {
  resetShortcutHandlersForTest();
  const calls: string[] = [];

  assert.equal(hasShortcutHandler('print'), false);
  assert.equal(triggerShortcutHandler('print'), false);

  const removeBase = registerShortcutHandler('print', () => calls.push('base'), { priority: 0 });
  const removeModal1 = registerShortcutHandler('print', () => calls.push('modal-1'), {
    priority: 20,
  });
  const removeModal2 = registerShortcutHandler('print', () => calls.push('modal-2'), {
    priority: 20,
  });
  const removeLow = registerShortcutHandler('print', () => calls.push('low'), { priority: 5 });

  assert.equal(hasShortcutHandler('print'), true);
  assert.equal(triggerShortcutHandler('print'), true);
  assert.deepEqual(calls, ['modal-2']);

  removeModal2();
  triggerShortcutHandler('print');
  assert.deepEqual(calls, ['modal-2', 'modal-1']);

  removeModal1();
  triggerShortcutHandler('print');
  assert.deepEqual(calls, ['modal-2', 'modal-1', 'low']);

  removeLow();
  triggerShortcutHandler('print');
  assert.deepEqual(calls, ['modal-2', 'modal-1', 'low', 'base']);

  removeBase();
  assert.equal(hasShortcutHandler('print'), false);
  assert.equal(triggerShortcutHandler('print'), false);
});

test('shortcut catalogs have unique keys, valid routes, and complete groups', () => {
  const goKeys = GO_TO_SHORTCUTS.map((item) => item.key);
  assert.equal(new Set(goKeys).size, goKeys.length, 'GO_TO_SHORTCUTS keys must be unique');
  for (const item of GO_TO_SHORTCUTS) {
    assert.match(item.key, /^[a-z]$/);
    assert.ok(item.href.startsWith('/'), `Invalid route for ${item.label}: ${item.href}`);
    assert.ok(item.label.trim().length > 0);
  }

  const fnKeys = FUNCTION_SHORTCUTS.map((item) => item.key);
  assert.equal(new Set(fnKeys).size, fnKeys.length, 'FUNCTION_SHORTCUTS keys must be unique');

  const groupIds = SHORTCUT_GROUPS.map((group) => group.id);
  assert.deepEqual(groupIds, ['quick-ops', 'contextual', 'cash', 'navigation']);

  const navGroup = SHORTCUT_GROUPS.find((group) => group.id === 'navigation')!;
  assert.equal(navGroup.items.length, GO_TO_SHORTCUTS.length);
  const configItem = navGroup.items.find((item) => item.label === 'Configuración');
  assert.equal(configItem?.adminOnly, true);
});
