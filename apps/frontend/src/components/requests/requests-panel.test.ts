import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const panel = readFileSync(new URL('./requests-panel.tsx', import.meta.url), 'utf8');
const drawer = readFileSync(new URL('./request-detail-drawer.tsx', import.meta.url), 'utf8');
const modal = readFileSync(new URL('./new-request-modal.tsx', import.meta.url), 'utf8');

function assertCleanUtf8(source: string) {
  assert.doesNotMatch(source, /\uFFFD|\uFEFF|Ã|Â|â€|ðŸ/);
}

test('request detail renders as a centered floating Polymet modal, not a side drawer', () => {
  assert.match(drawer, /items-center justify-center/);
  assert.match(drawer, /rounded-\[20px\]/);
  assert.match(drawer, /iwm-client-hero-gradient/);
  assert.doesNotMatch(drawer, /justify-end/);
  assert.doesNotMatch(drawer, /x:\s*'100%'/);
});

test('requests panel keeps the luminous header, view switching, and decision flows', () => {
  assert.match(panel, /iwm-client-hero-gradient/);
  assert.match(panel, /setViewMode\('pipeline'\)/);
  assert.match(panel, /setViewMode\('list'\)/);
  assert.match(panel, /changeStatus\('approve'/);
  assert.match(panel, /changeStatus\('reject'/);
  assert.match(panel, /openEdit\(/);
  assert.match(panel, /openCreate\(/);
  assert.doesNotMatch(panel, /bg-text-primary/);
  assert.doesNotMatch(panel, /#[\da-f]{3,8}\b/i);
  assertCleanUtf8(panel);
});

test('requests panel removes filler copy, moves the view switcher into the search toolbar, and rings pipeline cards via focus-within', () => {
  assert.doesNotMatch(panel, /Selecciona una solicitud para ver su detalle\./);
  assert.doesNotMatch(panel, /Sin referencia ni teléfono/);
  const searchIndex = panel.indexOf('Buscar solicitudes');
  const heroEndIndex = panel.indexOf('</header>');
  const switcherIndex = panel.indexOf('Vista de solicitudes');
  assert.ok(searchIndex >= 0);
  assert.ok(heroEndIndex >= 0);
  assert.ok(switcherIndex > searchIndex, 'view switcher must appear after search input');
  assert.ok(switcherIndex > heroEndIndex, 'view switcher must live outside the hero header');
  assert.match(panel, /<article[^>]*focus-within:ring-2/);
  assertCleanUtf8(panel);
});

test('new request modal uses the luminous Polymet shell with clean tokens', () => {
  assert.match(modal, /iwm-client-hero-gradient/);
  assert.match(modal, /rounded-\[20px\]/);
  assert.doesNotMatch(modal, /bg-text-primary/);
  assert.doesNotMatch(modal, /#F4FAF6/i);
  assert.doesNotMatch(modal, /#[\da-f]{3,8}\b/i);
  assertCleanUtf8(modal);
});
