'use client';

import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useClientCache } from '@/lib/use-client-cache';
import {
  getAudit,
  getDashboardOverview,
  type AuditEntry,
  type CollectionPriority,
  type PortfolioGroup,
  type UpcomingPayment,
} from '@/lib/api/dashboard';
import { getLoans } from '@/lib/api/loans';
import { getCashLedger } from '@/lib/api/cash';
import { getPortfolios } from '@/lib/api/portfolios';
import { toDashboardAuditRow } from './dashboard-audit';
import { HeroResumenCartera } from './widgets/hero-resumen-cartera';
import { AlertasPrioritarias, MetaCobroDia } from './widgets/franja-operativa';
import {
  ComposicionCartera,
  SaludCartera,
  SeguimientoCartera,
} from './widgets/analitica-inferior';
import { CajaAcciones } from './widgets/caja-acciones';
import { HistorialReciente } from './widgets/historial-reciente';

function localDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function getDueTodayTotal(payments: UpcomingPayment[], now = new Date()): number {
  const today = localDateKey(now);
  return payments.reduce(
    (sum, payment) =>
      sum + (localDateKey(new Date(payment.dueDate)) === today ? payment.amount : 0),
    0,
  );
}

export function getAgingBuckets(priorities: CollectionPriority[]) {
  const buckets = [
    { label: '1-30', min: 1, max: 30, amount: 0, count: 0 },
    { label: '31-60', min: 31, max: 60, amount: 0, count: 0 },
    { label: '61-90', min: 61, max: 90, amount: 0, count: 0 },
    { label: '90+', min: 91, max: Infinity, amount: 0, count: 0 },
  ];
  for (const item of priorities) {
    const bucket = buckets.find(
      (entry) => item.daysOverdue >= entry.min && item.daysOverdue <= entry.max,
    );
    if (bucket) {
      bucket.amount += item.overdueAmount;
      bucket.count += 1;
    }
  }
  return buckets.map(({ label, amount, count }) => ({ label, amount, count }));
}

export const portfolioStatusConfig: Record<string, { label: string; color: string }> = {
  CURRENT: { label: 'A tiempo', color: '#41c889' },
  PENDING: { label: 'Pendientes', color: '#f59e0b' },
  LATE: { label: 'Atrasados', color: '#faac38' },
  EXPIRED: { label: 'Vencidos', color: '#f43f5e' },
  PAID: { label: 'Pagados', color: '#ee8faf' },
  WRITTEN_OFF: { label: 'Castigados', color: '#64748b' },
};

const portfolioStatusOrder = ['CURRENT', 'PENDING', 'LATE', 'EXPIRED', 'PAID', 'WRITTEN_OFF'];

export function getPortfolioStatusData(portfolio: PortfolioGroup[]) {
  return [...portfolio]
    .sort((a, b) => portfolioStatusOrder.indexOf(a.status) - portfolioStatusOrder.indexOf(b.status))
    .map((group) => ({
      name: portfolioStatusConfig[group.status]?.label ?? group.status,
      value: group.count,
      color: portfolioStatusConfig[group.status]?.color ?? '#cbd5e1',
    }));
}

function buildQuickCollect(
  priorities: CollectionPriority[],
  upcoming: UpcomingPayment[],
  todayKey: string,
) {
  const seen = new Set<string>();
  const list: Array<{ loanId: string; name: string; amount?: number }> = [];
  const push = (loanId: string, name: string, amount?: number) => {
    if (!loanId || seen.has(loanId)) return;
    seen.add(loanId);
    list.push({ loanId, name, amount });
  };
  for (const item of priorities) push(item.loanId, item.clientName, item.overdueAmount);
  for (const item of upcoming) {
    if (localDateKey(new Date(item.dueDate)) === todayKey) {
      push(item.loanId, item.clientName, item.amount);
    }
  }
  return list.slice(0, 6);
}

export function DashboardHome() {
  const { user } = useAuth();
  const todayDateKey = localDateKey(new Date());
  const isAdmin = user?.role === 'ADMIN';

  const {
    data: overview,
    loading: overviewLoading,
    error: overviewError,
    retry: retryOverview,
  } = useClientCache('dashboard-overview', getDashboardOverview, 60_000);

  const { data: recentLoans, loading: loansLoading } = useClientCache(
    'dashboard-recent-loans',
    () => getLoans(undefined, undefined, 6),
    60_000,
  );

  const {
    data: cash,
    loading: cashLoading,
    error: cashError,
    retry: retryCash,
  } = useClientCache(
    `dashboard-cash-${todayDateKey}`,
    () => getCashLedger(todayDateKey),
    60_000,
    'No se pudo cargar la caja de hoy',
  );

  const { data: portfolios, loading: portfoliosLoading } = useClientCache(
    'dashboard-portfolios',
    getPortfolios,
    60_000,
  );

  const { data: auditEntries, loading: auditLoading } = useClientCache<AuditEntry[]>(
    isAdmin ? 'dashboard-audit' : 'dashboard-audit-empty',
    isAdmin ? () => getAudit(6) : async () => [],
    60_000,
  );

  const loading = !overview && overviewLoading;
  const dash = overview?.dashboard;
  const portfolio = overview?.portfolio ?? [];
  const monthlyCollections = overview?.monthlyCollections ?? [];
  const dailyIncome = overview?.dailyIncome ?? [];
  const upcomingPayments = overview?.upcomingPayments ?? [];
  const priorities = overview?.collectionPriorities ?? [];
  const overdueAging = overview?.overdueAging ?? [];

  const balance = dash?.portfolioBalance ?? 0;
  const totalContracted = dash?.totalContracted ?? 0;
  const collectedToday = dash?.collectionsToday ?? 0;
  const dueToday = getDueTodayTotal(upcomingPayments);
  const installmentsDueToday = upcomingPayments.filter(
    (item) => localDateKey(new Date(item.dueDate)) === todayDateKey,
  ).length;
  const totalLoans = portfolio.reduce((sum, group) => sum + group.count, 0);

  const overdue = overdueAging.reduce((sum, b) => sum + b.amount, 0);
  const overdueCount =
    overdueAging.reduce((sum, b) => sum + b.count, 0) || priorities.length;

  const monthly12 = monthlyCollections.slice(0, 12);
  const periodCollected = monthly12.reduce((sum, m) => sum + m.collected, 0);
  const periodExpected = monthly12.reduce((sum, m) => sum + m.expected, 0);

  const healthyCapital = Math.max(0, balance - overdue);
  const healthyPct =
    balance > 0
      ? Math.max(0, Math.min(100, Math.round((healthyCapital / balance) * 100)))
      : 100;

  const quickCollect = buildQuickCollect(priorities, upcomingPayments, todayDateKey);
  const auditRows = (auditEntries ?? []).map(toDashboardAuditRow);

  return (
    <div className="min-h-screen w-full space-y-4 bg-page px-4 pb-8 pt-2 text-text-primary sm:px-6">
      {overviewError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-danger/30 bg-danger-bg px-5 py-3.5"
        >
          <div className="flex items-center gap-2 text-sm font-medium text-danger">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            <span>{overviewError}</span>
          </div>
          <button
            type="button"
            onClick={retryOverview}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-danger px-3 text-xs font-semibold text-white transition hover:opacity-90"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Reintentar
          </button>
        </div>
      ) : null}

      <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-12">
        {/* Left 8 Columns: Exact ACRU Bento Rhythm */}
        <div className="flex flex-col gap-4 xl:col-span-8">
          <HeroResumenCartera
            loading={loading}
            balance={balance}
            healthyCapital={healthyCapital}
            healthyPct={healthyPct}
            overdue={overdue}
            overdueCount={overdueCount}
            collectionsToday={collectedToday}
            monthlyCollections={monthlyCollections}
            dailyIncome={dailyIncome}
            overdueAging={overdueAging}
          />

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <MetaCobroDia
              loading={loading}
              collectedToday={collectedToday}
              dueToday={dueToday}
              periodCollected={periodCollected}
              periodExpected={periodExpected}
            />
            <AlertasPrioritarias
              loading={loading}
              installmentsDueToday={installmentsDueToday}
              criticalOverdue={priorities.length}
              overdueAmount={overdue}
            />
          </div>

          <div className="grid flex-1 grid-cols-1 gap-4 md:grid-cols-3">
            <ComposicionCartera
              loading={loading}
              portfolio={portfolio}
              portfolioBalance={balance}
              totalLoans={totalLoans}
            />
            <SaludCartera
              loading={loading}
              healthyCapital={healthyCapital}
              healthyPct={healthyPct}
              overdue={overdue}
            />
            <SeguimientoCartera loading={portfoliosLoading} portfolios={portfolios ?? []} />
          </div>
        </div>

        {/* Right 4 Columns: Iconic Lime Card + Quick Actions + Avatars + Recent */}
        <div className="flex flex-col gap-4 xl:col-span-4">
          <CajaAcciones
            loading={loading}
            portfolioBalance={balance}
            totalContracted={totalContracted}
            cash={cash}
            cashLoading={cashLoading}
            cashError={cashError}
            onRetryCash={retryCash}
            quickCollect={quickCollect}
          />
          <HistorialReciente
            loans={recentLoans?.data ?? []}
            loansLoading={loansLoading}
            portfolios={portfolios ?? []}
            portfoliosLoading={portfoliosLoading}
            audit={auditRows}
            auditLoading={auditLoading}
            isAdmin={isAdmin}
          />
        </div>
      </div>
    </div>
  );
}
