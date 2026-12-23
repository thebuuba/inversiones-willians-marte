import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('./register-investor-payment-page.tsx', import.meta.url), 'utf8');

test('guards recent investment payments in both standalone and embedded forms', () => {
  assert.match(source, /findRecentPayment\(payments, \{ targetDate: paymentDate \}\)/);
  assert.match(source, /\[payments, paymentDate\]/);
  assert.match(source, /const formFields = investment && investor && \([\s\S]*?<RecentPaymentBanner match=\{recentPayment\} currentAmount=\{safeAmount\}/);
  assert.match(source, /if \(recentPayment\) \{\s*setConfirmDuplicateOpen\(true\);\s*return;/);
  assert.match(source, /async function executePayment\(\)[\s\S]*?setConfirmDuplicateOpen\(false\)[\s\S]*?await createInvestorPayment\(/);
  assert.match(source, /<RecentPaymentConfirmModal\s+open=\{confirmDuplicateOpen\}\s+match=\{recentPayment\}/);
  assert.match(source, /onCancel=\{\(\) => setConfirmDuplicateOpen\(false\)\}/);
  assert.match(source, /onConfirm=\{\(\) => void executePayment\(\)\}/);
  assert.equal(source.match(/\{duplicateConfirmation\}/g)?.length, 2);
});

test('allows another investment payment without showing an existing-payment notice', () => {
  assert.doesNotMatch(source, /Este período ya tiene pagos/);
  assert.doesNotMatch(source, /Puedes registrar otro pago o complemento/);
  assert.match(source, /<form onSubmit=\{handleSubmit\}>/);
});

test('uses full screen width without cramped max-w-7xl side gaps', () => {
  assert.match(source, /<div className="w-full space-y-4">/);
  assert.doesNotMatch(source, /mx-auto max-w-7xl/);
});

test('supports standalone investor and investment selection without redirecting away', () => {
  assert.doesNotMatch(source, /router\.replace\('\/inversionistas'\)/);
  assert.match(source, /getInvestors\(\)/);
  assert.match(source, /Selecciona inversionista e inversión/);
});

test('supports editable payment date, all 4 payment methods, reference, notes, and live FIFO allocation preview', () => {
  assert.match(source, /type="date"/);
  assert.match(source, /Cheque/);
  assert.match(source, /Referencia \/ Comprobante/);
  assert.match(source, /Notas/);
  assert.match(source, /simulateInvestorPaymentAllocation/);
  assert.match(source, /reference:/);
  assert.match(source, /notes:/);
});

test('always opens the receipt after registering an investment payment', () => {
  assert.doesNotMatch(source, /Generar recibo/);
  assert.doesNotMatch(source, /generateReceipt/);
  assert.match(
    source,
    /const payment = await createInvestorPayment\([\s\S]*?setCreatedPayment\(payment\)/,
  );
});

test('lists and opens investment receipts cleanly below the payment desk', () => {
  assert.match(source, /const \[receiptsOpen, setReceiptsOpen\] = useState\(false\)/);
  assert.match(source, /payments\.map\(\(payment\) =>/);
  assert.match(source, /onClick=\{\(\) => setReceiptToView\(payment\)\}/);
  assert.match(source, /payment=\{receiptToView\}/);
});

test('investor payment page lets user decide whether payment or withdrawal counts in Caja', () => {
  assert.match(source, /const \[affectsBalance, setAffectsBalance\] = useState\(true\)/);
  assert.match(source, /<CountInCashToggle/);
  assert.match(source, /direction="out"/);
  assert.match(source, /checked=\{affectsBalance\}/);
  assert.match(source, /await withdrawInvestmentCapital\(investment\.id, \{[\s\S]*?affectsBalance,/);
  assert.match(source, /await createInvestorPayment\(\{[\s\S]*?affectsBalance,/);
});
