import type { InvestorItem, LoanSummary } from '@inversiones/shared';

export interface DrMarketRatesSnapshot {
  source: 'bcrd-live' | 'fallback';
  tpmAnnual: number;
  activeBankRateAnnual: number;
  passiveBankRateAnnual: number;
  inflationAnnual: number;
  usdSell?: number;
  tpmPeriod?: string | null;
}

export function formatDrMarketContext(marketRates?: DrMarketRatesSnapshot | null): string {
  return marketRates
    ? `${marketRates.source === 'bcrd-live' ? 'BCRD en vivo' : 'BCRD ref.'} · TPM ${marketRates.tpmAnnual.toFixed(2)}% · Banca ${marketRates.passiveBankRateAnnual.toFixed(2)}% / ${marketRates.activeBankRateAnnual.toFixed(2)}%`
    : 'Referencia RD · Bancos 8%–11% anual';
}

export function resolveDynamicFundingTarget(
  capital: number,
  marketRates?: DrMarketRatesSnapshot | null,
): number {
  const baseTarget = capital >= 3_000_000 ? 2.25 : 2.5;
  const marketAdjustment = marketRates ? (marketRates.tpmAnnual - 5.5) * 0.2 : 0;
  return Math.min(2.75, Math.max(2, Math.round((baseTarget + marketAdjustment) / 0.25) * 0.25));
}

export const DR_MARKET_BENCHMARKS = {
  bankCertificateAnnualMin: 8,
  bankCertificateAnnualMax: 11,
  privateFundingTargetMonthly: 2.5,
  privateFundingHealthyMaxMonthly: 3.0,
  minHealthyNetSpreadMonthly: 2.5,
  operationalRiskBufferMonthly: 1.0,
  maxDailyOutflowSharePct: 12,
  maxHealthyDebtToIncomeRatio: 0.35,
} as const;

export type AdviceTone = 'optimal' | 'watch' | 'danger';

export interface DayOutflowLoad {
  day: number;
  count: number;
  monthlyAmount: number;
  sharePct: number;
}

export interface FundingCostSnapshot {
  activeInvestorsCount: number;
  activeInvestmentsCount: number;
  totalCapital: number;
  totalMonthlyCost: number;
  effectiveMonthlyCostPct: number;
  effectiveAnnualCostPct: number;
  highRateCount: number;
  highRateCapital: number;
  potentialMonthlySavingsAtThreePct: number;
  potentialMonthlySavingsAtTargetPct: number;
  dayLoads: Record<number, DayOutflowLoad>;
  peakDays: DayOutflowLoad[];
  lightestDays: number[];
}

export interface InvestmentOfferAdvice {
  tone: AdviceTone;
  recommendedRate: number;
  headline: string;
  detail: string;
  annualDeltaVsRecommended: number;
  bankBenchmarkLabel: string;
  selectedCutDay: number | null;
  cutDayCongested: boolean;
  cutDayLoad: DayOutflowLoad | null;
  suggestedCutDays: number[];
}

export interface LoanPresetOption {
  id: 'conservative' | 'recommended' | 'agile';
  label: string;
  rate: number;
  term: number;
  frequency: 'MONTHLY' | 'FORTNIGHTLY' | 'WEEKLY';
  estimatedInstallment: number;
}

export interface LoanOfferAdvice {
  tone: AdviceTone;
  marketContextLabel: string;
  clientTierLabel: string;
  fundingCostMonthlyPct: number;
  breakEvenMonthlyPct: number;
  netSpreadMonthlyPct: number;
  recommendedRate: number;
  recommendedTerm: number;
  recommendedFrequency: 'MONTHLY' | 'FORTNIGHTLY' | 'WEEKLY';
  headline: string;
  detail: string;
  affordabilityWarning: string | null;
  estimatedMonthlyBurden: number;
  debtToIncomePct: number | null;
  presets: LoanPresetOption[];
}

type PaymentFrequencyOption = LoanPresetOption['frequency'];

function toNumber(value: number | null | undefined): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function resolveUtcDay(...candidates: Array<string | null | undefined>): number {
  for (const candidate of candidates) {
    if (!candidate) continue;
    const date = new Date(candidate);
    if (!Number.isNaN(date.getTime())) {
      return date.getUTCDate();
    }
  }
  return 1;
}

function resolveUtcDayFromDate(value?: string | null): number | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.getUTCDate();
}

interface ActiveInvestmentEntry {
  capital: number;
  monthlyPayment: number;
  rate: number;
  dateRef: string | null | undefined;
}

export function computeClientPunctualityScore(loans?: LoanSummary[] | null): number | null {
  if (!loans?.length) return null;
  if (loans.every((loan) => loan.status === 'PAID')) return 95;

  const openLoans = loans.filter(
    (loan) => (loan.status === 'ACTIVE' || loan.status === 'OVERDUE') && Number(loan.balance) > 0,
  );

  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  let maxDays = 0;

  for (const loan of openLoans) {
    for (const installment of loan.schedule ?? []) {
      if (installment.status === 'PAID' || installment.status === 'CANCELLED') continue;
      const dueDate = new Date(installment.dueDate);
      if (Number.isNaN(dueDate.getTime())) continue;
      const dueUtc = Date.UTC(
        dueDate.getUTCFullYear(),
        dueDate.getUTCMonth(),
        dueDate.getUTCDate(),
      );
      const overdueDays = Math.floor((todayUtc - dueUtc) / 86_400_000);
      if (overdueDays > maxDays) maxDays = overdueDays;
    }
  }

  const overdueLoans = loans.filter((loan) => loan.status === 'OVERDUE').length;
  const penalty =
    (overdueLoans > 1 ? 8 : 0) + (overdueLoans > 0 && maxDays === 0 ? 15 : 0);

  return Math.max(20, Math.round(94 - maxDays * 2 - penalty));
}

export function computeFundingCostSnapshot(investors: InvestorItem[]): FundingCostSnapshot {
  const activeInvestments: ActiveInvestmentEntry[] = [];
  let activeInvestorsCount = 0;

  for (const investor of investors) {
    if (investor.status !== 'ACTIVE') continue;
    activeInvestorsCount += 1;

    const active = (investor.investments ?? []).filter(
      (investment) => investment.status === 'ACTIVE',
    );

    if (active.length === 0) {
      const capital = toNumber(investor.capital);
      const monthlyPayment = toNumber(investor.monthlyPayment);
      if (capital > 0 || monthlyPayment > 0) {
        activeInvestments.push({
          capital,
          monthlyPayment,
          rate: toNumber(investor.rate),
          dateRef: investor.startDate ?? investor.createdAt,
        });
      }
      continue;
    }

    for (const investment of active) {
      activeInvestments.push({
        capital: toNumber(investment.capital),
        monthlyPayment: toNumber(investment.monthlyPayment),
        rate: toNumber(investment.rate),
        dateRef: investment.nextDueDate ?? investment.startDate ?? investment.createdAt,
      });
    }
  }

  let totalCapital = 0;
  let totalMonthlyCost = 0;
  let highRateCount = 0;
  let highRateCapital = 0;
  let potentialMonthlySavingsAtThreePct = 0;
  let potentialMonthlySavingsAtTargetPct = 0;

  const dayLoads: Record<number, DayOutflowLoad> = {};
  for (let day = 1; day <= 31; day += 1) {
    dayLoads[day] = { day, count: 0, monthlyAmount: 0, sharePct: 0 };
  }

  for (const investment of activeInvestments) {
    totalCapital += investment.capital;
    totalMonthlyCost += investment.monthlyPayment;

    if (investment.rate > DR_MARKET_BENCHMARKS.privateFundingHealthyMaxMonthly) {
      highRateCount += 1;
      highRateCapital += investment.capital;
      potentialMonthlySavingsAtThreePct += Math.max(
        0,
        investment.monthlyPayment - (investment.capital * 3) / 100,
      );
    }

    if (investment.rate > DR_MARKET_BENCHMARKS.privateFundingTargetMonthly) {
      potentialMonthlySavingsAtTargetPct += Math.max(
        0,
        investment.monthlyPayment -
          (investment.capital * DR_MARKET_BENCHMARKS.privateFundingTargetMonthly) / 100,
      );
    }

    const day = resolveUtcDay(investment.dateRef);
    const load = dayLoads[day];
    load.count += 1;
    load.monthlyAmount += investment.monthlyPayment;
  }

  const effectiveMonthlyCostPct =
    totalCapital > 0
      ? Number(((totalMonthlyCost / totalCapital) * 100).toFixed(2))
      : DR_MARKET_BENCHMARKS.privateFundingTargetMonthly;
  const effectiveAnnualCostPct = Number((effectiveMonthlyCostPct * 12).toFixed(2));

  for (let day = 1; day <= 31; day += 1) {
    const load = dayLoads[day];
    load.sharePct =
      totalMonthlyCost > 0
        ? Number(((load.monthlyAmount / totalMonthlyCost) * 100).toFixed(1))
        : 0;
  }

  const peakDays = Object.values(dayLoads)
    .filter((load) => load.monthlyAmount > 0)
    .sort((a, b) => b.monthlyAmount - a.monthlyAmount)
    .slice(0, 3);

  const lightestDays = Array.from({ length: 28 }, (_, index) => dayLoads[index + 1])
    .sort((a, b) => a.monthlyAmount - b.monthlyAmount || a.count - b.count)
    .slice(0, 6)
    .map((load) => load.day);

  return {
    activeInvestorsCount,
    activeInvestmentsCount: activeInvestments.length,
    totalCapital,
    totalMonthlyCost,
    effectiveMonthlyCostPct,
    effectiveAnnualCostPct,
    highRateCount,
    highRateCapital,
    potentialMonthlySavingsAtThreePct: Math.round(potentialMonthlySavingsAtThreePct),
    potentialMonthlySavingsAtTargetPct: Math.round(potentialMonthlySavingsAtTargetPct),
    dayLoads,
    peakDays,
    lightestDays,
  };
}

export function analyzeNewInvestmentOffer(input: {
  capital: number;
  rate: number;
  startDate?: string | null;
  fundingSnapshot?: FundingCostSnapshot | null;
  marketRates?: DrMarketRatesSnapshot | null;
}): InvestmentOfferAdvice {
  const capital = toNumber(input.capital);
  const rate = Number(input.rate);
  const recommendedRate = resolveDynamicFundingTarget(capital, input.marketRates);
  const fundingSnapshot = input.fundingSnapshot ?? null;

  const selectedCutDay = resolveUtcDayFromDate(input.startDate);
  const cutDayLoad =
    selectedCutDay && fundingSnapshot
      ? fundingSnapshot.dayLoads[selectedCutDay] ?? null
      : null;
  const cutDayCongested = Boolean(
    cutDayLoad && cutDayLoad.sharePct >= DR_MARKET_BENCHMARKS.maxDailyOutflowSharePct,
  );
  const suggestedCutDays = (fundingSnapshot?.lightestDays ?? [3, 9, 18])
    .filter((day) => day !== selectedCutDay)
    .slice(0, 3);

  const annualDeltaVsRecommended =
    capital > 0 && rate > 0 ? Math.round(((rate - recommendedRate) / 100) * capital * 12) : 0;

  const bankBenchmarkLabel = formatDrMarketContext(input.marketRates);

  let tone: AdviceTone;
  let headline: string;
  let detail: string;

  if (!Number.isFinite(rate) || rate <= 0) {
    tone = 'watch';
    headline = 'Define una tasa mensual para evaluar el costo';
    detail = `Referencia RD: objetivo de ${recommendedRate}% mensual; techo privado sano de ${DR_MARKET_BENCHMARKS.privateFundingHealthyMaxMonthly}% mensual.`;
  } else if (rate > DR_MARKET_BENCHMARKS.privateFundingHealthyMaxMonthly) {
    tone = 'danger';
    headline = `Tasa alta para el mercado RD (${rate}% mensual = ${(rate * 12).toFixed(1)}% anual)`;
    detail = `Pagar por encima de ${DR_MARKET_BENCHMARKS.privateFundingHealthyMaxMonthly}% mensual comprime el margen de colocación; frente a ${recommendedRate}% recomendado el costo anual extra es RD$${annualDeltaVsRecommended.toLocaleString('es-DO')}.`;
  } else if (rate > recommendedRate) {
    tone = 'watch';
    headline = `Tasa aceptable (${rate}%), cerca del techo sano de 3%`;
    detail = `Ajustar a ${recommendedRate}% mensual ampliaría el spread frente a las tasas de préstamo y reduciría el costo anual en RD$${Math.abs(annualDeltaVsRecommended).toLocaleString('es-DO')}.`;
  } else {
    tone = 'optimal';
    headline = `Tasa competitiva y saludable (${rate}% mensual)`;
    detail = `Con ${rate}% mensual mantienes un margen sano frente a las tasas de préstamo en RD y por debajo del techo privado de ${DR_MARKET_BENCHMARKS.privateFundingHealthyMaxMonthly}% mensual.`;
  }

  return {
    tone,
    recommendedRate,
    headline,
    detail,
    annualDeltaVsRecommended,
    bankBenchmarkLabel,
    selectedCutDay,
    cutDayCongested,
    cutDayLoad,
    suggestedCutDays,
  };
}

function estimateInstallment(
  principal: number,
  ratePct: number,
  term: number,
  frequency: PaymentFrequencyOption,
): number {
  const periodicRate =
    frequency === 'WEEKLY' ? ratePct / 4 : frequency === 'FORTNIGHTLY' ? ratePct / 2 : ratePct;
  return term > 0 && principal > 0
    ? Math.round((principal / term + principal * (periodicRate / 100)) / 100) * 100
    : 0;
}

export function analyzeNewLoanOffer(input: {
  principal: number;
  monthlyRate: number;
  term: number;
  paymentFrequency: PaymentFrequencyOption;
  amortizationType: 'SIMPLE' | 'INDEFINITE' | 'NO_INTEREST';
  fundingCostMonthlyPct?: number | null;
  clientPunctualityScore?: number | null;
  clientMonthlyIncome?: number | null;
  clientActiveLoansCount?: number;
  marketRates?: DrMarketRatesSnapshot | null;
}): LoanOfferAdvice {
  const principal = toNumber(input.principal);
  const monthlyRate = Number(input.monthlyRate);
  const term = toNumber(input.term);
  const paymentFrequency = input.paymentFrequency;

  const fundingCost =
    input.fundingCostMonthlyPct != null && input.fundingCostMonthlyPct > 0
      ? input.fundingCostMonthlyPct
      : DR_MARKET_BENCHMARKS.privateFundingTargetMonthly;
  const breakEvenMonthlyPct = Number(
    (fundingCost + DR_MARKET_BENCHMARKS.operationalRiskBufferMonthly).toFixed(2),
  );

  const score = input.clientPunctualityScore ?? null;
  let clientTierLabel: string;
  let baseRate: number;
  let recommendedFrequency: PaymentFrequencyOption;
  let recommendedTerm: number;

  if (score != null && score >= 90) {
    clientTierLabel = 'Cliente A · Excelente';
    baseRate = principal >= 100_000 ? 6 : principal >= 30_000 ? 7 : 8;
    recommendedFrequency = 'MONTHLY';
    recommendedTerm = principal >= 100_000 ? 12 : 6;
  } else if (score != null && score >= 75) {
    clientTierLabel = 'Cliente B · Bueno';
    baseRate = principal >= 100_000 ? 7 : principal >= 30_000 ? 8 : 9;
    recommendedFrequency = 'FORTNIGHTLY';
    recommendedTerm = principal >= 100_000 ? 12 : 8;
  } else if (score != null) {
    clientTierLabel = 'Riesgo elevado · C/D';
    baseRate = principal >= 50_000 ? 10 : 12;
    recommendedFrequency = 'WEEKLY';
    recommendedTerm = 8;
  } else {
    clientTierLabel = 'Cliente nuevo';
    baseRate = principal >= 100_000 ? 7.5 : principal >= 30_000 ? 8.5 : 10;
    recommendedFrequency = 'FORTNIGHTLY';
    recommendedTerm = 8;
  }

  const marketAdjustment = (input.marketRates?.activeBankRateAnnual ?? 0) > 15 ? 0.5 : 0;
  const recommendedRate = Math.max(
    baseRate,
    Number((fundingCost + DR_MARKET_BENCHMARKS.minHealthyNetSpreadMonthly + 0.5).toFixed(1)),
  ) + marketAdjustment;

  const netSpreadMonthlyPct =
    input.amortizationType === 'NO_INTEREST'
      ? -fundingCost
      : Number((monthlyRate - fundingCost).toFixed(2));

  const currentInstallment = estimateInstallment(
    principal,
    monthlyRate,
    term,
    paymentFrequency,
  );
  const frequencyMultiplier =
    paymentFrequency === 'WEEKLY' ? 4 : paymentFrequency === 'FORTNIGHTLY' ? 2 : 1;
  const estimatedMonthlyBurden =
    input.amortizationType === 'INDEFINITE'
      ? principal * (monthlyRate / 100)
      : currentInstallment * frequencyMultiplier;

  const monthlyIncome = input.clientMonthlyIncome ?? null;
  let debtToIncomePct: number | null = null;
  let affordabilityWarning: string | null = null;

  if (monthlyIncome && monthlyIncome > 0 && estimatedMonthlyBurden > 0) {
    debtToIncomePct = Number(((estimatedMonthlyBurden / monthlyIncome) * 100).toFixed(1));
    if (debtToIncomePct > DR_MARKET_BENCHMARKS.maxHealthyDebtToIncomeRatio * 100) {
      affordabilityWarning = `La cuota consume el ${debtToIncomePct}% del ingreso mensual del cliente, por encima del tope sano del 35%. Considera ampliar el plazo o reducir el monto para proteger la capacidad de pago.`;
    }
  }

  let tone: AdviceTone;
  let headline: string;
  let detail: string;

  if (input.amortizationType === 'NO_INTEREST') {
    tone = 'watch';
    headline = 'Préstamo sin interés (costo de fondeo no cubierto)';
    detail = `El capital fondeado cuesta ${fundingCost}% mensual. Considera una tasa mínima de ${recommendedRate}% para cubrir fondeo más riesgo operativo.`;
  } else if (monthlyRate <= 0) {
    tone = 'watch';
    headline = `Tasa sugerida RD: ${recommendedRate}% mensual`;
    detail = `Con el fondeo actual (${fundingCost}% mensual) y el colchón operativo, la tasa mínima saludable es ${breakEvenMonthlyPct}%; sugerimos ${recommendedRate}% para un spread neto de al menos ${DR_MARKET_BENCHMARKS.minHealthyNetSpreadMonthly}%.`;
  } else if (netSpreadMonthlyPct < 1.5) {
    tone = 'danger';
    headline = `Spread muy bajo (+${netSpreadMonthlyPct}%/mes sobre fondeo)`;
    detail = `La tasa de ${monthlyRate}% deja solo ${netSpreadMonthlyPct}% mensual sobre el fondeo (${fundingCost}%), por debajo del mínimo de 1.5%. Sube a ${recommendedRate}% para proteger el margen.`;
  } else if (
    netSpreadMonthlyPct < DR_MARKET_BENCHMARKS.minHealthyNetSpreadMonthly ||
    affordabilityWarning
  ) {
    tone = 'watch';
    headline = 'Condiciones ajustadas — revisa margen o capacidad de pago';
    detail = `Spread neto de ${netSpreadMonthlyPct}% frente a un mínimo sano de ${DR_MARKET_BENCHMARKS.minHealthyNetSpreadMonthly}%. ${affordabilityWarning ?? `Considera ${recommendedRate}% y un plazo de ${recommendedTerm} para equilibrar margen y cuota.`}`;
  } else {
    tone = 'optimal';
    headline = `Spread sano (+${netSpreadMonthlyPct}%/mes sobre inversionistas)`;
    detail = `La tasa de ${monthlyRate}% genera un spread de ${netSpreadMonthlyPct}% sobre el fondeo (${fundingCost}%), alineado con las tasas de préstamo en RD.`;
  }

  const conservativeTerm = Math.max(6, recommendedTerm + 6);
  const agileTerm = Math.max(4, recommendedTerm - 4);
  const agileRate = Number((recommendedRate + 1).toFixed(1));

  const presets: LoanPresetOption[] = [
    {
      id: 'conservative',
      label: 'Conservador',
      rate: recommendedRate,
      term: conservativeTerm,
      frequency: 'MONTHLY',
      estimatedInstallment: estimateInstallment(
        principal,
        recommendedRate,
        conservativeTerm,
        'MONTHLY',
      ),
    },
    {
      id: 'recommended',
      label: 'Recomendado',
      rate: recommendedRate,
      term: recommendedTerm,
      frequency: recommendedFrequency,
      estimatedInstallment: estimateInstallment(
        principal,
        recommendedRate,
        recommendedTerm,
        recommendedFrequency,
      ),
    },
    {
      id: 'agile',
      label: 'Ágil',
      rate: agileRate,
      term: agileTerm,
      frequency: 'WEEKLY',
      estimatedInstallment: estimateInstallment(principal, agileRate, agileTerm, 'WEEKLY'),
    },
  ];

  return {
    tone,
    clientTierLabel,
    marketContextLabel: formatDrMarketContext(input.marketRates),
    fundingCostMonthlyPct: fundingCost,
    breakEvenMonthlyPct,
    netSpreadMonthlyPct,
    recommendedRate,
    recommendedTerm,
    recommendedFrequency,
    headline,
    detail,
    affordabilityWarning,
    estimatedMonthlyBurden,
    debtToIncomePct,
    presets,
  };
}
