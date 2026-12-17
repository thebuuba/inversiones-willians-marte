import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearClientCache,
  readClientCache,
  subscribeClientCacheInvalidation,
  writeClientCache,
} from './client-cache.ts';
import {
  invalidateAfterClientMutation,
  invalidateAfterInvestorMutation,
  invalidateAfterLoanMutation,
  invalidateAfterPortfolioMutation,
  invalidateAfterRequestMutation,
  invalidateAfterSettingsMutation,
} from './cache-invalidation.ts';

test('domain invalidators clear every related singular, plural, dashboard and sidebar key', () => {
  clearClientCache();
  writeClientCache('client:7', { id: 7 }, 60_000);
  writeClientCache('clients::ALL:0:10', { data: [] }, 60_000);
  writeClientCache('client-history:7', [], 60_000);
  writeClientCache('dashboard-overview', {}, 60_000);
  invalidateAfterClientMutation(7);
  assert.equal(readClientCache('client:7'), null);
  assert.equal(readClientCache('clients::ALL:0:10'), null);
  assert.equal(readClientCache('client-history:7'), null);
  assert.equal(readClientCache('dashboard-overview'), null);

  writeClientCache('loan:l1', { id: 'l1' }, 60_000);
  writeClientCache('loans::date:0', { data: [] }, 60_000);
  writeClientCache('portfolio:p1', { id: 'p1' }, 60_000);
  writeClientCache('portfolios:with-loans', [], 60_000);
  writeClientCache('cash:2026-12-16', {}, 60_000);
  writeClientCache('cobranza:center', {}, 60_000);
  writeClientCache('sidebar-collection-center', {}, 60_000);
  invalidateAfterLoanMutation({ loanId: 'l1', clientId: 7 });
  for (const key of [
    'loan:l1',
    'loans::date:0',
    'portfolio:p1',
    'portfolios:with-loans',
    'cash:2026-12-16',
    'cobranza:center',
    'sidebar-collection-center',
  ]) {
    assert.equal(readClientCache(key), null, `${key} should be invalidated`);
  }

  writeClientCache('investors', [], 60_000);
  writeClientCache('investor:inv1', {}, 60_000);
  writeClientCache('investor-investment-details:inv1', {}, 60_000);
  writeClientCache('investment:i1', {}, 60_000);
  writeClientCache('dashboard-cash-day:2026-12-16', {}, 60_000);
  invalidateAfterInvestorMutation({ investorId: 'inv1', investmentId: 'i1' });
  for (const key of [
    'investors',
    'investor:inv1',
    'investor-investment-details:inv1',
    'investment:i1',
    'dashboard-cash-day:2026-12-16',
  ]) {
    assert.equal(readClientCache(key), null, `${key} should be invalidated`);
  }

  writeClientCache('portfolios:list', [], 60_000);
  writeClientCache('portfolio:p2', {}, 60_000);
  invalidateAfterPortfolioMutation('p2');
  assert.equal(readClientCache('portfolios:list'), null);
  assert.equal(readClientCache('portfolio:p2'), null);

  writeClientCache('requests:all', [], 60_000);
  writeClientCache('sidebar-requests-count', 2, 60_000);
  invalidateAfterRequestMutation();
  assert.equal(readClientCache('requests:all'), null);
  assert.equal(readClientCache('sidebar-requests-count'), null);

  writeClientCache('settings', { companyName: 'IWM' }, 60_000);
  invalidateAfterSettingsMutation();
  assert.equal(readClientCache('settings'), null);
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
