'use client';

import Link from 'next/link';
import { todayInOffice } from '@/components/cash/cash-utils';

import { AlertTriangle, Banknote, Plus, RefreshCw } from 'lucide-react';
import { actionMotionClass } from '@/components/ui/visual-system';
import { useAuth } from '@/lib/auth-context';
import { usePermissions } from '@/lib/use-permissions';
import { writeClientCache } from '@/lib/client-cache';
import { useClientCache } from '@/lib/use-client-cache';
import {
  getDashboardHome,
  type CollectionPriority,
  type PortfolioGroup,
  type UpcomingPayment,
} from '@/lib/api/dashboard';
import { toDashboardAuditRow } from './dashboard-audit';
import {
  EntradasSalidasChart,
  InversionistasResumenCard,
  PolymetKpiStrip,
  PrioridadesCobranzaCard,
  SaludCarteraDonut,
} from './widgets/polymet-analytics';
import {
  QuickOperationCards,
  RecentActivityCard,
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
  CURRENT: { label: 'A tiempo', color: 'var(--action-primary)' },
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
  const { can } = usePermissions();
  const todayDateKey = todayInOffice();
  const canViewInvestorsCard = can('dashboard.viewInvestorsWidget') || can('investors.view');
  const canViewAudit = can('audit.view');
  const canViewCash = can('cash.view');
  const canCollect = can('payments.create');
  const canCreateLoan = can('loans.create');
  const canViewRequests = can('requests.view');
  const canViewCollections = can('collections.view');

  const {
    data: home,
    loading: homeLoading,
    error: homeError,
    retry: retryHome,
  } = useClientCache(
    `dashboard-home:${todayDateKey}`,
    async () => {
      const bundle = await getDashboardHome(todayDateKey);
      writeClientCache('dashboard-overview', bundle.overview, 300_000);
      if (canViewCash && bundle.cash) {
        writeClientCache(`cash:${todayDateKey}`, bundle.cash, 300_000);
      }
      if (canViewCash && bundle.cashWeek) {
        writeClientCache(`dashboard-cash-week:${todayDateKey}`, bundle.cashWeek, 300_000);
      }
      if (canViewAudit) {
        writeClientCache('dashboard-audit', bundle.audit, 300_000);
      }
      if (canViewRequests) {
        writeClientCache('sidebar-requests-count', bundle.requestsCount, 300_000);
      }
      if (canViewCollections) {
        writeClientCache('sidebar-collection-count', bundle.collectionCount, 120_000);
      }
      return bundle;
    },
    300_000,
  );

  const overview = home?.overview;
  const cash = canViewCash ? (home?.cash ?? null) : null;
  const cashWeek = canViewCash ? (home?.cashWeek ?? null) : null;
  const auditEntries = canViewAudit ? (home?.audit ?? []) : [];
  const loading = !home && homeLoading;
  const dash = overview?.dashboard;
  const portfolio = overview?.portfolio ?? [];
  const monthlyCollections = overview?.monthlyCollections ?? [];
  const upcomingPayments = overview?.upcomingPayments ?? [];
  const priorities = overview?.collectionPriorities ?? [];
  const overdueAging = overview?.overdueAging ?? [];

  const balance = dash?.portfolioBalance ?? 0;
  const collectedToday = dash?.collectionsToday ?? 0;

  const overdueAmount = overdueAging.reduce((sum, b) => sum + b.amount, 0);

  const cashAvailable = cash ? cash.totals.openingBalance + cash.totals.balance : 0;

  const quickCollect = canCollect ? buildQuickCollectRows(priorities, upcomingPayments) : [];
  const auditRows = auditEntries.map((entry) => toDashboardAuditRow(entry));

  const firstName = user?.name?.trim().split(/\s+/)[0] ?? 'Equipo';

  return (
    <div className="min-h-screen w-full bg-page px-4 pb-10 pt-2 font-sans text-text-primary sm:px-6 xl:px-8">
      {homeError && (
        <div
          role="alert"
          className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[1.5rem] border border-state-danger/25 bg-state-danger-bg px-5 py-4 text-sm text-state-danger"
        >
          <span className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {home ? 'No se pudo actualizar el panel. Se muestran los últimos datos disponibles.' : 'No se pudo cargar el panel de inicio. Verifica tu conexión e inténtalo de nuevo.'}
          </span>
          <button
            type="button"
            onClick={retryHome}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-card px-3.5 text-xs font-semibold text-text-primary shadow-soft transition hover:bg-surface-subtle"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Reintentar
          </button>
        </div>
      )}

      {(!homeError || home) && (
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px] xl:grid-rows-[auto_min-content_1fr]">
          <header className="flex flex-wrap items-center justify-between gap-3 xl:col-span-2">
            <h1 className="text-[26px] font-extrabold tracking-tight text-text-primary">
              Buen día, {firstName}
            </h1>
            {(canCollect || canCreateLoan) && (
              <div className="flex flex-wrap items-center gap-2">
                {canCollect && (
                  <Link
                    href="/prestamos/cobrar"
                    className={`inline-flex h-11 items-center gap-1.5 rounded-full border border-border-soft bg-card px-5 text-sm font-semibold text-text-primary shadow-card hover:bg-surface-subtle ${actionMotionClass}`}
                  >
                    <Banknote className="h-4 w-4" aria-hidden="true" />
                    Cobrar
                  </Link>
                )}
                {canCreateLoan && (
                  <Link
                    href="/prestamos/nuevo"
                    className={`inline-flex h-11 items-center gap-1.5 rounded-full bg-action-primary px-5 text-sm font-semibold text-action-foreground shadow-action hover:bg-action-primary-hover ${actionMotionClass}`}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Nuevo préstamo
                  </Link>
                )}
              </div>
            )}
          </header>

          {(canViewCash || canCollect) && (
            <div className="min-w-0 space-y-6 xl:col-start-2 xl:row-start-2" data-dashboard-operations>
              <QuickOperationCards
                cashAvailable={cashAvailable}
                cashIncome={cash?.totals.income}
                cashExpense={cash?.totals.expense}
                cashLoading={canViewCash && loading && !cash}
                cashError={canViewCash && home && !cash ? 'No se pudo cargar el saldo de caja.' : null}
                onCashRetry={retryHome}
                quickCollect={quickCollect}
                quickCollectLoading={loading}
                showCash={canViewCash}
                showQuickCollect={canCollect}
              />
            </div>
          )}

          <div className="min-w-0 space-y-6 xl:col-start-1 xl:row-start-2 xl:row-span-2" data-dashboard-overview>
            <PolymetKpiStrip
              portfolioBalance={balance}
              collectedToday={collectedToday}
              overdueAmount={overdueAmount}
              loading={loading}
            />

            <div className="grid items-stretch gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
              <SaludCarteraDonut
                portfolio={portfolio}
                portfolioBalance={balance}
                overdueAmount={overdueAmount}
                loading={loading}
              />
              <InversionistasResumenCard
                summary={canViewInvestorsCard ? (home?.investorsSummary ?? null) : null}
                loading={canViewInvestorsCard && !home && homeLoading}
                error={canViewInvestorsCard && home && !home.investorsSummary ? 'No se pudo cargar el resumen de inversionistas.' : null}
                onRetry={retryHome}
                restricted={!canViewInvestorsCard}
              />
            </div>

            <EntradasSalidasChart
              cashWeek={cashWeek?.days ?? []}
              monthlyCollections={monthlyCollections}
              loading={loading}
              cashRestricted={!canViewCash}
              cashError={canViewCash && home && !cashWeek ? 'No se pudo cargar el flujo de caja semanal.' : null}
              onRetry={retryHome}
            />

            <PrioridadesCobranzaCard priorities={priorities} loading={loading} />
          </div>

          {(canViewCash || canViewAudit) && (
            <div className={`min-w-0 xl:col-start-2 ${(canViewCash || canCollect) ? 'xl:row-start-3' : 'xl:row-start-2'}`} data-dashboard-activity>
              <RecentActivityCard
                movements={cash?.movements ?? []}
                auditRows={auditRows}
                loading={loading}
                error={canViewCash && home && !cash && auditRows.length === 0 ? 'No se pudo cargar la actividad de caja.' : null}
                onRetry={retryHome}
                showCashLink={canViewCash}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
