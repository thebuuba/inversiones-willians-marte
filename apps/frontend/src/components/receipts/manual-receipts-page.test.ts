import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const bytes = readFileSync(new URL('./manual-receipts-page.tsx', import.meta.url));
const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);

function section(id: string): string {
  const match = source.match(new RegExp(`<section\\s+aria-labelledby="${id}"[\\s\\S]*?<\\/section>`));
  assert.ok(match, `Missing studio section: ${id}`);
  return match[0];
}

test('studio hero contains live receipt badges, the format switcher and both actions', () => {
  const hero = source.match(/<section\s+aria-label="Estudio de Recibos"[\s\S]*?<\/section>/)?.[0];
  assert.ok(hero);
  for (const feature of [
    'iwm-client-hero-gradient', 'rounded-panel', 'text-white',
    '>Recibos</h1>', "No. {receipt.receiptNumber || '—'}",
    'formatReceiptAmount(receipt.amount)', 'tabular-nums', 'backdrop-blur-md',
    'aria-label="Formato del recibo"', 'templates.map(',
    'aria-pressed={template === option.value}', 'setTemplate(option.value)',
    'bg-white text-primary font-bold shadow-sm', 'text-white/90 hover:bg-white/15',
    'onClick={resetReceipt}', 'Reiniciar', 'onClick={printReceipt}', 'Imprimir recibo',
  ]) assert.ok(hero.includes(feature), feature);
});

test('responsive studio split contains exactly three separate editor cards before the canvas', () => {
  assert.ok(source.includes('grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,470px)_minmax(0,1fr)]'));
  assert.match(source, /const studioCardClass = '[^']*rounded-panel bg-card p-5 shadow-card border border-border-soft\/70/);
  const cards = [...source.matchAll(/<section\s+aria-labelledby="([^"]+)"\s+className=\{studioCardClass\}/g)];
  assert.deepEqual(cards.map((match) => match[1]), [
    'receipt-payment-title', 'receipt-details-title', 'receipt-company-title',
  ]);
  assert.ok(source.indexOf('aria-labelledby="receipt-company-title"') < source.indexOf('aria-labelledby="receipt-preview-title"'));
  assert.match(source, /<div className="min-w-0 space-y-4">/);
});

test('payment card groups the prominent amount, live Spanish words, payment pills and reference', () => {
  const payment = section('receipt-payment-title');
  for (const feature of [
    'Monto y método', '<Banknote', 'rounded-full bg-state-success-bg',
    'RD$', 'text-2xl font-extrabold tabular-nums', 'inputMode="decimal"',
    'aria-describedby="receipt-amount-words"', 'aria-live="polite">{amountWords}',
    'rounded-xl bg-primary-soft/60 px-3.5 py-2 text-xs font-semibold text-primary',
    'Método de pago', "['Efectivo', 'Transferencia', 'Cheque', 'Tarjeta', 'Otro']",
    "update('paymentMethod', method)", 'aria-pressed={receipt.paymentMethod === method}',
    'Referencia', "update('reference', e.target.value)",
  ]) assert.ok(payment.includes(feature), feature);
  assert.doesNotMatch(payment, /receipt\.recipientName|receipt\.companyName/);
});

test('receipt details card keeps recipient, identification, date, concept, notes and cashier together', () => {
  const details = section('receipt-details-title');
  for (const feature of [
    'Datos del recibo', '<UserRound', 'rounded-full bg-primary-soft', 'sm:grid-cols-2',
    'Recibo No.', 'Fecha', 'Recibido de', 'Cédula / RNC',
    'Concepto', 'Notas adicionales', 'Recibido por (cajero)',
  ]) assert.ok(details.includes(feature), feature);
  for (const field of ['receiptNumber', 'issueDate', 'recipientName', 'recipientId', 'concept', 'notes', 'issuedBy']) {
    assert.ok(details.includes(`value={receipt.${field}}`), field);
    assert.ok(details.includes(`update('${field}', e.target.value)`), field);
  }
  assert.match(details, /sm:col-span-2[^\n]*>Concepto\s*<textarea/);
});

test('company card is collapsed by React state and has an accessible circular chevron toggle', () => {
  const company = section('receipt-company-title');
  assert.match(source, /\[companyExpanded, setCompanyExpanded\] = useState\(false\)/);
  for (const feature of [
    'Membrete de empresa', '<Building2', 'rounded-full bg-violet-500/12',
    'truncate', '{receipt.companyName', '<ChevronDown',
    'aria-expanded={companyExpanded}', 'aria-controls="receipt-company-fields"',
    'setCompanyExpanded((current) => !current)', 'hidden={!companyExpanded}',
    'transition-transform', 'motion-reduce:transition-none', "'rotate-180'",
    'Empresa', 'RNC', 'Teléfono', 'Dirección',
  ]) assert.ok(company.includes(feature), feature);
  for (const field of ['companyName', 'companyTaxId', 'companyPhone', 'companyAddress']) {
    assert.ok(company.includes(`value={receipt.${field}}`), field);
    assert.ok(company.includes(`update('${field}', e.target.value)`), field);
  }
  assert.doesNotMatch(source, /<\/?(?:details|summary)\b/i);
});

test('live print canvas sticks on desktop and exposes paper dimensions and a working print action', () => {
  const canvas = section('receipt-preview-title');
  for (const feature of [
    'xl:sticky xl:top-[84px]', 'rounded-panel border border-border-soft/70 bg-surface-subtle/85 p-5 shadow-card',
    'Vista previa en vivo', '{activeTemplate.dimension}', 'tabular-nums',
    'onClick={printReceipt}', 'Imprimir', 'py-8',
    '<ReceiptPreview amountWords={amountWords} data={receipt} template={template} />',
  ]) assert.ok(canvas.includes(feature), feature);
  for (const dimension of ['80 mm · Térmico', '8.5 × 11 · Vertical', '11 × 8.5 · Horizontal']) {
    assert.ok(source.includes(dimension), dimension);
  }
  for (const paperClass of ['max-w-[302px]', 'aspect-[8.5/11]', 'aspect-[11/8.5]', 'shadow-xl']) {
    assert.ok(source.includes(paperClass), paperClass);
  }
});

test('studio preserves local draft, settings prefill, all templates, reset and the print document flow', () => {
  for (const feature of [
    'iwm:manual-receipt-draft', 'localStorage.getItem(DRAFT_KEY)',
    'localStorage.setItem(DRAFT_KEY, JSON.stringify(receipt))',
    'if (draftReady)', '...current, ...savedReceipt', 'getSettings()',
    'current.companyTaxId || settings.companyTaxId',
    'amountToSpanishWords(amount)', "value: 'pos'", "value: 'vertical'", "value: 'horizontal'",
    '...createEmptyReceipt()', 'companyName: current.companyName',
    'companyTaxId: current.companyTaxId', 'companyPhone: current.companyPhone',
    'companyAddress: current.companyAddress',
    'buildReceiptPrintDocument(receipt, template, amountWords)',
    'printHtmlDocument(buildReceiptPrintDocument(receipt, template, amountWords), { title })',
    "useShortcutAction('print', printReceipt)",
  ]) assert.ok(source.includes(feature), feature);
});

test('studio shows loading, empty and recoverable error states', () => {
  assert.match(section('receipt-company-title'), /settingsStatus === 'loading'[\s\S]*?role="status"[\s\S]*?SkeletonBone/);
  assert.match(section('receipt-company-title'), /settingsStatus === 'error'[\s\S]*?role="alert"[\s\S]*?setSettingsAttempt/);
  assert.match(section('receipt-preview-title'), /printError &&[\s\S]*?role="alert"/);
  assert.match(section('receipt-preview-title'), /emptyReceipt &&[\s\S]*?Completa el monto/);
});

test('studio uses Polymet tokens, circular actions and clean UTF-8 Spanish', () => {
  assert.doesNotMatch(source, /#[\da-f]{3,8}\b/i);
  assert.doesNotMatch(source, /\bbg-(?:black|text-primary|surface-muted-ui)\b/);
  assert.doesNotMatch(source, /\balert\s*\(/);
  assert.doesNotMatch(source, /\uFFFD|\u00C3[\u0080-\u00BF]|\u00C2[\u0080-\u00BF]|\u00E2\u20AC/);
  for (const word of ['método', 'Método', 'Cédula', 'Teléfono', 'Dirección', 'transacción', 'Térmico']) {
    assert.ok(source.includes(word), word);
  }
  const buttons = [...source.matchAll(/<button\b[\s\S]*?<\/button>/g)];
  assert.ok(buttons.length >= 6);
  for (const [button] of buttons) {
    assert.match(button, /rounded-full/);
    assert.match(button, /onClick=/);
    assert.match(button, /type="button"/);
  }
});
