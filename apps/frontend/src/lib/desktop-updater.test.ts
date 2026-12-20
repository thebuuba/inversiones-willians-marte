import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DESKTOP_UPDATE_EVENT,
  checkForDesktopUpdate,
  getDesktopUpdateSnapshot,
  hasTauriUpdaterBridge,
  installDesktopUpdate,
  normalizeDesktopUpdateStatus,
  publishDesktopUpdateStatus,
  resetDesktopUpdateStore,
  subscribeDesktopUpdateStatus,
  type DesktopUpdateState,
  type DesktopUpdateStatus,
} from './desktop-updater';

function withMockTauri(
  tauri: unknown,
  fn: () => Promise<void> | void,
): Promise<void> {
  const globalRecord = globalThis as unknown as { window?: unknown };
  const hadWindow = 'window' in globalRecord;
  const previousWindow = globalRecord.window;
  globalRecord.window = tauri ? { __TAURI__: tauri } : {};
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      resetDesktopUpdateStore();
      if (hadWindow) {
        globalRecord.window = previousWindow;
      } else {
        delete globalRecord.window;
      }
    });
}

test('normalizeDesktopUpdateStatus accepts all 8 states, clamps progress and rejects invalid shapes', () => {
  const states: DesktopUpdateState[] = [
    'idle',
    'checking',
    'available',
    'downloading',
    'installing',
    'up_to_date',
    'error',
    'check_error',
  ];

  for (const state of states) {
    const normalized = normalizeDesktopUpdateStatus({
      state,
      currentVersion: ' 0.1.7 ',
      version: ' 0.1.8 ',
      notes: ' Mejoras de rendimiento ',
      progress: 42.6,
      error: ' ',
    });
    assert.deepEqual(normalized, {
      state,
      currentVersion: '0.1.7',
      version: '0.1.8',
      notes: 'Mejoras de rendimiento',
      progress: 43,
      error: null,
    });
  }

  assert.equal(normalizeDesktopUpdateStatus({ state: 'downloading', progress: -10 })?.progress, 0);
  assert.equal(normalizeDesktopUpdateStatus({ state: 'downloading', progress: 140 })?.progress, 100);
  assert.equal(normalizeDesktopUpdateStatus({ state: 'downloading', progress: Number.NaN })?.progress, null);
  assert.equal(normalizeDesktopUpdateStatus({ state: 'bogus' }), null);
  assert.equal(normalizeDesktopUpdateStatus(null), null);
  assert.equal(normalizeDesktopUpdateStatus('available'), null);
});

test('hasTauriUpdaterBridge and updater actions no-op cleanly outside Tauri', async () => {
  await withMockTauri(null, async () => {
    assert.equal(hasTauriUpdaterBridge(), false);
    assert.equal(await checkForDesktopUpdate(true), null);
    assert.equal(await installDesktopUpdate(), null);
  });
});

test('subscribeDesktopUpdateStatus wires Tauri events, initial query, check and install commands', async () => {
  const calls: Array<{ cmd: string; args?: Record<string, unknown> }> = [];
  let eventHandler: ((event: { payload: unknown }) => void) | null = null;
  let unlistenCount = 0;

  const mockTauri = {
    core: {
      invoke: async (cmd: string, args?: Record<string, unknown>) => {
        calls.push({ cmd, args });
        if (cmd === 'get_update_status') {
          return {
            state: 'idle',
            currentVersion: '0.1.7',
            version: null,
            notes: null,
            progress: null,
            error: null,
          };
        }
        if (cmd === 'check_for_update') {
          return {
            state: 'available',
            currentVersion: '0.1.7',
            version: '0.1.8',
            notes: 'Nuevas mejoras de velocidad',
            progress: null,
            error: null,
          };
        }
        if (cmd === 'install_update') {
          return {
            state: 'downloading',
            currentVersion: '0.1.7',
            version: '0.1.8',
            notes: 'Nuevas mejoras de velocidad',
            progress: 0,
            error: null,
          };
        }
        throw new Error(`Unexpected command ${cmd}`);
      },
    },
    event: {
      listen: async (event: string, handler: (event: { payload: unknown }) => void) => {
        assert.equal(event, DESKTOP_UPDATE_EVENT);
        eventHandler = handler;
        return () => {
          unlistenCount += 1;
        };
      },
    },
  };

  await withMockTauri(mockTauri, async () => {
    assert.equal(hasTauriUpdaterBridge(), true);
    const seen: Array<DesktopUpdateStatus | null> = [];
    const unsubscribe = subscribeDesktopUpdateStatus((status) => {
      seen.push(status);
    });

    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(calls[0]?.cmd, 'get_update_status');
    assert.equal(getDesktopUpdateSnapshot()?.currentVersion, '0.1.7');

    const checked = await checkForDesktopUpdate(true);
    assert.equal(checked?.state, 'available');
    assert.equal(checked?.version, '0.1.8');
    assert.deepEqual(calls[1], { cmd: 'check_for_update', args: { manual: true } });

    const installing = await installDesktopUpdate();
    assert.equal(installing?.state, 'downloading');
    assert.equal(calls[2]?.cmd, 'install_update');

    eventHandler?.({
      payload: {
        state: 'downloading',
        currentVersion: '0.1.7',
        version: '0.1.8',
        notes: null,
        progress: 64,
        error: null,
      },
    });
    assert.equal(getDesktopUpdateSnapshot()?.progress, 64);
    assert.ok(seen.some((item) => item?.progress === 64));

    publishDesktopUpdateStatus(null);
    assert.equal(getDesktopUpdateSnapshot(), null);

    unsubscribe();
    assert.equal(unlistenCount, 1);
  });
});

test('manual check failure emits check_error and install failure emits error without throwing', async () => {
  const mockTauri = {
    core: {
      invoke: async () => {
        throw new Error('network down');
      },
    },
  };

  await withMockTauri(mockTauri, async () => {
    const checkResult = await checkForDesktopUpdate(true);
    assert.equal(checkResult?.state, 'check_error');
    assert.ok(checkResult?.error);

    const installResult = await installDesktopUpdate();
    assert.equal(installResult?.state, 'error');
    assert.ok(installResult?.error);
  });
});
