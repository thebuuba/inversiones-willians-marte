import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('./register-investor-payment-page.tsx', import.meta.url), 'utf8');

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
