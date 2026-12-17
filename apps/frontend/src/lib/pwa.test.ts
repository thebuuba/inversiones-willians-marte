import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import manifest from '../app/manifest.ts';

test('pwa manifest uses installable standalone settings', () => {
  const data = manifest();

  assert.equal(data.name, 'Inversiones Willians Marte');
  assert.equal(data.short_name, 'Inversiones');
  assert.equal(data.start_url, '/inicio');
  assert.equal(data.display, 'standalone');
  assert.equal(data.background_color, '#FAF8F5');
  assert.equal(data.theme_color, '#0d7d55');
  assert.equal(
    data.icons?.some((icon) => icon.src === '/icons/icon-192.png' && icon.sizes === '192x192'),
    true,
  );
  assert.equal(
    data.icons?.some((icon) => icon.src === '/icons/icon-512.png' && icon.sizes === '512x512'),
    true,
  );
});

test('service worker keeps api requests out of shell cache', async () => {
  const sw = await readFile(new URL('../../public/sw.js', import.meta.url), 'utf8');

  assert.match(sw, /const CACHE_NAME = 'inversiones-shell-v4'/);
  assert.match(sw, /'\/offline'/);
  assert.doesNotMatch(sw, /'\/inicio'/);
  assert.doesNotMatch(sw, /cache\.put\(request/);
  assert.match(sw, /url\.pathname\.startsWith\('\/api\/'\)/);
  assert.match(sw, /url\.pathname\.startsWith\('\/_next\/'\)/);
  assert.match(sw, /url\.pathname\.startsWith\('\/captura-'\)/);
});

test('development unregisters service workers so localhost never serves stale bundles', async () => {
  const register = await readFile(
    new URL('../components/pwa/service-worker-register.tsx', import.meta.url),
    'utf8',
  );

  assert.match(register, /process\.env\.NODE_ENV !== 'production'/);
  assert.match(register, /registration\.unregister\(\)/);
  assert.match(register, /caches\.delete\(key\)/);
  assert.match(register, /register\('\/sw\.js\?v=4'\)/);
});

test('desktop runtimes remove service workers and caches before registration', async (t) => {
  const source = await readFile(
    new URL('../components/pwa/service-worker-register.tsx', import.meta.url),
    'utf8',
  );
  const executable = source
    .replace("import { useEffect } from 'react';", '')
    .replace('export function ServiceWorkerRegister()', 'function ServiceWorkerRegister()');

  for (const scenario of [
    { name: 'desktop build', desktop: 'true', hostname: 'app.example.com', tauri: false },
    { name: 'Tauri webview', desktop: undefined, hostname: 'app.example.com', tauri: true },
    { name: 'loopback origin', desktop: undefined, hostname: '127.0.0.1', tauri: false },
    { name: 'desktop without service worker API', desktop: 'true', hostname: '127.0.0.1', tauri: false, noServiceWorker: true },
    { name: 'web production', desktop: undefined, hostname: 'app.example.com', tauri: false },
  ]) {
    await t.test(scenario.name, async () => {
      const actions: string[] = [];
      const cacheStorage = {
        async keys() { return ['old-shell']; },
        async delete(key: string) { actions.push(`delete:${key}`); return true; },
      };
      const serviceWorker = {
        async getRegistrations() {
          return [{ async unregister() { actions.push('unregister'); return true; } }];
        },
        async register(url: string) { actions.push(`register:${url}`); },
      };
      runInNewContext(`${executable}\nServiceWorkerRegister();`, {
        useEffect: (effect: () => void) => effect(),
        process: { env: { NODE_ENV: 'production', NEXT_PUBLIC_DESKTOP: scenario.desktop } },
        navigator: scenario.noServiceWorker ? {} : { serviceWorker },
        window: {
          location: { hostname: scenario.hostname, protocol: 'https:' },
          caches: cacheStorage,
          ...(scenario.tauri ? { __TAURI_INTERNALS__: {} } : {}),
        },
        caches: cacheStorage,
      });
      await new Promise<void>((resolve) => setImmediate(resolve));

      if (scenario.name === 'web production') {
        assert.deepEqual(actions, ['register:/sw.js?v=4']);
      } else {
        assert.equal(actions.some((action) => action.startsWith('register:')), false);
        assert.ok(actions.includes('delete:old-shell'));
        assert.equal(actions.includes('unregister'), !scenario.noServiceWorker);
      }
    });
  }
});

async function createFaceDetectorHarness(options: {
  localModel: 'present' | 'missing' | 'unavailable';
  localWasmFailure?: boolean;
  detectorFailures?: number;
}) {
  const source = await readFile(new URL('./face-crop.ts', import.meta.url), 'utf8');
  const constants = source.slice(source.indexOf('const MEDIAPIPE_VERSION'), source.indexOf('export interface'));
  const detectorSource = source
    .slice(source.indexOf('async function getFaceDetector()'), source.indexOf('\nfunction loadImage('))
    .replace("await import('@mediapipe/tasks-vision')", 'mediaPipe')
    .replace('(...args: unknown[])', '(...args)')
    .replace('(error: unknown)', '(error)');
  const actions: string[] = [];
  const detector = {};
  let failures = options.detectorFailures ?? 0;
  const originalConsoleError = () => {};
  const consoleMock = { error: originalConsoleError };
  const getDetector = runInNewContext(
    `${constants}\nlet detectorPromise;\n${detectorSource}\ngetFaceDetector;`,
    {
      console: consoleMock,
      isMediaPipeInfoMessage: () => false,
      fetch: async (url: string, init: RequestInit) => {
        actions.push(`${init.method}:${url}`);
        if (options.localModel === 'unavailable') throw new Error('offline');
        return { ok: options.localModel === 'present' };
      },
      mediaPipe: {
        FilesetResolver: {
          async forVisionTasks(url: string) {
            actions.push(`wasm:${url}`);
            if (options.localWasmFailure && url.startsWith('/')) throw new Error('missing WASM');
            return {};
          },
        },
        FaceDetector: {
          async createFromOptions(_vision: unknown, config: { baseOptions: { modelAssetPath: string } }) {
            actions.push(`model:${config.baseOptions.modelAssetPath}`);
            if (failures-- > 0) throw new Error('detector unavailable');
            return detector;
          },
        },
      },
    },
  ) as () => Promise<object>;
  return { getDetector, detector, actions, consoleMock, originalConsoleError };
}

test('face detector prefers staged assets and reuses the initialized detector', async () => {
  const harness = await createFaceDetectorHarness({ localModel: 'present' });
  assert.equal(await harness.getDetector(), harness.detector);
  assert.equal(await harness.getDetector(), harness.detector);
  assert.deepEqual(harness.actions, [
    'HEAD:/mediapipe/blaze_face_short_range.tflite',
    'wasm:/mediapipe/wasm',
    'model:/mediapipe/blaze_face_short_range.tflite',
  ]);
  assert.equal(harness.consoleMock.error, harness.originalConsoleError);
});

test('face detector falls back to CDN when local assets cannot load', async (t) => {
  for (const options of [
    { localModel: 'missing' as const },
    { localModel: 'unavailable' as const },
    { localModel: 'present' as const, localWasmFailure: true },
    { localModel: 'present' as const, detectorFailures: 1 },
  ]) {
    await t.test(JSON.stringify(options), async () => {
      const harness = await createFaceDetectorHarness(options);
      assert.equal(await harness.getDetector(), harness.detector);
      assert.ok(harness.actions.some((action) => action.startsWith('wasm:https://cdn.jsdelivr.net/')));
      assert.ok(harness.actions.some((action) => action.startsWith('model:https://storage.googleapis.com/')));
      assert.equal(harness.consoleMock.error, harness.originalConsoleError);
    });
  }
});

test('face detector retries after failed initialization instead of retaining a rejected promise', async () => {
  const harness = await createFaceDetectorHarness({ localModel: 'missing', detectorFailures: 1 });
  await assert.rejects(harness.getDetector(), /detector unavailable/);
  assert.equal(harness.consoleMock.error, harness.originalConsoleError);
  assert.equal(await harness.getDetector(), harness.detector);
  assert.equal(harness.actions.filter((action) => action.startsWith('HEAD:')).length, 2);
});

test('iPhone install guidance explains the manual Safari flow', async () => {
  const hint = await readFile(
    new URL('../components/pwa/ios-install-hint.tsx', import.meta.url),
    'utf8',
  );

  assert.match(hint, /iphone\|ipad\|ipod/i);
  assert.match(hint, /display-mode: standalone/);
  assert.match(hint, /Añadir a pantalla de inicio/);
  assert.match(hint, /safe-area-inset-bottom/);
});
