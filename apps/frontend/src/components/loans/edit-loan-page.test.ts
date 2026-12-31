import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const screens = [
  { name: 'Simulador', path: '../../app/simulador/page.tsx' },
  { name: 'Actividad', path: '../../app/actividad/page.tsx' },
  { name: 'Editar préstamo', path: './edit-loan-page.tsx' },
] as const;

const reportsPagePath = '../../app/reportes/page.tsx';
const reportsOverviewPath = '../reports/reports-overview-sections.tsx';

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

test('Reportes cumple el nuevo diseño Polymet modular, conserva caché, cálculos, pestañas e impresión', () => {
  const pageSource = readScreen(reportsPagePath);
  const overviewSource = readScreen(reportsOverviewPath);
  const combined = `${pageSource}\n${overviewSource}`;

  assert.match(pageSource, /iwm-collection-hero-gradient/);
  assert.match(pageSource, /rounded-panel bg-card/);
  assert.match(pageSource, /shadow-card/);
  assert.match(pageSource, /rounded-full/);
  assert.match(pageSource, /tabular-nums/);
  assert.doesNotMatch(combined, /#[\da-f]{3,8}\b/i, 'No debe haber colores hex codificados.');
  assert.doesNotMatch(combined, /\bbg-(?:black|text-primary)\b/);
  assert.doesNotMatch(combined, /\balert\s*\(/);
  assert.doesNotMatch(combined, /\uFFFD|\u00C3[\u0080-\u00BF]|\u00C2[\u0080-\u00BF]|\u00E2\u20AC/);

  assert.match(pageSource, /useClientCache\(\s*'dashboard-overview',\s*getDashboardOverview,\s*60_000/);

  for (const feature of [
    'window.print()',
    'print:hidden',
    'Exportar Excel',
    'Balance de cartera',
    'Recuperación',
    'Mora vencida',
    'Pasivo inversionistas',
    'role="tablist"',
    'Flujo y liquidez',
    'Carteras y riesgo',
    'Cobradores',
    'ReportsOverviewSections',
    'onClick={retry}',
    'role="alert"',
    'Cargando reportes',
  ]) assert.ok(pageSource.includes(feature), feature);

  for (const feature of [
    '(overview.monthlyCollections ?? []).slice(0, 12)',
    '<BarChart data={monthly}',
    '<BarChart data={income}',
    '<Tooltip',
    'Recuperación mensual',
    'Antigüedad de mora',
    'Ingresos últimos 30 días',
    'Movimiento semanal',
    'Prioridades críticas de cobro',
    'xl:col-span-7',
    'xl:col-span-5',
    'role="progressbar"',
    'stackId="income"',
    'Distribución de la cartera',
    'No hay recuperación mensual',
    'No hay mora registrada',
    'No hay ingresos diarios',
  ]) assert.ok(overviewSource.includes(feature), feature);
  assert.match(overviewSource, /fill="var\(--action-primary\)"/);
  assert.match(overviewSource, /var\(--state-(?:success|warning|danger)\)/);
});

test('Simulador conecta condiciones interactivas con el calendario real de amortización', () => {
  const source = readScreen(screens[0].path);
  for (const feature of [
    'computeSchedule(amount, getPeriodicInterestRate(periodicRate, frequency), term, amortizationType)',
    'term <= 360', 'Number.isInteger(term)', 'href="/prestamos/nuevo"',
    'Crear préstamo real', 'polymetInputClass', 'bg-white/12',
    'xl:grid-cols-[400px_minmax(0,1fr)]', 'xl:sticky xl:top-[84px]',
    'Condiciones a simular', 'Interés total', 'Total a pagar', 'Cuota estimada',
    "@/components/loans/loan-amortization-card", '<LoanAmortizationCard',
    'schedule={result.schedule}', 'totalPayment={result.totalPayment}',
    'totalPrincipal={result.totalPrincipal}', 'totalInterest={result.totalInterest}',
    'term={term}', 'firstPaymentDate={defaultFirstDate}', 'paymentFrequency={frequency}',
    'amortizationType={amortizationType}', 'paidInstallments={0}', 'getNextMonthIsoDate()',
    "@/components/ui/polymet-form-primitives", 'Interés simple', 'Sin interés',
    'Mensual', 'Quincenal', 'Semanal', 'Tasa mensual (%)',
    "disabled={amortizationType === 'NO_INTEREST'}",
    "value={amortizationType === 'NO_INTEREST' ? '0' : rate}",
    'amountPresets = [10000, 25000, 50000, 100000]', 'amountPresets.map',
    'setPrincipal(String(preset))', "preset.toLocaleString('en-US')",
    'aria-pressed={amount === preset}', 'valid && result', 'Tu calendario empieza aquí',
  ]) assert.ok(source.includes(feature), feature);
  assert.equal([...source.matchAll(/<PolymetPillGroup\b/g)].length, 2);
  assert.doesNotMatch(source, /<table\b/, 'El simulador debe reutilizar el calendario compartido.');
  assert.doesNotMatch(source, /result\?\.(?:payment|totalInterest|totalPayment)\s*\?\?\s*0/);
});

test('Actividad conserva permisos y muestra una línea de tiempo con filtros por categoría', () => {
  const source = readScreen(screens[1].path);
  for (const feature of [
    "can('audit.view')", 'getAudit(100)',
    "isAdmin ? 'dashboard-audit-full' : 'dashboard-audit-full-empty'",
    'toDashboardAuditRow', 'setQuery(e.target.value)',
    'row.actor.toLowerCase().includes(q)', 'row.action.toLowerCase().includes(q)',
    'row.reference.toLowerCase().includes(q)', 'href={row.loanHref}',
    'formatRelativeDate(row.createdAt)', 'onClick={retry}',
    "['Todos', 'Pagos', 'Préstamos', 'Clientes', 'Inversiones', 'Otros']",
    'getEventCategory(entry, row)', '[entry.action, entry.entityType]', '[row.action, row.entity, row.reference]',
    "category === 'Todos' || row.category === category", 'onClick={() => setCategory(item)}',
    'aria-pressed={category === item}', 'bg-action-primary text-action-foreground shadow-action',
    'new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()',
    'Línea de tiempo de operaciones', 'border-l-2 border-border-soft ml-4 pl-6 space-y-4',
    'categoryStyles[row.category]', 'bg-emerald-500/12', 'bg-primary-soft',
    'bg-violet-500/12', 'bg-sky-500/12', 'bg-amber-400/20',
    'dateTime={row.createdAt}', 'text-right', 'Cargando actividad', 'role="alert"',
    'Sin coincidencias', 'Aún no hay actividad', 'Limpiar filtros',
    'if (!isAdmin) return []',
  ]) assert.ok(source.includes(feature), feature);
});

test('Editar préstamo conserva carga, campos editables, guardado y navegación', () => {
  const source = readScreen(screens[2].path);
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
    'Editar préstamo #{formatLoanCode(loan.loanNumber)}', 'onClick={handleSave}', 'disabled={saving}',
    'bg-action-primary', 'text-action-foreground', 'shadow-action', 'Guardar cambios',
  ]) assert.ok(source.includes(feature), feature);

  for (const financialFeature of [
    'usePermissions()',
    "can('loans.editConditions')",
    'hasPayments',
    'lockedInstallments',
    'id="edit-loan-principal"',
    'id="edit-loan-rate"',
    'id="edit-loan-custom-payment"',
    'id="edit-loan-term"',
    'id="edit-loan-frequency"',
    'id="edit-loan-start-date"',
    'id="edit-loan-first-payment-date"',
    '<DatePickerInput',
    'financialChanges.principal',
    'financialChanges.interestRate',
    'financialChanges.customPayment',
    'financialChanges.term',
    'financialChanges.paymentFrequency',
    'financialChanges.startDate',
    'financialChanges.firstPaymentDate',
    'Mensual',
    'Quincenal',
    'Semanal',
    'Diario',
    'Trimestral',
    'Cartera asignada',
    'FolderOpen',
    'portfolioId',
    'id="edit-loan-portfolio"',
    'role="radiogroup"',
    'role="radio"',
    'Sin cartera',
    'createPortfolio({ name: trimmedName })',
    'invalidateAfterPortfolioMutation()',
    "useCacheRevalidationVersion('portfolios:lite')",
    'cached.data.length > 0',
    'hydratedLoanId',
    'handlePortfolioChange',
    'financialChanges.portfolioId',
    'portfolioChanged ? undefined : (portfolioId || loan.portfolio?.id)',
    'isNoLateFeePortfolio(selectedPortfolio)',
    'portfolioReady={portfolioReady}',
    'Fecha fija · Sin mora',
    'SkeletonBone',
    "invalidateCachePrefix('portfolios:')",
    'extractApiErrorMessage',
    'data?.message ?? data?.error',
    'response?: { data?: { error?: string; message?: string | string[] } }',
    '<LoanScheduleEditorCard',
    'buildInitialScheduleDrafts',
    'summarizeScheduleDrafts',
    'scheduleUpdates',
  ]) assert.ok(source.includes(financialFeature), financialFeature);
});
