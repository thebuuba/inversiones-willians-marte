import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import ts from 'typescript';

const read = (path: string) => new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(new URL(path, import.meta.url)));
const source = read('./page.tsx');
const helpers = read('../../lib/api/setup.ts');
const proxy = read('../api/auth/session/setup/route.ts');

function load(sourceText: string, dependencies: Record<string, unknown>, globals = {}) {
  const testModule = { exports: {} as Record<string, unknown> };
  const output = ts.transpileModule(sourceText, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  runInNewContext(output, { module: testModule, exports: testModule.exports, require: (id: string) => {
    assert.ok(id in dependencies, `Unexpected dependency ${id}`);
    return dependencies[id];
  }, ...globals });
  return testModule.exports;
}

type Element = { type: string; props: Record<string, unknown> & { children?: unknown } };
function elements(node: unknown): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!node || typeof node !== 'object' || !('props' in node)) return [];
  const element = node as Element;
  return [element, ...elements(element.props.children)];
}

function pageHarness(needsSetup = true, authenticated = false, link = async (): Promise<unknown> => ({ linked: true, restoredCounts: { clients: 7 }, restoredFiles: 2 })) {
  const state: unknown[] = [];
  let cursor = 0;
  const effects: (() => void)[] = [];
  const calls: unknown[][] = [];
  const renderElement = (type: string, props: Element['props']) => ({ type, props });
  const page = load(source, {
    react: { useState: (initial: unknown) => {
      const index = cursor++;
      if (!(index in state)) state[index] = initial;
      return [state[index], (value: unknown) => { state[index] = typeof value === 'function' ? value(state[index]) : value; }];
    }, useEffect: (effect: () => void) => { effects.push(effect); } },
    'react/jsx-runtime': { jsx: renderElement, jsxs: renderElement, Fragment: 'fragment' },
    'next/navigation': { useRouter: () => ({ replace: (path: string) => calls.push(['replace', path]) }) },
    '@/lib/auth-session': { getStoredAuth: () => ({ token: authenticated ? 'token' : null }), saveStoredAuth: (value: unknown) => calls.push(['save', value]) },
    '@/lib/api/sync': {
      DEFAULT_CLOUD_API_URL: 'https://cloud.example/api/v1',
      linkCloudAccount: async (payload: unknown) => { calls.push(['link', payload]); return link(); },
    },
    '@/lib/api/setup': {
      getSetupStatus: async () => ({ needsSetup }),
      initializeSetup: async (payload: unknown) => { calls.push(['initialize', payload]); return { accessToken: 'access', user: { name: 'Admin' } }; },
      restoreInitialBackup: async (file: unknown) => { calls.push(['restore', file]); return { restoredCounts: { clients: 3 }, restoredFiles: 2 }; },
    },
  }, { window: { dispatchEvent: (event: Event) => calls.push(['event', event.type]) }, Event });
  const render = () => { cursor = 0; return elements((page.default as () => unknown)()); };
  return { render, effects, calls };
}

const change = (element: Element, value: string) => (element.props.onChange as (event: unknown) => void)({ target: { value } });
const click = (element: Element) => (element.props.onClick as () => void)();
const submit = async (tree: Element[]) => { await (tree.find((node) => node.type === 'form')!.props.onSubmit as (event: unknown) => Promise<void>)({ preventDefault() {} }); };
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('setup uses luminous tokens, full viewport, three modes and clean Spanish', () => {
  for (const token of ['bg-page', 'min-h-dvh', 'w-full', 'lg:grid-cols-2', 'bg-card', 'rounded-panel', 'shadow-card', 'border-border-soft/70', 'dark:ring-white/5', 'iwm-client-hero-gradient', 'bg-action-primary text-action-foreground', 'bg-surface-subtle', 'rounded-full', 'tabular-nums']) assert.ok(source.includes(token), token);
  for (const label of ['Oficina local nueva', 'Importar respaldo (.iwmbackup)', 'Conectar con la nube', 'Crear productos de préstamo base', 'Configuración', 'Online ↔ Offline']) assert.ok(source.includes(label), label);
  assert.doesNotMatch(source, /#[\da-f]{3,8}\b|\bbg-(?:black|text-primary|surface-muted-ui)\b|\b(?:alert|confirm|prompt)\s*\(|\uFFFD|Ã[\u0080-\u00bf]/i);
  assert.match(source, /accept="\.iwmbackup,\.gz"/);
  assert.match(source, /minLength=\{10\}/);
  assert.match(source, /Reintentar/);
});

test('setup skeleton precedes status check and existing installations redirect', async () => {
  for (const authenticated of [false, true]) {
    const harness = pageHarness(false, authenticated);
    assert.ok(harness.render().some((node) => node.props.role === 'status'));
    harness.effects[0]();
    await settle();
    assert.deepEqual(harness.calls, [['replace', authenticated ? '/inicio' : '/login']]);
  }
});

test('setup validates password boundaries and match before initializing and publishing auth', async () => {
  const harness = pageHarness();
  harness.render(); harness.effects[0](); await settle();
  let tree = harness.render();
  const passwordInputs = () => tree.filter((node) => node.type === 'input' && node.props.autoComplete === 'new-password');
  change(passwordInputs()[0], '123456789');
  change(passwordInputs()[1], '123456789');
  await submit(harness.render());
  assert.equal(harness.calls.length, 0);
  assert.ok(harness.render().some((node) => node.props.role === 'alert' && String(node.props.children).includes('10 caracteres')));
  change(passwordInputs()[0], '1234567890');
  await submit(harness.render());
  assert.equal(harness.calls.length, 0);
  tree = harness.render();
  assert.ok(tree.some((node) => node.props.role === 'alert' && String(node.props.children).includes('no coinciden')));
  change(passwordInputs()[1], '1234567890');
  await submit(harness.render());
  assert.equal(harness.calls[0][0], 'initialize');
  assert.equal((harness.calls[0][1] as { seedDefaultProducts: boolean }).seedDefaultProducts, true);
  assert.equal((harness.calls[0][1] as { adminUsername: string }).adminUsername, 'admin');
  assert.deepEqual(harness.calls.slice(1).map((call) => call[0]), ['save', 'event', 'replace']);
  assert.equal(harness.calls[2][1], 'auth-changed');
  assert.equal(harness.calls[3][1], '/inicio');
});

test('import mode restores selected backup and offers login', async () => {
  const harness = pageHarness();
  harness.render(); harness.effects[0](); await settle();
  let tree = harness.render();
  click(tree.find((node) => node.props.children === 'Importar respaldo (.iwmbackup)')!);
  tree = harness.render();
  assert.equal(tree.find((node) => node.props.type === 'submit')!.props.disabled, true);
  const file = { name: 'oficina.iwmbackup' };
  (tree.find((node) => node.props.type === 'file')!.props.onChange as (event: unknown) => void)({ target: { files: [file] } });
  await submit(harness.render());
  assert.equal(harness.calls[0][0], 'restore');
  assert.equal(harness.calls[0][1], file);
  tree = harness.render();
  assert.ok(tree.some((node) => node.type === 'dd' && node.props.children === 3 && node.props.className === 'tabular-nums'));
  click(tree.find((node) => node.props.children === 'Ir a iniciar sesión')!);
  assert.deepEqual(harness.calls[1], ['replace', '/login']);
});

test('cloud form uses default URL, submits credentials, shows counts and offers login', async () => {
  const harness = pageHarness();
  harness.render(); harness.effects[0](); await settle();
  click(harness.render().find((node) => node.props.children === 'Conectar con la nube')!);
  let tree = harness.render();
  assert.equal(tree.find((node) => node.props.type === 'url')!.props.value, 'https://cloud.example/api/v1');
  change(tree.find((node) => node.props.type === 'url')!, 'https://office.example/api/v1');
  tree = harness.render();
  change(tree.find((node) => node.props.autoComplete === 'username')!, ' cloud-admin ');
  tree = harness.render();
  change(tree.find((node) => node.props.autoComplete === 'current-password')!, ' secret ');
  click(harness.render().find((node) => node.props.children === 'Mostrar contraseña')!);
  assert.equal(harness.render().find((node) => node.props.autoComplete === 'current-password')!.props.type, 'text');
  await submit(harness.render());
  assert.equal(harness.calls[0][0], 'link');
  const payload = harness.calls[0][1] as Record<string, string>;
  assert.equal(payload.cloudApiUrl, 'https://office.example/api/v1');
  assert.equal(payload.username, 'cloud-admin');
  assert.equal(payload.password, ' secret ');
  tree = harness.render();
  assert.ok(tree.some((node) => node.type === 'dd' && node.props.children === 7 && node.props.className === 'tabular-nums'));
  click(tree.find((node) => node.props.children === 'Ir a iniciar sesión')!);
  assert.deepEqual(harness.calls[1], ['replace', '/login']);
  assert.match(source, /DEFAULT_CLOUD_API_URL/);
  assert.match(source, /linkCloudAccount/);
});

test('cloud form shows download progress, blocks duplicate submission and reports failures', async () => {
  let rejectLink!: (reason: Error) => void;
  const harness = pageHarness(true, false, () => new Promise((_resolve, reject) => { rejectLink = reject; }));
  harness.render(); harness.effects[0](); await settle();
  click(harness.render().find((node) => node.props.children === 'Conectar con la nube')!);
  const pending = submit(harness.render());
  const tree = harness.render();
  assert.ok(tree.some((node) => node.props.role === 'status' && node.props.children === 'Descargando datos desde la nube...'));
  assert.equal(tree.find((node) => node.props.type === 'submit')!.props.disabled, true);
  await submit(tree);
  assert.equal(harness.calls.length, 1);
  rejectLink(new Error('Unauthorized'));
  await pending;
  assert.ok(harness.render().some((node) => node.props.role === 'alert' && String(node.props.children).includes('No pudimos conectar con la nube')));
  assert.equal(harness.render().find((node) => node.props.type === 'submit')!.props.disabled, false);
});

test('cloud form rejects unsuccessful linking and accepts success without optional counts', async () => {
  for (const linked of [false, true]) {
    const harness = pageHarness(true, false, async () => ({ linked }));
    harness.render(); harness.effects[0](); await settle();
    click(harness.render().find((node) => node.props.children === 'Conectar con la nube')!);
    await submit(harness.render());
    const tree = harness.render();
    assert.equal(tree.some((node) => node.props.role === 'alert'), !linked);
    assert.equal(tree.some((node) => node.props.children === 'Ir a iniciar sesión'), linked);
  }
});

test('API helpers use the correct endpoints, envelope, multipart file and blob response', () => {
  for (const endpoint of ['/setup/status', '/setup/restore', '/backup/export', '/backup/restore']) assert.ok(helpers.includes(endpoint));
  assert.match(helpers, /sessionApi\.post[\s\S]*?\('\/setup', payload\)/);
  assert.equal((helpers.match(/form\.append\('file', file\)/g) ?? []).length, 2);
  assert.match(helpers, /responseType: 'blob'/);
  assert.match(helpers, /content-disposition/);
  assert.match(helpers, /iwm-backup\.iwmbackup/);
});

test('API helpers unwrap JSON, upload the selected file and decode download filenames', async () => {
  const calls: unknown[][] = [];
  let disposition = '';
  const result = { restoredCounts: { clients: 2 }, restoredFiles: 1 };
  class Multipart {
    fields: unknown[][] = [];
    append(name: string, value: unknown) { this.fields.push([name, value]); }
  }
  const api = load(helpers, {
    '../api': {
      api: {
        get: async (path: string) => { calls.push(['get', path]); return path === '/backup/export' ? { data: 'blob', headers: { 'content-disposition': disposition } } : { data: { data: { needsSetup: true } } }; },
        post: async (path: string, form: Multipart) => { calls.push(['post', path, form.fields]); return { data: { data: result } }; },
      },
      sessionApi: { post: async (path: string, payload: unknown) => { calls.push(['session', path, payload]); return { data: { data: { accessToken: 'access', user: { name: 'Admin' } } } }; } },
    },
  }, { FormData: Multipart });
  assert.equal((await (api.getSetupStatus as () => Promise<{ needsSetup: boolean }>)()).needsSetup, true);
  const payload = { adminUsername: 'admin' };
  assert.equal((await (api.initializeSetup as (payload: unknown) => Promise<{ accessToken: string }>)(payload)).accessToken, 'access');
  const file = { name: 'backup.iwmbackup' };
  for (const name of ['restoreInitialBackup', 'restoreAdminBackup']) assert.equal(await (api[name] as (file: unknown) => Promise<unknown>)(file), result);
  assert.deepEqual(calls, [['get', '/setup/status'], ['session', '/setup', payload], ['post', '/setup/restore', [['file', file]]], ['post', '/backup/restore', [['file', file]]]]);
  const download = api.downloadBackupArchive as () => Promise<{ blob: unknown; filename: string }>;
  for (const [header, expected] of [
    ['', 'iwm-backup.iwmbackup'],
    ['attachment; filename="oficina.iwmbackup"', 'oficina.iwmbackup'],
    ["attachment; filename*=UTF-8''oficina%20local.iwmbackup", 'oficina local.iwmbackup'],
    ["attachment; filename*=UTF-8''%ZZ; filename=seguro.iwmbackup", 'seguro.iwmbackup'],
    ['attachment; filename="../backup.iwmbackup"', 'backup.iwmbackup'],
  ]) {
    disposition = header;
    const archive = await download();
    assert.equal(archive.filename, expected);
    assert.equal(archive.blob, 'blob');
  }
});

test('setup proxy forwards request, hides refresh tokens on success and failure, and handles outages', async () => {
  for (const status of [201, 409]) {
    const calls: unknown[][] = [];
    const route = load(proxy, {
      'next/server': { NextResponse: { json: (body: unknown, options: unknown) => ({ body, options }) } },
      '@/lib/server/auth-session-proxy': {
        fetchBackend: async (path: string, options: { body: string }) => { calls.push(['fetch', path, options.body]); return { status, ok: status === 201 }; },
        parseBackendJson: async () => ({ data: { refreshToken: 'secret', accessToken: 'public' } }),
        setRefreshCookie: (_result: unknown, token: string) => calls.push(['cookie', token]),
        unavailableResponse: () => 'unavailable',
      },
    }, { AbortSignal });
    const result = await (route.POST as (request: unknown) => Promise<{ body: { data: Record<string, unknown> }; options: { headers: Record<string, string> } }>)({ text: async () => 'payload' });
    assert.equal(result.body.data.refreshToken, undefined);
    assert.equal(result.body.data.accessToken, 'public');
    assert.equal(result.options.headers['cache-control'], 'no-store');
    assert.deepEqual(calls[0], ['fetch', '/setup/initialize', 'payload']);
    assert.equal(calls.filter((call) => call[0] === 'cookie').length, status === 201 ? 1 : 0);
  }
  const route = load(proxy, { 'next/server': {}, '@/lib/server/auth-session-proxy': { fetchBackend: async () => { throw new Error('offline'); }, unavailableResponse: () => 'unavailable' } }, { AbortSignal });
  assert.equal(await (route.POST as (request: unknown) => Promise<unknown>)({ text: async () => '' }), 'unavailable');
});
