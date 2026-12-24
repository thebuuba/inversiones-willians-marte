import assert from 'node:assert/strict';
import test from 'node:test';
import { loanStatus, repaymentPercent, summarizePortfolio } from './loan-cockpit.helpers.ts';

test('repayment progress uses contract money and clamps debt and overpayment', () => {
  assert.equal(repaymentPercent(120_000, 30_000), 75);
  assert.equal(repaymentPercent(120_000, 140_000), 0);
  assert.equal(repaymentPercent(120_000, -100), 100);
  assert.equal(repaymentPercent(0, 0), 0);
  assert.equal(repaymentPercent(Number.NaN, 100), 0);
});

test('terminal loan statuses override the collection classification', () => {
  assert.equal(loanStatus({ status: 'PAID', collectionStatus: 'LATE' }), 'Pagado');
  assert.equal(loanStatus({ status: 'CANCELLED', collectionStatus: 'EXPIRED' }), 'Cancelado');
});

test('portfolio risk includes expired loans and excludes terminal balances', () => {
  const summary = summarizePortfolio([
    { status: 'ACTIVE', collectionStatus: 'CURRENT', principal: 100, balance: 80 },
    { status: 'ACTIVE', collectionStatus: 'LATE', principal: 200, balance: 120 },
    { status: 'ACTIVE', collectionStatus: 'EXPIRED', principal: 300, balance: 250 },
    { status: 'ACTIVE', collectionStatus: 'PENDING', principal: 400, balance: 200 },
    { status: 'PAID', collectionStatus: 'LATE', principal: 500, balance: 0 },
    { status: 'CANCELLED', collectionStatus: 'EXPIRED', principal: 600, balance: 600 },
  ]);
  assert.equal(summary.total, 6);
  assert.equal(summary.active, 4);
  assert.equal(summary.principal, 1000);
  assert.equal(summary.balance, 650);
  assert.equal(summary.risk, 2);
  assert.equal(summary.riskShare, 50);
  assert.deepEqual(summary.counts, {
    'Al día': 1,
    Próximos: 0,
    Pendientes: 1,
    Atrasados: 1,
    Vencidos: 1,
    Pagados: 1,
  });
});

test('upcoming loans are counted under Próximos without increasing risk', () => {
  const summary = summarizePortfolio([
    { status: 'ACTIVE', collectionStatus: 'UPCOMING', principal: 20_000, balance: 20_000 },
    { status: 'ACTIVE', collectionStatus: 'CURRENT', principal: 10_000, balance: 10_000 },
  ]);
  assert.equal(loanStatus({ status: 'ACTIVE', collectionStatus: 'UPCOMING' }), 'Próximo');
  assert.equal(summary.counts['Próximos'], 1);
  assert.equal(summary.risk, 0);
});

test('empty portfolios have no risk and malformed money fails explicitly', () => {
  assert.equal(summarizePortfolio([]).riskShare, 0);
  assert.throws(
    () =>
      summarizePortfolio([
        { status: 'ACTIVE', collectionStatus: 'CURRENT', principal: Number.NaN, balance: 30 },
      ]),
    /Resumen incompleto/,
  );
});
