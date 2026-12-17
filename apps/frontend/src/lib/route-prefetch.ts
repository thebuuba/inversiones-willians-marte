import { fetchClientCache, readClientCache } from './client-cache';
import { getCashLedger } from './api/cash';
import { getCollectionCenter, getDashboardOverview } from './api/dashboard';
import { getInvestors } from './api/investors';
import { getLoans, type LoanListItem } from './api/loans';
import { getPortfolios } from './api/portfolios';
import { todayInOffice } from '@/components/cash/cash-utils';
import { summarizePortfolio } from '@/components/loans/loan-cockpit.helpers';

export const ROUTE_PREFETCH_TTL_MS = 300_000;

function warm<T>(key: string, fetcher: () => Promise<T>): void {
  const cached = readClientCache<T>(key);
  if (cached && !cached.stale) return;
  void fetchClientCache(key, fetcher, ROUTE_PREFETCH_TTL_MS).catch(() => undefined);
}

async function getGlobalLoanSummary() {
  const items: LoanListItem[] = [];
  let expected = 0;
  do {
    const result = await getLoans(undefined, undefined, 100, items.length, 'recent');
    if (!Number.isFinite(result.total) || (result.data.length === 0 && items.length < result.total)) {
      throw new Error('Resumen incompleto');
    }
    expected = result.total;
    items.push(...result.data);
  } while (items.length < expected);
  if (new Set(items.map((item) => item.id)).size !== expected) {
    throw new Error('La cartera cambió durante la consulta');
  }
  return summarizePortfolio(items);
}

export function prefetchRouteData(href: string, options?: { isAdmin?: boolean }): void {
  switch (href) {
    case '/inicio':
    case '/reportes':
      warm('dashboard-overview', getDashboardOverview);
      return;
    case '/cobranza':
      warm('cobranza:center', getCollectionCenter);
      return;
    case '/caja': {
      const today = todayInOffice();
      warm(`cash:${today}`, () => getCashLedger(today));
      return;
    }
    case '/inversionistas':
      if (options?.isAdmin !== false) warm('investors', getInvestors);
      return;
    case '/prestamos':
      warm('loans:cockpit-summary:v1', getGlobalLoanSummary);
      return;
    case '/carteras':
      warm('portfolios:with-loans', getPortfolios);
      return;
    default:
      return;
  }
}
