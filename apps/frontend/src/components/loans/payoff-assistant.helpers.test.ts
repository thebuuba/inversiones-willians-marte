import assert from 'node:assert/strict';
import test from 'node:test';
import type { LoanPayoffQuote } from '@inversiones/shared';
import { computePayoffEconomics } from './payoff-assistant.helpers.ts';

function makeQuote(overrides: Partial<LoanPayoffQuote> = {}): LoanPayoffQuote {
  return {
    payoffDate: '2026-12-18',
    capitalOutstanding: 10000,
    earnedInterest: 100,
    unearnedInterestDiscount: 1900,
    fees: 0,
    totalToPay: 10100,
    dailyInterest: 20,
    daysGenerated: 5,
    elapsedLoanDays: 5,
    totalPaidSoFar: 500,
    originalPrincipal: 10000,
    remainingContractBalance: 12000,
    minInterestDays: 15,
    protectedInterest: 300,
    protectedTotalToPay: 10300,
    minimumSafeTotal: 10000,
    fairTotalToPay: 10100,
    recommendedStrategy: 'PROTECTED_MINIMUM',
    ...overrides,
  };
}

test('mid-term fixed-rate payoff recovers principal, net profit, yield and client savings', () => {
  const quote = makeQuote({
    elapsedLoanDays: 90,
    totalPaidSoFar: 4500,
    capitalOutstanding: 6000,
    earnedInterest: 300,
    daysGenerated: 5,
    remainingContractBalance: 12000,
    totalToPay: 6300,
    fairTotalToPay: 6300,
    protectedInterest: 300,
    protectedTotalToPay: 6300,
    minimumSafeTotal: 6000,
    recommendedStrategy: 'FAIR_DAILY',
  });

  const economics = computePayoffEconomics(quote, quote.fairTotalToPay);

  assert.equal(economics.payoffAmount, 6300);
  assert.equal(economics.totalPaidSoFar, 4500);
  assert.ok(economics.totalPaidSoFar < economics.originalPrincipal);
  assert.equal(economics.totalReceived, 10800);
  assert.equal(economics.originalPrincipal, 10000);
  assert.equal(economics.ownerNetProfit, 800);
  assert.equal(economics.elapsedMonths, 3);
  assert.equal(economics.ownerMonthlyYieldPct, 2.7);
  assert.equal(economics.clientSavings, 5700);
  assert.equal(economics.agreedInterestToday, 300);
  assert.equal(economics.health, 'optimal');
  assert.equal(economics.hasProtectionTier, false);
});

test('very early payoff exposes the protection tier and recommends the protected minimum', () => {
  const quote = makeQuote();

  const economics = computePayoffEconomics(quote, quote.protectedTotalToPay);

  assert.equal(quote.elapsedLoanDays, 5);
  assert.ok(quote.elapsedLoanDays < quote.minInterestDays);
  assert.equal(quote.recommendedStrategy, 'PROTECTED_MINIMUM');
  assert.equal(economics.hasProtectionTier, true);
  assert.equal(economics.payoffAmount, 10300);
  assert.equal(economics.totalReceived, 10800);
  assert.equal(economics.ownerNetProfit, 800);
  assert.equal(economics.ownerMonthlyYieldPct, 48);
  assert.equal(economics.agreedInterestToday, 300);
  assert.equal(economics.clientSavings, 1700);
  assert.equal(economics.health, 'optimal');
});

test('custom agreed amount between the safe floor and fair total is flagged as discounted', () => {
  const quote = makeQuote();

  const economics = computePayoffEconomics(quote, 10050);

  assert.equal(economics.health, 'discounted');
  assert.equal(economics.payoffAmount, 10050);
  assert.equal(economics.agreedInterestToday, 50);
  assert.equal(economics.clientSavings, 1950);
  assert.equal(economics.ownerNetProfit, 550);
});

test('payoffs below the safe floor and above the contract balance expose their health states', () => {
  const quote = makeQuote();

  const below = computePayoffEconomics(quote, 9500);
  assert.equal(below.health, 'below_capital');
  assert.equal(below.agreedInterestToday, 0);
  assert.equal(below.ownerNetProfit, 0);

  const above = computePayoffEconomics(quote, 12500);
  assert.equal(above.health, 'above_contract');
  assert.equal(above.payoffAmount, 12500);
  assert.equal(above.clientSavings, 0);
});
