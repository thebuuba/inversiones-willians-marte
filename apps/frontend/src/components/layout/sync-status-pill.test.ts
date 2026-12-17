import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import ts from 'typescript';
import type { SyncStatus } from '../../lib/api/sync';

const read = (path: string) => new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(new URL(path, import.meta.url)));
const pillSource = read('./sync-status-pill.tsx');
const modalSource = read('./sync-center-modal.tsx');
const apiSource = read('../../lib/api/sync.ts');
const baseline: SyncStatus = {
  desktopMode: true, linked: true, cloudApiUrl: 'https://cloud.example/api/v1', cloudUsername: 'admin',
  online: true, syncing: false, pendingCount: 0, conflictCount: 0, failedCount: 0, lastSyncedAt: null, lastError: null,
};
type Element = { type: string; props: Record<string, unknown> & { children?: unknown } };
function elements(node: unknown): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!node || typeof node !== 'object' || !('props' in node)) return [];
  const element = node as Element;
  return [element, ...elements(element.props.children)];
}
function load(source: string, dependencies: Record<string, unknown>, globals = {}) {
  const testModule = { exports: {} as Record<string, unknown> };
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  runInNewContext(compiled, { module: testModule, exports: testModule.exports, require: (name: string) => {
    assert.ok(name in dependencies, `Unexpected dependency: ${name}`);
    return dependencies[name];
  }, ...globals });
  return testModule.exports;
}
function hooks() {
  let cursor = 0;
  const state: unknown[] = [];
  const effects: (() => void | (() => void))[] = [];
  return {
    reset: () => { cursor = 0; }, effects,
    react: {
      useState: (initial: unknown) => {
        const index = cursor++;
        if (!(index in state)) state[index] = initial;
        return [state[index], (value: unknown) => { state[index] = typeof value === 'function' ? value(state[index]) : value; }];
      },
      useEffect: (effect: () => void | (() => void)) => { effects.push(effect); },
      useRef: (initial: unknown) => {
        const index = cursor++;
        if (!(index in state)) state[index] = { current: initial };
        return state[index];
      },
    },
  };
}
const jsx = { jsx: (type: string, props: Element['props']) => ({ type, props }), jsxs: (type: string, props: Element['props']) => ({ type, props }), Fragment: 'fragment' };
const settle = () => new Promise((resolve) => setImmediate(resolve));
const click = (node: Element) => (node.props.onClick as () => void)();
const describe = load(pillSource, { react: {}, '@/lib/auth-context': {}, '@/lib/api/sync': {}, './sync-center-modal': {}, 'react/jsx-runtime': jsx }).describeSyncPill as (status: SyncStatus) => { label: string; tone: string };

test('describeSyncPill covers all states, singulars, plurals and precedence', () => {
  const cases: [Partial<SyncStatus>, string, string][] = [
    [{ conflictCount: 1, syncing: true, linked: false }, '1 conflicto', 'danger'],
    [{ conflictCount: 3 }, '3 conflictos', 'danger'],
    [{ syncing: true, linked: false }, 'Sincronizando...', 'syncing'],
    [{ linked: false, online: false, pendingCount: 4 }, 'Modo local', 'neutral'],
    [{ online: false }, 'Sin internet · Local', 'warning'],
    [{ online: false, pendingCount: 1 }, 'Sin internet · 1 pendiente', 'warning'],
    [{ online: false, pendingCount: 4 }, 'Sin internet · 4 pendientes', 'warning'],
    [{ pendingCount: 1 }, '1 pendiente', 'warning'],
    [{ pendingCount: 5 }, '5 pendientes', 'warning'],
    [{}, 'Sincronizado', 'success'],
  ];
  for (const [overrides, label, tone] of cases) {
    const result = describe({ ...baseline, ...overrides });
    assert.equal(result.label, label);
    assert.equal(result.tone, tone);
  }
});

test('sync components use Polymet tokens, valid UTF-8 and accessible native dialog', () => {
  for (const source of [pillSource, modalSource]) {
    for (const token of ['rounded-full', 'bg-surface-subtle', 'tabular-nums', 'bg-state-warning-bg text-state-warning', 'bg-state-danger-bg text-state-danger', 'bg-state-success-bg text-state-success', 'focus-visible:ring-2']) assert.ok(source.includes(token), token);
    assert.doesNotMatch(source, /#[\da-f]{3,8}\b|\bbg-(?:black|text-primary|surface-muted-ui)\b|\b(?:alert|confirm|prompt)\s*\(|\uFFFD|Ã[\u0080-\u00bf]/i);
  }
  for (const token of ['rounded-[20px]', 'bg-card', 'shadow-modal', 'iwm-client-hero-gradient', 'rounded-panel', 'shadow-card', 'border-border-soft/70', 'dark:ring-white/5', 'bg-primary text-text-inverse', 'onCancel', 'event.target === event.currentTarget', '!dialog.open', 'dialog?.close()', 'role="alert"', 'motion-safe:animate-pulse']) assert.ok(modalSource.includes(token), token);
  assert.match(pillSource, /h-10/);
  assert.match(modalSource, /<dialog[\s\S]*aria-labelledby="sync-center-title"/);
});

test('pill polls only authenticated sessions, handles events, opens modal, and cleans up', async () => {
  for (const authenticated of [false, true]) {
    const harness = hooks();
    let status = baseline;
    let calls = 0;
    let interval: (() => void) | undefined;
    let cleared = false;
    const listeners = new Map<string, () => void>();
    const testModule = load(pillSource, {
      react: harness.react, 'react/jsx-runtime': jsx,
      '@/lib/auth-context': { useAuth: () => ({ user: authenticated ? { role: 'ADMIN' } : null, token: authenticated ? 'token' : null, loading: false }) },
      '@/lib/api/sync': { getSyncStatus: async () => { calls++; return status; } },
      './sync-center-modal': { SyncCenterModal: 'sync-modal' },
    }, { window: {
      setInterval: (callback: () => void, delay: number) => { assert.equal(delay, 20_000); interval = callback; return 1; },
      clearInterval: () => { cleared = true; },
      addEventListener: (name: string, callback: () => void) => listeners.set(name, callback),
      removeEventListener: (name: string) => listeners.delete(name),
    } });
    const render = () => { harness.reset(); return elements((testModule.SyncStatusPill as () => unknown)()); };
    assert.equal(render().length, 0);
    const cleanup = harness.effects[0]();
    await settle();
    assert.equal(calls, authenticated ? 1 : 0);
    if (!authenticated) { assert.equal(listeners.size, 0); continue; }
    click(render().find((node) => node.type === 'button')!);
    assert.ok(render().some((node) => node.type === 'sync-modal'));
    interval!(); await settle();
    listeners.get('online')!(); await settle();
    listeners.get('offline')!(); await settle();
    assert.equal(calls, 4);
    status = { ...baseline, desktopMode: false };
    interval!(); await settle();
    assert.equal(render().length, 0, 'web status must render nothing');
    (cleanup as () => void)();
    assert.equal(cleared, true);
    assert.equal(listeners.size, 0);
  }
});

test('sync API unwraps envelopes, preserves payload and encodes outbox IDs', async () => {
  const calls: unknown[][] = [];
  const value = { linked: true };
  const api = load(apiSource, { '../api': { api: {
    get: async (path: string) => { calls.push(['GET', path]); return { data: { data: value } }; },
    post: async (path: string, payload: unknown) => { calls.push(['POST', path, payload]); return { data: { data: value } }; },
  } } });
  assert.equal(api.DEFAULT_CLOUD_API_URL, 'https://inversiones-willians-marte-api.natanaelpena1202.workers.dev/api/v1');
  for (const name of ['getSyncStatus', 'getSyncOutbox', 'triggerSyncNow', 'unlinkCloudAccount']) assert.equal(await (api[name] as () => Promise<unknown>)(), value);
  const payload = { cloudApiUrl: 'https://cloud.example', username: 'admin', password: 'password' };
  assert.equal(await (api.linkCloudAccount as (value: unknown) => Promise<unknown>)(payload), value);
  for (const name of ['retrySyncOutboxItem', 'discardSyncOutboxItem']) assert.equal(await (api[name] as (id: string) => Promise<unknown>)('id/with ?'), value);
  assert.deepEqual(calls.map((call) => call.slice(0, 2)), [
    ['GET', '/sync/status'], ['GET', '/sync/outbox'], ['POST', '/sync/now'], ['POST', '/sync/unlink'],
    ['POST', '/sync/link'], ['POST', '/sync/outbox/id%2Fwith%20%3F/retry'], ['POST', '/sync/outbox/id%2Fwith%20%3F/discard'],
  ]);
  assert.equal(calls[4][2], payload);
});

test('native dialog guards StrictMode opening, closes on Escape and backdrop, and cleans up', () => {
  const harness = hooks();
  let closed = 0;
  let shown = 0;
  const dialog = {
    open: false,
    showModal() { assert.equal(this.open, false); this.open = true; shown++; },
    close() { this.open = false; },
    getBoundingClientRect: () => ({ left: 10, right: 100, top: 10, bottom: 100 }),
  };
  const testModule = load(modalSource, {
    react: harness.react, 'react/jsx-runtime': jsx,
    '@/lib/auth-context': { useAuth: () => ({ user: { role: 'ADMIN' } }) },
    '@/lib/api/sync': { DEFAULT_CLOUD_API_URL: 'https://cloud.example' },
  });
  const tree = elements((testModule.SyncCenterModal as (props: unknown) => unknown)({ status: baseline, onStatusChange: () => {}, onClose: () => { closed++; } }));
  const element = tree.find((node) => node.type === 'dialog')!;
  (element.props.ref as { current: unknown }).current = dialog;
  const cleanup = harness.effects[0]() as () => void;
  harness.effects[0](); // An already open dialog must not be shown twice.
  assert.equal(shown, 1);
  cleanup();
  assert.equal(dialog.open, false);
  harness.effects[0]();
  assert.equal(shown, 2);
  let prevented = false;
  (element.props.onCancel as (event: unknown) => void)({ preventDefault: () => { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(closed, 1);
  const onClick = element.props.onClick as (event: unknown) => void;
  onClick({ target: dialog, currentTarget: dialog, clientX: 50, clientY: 50 });
  assert.equal(closed, 1, 'inside clicks must not close the dialog');
  onClick({ target: dialog, currentTarget: dialog, clientX: 0, clientY: 0 });
  assert.equal(closed, 2);
});

test('sync center shows loading, empty, error and administrator-only queue actions', async () => {
  for (const role of ['ADMIN', 'COLLECTOR']) {
    const harness = hooks();
    let items: unknown[] = [];
    let fail = false;
    const calls: string[] = [];
    const testModule = load(modalSource, {
      react: harness.react, 'react/jsx-runtime': jsx,
      '@/lib/auth-context': { useAuth: () => ({ user: { role } }) },
      '@/lib/api/sync': {
        DEFAULT_CLOUD_API_URL: 'https://cloud.example',
        getSyncOutbox: async () => { if (fail) throw new Error('offline'); return items; },
        getSyncStatus: async () => baseline,
        triggerSyncNow: async () => { calls.push('sync'); },
        unlinkCloudAccount: async () => { calls.push('unlink'); },
        retrySyncOutboxItem: async (id: string) => { calls.push(`retry:${id}`); },
        discardSyncOutboxItem: async (id: string) => { calls.push(`discard:${id}`); },
      },
    });
    let status = baseline;
    const render = () => { harness.reset(); return elements((testModule.SyncCenterModal as (props: unknown) => unknown)({ status, onStatusChange: () => {}, onClose: () => {} })); };
    assert.ok(render().some((node) => node.props['aria-label'] === 'Cargando cambios'));
    harness.effects[0](); harness.effects[1](); await settle();
    assert.ok(render().some((node) => node.props.children === 'Todos tus cambios están al día.'));
    fail = true;
    harness.effects[1](); await settle();
    assert.ok(render().some((node) => node.props.role === 'alert'));
    assert.ok(render().some((node) => node.props.children === 'Reintentar carga'));
    fail = false;
    items = [{ id: 'conflict', status: 'CONFLICT', method: 'POST', path: '/payments', createdAt: new Date().toISOString(), lastError: 'Conflicto de negocio' }];
    harness.effects[1](); await settle();
    let tree = render();
    assert.equal(tree.some((node) => node.props.children === 'Descartar'), role === 'ADMIN');
    assert.equal(tree.some((node) => node.props.children === 'Reintentar'), role === 'ADMIN');
    assert.equal(tree.some((node) => node.props.children === 'Desvincular nube'), role === 'ADMIN');
    if (role === 'ADMIN') {
      click(tree.find((node) => node.props.children === 'Descartar')!);
      assert.equal(calls.length, 0, 'discard requires inline confirmation');
      click(render().find((node) => node.props.children === 'Confirmar descarte')!);
      await settle();
      assert.deepEqual(calls, ['discard:conflict']);
      click(render().find((node) => node.props.children === 'Reintentar')!);
      await settle();
      assert.deepEqual(calls, ['discard:conflict', 'retry:conflict']);
      click(render().find((node) => node.props.children === 'Desvincular nube')!);
      click(render().find((node) => node.props.children === 'Confirmar desvinculación')!);
      await settle();
      assert.ok(calls.includes('unlink'));
    }
    status = { ...baseline, linked: false };
    tree = render();
    assert.equal(tree.some((node) => node.type === 'form'), role === 'ADMIN');
  }
});
