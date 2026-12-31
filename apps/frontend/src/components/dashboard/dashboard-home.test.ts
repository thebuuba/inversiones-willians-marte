import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EntradasSalidasChart, PrioridadesCobranzaCard } from './widgets/polymet-analytics';
import { QuickOperationCards, RecentActivityCard } from './widgets/polymet-right-rail';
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

test('responsive dashboard keeps one operational search before analysis and activity in DOM order', () => {
  const source = readFileSync(new URL('./dashboard-home.tsx', import.meta.url), 'utf8');
  assert.equal((source.match(/<QuickOperationCards\b/g) ?? []).length, 1);
  assert.equal((source.match(/<RecentActivityCard\b/g) ?? []).length, 1);
  assert.ok(source.indexOf('<QuickOperationCards') < source.indexOf('<PolymetKpiStrip'));
  assert.ok(source.indexOf('<PrioridadesCobranzaCard') < source.indexOf('<RecentActivityCard'));
  assert.match(source, /showCash=\{canViewCash\}/);
  assert.match(source, /showQuickCollect=\{canCollect\}/);
  assert.match(source, /showCashLink=\{canViewCash\}/);
  assert.match(source, /cashRestricted=\{!canViewCash\}/);
});

test('weekly bars retain exact income and expense in the accessible table', () => {
  const html = renderToStaticMarkup(createElement(EntradasSalidasChart, {
    cashWeek: [{ date: '2026-12-30', income: 26900.25, expense: 4300.50 }],
    monthlyCollections: [], loading: false,
  }));
  assert.match(html, /<table/);
  assert.match(html, /Entradas/);
  assert.match(html, /Salidas/);
  assert.match(html, /26,900\.25/);
  assert.match(html, /4,300\.50/);
});

test('monthly data remains collected versus expected, not cash expenses', () => {
  const html = renderToStaticMarkup(createElement(EntradasSalidasChart, {
    cashWeek: [], monthlyCollections: [{ month: 'dic', collected: 17000, expected: 22000 }], loading: false,
  }));
  assert.match(html, /Cobros mensuales/);
  assert.match(html, /Cobrado/);
  assert.match(html, /Esperado/);
  assert.match(html, /17,000\.00/);
  assert.match(html, /22,000\.00/);
  assert.doesNotMatch(html, />Salidas</);
});

test('chart errors suppress numeric data rather than displaying a plausible empty graph', () => {
  const html = renderToStaticMarkup(createElement(EntradasSalidasChart, {
    cashWeek: [{ date: '2026-12-30', income: 99, expense: 1 }], monthlyCollections: [], loading: false,
    error: 'Conexión no disponible', onRetry: () => {},
  }));
  assert.match(html, /role="alert"/);
  assert.match(html, /Reintentar/);
  assert.doesNotMatch(html, /<table/);
});

test('a missing weekly cash source reports an error without hiding valid monthly collections', () => {
  const base = { cashWeek: [], loading: false, cashError: 'Flujo semanal no disponible' };
  const weekly = renderToStaticMarkup(createElement(EntradasSalidasChart, { ...base, monthlyCollections: [] }));
  assert.match(weekly, /role="alert"/);
  assert.match(weekly, /Flujo semanal no disponible/);
  assert.doesNotMatch(weekly, /Sin movimientos/);
  const monthly = renderToStaticMarkup(createElement(EntradasSalidasChart, {
    ...base, monthlyCollections: [{ month: 'dic', collected: 17000, expected: 22000 }],
  }));
  assert.match(monthly, /17,000\.00/);
  assert.doesNotMatch(monthly, /role="alert"/);
});

test('independent cash and collection cards retain real destinations and honor visibility', () => {
  const props = { cashAvailable: 22600.25, cashIncome: 26900, cashExpense: 4300, cashLoading: false,
    quickCollect: [{ loanId: 'loan 1', name: 'Cliente de prueba', amount: 1750, subtitle: 'Hoy' }] };
  const html = renderToStaticMarkup(createElement(QuickOperationCards, props));
  assert.match(html, /href="\/caja"/);
  assert.match(html, /22,600/);
  assert.match(html, /href="\/prestamos\/cobrar\?loanId=loan%201"/);
  assert.equal((html.match(/aria-label="Filtrar cobro rápido"/g) ?? []).length, 1);
  const hidden = renderToStaticMarkup(createElement(QuickOperationCards, { ...props, showCash: false, showQuickCollect: false }));
  assert.doesNotMatch(hidden, /href=|Filtrar cobro rápido/);
  const failed = renderToStaticMarkup(createElement(QuickOperationCards, { ...props, cashError: 'Caja no disponible', showQuickCollect: false }));
  assert.match(failed, /role="alert"/);
  assert.doesNotMatch(failed, /22,600/);
});

test('priorities retain profile, collect and WhatsApp links and add safe direct calling', () => {
  const priority: CollectionPriority = { loanId: 'loan-1', loanNumber: 179, clientId: 1035,
    clientName: 'Cliente de prueba', phone: '(829) 555-0142', balance: 20000, overdueAmount: 12345,
    daysOverdue: 31, overdueInstallments: 2, lastContactAt: null, score: 80, level: 'HIGH',
    reasons: [], suggestedAction: 'Contactar' };
  const html = renderToStaticMarkup(createElement(PrioridadesCobranzaCard, { priorities: [priority], loading: false }));
  for (const href of ['/clientes/1035', '/prestamos/cobrar?loanId=loan-1', 'tel:+18295550142', 'https://wa.me/18295550142']) {
    assert.ok(html.includes(`href="${href}"`), `Missing ${href}`);
  }
  assert.match(html, /12,345/);
  assert.match(html, /Cliente de prueba/);
  const withoutPhone = renderToStaticMarkup(createElement(PrioridadesCobranzaCard, { priorities: [{ ...priority, phone: null }], loading: false }));
  assert.doesNotMatch(withoutPhone, /href="tel:|href="https:\/\/wa.me/);
  assert.match(withoutPhone, /href="\/prestamos\/cobrar\?loanId=loan-1"/);
});

test('activity does not expose the cash link without permission', () => {
  const html = renderToStaticMarkup(createElement(RecentActivityCard, { movements: [], auditRows: [], showCashLink: false }));
  assert.match(html, /Sin movimientos registrados hoy/);
  assert.doesNotMatch(html, /href="\/caja"/);
});
