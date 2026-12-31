import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { getLoanCollectionStatus } from './loan-detail.helpers';
import { getLoanStatusBadgeClass, loanStatusVisuals } from '@/lib/loan-status-visuals';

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
const portfolioTabSource = readFileSync(
  new URL('./loan-portfolio-tab.tsx', import.meta.url),
  'utf8',
);
const combinedLoanDetailSource = [
  loanDetailSource,
  editorSource,
  payoffPanelSource,
  portfolioTabSource,
].join('\n');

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
    /loan\.interestType === 'INDEFINITE' &&\s+\['ACTIVE', 'OVERDUE'\]\.includes\(loan\.status\)/,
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

test('capital history is chronological and preserved in Recibos and Cuotas', () => {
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

test('loan workspace exposes the five focused tabs without inline loan editing', () => {
  assert.match(loanDetailSource, /type LoanTab = 'Cuotas' \| 'Recibos' \| 'Cartera' \| 'Cobranza' \| 'Garantias'/);
  assert.match(loanDetailSource, /label: 'Cuotas', title: 'Cuotas', icon: CalendarDays/);
  assert.match(loanDetailSource, /label: 'Recibos', title: 'Recibos y pagos', icon: ReceiptText/);
  assert.match(loanDetailSource, /label: 'Cartera', title: 'Cartera', icon: FolderOpen/);
  assert.match(loanDetailSource, /label: 'Cobranza', title: 'Cobranza', icon: PhoneCall/);
  assert.match(loanDetailSource, /label: 'Garantias', title: 'Garantías', icon: ShieldCheck/);
  assert.match(loanDetailSource, /tab\.label === 'Garantias'[\s\S]*?loan\.collaterals\?\.length \?\? 0/);
  assert.match(loanDetailSource, /activeTab === 'Garantias'[\s\S]*?<LoanCollateralsCard/);
  assert.match(
    loanDetailSource,
    /activeTab === 'Cartera'[\s\S]*?<LoanPortfolioTab[\s\S]*?onSaved=\{loadLoan\}/,
  );
  assert.doesNotMatch(loanDetailSource, /Editar y cartera/);
  assert.doesNotMatch(loanDetailSource, /activeTab === 'Editar'/);
  assert.doesNotMatch(loanDetailSource, /\bLoanInlineEditorForm\b/);
  assert.doesNotMatch(loanDetailSource, /Resumen y saldo/);
  assert.doesNotMatch(loanDetailSource, /activeTab === 'Resumen'/);
  assert.doesNotMatch(loanDetailSource, />Calendario de cuotas</);
});

test('payoff quote opens in LoanPayoffModal from progress and the actions menu', () => {
  assert.match(loanDetailSource, /const \[payoffOpen, setPayoffOpen\] = useState\(false\)/);
  assert.match(loanDetailSource, /<Calculator[\s\S]*?Saldar \/ Cotizar/);
  assert.match(loanDetailSource, /onClick=\{\(\) => setPayoffOpen\(true\)\}[\s\S]*?>Saldar \/ Cotizar</);
  assert.match(loanDetailSource, /Usa Saldar \/ Cotizar/);
  assert.match(loanDetailSource, /<LoanPayoffModal[\s\S]*?open=\{payoffOpen\}[\s\S]*?onClose=\{\(\) => setPayoffOpen\(false\)\}/);
  assert.match(payoffPanelSource, /export interface LoanPayoffModalProps/);
  assert.match(payoffPanelSource, /export function LoanPayoffModal/);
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
  assert.match(loanDetailSource, /bg-white/);
  assert.match(loanDetailSource, /bg-rose-300/);
  assert.match(loanDetailSource, /bg-amber-200 ring-1 ring-white\/80/);
  assert.match(loanDetailSource, /loan\.schedule\.length <= 36/);
  assert.match(loanDetailSource, /role="progressbar"/);
});

test('loan detail page Recibos tab uses a compact single-row table with translated methods', () => {
  const recibosSectionMatch = loanDetailSource.match(
    /id="recibos-pagos"[\s\S]*?activeTab === 'Cartera'/,
  );
  assert.ok(recibosSectionMatch, 'Expected Recibos section in loan-detail-page.tsx');
  const recibosSection = recibosSectionMatch[0];

  assert.match(loanDetailSource, /CASH:\s*'Efectivo'/);
  assert.match(loanDetailSource, /TRANSFER:\s*'Transferencia'/);
  assert.match(recibosSection, /<table\b/);
  assert.match(recibosSection, /Ver recibo/);
  assert.match(recibosSection, /loan\.interestType === 'INDEFINITE' \|\| capitalHistory\.length > 0/);
  assert.match(recibosSection, /Desembolso inicial/);
  assert.match(recibosSection, /Adición #\{movement\.movementNumber\}/);
  assert.match(recibosSection, /movement\.previousPrincipal \?\? 0/);
  assert.match(recibosSection, /movement\.newPrincipal \?\? 0/);
  assert.match(recibosSection, /movement\.notes/);
  assert.match(recibosSection, /Imprimir recibo/);
  assert.match(recibosSection, /Sumar capital/);
  assert.match(recibosSection, /canAddCapital && \([\s\S]*?id="add-capital-section"/);
  assert.doesNotMatch(
    recibosSection,
    /<label[^>]*>(?:(?!<\/label>)[\s\S])*?Fecha efectiva(?:(?!<\/label>)[\s\S])*?<DatePickerInput/,
  );
  assert.match(recibosSection, /formatPaymentMethod\(payment\.paymentMethod\)/);
  assert.match(recibosSection, /title="Editar pago"/);
  assert.doesNotMatch(recibosSection, /Desglose de aplicación no disponible/);
  assert.doesNotMatch(recibosSection, /Editar monto \/ datos/);
});

test('capital shortcut opens Recibos and focuses the moved capital form', () => {
  const focusAddCapitalMatch = loanDetailSource.match(
    /function focusAddCapital\(\) \{[\s\S]*?\n  \}/,
  );
  assert.ok(focusAddCapitalMatch, 'Expected focusAddCapital in loan-detail-page.tsx');
  assert.match(focusAddCapitalMatch[0], /setActiveTab\('Recibos'\)/);
  assert.match(focusAddCapitalMatch[0], /getElementById\('add-capital-section'\)/);
  assert.match(focusAddCapitalMatch[0], /capitalAmountRef\.current\?\.focus\(\)/);
  assert.doesNotMatch(focusAddCapitalMatch[0], /setActiveTab\('Editar'\)/);
});

test('loan detail header preserves quick actions and an unclipped operational dropdown', () => {
  const heroMatch = loanDetailSource.match(
    /<header[\s\S]*?<\/header>/,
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
  assert.match(heroSection, /roundActionClass/);
  for (const tone of ['call', 'message', 'statement', 'credit', 'edit']) assert.ok(heroSection.includes(`roundActionTones.${tone}`));
  assert.doesNotMatch(loanDetailSource, /Editar \/ Cartera/);
});

test('loan detail header portfolio badge links to the portfolio and falls back to portfolio assignment', () => {
  const heroMatch = loanDetailSource.match(
    /<header[\s\S]*?<\/header>/,
  );
  assert.ok(heroMatch, 'Expected loan hero section in loan-detail-page.tsx');
  const heroSection = heroMatch[0];

  assert.match(heroSection, /loan\.portfolio\?\.id \?/);
  assert.match(
    heroSection,
    /href=\{`\/carteras\/\$\{encodeURIComponent\(loan\.portfolio\.id\)\}`\}/,
  );
  assert.match(heroSection, /aria-label=\{`Ver cartera: \$\{loan\.portfolio\.name\}`\}/);
  assert.match(heroSection, /title="Ir a la cartera"/);
  assert.match(heroSection, /aria-label="Asignar cartera"/);
  assert.match(heroSection, />\s*Sin cartera\s*</);
});

test('loan detail Cuotas table uses compact sleek rows, badges and Cobrar pill', () => {
  const cuotasMatch = loanDetailSource.match(
    /id="calendario-cuotas"[\s\S]*?activeTab === 'Recibos'/,
  );
  assert.ok(cuotasMatch, 'Expected Cuotas section in loan-detail-page.tsx');
  const cuotasSection = cuotasMatch[0];

  assert.match(loanDetailSource, /compact\?: boolean/);
  assert.match(
    loanDetailSource,
    /compact \? 'px-2\.5 py-0\.5 text-\[11px\]' : 'px-3 py-1 text-xs'/,
  );
  assert.match(cuotasSection, /<table className="w-full whitespace-nowrap text-left text-xs tabular-nums">/);
  assert.match(cuotasSection, /<div className="mt-3 overflow-x-auto">/);
  assert.match(cuotasSection, /border-y border-border-soft bg-surface-subtle\/60 text-\[11px\] font-bold uppercase tracking-wider text-text-muted/);
  assert.match(cuotasSection, /<th key=\{label\} scope="col" className="px-4 py-2 font-semibold">/);
  assert.match(cuotasSection, /className="px-4 py-1\.5 font-bold"/);
  assert.match(cuotasSection, /className="px-4 py-1\.5"/);
  assert.match(cuotasSection, /className="px-4 py-1\.5 font-semibold"/);
  assert.doesNotMatch(cuotasSection, /px-5 py-4/);
  assert.match(cuotasSection, /<StatusBadge[\s\S]*?compact[\s\S]*?\/>/);
  assert.match(cuotasSection, /inline-flex h-6 items-center justify-center rounded-full bg-primary-soft px-2\.5 text-\[11px\] font-semibold text-primary transition hover:bg-action-primary-hover hover:text-action-foreground/);
  assert.match(cuotasSection, /<h2 className="text-\[15px\] font-bold text-text-primary">Cuotas<\/h2>/);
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
  assert.match(editorSource, /useCacheRevalidationVersion\('portfolios:lite'\)/);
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


test('loan header computes collection status while preserving terminal status labels', () => {
  assert.match(loanDetailSource, /getLoanCollectionStatus\(loan, new Date\(\), loan\.graceDays \?\? 7\)/);
  assert.match(loanDetailSource, /\['PAID', 'RESTRUCTURED', 'WRITTEN_OFF'\]\.includes\(loan\.status\)/);
  assert.match(loanDetailSource, /isFromPortfolio && returnPortfolioId/);
});

test('loan summary presents conditions and a capital-interest donut using real schedule interest', () => {
  assert.match(loanDetailSource, /grid gap-4 lg:grid-cols-12/);
  for (const span of [5, 4, 3]) assert.ok(loanDetailSource.includes(`lg:col-span-${span}`));
  assert.match(loanDetailSource, /Capital e interés/);
  assert.match(loanDetailSource, /loan\.interestType === 'INDEFINITE' && scheduledInterestPart === 0/);
  assert.match(loanDetailSource, /Number\(row\.interestPart \|\| 0\)/);
  assert.match(loanDetailSource, /stroke-action-primary/);
});

test('schedule filters preserve original installment numbering and collection restrictions', () => {
  assert.match(loanDetailSource, /\['Todas', 'Pagadas', 'Pendientes'\]/);
  assert.match(loanDetailSource, /filteredSchedules\.map/);
  assert.match(loanDetailSource, /loan\.schedule\.indexOf\(row\) \+ 1/);
  assert.match(loanDetailSource, /No hay cuotas en este filtro/);
  assert.match(loanDetailSource, /row\.status !== 'CANCELLED' &&\s+loan\.status !== 'PAID'/);
  assert.match(loanDetailSource, /<Link\s+href=\{collectHref\}/);
  assert.ok(loanDetailSource.includes('/prestamos/cobrar?'));
  assert.match(loanDetailSource, /router\.push\(collectHref\)/);
  assert.doesNotMatch(loanDetailSource, /QuickCollectLoanModal|setQuickCollectOpen/);
  for (const modal of ['LoanWriteOffModal', 'LoanVoidPaymentModal']) assert.ok(loanDetailSource.includes(modal));
});


test('indefinite overdue loans keep the amber collection status despite a past end date', () => {
  const loan = {
    balance: 15000,
    interestType: 'INDEFINITE',
    endDate: '2026-01-01',
    schedule: [{ dueDate: '2026-02-01', status: 'OVERDUE' }],
  };
  const now = new Date('2026-03-01T12:00:00');
  const status = getLoanCollectionStatus(loan, now, 7);
  assert.equal(status, 'Atrasado');
  assert.equal(getLoanStatusBadgeClass(status), loanStatusVisuals.LATE.badgeClassName);
  assert.equal(getLoanCollectionStatus({ ...loan, interestType: 'FIXED' }, now, 7), 'Vencido');
});
