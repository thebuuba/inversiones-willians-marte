import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import {
  buildBatchLoanPaymentReceiptsPrintHtml,
  type PrintableLoanPaymentReceipt,
} from '@/components/loans/loan-payment-receipt.helpers';

const workbenchSource = readFileSync(new URL('./payroll-workbench-page.tsx', import.meta.url), 'utf8');
const dialogsSource = readFileSync(new URL('./payroll-dialogs.tsx', import.meta.url), 'utf8');
const queueRowsSource = readFileSync(new URL('./payroll-queue-rows.tsx', import.meta.url), 'utf8');
const sharedSource = readFileSync(new URL('./payroll-shared.ts', import.meta.url), 'utf8');
const qrModalSource = readFileSync(
  new URL('./payroll-voucher-qr-modal.tsx', import.meta.url),
  'utf8',
);
const receiptsDialogSource = readFileSync(
  new URL('./payroll-payment-receipts-dialog.tsx', import.meta.url),
  'utf8',
);
const source = [
  workbenchSource,
  dialogsSource,
  queueRowsSource,
  sharedSource,
  qrModalSource,
  receiptsDialogSource,
].join('\n');
const helpersSource = readFileSync(new URL('./payroll.helpers.ts', import.meta.url), 'utf8');

test('nomina workbench is modularized into focused sibling files', () => {
  for (const filename of [
    './payroll-shared.ts',
    './payroll-dialogs.tsx',
    './payroll-queue-rows.tsx',
    './payroll-voucher-qr-modal.tsx',
    './payroll-payment-receipts-dialog.tsx',
  ]) {
    assert.ok(existsSync(new URL(filename, import.meta.url)), filename);
  }
  assert.match(workbenchSource, /from '\.\/payroll-shared'/);
  assert.match(workbenchSource, /from '\.\/payroll-dialogs'/);
  assert.match(workbenchSource, /from '\.\/payroll-queue-rows'/);
  assert.match(workbenchSource, /from '\.\/payroll-voucher-qr-modal'/);
  assert.match(workbenchSource, /from '\.\/payroll-payment-receipts-dialog'/);
});

test('nomina queue rows use unified slim sheet, Radix overflow menu and dual loan links', () => {
  for (const token of [
    'gap-3',
    'xl:gap-4',
    '236px',
  ]) {
    assert.ok(sharedSource.includes(token), token);
  }
  assert.doesNotMatch(sharedSource, /QUEUE_GRID[\s\S]*auto/);
  assert.match(queueRowsSource, /import \* as DropdownMenu from '@radix-ui\/react-dropdown-menu'/);
  assert.match(queueRowsSource, /relative transition-colors duration-150 hover:bg-surface-subtle\/45/);
  assert.match(
    workbenchSource,
    /aria-label="Listado de nómina"[\s\S]*?rounded-panel border border-border-soft\/60 bg-card shadow-card/,
  );
  assert.match(workbenchSource, /aria-label="Listado de nómina"/);
  assert.match(queueRowsSource, /size-8 shrink-0 items-center justify-center rounded-full text-\[11px\] font-extrabold/);
  assert.match(queueRowsSource, /h-8 w-full rounded-full border border-border-soft bg-surface-subtle/);
  assert.match(queueRowsSource, /Usar monto exacto:/);
  assert.match(queueRowsSource, /MoreHorizontal/);
  assert.match(queueRowsSource, /Deshacer cobro/);
  assert.match(queueRowsSource, /Agregar tarjeta/);
  assert.match(queueRowsSource, /bg-amber-400 px-3\.5 text-xs font-bold text-amber-950/);
  assert.ok(queueRowsSource.includes('/prestamos/${loan.id}?from=nomina'));
  assert.ok(queueRowsSource.includes('/prestamos/cobrar?loanId=${loan.id}&from=nomina'));
  assert.match(queueRowsSource, /onClick=\{\(\) => onOpenDetailModal\(client\)\}[\s\S]*?Cobrar/);
  assert.ok(queueRowsSource.includes('onViewReceipts'));
  assert.ok(queueRowsSource.includes("receiptCount > 1 ? `Recibos (${receiptCount})` : 'Recibos'"));
  assert.ok(dialogsSource.includes('href={`/prestamos/${loan.id}?from=nomina`}'));
  assert.ok(dialogsSource.includes('href={`/prestamos/cobrar?loanId=${loan.id}&from=nomina`}'));
  assert.ok(dialogsSource.includes('Ver préstamo'));
  assert.ok(dialogsSource.includes('Cobrar allá'));
});

test('nomina payment receipts dialog batches receipts and exposes per-receipt actions', () => {
  for (const token of [
    'PayrollPaymentReceiptsDialog',
    "fetchClientCache('settings', getSettings, 300_000)",
    'buildBatchLoanPaymentReceiptsPrintHtml',
    'buildSingleLoanPaymentReceiptPrintHtml',
    'openPrintWindow',
    'formatPaymentMethodLabel',
    'buildPaymentReceiptWhatsApp',
    'openWhatsAppLink',
    'useReceiptModalShortcuts',
    "import * as Dialog from '@radix-ui/react-dialog'",
    'rounded-[20px]',
    'shadow-modal',
    'iwm-liquidity-gradient',
    'rounded-2xl bg-surface-subtle p-3.5',
    'Imprimir los ${receipts.length} recibos',
    'Imprimir recibo',
    'Retirado',
    'Aplicado',
    'Sobrante',
    'Entregar sobrante',
    'Comprobante de retiro',
    'Reintentar',
    'Sin recibos disponibles',
    'WhatsApp',
    'Ver préstamo',
    '/prestamos/${receipt.loanId}?from=nomina',
    'tabular-nums',
  ]) {
    assert.ok(receiptsDialogSource.includes(token), token);
  }
  assert.match(
    receiptsDialogSource,
    /entry\.changeAmount > 0 && entry\.changeStatus === 'PENDING' && onDeliverNow/,
  );
  assert.match(
    receiptsDialogSource,
    /entry\.changeStatus === 'DELIVERED' && onPrintHandover/,
  );
  assert.match(receiptsDialogSource, /enabled: open && !loading && receipts\.length > 0/);
  assert.doesNotMatch(receiptsDialogSource, /#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})\b/i);
  assert.doesNotMatch(receiptsDialogSource, /bg-text-primary|bg-black/);
  assert.doesNotMatch(receiptsDialogSource, /alert\s*\(|confirm\s*\(/);
});

test('nomina workbench opens instant receipts after quick collect and EntryDialog submit', () => {
  for (const token of [
    'openReceiptsForEntry',
    'PayrollPaymentReceiptsDialog',
    'onEntryCreated',
    'getLoan(',
    'getLoanPaymentSequence(',
    'Promise.allSettled(',
    'onViewReceipts={handleViewReceipts}',
    'entry.paymentIds.length > 0',
    'const entry = await createPayrollEntry(',
  ]) {
    assert.ok(workbenchSource.includes(token), token);
  }
  assert.match(
    workbenchSource,
    /getLoanPaymentSequence\(loan\.payments \?\? \[\], payment\.id\)/,
  );
  assert.match(workbenchSource, /for \(const paymentId of entry\.paymentIds\)/);
});

test('batch loan payment receipt print html prints one receipt per payment', () => {
  const payment = {
    id: 'pay-1',
    amount: 5500,
    paymentDate: '2026-12-25',
    paymentMethod: 'BANK_TRANSFER',
    reference: 'REF-001',
    notes: 'Pago de nómina',
    allocations: [
      { id: 'a-1', scheduleId: 's-1', type: 'PRINCIPAL', amount: 4000 },
      { id: 'a-2', scheduleId: 's-1', type: 'INTEREST', amount: 1500 },
    ],
  };
  const receipts: PrintableLoanPaymentReceipt[] = [
    {
      payment,
      loanId: 'loan-1',
      loanNumber: 12,
      paymentSequence: 3,
      clientName: 'María Pérez',
      remainingBalance: 8000,
    },
    {
      payment: { ...payment, id: 'pay-2', amount: 2500 },
      loanId: 'loan-2',
      loanNumber: 13,
      paymentSequence: 1,
      clientName: 'María Pérez',
      remainingBalance: 12000,
    },
  ];
  const batch = buildBatchLoanPaymentReceiptsPrintHtml(receipts);
  assert.equal(batch.title, 'Recibos de pago (2) · María Pérez');
  assert.equal((batch.html.match(/RECIBO DE PAGO/g) ?? []).length, 2);
  assert.match(batch.html, /page-break-after:always/);
  assert.match(batch.html, /Préstamo/);
  assert.match(batch.html, /#12/);
  assert.match(batch.html, /#13/);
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

test('nomina workbench renders one compact header, Bento KPI row and unified list', () => {
  for (const label of [
    'Nómina del 25',
    'Más acciones',
    'Imprimir',
    'Cubierto este mes',
    'Caja',
    'Por devolver',
    'Ingresos extra',
    'Por hacer',
    'Retirado (cajero)',
    'Efectivo en mano',
    'Sobrantes',
    'Fuera de nómina',
    'Entregados',
    'Meta cubierta',
  ]) {
    assert.ok(workbenchSource.includes(label), label);
  }
  assert.doesNotMatch(workbenchSource, /queueGroups/);
  assert.match(workbenchSource, /iwm-liquidity-gradient/);
  assert.match(workbenchSource, /xl:grid-cols-\[minmax\(0,1\.45fr\)_1fr_1fr_1fr\]/);
  assert.match(workbenchSource, /reconciliation\.coveredTotal/);
  assert.match(workbenchSource, /reconciliation\.expectedTotal/);
  assert.match(workbenchSource, /reconciliation\.progressPct/);
  assert.doesNotMatch(workbenchSource, /PayrollKpiCard/);
  assert.doesNotMatch(workbenchSource, /Cuadre inteligente de jornada/);
  assert.doesNotMatch(workbenchSource, /pointer-events-none absolute .*rounded-full bg-white\/10/);
  assert.doesNotMatch(source, /15, 25 y 30/);
});

test('nomina workbench offers the two views, live pending badge and filters', () => {
  for (const label of [
    'Nómina del mes',
    'Sobrantes por entregar',
    'Banreservas',
    'Popular',
    'BHD',
    'APAP',
    'Scotiabank',
    'Banesco',
    'Otro',
    'getPendingPayrollChanges',
    'PAYROLL_STATUS_FILTERS',
  ]) {
    assert.ok(`${source}\n${helpersSource}`.includes(label), label);
  }
  assert.match(source, /pendingChanges\.length/);
  assert.match(workbenchSource, /aria-label="Filtrar por estado"/);
  assert.match(workbenchSource, /aria-label="Filtrar por banco"/);
  assert.match(workbenchSource, /Estado: \{filter\.label\}/);
  assert.match(workbenchSource, /Banco: Todos/);
  assert.match(workbenchSource, /displayValue=\{formatShortIsoDate\(batchDate\)\}/);
  for (const label of ['Pendientes', 'Sobrante pendiente', 'Completados', 'No pagaron']) {
    assert.ok(helpersSource.includes(label), label);
  }
});

test('nomina workbench exposes the fast receipt search and enter shortcut', () => {
  assert.match(
    source,
    /placeholder="Nombre, últimos 4 dígitos o # préstamo"/,
  );
  assert.match(source, /aria-label="Buscar por últimos 4 dígitos, nombre o número de préstamo"/);
  assert.match(source, /event\.key === 'Enter'/);
  assert.match(source, /handleSearchEnter/);
});

test('nomina workbench supports cards, direct loan links, multi-loan withdrawals and change delivery', () => {
  for (const label of [
    'A cobrar',
    '¿Cuánto le llegó?',
    '/prestamos/cobrar?loanId=',
    'Entregar sobrante',
    'Comprobante',
    'Registrar retiro de cajero',
    'Monto retirado del cajero (RD$)',
    'Fecha del retiro',
    'Préstamos activos a cobrar',
    'Registrar retiro y cobrar',
    'Confirmar entrega (Salida de Caja)',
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
    'Fuera de nómina',
    'Pagado fuera',
    'Ya pagado en esta jornada',
    'remainingToCollect',
    'externalAppliedInRun',
    'hasPartialProgress',
    'unpaidLoans',
    '!loan.coveredInRun && loan.balance > 0',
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

test('nomina workbench adds smart reconciliation, exact fill and partial deficit allocation', () => {
  for (const token of [
    'computePayrollReconciliation',
    'allocatePartialPayrollWithdrawal',
    'Cubierto este mes',
    'Efectivo en mano',
    'por retirar',
    'sobrante por entregar',
    'sin tarjeta',
    'Faltan',
    'Aplicar parcial',
    'Exacto',
    'Usar monto exacto:',
  ]) {
    assert.ok(source.includes(token), token);
  }
  assert.match(workbenchSource, /setViewTab\('pending'\)/);
  assert.match(workbenchSource, /setMissingCardOnly/);
  assert.match(queueRowsSource, /allocatePartialPayrollWithdrawal\(/);
  assert.match(queueRowsSource, /formatCurrencyInput\(String\(totalToCollect\)\)/);
  assert.match(queueRowsSource, /Math\.round\(\(totalToCollect - withdrawnNum\) \* 100\) \/ 100/);
  assert.doesNotMatch(source, /#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})\b/i);
  assert.doesNotMatch(source, /alert\s*\(|confirm\s*\(/);
});

test('nomina workbench keeps pending rows first without changing alphabetical print order', () => {
  assert.match(
    workbenchSource,
    /filterPayrollQueue\(queue, \{ query, statusFilter, bankFilter, pendingFirst: true \}\)/,
  );
  assert.match(workbenchSource, /buildPayrollSheetPrintHtml\(selectedRun, queue\)/);
  assert.match(workbenchSource, /sortPayrollQueueAlphabetically\(queue\)/);
});

test('nomina workbench protects void operations', () => {
  for (const token of [
    'pendingClientsCount',
    'pendingChangeClientsCount',
    'voidPayrollEntry',
    'canVoidPayments',
    'Cobro de nómina anulado.',
  ]) {
    assert.ok(workbenchSource.includes(token), token);
  }
  assert.match(
    workbenchSource,
    /can\('payments\.void'\)/,
  );
  assert.match(workbenchSource, /onVoidEntry=\{handleVoidEntry\}/);
  assert.match(workbenchSource, /event\.key === 'Escape'/);
  assert.match(workbenchSource, /document\.addEventListener\('pointerdown'/);
  assert.doesNotMatch(source, /alert\s*\(|confirm\s*\(/);
});

test('nomina workbench scans payroll vouchers via QR and auto-fills scanned drafts', () => {
  for (const token of [
    'Escanear vouchers',
    'PayrollVoucherQrModal',
    'voucherDraft',
    'Voucher escaneado',
    'deletePayrollVoucherDraft',
    'createPayrollVoucherCaptureSession',
    'getPayrollVoucherCaptureStatus',
    'closePayrollVoucherCaptureSession',
    'buildMobileCaptureUrl',
    'QRCode.toDataURL',
    'Escanear vouchers con el teléfono',
    'Configurar clave Gemini',
    'Clave gratuita de Google AI Studio (Gemini Flash)',
    'updateGeminiApiKey',
    'Esperando escaneos desde el teléfono',
    'vouchers recibidos',
    'Copiar enlace',
    'Finalizar sesión QR',
    'Quitar monto escaneado',
    'Monto escaneado descartado.',
  ]) {
    assert.ok(source.includes(token), token);
  }
  assert.match(workbenchSource, /onClearVoucherDraft=\{handleClearVoucherDraft\}/);
  assert.match(workbenchSource, /setScannerOpen\(true\)/);
  assert.match(qrModalSource, /2500/);
  assert.match(queueRowsSource, /client\.voucherDraft\?\.cardId \?\? cards\[0\]\?\.id \?\? null/);
  assert.match(dialogsSource, /client\.voucherDraft\?\.cardId \?\? initialCards\[0\]\?\.id \?\? null/);
  assert.match(qrModalSource, /captura-voucher-nomina/);
  assert.doesNotMatch(source, /#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})\b/i);
  assert.doesNotMatch(source, /bg-text-primary|bg-black/);
  assert.doesNotMatch(source, /localStorage|sessionStorage/i);
  assert.doesNotMatch(source, /alert\s*\(|confirm\s*\(/);
});

test('nomina workbench surfaces load failures with retry and keeps runs on partial failures', () => {
  assert.match(workbenchSource, /Promise\.allSettled\(/);
  assert.doesNotMatch(workbenchSource, /portfolios:with-loans/);
  for (const label of [
    'No se pudieron cargar las nóminas',
    'Hubo un problema temporal al consultar el servidor. Tus nóminas siguen intactas.',
    'No se pudo cargar el listado de esta jornada',
    'Reintentar',
    'runsLoadFailed',
    'setRunsLoadFailed(true)',
    'setRunsLoadFailed(false)',
  ]) {
    assert.ok(workbenchSource.includes(label), label);
  }
});

test('nomina summary uses correct Spanish singular and plural labels', () => {
  for (const label of [
    '1 por retirar',
    'por retirar',
    '1 sobrante por entregar',
    'sobrantes por entregar',
    '1 sin tarjeta',
    '1 cliente esperando',
    'clientes esperando',
    'no pagó',
    'no pagaron',
  ]) {
    assert.ok(workbenchSource.includes(label), label);
  }
});

test('nomina workbench uses an automatic month-by-month switcher and drops manual run lifecycle controls', () => {
  for (const sourceText of [workbenchSource, dialogsSource]) {
    for (const token of [
      'Cerrar jornada',
      'Reabrir jornada',
      'CloseRunConfirmDialog',
      'NewRunDialog',
      'updatePayrollRunStatus',
      'Lista para cerrar',
      'Seleccionar jornada',
      'Nueva jornada del 25',
      'Todos los clientes del día 25',
    ]) {
      assert.ok(!sourceText.includes(token), `${token} must not appear`);
    }
  }

  for (const token of [
    'Mes anterior',
    'Mes siguiente',
    'Seleccionar mes de nómina',
    'Mes actual',
    'ensurePayrollMonthRun',
    'currentPeriodMonth',
    'shiftPeriodMonth',
    'formatPeriodMonthLabel',
    'defaultBatchDateForMonth',
    'deriveRunPeriodMonth',
    'buildMonthPickerOptions',
  ]) {
    assert.ok(workbenchSource.includes(token), token);
  }

  for (const label of [
    'Cubierto este mes',
    'Nómina del mes',
    'Mes completado',
    'Crear nómina de',
    'Sin nómina registrada en',
  ]) {
    assert.ok(workbenchSource.includes(label), label);
  }

  assert.match(workbenchSource, /<EntryDialog[\s\S]*?defaultDate=\{batchDate\}/);
  assert.match(
    workbenchSource,
    /onClick=\{\(\) => selectMonth\(shiftPeriodMonth\(selectedMonth, -1\)\)\}/,
  );
  assert.match(
    workbenchSource,
    /onClick=\{\(\) => selectMonth\(shiftPeriodMonth\(selectedMonth, 1\)\)\}/,
  );
  assert.doesNotMatch(workbenchSource, /getPortfolios\(/);
  assert.doesNotMatch(workbenchSource, /'portfolios:lite'/);
});

test('nomina workbench source is clean UTF-8', () => {
  assert.doesNotMatch(
    source,
    /\uFFFD|\u00C3[\u00A1\u00A9\u00AD\u00B3\u00BA\u00B1]|\u00E2\u20AC/,
  );
});
