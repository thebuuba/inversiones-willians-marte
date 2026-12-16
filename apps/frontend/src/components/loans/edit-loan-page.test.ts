import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const screens = [
  { name: 'Reportes', path: '../../app/reportes/page.tsx' },
  { name: 'Simulador', path: '../../app/simulador/page.tsx' },
  { name: 'Actividad', path: '../../app/actividad/page.tsx' },
  { name: 'Editar préstamo', path: './edit-loan-page.tsx' },
] as const;

function readScreen(path: string) {
  return new TextDecoder('utf-8', { fatal: true }).decode(
    readFileSync(new URL(path, import.meta.url)),
  );
}

for (const { name, path } of screens) {
  test(`${name} cumple las reglas Luminous Polymet y conserva UTF-8 limpio`, () => {
    const source = readScreen(path);

    assert.match(source, /iwm-client-hero-gradient rounded-panel p-6 text-white shadow-xl shadow-teal-900\/20/);
    assert.match(source, /rounded-panel bg-card/);
    assert.match(source, /shadow-card/);
    assert.match(source, /rounded-full/);
    assert.match(source, /tabular-nums/);
    assert.doesNotMatch(source, /#[\da-f]{3,8}\b/i, 'No debe haber colores hex codificados.');
    assert.doesNotMatch(source, /\bbg-(?:black|text-primary|surface-muted-ui)\b/);
    assert.doesNotMatch(source, /iwm-cash-card-gradient|\bPanelHeader\b/);
    assert.doesNotMatch(source, /\balert\s*\(/);
    assert.doesNotMatch(source, /\uFFFD|\u00C3[\u0080-\u00BF]|\u00C2[\u0080-\u00BF]|\u00E2\u20AC/);

    const actions = [...source.matchAll(/<(button|Link)\b[\s\S]*?<\/\1>/g)];
    assert.ok(actions.length > 0, 'Debe haber acciones visibles.');
    for (const [action, tag] of actions) {
      // Audit references are inline links; every button and styled link is a pill.
      if (tag === 'button' || /inline-flex/.test(action)) {
        assert.match(action, /rounded-full/, 'Las acciones deben usar píldoras.');
      }
    }
  });
}

test('Reportes conserva caché, gráficas, cálculos e impresión', () => {
  const source = readScreen(screens[0].path);
  for (const feature of [
    "useClientCache('dashboard-overview', getDashboardOverview, 60_000)",
    '(overview?.monthlyCollections ?? []).slice(0, 12)',
    'sum + day.capital + day.interest + day.lateFee',
    'monthly.reduce((sum, m) => sum + m.collected, 0)',
    'Math.round((healthyCapital / portfolioBalance) * 100)',
    '<BarChart data={monthly}', '<BarChart data={aging}', '<Tooltip', '<Cell',
    'window.print()', 'print:hidden',
    'Balance cartera', 'Saludable %', 'Cobrado 30 días', 'Cobrado 12 meses',
  ]) assert.ok(source.includes(feature), feature);
  assert.match(source, /fill="var\(--primary\)"/);
  assert.match(source, /var\(--state-(?:success|warning|danger)\)/);
  assert.match(source, /overview\s*\?\s*percentage/);
});

test('Simulador conserva el cálculo y muestra una tabla con cabecera fija', () => {
  const source = readScreen(screens[1].path);
  for (const feature of [
    "computeSchedule(amount, periodicRate, term, periodicRate === 0 ? 'NO_INTEREST' : 'SIMPLE')",
    'term <= 360', 'result?.schedule.map', 'href="/prestamos/nuevo"',
    'Crear préstamo real', 'polymetInputClass', 'bg-white/12',
    'sticky top-0', 'Interés total', 'Total a pagar',
  ]) assert.ok(source.includes(feature), feature);
  assert.doesNotMatch(source, /result\?\.(?:payment|totalInterest|totalPayment)\s*\?\?\s*0/);
});

test('Actividad conserva permisos, caché, búsqueda y fechas relativas', () => {
  const source = readScreen(screens[2].path);
  for (const feature of [
    "user?.role === 'ADMIN'", 'getAudit(100)',
    "isAdmin ? 'dashboard-audit-full' : 'dashboard-audit-full-empty'",
    'toDashboardAuditRow', 'setQuery(e.target.value)',
    'row.actor.toLowerCase().includes(q)', 'row.action.toLowerCase().includes(q)',
    'row.reference.toLowerCase().includes(q)', 'href={row.loanHref}',
    'formatRelativeDate(row.createdAt)', 'onClick={retry}',
  ]) assert.ok(source.includes(feature), feature);
});

test('Editar préstamo conserva carga, campos editables, guardado y navegación', () => {
  const source = readScreen(screens[3].path);
  for (const feature of [
    'getLoan(loanId)', 'updateLoan(loanId, {',
    'router.push(`/prestamos/${loanId}`)', 'href={`/prestamos/${loanId}`}',
    'notes: notes.trim() || undefined',
    'lateFeeValue: Number(lateFeeValue)', 'lateFeeGraceDays: Number(lateFeeGraceDays)',
    '<LoanLateFeeSection', 'lateFeeEnabled,', 'lateFeeMode,', 'lateFeeCalculation,',
    'onLateFeeEnabledChange={setLateFeeEnabled}', 'onLateFeeModeChange={setLateFeeMode}',
    'onLateFeeCalculationChange={setLateFeeCalculation}',
    'onLateFeeValueChange={setLateFeeValue}', 'onLateFeeGraceDaysChange={setLateFeeGraceDays}',
    'value={notes}', 'onChange={(e) => setNotes(e.target.value)}',
    'Editar préstamo #{loan.loanNumber}', 'onClick={handleSave}', 'disabled={saving}',
    'bg-primary', 'text-text-inverse', 'shadow-action', 'Guardar cambios',
  ]) assert.ok(source.includes(feature), feature);
});
