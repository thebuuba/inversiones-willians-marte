import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearClientCache,
  readClientCache,
  subscribeClientCacheInvalidation,
  writeClientCache,
} from './client-cache.ts';
import {
  invalidateAfterCashMutation,
  invalidateAfterClientMutation,
  invalidateAfterDocumentMutation,
  invalidateAfterInvestorMutation,
  invalidateAfterLoanMutation,
  invalidateAfterPayrollMutation,
  invalidateAfterPortfolioMutation,
  invalidateAfterRequestMutation,
  invalidateAfterSettingsMutation,
} from './cache-invalidation.ts';

function seed(...keys: string[]) {
  for (const key of keys) writeClientCache(key, { value: key }, 60_000);
}

function assertStale(keys: string[]) {
  for (const key of keys) {
    assert.deepEqual(
      readClientCache(key),
      { data: { value: key }, stale: true },
      `${key} should remain painted but marked stale`,
    );
  }
}

test('client mutation marks related keys stale while preserving painted data', () => {
  clearClientCache();
  seed('client:7', 'clients::ALL:0:10', 'client-history:7', 'dashboard-overview');
  invalidateAfterClientMutation(7);
  assertStale(['client:7', 'clients::ALL:0:10', 'client-history:7', 'dashboard-overview']);
});

test('loan mutation marks singular, plural, dashboard and sidebar keys stale', () => {
  clearClientCache();
  const keys = [
    'loan:l1',
    'loans::date:0',
    'portfolio:p1',
    'portfolios:with-loans',
    'cash:2026-12-16',
    'cobranza:center',
  ];
  seed(...keys);
  invalidateAfterLoanMutation({ loanId: 'l1', clientId: 7 });
  assertStale(keys);
});

test('investor and portfolio mutations mark related keys stale', () => {
  clearClientCache();
  const investorKeys = [
    'investors',
    'investor:inv1',
    'investor-investment-details:inv1',
    'investment:i1',
    'dashboard-cash-day:2026-12-16',
  ];
  seed(...investorKeys);
  invalidateAfterInvestorMutation({ investorId: 'inv1', investmentId: 'i1' });
  assertStale(investorKeys);

  seed('portfolios:list', 'portfolio:p2');
  invalidateAfterPortfolioMutation('p2');
  assertStale(['portfolios:list', 'portfolio:p2']);
});

test('request, cash, settings, payroll and document mutations mark related keys stale', () => {
  clearClientCache();
  seed('requests:all', 'sidebar-requests-count');
  invalidateAfterRequestMutation();
  assertStale(['requests:all', 'sidebar-requests-count']);

  seed(
    'cash:2026-12-16',
    'dashboard-cash-day:2026-12-16',
    'cash-accounts',
    'reportes:cash',
    'reports:business-intelligence:v1',
  );
  invalidateAfterCashMutation();
  assertStale([
    'cash:2026-12-16',
    'dashboard-cash-day:2026-12-16',
    'cash-accounts',
    'reportes:cash',
    'reports:business-intelligence:v1',
  ]);

  seed('settings', 'loan-products');
  invalidateAfterSettingsMutation();
  assertStale(['settings', 'loan-products']);

  seed(
    'payroll:runs',
    'loans::recent:0',
    'loan:l1',
    'clients::ALL:0:10',
    'client:7',
    'cash:2026-12-16',
    'cash-week:2026-12-16',
    'dashboard-overview',
    'dashboard-audit',
    'dashboard-audit-full',
    'cobranza:center',
  );
  invalidateAfterPayrollMutation();
  assertStale([
    'payroll:runs',
    'loans::recent:0',
    'loan:l1',
    'clients::ALL:0:10',
    'client:7',
    'cash:2026-12-16',
    'cash-week:2026-12-16',
    'dashboard-overview',
    'dashboard-audit',
    'dashboard-audit-full',
    'cobranza:center',
  ]);

  seed('documents:all', 'client-documents:7', 'investor-docs:inv1');
  invalidateAfterDocumentMutation({ clientId: 7, investorId: 'inv1' });
  assertStale(['documents:all', 'client-documents:7', 'investor-docs:inv1']);
});

test('invalidation notifies mounted subscribers', () => {
  clearClientCache();
  const seen: string[] = [];
  const unsubscribe = subscribeClientCacheInvalidation((event) => {
    seen.push(event.type === 'key' ? event.key : event.type === 'prefix' ? event.prefix : 'clear');
  });
  invalidateAfterSettingsMutation();
  unsubscribe();
  assert.ok(seen.includes('settings'));
});
