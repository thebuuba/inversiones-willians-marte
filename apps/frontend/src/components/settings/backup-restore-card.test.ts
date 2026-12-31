import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import ts from 'typescript';

const source = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(new URL('./backup-restore-card.tsx', import.meta.url)));
type Element = { type: string; props: Record<string, unknown> & { children?: unknown } };
function elements(node: unknown): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!node || typeof node !== 'object' || !('props' in node)) return [];
  const element = node as Element;
  return [element, ...elements(element.props.children)];
}

function harness(fail: 'download' | 'restore' | 'click' | null = null) {
  const calls: unknown[][] = [];
  const state: unknown[] = [];
  let cursor = 0;
  const element = (type: string, props: Element['props']) => ({ type, props });
  const dependencies: Record<string, unknown> = {
    react: { useState: (initial: unknown) => {
      const index = cursor++;
      if (!(index in state)) state[index] = initial;
      return [state[index], (value: unknown) => { state[index] = value; }];
    } },
    'react/jsx-runtime': { jsx: element, jsxs: element, Fragment: 'fragment' },
    'next/navigation': { useRouter: () => ({ replace: (path: string) => calls.push(['replace', path]) }) },
    '@/components/ui/card': { Card: 'card' },
    '@/lib/auth-context': { useAuth: () => ({ logout: async () => { calls.push(['logout']); } }) },
    '@/lib/client-cache': { clearClientCache: () => calls.push(['clearCache']) },
    '@/lib/api/setup': {
      downloadBackupArchive: async () => {
        calls.push(['download']);
        if (fail === 'download') throw new Error('offline');
        return { blob: 'archive', filename: 'oficina.iwmbackup' };
      },
      restoreAdminBackup: async (file: unknown) => {
        calls.push(['restore', file]);
        if (fail === 'restore') throw new Error('invalid backup');
        return { restoredCounts: { loans: 7 }, restoredFiles: 2 };
      },
    },
  };
  const testModule = { exports: {} as { BackupRestoreCard?: () => unknown } };
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const link = { href: '', download: '', click: () => { calls.push(['click', link.download]); if (fail === 'click') throw new Error('download failed'); }, remove: () => calls.push(['remove']) };
  runInNewContext(output, {
    module: testModule, exports: testModule.exports,
    require: (id: string) => { assert.ok(id in dependencies, id); return dependencies[id]; },
    URL: { createObjectURL: () => { calls.push(['createURL']); return 'blob:backup'; }, revokeObjectURL: (url: string) => calls.push(['revokeURL', url]) },
    document: { createElement: () => link, body: { appendChild: () => calls.push(['append']) } },
  });
  return { calls, render: () => { cursor = 0; return elements(testModule.exports.BackupRestoreCard!()); } };
}

const click = (element: Element) => (element.props.onClick as () => void)();
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('backup card uses Polymet tokens, UTF-8 and accessible inline confirmation', () => {
  for (const token of ['rounded-panel', 'bg-card', 'shadow-card', 'border-border-soft/70', 'dark:ring-white/5', 'bg-action-primary text-action-foreground', 'bg-surface-subtle', 'rounded-full', 'tabular-nums']) assert.ok(source.includes(token), token);
  for (const label of ['Respaldo y restauración', 'Descargar respaldo (.iwmbackup)', 'Restaurar respaldo', 'reemplaza todos los datos locales', 'cierra las sesiones activas']) assert.ok(source.includes(label), label);
  assert.doesNotMatch(source, /#[\da-f]{3,8}\b|\bbg-(?:black|text-primary|surface-muted-ui)\b|\b(?:alert|confirm|prompt)\s*\(|\uFFFD|Ã[\u0080-\u00bf]/i);
  assert.match(source, /dialog\.showModal\(\)/);
  assert.match(source, /aria-describedby="restore-warning"/);
  assert.match(source, /onCancel=/);
  assert.match(source, /accept="\.iwmbackup,\.gz"/);
});

test('download uses server filename and cleans the link and object URL', async () => {
  const ui = harness();
  click(ui.render().find((node) => node.props.children === 'Descargar respaldo (.iwmbackup)')!);
  await settle();
  assert.deepEqual(ui.calls, [['download'], ['createURL'], ['append'], ['click', 'oficina.iwmbackup'], ['remove'], ['revokeURL', 'blob:backup']]);
});

test('download errors remain visible and object URL cleanup also runs on browser failure', async () => {
  for (const fail of ['download', 'click'] as const) {
    const ui = harness(fail);
    click(ui.render().find((node) => node.props.children === 'Descargar respaldo (.iwmbackup)')!);
    await settle();
    assert.ok(ui.render().some((node) => node.props.role === 'alert'));
    assert.equal(ui.calls.some((call) => call[0] === 'revokeURL'), fail === 'click');
    assert.equal(ui.calls.some((call) => call[0] === 'logout'), false);
  }
});

test('restore requires a selected file and explicit confirmation before cache clear, logout and redirect', async () => {
  const ui = harness();
  let tree = ui.render();
  assert.equal(tree.find((node) => node.props.children === 'Restaurar respaldo')!.props.disabled, true);
  const file = { name: 'office.iwmbackup' };
  (tree.find((node) => node.props.type === 'file')!.props.onChange as (event: unknown) => void)({ target: { files: [file] } });
  tree = ui.render();
  click(tree.find((node) => node.props.children === 'Restaurar respaldo')!);
  tree = ui.render();
  assert.ok(tree.some((node) => node.type === 'dialog'));
  assert.deepEqual(ui.calls, []);
  click(tree.find((node) => node.props.children === 'Cancelar')!);
  assert.equal(ui.render().some((node) => node.type === 'dialog'), false);
  assert.deepEqual(ui.calls, []);
  click(ui.render().find((node) => node.props.children === 'Restaurar respaldo')!);
  tree = ui.render();
  click(tree.find((node) => node.props.children === 'Sí, reemplazar datos y restaurar')!);
  assert.ok(ui.render().some((node) => node.props.role === 'status'));
  await settle();
  assert.deepEqual(ui.calls, [['restore', file], ['clearCache'], ['logout'], ['replace', '/login']]);
  assert.ok(ui.render().some((node) => node.type === 'dd' && node.props.children === 7 && node.props.className === 'tabular-nums'));
});

test('failed restore keeps confirmation open for retry and preserves the current session', async () => {
  const ui = harness('restore');
  let tree = ui.render();
  (tree.find((node) => node.props.type === 'file')!.props.onChange as (event: unknown) => void)({ target: { files: [{ name: 'invalid.gz' }] } });
  click(ui.render().find((node) => node.props.children === 'Restaurar respaldo')!);
  tree = ui.render();
  click(tree.find((node) => node.props.children === 'Sí, reemplazar datos y restaurar')!);
  await settle();
  tree = ui.render();
  assert.ok(tree.some((node) => node.type === 'dialog'));
  assert.ok(tree.some((node) => node.props.role === 'alert'));
  assert.deepEqual(ui.calls.map((call) => call[0]), ['restore']);
});

test('settings mounts backup controls only for backup-authorized users inside security panel', () => {
  const settings = readFileSync(new URL('./settings-page.tsx', import.meta.url), 'utf8');
  const securityPanel = readFileSync(
    new URL('./security-integrations-panel.tsx', import.meta.url),
    'utf8',
  );
  assert.match(settings, /const canManageBackup = can\('backup\.manage'\);/);
  assert.match(settings, /<SecurityIntegrationsPanel[\s\S]*canManageBackup=\{canManageBackup\}/);
  assert.match(securityPanel, /\{canManageBackup \? <BackupRestoreCard \/> : null\}/);
});
