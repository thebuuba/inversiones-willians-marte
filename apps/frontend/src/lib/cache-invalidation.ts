import { invalidateClientCache, invalidateClientCachePrefix } from './client-cache';

function invalidateDashboardAndCobranza() {
  invalidateClientCache('dashboard-overview');
  invalidateClientCache('dashboard-audit');
  invalidateClientCache('dashboard-audit-full');
  invalidateClientCachePrefix('cobranza:');
  invalidateClientCache('sidebar-collection-center');
}

function invalidateCashCaches() {
  invalidateClientCachePrefix('cash:');
  invalidateClientCachePrefix('cash-week:');
  invalidateClientCachePrefix('dashboard-cash-');
}

function invalidatePortfolioCaches(portfolioId?: string | null) {
  invalidateClientCachePrefix('portfolios:');
  if (portfolioId) invalidateClientCache(`portfolio:${portfolioId}`);
  else invalidateClientCachePrefix('portfolio:');
}

export function invalidateAfterClientMutation(clientId?: number | string | null) {
  invalidateClientCachePrefix('clients:');
  if (clientId !== undefined && clientId !== null) {
    invalidateClientCache(`client:${clientId}`);
    invalidateClientCache(`client-history:${clientId}`);
    invalidateClientCache(`client-documents:${clientId}`);
  } else {
    invalidateClientCachePrefix('client:');
    invalidateClientCachePrefix('client-history:');
  }
  invalidateDashboardAndCobranza();
}

export function invalidateAfterLoanMutation(options?: {
  loanId?: string | null;
  clientId?: number | string | null;
  portfolioId?: string | null;
  includeCash?: boolean;
}) {
  invalidateClientCachePrefix('loans:');
  invalidateClientCachePrefix('payroll:');
  if (options?.loanId) {
    invalidateClientCache(`loan:${options.loanId}`);
    invalidateClientCachePrefix(`loan-payoff:${options.loanId}:`);
  } else {
    invalidateClientCachePrefix('loan:');
    invalidateClientCachePrefix('loan-payoff:');
  }
  invalidateClientCachePrefix('clients:');
  if (options?.clientId !== undefined && options?.clientId !== null) {
    invalidateClientCache(`client:${options.clientId}`);
    invalidateClientCache(`client-history:${options.clientId}`);
  } else {
    invalidateClientCachePrefix('client:');
    invalidateClientCachePrefix('client-history:');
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
  invalidateClientCache('investors');
  if (options?.investorId) {
    invalidateClientCache(`investor:${options.investorId}`);
    invalidateClientCache(`investor-investment-details:${options.investorId}`);
    invalidateClientCache(`investor-docs:${options.investorId}`);
  } else {
    invalidateClientCachePrefix('investor:');
    invalidateClientCachePrefix('investor-investment-details:');
  }
  if (options?.investmentId) {
    invalidateClientCache(`investment:${options.investmentId}`);
  } else {
    invalidateClientCachePrefix('investment:');
  }
  if (options?.includeCash !== false) {
    invalidateCashCaches();
  }
  invalidateDashboardAndCobranza();
}

export function invalidateAfterPortfolioMutation(portfolioId?: string | null) {
  invalidatePortfolioCaches(portfolioId);
  invalidateClientCachePrefix('loans:');
  invalidateClientCachePrefix('loan:');
  invalidateDashboardAndCobranza();
}

export function invalidateAfterRequestMutation() {
  invalidateClientCache('requests:all');
  invalidateClientCache('sidebar-requests-count');
  invalidateDashboardAndCobranza();
}

export function invalidateAfterCashMutation() {
  invalidateCashCaches();
  invalidateDashboardAndCobranza();
}

export function invalidateAfterSettingsMutation() {
  invalidateClientCache('settings');
  invalidateClientCache('loan-products');
}

export function invalidateAfterPayrollMutation() {
  invalidateClientCachePrefix('payroll:');
  invalidateClientCachePrefix('loans:');
  invalidateClientCachePrefix('loan:');
  invalidateClientCachePrefix('clients:');
  invalidateClientCachePrefix('client:');
  invalidateClientCachePrefix('cash:');
  invalidateClientCache('dashboard');
  invalidateClientCachePrefix('cobranza:');
}

export function invalidateAfterDocumentMutation(options?: {
  clientId?: number | string | null;
  investorId?: string | null;
}) {
  invalidateClientCachePrefix('documents:');
  if (options?.clientId !== undefined && options?.clientId !== null) {
    invalidateClientCache(`client-documents:${options.clientId}`);
  } else {
    invalidateClientCachePrefix('client-documents:');
  }
  if (options?.investorId) {
    invalidateClientCache(`investor-docs:${options.investorId}`);
  } else {
    invalidateClientCachePrefix('investor-docs:');
  }
}
