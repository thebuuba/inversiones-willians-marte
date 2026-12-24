import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { resolveRouteSkeleton } from '../ui/route-skeleton.ts';

const source = readFileSync(new URL('./app-shell.tsx', import.meta.url), 'utf8');

test('keeps both mobile capture flows public without requiring login', () => {
  assert.match(source, /['"]\/captura-documento\/['"]/);
  assert.match(source, /['"]\/captura-foto-cliente\/['"]/);
});

test('renders the system-wide search inside the desktop topbar', () => {
  assert.match(source, /fixed right-0 top-0/);
  assert.match(source, /<GlobalSearch \/>/);
});

test('labels every supported global-search role', () => {
  const searchSource = readFileSync(new URL('./global-search.tsx', import.meta.url), 'utf8');
  assert.match(searchSource, /CLIENT: 'Cliente'/);
  assert.match(searchSource, /LOAN: 'Préstamo'/);
  assert.match(searchSource, /INVESTOR: 'Inversionista'/);
  assert.match(searchSource, /BORROWER: 'Prestatario'/);
});

test('omits the legacy topbar Cobrar shortcut button and renders the upgraded profile menu', () => {
  assert.doesNotMatch(source, /⌘J|handleCollectShortcut/);
  assert.doesNotMatch(source, /href="\/prestamos\/cobrar"/);
  assert.match(source, /getUserInitial\(/);
  assert.doesNotMatch(source, /getUserInitials|ChevronDown/);
  assert.match(source, /rounded-full/);
  assert.match(source, /aria-haspopup="menu"/);
  assert.match(source, /Cerrar sesión/);
});

test('resolves the current route skeleton instead of hardcoding the dashboard variant', () => {
  assert.match(source, /resolveRouteSkeleton\(pathname\)/);
  assert.match(source, /variant=\{routeSkeleton\.variant\}/);
  assert.match(source, /tone=\{routeSkeleton\.tone\}/);
  assert.match(source, /label=\{routeSkeleton\.label\}/);
  assert.doesNotMatch(source, /<PagePanelSkeleton\s+variant=["']dashboard["']/);
});

test('maps application routes to their expected skeleton variant and tone', () => {
  const cases = [
    ['/inicio', 'dashboard', 'client'],
    ['/prestamos', 'kpi-directory', 'client'],
    ['/prestamos/cobrar', 'form', 'collection'],
    ['/prestamos/42', 'detail', 'client'],
    ['/prestamos/42/editar', 'form', 'client'],
    ['/clientes', 'kpi-directory', 'client'],
    ['/clientes/7', 'detail', 'client'],
    ['/inversionistas', 'kpi-directory', 'investor'],
    ['/inversionistas/1', 'detail', 'investor'],
    ['/caja', 'cash', 'collection'],
    ['/carteras', 'card-grid', 'client'],
    ['/carteras/abc', 'detail', 'client'],
    ['/cobranza', 'cobranza', 'collection'],
    ['/nomina', 'hero-kpi-table', 'collection'],
    ['/reportes', 'reports', 'client'],
    ['/solicitudes', 'directory', 'client'],
    ['/configuracion', 'form', 'client'],
  ] as const;

  for (const [pathname, variant, tone] of cases) {
    const resolved = resolveRouteSkeleton(pathname);
    assert.deepEqual(
      { variant: resolved.variant, tone: resolved.tone },
      { variant, tone },
      pathname,
    );
  }
});
