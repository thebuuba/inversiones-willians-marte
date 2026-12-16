import assert from 'node:assert/strict';
import test from 'node:test';
import type { InvestorItem, LoanSummary } from '@inversiones/shared';
import {
  DR_MARKET_BENCHMARKS,
  analyzeNewInvestmentOffer,
  analyzeNewLoanOffer,
  computeClientPunctualityScore,
  computeFundingCostSnapshot,
  formatDrMarketContext,
  resolveDynamicFundingTarget,
  type DrMarketRatesSnapshot,
} from './financial-intelligence.ts';

const marketRates: DrMarketRatesSnapshot = {
  source: 'bcrd-live',
  tpmAnnual: 5.5,
  activeBankRateAnnual: 13.65,
  passiveBankRateAnnual: 7.22,
  inflationAnnual: 3.5,
};

test('updates investment market context and funding recommendations with BCRD TPM', () => {
  const input = { capital: 500_000, rate: 3 };
  const baseline = analyzeNewInvestmentOffer({ ...input, marketRates });
  const higherTpm = analyzeNewInvestmentOffer({
    ...input,
    marketRates: { ...marketRates, tpmAnnual: 6.5 },
  });
  const lowerTpm = analyzeNewInvestmentOffer({
    ...input,
    marketRates: { ...marketRates, tpmAnnual: 4.5 },
  });

  assert.equal(baseline.bankBenchmarkLabel, 'BCRD en vivo · TPM 5.50% · Banca 7.22% / 13.65%');
  assert.equal(higherTpm.bankBenchmarkLabel, 'BCRD en vivo · TPM 6.50% · Banca 7.22% / 13.65%');
  assert.equal(baseline.recommendedRate, 2.5);
  assert.equal(higherTpm.recommendedRate, 2.75);
  assert.equal(lowerTpm.recommendedRate, 2.25);
  assert.equal(higherTpm.annualDeltaVsRecommended, 15_000);
  assert.equal(analyzeNewInvestmentOffer(input).bankBenchmarkLabel, 'Referencia RD · Bancos 8%–11% anual');
});

test('keeps funding targets within bounds and distinguishes fallback market references', () => {
  assert.equal(resolveDynamicFundingTarget(2_999_999), 2.5);
  assert.equal(resolveDynamicFundingTarget(3_000_000), 2.25);
  assert.equal(resolveDynamicFundingTarget(3_000_000, marketRates), 2.25);
  assert.equal(resolveDynamicFundingTarget(500_000, { ...marketRates, tpmAnnual: 5.6 }), 2.5);
  assert.equal(resolveDynamicFundingTarget(500_000, { ...marketRates, tpmAnnual: 20 }), 2.75);
  assert.equal(resolveDynamicFundingTarget(3_000_000, { ...marketRates, tpmAnnual: 0 }), 2);
  assert.equal(formatDrMarketContext(null), 'Referencia RD · Bancos 8%–11% anual');
  assert.equal(
    formatDrMarketContext({ ...marketRates, source: 'fallback' }),
    'BCRD ref. · TPM 5.50% · Banca 7.22% / 13.65%',
  );
});

test('updates loan market context and adjusts recommendations only above 15% active bank rates', () => {
  const input = {
    principal: 100_000,
    monthlyRate: 7,
    term: 12,
    paymentFrequency: 'MONTHLY' as const,
    amortizationType: 'SIMPLE' as const,
    clientPunctualityScore: 95,
  };
  const baseline = analyzeNewLoanOffer({ ...input, marketRates });
  const atThreshold = analyzeNewLoanOffer({
    ...input,
    marketRates: { ...marketRates, activeBankRateAnnual: 15 },
  });
  const higherRates = analyzeNewLoanOffer({
    ...input,
    marketRates: { ...marketRates, tpmAnnual: 6.5, activeBankRateAnnual: 15.01 },
  });

  assert.equal(baseline.marketContextLabel, 'BCRD en vivo · TPM 5.50% · Banca 7.22% / 13.65%');
  assert.equal(higherRates.marketContextLabel, 'BCRD en vivo · TPM 6.50% · Banca 7.22% / 15.01%');
  assert.equal(baseline.recommendedRate, 6);
  assert.equal(atThreshold.recommendedRate, baseline.recommendedRate);
  assert.equal(higherRates.recommendedRate, baseline.recommendedRate + 0.5);
  assert.equal(higherRates.presets[1].rate, higherRates.recommendedRate);
  assert.equal(analyzeNewLoanOffer(input).marketContextLabel, 'Referencia RD · Bancos 8%–11% anual');
});

function makeInvestor(
  id: string,
  investments: NonNullable<InvestorItem['investments']>,
): InvestorItem {
  const totalCapital = investments.reduce((s, i) => s + Number(i.capital), 0);
  const totalMonthly = investments.reduce((s, i) => s + Number(i.monthlyPayment), 0);
  return {
    id,
    code: `INV-${id}`,
    name: `Inversionista ${id}`,
    status: 'ACTIVE',
    capital: totalCapital,
    monthlyPayment: totalMonthly,
    rate: totalCapital > 0 ? Number(((totalMonthly / totalCapital) * 100).toFixed(2)) : 3,
    createdById: 'admin-1',
    createdAt: '2026-11-01T12:00:00.000Z',
    updatedAt: '2026-12-01T12:00:00.000Z',
    investments,
  };
}

test('computes live funding cost snapshot, high-rate savings, peak days, and lightest days', () => {
  const investors: InvestorItem[] = [
    makeInvestor('1', [
      {
        id: 'i1',
        investorId: '1',
        code: 'INV-0001-01',
        capital: 1_000_000,
        monthlyPayment: 30_000,
        rate: 3,
        startDate: '2026-11-25T12:00:00.000Z',
        nextDueDate: '2026-12-25T12:00:00.000Z',
        status: 'ACTIVE',
        createdById: 'admin-1',
        createdAt: '2026-11-25T12:00:00.000Z',
        updatedAt: '2026-11-25T12:00:00.000Z',
      },
      {
        id: 'i2',
        investorId: '1',
        code: 'INV-0001-02',
        capital: 500_000,
        monthlyPayment: 20_000,
        rate: 4,
        startDate: '2026-11-25T12:00:00.000Z',
        nextDueDate: '2026-12-25T12:00:00.000Z',
        status: 'ACTIVE',
        createdById: 'admin-1',
        createdAt: '2026-11-25T12:00:00.000Z',
        updatedAt: '2026-11-25T12:00:00.000Z',
      },
    ]),
    makeInvestor('2', [
      {
        id: 'i3',
        investorId: '2',
        code: 'INV-0002-01',
        capital: 500_000,
        monthlyPayment: 12_500,
        rate: 2.5,
        startDate: '2026-11-10T12:00:00.000Z',
        nextDueDate: '2026-12-10T12:00:00.000Z',
        status: 'ACTIVE',
        createdById: 'admin-1',
        createdAt: '2026-11-10T12:00:00.000Z',
        updatedAt: '2026-11-10T12:00:00.000Z',
      },
    ]),
  ];

  const snapshot = computeFundingCostSnapshot(investors);
  assert.equal(snapshot.activeInvestorsCount, 2);
  assert.equal(snapshot.activeInvestmentsCount, 3);
  assert.equal(snapshot.totalCapital, 2_000_000);
  assert.equal(snapshot.totalMonthlyCost, 62_500);
  assert.equal(snapshot.effectiveMonthlyCostPct, 3.13);
  assert.equal(snapshot.highRateCount, 1);
  assert.equal(snapshot.potentialMonthlySavingsAtThreePct, 5_000);
  assert.equal(snapshot.peakDays[0].day, 25);
  assert.equal(snapshot.peakDays[0].monthlyAmount, 50_000);
  assert.equal(snapshot.peakDays[0].sharePct, 80);
  assert.ok(!snapshot.lightestDays.includes(25));
});

test('analyzes new investment offers for DR rates and congested cut days', () => {
  const snapshot = computeFundingCostSnapshot([
    makeInvestor('1', [
      {
        id: 'i1',
        investorId: '1',
        code: 'INV-0001-01',
        capital: 1_000_000,
        monthlyPayment: 30_000,
        rate: 3,
        startDate: '2026-11-25T12:00:00.000Z',
        nextDueDate: '2026-12-25T12:00:00.000Z',
        status: 'ACTIVE',
        createdById: 'admin-1',
        createdAt: '2026-11-25T12:00:00.000Z',
        updatedAt: '2026-11-25T12:00:00.000Z',
      },
    ]),
  ]);

  const optimal = analyzeNewInvestmentOffer({
    capital: 500_000,
    rate: 2.5,
    startDate: '2027-01-03',
    fundingSnapshot: snapshot,
  });
  assert.equal(optimal.tone, 'optimal');
  assert.equal(optimal.cutDayCongested, false);

  const expensive = analyzeNewInvestmentOffer({
    capital: 1_000_000,
    rate: 4.5,
    startDate: '2027-01-25',
    fundingSnapshot: snapshot,
  });
  assert.equal(expensive.tone, 'danger');
  assert.equal(expensive.recommendedRate, DR_MARKET_BENCHMARKS.privateFundingTargetMonthly);
  assert.equal(expensive.annualDeltaVsRecommended, 240_000);
  assert.equal(expensive.cutDayCongested, true);
  assert.equal(expensive.suggestedCutDays.length, 3);
  assert.ok(!expensive.suggestedCutDays.includes(25));
});

test('analyzes new loan offers against live investor funding cost, punctuality, and 35% income cap', () => {
  const lowSpread = analyzeNewLoanOffer({
    principal: 100_000,
    monthlyRate: 4,
    term: 12,
    paymentFrequency: 'MONTHLY',
    amortizationType: 'SIMPLE',
    fundingCostMonthlyPct: 2.98,
    clientPunctualityScore: 94,
    clientMonthlyIncome: 60_000,
  });
  assert.equal(lowSpread.tone, 'danger');
  assert.equal(lowSpread.clientTierLabel, 'Cliente A · Excelente');
  assert.equal(lowSpread.netSpreadMonthlyPct, 1.02);
  assert.equal(lowSpread.presets.length, 3);

  const healthyAndAffordable = analyzeNewLoanOffer({
    principal: 100_000,
    monthlyRate: 7,
    term: 12,
    paymentFrequency: 'MONTHLY',
    amortizationType: 'SIMPLE',
    fundingCostMonthlyPct: 2.98,
    clientPunctualityScore: 95,
    clientMonthlyIncome: 60_000,
  });
  assert.equal(healthyAndAffordable.tone, 'optimal');
  assert.equal(healthyAndAffordable.affordabilityWarning, null);
  assert.equal(healthyAndAffordable.recommendedFrequency, 'MONTHLY');

  const highRiskAndStretched = analyzeNewLoanOffer({
    principal: 100_000,
    monthlyRate: 10,
    term: 4,
    paymentFrequency: 'MONTHLY',
    amortizationType: 'SIMPLE',
    fundingCostMonthlyPct: 2.98,
    clientPunctualityScore: 60,
    clientMonthlyIncome: 40_000,
  });
  assert.equal(highRiskAndStretched.clientTierLabel, 'Riesgo elevado · C/D');
  assert.equal(highRiskAndStretched.recommendedFrequency, 'WEEKLY');
  assert.ok(highRiskAndStretched.affordabilityWarning);
  assert.equal(highRiskAndStretched.tone, 'watch');
});

test('computes client punctuality score consistently for new, paid, and active loans', () => {
  assert.equal(computeClientPunctualityScore([]), null);
  const paidLoan = {
    id: 'l1',
    loanNumber: 1,
    status: 'PAID',
    principal: 10_000,
    totalAmount: 12_000,
    balance: 0,
    interestRate: 6,
    term: 6,
    paymentFreq: 'MONTHLY',
    startDate: '2026-01-01',
    schedule: [],
  } as unknown as LoanSummary;
  assert.equal(computeClientPunctualityScore([paidLoan]), 95);
});
