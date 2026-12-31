import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LoanPortfolioTab } from './loan-portfolio-tab';
import type { LoanDetail } from '@/lib/api/loans';

const loan: LoanDetail = {
  id: 'loan-fixture', loanNumber: 1, clientId: 4, productId: 'product-fixture',
  principal: 1000, interestRate: 0, interestType: 'FIXED', totalAmount: 1000,
  paymentFreq: 'MONTHLY', term: 1, startDate: '2026-12-01', endDate: '2026-12-31',
  status: 'ACTIVE', collectionStatus: 'CURRENT', balance: 1000, notes: null,
  createdAt: '2026-12-01', paidInstallments: 0, totalInstallments: 1, paymentProgress: 0,
  nextPaymentDate: '2026-12-31', schedule: [], payments: [],
  client: { id: 4, firstName: 'Cliente', lastName: 'Prueba', identification: null },
  product: { id: 'product-fixture', name: 'Producto de prueba' },
  portfolio: { id: 'portfolio-fixture', name: 'Regalía Diciembre', defaultPaymentMethod: 'Efectivo' },
};

test('read-only portfolio view preserves real identity, policy and destination without assignment controls', () => {
  const html = renderToStaticMarkup(createElement(LoanPortfolioTab, { loan, isAdmin: false, onSaved: async () => {} }));
  assert.match(html, /Regalía Diciembre/);
  assert.match(html, /Sin mora/);
  assert.match(html, /Efectivo/);
  assert.match(html, /href="\/carteras\/portfolio-fixture"/);
  assert.doesNotMatch(html, /Guardar cartera|Cambiar cartera/);
});

test('an unassigned loan remains explicitly unassigned and does not link to a made-up portfolio', () => {
  const html = renderToStaticMarkup(createElement(LoanPortfolioTab, { loan: { ...loan, portfolio: null }, isAdmin: false, onSaved: async () => {} }));
  assert.match(html, /Sin cartera asignada/);
  assert.doesNotMatch(html, /href="\/carteras\//);
});

test('quick portfolio creation intercepts Enter instead of submitting the parent loan form', () => {
  const source = readFileSync(new URL('./carteras-card.tsx', import.meta.url), 'utf8');
  assert.match(source, /if \(event.key === 'Enter'\) \{\s*event.preventDefault\(\);\s*event.stopPropagation\(\);\s*void handleCreate\(\)/);
  assert.match(source, /if \(saving \|\| !name \|\| name.length < 2\) return/);
  assert.match(source, /onSelectPortfolio\(created.id, created\)/);
});
