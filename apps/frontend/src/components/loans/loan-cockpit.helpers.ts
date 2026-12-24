export const portfolioStatuses = [
  { filter: 'Al día', label: 'Al día', code: 'CURRENT', color: '#82C944' },
  { filter: 'Próximos', label: 'Próximo', code: 'UPCOMING', color: '#0284C7' },
  { filter: 'Pendientes', label: 'Pendiente', code: 'PENDING', color: '#E3DF4E' },
  { filter: 'Atrasados', label: 'Atrasado', code: 'LATE', color: '#F5A25D' },
  { filter: 'Vencidos', label: 'Vencido', code: 'EXPIRED', color: '#E5484D' },
  { filter: 'Pagados', label: 'Pagado', code: 'PAID', color: '#0F766E' },
] as const;

export function loanStatus(loan: { status: string; collectionStatus: string }) {
  if (loan.status === 'CANCELLED') return 'Cancelado';
  return (
    portfolioStatuses.find(
      (item) => item.code === (loan.status === 'PAID' ? 'PAID' : loan.collectionStatus),
    )?.label ?? 'Sin clasificar'
  );
}

export function repaymentPercent(total: number, balance: number) {
  if (!Number.isFinite(Number(total)) || !Number.isFinite(Number(balance)) || total <= 0) return 0;
  return Math.max(0, Math.min(100, ((total - balance) / total) * 100));
}

export function summarizePortfolio(
  loans: Array<{
    status: string;
    collectionStatus: string;
    principal: number;
    balance: number;
  }>,
) {
  const counts: Record<string, number> = Object.fromEntries(
    portfolioStatuses.map((item) => [item.filter, 0]),
  );
  let active = 0;
  let principal = 0;
  let balance = 0;
  for (const loan of loans) {
    const bucket = portfolioStatuses.find((item) => item.label === loanStatus(loan));
    if (bucket) counts[bucket.filter] += 1;
    if (loan.status !== 'PAID' && loan.status !== 'CANCELLED') {
      if (![loan.principal, loan.balance].every((value) => Number.isFinite(Number(value))))
        throw new Error('Resumen incompleto');
      active += 1;
      principal += Number(loan.principal);
      balance += Number(loan.balance);
    }
  }
  const risk = counts.Atrasados + counts.Vencidos;
  return {
    total: loans.length,
    counts,
    active,
    principal,
    balance,
    risk,
    riskShare: active > 0 ? (risk / active) * 100 : 0,
  };
}

export function loanInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}
