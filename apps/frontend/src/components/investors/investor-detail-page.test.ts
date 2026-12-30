import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('./investor-detail-page.tsx', import.meta.url), 'utf8');
const quickInvestmentSource = readFileSync(
  new URL('./quick-new-investment-modal.tsx', import.meta.url),
  'utf8',
);

test('uses the Polymet investor hero and four financial KPIs on a full-bleed canvas', () => {
  assert.match(source, /iwm-investor-hero-gradient[^"\n]*rounded-panel/);
  assert.match(
    source,
    /min-h-screen w-full min-w-0 bg-page px-4 pb-10 pt-2 font-sans text-text-primary sm:px-6 xl:px-8/,
  );
  for (const label of [
    'Capital activo',
    'Le pagamos al mes',
    'Le debemos',
    'Ha recibido en intereses',
  ]) {
    assert.ok(source.includes(label), `Missing hero KPI: ${label}`);
  }
  assert.match(source, /<ScaledMoney\s+value=\{metric\.value\}\s+decimals=\{0\}/);
});

test('keeps the investment actions, history and four editorial rail cards', () => {
  for (const label of [
    'Pagar intereses',
    'Nueva inversión',
    'Sumar capital',
    'Historial y comprobantes',
    'Próximo corte',
    'Datos de pago',
    'Rentabilidad para el inversionista',
    'Notas y documentos',
  ]) {
    assert.ok(source.includes(label), `Missing Polymet section or action: ${label}`);
  }
  assert.match(source, /xl:grid-cols-\[minmax\(0,1fr\)_320px\]/);
  assert.match(source, /xl:sticky xl:top-\[84px\]/);
  assert.match(source, /<DropdownMenu\.Trigger asChild>/);
  assert.match(source, /<QuickNewInvestmentModal/);
  assert.match(source, /<InvestmentReceiptModal/);
  assert.equal(source.match(/onClick=\{\(\) => setNewInvestmentOpen\(true\)\}/g)?.length, 1);
  assert.equal(source.match(/setNewInvestmentOpen\(true\)/g)?.length, 3);
  assert.doesNotMatch(source, /sourceInvestorId/);
  assert.doesNotMatch(source, /investmentTableColumns|min-w-\[1000px\]|const TABS/);
});

test('consolidates hero actions into the Acciones dropdown and supports multi-investment selection', () => {
  const heroMatch = source.match(/<header className="iwm-investor-hero-gradient[\s\S]*?<\/header>/);
  assert.ok(heroMatch, 'Expected investor hero header in investor-detail-page.tsx');
  const heroSection = heroMatch[0];
  assert.match(heroSection, /Acciones/);
  assert.match(heroSection, /ChevronDown/);
  assert.match(
    heroSection,
    /inline-flex h-10 items-center gap-2 rounded-full bg-white px-5 text-xs font-bold text-violet-700 shadow-md transition hover:bg-white\/95/,
  );
  assert.match(heroSection, /<DropdownMenu\.Content/);
  assert.match(
    source,
    /z-50 min-w-\[210px\] rounded-\[20px\] border border-border-soft bg-card p-1\.5 shadow-modal/,
  );
  for (const label of ['Pagar intereses', 'Nueva inversión', 'Sumar capital', 'Programar retiro']) {
    assert.ok(heroSection.includes(label), `Missing hero action inside Acciones: ${label}`);
  }
  assert.match(source, /Inversión destino/);
  assert.match(source, /setSchedulePickerOpen\(true\)/);
  assert.match(source, /disabled=\{activeInvestments\.length === 0\}/);
});

test('wires QR document capture with polling, processed viewing and downloads', () => {
  for (const label of [
    'Subir con QR',
    'Documento recibido',
    'El sistema recorta y aplana automáticamente el documento',
  ]) {
    assert.ok(source.includes(label), `Missing QR capture UI: ${label}`);
  }
  assert.match(source, /createDocumentCaptureSession\(\{ investorId \}\)/);
  assert.match(source, /closeDocumentCaptureSession\(token\)/);
  assert.match(source, /buildMobileCaptureUrl\(\s*`\/captura-documento\/\$\{encodeURIComponent\(session\.token\)\}`/);
  assert.match(source, /import\('qrcode'\)/);
  assert.match(source, /getDocuments\(undefined, investorId\)/);
  assert.match(source, /window\.setInterval\([\s\S]*?3000\)/);
  assert.match(source, /viewDocument\(doc\.id, true\)/);
  assert.match(source, /downloadDocument\(doc\.id, doc\.name\)/);
  assert.doesNotMatch(source, /window\.confirm\(|window\.alert\(/);
});

test('builds real payment calendars, history and cut dates with shared helpers', () => {
  assert.match(source, /buildInvestmentMonthStrip\(investment, detail\?\.payments \?\? \[\]\)/);
  assert.match(source, /buildInvestorHistoryFeed\(investments, detailsById\)/);
  assert.match(source, /getNextInvestorCut\(investments\)/);
  assert.match(source, /getNextInvestorCut\(\[investment\]\)/);
  assert.match(source, /getInvestorCutDaysLabel\(investments\)/);
  assert.match(source, /getInvestment\(id\)/);
  assert.match(source, /filteredHistory\.slice\(0, 7\)/);
  assert.match(source, /aria-pressed=\{historyFilter === filter\.value\}/);
  assert.match(source, /No se pudo actualizar el historial y el calendario de pagos/);
  assert.match(source, /Sin movimientos registrados todavía/);
});

test('wires capital, payments, receipts, notes and documents to real APIs', () => {
  assert.doesNotMatch(source, /\/inversionistas\/pago/);
  assert.doesNotMatch(source, /<InvestorPaymentDialog/);
  assert.match(
    source,
    /\/inversionistas\/\$\{investorId\}\/pagar\?investmentId=\$\{primaryPayableInvestment\.id\}/,
  );
  assert.match(
    source,
    /\/inversionistas\/\$\{investorId\}\/pagar\?investmentId=\$\{investment\.id\}/,
  );
  assert.match(
    source,
    /\/inversionistas\/\$\{investorId\}\/pagar\?investmentId=\$\{investment\.id\}&mode=withdrawal/,
  );
  assert.match(source, /invalidateAfterInvestorMutation\(\{ investorId \}\)/);
  assert.match(source, /revalidateClientCacheKey\(`investor-investment-details:\$\{investorId\}`\)/);
  assert.match(source, /addInvestmentCapital\(before\.id, \{/);
  assert.match(source, /oldIds\.has\(item\.id\)/);
  assert.match(source, /<PaymentReceiptModal/);
  assert.match(source, /<CapitalAdditionReceiptModal/);
  assert.match(
    source,
    /onCreated=\{\(created, \{ openReceipt \}\) => \{\s*refreshInvestorData\(\);\s*if \(openReceipt\) setNewInvestmentReceipt\(created\);/,
  );
  assert.match(source, /investment=\{newInvestmentReceipt\}/);
  assert.match(source, /onClose=\{\(\) => setNewInvestmentReceipt\(null\)\}/);
  assert.match(source, /updateInvestor\(investorId, \{ notes: noteDraft\.trim\(\) \}\)/);
  assert.match(source, /downloadDocument\(doc\.id, doc\.name\)/);
  assert.match(source, /createDocument\(formData\)/);
  assert.match(source, /rounded-\[20px\] border border-border-soft bg-card p-6/);
});

test('uses theme tokens without hardcoded hex colors or broken UTF-8 text', () => {
  for (const componentSource of [source, quickInvestmentSource]) {
    assert.doesNotMatch(componentSource, /#[\da-f]{3,8}\b/i);
    assert.doesNotMatch(componentSource, /\uFFFD|Ã[¡©­³º±]|â€|alert\(/);
  }
});
