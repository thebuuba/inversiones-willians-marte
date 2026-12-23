import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const workbenchSource = readFileSync(new URL('./payroll-workbench-page.tsx', import.meta.url), 'utf8');
const dialogsSource = readFileSync(new URL('./payroll-dialogs.tsx', import.meta.url), 'utf8');
const queueRowsSource = readFileSync(new URL('./payroll-queue-rows.tsx', import.meta.url), 'utf8');
const sharedSource = readFileSync(new URL('./payroll-shared.ts', import.meta.url), 'utf8');
const source = [workbenchSource, dialogsSource, queueRowsSource, sharedSource].join('\n');
const helpersSource = readFileSync(new URL('./payroll.helpers.ts', import.meta.url), 'utf8');

test('nomina workbench is modularized into focused sibling files', () => {
  for (const filename of [
    './payroll-shared.ts',
    './payroll-dialogs.tsx',
    './payroll-queue-rows.tsx',
  ]) {
    assert.ok(existsSync(new URL(filename, import.meta.url)), filename);
  }
  assert.match(workbenchSource, /from '\.\/payroll-shared'/);
  assert.match(workbenchSource, /from '\.\/payroll-dialogs'/);
  assert.match(workbenchSource, /from '\.\/payroll-queue-rows'/);
});

test('nomina workbench uses the Luminous Polymet collection hero and tokens', () => {
  for (const token of [
    'iwm-collection-hero-gradient',
    'rounded-panel',
    'bg-card',
    'bg-page',
    'shadow-card',
    'text-text-primary',
    'primary-soft',
    'tabular-nums',
    'ScaledMoney',
    'DatePickerInput',
  ]) {
    assert.ok(source.includes(token), token);
  }
  assert.doesNotMatch(source, /#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})\b/i);
  assert.doesNotMatch(source, /bg-text-primary|bg-black/);
});

test('nomina workbench renders the Day-25 alphabetical hero and four KPIs', () => {
  for (const label of [
    'Nómina del 25',
    'Nómina del 25 · Orden A–Z',
    'Cliente (A–Z)',
    'Retirado en cajero',
    'Cobrado a préstamos',
    'Sobrantes por entregar',
    'Sobrantes entregados',
    'Cerrar jornada',
    'Reabrir jornada',
  ]) {
    assert.ok(source.includes(label), label);
  }
  assert.doesNotMatch(source, /15, 25 y 30/);
});

test('nomina workbench offers the two views, live pending badge and filters', () => {
  for (const label of [
    'Jornada actual',
    'Sobrantes por entregar',
    'Banreservas',
    'Popular',
    'BHD',
    'APAP',
    'getPendingPayrollChanges',
    'PAYROLL_STATUS_FILTERS',
  ]) {
    assert.ok(source.includes(label), label);
  }
  assert.match(source, /pendingChanges\.length/);
  for (const label of ['Pendientes', 'Sobrante pendiente', 'Completados', 'No pagaron']) {
    assert.ok(helpersSource.includes(label), label);
  }
});

test('nomina workbench exposes the fast receipt search and enter shortcut', () => {
  assert.match(
    source,
    /placeholder="Buscar por últimos 4 dígitos \(ej\. 4821\), nombre o # préstamo"/,
  );
  assert.match(source, /aria-label="Buscar por últimos 4 dígitos, nombre o número de préstamo"/);
  assert.match(source, /event\.key === 'Enter'/);
  assert.match(source, /handleSearchEnter/);
});

test('nomina workbench supports cards, direct loan links, multi-loan withdrawals and change delivery', () => {
  for (const label of [
    'Tarjeta(s)',
    'Total a cobrar y préstamos',
    'Retirado / Sobrante',
    '/prestamos/cobrar?loanId=',
    'Cobrar juntos',
    'Entregar sobrante',
    'Comprobante',
    'Registrar retiro de cajero',
    'Monto retirado del cajero (RD$)',
    'Fecha del retiro',
    'Préstamos activos a cobrar',
    'Registrar retiro y cobrar',
    'Confirmar entrega (Salida de Caja)',
    'Nueva jornada del 25',
    'Todos los clientes del día 25',
    'Solo se guardan los últimos 4 dígitos',
  ]) {
    assert.ok(source.includes(label), label);
  }
  assert.match(source, /maxLength=\{4\}/);
  assert.match(source, /computeWithdrawalPreview/);
  assert.match(source, /buildPayrollHandoverPrintHtml/);
  assert.match(source, /buildPayrollSheetPrintHtml/);
  assert.match(source, /filterPayrollQueue/);
  assert.match(source, /getPendingPayrollChanges/);
  assert.match(source, /updatePayrollRunStatus/);
});

test('nomina workbench reveals stored card PINs through the secure vault modal', () => {
  for (const token of [
    'CardPinRevealModal',
    'clientFullName',
    'formatCardLabel',
    'hasPin',
    'PIN de la tarjeta',
    'Ver PIN',
    'Solo se guardan los últimos 4 dígitos',
  ]) {
    assert.ok(source.includes(token), token);
  }
  assert.doesNotMatch(source, /storageLocation/);
  assert.doesNotMatch(source, /Ubicación \/ Sobre/);
  assert.doesNotMatch(source, /Etiqueta \(opcional\)/);
  assert.match(source, /import \{ CardPinRevealModal \} from '@\/components\/clients\/card-pin-reveal-modal'/);
  assert.match(source, /type="password"/);
  assert.match(source, /inputMode="numeric"/);
  assert.match(source, /autoComplete="new-password"/);
  assert.match(source, /maxLength=\{6\}/);
  assert.match(source, /onRevealPin/);
  assert.doesNotMatch(source, /\b(cardNumber|fullCard|cvv)\b/i);
  assert.doesNotMatch(source, /número completo|numero completo/i);
  assert.doesNotMatch(source, /localStorage|sessionStorage/i);
  assert.doesNotMatch(source, /alert\s*\(|confirm\s*\(/);
});

test('nomina workbench supports No pagó cross-outs, undo and quick cash outflow registration', () => {
  for (const label of [
    'No pagó',
    'Deshacer',
    'Registrar salida',
    'Registrar salida de nómina',
    'Persona / Concepto',
    'Monto (RD$)',
    'Detalle (opcional)',
    'Salida de nómina',
    'Salida registrada en Caja correctamente.',
    '— Sin cobro',
    'line-through',
    'Marcar que no pagó este mes (pasar raya)',
    'skipPayrollClient',
    'unskipPayrollClient',
    'createCashMovement',
    'skippedClients',
    'no pagaron',
    'bg-surface-muted-ui',
  ]) {
    assert.ok(source.includes(label), label);
  }
  assert.match(source, /from '@\/lib\/api\/cash'/);
  assert.match(source, /skipPayrollClient\(selectedRunId/);
  assert.match(source, /unskipPayrollClient\(selectedRunId/);
  assert.match(source, /type: 'OUT'/);
  assert.match(source, /category: 'Salida de nómina'/);
  assert.match(source, /paymentMethod: 'Efectivo'/);
  assert.match(source, /affectsBalance: true/);
  assert.match(source, /SKIPPED:\s*\{[^}]*label: 'No pagó'/);
});

test('nomina workbench shows partial loan coverage, paid pills and carried-over flags', () => {
  for (const token of [
    'Pagado',
    'Cobrado',
    'Cobrado fuera de nómina',
    'Ya pagado en esta jornada',
    'remainingToCollect',
    'externalAppliedInRun',
    'hasPartialProgress',
    'unpaidLoans',
    '!loan.coveredInRun && loan.balance > 0',
    'border-state-success/30 bg-state-success-bg text-state-success',
    'bg-state-success-bg text-state-success',
    '/prestamos/',
  ]) {
    assert.ok(source.includes(token), token);
  }
  assert.match(source, /loan\.status === 'PAID'/);
  assert.match(
    source,
    /const unpaidLoans = client\.activeLoans\.filter\(\(loan\) => !loan\.coveredInRun && loan\.balance > 0\)/,
  );
  assert.match(source, /const loansPayload = unpaidLoans/);
  assert.doesNotMatch(source, /alert\s*\(|confirm\s*\(/);
});

test('nomina workbench lets staff add or remove clients directly into Day-25 payroll', () => {
  for (const token of [
    'Agregar cliente',
    'Agregar cliente a Nómina del 25',
    'getClients',
    'updateClient',
    'En cartera 25',
    'Quitar',
  ]) {
    assert.ok(source.includes(token), token);
  }
  assert.match(source, /payrollDay: nextPayrollDay/);
});

test('nomina workbench source is clean UTF-8', () => {
  assert.doesNotMatch(
    source,
    /\uFFFD|\u00C3[\u00A1\u00A9\u00AD\u00B3\u00BA\u00B1]|\u00E2\u20AC/,
  );
});
