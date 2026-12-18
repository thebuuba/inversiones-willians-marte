export function getLoanTypeLabel(interestType: string, interestRate: number) {
  if (interestType === 'INDEFINITE') return 'Indefinido';
  return interestRate <= 0 ? 'Sin intereses' : 'Tasa fija';
}

export function getMonthlyInterestRate(annualRate: number | string, paymentFreq?: string | null): number {
  const parsed = Number(annualRate);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;

  const divisor = paymentFreq === 'WEEKLY' || paymentFreq === 'BIWEEKLY' || paymentFreq === 'FORTNIGHTLY' ? 13 : 12;
  return Math.round((parsed / divisor) * 100) / 100;
}

export function formatMonthlyInterestRate(annualRate: number | string, paymentFreq?: string | null): string {
  const monthly = getMonthlyInterestRate(annualRate, paymentFreq);
  return `${Number(monthly.toFixed(2))}%`;
}
