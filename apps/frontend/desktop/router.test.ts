import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { matchDesktopRoute, type DesktopRouteId } from './router.tsx';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'app');

const staticRoutes: Array<[string, DesktopRouteId]> = [
  ['/', 'root'],
  ['/login', 'login'],
  ['/setup', 'setup'],
  ['/offline', 'offline'],
  ['/inicio', 'inicio'],
  ['/clientes', 'clientes'],
  ['/clientes/nuevo', 'clientes-nuevo'],
  ['/prestamos', 'prestamos'],
  ['/prestamos/nuevo', 'prestamo-nuevo'],
  ['/prestamos/cobrar', 'prestamo-cobrar'],
  ['/nomina', 'nomina'],
  ['/cobranza', 'cobranza'],
  ['/agenda', 'agenda'],
  ['/caja', 'caja'],
  ['/carteras', 'carteras'],
  ['/inversionistas', 'inversionistas'],
  ['/inversionistas/nuevo', 'inversionista-nuevo'],
  ['/solicitudes', 'solicitudes'],
  ['/documentos', 'documentos'],
  ['/recibos', 'recibos'],
  ['/reportes', 'reportes'],
  ['/simulador', 'simulador'],
  ['/actividad', 'actividad'],
  ['/configuracion', 'configuracion'],
];

test('matches every static route', () => {
  for (const [pathname, id] of staticRoutes) {
    const match = matchDesktopRoute(pathname);
    assert.equal(match.id, id, `Expected ${pathname} to match ${id}`);
  }
});

test('redirects the root path to inicio', () => {
  const match = matchDesktopRoute('/');
  assert.equal(match.id, 'root');
  assert.equal(match.redirectTo, '/inicio');
});

test('matches dynamic routes with decoded params', () => {
  const clientMatch = matchDesktopRoute('/clientes/42');
  assert.equal(clientMatch.id, 'cliente-detalle');
  assert.deepEqual(clientMatch.params, { clientId: '42' });
  assert.equal(matchDesktopRoute('/clientes/42/editar').id, 'cliente-editar');
  assert.equal(matchDesktopRoute('/clientes/42/editar').params.clientId, '42');
  assert.equal(matchDesktopRoute('/prestamos/abc-123').id, 'prestamo-detalle');
  assert.equal(matchDesktopRoute('/prestamos/abc-123').params.id, 'abc-123');
  assert.equal(matchDesktopRoute('/prestamos/abc-123/editar').id, 'prestamo-editar');
  assert.equal(matchDesktopRoute('/prestamos/abc-123/editar').params.id, 'abc-123');
  assert.equal(matchDesktopRoute('/carteras/car-1').id, 'cartera-detalle');
  assert.equal(matchDesktopRoute('/carteras/car-1').params.id, 'car-1');
  assert.equal(matchDesktopRoute('/inversionistas/inv-person-1').id, 'inversionista-detalle');
  assert.equal(matchDesktopRoute('/inversionistas/inv-person-1').params.id, 'inv-person-1');
  assert.equal(matchDesktopRoute('/inversionistas/inv-1/pagar').id, 'inversionista-pagar');
  assert.deepEqual(matchDesktopRoute('/inversionistas/inv-1/pagar').params, { id: 'inv-1' });
  assert.equal(matchDesktopRoute('/inversiones/inv-1').id, 'inversion-detalle');
  assert.equal(matchDesktopRoute('/inversiones/inv-1').params.investmentId, 'inv-1');
  assert.equal(matchDesktopRoute('/captura-documento/tok').id, 'captura-documento');
  assert.equal(matchDesktopRoute('/captura-documento/tok').params.token, 'tok');
  assert.equal(matchDesktopRoute('/captura-foto-cliente/tok').id, 'captura-foto-cliente');
  assert.equal(matchDesktopRoute('/captura-foto-cliente/tok').params.token, 'tok');
  assert.equal(matchDesktopRoute('/captura-voucher-nomina/tok').id, 'captura-voucher-nomina');
  assert.equal(matchDesktopRoute('/captura-voucher-nomina/tok').params.token, 'tok');
});

test('decodes URL-encoded dynamic segments', () => {
  const documentMatch = matchDesktopRoute('/captura-documento/hola%20mundo');
  assert.equal(documentMatch.id, 'captura-documento');
  assert.equal(documentMatch.params.token, 'hola mundo');

  const clientMatch = matchDesktopRoute('/clientes/abc%2Fdef');
  assert.equal(clientMatch.id, 'cliente-detalle');
  assert.equal(clientMatch.params.clientId, 'abc/def');

  const malformedMatch = matchDesktopRoute('/captura-foto-cliente/tok%');
  assert.equal(malformedMatch.id, 'captura-foto-cliente');
  assert.equal(malformedMatch.params.token, 'tok%');

  const voucherMatch = matchDesktopRoute('/captura-voucher-nomina/voucher%20token');
  assert.equal(voucherMatch.id, 'captura-voucher-nomina');
  assert.equal(voucherMatch.params.token, 'voucher token');
});

test('ignores trailing slashes and query strings', () => {
  assert.equal(matchDesktopRoute('/clientes/').id, 'clientes');
  assert.equal(matchDesktopRoute('/clientes/42/').id, 'cliente-detalle');
  assert.equal(matchDesktopRoute('/prestamos/abc-123/editar/').id, 'prestamo-editar');
  assert.equal(matchDesktopRoute('/clientes/42?_=123').params.clientId, '42');
  assert.equal(matchDesktopRoute('/login/?next=%2Finicio').id, 'login');
});

test('returns not-found for unknown paths', () => {
  assert.equal(matchDesktopRoute('/ruta-inexistente').id, 'not-found');
  assert.equal(matchDesktopRoute('/clientes/42/otro').id, 'not-found');
  assert.equal(matchDesktopRoute('/prestamos/abc-123/otro').id, 'not-found');
  assert.equal(matchDesktopRoute('/inversionistas/1/otro').id, 'not-found');
});

function collectPageFiles(dir: string, prefix = ''): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      files.push(...collectPageFiles(path.join(dir, entry.name), relative));
    } else if (entry.name === 'page.tsx') {
      files.push(relative);
    }
  }
  return files;
}

function pagePathToUrl(relativeFile: string): string {
  if (relativeFile === 'page.tsx') return '/';
  const withoutPage = relativeFile.replace(/\/page\.tsx$/, '');
  const segments = withoutPage.split('/').map((segment) => {
    const dynamic = /^\[([^\]]+)\]$/.exec(segment);
    if (!dynamic) return segment;
    return dynamic[1] === 'token' ? 'tok' : 'sample-id';
  });
  return `/${segments.join('/')}`;
}

test('matches every Next.js page route in src/app', () => {
  const pageFiles = collectPageFiles(appDir);
  assert.ok(pageFiles.length > 0, 'Expected to find Next.js page routes');

  for (const pageFile of pageFiles) {
    const url = pagePathToUrl(pageFile);
    const match = matchDesktopRoute(url);
    if (url === '/') {
      assert.equal(match.id, 'root', 'Expected root page to redirect to inicio');
      assert.equal(match.redirectTo, '/inicio');
    } else {
      assert.notEqual(
        match.id,
        'not-found',
        `Next.js route ${url} (${pageFile}) is not matched by matchDesktopRoute`,
      );
    }
  }
});
