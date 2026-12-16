import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const dialogSource = readFileSync(
  new URL('./investor-payment-dialog.tsx', import.meta.url),
  'utf8',
);
const formSource = readFileSync(
  new URL('./register-investor-payment-page.tsx', import.meta.url),
  'utf8',
);

test('investor payment dialog uses Polymet rounded-[20px] modal and hero gradient header', () => {
  assert.match(dialogSource, /rounded-\[20px\]/);
  assert.match(dialogSource, /iwm-investor-hero-gradient/);
  assert.match(dialogSource, /Mesa completa/);
  assert.match(dialogSource, /whitespace-nowrap/);
  assert.match(dialogSource, /rounded-full/);
  assert.doesNotMatch(dialogSource, /#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})\b/i);
  assert.doesNotMatch(dialogSource, /bg-text-primary/);
});

test('investor payment form uses Polymet Teal pills and filled inputs without legacy black buttons', () => {
  assert.doesNotMatch(formSource, /bg-text-primary/);
  assert.doesNotMatch(formSource, /#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})\b/i);
  assert.match(formSource, /iwm-liquidity-gradient/);
  assert.match(formSource, /rounded-full/);
});

test('payment modal and form contain clean UTF-8 Spanish text without alert()', () => {
  assert.doesNotMatch(dialogSource, /\uFFFD|\u00C3[\u00A1\u00A9\u00AD\u00B3\u00BA\u00B1]|\u00E2\u20AC|alert\(/);
  assert.doesNotMatch(formSource, /\uFFFD|\u00C3[\u00A1\u00A9\u00AD\u00B3\u00BA\u00B1]|\u00E2\u20AC|alert\(/);
});
