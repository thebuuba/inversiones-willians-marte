import { hasAnyPermission, hasPermission, type PermissionKey, type UserPermissions } from '@inversiones/shared';
import { runInSilentBackground } from './api';
import { fetchClientCache, readClientCache } from './client-cache';
import { getCashLedger } from './api/cash';
import { getClient, getClients } from './api/clients';
import { getCollectionCenter, getAudit, getDashboardHome, getDashboardOverview } from './api/dashboard';
import { getDocuments } from './api/documents';
import { getInvestor, getInvestors } from './api/investors';
import { getLoanProducts } from './api/loan-products';
import { getGlobalLoanSummary, getLoan, getLoans } from './api/loans';
import { getPayrollRuns, getPendingPayrollChanges } from './api/payroll';
import { getPortfolio, getPortfolios } from './api/portfolios';
import { getRequests } from './api/requests';
import { getSettings } from './api/settings';
import { getTasks } from './api/tasks';
import { todayInOffice } from '@/components/cash/cash-utils';
import { calculateClientPageSize, MOBILE_PAGE_SIZE } from '@/components/clients/clients-pagination';

export const ROUTE_PREFETCH_TTL_MS = 300_000;

function warm<T>(key: string, fetcher: () => Promise<T>): void {
  const cached = readClientCache<T>(key);
  if (cached && !cached.stale) return;
  void fetchClientCache(key, () => runInSilentBackground(fetcher), ROUTE_PREFETCH_TTL_MS).catch(
    () => undefined,
  );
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

export interface RoutePrefetchOptions {
  isAdmin?: boolean;
  permissions?: Partial<UserPermissions> | null;
  role?: string | null;
}

function canPrefetch(key: PermissionKey, options?: RoutePrefetchOptions): boolean {
  if (options?.permissions) {
    return hasPermission(options.permissions, key, options.role);
  }
  return options?.isAdmin !== false;
}

function canPrefetchAny(keys: readonly PermissionKey[], options?: RoutePrefetchOptions): boolean {
  if (options?.permissions) {
    return hasAnyPermission(options.permissions, keys, options.role);
  }
  return options?.isAdmin !== false;
}

export function prefetchRouteData(href: string, options?: RoutePrefetchOptions): void {
  switch (href) {
    case '/inicio': {
      if (!canPrefetchAny(['dashboard.view', 'reports.viewOperational'], options)) return;
      const today = todayInOffice();
      warm(`dashboard-home:${today}`, () => getDashboardHome(today));
      return;
    }
    case '/reportes':
      if (canPrefetchAny(['reports.viewOperational', 'reports.viewFinancial'], options)) {
        warm('dashboard-overview', getDashboardOverview);
      }
      return;
    case '/cobranza':
      if (canPrefetch('collections.view', options)) warm('cobranza:center', getCollectionCenter);
      return;
    case '/agenda':
      if (canPrefetch('collections.view', options)) {
        warm('cobranza:center', getCollectionCenter);
        warm('cobranza:tasks', getTasks);
      }
      return;
    case '/caja': {
      if (!canPrefetch('cash.view', options)) return;
      const today = todayInOffice();
      warm(`cash:${today}`, () => getCashLedger(today));
      if (canPrefetch('settings.manage', options)) warm('settings', getSettings);
      return;
    }
    case '/clientes': {
      if (!canPrefetch('clients.view', options)) return;
      const estimatedSize = estimateClientsPageSize();
      warm(`clients::ALL:0:${estimatedSize}`, () =>
        getClients(undefined, estimatedSize, 0, 'ALL'),
      );
      return;
    }
    case '/inversionistas':
      if (canPrefetch('investors.view', options)) warm('investors', getInvestors);
      return;
    case '/prestamos':
      if (!canPrefetch('loans.view', options)) return;
      warm('loans:cockpit-summary:v1', getGlobalLoanSummary);
      warm('loans:|Todos:recent:0', () => getLoans(undefined, undefined, 20, 0, 'recent'));
      return;
    case '/prestamos/nuevo':
      if (!canPrefetch('loans.create', options)) return;
      warm('loan-products', getLoanProducts);
      if (canPrefetch('investors.view', options)) warm('investors', getInvestors);
      return;
    case '/simulador':
      if (canPrefetch('loans.view', options)) warm('loan-products', getLoanProducts);
      return;
    case '/carteras':
      if (canPrefetch('portfolios.view', options)) warm('portfolios:with-loans', getPortfolios);
      return;
    case '/solicitudes':
      if (canPrefetch('requests.view', options)) warm('requests:all', getRequests);
      return;
    case '/documentos':
      if (canPrefetch('documents.view', options)) warm('documents:all', getDocuments);
      return;
    case '/nomina':
      if (!canPrefetch('payroll.view', options)) return;
      warm('payroll:runs', getPayrollRuns);
      warm('payroll:pending', getPendingPayrollChanges);
      if (canPrefetch('portfolios.view', options)) {
        warm('portfolios:lite', () => getPortfolios({ lite: true }));
      }
      return;
    case '/configuracion':
      if (canPrefetch('settings.manage', options)) {
        warm('settings', getSettings);
        warm('loan-products', getLoanProducts);
      }
      if (canPrefetch('portfolios.view', options)) warm('portfolios:with-loans', getPortfolios);
      return;
    case '/actividad':
      if (canPrefetch('audit.view', options)) warm('dashboard-audit-full', () => getAudit(100));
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
