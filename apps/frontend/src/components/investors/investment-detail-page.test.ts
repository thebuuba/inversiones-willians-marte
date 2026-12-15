import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('./investment-detail-page.tsx', import.meta.url), 'utf8');

test('shows history and receipts in the investment detail tabs', () => {
  assert.match(
    source,
    /const TABS = \['Historial de pagos', 'Movimientos de capital', 'Historial', 'Recibos'\]/,
  );
  assert.match(source, /tab === 2 && <InvestmentHistoryTab events=\{historyEvents\}/);
  assert.match(source, /tab === 3 && \(/);
  assert.match(source, /<InvestmentReceiptsTab/);
});

test('opens the payment history tab by default on initial visit', () => {
  assert.match(source, /const \[tab, setTab\] = useState<number>\(0\)/);
  assert.match(source, /onClick=\{\(\) => setTab\(index\)\}/);
});

test('builds the investment history from capital additions, withdrawals, and payments', () => {
  assert.match(source, /investment\.movements \?\? \[\]/);
  assert.match(source, /investment\.payments \?\? \[\]/);
  assert.match(source, /Inversión creada/);
  assert.match(source, /Aporte de capital registrado/);
  assert.match(source, /Devolución de capital registrada/);
  assert.match(source, /Pago de \$\{formatPaymentPeriods\(payment\)\}/);
});

test('supports capital withdrawals and direct investment editing without PAUSED status', () => {
  assert.match(source, /withdrawInvestmentCapital/);
  assert.match(source, /Retirar capital/);
  assert.match(source, /Retirar todo el capital/);
  assert.match(source, /CAPITAL_WITHDRAWAL/);
  assert.match(source, /updateInvestment/);
  assert.match(source, /Editar inversión/);
  assert.match(source, /value: 'ACTIVE', label: 'Activa'/);
  assert.match(source, /value: 'CLOSED', label: 'Retirada'/);
  assert.doesNotMatch(source, /PAUSED|Pausada/);
});

test('lists and opens every payment receipt for the investment', () => {
  assert.match(source, /payments\.map\(\(payment\) =>/);
  assert.match(source, /onClick=\{\(\) => onOpenReceipt\(payment\)\}/);
  assert.match(source, /<PaymentReceiptModal/);
});

test('renders the investment summary in a unified horizontal financial strip', () => {
  assert.match(source, /aria-label="Resumen financiero de la inversión"/);
  assert.match(source, /divide-x/);
});

test('prioritizes the investor name over the investment code', () => {
  assert.match(
    source,
    /<h1 className="text-\[29px\] font-bold leading-tight text-text-primary">\s*\{investment\.investor\?\.name\}\s*<\/h1>/,
  );
  assert.match(
    source,
    /<p className="mt-1 text-base font-semibold tracking-wide text-primary-accent">\s*\{investment\.code\}\s*<\/p>/,
  );
});
