import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const loanDetailSource = readFileSync(
  new URL('./loan-detail-page.tsx', import.meta.url),
  'utf8',
);
const editorSource = readFileSync(
  new URL('./loan-inline-editor-form.tsx', import.meta.url),
  'utf8',
);
const payoffPanelSource = readFileSync(
  new URL('./loan-payoff-panel.tsx', import.meta.url),
  'utf8',
);
const combinedLoanDetailSource = [loanDetailSource, editorSource, payoffPanelSource].join('\n');

test('loan detail page follows Polymet Fintech tokens without hardcoded colors or alert()', () => {
  assert.doesNotMatch(combinedLoanDetailSource, /bg-text-primary/);
  assert.doesNotMatch(combinedLoanDetailSource, /bg-black/);
  assert.doesNotMatch(
    combinedLoanDetailSource,
    /#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})\b/i,
  );
  assert.doesNotMatch(combinedLoanDetailSource, /alert\(/);
});

test('loan detail page integrates inline receipt editing, portfolio assignment and receipt modals', () => {
  assert.match(combinedLoanDetailSource, /\bLoanPaymentReceiptModal\b/);
  assert.match(combinedLoanDetailSource, /\bEditPaymentReceiptModal\b/);
  assert.match(combinedLoanDetailSource, /\bLoanDisbursementReceiptModal\b/);
  assert.match(combinedLoanDetailSource, /\bLoanCapitalReceiptModal\b/);
  assert.match(combinedLoanDetailSource, /\bupdateLoan\b/);
  assert.match(combinedLoanDetailSource, /\bgetPortfolios\b/);
});

test('indefinite loans expose mistake-proof capital additions and reprintable receipts', () => {
  assert.match(
    loanDetailSource,
    /loan\.interestType === 'INDEFINITE' && \['ACTIVE', 'OVERDUE'\]\.includes\(loan\.status\)/,
  );
  assert.match(loanDetailSource, /Sumar capital/);
  assert.match(loanDetailSource, /id="add-capital-section"/);
  assert.match(loanDetailSource, /capitalAmountRef\.current\?\.focus\(\)/);
  assert.match(loanDetailSource, /Impacto estimado/);
  assert.match(loanDetailSource, /La fecha efectiva no puede ser anterior al inicio del préstamo/);
  assert.match(loanDetailSource, /cuota\(s\) sin pagar con fecha/);
  assert.match(loanDetailSource, /Esas cuotas mantendrán su/);
  assert.match(loanDetailSource, /anterior a la última adición registrada/);
  assert.match(loanDetailSource, /toast\.success\('Capital agregado correctamente\.'\)/);
  assert.match(loanDetailSource, /setOpenCapitalReceipt/);
});

test('capital history is chronological and available from Resumen, Recibos and Cuotas', () => {
  assert.match(loanDetailSource, /a\.effectiveDate\.localeCompare\(b\.effectiveDate\)/);
  assert.match(loanDetailSource, /a\.createdAt\.localeCompare\(b\.createdAt\)/);
  assert.match(loanDetailSource, /Desembolso y adiciones de capital/);
  assert.match(loanDetailSource, /Desembolso inicial/);
  assert.match(loanDetailSource, /Adición #\{movement\.movementNumber\}/);
  assert.match(loanDetailSource, /Imprimir recibo/);
  assert.match(loanDetailSource, /Adición #\{movement\.movementNumber\} · Ver recibo/);
  assert.match(loanDetailSource, /Las cuotas anteriores al/);
  assert.match(loanDetailSource, /Capital previo/);
});

test('loan detail page renders luminous hero, rounded panels, client profile link and clean UTF-8', () => {
  assert.match(loanDetailSource, /iwm-client-hero-gradient/);
  assert.match(loanDetailSource, /rounded-panel/);
  assert.match(loanDetailSource, /\/clientes\/\$\{loan\.clientId\}/);
  assert.doesNotMatch(
    combinedLoanDetailSource,
    /\uFFFD|\u00C3[\u00A1\u00A9\u00AD\u00B3\u00BA\u00B1]|\u00E2\u20AC/,
  );
});

test('loan detail page renders a colorful installment strip with paid, overdue and upcoming states', () => {
  assert.match(loanDetailSource, /Progreso de cuotas/);
  assert.match(loanDetailSource, /bg-emerald-500/);
  assert.match(loanDetailSource, /bg-rose-500/);
  assert.match(loanDetailSource, /border-amber-400/);
});

test('loan detail page Recibos tab uses a compact single-row table with translated methods', () => {
  const recibosSectionMatch = loanDetailSource.match(
    /id="recibos-pagos"[\s\S]*?activeTab === 'Editar'/,
  );
  assert.ok(recibosSectionMatch, 'Expected Recibos section in loan-detail-page.tsx');
  const recibosSection = recibosSectionMatch[0];

  assert.match(loanDetailSource, /CASH:\s*'Efectivo'/);
  assert.match(loanDetailSource, /TRANSFER:\s*'Transferencia'/);
  assert.match(recibosSection, /<table\b/);
  assert.match(recibosSection, /Ver recibo/);
  assert.match(recibosSection, /formatPaymentMethod\(payment\.paymentMethod\)/);
  assert.match(recibosSection, /title="Editar pago"/);
  assert.doesNotMatch(recibosSection, /Desglose de aplicación no disponible/);
  assert.doesNotMatch(recibosSection, /Editar monto \/ datos/);
});

test('loan detail hero consolidates actions into a single unclipped Acciones dropdown menu', () => {
  const heroMatch = loanDetailSource.match(
    /aria-label="Resumen del préstamo"[\s\S]*?<\/section>/,
  );
  assert.ok(heroMatch, 'Expected loan hero section in loan-detail-page.tsx');
  const heroSection = heroMatch[0];

  assert.doesNotMatch(heroSection.split('\n')[0] ?? '', /overflow-hidden/);
  assert.match(heroSection, /aria-haspopup="menu"/);
  assert.match(heroSection, /role="menu"/);
  assert.match(heroSection, /Acciones/);
  assert.match(heroSection, /Registrar pago/);
  assert.match(heroSection, /href=\{`\/prestamos\/\$\{loan\.id\}\/editar`\}/);
  assert.match(heroSection, /Editar préstamo/);
  assert.match(heroSection, /Ver recibo de desembolso/);
  assert.match(heroSection, /Ver perfil del cliente/);
  assert.match(heroSection, /WhatsApp/);
  assert.match(heroSection, /Llamar/);
  assert.match(heroSection, /overflow-hidden rounded-panel/);
  assert.doesNotMatch(loanDetailSource, /Editar \/ Cartera/);
});

test('LoanInlineEditorForm exposes all editable loan conditions without wrapping DatePickerInput in label', () => {
  assert.match(editorSource, /export function LoanInlineEditorForm\(/);

  assert.match(editorSource, /Capital \(RD\$\)/);
  assert.match(editorSource, /Tasa mensual \(%\)/);
  assert.match(editorSource, /Monto de cuota \(RD\$, opcional\)/);
  assert.match(editorSource, /Cantidad de cuotas/);
  assert.match(editorSource, /Frecuencia/);
  assert.match(editorSource, /Fecha de entrega/);
  assert.match(editorSource, /Primera cuota/);
  assert.match(editorSource, /Próxima cuota pendiente/);
  assert.match(editorSource, /extractApiErrorMessage/);
  assert.match(editorSource, /data\?\.message \?\? data\?\.error/);
  assert.match(editorSource, /useCacheRevalidationVersion\('portfolios:with-loans'\)/);
  assert.match(editorSource, /isNoLateFeePortfolio\(selectedPortfolio\)/);
  assert.match(editorSource, /portfolioChanged \? undefined : \(portfolioId \|\| loan\.portfolio\?\.id\)/);
  assert.match(editorSource, /Fecha fija · Sin mora/);
  assert.match(editorSource, /disabled=\{!isAdmin \|\| noLateFeePortfolio\}/);
  assert.match(editorSource, /lateFeeEnabled = noLateFeePortfolio \? false : lateFeeEnabled/);
  assert.match(editorSource, /htmlFor=\{`loan-start-date-\$\{loan\.id\}`\}/);
  assert.match(editorSource, /htmlFor=\{`loan-first-payment-date-\$\{loan\.id\}`\}/);
  assert.doesNotMatch(editorSource, /<Field[^>]*>(?:(?!<\/Field>)[\s\S])*?<DatePickerInput/);
  assert.doesNotMatch(editorSource, /<label[^>]*>(?:(?!<\/label>)[\s\S])*?<DatePickerInput/);
});

test('LoanInlineEditorForm integrates editable schedule updates', () => {
  assert.match(editorSource, /<LoanScheduleEditorCard/);
  assert.match(editorSource, /buildInitialScheduleDrafts/);
  assert.match(editorSource, /summarizeScheduleDrafts/);
  assert.match(editorSource, /dto\.scheduleUpdates = scheduleSummary\.payload/);
});
