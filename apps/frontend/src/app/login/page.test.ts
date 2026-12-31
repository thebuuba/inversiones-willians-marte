import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('./page.tsx', import.meta.url), 'utf8');

test('login screen uses Polymet Fintech tokens without legacy black CTAs or hardcoded hex colors', () => {
  assert.match(source, /rounded-panel/);
  assert.match(source, /rounded-full/);
  assert.match(source, /iwm-liquidity-gradient/);
  assert.match(source, /bg-action-primary/);
  assert.doesNotMatch(source, /bg-text-primary/);
  assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}\b/);
});

test('login screen preserves auth flow, cache pre-warming, autocomplete, and help guidance', () => {
  assert.match(source, /autoComplete="username"/);
  assert.match(source, /autoComplete="current-password"/);
  assert.match(source, /fetchClientCache/);
  assert.match(source, /getDashboardOverview/);
  assert.match(source, /¿Olvidaste tu contraseña\?/);
  assert.match(source, /Contactar soporte/);
});

test('login screen never hijacks users to setup', () => {
  assert.doesNotMatch(source, /router\.replace\(['"]\/setup['"]\)/);
  assert.doesNotMatch(source, /getSetupStatus/);
});
