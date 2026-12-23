import { fetchClientCache, readClientCache } from './client-cache';
import { getCashLedger, getCashWeek } from './api/cash';
import { getClient, getClients } from './api/clients';
import { getCollectionCenter, getAudit, getDashboardOverview } from './api/dashboard';
import { getDocuments } from './api/documents';
import { getInvestor, getInvestors } from './api/investors';
import { getLoanProducts } from './api/loan-products';
import { getLoan, getLoans, getLoansSummary, type LoanListItem } from './api/loans';
import { getPayrollRuns, getPendingPayrollChanges } from './api/payroll';
import { getPortfolio, getPortfolios } from './api/portfolios';
import { getRequests } from './api/requests';
import { getSettings } from './api/settings';
import { getTasks } from './api/tasks';
import { todayInOffice } from '@/components/cash/cash-utils';
import { calculateClientPageSize, MOBILE_PAGE_SIZE } from '@/components/clients/clients-pagination';
import { summarizePortfolio } from '@/components/loans/loan-cockpit.helpers';

export const ROUTE_PREFETCH_TTL_MS = 300_000;

function warm<T>(key: string, fetcher: () => Promise<T>): void {
  const cached = readClientCache<T>(key);
  if (cached && !cached.stale) return;
  void fetchClientCache(key, fetcher, ROUTE_PREFETCH_TTL_MS).catch(() => undefined);
}

async function getGlobalLoanSummary() {
  try {
    return await getLoansSummary();
  } catch (error) {
    const status = (error as { response?: { status?: number } })?.response?.status;
    if (status !== 404 && status !== 501) throw error;
  }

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

function estimateClientsPageSize(): number {
  try {
    const stored = typeof sessionStorage !== 'undefined'
      ? sessionStorage.getItem('iwm:clients-page-size')
      : null;
    const parsed = stored ? Number.parseInt(stored, 10) : Number.NaN;
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  } catch {
    // Ignore restricted storage and fall back to viewport estimation.
  }
  if (typeof window !== 'undefined') {
    return calculateClientPageSize(Math.max(320, window.innerHeight - 360), window.innerWidth);
  }
  return MOBILE_PAGE_SIZE;
}

export function prefetchRouteData(href: string, options?: { isAdmin?: boolean }): void {
  switch (href) {
    case '/inicio': {
      const today = todayInOffice();
      warm('dashboard-overview', getDashboardOverview);
      warm(`cash:${today}`, () => getCashLedger(today));
      warm(`dashboard-cash-week:${today}`, () => getCashWeek(today));
      if (options?.isAdmin !== false) {
        warm('investors', getInvestors);
        warm('dashboard-audit', () => getAudit(6));
      }
      return;
    }
    case '/reportes':
      warm('dashboard-overview', getDashboardOverview);
      return;
    case '/cobranza':
      warm('cobranza:center', getCollectionCenter);
      return;
    case '/agenda':
      warm('cobranza:center', getCollectionCenter);
      warm('cobranza:tasks', getTasks);
      return;
    case '/caja': {
      const today = todayInOffice();
      warm(`cash:${today}`, () => getCashLedger(today));
      warm('settings', getSettings);
      return;
    }
    case '/clientes': {
      const estimatedSize = estimateClientsPageSize();
      if (process.env.NEXT_PUBLIC_DESKTOP !== 'true' && estimatedSize !== MOBILE_PAGE_SIZE) {
        warm(`clients::ALL:0:${MOBILE_PAGE_SIZE}`, () =>
          getClients(undefined, MOBILE_PAGE_SIZE, 0, 'ALL'),
        );
      }
      warm(`clients::ALL:0:${estimatedSize}`, () =>
        getClients(undefined, estimatedSize, 0, 'ALL'),
      );
      return;
    }
    case '/inversionistas':
      if (options?.isAdmin !== false) warm('investors', getInvestors);
      return;
    case '/prestamos':
      warm('loans:cockpit-summary:v1', getGlobalLoanSummary);
      warm('loans:|Todos:recent:0', () => getLoans(undefined, undefined, 20, 0, 'recent'));
      return;
    case '/prestamos/nuevo':
      warm('loan-products', getLoanProducts);
      if (options?.isAdmin !== false) warm('investors', getInvestors);
      return;
    case '/simulador':
      warm('loan-products', getLoanProducts);
      return;
    case '/carteras':
      warm('portfolios:with-loans', getPortfolios);
      return;
    case '/solicitudes':
      warm('requests:all', getRequests);
      return;
    case '/documentos':
      warm('documents:all', getDocuments);
      return;
    case '/nomina':
      warm('payroll:runs', getPayrollRuns);
      warm('payroll:pending', getPendingPayrollChanges);
      return;
    case '/configuracion':
      warm('settings', getSettings);
      warm('loan-products', getLoanProducts);
      warm('portfolios:with-loans', getPortfolios);
      return;
    case '/actividad':
      if (options?.isAdmin !== false) warm('dashboard-audit-full', () => getAudit(100));
      return;
    default:
      return;
  }
}

export function prefetchClientDetail(clientId: number | string): void {
  warm(`client:${clientId}`, () => getClient(String(clientId)));
}

export function prefetchLoanDetail(loanId: string): void {
  warm(`loan:${loanId}`, () => getLoan(loanId));
}

export function prefetchInvestorDetail(investorId: string): void {
  warm(`investor:${investorId}`, () => getInvestor(investorId));
}

export function prefetchPortfolioDetail(portfolioId: string): void {
  warm(`portfolio:${portfolioId}`, () => getPortfolio(portfolioId));
}
