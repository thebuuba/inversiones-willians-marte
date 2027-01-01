import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('./sidebar.tsx', import.meta.url), 'utf8');

test('sidebar keeps role-scoped links, real counters, cache timings and agenda matching', () => {
  assert.match(source, /canAny\(item.requiredAnyPermissions\)/);
  assert.match(source, /getRequestsCount\('PENDING'\)/);
  assert.match(source, /getCollectionCount/);
  assert.match(source, /300_000/);
  assert.match(source, /120_000/);
  assert.match(source, /href === '\/cobranza' && pathname === '\/agenda'/);
  assert.match(source, /pathname.startsWith\(`\$\{href\}\/`\)/);
  assert.match(source, /onFocus=\{\(\) => \{\s*if \(!active\) prefetchRouteData/);
  assert.match(source, /onMouseEnter=\{\(\) => \{\s*if \(!active\) prefetchRouteData/);
});

test('collapsed navigation exposes count tooltips to pointer and keyboard users', () => {
  assert.match(source, /aria-label=\{compact \? accessibleLabel : undefined\}/);
  assert.match(source, /aria-describedby=\{compact \? tooltipId : undefined\}/);
  assert.match(source, /id=\{tooltipId\} role="tooltip"/);
  assert.match(source, /group-hover\/sidebar-item:opacity-100/);
  assert.match(source, /group-focus-visible\/sidebar-item:opacity-100/);
  assert.match(source, /motion-reduce:transition-none/);
  assert.match(source, /actionMotionClass/);
  assert.match(source, /w-\[72px\]/);
  assert.match(source, /w-\[216px\]/);
});

test('mobile navigation uses a modal focus scope, visible close and desktop resize cleanup', () => {
  assert.match(source, /<Dialog.Root open=\{mobileOpen\} onOpenChange=\{setMobileOpen\}/);
  assert.match(source, /<Dialog.Trigger asChild>/);
  assert.match(source, /<Dialog.Close aria-label="Cerrar menú"/);
  assert.match(source, /<Dialog.Title[^>]*>Menú principal<\/Dialog.Title>/);
  assert.match(source, /<Dialog.Description/);
  assert.match(source, /<Dialog.Overlay/);
  assert.match(source, /desktop.addEventListener\('change', closeOnDesktop\)/);
  assert.match(source, /desktop.removeEventListener\('change', closeOnDesktop\)/);
  assert.match(source, /onClick=\{\(\) => setMobileOpen\(false\)\}/);
  assert.match(source, /onClick=\{onCollapsedChange\}/);
});
