import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PortfolioLoanRow } from './portfolio-detail-page';
import type { PortfolioLoan } from '@/lib/api/portfolios';

const detail = readFileSync(new URL('./portfolio-detail-page.tsx', import.meta.url), 'utf8');
const directory = readFileSync(new URL('./portfolios-page.tsx', import.meta.url), 'utf8');
const apiClient = readFileSync(new URL('../../lib/api/portfolios.ts', import.meta.url), 'utf8');

function assertCleanUtf8(source: string) {
  assert.doesNotMatch(source, /\uFFFD|\uFEFF|Ã|Â|â€|ðŸ/);
}

test('portfolio detail follows the luminous policy and semantic color contract', () => {
  assert.doesNotMatch(detail, /iwm-client-hero-gradient/);
  assert.match(detail, /aria-label="Resumen de la cartera"/);
  assert.match(detail, /roundActionClass/);
  assert.match(detail, /actionMotionClass/);
  assert.match(detail, /import\s*\{[^}]*getPortfolioPolicy[^}]*\}\s*from '@inversiones\/shared'/);
  assert.match(detail, /getPortfolioPolicy\(portfolio\)/);
  assert.match(detail, /Sin mora/);
  assert.doesNotMatch(detail, /bg-black|\balert\s*\(/);
  assert.match(detail, /role="tooltip"/);
  assert.doesNotMatch(detail, /#[\da-f]{3,8}\b/i);
  assertCleanUtf8(detail);
});

test('portfolio directory keeps luminous styling and Dominican policy templates', () => {
  assert.doesNotMatch(directory, /iwm-client-hero-gradient/);
  assert.match(directory, /bg-action-primary/);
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

const loan: PortfolioLoan = {
  id: 'loan-179',
  loanNumber: 179,
  clientId: 1035,
  principal: 20000,
  interestRate: 5,
  interestType: 'INDEFINITE',
  totalAmount: 24000,
  balance: 12345.5,
  status: 'ACTIVE',
  collectionStatus: 'CURRENT',
  createdAt: '2026-12-04T00:00:00Z',
  nextPaymentDate: '2026-12-30',
  endDate: '2027-12-15',
  lateFeeEnabled: false,
  amountToCollect: 1750.25,
  client: {
    id: 1035,
    firstName: 'Cliente',
    lastName: 'De prueba',
    identification: null,
    phone: '8295550142',
  },
  product: { id: 'product-1', name: 'Préstamo personal' },
};

test('loan rows preserve exact amounts and scoped collection/view destinations', () => {
  const html = renderToStaticMarkup(
    createElement(PortfolioLoanRow, {
      loan,
      portfolioId: 'cartera prueba',
      isFixedNoLateFee: true,
    }),
  );
  assert.ok(
    html.includes('href="/prestamos/loan-179?from=cartera&amp;portfolioId=cartera%20prueba"'),
  );
  assert.ok(
    html.includes(
      'href="/prestamos/cobrar?loanId=loan-179&amp;from=cartera&amp;portfolioId=cartera%20prueba"',
    ),
  );
  assert.match(html, /href="\/clientes\/1035"/);
  assert.match(html, /12,345/);
  assert.match(html, /\.50/);
  assert.match(html, /1,750/);
  assert.match(html, /Fecha límite \/ Cierre/);
  assert.match(html, /Sin mora/);
});

test('readonly rows keep view access and suppress collection without permission', () => {
  const html = renderToStaticMarkup(
    createElement(PortfolioLoanRow, {
      loan,
      portfolioId: 'p-1',
      isFixedNoLateFee: false,
      canCollect: false,
    }),
  );
  assert.match(html, /Ver préstamo/);
  assert.doesNotMatch(html, /href="\/prestamos\/cobrar/);
  assert.match(detail, /can\('portfolios.manage'\)/);
  assert.match(detail, /can\('loans.create'\)/);
  assert.match(detail, /can\('payments.create'\)/);
});

test('config mutation retains API, cache invalidation and original editable fields', () => {
  assert.match(detail, /name: nextName/);
  assert.match(detail, /description: nextDescription/);
  assert.match(detail, /defaultPaymentMethod: editPaymentMethod/);
  assert.match(detail, /invalidateAfterPortfolioMutation\(portfolio.id\)/);
  assert.match(detail, /configNameRef.current\?\.focus\(\)/);
  assert.match(detail, /getClientContactLinks\(client.phone\)/);
  assert.doesNotMatch(detail, /phoneDigits.length === 10/);
});

for (const [collectionStatus, label] of [
  ['CURRENT', 'Al día'], ['UPCOMING', 'Próximo'], ['PENDING', 'Pendiente'],
  ['LATE', 'Atrasado'], ['EXPIRED', 'Vencido'], ['UNKNOWN', 'Estado no disponible'],
] as const) {
  test(`portfolio loan row renders ${collectionStatus} without crashing or relabeling`, () => {
    const html = renderToStaticMarkup(createElement(PortfolioLoanRow, {
      loan: { ...loan, collectionStatus } as PortfolioLoan,
      portfolioId: 'portfolio-fixture',
      isFixedNoLateFee: false,
    }));
    assert.ok(html.includes(label));
    assert.ok(html.includes('12,345'));
  });
}
