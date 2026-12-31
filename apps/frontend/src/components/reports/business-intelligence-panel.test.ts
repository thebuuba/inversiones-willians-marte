import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const component = readFileSync(
  new URL('./business-intelligence-panel.tsx', import.meta.url),
  'utf8',
);
const reportPage = readFileSync(
  new URL('../../app/reportes/page.tsx', import.meta.url),
  'utf8',
);

test('uses the Polymet surface, typography, money, and semantic state tokens', () => {
  assert.match(component, /rounded-panel bg-card/);
  assert.match(component, /shadow-card/);
  assert.match(component, /tabular-nums/);
  assert.match(component, /ScaledMoney/);
  assert.match(component, /bg-state-(?:success|warning|danger)/);
  assert.doesNotMatch(component, /#[0-9a-f]{3,8}\b/i);
  assert.doesNotMatch(component, /\bbg-black\b|\bbg-text-primary\b/);
  assert.doesNotMatch(component, /\b(?:window\.)?alert\s*\(/);
});

test('guards the admin-only endpoint and uses the required cache contract', () => {
  assert.match(component, /usePermissions\(\)/);
  assert.match(component, /if \(!can\('reports\.viewFinancial'\)\) return null/);
  assert.match(component, /'reports:business-intelligence:v1'/);
  assert.match(component, /getBusinessIntelligence/);
  assert.match(component, /60_000/);
  assert.match(component, /No se pudo cargar la inteligencia financiera\./);
});

test('renders loading, error, retry, and empty states', () => {
  assert.match(component, /SkeletonBone/);
  assert.match(component, /role="alert"/);
  assert.match(component, /Reintentar/);
  assert.match(component, /EmptyState/);
});

test('renders liquidity horizons, idle cash alert, and requested liquidity metrics', () => {
  assert.match(component, /const horizonDays = \[7, 15, 30\] as const/);
  assert.match(component, /7, 15 y 30 días/);
  assert.match(component, /Cobros ajustados/);
  assert.match(component, /Salidas pasivo/);
  assert.match(component, /Caja proyectada/);
  assert.match(component, /coveragePct/);
  assert.match(component, /idleCashAlert\.active && data\.idleCashAlert\.message/);
  assert.match(component, /idleCashAlert\.idleAmount/);
});

test('links portfolio and payment-day drilldowns to their exact routes', () => {
  assert.match(component, /href=\{`\/carteras\/\$\{encodeURIComponent\(row\.portfolioId\)\}`\}/);
  assert.match(component, /href=\{`\/prestamos\?paymentDay=\$\{row\.day\}`\}/);
  assert.match(component, /portfolioPerformance/);
  assert.match(component, /paymentDayRisk\.slice\(0, 8\)/);
});

test('mounts business intelligence inside the tabbed reports page alongside smart financial panels', () => {
  assert.match(reportPage, /import \{ BusinessIntelligencePanel \} from '@\/components\/reports\/business-intelligence-panel'/);
  assert.match(reportPage, /<BusinessIntelligencePanel section="liquidity" \/>/);
  assert.match(reportPage, /<BusinessIntelligencePanel\s+section="portfolios"/);
  assert.match(reportPage, /<SmartFinancialPanels overview=\{overview\} section="pnl"/);
  assert.match(reportPage, /<SmartFinancialPanels\s+overview=\{overview\}\s+section="cashflow"/);
  assert.match(reportPage, /<SmartFinancialPanels overview=\{overview\} section="settlement"/);
});
