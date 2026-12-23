import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('./count-in-cash-toggle.tsx', import.meta.url), 'utf8');

test('renders exact Polymet copy for in, out and inactive states', () => {
  assert.match(source, /Contar en caja/);
  assert.match(source, /direction === 'in' \? 'Suma en caja' : 'Resta de caja'/);
  assert.match(source, /No cuenta en caja/);
});

test('uses Polymet tokens without hardcoded hex, bg-black, bg-text-primary, or alert()', () => {
  assert.match(source, /border-state-warning\/40 bg-state-warning-bg\/70/);
  assert.match(source, /bg-primary-soft px-2\.5 py-0\.5 text-xs font-semibold text-primary/);
  assert.match(source, /bg-card px-2\.5 py-0\.5 text-xs font-semibold text-state-warning/);
  assert.match(source, /peer sr-only/);
  assert.match(source, /aria-hidden="true"/);
  assert.match(source, /peer-focus-visible:outline-2/);
  assert.doesNotMatch(source, /bg-text-primary|bg-black|alert\s*\(/);
  assert.doesNotMatch(source, /#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})\b/i);
  assert.doesNotMatch(source, /\uFFFD|\u00C3[\u00A1\u00A9\u00AD\u00B3\u00BA\u00B1]|\u00E2\u20AC/);
});

test('wires accessible checkbox props for checked, onChange and disabled', () => {
  assert.match(source, /type="checkbox"/);
  assert.match(source, /checked=\{checked\}/);
  assert.match(source, /onChange=\{\(event\) => onChange\(event\.target\.checked\)\}/);
  assert.match(source, /disabled=\{disabled\}/);
});
