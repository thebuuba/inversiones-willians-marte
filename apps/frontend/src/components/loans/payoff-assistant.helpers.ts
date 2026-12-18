import type { LoanPayoffQuote } from '@inversiones/shared';

export type PayoffHealth = 'below_capital' | 'above_contract' | 'discounted' | 'optimal';

export interface PayoffEconomics {
  payoffAmount: number;
  totalPaidSoFar: number;
  totalReceived: number;
  originalPrincipal: number;
  ownerNetProfit: number;
  elapsedMonths: number;
  ownerMonthlyYieldPct: number;
  clientSavings: number;
  agreedInterestToday: number;
  health: PayoffHealth;
  hasProtectionTier: boolean;
}

function roundMoney(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  const safe = Number.isFinite(value) ? value : 0;
  return Math.round(safe * factor) / factor;
}

export function computePayoffEconomics(
  quote: LoanPayoffQuote,
  selectedAmount: number,
): PayoffEconomics {
  const payoffAmount = roundMoney(
    Math.max(0, Number.isFinite(selectedAmount) ? selectedAmount : 0),
  );
  const totalPaidSoFar = Number(quote.totalPaidSoFar ?? 0);
  const totalReceived = roundMoney(totalPaidSoFar + payoffAmount);
  const originalPrincipal = Number(quote.originalPrincipal ?? quote.capitalOutstanding);
  const ownerNetProfit = roundMoney(totalReceived - originalPrincipal);
  const elapsedMonths = Math.max(1 / 30, (quote.elapsedLoanDays || 1) / 30);
  const ownerMonthlyYieldPct =
    quote.elapsedLoanDays === 0 || originalPrincipal <= 0
      ? 0
      : roundMoney((ownerNetProfit / originalPrincipal / elapsedMonths) * 100, 1);
  const contractBalance = Number(quote.remainingContractBalance ?? quote.totalToPay);
  const protectedTotal = Number(quote.protectedTotalToPay ?? quote.totalToPay);
  const fairTotal = Number(quote.fairTotalToPay ?? quote.totalToPay);
  const minimumSafeTotal = Number(quote.minimumSafeTotal);
  const clientSavings = roundMoney(Math.max(0, contractBalance - payoffAmount));
  const agreedInterestToday = roundMoney(
    Math.max(0, payoffAmount - Number(quote.capitalOutstanding) - Number(quote.fees)),
  );

  let health: PayoffHealth;
  if (payoffAmount < minimumSafeTotal) health = 'below_capital';
  else if (payoffAmount > Math.max(contractBalance, protectedTotal)) health = 'above_contract';
  else if (payoffAmount < fairTotal) health = 'discounted';
  else health = 'optimal';

  return {
    payoffAmount,
    totalPaidSoFar,
    totalReceived,
    originalPrincipal,
    ownerNetProfit,
    elapsedMonths,
    ownerMonthlyYieldPct,
    clientSavings,
    agreedInterestToday,
    health,
    hasProtectionTier: protectedTotal > fairTotal,
  };
}
