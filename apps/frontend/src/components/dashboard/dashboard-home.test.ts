import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  getAgingBuckets,
  getDueTodayTotal,
  getPortfolioStatusData,
  portfolioStatusConfig,
} from './dashboard-home';
import type {
  CollectionPriority,
  PortfolioGroup,
  UpcomingPayment,
} from '@/lib/api/dashboard';

test('sums only payments due today', () => {
  const payments = [
    { dueDate: '2026-07-24T10:00:00.000Z', amount: 100 },
    { dueDate: '2026-07-25T10:00:00.000Z', amount: 200 },
    { dueDate: '2026-07-24T18:00:00.000Z', amount: 300 },
  ] as UpcomingPayment[];

  assert.equal(getDueTodayTotal(payments, new Date('2026-07-24T12:00:00')), 400);
});

test('groups overdue priorities by age', () => {
  const priorities = [
    { daysOverdue: 5, overdueAmount: 100 },
    { daysOverdue: 35, overdueAmount: 200 },
    { daysOverdue: 80, overdueAmount: 300 },
    { daysOverdue: 122, overdueAmount: 400 },
  ] as CollectionPriority[];

  assert.deepEqual(getAgingBuckets(priorities), [
    { label: '1-30', amount: 100, count: 1 },
    { label: '31-60', amount: 200, count: 1 },
    { label: '61-90', amount: 300, count: 1 },
    { label: '90+', amount: 400, count: 1 },
  ]);
});

test('uses the reference chart palette for portfolio groups', () => {
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(portfolioStatusConfig).map(([status, config]) => [status, config.color]),
    ),
    {
      CURRENT: 'var(--action-primary)',
      PENDING: '#f59e0b',
      LATE: '#faac38',
      EXPIRED: '#f43f5e',
      PAID: '#ee8faf',
      WRITTEN_OFF: '#64748b',
    },
  );
});

test('orders portfolio status from healthy to most overdue', () => {
  const groups = [
    { status: 'EXPIRED', count: 4 },
    { status: 'LATE', count: 3 },
    { status: 'CURRENT', count: 1 },
    { status: 'PENDING', count: 2 },
  ] as PortfolioGroup[];

  assert.deepEqual(
    getPortfolioStatusData(groups).map(({ name }) => name),
    ['A tiempo', 'Pendientes', 'Atrasados', 'Vencidos'],
  );
});

test('omits MargenNetoCard from the dashboard and keeps KPI cards static without a third row', () => {
  const homeSource = readFileSync(new URL('./dashboard-home.tsx', import.meta.url), 'utf8');
  const railSource = readFileSync(new URL('./widgets/polymet-right-rail.tsx', import.meta.url), 'utf8');
  const analyticsSource = readFileSync(new URL('./widgets/polymet-analytics.tsx', import.meta.url), 'utf8');
  const kpiBlock = analyticsSource.slice(
    analyticsSource.indexOf('export function PolymetKpiStrip('),
    analyticsSource.indexOf('export function SaludCarteraDonut('),
  );

  assert.doesNotMatch(homeSource, /MargenNetoCard/);
  assert.doesNotMatch(railSource, /MargenNetoCard/);
  assert.doesNotMatch(kpiBlock, /<Link\b|href=|hover:-translate-y-0\.5/);
  assert.doesNotMatch(kpiBlock, /vigentes|Sin cuotas hoy|esperado|casos/);
  assert.match(kpiBlock, /Cartera activa/);
  assert.match(kpiBlock, /Cobrado hoy/);
  assert.match(kpiBlock, /Capital en mora/);
});

test('loads dashboard home in one request and seeds route and sidebar caches', () => {
  const homeSource = readFileSync(new URL('./dashboard-home.tsx', import.meta.url), 'utf8');
  const apiSource = readFileSync(new URL('../../lib/api/dashboard.ts', import.meta.url), 'utf8');
  const homeCacheCalls = homeSource.match(/useClientCache\(/g) ?? [];

  assert.equal(homeCacheCalls.length, 1);
  assert.match(homeSource, /getDashboardHome\(todayDateKey\)/);
  assert.match(apiSource, /api\.get<ApiResponse<DashboardHomeBundle>>\('\/reports\/home'/);
  assert.match(homeSource, /writeClientCache\('dashboard-overview', bundle\.overview, 300_000\)/);
  assert.match(homeSource, /writeClientCache\(`cash:\$\{todayDateKey\}`, bundle\.cash, 300_000\)/);
  assert.match(
    homeSource,
    /writeClientCache\(`dashboard-cash-week:\$\{todayDateKey\}`, bundle\.cashWeek, 300_000\)/,
  );
  assert.match(
    homeSource,
    /writeClientCache\('sidebar-collection-count', bundle\.collectionCount, 120_000\)/,
  );
  assert.doesNotMatch(homeSource, /getInvestors/);
});

test('Cobro rápido searches backend loans and matches accent-insensitive multi-word queries', () => {
  const railSource = readFileSync(new URL('./widgets/polymet-right-rail.tsx', import.meta.url), 'utf8');
  const matcherSource = railSource.match(
    /function normalizeSearchText[\s\S]*?export function matchesTokens\(haystack: string, query: string\) \{[\s\S]*?\n\}/,
  )?.[0];

  assert.ok(matcherSource, 'matchesTokens should remain a pure exported helper');
  const runnableMatcher = matcherSource
    .replace(/function normalizeSearchText\(value: string\)/, 'function normalizeSearchText(value)')
    .replace(
      /export function matchesTokens\(haystack: string, query: string\)/,
      'function matchesTokens(haystack, query)',
    );
  const matchesTokens = Function(`${runnableMatcher}; return matchesTokens;`)() as (
    haystack: string,
    query: string,
  ) => boolean;

  assert.equal(matchesTokens('Juán Antonio Bonílla · P-249', 'juan bonilla'), true);
  assert.equal(matchesTokens('Juán Antonio Bonílla · P-249', 'bonilla juan'), true);
  assert.equal(matchesTokens('Juán Antonio Bonílla · P-249', 'juan pérez'), false);
  assert.match(railSource, /getLoans\(undefined, trimmedQuery, 8\)/);
  assert.match(railSource, /\['ACTIVE', 'OVERDUE'\]\.includes\(loan\.status\)/);
  assert.match(railSource, /setTimeout\(async \(\) => \{[\s\S]*?\}, 220\)/);
});
