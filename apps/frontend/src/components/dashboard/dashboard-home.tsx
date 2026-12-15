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
import { getCashLedger, getCashWeek } from '@/lib/api/cash';
import { getInvestors } from '@/lib/api/investors';
import { toDashboardAuditRow } from './dashboard-audit';
import {
  EntradasSalidasChart,
  LiquidezProyectadaCard,
  PolymetKpiStrip,
  PrioridadesCobranzaCard,
  SaludCarteraDonut,
  ScaledMoney,
} from './widgets/polymet-analytics';
import {
  MargenNetoCard,
  OperacionDiariaCard,
  type QuickCollectRow,
} from './widgets/polymet-right-rail';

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

function buildQuickCollectRows(
  priorities: CollectionPriority[],
  upcoming: UpcomingPayment[],
): QuickCollectRow[] {
  const seen = new Set<string>();
  const rows: QuickCollectRow[] = [];

  for (const item of upcoming) {
    if (!item.loanId || seen.has(item.loanId)) continue;
    seen.add(item.loanId);
    rows.push({
      loanId: item.loanId,
      name: item.clientName,
      amount: item.amount,
      subtitle: new Date(item.dueDate).toLocaleDateString('es-DO', {
        day: 'numeric',
        month: 'short',
      }),
    });
  }

  for (const item of priorities) {
    if (!item.loanId || seen.has(item.loanId)) continue;
    seen.add(item.loanId);
    rows.push({
      loanId: item.loanId,
      loanNumber: item.loanNumber,
      name: item.clientName,
      amount: item.overdueAmount,
      subtitle: `${item.daysOverdue}d atraso`,
    });
  }

  return rows;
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

  const { data: cash, loading: cashLoading } = useClientCache(
    `cash:${todayDateKey}`,
    () => getCashLedger(todayDateKey),
    30_000,
  );

  const { data: cashWeek, loading: cashWeekLoading } = useClientCache(
    `dashboard-cash-week:${todayDateKey}`,
    () => getCashWeek(todayDateKey),
    60_000,
  );

  const { data: investors } = useClientCache(
    isAdmin ? 'investors' : 'investors-empty',
    isAdmin ? getInvestors : async () => [],
    60_000,
  );

  const { data: auditEntries } = useClientCache<AuditEntry[]>(
    isAdmin ? 'dashboard-audit' : 'dashboard-audit-empty',
    isAdmin ? () => getAudit(6) : async () => [],
    60_000,
  );

  const loading = !overview && overviewLoading;
  const dash = overview?.dashboard;
  const portfolio = overview?.portfolio ?? [];
  const monthlyCollections = overview?.monthlyCollections ?? [];
  const upcomingPayments = overview?.upcomingPayments ?? [];
  const priorities = overview?.collectionPriorities ?? [];
  const overdueAging = overview?.overdueAging ?? [];

  const balance = dash?.portfolioBalance ?? 0;
  const activeLoans = dash?.activeLoans ?? 0;
  const collectedToday = dash?.collectionsToday ?? 0;
  const dueToday = getDueTodayTotal(upcomingPayments);
  const remainingToday = Math.max(0, dueToday - collectedToday);

  const overdueAmount = overdueAging.reduce((sum, b) => sum + b.amount, 0);
  const overdueCount =
    overdueAging.reduce((sum, b) => sum + b.count, 0) || dash?.overdueLoans || priorities.length;

  const cashAvailable = cash
    ? cash.totals.openingBalance + cash.totals.balance
    : 0;

  const upcoming7d = upcomingPayments.reduce((sum, item) => sum + item.amount, 0);
  const currentMonthEntry = monthlyCollections[monthlyCollections.length - 1];
  const expected30d = currentMonthEntry?.expected ?? upcoming7d;
  const collectedThisMonth = currentMonthEntry?.collected ?? collectedToday;

  const activeInvestors = (investors ?? []).filter((inv) => inv.status === 'ACTIVE');
  const investorMonthlyObligation = activeInvestors.reduce(
    (sum, inv) => sum + Number(inv.totalMonthlyReturn ?? inv.monthlyPayment ?? 0),
    0,
  );
  const investorPending = activeInvestors.reduce(
    (sum, inv) =>
      sum +
      (inv.investments ?? []).reduce(
        (acc, investment) => acc + Number(investment.pendingAmount ?? 0),
        0,
      ),
    0,
  );

  const weeklyExpenses = (cashWeek?.days ?? []).reduce((sum, d) => sum + d.expense, 0);
  const quickCollect = buildQuickCollectRows(priorities, upcomingPayments);
  const auditRows = (auditEntries ?? []).map((entry) => toDashboardAuditRow(entry));

  const firstName = user?.name?.trim().split(/\s+/)[0] ?? 'Equipo';
  const currentMonthName = new Intl.DateTimeFormat('es-DO', { month: 'long' }).format(new Date());

  return (
    <div className="min-h-screen w-full bg-page px-4 pb-10 pt-2 font-sans text-text-primary sm:px-6 xl:px-8">
      {overviewError && !overview && (
        <div
          role="alert"
          className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-state-danger/25 bg-state-danger-bg px-5 py-4 text-sm text-state-danger"
        >
          <span className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            No se pudo cargar el panel de inicio. Verifica tu conexión e inténtalo de nuevo.
          </span>
          <button
            type="button"
            onClick={retryOverview}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-card px-3.5 text-xs font-semibold text-text-primary shadow-soft transition hover:bg-surface-subtle"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Reintentar
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_328px] 2xl:grid-cols-[minmax(0,1fr)_344px]">
        {/* Columna principal izquierda */}
        <div className="min-w-0 space-y-6">
          <header>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary">
              Resumen
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-text-primary">
              Buen día, {firstName}
            </h1>
            <p className="mt-1 text-sm text-text-muted">
              {remainingToday > 0 ? (
                <>
                  Faltan{' '}
                  <strong className="font-semibold text-text-primary">
                    <ScaledMoney value={remainingToday} />
                  </strong>{' '}
                  por cobrar hoy y hay{' '}
                  <strong className="font-semibold text-text-primary">{priorities.length}</strong>{' '}
                  {priorities.length === 1 ? 'caso prioritario' : 'casos prioritarios'}.
                </>
              ) : (
                <>
                  Hoy no quedan cuotas vencidas pendientes y hay{' '}
                  <strong className="font-semibold text-text-primary">{priorities.length}</strong>{' '}
                  {priorities.length === 1 ? 'caso en seguimiento' : 'casos en seguimiento'}.
                </>
              )}
            </p>
          </header>

          <PolymetKpiStrip
            portfolioBalance={balance}
            activeLoans={activeLoans}
            collectedToday={collectedToday}
            expectedToday={dueToday}
            overdueAmount={overdueAmount}
            overdueCount={overdueCount}
            loading={loading}
          />

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.28fr)_minmax(0,1fr)]">
            <SaludCarteraDonut
              portfolio={portfolio}
              portfolioBalance={balance}
              overdueAmount={overdueAmount}
              loading={loading}
            />
            <LiquidezProyectadaCard
              cashToday={cashAvailable}
              upcoming7d={upcoming7d}
              expected30d={expected30d}
              investorPending={investorPending}
              investorMonthlyObligation={investorMonthlyObligation}
              loading={loading || cashLoading}
            />
          </div>

          <EntradasSalidasChart
            cashWeek={cashWeek?.days ?? []}
            monthlyCollections={monthlyCollections}
            loading={loading && cashWeekLoading}
          />

          <PrioridadesCobranzaCard priorities={priorities} loading={loading} />
        </div>

        {/* Rail derecho sticky */}
        <aside className="min-w-0 space-y-6 xl:sticky xl:top-[92px] xl:self-start">
          <MargenNetoCard
            monthLabel={currentMonthName}
            portfolioRevenue={collectedThisMonth > 0 ? collectedThisMonth : expected30d}
            investorCost={investorMonthlyObligation}
            operatingExpenses={weeklyExpenses}
            loading={loading}
          />

          <OperacionDiariaCard
            cashAvailable={cashAvailable}
            cashLoading={cashLoading}
            quickCollect={quickCollect}
            movements={cash?.movements ?? []}
            auditRows={auditRows}
          />
        </aside>
      </div>
    </div>
  );
}
