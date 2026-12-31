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
    /<h1 className="text-2xl font-bold leading-tight tracking-tight text-white \[overflow-wrap:anywhere\]">\s*\{investment\.investor\?\.name\}\s*<\/h1>/,
  );
  assert.match(
    source,
    /<p className="mt-1 text-base font-semibold tracking-wide text-white\/80 tabular-nums">\s*#\{formatInvestmentCode\(investment\.code\)\}\s*<\/p>/,
  );
});

test('uses the luminous investor design with safe tokens and clean UTF-8 Spanish', () => {
  assert.match(
    source,
    /<section className="iwm-investor-hero-gradient relative overflow-hidden rounded-panel p-6 text-white shadow-xl shadow-indigo-950\/20">/,
  );
  assert.match(source, /bg-white\/10/);
  assert.match(source, /divide-x sm:divide-white\/15/);
  assert.match(source, /bg-action-primary text-action-foreground shadow-action/);
  assert.equal((source.match(/bg-slate-950\/45/g) ?? []).length, 3);
  assert.equal((source.match(/rounded-\[20px\] bg-card shadow-modal/g) ?? []).length, 3);
  assert.match(source, /cn\(polymetInputClass, 'rounded-full tabular-nums'\)/);
  assert.doesNotMatch(source, /#[\da-f]{3,8}\b/i);
  assert.doesNotMatch(source, /\bbg-(?:black|text-primary|surface-muted-ui)\b/);
  assert.doesNotMatch(source, /\balert\s*\(/);
  assert.doesNotMatch(source, /\uFFFD|\u00C3[\u0080-\u00BF]|\u00C2[\u0080-\u00BF]|\u00E2[\u0080-\u00BF]/u);
  assert.match(source, /Inversión creada/);
  assert.match(source, /Próximo vencimiento/);
});
