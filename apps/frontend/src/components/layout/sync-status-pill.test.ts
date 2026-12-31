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
const liveSyncSource = read('../../lib/live-sync.ts');
const watcherSource = read('./live-sync-watcher.tsx');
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
function load(source: string, dependencies: Record<string, unknown>, globals: Record<string, unknown> = {}) {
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
        if (!(index in state)) state[index] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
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
const flush = async () => { for (let index = 0; index < 4; index += 1) await settle(); };
const click = (node: Element) => (node.props.onClick as () => void)();
const updaterMock = {
  hasTauriUpdaterBridge: () => false,
  getDesktopUpdateSnapshot: () => null,
  subscribeDesktopUpdateStatus: () => () => undefined,
  checkForDesktopUpdate: async () => null,
  installDesktopUpdate: async () => null,
};
const iconStub = (name: string) => (props: Record<string, unknown>) => ({ type: name, props });
const lucideMock = {
  AlertTriangle: iconStub('AlertTriangle'),
  ArrowRight: iconStub('ArrowRight'),
  CheckCircle2: iconStub('CheckCircle2'),
  Cloud: iconStub('Cloud'),
  CloudOff: iconStub('CloudOff'),
  Download: iconStub('Download'),
  Loader2: iconStub('Loader2'),
  RefreshCw: iconStub('RefreshCw'),
  Sparkles: iconStub('Sparkles'),
  X: iconStub('X'),
};
const describe = load(pillSource, { react: {}, '@/lib/auth-context': {}, '@/lib/api/sync': {}, '@/lib/live-sync': {}, '@/lib/desktop-updater': updaterMock, './sync-center-modal': {}, 'react/jsx-runtime': jsx }).describeSyncPill as (status: SyncStatus) => { label: string; tone: string };

interface PendingTimer { callback: () => void; delay: number }
function createTimerHarness() {
  let nextId = 1;
  const pending = new Map<number, PendingTimer>();
  return {
    setTimeout: (callback: () => void, delay: number) => {
      const id = nextId++;
      pending.set(id, { callback, delay });
      return id;
    },
    clearTimeout: (id: number) => { pending.delete(id); },
    delays: () => [...pending.values()].map((timer) => timer.delay),
    pendingCount: () => pending.size,
    runNext: () => {
      const first = [...pending.entries()][0];
      if (!first) return;
      pending.delete(first[0]);
      first[1].callback();
    },
  };
}

type Listener = () => void;
function createEvents() {
  const windowListeners = new Map<string, Set<Listener>>();
  const documentListeners = new Map<string, Set<Listener>>();
  const add = (map: Map<string, Set<Listener>>, name: string, listener: Listener) => {
    const set = map.get(name) ?? new Set<Listener>();
    set.add(listener);
    map.set(name, set);
  };
  const remove = (map: Map<string, Set<Listener>>, name: string, listener: Listener) => {
    map.get(name)?.delete(listener);
  };
  const emit = (map: Map<string, Set<Listener>>, name: string) => {
    for (const listener of map.get(name) ?? []) listener();
  };
  const documentState = {
    visibilityState: 'visible' as DocumentVisibilityState,
    addEventListener: (name: string, listener: Listener) => add(documentListeners, name, listener),
    removeEventListener: (name: string, listener: Listener) => remove(documentListeners, name, listener),
  };
  const navigatorState = { onLine: true };
  return {
    window: {
      addEventListener: (name: string, listener: Listener) => add(windowListeners, name, listener),
      removeEventListener: (name: string, listener: Listener) => remove(windowListeners, name, listener),
    },
    document: documentState,
    navigator: navigatorState,
    emitWindow: (name: string) => emit(windowListeners, name),
    emitDocument: (name: string) => emit(documentListeners, name),
    windowListenerCount: () => [...windowListeners.values()].reduce((total, set) => total + set.size, 0),
  };
}

function createClock() {
  let current = 1_000;
  class FakeDate extends Date {
    static now() { return current; }
  }
  return { Date: FakeDate, advance: (ms: number) => { current += ms; } };
}

interface FakeChannelListener { (event: { data: unknown }): void }
function createFakeBroadcastChannel() {
  const messages: unknown[] = [];
  const instances: FakeBroadcastChannel[] = [];
  class FakeBroadcastChannel {
    name: string;
    closed = false;
    private listeners = new Set<FakeChannelListener>();
    constructor(name: string) { this.name = name; instances.push(this); }
    postMessage(message: unknown) { messages.push(message); }
    addEventListener(type: string, listener: FakeChannelListener) { if (type === 'message') this.listeners.add(listener); }
    removeEventListener(type: string, listener: FakeChannelListener) { if (type === 'message') this.listeners.delete(listener); }
    close() { this.closed = true; }
    emit(data: unknown) { for (const listener of this.listeners) listener({ data }); }
  }
  return { FakeBroadcastChannel, instances, messages };
}

function loadLiveSync(globals: Record<string, unknown> = {}) {
  const revalidateCalls: number[] = [];
  const loaded = load(liveSyncSource, {
    './client-cache.ts': {
      revalidateClientCache: () => { revalidateCalls.push(Date.now()); },
    },
  }, globals);
  return { module: loaded, revalidateCalls };
}

interface SyncBroadcast { source: 'mutation' | 'remote'; signature?: string; at: number }
function createLiveSyncFakes(options: { desktop: boolean; snapshot?: () => SyncStatus | null }) {
  const published: { status: SyncStatus | null; options?: { notifyOnChange?: boolean } }[] = [];
  const broadcasts: { source: 'mutation' | 'remote'; signature?: string }[] = [];
  const revalidations: number[] = [];
  let recordCalls = 0;
  let subscriber: ((message: SyncBroadcast) => void) | undefined;
  let unsubscribes = 0;
  const fakes = {
    DESKTOP_ACTIVE_POLL_MS: 1_200,
    DESKTOP_IDLE_POLL_MS: 10_000,
    WEB_POLL_INTERVAL_MS: 10_000,
    WEB_POLL_DEDUP_MS: 5_000,
    WEB_MAX_BACKOFF_MS: 30_000,
    isDesktopRuntime: () => options.desktop,
    getDesktopSyncSnapshot: options.snapshot ?? (() => null),
    publishDesktopSyncStatus: (status: SyncStatus | null, publishOptions?: { notifyOnChange?: boolean }) => {
      published.push({ status, options: publishOptions });
    },
    broadcastDataChanged: (source: 'mutation' | 'remote', signature?: string) => {
      broadcasts.push({ source, signature });
    },
    subscribeDataChanged: (onMessage: (message: SyncBroadcast) => void) => {
      subscriber = onMessage;
      return () => { unsubscribes += 1; };
    },
    revalidateClientCache: () => { revalidations.push(Date.now()); },
    headSignature: (head: { latestMutationAt: string | null; counts: Record<string, number> }) =>
      `sig:${head.latestMutationAt ?? ''}:${JSON.stringify(head.counts)}`,
    recordHeadPoll: () => { recordCalls += 1; },
    shouldSkipRecentHeadPoll: () => false,
  };
  return {
    module: fakes,
    published,
    broadcasts,
    revalidations,
    emitBroadcast: (message: SyncBroadcast) => subscriber?.(message),
    unsubscribeCount: () => unsubscribes,
    recordCalls: () => recordCalls,
  };
}

interface HeadPayload { serverTime: string; latestMutationAt: string | null; counts: Record<string, number> }
function loadWatcher(options: {
  desktop: boolean;
  syncModule: ReturnType<typeof createLiveSyncFakes>;
  checkSyncHead?: (ifNoneMatch?: string | null) => Promise<{
    head: HeadPayload | null;
    etag: string | null;
    notModified: boolean;
  }>;
  getSyncStatus?: (statusOptions?: { active?: boolean }) => Promise<SyncStatus>;
  triggerSyncNow?: () => Promise<SyncStatus>;
  updater?: {
    hasTauriUpdaterBridge?: () => boolean;
    getDesktopUpdateSnapshot?: () => { state: string } | null;
    checkForDesktopUpdate?: (manual?: boolean) => Promise<unknown>;
  };
  events: ReturnType<typeof createEvents>;
  timers: ReturnType<typeof createTimerHarness>;
  clock: ReturnType<typeof createClock>;
}) {
  const effects: (() => void | (() => void))[] = [];
  const loaded = load(watcherSource, {
    react: { useEffect: (effect: () => void | (() => void)) => { effects.push(effect); } },
    '@/lib/auth-context': { useAuth: () => ({ user: { id: 'user-1' }, token: 'token', loading: false }) },
    '@/lib/api/sync': {
      checkSyncHead: options.checkSyncHead ?? (async () => ({
        head: { serverTime: 'now', latestMutationAt: null, counts: {} },
        etag: null,
        notModified: false,
      })),
      getSyncStatus: options.getSyncStatus ?? (async () => baseline),
      triggerSyncNow: options.triggerSyncNow ?? (async () => baseline),
    },
    '@/lib/client-cache': { revalidateClientCache: options.syncModule.module.revalidateClientCache },
    '@/lib/live-sync': options.syncModule.module,
    '@/lib/desktop-updater': {
      hasTauriUpdaterBridge: options.updater?.hasTauriUpdaterBridge ?? (() => false),
      getDesktopUpdateSnapshot: options.updater?.getDesktopUpdateSnapshot ?? (() => null),
      checkForDesktopUpdate: options.updater?.checkForDesktopUpdate ?? (async () => null),
    },
  }, {
    window: options.events.window,
    document: options.events.document,
    navigator: options.events.navigator,
    setTimeout: options.timers.setTimeout,
    clearTimeout: options.timers.clearTimeout,
    Date: options.clock.Date,
  });
  return { module: loaded, effects };
}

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
  for (const token of ['rounded-[20px]', 'bg-card', 'shadow-modal', 'iwm-client-hero-gradient', 'rounded-panel', 'shadow-card', 'border-border-soft/70', 'dark:ring-white/5', 'bg-action-primary text-action-foreground', 'onCancel', 'event.target === event.currentTarget', '!dialog.open', 'dialog?.close()', 'role="alert"', 'motion-safe:animate-pulse']) assert.ok(modalSource.includes(token), token);
  assert.match(pillSource, /h-10/);
  assert.match(modalSource, /<dialog[\s\S]*aria-labelledby="sync-center-title"/);
});

test('SyncStatusPill renders only on desktop from the shared live-sync store', () => {
  {
    const harness = hooks();
    const testModule = load(pillSource, {
      react: harness.react, 'react/jsx-runtime': jsx,
      '@/lib/auth-context': { useAuth: () => ({ user: { role: 'ADMIN' }, token: 'token', loading: false }) },
      '@/lib/live-sync': {
        isDesktopRuntime: () => false,
        getDesktopSyncSnapshot: () => baseline,
        subscribeDesktopSyncStatus: () => () => undefined,
        publishDesktopSyncStatus: () => undefined,
      },
      '@/lib/desktop-updater': updaterMock,
      './sync-center-modal': { SyncCenterModal: 'sync-modal' },
    });
    const render = () => { harness.reset(); return elements((testModule.SyncStatusPill as () => unknown)()); };
    assert.equal(render().length, 0);
  }

  {
    const harness = hooks();
    const published: SyncStatus[] = [];
    let listener: ((status: SyncStatus | null) => void) | undefined;
    let unsubscribed = 0;
    const snapshot = baseline;
    const testModule = load(pillSource, {
      react: harness.react, 'react/jsx-runtime': jsx,
      '@/lib/auth-context': { useAuth: () => ({ user: { role: 'ADMIN' }, token: 'token', loading: false }) },
      '@/lib/live-sync': {
        isDesktopRuntime: () => true,
        getDesktopSyncSnapshot: () => snapshot,
        subscribeDesktopSyncStatus: (next: (status: SyncStatus | null) => void) => {
          listener = next;
          return () => { unsubscribed += 1; };
        },
        publishDesktopSyncStatus: (next: SyncStatus) => { published.push(next); },
      },
      '@/lib/desktop-updater': updaterMock,
      './sync-center-modal': { SyncCenterModal: 'sync-modal' },
    }, { queueMicrotask });
    const render = () => { harness.reset(); return elements((testModule.SyncStatusPill as () => unknown)()); };
    assert.ok(render().some((node) => node.type === 'button'));
    const cleanup = harness.effects[0]() as () => void;

    listener!({ ...baseline, pendingCount: 2 });
    let tree = render();
    assert.ok(tree.some((node) => node.props.children === '2 pendientes'));

    click(tree.find((node) => node.type === 'button')!);
    tree = render();
    const modal = tree.find((node) => node.type === 'sync-modal')!;
    const updated = { ...baseline, syncing: true };
    (modal.props.onStatusChange as (status: SyncStatus) => void)(updated);
    assert.deepEqual(published, [updated]);

    (modal.props.onClose as () => void)();
    assert.equal(render().some((node) => node.type === 'sync-modal'), false);

    listener!(null);
    assert.equal(render().length, 0);

    cleanup();
    assert.equal(unsubscribed, 1);
  }
});

test('sync API unwraps envelopes, preserves payload and encodes outbox IDs', async () => {
  const calls: unknown[][] = [];
  const value = { linked: true };
  const api = load(apiSource, { '../api': { api: {
    get: async (path: string) => { calls.push(['GET', path]); return { data: { data: value } }; },
    post: async (path: string, payload: unknown) => { calls.push(['POST', path, payload]); return { data: { data: value } }; },
  } } });
  assert.equal(api.DEFAULT_CLOUD_API_URL, 'https://inversiones-willians-marte-api-staging.natanaelpena1202.workers.dev/api/v1');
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

test('sync head and active status use the expected endpoints and timeout', async () => {
  const calls: unknown[][] = [];
  const value = { serverTime: 'now', latestMutationAt: null, counts: { clients: 1 } };
  const api = load(apiSource, { '../api': { api: {
    get: async (path: string, config?: unknown) => { calls.push(['GET', path, config]); return { data: { data: value } }; },
    post: async () => ({ data: { data: value } }),
  } } });
  assert.equal(await (api.getSyncHead as () => Promise<unknown>)(), value);
  assert.equal(await (api.getSyncStatus as (options?: { active?: boolean }) => Promise<unknown>)({ active: true }), value);
  assert.equal(calls.length, 2);
  assert.equal(calls[0][0], 'GET');
  assert.equal(calls[0][1], '/sync/head');
  assert.equal((calls[0][2] as { timeout: number }).timeout, 8_000);
  assert.equal((calls[0][2] as { silentBackground: boolean }).silentBackground, true);
  assert.equal(calls[1][0], 'GET');
  assert.equal(calls[1][1], '/sync/status?active=1');
  assert.equal(calls[1][2], undefined);
});

test('checkSyncHead sends If-None-Match, reuses the ETag on 304 and extracts ETag on 200', async () => {
  const calls: unknown[][] = [];
  const responses = [
    { status: 304, headers: { etag: '"head-1"' }, data: {} },
    { status: 304, headers: {}, data: {} },
    {
      status: 200,
      headers: { ETag: '  "head-2"  ' },
      data: { data: { serverTime: 'now', latestMutationAt: 'm1', counts: { clients: 1 } } },
    },
  ];
  const api = load(apiSource, { '../api': { api: {
    get: async (path: string, config?: unknown) => {
      calls.push(['GET', path, config]);
      return responses.shift()!;
    },
    post: async () => ({ data: { data: null } }),
  } } });
  const checkSyncHead = api.checkSyncHead as (ifNoneMatch?: string | null) => Promise<{
    head: HeadPayload | null;
    etag: string | null;
    notModified: boolean;
  }>;

  const notModified = await checkSyncHead('"head-0"');
  assert.equal(notModified.head, null);
  assert.equal(notModified.etag, '"head-1"');
  assert.equal(notModified.notModified, true);
  assert.equal(calls[0][0], 'GET');
  assert.equal(calls[0][1], '/sync/head');
  const config = calls[0][2] as {
    timeout: number;
    silentBackground: boolean;
    headers: Record<string, string>;
    validateStatus: (status: number) => boolean;
  };
  assert.equal(config.timeout, 8_000);
  assert.equal(config.silentBackground, true);
  assert.equal(config.headers['If-None-Match'], '"head-0"');
  assert.equal(Object.keys(config.headers).length, 1);
  assert.equal(config.validateStatus(200), true);
  assert.equal(config.validateStatus(304), true);
  assert.equal(config.validateStatus(500), false);

  const fallback = await checkSyncHead('"head-1"');
  assert.equal(fallback.head, null);
  assert.equal(fallback.etag, '"head-1"');
  assert.equal(fallback.notModified, true);

  const changed = await checkSyncHead();
  assert.equal(changed.notModified, false);
  assert.equal(changed.etag, '"head-2"');
  const changedHead = changed.head as HeadPayload | null;
  assert.equal(changedHead?.serverTime, 'now');
  assert.equal(changedHead?.latestMutationAt, 'm1');
  assert.equal(changedHead?.counts.clients, 1);
  assert.equal((calls[2][2] as { headers?: unknown }).headers, undefined);
});

test('headSignature sorts count keys deterministically', () => {
  const { module } = loadLiveSync();
  const signature = module.headSignature as (head: HeadPayload) => string;
  const first = signature({ serverTime: 'one', latestMutationAt: '2026-01-01T00:00:00Z', counts: { loans: 2, clients: 1 } });
  const second = signature({ serverTime: 'two', latestMutationAt: '2026-01-01T00:00:00Z', counts: { clients: 1, loans: 2 } });
  assert.equal(first, second);
  assert.equal(first, '2026-01-01T00:00:00Z|{"clients":1,"loans":2}');
  assert.equal(signature({ serverTime: 'x', latestMutationAt: null, counts: {} }), '|{}');
});

test('broadcastDataChanged posts a sync message and closes its temporary channel', () => {
  const { FakeBroadcastChannel, instances, messages } = createFakeBroadcastChannel();
  const { module } = loadLiveSync({ BroadcastChannel: FakeBroadcastChannel });
  const broadcast = module.broadcastDataChanged as (source?: 'mutation' | 'remote', signature?: string) => void;

  broadcast('mutation', 'sig-1');

  assert.equal(messages.length, 1);
  const message = messages[0] as SyncBroadcast;
  assert.equal(message.source, 'mutation');
  assert.equal(message.signature, 'sig-1');
  assert.equal(typeof message.at, 'number');
  assert.equal(instances.length, 1);
  assert.equal(instances[0].name, 'iwm-sync');
  assert.equal(instances[0].closed, true);
});

test('subscribeDataChanged validates messages and cleans up the channel', () => {
  const { FakeBroadcastChannel, instances, messages } = createFakeBroadcastChannel();
  const { module } = loadLiveSync({ BroadcastChannel: FakeBroadcastChannel });
  const seen: SyncBroadcast[] = [];
  const unsubscribe = (module.subscribeDataChanged as (listener: (message: SyncBroadcast) => void) => () => void)((message) => seen.push(message));
  const channel = instances[0];

  (module.broadcastDataChanged as (source?: 'mutation' | 'remote', signature?: string) => void)('mutation', 'self');
  channel.emit(messages[0]);
  channel.emit({ source: 'remote', signature: 'sig', at: 5, tabId: 'other-tab' });
  channel.emit({ source: 'unknown', at: 6 });
  channel.emit(null);

  assert.equal(seen.length, 1);
  assert.equal(seen[0].source, 'remote');
  assert.equal(seen[0].signature, 'sig');
  assert.equal(seen[0].at, 5);
  unsubscribe();
  assert.equal(channel.closed, true);
});

test('recordHeadPoll and shouldSkipRecentHeadPoll deduplicate recent head polls', () => {
  const storage = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
  };
  const { module } = loadLiveSync({ localStorage });
  const record = module.recordHeadPoll as (now?: number) => void;
  const shouldSkip = module.shouldSkipRecentHeadPoll as (minGapMs?: number, now?: number) => boolean;

  record(10_000);
  assert.equal(storage.get('iwm:last-head-poll'), '10000');
  assert.equal(shouldSkip(2_200, 11_000), true);
  assert.equal(shouldSkip(2_200, 12_200), false);
  assert.equal(shouldSkip(2_200, 9_000), false);

  storage.set('iwm:last-head-poll', 'not-a-number');
  assert.equal(shouldSkip(2_200, 10_000), false);

  const { module: withoutStorage } = loadLiveSync();
  assert.doesNotThrow(() => (withoutStorage.recordHeadPoll as () => void)());
  assert.equal((withoutStorage.shouldSkipRecentHeadPoll as () => boolean)(), false);
});

test('publishDesktopSyncStatus revalidates and broadcasts only when lastSyncedAt changes', () => {
  const { FakeBroadcastChannel, messages } = createFakeBroadcastChannel();
  const { module, revalidateCalls } = loadLiveSync({ BroadcastChannel: FakeBroadcastChannel });
  const publish = module.publishDesktopSyncStatus as (next: SyncStatus | null, options?: { notifyOnChange?: boolean }) => void;
  const snapshot = module.getDesktopSyncSnapshot as () => SyncStatus | null;
  const seen: (SyncStatus | null)[] = [];
  const unsubscribe = (module.subscribeDesktopSyncStatus as (listener: (status: SyncStatus | null) => void) => () => void)((status) => seen.push(status));

  publish({ ...baseline, lastSyncedAt: '2026-01-01T00:00:00Z' });
  assert.equal(revalidateCalls.length, 0);
  assert.equal(messages.length, 0);

  publish({ ...baseline, lastSyncedAt: '2026-01-01T00:00:00Z' });
  assert.equal(revalidateCalls.length, 0);
  assert.equal(messages.length, 0);

  publish({ ...baseline, lastSyncedAt: '2026-01-02T00:00:00Z' });
  assert.equal(revalidateCalls.length, 1);
  assert.equal(messages.length, 1);
  const message = messages[0] as SyncBroadcast;
  assert.equal(message.source, 'remote');
  assert.equal(message.signature, '2026-01-02T00:00:00Z');
  assert.equal(typeof message.at, 'number');

  publish({ ...baseline, lastSyncedAt: '2026-01-03T00:00:00Z' }, { notifyOnChange: false });
  assert.equal(revalidateCalls.length, 1);
  assert.equal(messages.length, 1);
  assert.equal(snapshot()?.lastSyncedAt, '2026-01-03T00:00:00Z');

  publish(null);
  assert.equal(snapshot(), null);
  assert.equal(seen.at(-1), null);

  unsubscribe();
});

test('LiveSyncWatcher polls the head on web, revalidates on change and cross-tab broadcasts', async () => {
  const timers = createTimerHarness();
  const events = createEvents();
  const clock = createClock();
  const sync = createLiveSyncFakes({ desktop: false });
  let headCalls = 0;
  const etags: (string | null | undefined)[] = [];
  let head: HeadPayload = { serverTime: 'now', latestMutationAt: 'a', counts: { clients: 1 } };
  const { module, effects } = loadWatcher({
    desktop: false, syncModule: sync,
    checkSyncHead: async (ifNoneMatch) => {
      headCalls += 1;
      etags.push(ifNoneMatch);
      return { head, etag: 'etag-a', notModified: false };
    },
    events, timers, clock,
  });

  (module.LiveSyncWatcher as () => unknown)();
  const cleanup = effects[0]() as () => void;
  await flush();

  assert.equal(headCalls, 1);
  assert.deepEqual(etags, [null]);
  assert.equal(sync.recordCalls(), 1);
  assert.deepEqual(timers.delays(), [10_000]);

  timers.runNext();
  await flush();
  assert.equal(headCalls, 2);
  assert.deepEqual(etags, [null, 'etag-a']);
  assert.deepEqual(sync.revalidations, []);

  head = { serverTime: 'now', latestMutationAt: 'b', counts: { clients: 2 } };
  timers.runNext();
  await flush();
  assert.equal(headCalls, 3);
  assert.equal(sync.revalidations.length, 1);
  assert.deepEqual(sync.broadcasts, [{ source: 'remote', signature: 'sig:b:{"clients":2}' }]);

  events.document.visibilityState = 'hidden';
  events.emitDocument('visibilitychange');
  assert.equal(timers.pendingCount(), 0);
  assert.equal(headCalls, 3);

  events.document.visibilityState = 'visible';
  clock.advance(1_000);
  events.emitDocument('visibilitychange');
  await flush();
  assert.equal(headCalls, 4);
  assert.deepEqual(etags, [null, 'etag-a', 'etag-a', 'etag-a']);

  sync.emitBroadcast({ source: 'remote', signature: 'sig:remote', at: 1 });
  assert.equal(sync.revalidations.length, 2);

  cleanup();
  assert.equal(sync.unsubscribeCount(), 1);
  assert.equal(events.windowListenerCount(), 0);
});

test('LiveSyncWatcher skips revalidation and broadcasts on 304 Not Modified', async () => {
  const timers = createTimerHarness();
  const events = createEvents();
  const clock = createClock();
  const sync = createLiveSyncFakes({ desktop: false });
  let calls = 0;
  const etags: (string | null | undefined)[] = [];
  const changedHead: HeadPayload = {
    serverTime: 'now',
    latestMutationAt: 'b',
    counts: { clients: 2 },
  };
  let changed = false;
  const { module, effects } = loadWatcher({
    desktop: false, syncModule: sync,
    checkSyncHead: async (ifNoneMatch) => {
      calls += 1;
      etags.push(ifNoneMatch);
      if (changed) {
        return { head: changedHead, etag: 'etag-b', notModified: false };
      }
      if (calls === 1) {
        return {
          head: { serverTime: 'now', latestMutationAt: 'a', counts: { clients: 1 } },
          etag: 'etag-a',
          notModified: false,
        };
      }
      return { head: null, etag: ifNoneMatch ?? null, notModified: true };
    },
    events, timers, clock,
  });

  (module.LiveSyncWatcher as () => unknown)();
  const cleanup = effects[0]() as () => void;
  await flush();

  assert.equal(calls, 1);
  assert.deepEqual(sync.revalidations, []);
  assert.deepEqual(sync.broadcasts, []);

  timers.runNext();
  await flush();
  assert.equal(calls, 2);
  assert.deepEqual(etags, [null, 'etag-a']);
  assert.deepEqual(sync.revalidations, []);
  assert.deepEqual(sync.broadcasts, []);

  changed = true;
  timers.runNext();
  await flush();
  assert.equal(calls, 3);
  assert.deepEqual(etags, [null, 'etag-a', 'etag-a']);
  assert.equal(sync.revalidations.length, 1);
  assert.deepEqual(sync.broadcasts, [{ source: 'remote', signature: 'sig:b:{"clients":2}' }]);

  cleanup();
});

test('LiveSyncWatcher stops polling the head after a fatal status', async () => {
  const timers = createTimerHarness();
  const events = createEvents();
  const clock = createClock();
  const sync = createLiveSyncFakes({ desktop: false });
  let headCalls = 0;
  const { module, effects } = loadWatcher({
    desktop: false, syncModule: sync,
    checkSyncHead: async () => {
      headCalls += 1;
      throw Object.assign(new Error('not found'), { response: { status: 404 } });
    },
    events, timers, clock,
  });

  (module.LiveSyncWatcher as () => unknown)();
  const cleanup = effects[0]() as () => void;
  await flush();

  assert.equal(headCalls, 1);
  assert.equal(timers.pendingCount(), 0);
  cleanup();
});

test('LiveSyncWatcher backs off exponentially after transient head errors', async () => {
  const timers = createTimerHarness();
  const events = createEvents();
  const clock = createClock();
  const sync = createLiveSyncFakes({ desktop: false });
  let headCalls = 0;
  const { module, effects } = loadWatcher({
    desktop: false, syncModule: sync,
    checkSyncHead: async () => {
      headCalls += 1;
      throw Object.assign(new Error('busy'), { response: { status: 503 } });
    },
    events, timers, clock,
  });

  (module.LiveSyncWatcher as () => unknown)();
  const cleanup = effects[0]() as () => void;
  await flush();

  assert.equal(headCalls, 1);
  assert.deepEqual(timers.delays(), [20_000]);

  timers.runNext();
  await flush();
  assert.deepEqual(timers.delays(), [30_000]);

  timers.runNext();
  await flush();
  assert.deepEqual(timers.delays(), [30_000]);

  timers.runNext();
  await flush();
  assert.deepEqual(timers.delays(), [30_000]);

  timers.runNext();
  await flush();
  assert.deepEqual(timers.delays(), [30_000]);
  assert.equal(headCalls, 5);

  cleanup();
});

test('LiveSyncWatcher polls desktop status and triggers a sync on focus and online', async () => {
  const timers = createTimerHarness();
  const events = createEvents();
  const clock = createClock();
  const snapshot = { ...baseline, desktopMode: true };
  const sync = createLiveSyncFakes({ desktop: true, snapshot: () => snapshot });
  const statusCalls: ({ active?: boolean } | undefined)[] = [];
  let triggerCalls = 0;
  const status = snapshot;
  const { module, effects } = loadWatcher({
    desktop: true, syncModule: sync,
    getSyncStatus: async (statusOptions?: { active?: boolean }) => { statusCalls.push(statusOptions); return status; },
    triggerSyncNow: async () => { triggerCalls += 1; return { ...status, lastSyncedAt: 'sync-now' }; },
    events, timers, clock,
  });

  (module.LiveSyncWatcher as () => unknown)();
  const cleanup = effects[0]() as () => void;
  await flush();

  assert.equal(statusCalls.length, 1);
  assert.equal(statusCalls[0]?.active, true);
  assert.equal(sync.published.length, 1);
  assert.deepEqual(timers.delays(), [1_200]);

  events.emitWindow('focus');
  await flush();
  assert.equal(triggerCalls, 1);
  assert.ok(sync.published.some((entry) => entry.status?.lastSyncedAt === 'sync-now'));

  clock.advance(1_000);
  events.emitWindow('online');
  await flush();
  assert.equal(triggerCalls, 2);

  events.document.visibilityState = 'hidden';
  events.emitDocument('visibilitychange');
  assert.deepEqual(timers.delays(), [10_000]);

  timers.runNext();
  await flush();
  assert.equal(statusCalls.at(-1)?.active, false);

  cleanup();
});

test('LiveSyncWatcher allows desktop focus nudges after 1500ms and queues focus during in-flight poll', async () => {
  const timers = createTimerHarness();
  const events = createEvents();
  const clock = createClock();
  const snapshot = { ...baseline, desktopMode: true };
  const sync = createLiveSyncFakes({ desktop: true, snapshot: () => snapshot });
  let resolveInitialPoll!: (value: SyncStatus) => void;
  let statusCalls = 0;
  let triggerCalls = 0;

  const { module, effects } = loadWatcher({
    desktop: true,
    syncModule: sync,
    getSyncStatus: () => {
      statusCalls += 1;
      if (statusCalls === 1) {
        return new Promise<SyncStatus>((resolve) => {
          resolveInitialPoll = resolve;
        });
      }
      return Promise.resolve(snapshot);
    },
    triggerSyncNow: async () => {
      triggerCalls += 1;
      return { ...snapshot, lastSyncedAt: `sync-${triggerCalls}` };
    },
    events,
    timers,
    clock,
  });

  (module.LiveSyncWatcher as () => unknown)();
  const cleanup = effects[0]() as () => void;
  await flush();
  assert.equal(statusCalls, 1);
  assert.equal(triggerCalls, 0);

  // Focus arrives while initial poll is still in flight; it must be queued instead of dropped.
  events.emitWindow('focus');
  await flush();
  assert.equal(triggerCalls, 0);

  resolveInitialPoll(snapshot);
  await flush();
  assert.equal(triggerCalls, 1);

  // Rapid focus before 1_500ms is debounced.
  clock.advance(1_000);
  events.emitWindow('focus');
  await flush();
  assert.equal(triggerCalls, 1);

  // Focus after 1_500ms triggers immediately (no longer blocked for 10 seconds).
  clock.advance(500);
  events.emitWindow('focus');
  await flush();
  assert.equal(triggerCalls, 2);

  cleanup();
});

test('LiveSyncWatcher keeps the last desktop status when polling fails', async () => {
  const timers = createTimerHarness();
  const events = createEvents();
  const clock = createClock();
  const snapshot = { ...baseline, desktopMode: true };
  const sync = createLiveSyncFakes({ desktop: true, snapshot: () => snapshot });
  const { module, effects } = loadWatcher({
    desktop: true, syncModule: sync,
    getSyncStatus: async () => { throw new Error('offline'); },
    events, timers, clock,
  });

  (module.LiveSyncWatcher as () => unknown)();
  const cleanup = effects[0]() as () => void;
  await flush();

  assert.equal(sync.published.length, 1);
  assert.equal(sync.published[0].options?.notifyOnChange, false);
  assert.equal(sync.published[0].status?.online, false);
  assert.equal(sync.published[0].status?.lastError, 'No pudimos consultar la sincronización. Revisa la conexión local.');

  cleanup();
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
    'lucide-react': lucideMock,
    '@/lib/auth-context': { useAuth: () => ({ user: { role: 'ADMIN' } }) },
    '@/lib/api/sync': { DEFAULT_CLOUD_API_URL: 'https://cloud.example' },
    '@/lib/desktop-updater': updaterMock,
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
      'lucide-react': lucideMock,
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
      '@/lib/desktop-updater': updaterMock,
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

test('LiveSyncWatcher checks desktop updates silently on focus/online/visibility and respects cooldown', async () => {
  const timers = createTimerHarness();
  const events = createEvents();
  const clock = createClock();
  const snapshot = { ...baseline, desktopMode: true };
  const sync = createLiveSyncFakes({ desktop: true, snapshot: () => snapshot });
  const updateCalls: (boolean | undefined)[] = [];
  let updateState: { state: string } | null = { state: 'idle' };

  const { module, effects } = loadWatcher({
    desktop: true,
    syncModule: sync,
    updater: {
      hasTauriUpdaterBridge: () => true,
      getDesktopUpdateSnapshot: () => updateState,
      checkForDesktopUpdate: async (manual?: boolean) => {
        updateCalls.push(manual);
        return null;
      },
    },
    events,
    timers,
    clock,
  });

  (module.LiveSyncWatcher as () => unknown)();
  const cleanup = effects[0]() as () => void;
  await flush();
  assert.deepEqual(updateCalls, []);

  // First focus triggers an immediate silent check.
  events.emitWindow('focus');
  await flush();
  assert.deepEqual(updateCalls, [false]);

  // Within the 3-minute cooldown, online/visibility/focus must not re-check.
  clock.advance(60_000);
  events.emitWindow('online');
  events.emitDocument('visibilitychange');
  events.emitWindow('focus');
  await flush();
  assert.deepEqual(updateCalls, [false]);

  // After the 3-minute cooldown expires, focus checks again when idle.
  clock.advance(120_000);
  events.emitWindow('focus');
  await flush();
  assert.deepEqual(updateCalls, [false, false]);

  // Skip while an update is already available/checking/downloading/installing.
  for (const state of ['checking', 'downloading', 'installing', 'available']) {
    updateState = { state };
    clock.advance(180_000);
    events.emitWindow('focus');
    await flush();
  }
  assert.deepEqual(updateCalls, [false, false]);

  // Skip when offline or hidden.
  updateState = { state: 'up_to_date' };
  events.navigator.onLine = false;
  clock.advance(180_000);
  events.emitWindow('focus');
  await flush();
  assert.deepEqual(updateCalls, [false, false]);

  events.navigator.onLine = true;
  events.document.visibilityState = 'hidden';
  events.emitDocument('visibilitychange');
  await flush();
  assert.deepEqual(updateCalls, [false, false]);

  // Resumes when visible and online again.
  events.document.visibilityState = 'visible';
  events.emitDocument('visibilitychange');
  await flush();
  assert.deepEqual(updateCalls, [false, false, false]);

  cleanup();
});
