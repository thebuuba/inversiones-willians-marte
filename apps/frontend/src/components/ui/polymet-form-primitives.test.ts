import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('./polymet-form-primitives.tsx', import.meta.url), 'utf8');

test('uses rounded-panel for form sections and no hardcoded card radii', () => {
  assert.match(source, /rounded-panel/);
  assert.doesNotMatch(source, /rounded-\[24px\]/);
  assert.doesNotMatch(source, /rounded-\[28px\]/);
  assert.doesNotMatch(source, /rounded-\[30\.8px\]/);
});

test('uses rounded-full for pill groups and circular icon badges', () => {
  assert.match(source, /PolymetPillGroup[\s\S]*rounded-full/);
  assert.match(source, /size-10 shrink-0 items-center justify-center rounded-full/);
});

test('contains no hardcoded hex color values', () => {
  assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}\b/);
});
