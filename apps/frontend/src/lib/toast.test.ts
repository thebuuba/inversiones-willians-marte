import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearToasts,
  DEFAULT_TOAST_DURATIONS,
  dismissToast,
  getToastsSnapshot,
  MAX_VISIBLE_TOASTS,
  pauseToast,
  resumeToast,
  subscribeToasts,
  toast,
  type ToastItem,
} from './toast.ts';

test('toast helpers publish all tones with expected defaults and notify subscribers', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  clearToasts();

  const history: ToastItem[][] = [];
  const unsubscribe = subscribeToasts((items) => {
    history.push(items);
  });

  // Initial emission is empty.
  assert.deepEqual(history, [[]]);

  toast.success('  Pago registrado  ', { title: 'Cobro', description: 'Recibo #12' });
  toast.info('Sincronizando datos', { icon: 'printer' });
  toast.warning('Revisa el monto');
  toast.error('No se pudo guardar');

  const snapshot = getToastsSnapshot();
  assert.equal(snapshot.length, 4);
  assert.equal(snapshot[0]?.tone, 'success');
  assert.equal(snapshot[0]?.message, 'Pago registrado');
  assert.equal(snapshot[0]?.title, 'Cobro');
  assert.equal(snapshot[0]?.description, 'Recibo #12');
  assert.equal(snapshot[0]?.durationMs, DEFAULT_TOAST_DURATIONS.success);
  assert.equal(snapshot[0]?.icon, 'default');

  assert.equal(snapshot[1]?.tone, 'info');
  assert.equal(snapshot[1]?.icon, 'printer');
  assert.equal(snapshot[1]?.durationMs, DEFAULT_TOAST_DURATIONS.info);

  assert.equal(snapshot[2]?.tone, 'warning');
  assert.equal(snapshot[2]?.durationMs, DEFAULT_TOAST_DURATIONS.warning);

  assert.equal(snapshot[3]?.tone, 'error');
  assert.equal(snapshot[3]?.durationMs, DEFAULT_TOAST_DURATIONS.error);

  unsubscribe();
  const countAfterUnsubscribe = history.length;
  toast.info('Silenciado');
  assert.equal(history.length, countAfterUnsubscribe);

  clearToasts();
});

test('in-place update by id preserves position and refreshes payload and timer', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  clearToasts();

  toast.info('Enviando recibo…', { id: 'job-1', icon: 'printer', durationMs: 2000 });
  toast.info('Otro aviso', { id: 'job-2', durationMs: 5000 });

  t.mock.timers.tick(1500);
  toast.success('Recibo impreso', { id: 'job-1', icon: 'printer', durationMs: 3000 });

  const snapshot = getToastsSnapshot();
  assert.equal(snapshot.length, 2);
  assert.equal(snapshot[0]?.id, 'job-1');
  assert.equal(snapshot[0]?.tone, 'success');
  assert.equal(snapshot[0]?.message, 'Recibo impreso');
  assert.equal(snapshot[0]?.closing, false);
  assert.equal(snapshot[1]?.id, 'job-2');

  // Old 2000ms timer must not have dismissed the updated toast.
  t.mock.timers.tick(1000);
  assert.equal(getToastsSnapshot().find((item) => item.id === 'job-1')?.closing, false);

  clearToasts();
});

test('caps visible toasts at MAX_VISIBLE_TOASTS by evicting oldest entries', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  clearToasts();

  for (let i = 1; i <= MAX_VISIBLE_TOASTS + 2; i += 1) {
    toast.info(`Mensaje ${i}`, { id: `t-${i}` });
  }

  const snapshot = getToastsSnapshot();
  assert.equal(snapshot.length, MAX_VISIBLE_TOASTS);
  assert.deepEqual(
    snapshot.map((item) => item.id),
    ['t-3', 't-4', 't-5', 't-6'],
  );

  clearToasts();
});

test('auto-dismiss marks toast as closing before removing it after exit animation', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  clearToasts();

  const id = toast.success('Guardado', { durationMs: 1000 });
  t.mock.timers.tick(999);
  assert.equal(getToastsSnapshot().length, 1);
  assert.equal(getToastsSnapshot()[0]?.closing, false);

  t.mock.timers.tick(1);
  assert.equal(getToastsSnapshot().length, 1);
  assert.equal(getToastsSnapshot()[0]?.id, id);
  assert.equal(getToastsSnapshot()[0]?.closing, true);

  t.mock.timers.tick(199);
  assert.equal(getToastsSnapshot().length, 1);

  t.mock.timers.tick(1);
  assert.equal(getToastsSnapshot().length, 0);
});

test('pauseToast and resumeToast freeze and resume countdown accurately', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  clearToasts();

  const id = toast.warning('Atención', { durationMs: 2000 });

  t.mock.timers.tick(800);
  pauseToast(id);

  // Even after waiting longer than the original duration, paused toast remains visible.
  t.mock.timers.tick(5000);
  assert.equal(getToastsSnapshot().length, 1);
  assert.equal(getToastsSnapshot()[0]?.closing, false);

  resumeToast(id);
  // 1200ms remaining.
  t.mock.timers.tick(1199);
  assert.equal(getToastsSnapshot()[0]?.closing, false);

  t.mock.timers.tick(1);
  assert.equal(getToastsSnapshot()[0]?.closing, true);

  t.mock.timers.tick(200);
  assert.equal(getToastsSnapshot().length, 0);
});

test('dismissToast starts closing transition and clearToasts removes all immediately', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  clearToasts();

  const first = toast.info('Uno', { durationMs: 10000 });
  toast.error('Dos', { durationMs: 10000 });

  dismissToast(first);
  // Repeated dismiss is a no-op while closing.
  dismissToast(first);
  assert.equal(getToastsSnapshot().find((item) => item.id === first)?.closing, true);

  t.mock.timers.tick(200);
  assert.equal(getToastsSnapshot().length, 1);

  clearToasts();
  assert.equal(getToastsSnapshot().length, 0);
});
