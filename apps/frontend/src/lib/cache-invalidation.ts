import { revalidateClientCacheKey, revalidateClientCachePrefix } from './client-cache';

function invalidateDashboardAndCobranza() {
  revalidateClientCachePrefix('dashboard-home:');
  revalidateClientCacheKey('dashboard-overview');
  revalidateClientCacheKey('dashboard-audit');
  revalidateClientCacheKey('dashboard-audit-full');
  revalidateClientCacheKey('sidebar-collection-count');
  revalidateClientCachePrefix('cobranza:');
}

function invalidateCashCaches() {
  revalidateClientCachePrefix('cash:');
  revalidateClientCachePrefix('cash-week:');
  revalidateClientCachePrefix('dashboard-cash-');
  revalidateClientCacheKey('cash-accounts');
  revalidateClientCachePrefix('reportes:');
  revalidateClientCacheKey('reports:business-intelligence:v1');
}

function invalidatePortfolioCaches(portfolioId?: string | null) {
  revalidateClientCachePrefix('portfolios:');
  if (portfolioId) revalidateClientCacheKey(`portfolio:${portfolioId}`);
  else revalidateClientCachePrefix('portfolio:');
}

export function invalidateAfterClientMutation(clientId?: number | string | null) {
  revalidateClientCachePrefix('clients:');
  if (clientId !== undefined && clientId !== null) {
    revalidateClientCacheKey(`client:${clientId}`);
    revalidateClientCacheKey(`client-history:${clientId}`);
    revalidateClientCacheKey(`client-documents:${clientId}`);
  } else {
    revalidateClientCachePrefix('client:');
    revalidateClientCachePrefix('client-history:');
  }
  invalidateDashboardAndCobranza();
}

export function invalidateAfterLoanMutation(options?: {
  loanId?: string | null;
  clientId?: number | string | null;
  portfolioId?: string | null;
  includeCash?: boolean;
}) {
  revalidateClientCachePrefix('loans:');
  revalidateClientCachePrefix('payroll:');
  if (options?.loanId) {
    revalidateClientCacheKey(`loan:${options.loanId}`);
    revalidateClientCachePrefix(`loan-payoff:${options.loanId}:`);
  } else {
    revalidateClientCachePrefix('loan:');
    revalidateClientCachePrefix('loan-payoff:');
  }
  revalidateClientCachePrefix('clients:');
  if (options?.clientId !== undefined && options?.clientId !== null) {
    revalidateClientCacheKey(`client:${options.clientId}`);
    revalidateClientCacheKey(`client-history:${options.clientId}`);
  } else {
    revalidateClientCachePrefix('client:');
    revalidateClientCachePrefix('client-history:');
  }
  invalidatePortfolioCaches(options?.portfolioId);
  if (options?.includeCash !== false) {
    invalidateCashCaches();
  }
  invalidateDashboardAndCobranza();
}

export function invalidateAfterInvestorMutation(options?: {
  investorId?: string | null;
  investmentId?: string | null;
  includeCash?: boolean;
}) {
  revalidateClientCacheKey('investors');
  if (options?.investorId) {
    revalidateClientCacheKey(`investor:${options.investorId}`);
    revalidateClientCacheKey(`investor-investment-details:${options.investorId}`);
    revalidateClientCacheKey(`investor-docs:${options.investorId}`);
  } else {
    revalidateClientCachePrefix('investor:');
    revalidateClientCachePrefix('investor-investment-details:');
  }
  if (options?.investmentId) {
    revalidateClientCacheKey(`investment:${options.investmentId}`);
  } else {
    revalidateClientCachePrefix('investment:');
  }
  if (options?.includeCash !== false) {
    invalidateCashCaches();
  }
  invalidateDashboardAndCobranza();
}

export function invalidateAfterPortfolioMutation(portfolioId?: string | null) {
  invalidatePortfolioCaches(portfolioId);
  revalidateClientCachePrefix('loans:');
  revalidateClientCachePrefix('loan:');
  invalidateDashboardAndCobranza();
}

export function invalidateAfterRequestMutation() {
  revalidateClientCacheKey('requests:all');
  revalidateClientCacheKey('sidebar-requests-count');
  invalidateDashboardAndCobranza();
}

export function invalidateAfterCashMutation() {
  invalidateCashCaches();
  invalidateDashboardAndCobranza();
}

export function invalidateAfterSettingsMutation() {
  revalidateClientCacheKey('settings');
  revalidateClientCacheKey('loan-products');
}

export function invalidateAfterPayrollMutation() {
  revalidateClientCachePrefix('payroll:');
  revalidateClientCachePrefix('loans:');
  revalidateClientCachePrefix('loan:');
  revalidateClientCachePrefix('clients:');
  revalidateClientCachePrefix('client:');
  invalidateCashCaches();
  invalidateDashboardAndCobranza();
}

export function invalidateAfterDocumentMutation(options?: {
  clientId?: number | string | null;
  investorId?: string | null;
}) {
  revalidateClientCachePrefix('documents:');
  if (options?.clientId !== undefined && options?.clientId !== null) {
    revalidateClientCacheKey(`client-documents:${options.clientId}`);
  } else {
    revalidateClientCachePrefix('client-documents:');
  }
  if (options?.investorId) {
    revalidateClientCacheKey(`investor-docs:${options.investorId}`);
  } else {
    revalidateClientCachePrefix('investor-docs:');
  }
}
