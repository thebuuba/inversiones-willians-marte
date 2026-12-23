import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import ts from 'typescript';
import {
  clearClientCache,
  matchesInvalidationEvent,
  revalidateClientCache,
  revalidateClientCacheKey,
  revalidateClientCachePrefix,
  subscribeClientCacheInvalidation,
} from './client-cache.ts';

const hookSource = readFileSync(new URL('./use-client-cache.ts', import.meta.url), 'utf8');

function createHookHarness() {
  const states: unknown[] = [];
  let cursor = 0;
  const cleanups: Array<(() => void) | undefined> = [];
  const effectDeps: Array<readonly unknown[] | undefined> = [];
  const pendingEffects: Array<{ index: number; effect: () => void | (() => void); deps?: readonly unknown[] }> = [];

  const react = {
    useState: (initial: unknown) => {
      const index = cursor++;
      if (!(index in states)) {
        states[index] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
      }
      const setter = (value: unknown) => {
        states[index] = typeof value === 'function' ? (value as (prev: unknown) => unknown)(states[index]) : value;
      };
      return [states[index], setter];
    },
    useEffect: (effect: () => void | (() => void), deps?: readonly unknown[]) => {
      const index = cursor++;
      const prev = effectDeps[index];
      const changed = !prev || !deps || deps.length !== prev.length || deps.some((dep, i) => !Object.is(dep, prev[i]));
      if (changed) {
        pendingEffects.push({ index, effect, deps });
      }
    },
    useCallback: (fn: unknown) => fn,
    useRef: (initial: unknown) => {
      const index = cursor++;
      if (!(index in states)) states[index] = { current: initial };
      return states[index];
    },
  };

  const testModule = { exports: {} as Record<string, unknown> };
  const compiled = ts.transpileModule(hookSource, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
  }).outputText;

  runInNewContext(compiled, {
    module: testModule,
    exports: testModule.exports,
    require: (name: string) => {
      if (name === 'react') return react;
      if (name === './client-cache') {
        return {
          matchesInvalidationEvent,
          subscribeClientCacheInvalidation,
          fetchClientCache: () => Promise.resolve(null),
          invalidateClientCache: () => undefined,
          readClientCache: () => null,
          revalidateClientCacheKey,
          revalidateClientCachePrefix,
        };
      }
      if (name === './network-status') {
        return { emitNetworkEvent: () => undefined, STALE_DATA_EVENT: 'stale' };
      }
      throw new Error(`Unexpected import: ${name}`);
    },
  });

  const runHook = testModule.exports.useCacheRevalidationVersion as (
    keys: string | readonly string[],
  ) => number;

  const render = (keys: string | readonly string[]) => {
    cursor = 0;
    const version = runHook(keys);
    while (pendingEffects.length > 0) {
      const item = pendingEffects.shift()!;
      cleanups[item.index]?.();
      effectDeps[item.index] = item.deps;
      const cleanup = item.effect();
      cleanups[item.index] = typeof cleanup === 'function' ? cleanup : undefined;
    }
    return version;
  };

  const unmount = () => {
    for (const cleanup of cleanups) cleanup?.();
  };

  return { render, unmount };
}

test('useCacheRevalidationVersion increments on global revalidate, matching key, and matching prefix', () => {
  clearClientCache();
  const harness = createHookHarness();
  try {
    assert.equal(harness.render('client:42'), 0);

    revalidateClientCache();
    assert.equal(harness.render('client:42'), 1);

    revalidateClientCacheKey('client:42');
    assert.equal(harness.render('client:42'), 2);

    revalidateClientCachePrefix('client:');
    assert.equal(harness.render('client:42'), 3);
  } finally {
    harness.unmount();
    clearClientCache();
  }
});

test('useCacheRevalidationVersion ignores clear and unrelated keys or prefixes', () => {
  clearClientCache();
  const harness = createHookHarness();
  try {
    assert.equal(harness.render(['investor:1', 'investment:']), 0);

    revalidateClientCacheKey('investor:2');
    revalidateClientCacheKey('client:1');
    revalidateClientCachePrefix('loan:');
    clearClientCache();
    assert.equal(harness.render(['investor:1', 'investment:']), 0);

    revalidateClientCachePrefix('investment:');
    assert.equal(harness.render(['investor:1', 'investment:']), 1);

    revalidateClientCacheKey('investor:1');
    assert.equal(harness.render(['investor:1', 'investment:']), 2);
  } finally {
    harness.unmount();
    clearClientCache();
  }
});

test('useCacheRevalidationVersion does not subscribe when given an empty key list', () => {
  clearClientCache();
  const harness = createHookHarness();
  try {
    assert.equal(harness.render([]), 0);
    revalidateClientCache();
    assert.equal(harness.render([]), 0);
  } finally {
    harness.unmount();
    clearClientCache();
  }
});
