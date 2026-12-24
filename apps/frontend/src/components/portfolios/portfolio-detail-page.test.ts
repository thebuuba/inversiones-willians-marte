import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const detail = readFileSync(new URL('./portfolio-detail-page.tsx', import.meta.url), 'utf8');
const directory = readFileSync(new URL('./portfolios-page.tsx', import.meta.url), 'utf8');
const apiClient = readFileSync(new URL('../../lib/api/portfolios.ts', import.meta.url), 'utf8');

function assertCleanUtf8(source: string) {
  assert.doesNotMatch(source, /\uFFFD|\uFEFF|Ã|Â|â€|ðŸ/);
}

test('portfolio detail follows the luminous policy and semantic color contract', () => {
  assert.match(detail, /iwm-client-hero-gradient/);
  assert.match(detail, /import\s*\{[^}]*getPortfolioPolicy[^}]*\}\s*from '@inversiones\/shared'/);
  assert.match(detail, /getPortfolioPolicy\(portfolio\)/);
  assert.match(detail, /Sin mora/);
  assert.doesNotMatch(detail, /bg-text-primary|bg-black|\balert\s*\(/);
  assert.doesNotMatch(detail, /#[\da-f]{3,8}\b/i);
  assertCleanUtf8(detail);
});

test('portfolio directory keeps luminous styling and Dominican policy templates', () => {
  assert.match(directory, /iwm-client-hero-gradient/);
  assert.match(
    directory,
    /import\s*\{[^}]*getPortfolioPolicy[^}]*isNoLateFeePortfolio[^}]*\}\s*from '@inversiones\/shared'/,
  );
  assert.match(directory, /getPortfolioPolicy\(portfolio\)/);
  assert.match(directory, /isNoLateFeePortfolio\(/);
  assert.match(directory, /Regalía Diciembre/);
  assert.match(directory, /Sueldo 14/);
  assert.doesNotMatch(directory, /bg-text-primary|bg-black|\balert\s*\(/);
  assertCleanUtf8(directory);
});

test('detail preserves collection, client, and portfolio-scoped creation links', () => {
  assert.match(detail, /\/prestamos\/nuevo\?portfolioId=\$\{portfolio\.id\}/);
  assert.match(detail, /\/prestamos\/cobrar\?loanId=\$\{loan\.id\}/);
  assert.match(detail, /\/clientes\/\$\{loan\.client\.id\}/);
  assert.match(detail, /loan\.endDate\s*\?\?\s*loan\.nextPaymentDate/);
  assert.match(detail, /loan\.lateFeeEnabled === false/);
  assert.match(detail, /Por préstamo/);
  assert.match(detail, /Por cliente/);
  assert.match(detail, /Reintentar/);
  assert.match(detail, /Crear primer préstamo en esta cartera/);
});

test('detail supports configuring default payment method via updatePortfolio', () => {
  assert.match(apiClient, /export async function updatePortfolio\(/);
  assert.match(detail, /OFFICE_PAYMENT_METHODS/);
  assert.match(detail, /inferDefaultPaymentMethodForPortfolio/);
  assert.match(detail, /updatePortfolio\(/);
  assert.match(detail, /Configurar cartera/);
});
