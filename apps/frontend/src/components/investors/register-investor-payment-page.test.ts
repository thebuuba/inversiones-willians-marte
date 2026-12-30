import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('./register-investor-payment-page.tsx', import.meta.url), 'utf8');

test('is the embedded investor payment form rather than the removed standalone page', () => {
  assert.doesNotMatch(source, /RegisterInvestorPaymentPage/);
  assert.doesNotMatch(source, /\/inversionistas\/pago/);
  assert.doesNotMatch(source, /Selecciona inversionista e inversión/);
  assert.doesNotMatch(source, /getInvestors\(\)/);
  assert.doesNotMatch(source, /receiptsOpen/);
  assert.match(source, /export function InvestorPaymentForm/);
});

test('guards recent investment payments in the embedded form', () => {
  assert.match(source, /findRecentPayment\(payments, \{ targetDate: paymentDate \}\)/);
  assert.match(source, /\[payments, paymentDate\]/);
  assert.match(
    source,
    /const formFields = investment && investor && \([\s\S]*?<RecentPaymentBanner match=\{recentPayment\} currentAmount=\{safeAmount\}/,
  );
  assert.match(source, /if \(recentPayment\) \{\s*setConfirmDuplicateOpen\(true\);\s*return;/);
  assert.match(
    source,
    /async function executePayment\(\)[\s\S]*?setConfirmDuplicateOpen\(false\)[\s\S]*?await createInvestorPayment\(/,
  );
  assert.match(
    source,
    /<RecentPaymentConfirmModal\s+open=\{confirmDuplicateOpen\}\s+match=\{recentPayment\}/,
  );
  assert.match(source, /onCancel=\{\(\) => setConfirmDuplicateOpen\(false\)\}/);
  assert.match(source, /onConfirm=\{\(\) => void executePayment\(\)\}/);
});

test('allows another investment payment without showing an existing-payment notice', () => {
  assert.doesNotMatch(source, /Este período ya tiene pagos/);
  assert.doesNotMatch(source, /Puedes registrar otro pago o complemento/);
  assert.match(source, /<form onSubmit=\{handleSubmit\}/);
});

test('uses full screen width without cramped max-w-7xl side gaps', () => {
  assert.match(source, /<div className="w-full space-y-4">/);
  assert.doesNotMatch(source, /mx-auto max-w-7xl/);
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

test('investor payment form lets user decide whether payment or withdrawal counts in Caja', () => {
  assert.match(source, /const \[affectsBalance, setAffectsBalance\] = useState\(true\)/);
  assert.match(source, /<CountInCashToggle/);
  assert.match(source, /direction="out"/);
  assert.match(source, /checked=\{affectsBalance\}/);
  assert.match(source, /await withdrawInvestmentCapital\(investment\.id, \{[\s\S]*?affectsBalance,/);
  assert.match(source, /await createInvestorPayment\(\{[\s\S]*?affectsBalance,/);
});
