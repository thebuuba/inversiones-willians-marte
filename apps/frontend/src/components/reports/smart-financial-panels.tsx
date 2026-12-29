'use client';

import { useMemo, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CalendarDays,
  Download,
  Landmark,
  Percent,
  RefreshCw,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  getCashFlowProjection,
  getCollectorSettlement,
  getProfitLossReport,
  type DashboardOverview,
} from '@/lib/api/dashboard';
import { useAuth } from '@/lib/auth-context';
import { usePermissions } from '@/lib/use-permissions';
import { formatDop } from '@/lib/currency';
import { downloadWorkbookXlsx, type ExcelSheet } from '@/lib/excel-io';
import { useClientCache } from '@/lib/use-client-cache';
import { cn } from '@/lib/utils';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';

const tooltipStyle = {
  background: 'var(--card)',
  color: 'var(--text-primary)',
  border: '1px solid var(--border-soft)',
  borderRadius: 'var(--radius-control)',
};
const axisTick = { fill: 'var(--text-muted)', fontSize: 11 };
const money = (value: number) => formatDop(value, { decimals: 2 });

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as UnknownRecord)
    : {};
}

function firstNumber(...values: unknown[]): number | undefined {
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim() !== '') {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return undefined;
}

function num(value: unknown, fallback = 0): number {
  return firstNumber(value) ?? fallback;
}

function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function compactMoney(value: number) {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return 'RD$' + (value / 1_000_000).toFixed(1) + 'M';
  if (abs >= 1_000) return 'RD$' + Math.round(value / 1_000) + 'k';
  return formatDop(value, { decimals: 0 });
}

// ---------------------------------------------------------------------------
// Normalized data shapes (accepts both nested and flat API payloads)
// ---------------------------------------------------------------------------

interface NormalizedPnl {
  from: string;
  to: string;
  interestCollected: number;
  lateFeesCollected: number;
  closingFeesCollected: number;
  otherIncome: number;
  totalIncome: number;
  investorInterestPaid: number;
  operatingExpenses: number;
  expensesByCategory: Array<{ category: string; amount: number }>;
  totalExpenses: number;
  netProfit: number;
  netMarginPct: number;
}

interface NormalizedCashFlowDay {
  date: string;
  expectedInflow: number;
  expectedInvestorOutflow: number;
}

interface NormalizedCashFlow {
  from: string;
  to: string;
  totalExpectedInflow: number;
  totalExpectedInvestorOutflow: number;
  netProjected: number;
  overdueBacklog: number;
  openingBalance: number;
  projectedEndingBalance: number;
  days: NormalizedCashFlowDay[];
}

interface NormalizedCollector {
  id: string;
  name: string;
  paymentsCount: number;
  cashCollected: number;
  transferCollected: number;
  totalCollected: number;
  commissionRate: number;
  estimatedCommission: number;
}

interface NormalizedSettlement {
  date: string;
  collectors: NormalizedCollector[];
  totalCollected: number;
  totalCash: number;
  totalTransfer: number;
  totalCommissions: number;
}

function normalizePnl(raw: unknown): NormalizedPnl {
  const root = asRecord(raw);
  const income = asRecord(root.income);
  const expenses = asRecord(root.expenses);

  const interestCollected = num(income.interestCollected ?? root.interestCollected);
  const lateFeesCollected = num(income.lateFeesCollected ?? root.lateFeesCollected);
  const closingFeesCollected = num(income.closingFeesCollected ?? root.closingFeesCollected);
  const otherIncome = num(
    income.otherCashIncome ?? income.otherIncome ?? root.otherIncome,
  );
  const totalIncome = num(
    income.totalIncome ?? root.totalIncome,
    interestCollected + lateFeesCollected + closingFeesCollected + otherIncome,
  );

  const investorInterestPaid = num(
    expenses.investorInterestPaid ?? root.investorInterestPaid,
  );
  const operatingExpenses = num(
    expenses.operatingExpensesTotal ?? expenses.operatingExpenses ?? root.operatingExpenses,
  );

  const categories: Array<{ category: string; amount: number }> = [];
  if (Array.isArray(expenses.operatingByCategory)) {
    for (const entry of expenses.operatingByCategory) {
      const item = asRecord(entry);
      const category = typeof item.category === 'string' ? item.category : 'Otros gastos';
      categories.push({ category, amount: num(item.amount) });
    }
  } else if (expenses.operatingExpenses) {
    const map = asRecord(expenses.operatingExpenses);
    for (const [category, amount] of Object.entries(map)) {
      categories.push({ category, amount: num(amount) });
    }
  } else if (root.expensesByCategory) {
    const map = asRecord(root.expensesByCategory);
    for (const [category, amount] of Object.entries(map)) {
      categories.push({ category, amount: num(amount) });
    }
  }

  const totalExpenses = num(
    expenses.totalExpenses ?? root.totalExpenses,
    investorInterestPaid + operatingExpenses,
  );
  const netProfit = num(root.netProfit, totalIncome - totalExpenses);
  const netMarginPct =
    firstNumber(root.netMarginPct) ?? (totalIncome > 0 ? (netProfit / totalIncome) * 100 : 0);

  return {
    from: typeof root.from === 'string' ? root.from : '',
    to: typeof root.to === 'string' ? root.to : '',
    interestCollected,
    lateFeesCollected,
    closingFeesCollected,
    otherIncome,
    totalIncome,
    investorInterestPaid,
    operatingExpenses,
    expensesByCategory: categories,
    totalExpenses,
    netProfit,
    netMarginPct,
  };
}

function normalizeCashFlow(raw: unknown): NormalizedCashFlow {
  const root = asRecord(raw);
  const rawDays = Array.isArray(root.days) ? root.days : [];
  const days: NormalizedCashFlowDay[] = rawDays.map((entry) => {
    const item = asRecord(entry);
    return {
      date: typeof item.date === 'string' ? item.date : '',
      expectedInflow: num(item.expectedInflow ?? item.expectedInflows),
      expectedInvestorOutflow: num(
        item.expectedInvestorOutflow ?? item.expectedInvestorPayouts,
      ),
    };
  });

  const sumInflow = days.reduce((sum, day) => sum + day.expectedInflow, 0);
  const sumInvestor = days.reduce((sum, day) => sum + day.expectedInvestorOutflow, 0);
  const totalExpectedInflow = num(
    root.totalExpectedInflows ?? root.totalExpectedInflow,
    sumInflow,
  );
  const totalExpectedInvestorOutflow = num(
    root.totalExpectedInvestorOutflows ??
      root.totalExpectedInvestorOutflow ??
      root.totalExpectedOutflows,
    sumInvestor,
  );

  return {
    from: typeof root.from === 'string' ? root.from : '',
    to: typeof root.to === 'string' ? root.to : '',
    totalExpectedInflow,
    totalExpectedInvestorOutflow,
    netProjected: num(
      root.netProjected ?? root.netCashFlow,
      totalExpectedInflow - totalExpectedInvestorOutflow,
    ),
    overdueBacklog: num(root.overdueBacklog),
    openingBalance: num(root.openingBalance),
    projectedEndingBalance: num(
      root.projectedEndingBalance,
      num(root.openingBalance) + totalExpectedInflow - totalExpectedInvestorOutflow,
    ),
    days,
  };
}

function normalizeSettlement(raw: unknown): NormalizedSettlement {
  const root = asRecord(raw);
  const rawCollectors = Array.isArray(root.collectors) ? root.collectors : [];
  const collectors: NormalizedCollector[] = rawCollectors.map((entry) => {
    const item = asRecord(entry);
    const totalCollected = num(item.totalCollected);
    const commissionRate = firstNumber(item.commissionRate) ?? 0;
    const estimatedCommission =
      firstNumber(item.estimatedCommission, item.expectedToHandIn) ??
      (totalCollected * commissionRate) / 100;
    return {
      id:
        (typeof item.userId === 'string' && item.userId) ||
        (typeof item.collectorId === 'string' && item.collectorId) ||
        (typeof item.name === 'string' && item.name) ||
        (typeof item.collectorName === 'string' && item.collectorName) ||
        'colector',
      name:
        (typeof item.name === 'string' && item.name) ||
        (typeof item.collectorName === 'string' && item.collectorName) ||
        'Cobrador',
      paymentsCount: num(item.paymentsCount),
      cashCollected: num(item.cashCollected),
      transferCollected: num(item.transferCollected),
      totalCollected,
      commissionRate,
      estimatedCommission,
    };
  });

  const sumCollected = collectors.reduce((sum, item) => sum + item.totalCollected, 0);
  const sumCash = collectors.reduce((sum, item) => sum + item.cashCollected, 0);
  const sumTransfer = collectors.reduce((sum, item) => sum + item.transferCollected, 0);
  const sumCommissions = collectors.reduce((sum, item) => sum + item.estimatedCommission, 0);

  return {
    date: typeof root.date === 'string' ? root.date : '',
    collectors,
    totalCollected: num(root.totalCollected, sumCollected),
    totalCash: num(root.cashCollected, sumCash),
    totalTransfer: num(root.transferCollected, sumTransfer),
    totalCommissions: num(root.totalCommissions, sumCommissions),
  };
}

// ---------------------------------------------------------------------------
// Shared presentational pieces
// ---------------------------------------------------------------------------

function PanelError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-state-danger/25 bg-state-danger-bg px-5 py-4 text-sm font-semibold text-state-danger"
    >
      <span className="flex items-center gap-2">
        <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
        {message}
      </span>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-card px-3.5 text-xs font-semibold text-text-primary shadow-soft transition hover:bg-surface-subtle"
      >
        <RefreshCw className="size-3.5" aria-hidden="true" />
        Reintentar
      </button>
    </div>
  );
}

function PanelEmpty({ message }: { message: string }) {
  return (
    <div
      role="status"
      className="mt-5 flex flex-col items-center justify-center gap-2 rounded-2xl bg-surface-subtle/60 px-5 py-8 text-center"
    >
      <BarChart3 className="size-7 text-text-muted" aria-hidden="true" />
      <p className="text-sm text-text-muted">{message}</p>
    </div>
  );
}

function PanelSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" aria-busy="true" className="mt-5 space-y-4">
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="space-y-2.5 rounded-2xl bg-surface-subtle/60 p-4">
            <SkeletonBone className="h-3 w-24" />
            <SkeletonBone className="h-6 w-28" />
          </div>
        ))}
      </div>
      <div className="space-y-3 rounded-2xl bg-surface-subtle/40 p-4">
        {Array.from({ length: rows }).map((_, index) => (
          <SkeletonBone key={index} className="h-4 w-full" />
        ))}
      </div>
    </div>
  );
}

const dateInputClass =
  'h-10 rounded-xl border border-border-soft bg-surface-subtle px-3 text-xs font-semibold text-text-primary outline-none transition focus:border-primary/40 focus:bg-card focus:ring-2 focus:ring-primary/15';

function KpiCard({
  label,
  icon,
  tone = 'bg-primary-soft text-primary',
  children,
}: {
  label: string;
  icon: ReactNode;
  tone?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0 rounded-2xl bg-surface-subtle/60 p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-text-muted">{label}</p>
        <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-full', tone)}>
          {icon}
        </span>
      </div>
      <div className="mt-2 break-words text-xl font-bold tracking-tight tabular-nums">
        {children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Excel workbook builder
// ---------------------------------------------------------------------------

function buildReportWorkbook(
  overview: DashboardOverview | null,
  pnl: NormalizedPnl | null,
  cash: NormalizedCashFlow | null,
  settlement: NormalizedSettlement | null,
): ExcelSheet[] {
  const aging = overview?.overdueAging ?? [];
  const overdue = aging.reduce((sum, bucket) => sum + bucket.amount, 0);
  const portfolioBalance = overview?.dashboard.portfolioBalance ?? 0;
  const healthyCapital = Math.max(0, portfolioBalance - overdue);
  const collected30d = (overview?.dailyIncome ?? []).reduce(
    (sum, day) => sum + day.capital + day.interest + day.lateFee,
    0,
  );
  const collected12m = (overview?.monthlyCollections ?? []).reduce(
    (sum, month) => sum + month.collected,
    0,
  );

  const summarySheet: ExcelSheet = {
    name: 'Resumen',
    columns: [
      { header: 'Indicador', key: 'indicador', type: 'string', width: 32 },
      { header: 'Valor (RD$)', key: 'valor', type: 'currency', width: 18 },
      { header: 'Detalle', key: 'detalle', type: 'string', width: 36 },
    ],
    rows: [
      { indicador: 'Balance de cartera', valor: portfolioBalance, detalle: 'Saldo pendiente total' },
      { indicador: 'Capital sano', valor: healthyCapital, detalle: 'Balance menos mora vencida' },
      { indicador: 'Mora vencida', valor: overdue, detalle: 'Importe vencido por antigüedad' },
      { indicador: 'Cobrado 30 días', valor: collected30d, detalle: 'Capital, interés y mora' },
      { indicador: 'Cobrado 12 meses', valor: collected12m, detalle: 'Recuperación mensual' },
      ...(pnl
        ? [
            { indicador: 'Ingresos del período', valor: pnl.totalIncome, detalle: 'Estado de resultados' },
            { indicador: 'Gastos del período', valor: pnl.totalExpenses, detalle: 'Estado de resultados' },
          ]
        : []),
    ],
  };

  const pnlRows: Array<Record<string, unknown>> = pnl
    ? [
        { concepto: 'Intereses cobrados', monto: pnl.interestCollected, tipo: 'Ingreso' },
        { concepto: 'Moras cobradas', monto: pnl.lateFeesCollected, tipo: 'Ingreso' },
        { concepto: 'Gastos de cierre', monto: pnl.closingFeesCollected, tipo: 'Ingreso' },
        { concepto: 'Otros ingresos', monto: pnl.otherIncome, tipo: 'Ingreso' },
        { concepto: 'Total ingresos', monto: pnl.totalIncome, tipo: 'Total' },
        {
          concepto: 'Rendimientos a inversionistas',
          monto: pnl.investorInterestPaid,
          tipo: 'Gasto',
        },
        ...pnl.expensesByCategory.map((category) => ({
          concepto: category.category,
          monto: category.amount,
          tipo: 'Gasto operativo',
        })),
        { concepto: 'Total gastos', monto: pnl.totalExpenses, tipo: 'Total' },
        { concepto: 'Ganancia neta', monto: pnl.netProfit, tipo: 'Resultado' },
        { concepto: 'Margen neto (%)', porcentaje: pnl.netMarginPct, tipo: 'Resultado' },
      ]
    : [];

  const pnlSheet: ExcelSheet = {
    name: 'Estado de Resultados',
    columns: [
      { header: 'Concepto', key: 'concepto', type: 'string', width: 34 },
      { header: 'Monto (RD$)', key: 'monto', type: 'currency', width: 18 },
      { header: 'Tipo', key: 'tipo', type: 'string', width: 16 },
      { header: 'Porcentaje (%)', key: 'porcentaje', type: 'number', width: 16 },
    ],
    rows: pnlRows,
  };

  const cashRows: Array<Record<string, unknown>> = cash
    ? [
        ...cash.days.map((day) => ({
          fecha: day.date,
          cobrosEsperados: day.expectedInflow,
          pagosInversionistas: day.expectedInvestorOutflow,
          flujoNeto: day.expectedInflow - day.expectedInvestorOutflow,
        })),
        {
          fecha: 'Totales',
          cobrosEsperados: cash.totalExpectedInflow,
          pagosInversionistas: cash.totalExpectedInvestorOutflow,
          flujoNeto: cash.netProjected,
        },
      ]
    : [];

  const cashSheet: ExcelSheet = {
    name: 'Proyección de Flujo',
    columns: [
      { header: 'Fecha', key: 'fecha', type: 'date', width: 14 },
      { header: 'Cobros esperados', key: 'cobrosEsperados', type: 'currency', width: 18 },
      {
        header: 'Pagos a inversionistas',
        key: 'pagosInversionistas',
        type: 'currency',
        width: 20,
      },
      { header: 'Flujo neto', key: 'flujoNeto', type: 'currency', width: 16 },
    ],
    rows: cashRows,
  };

  const settlementRows: Array<Record<string, unknown>> = settlement
    ? [
        ...settlement.collectors.map((collector) => ({
          cobrador: collector.name,
          cobros: collector.paymentsCount,
          efectivo: collector.cashCollected,
          transferencia: collector.transferCollected,
          totalCobrado: collector.totalCollected,
          tasaComision: collector.commissionRate,
          comisionEstimada: collector.estimatedCommission,
        })),
        {
          cobrador: 'Totales',
          cobros: settlement.collectors.reduce((sum, item) => sum + item.paymentsCount, 0),
          efectivo: settlement.totalCash,
          transferencia: settlement.totalTransfer,
          totalCobrado: settlement.totalCollected,
          comisionEstimada: settlement.totalCommissions,
        },
      ]
    : [];

  const settlementSheet: ExcelSheet = {
    name: 'Cuadre de Cobradores',
    columns: [
      { header: 'Cobrador', key: 'cobrador', type: 'string', width: 26 },
      { header: 'Cobros (#)', key: 'cobros', type: 'number', width: 12 },
      { header: 'Efectivo', key: 'efectivo', type: 'currency', width: 16 },
      { header: 'Transferencia', key: 'transferencia', type: 'currency', width: 16 },
      { header: 'Total cobrado', key: 'totalCobrado', type: 'currency', width: 16 },
      { header: 'Tasa comisión (%)', key: 'tasaComision', type: 'number', width: 16 },
      { header: 'Comisión estimada (RD$)', key: 'comisionEstimada', type: 'currency', width: 20 },
    ],
    rows: settlementRows,
  };

  return [summarySheet, pnlSheet, cashSheet, settlementSheet];
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function SmartFinancialPanels({ overview }: { overview: DashboardOverview | null }) {
  const { user } = useAuth();
  const { can } = usePermissions();
  const isAdmin = can('reports.viewFinancial');
  const canSettlement = can('reports.viewOperational');
  const canExport = can('reports.export');

  const today = useMemo(() => toIsoDate(new Date()), []);
  const [from, setFrom] = useState(() => `${toIsoDate(new Date()).slice(0, 8)}01`);
  const [to, setTo] = useState(() => toIsoDate(new Date()));
  const [days, setDays] = useState<7 | 15 | 30>(30);
  const [settlementDate, setSettlementDate] = useState(() => toIsoDate(new Date()));
  const [exportError, setExportError] = useState('');

  const pnlKey = isAdmin ? `reportes:pnl:${from}:${to}` : 'reportes:pnl:disabled';
  const {
    data: pnlData,
    loading: pnlLoading,
    error: pnlError,
    retry: retryPnl,
  } = useClientCache<NormalizedPnl | null>(
    pnlKey,
    async () => (isAdmin ? normalizePnl(await getProfitLossReport(from, to)) : null),
    60_000,
    'No se pudo cargar el estado de resultados.',
  );

  const cashKey = isAdmin ? `reportes:cashflow:${days}` : 'reportes:cashflow:disabled';
  const {
    data: cashData,
    loading: cashLoading,
    error: cashError,
    retry: retryCash,
  } = useClientCache<NormalizedCashFlow | null>(
    cashKey,
    async () => (isAdmin ? normalizeCashFlow(await getCashFlowProjection(days)) : null),
    60_000,
    'No se pudo cargar la proyección de flujo de caja.',
  );

  const settlementKey = canSettlement
    ? `reportes:settlement:${settlementDate}`
    : 'reportes:settlement:disabled';
  const {
    data: settlementData,
    loading: settlementLoading,
    error: settlementError,
    retry: retrySettlement,
  } = useClientCache<NormalizedSettlement | null>(
    settlementKey,
    async () =>
      canSettlement ? normalizeSettlement(await getCollectorSettlement(settlementDate)) : null,
    60_000,
    'No se pudo cargar el cuadre de cobradores.',
  );

  const chartData = useMemo(
    () =>
      (cashData?.days ?? []).map((day) => ({
        label: day.date.length === 10 ? `${day.date.slice(8, 10)}/${day.date.slice(5, 7)}` : day.date,
        expectedInflow: day.expectedInflow,
        expectedInvestorOutflow: day.expectedInvestorOutflow,
      })),
    [cashData],
  );

  if (!user || (!isAdmin && !canSettlement)) return null;

  function handleExport() {
    try {
      setExportError('');
      downloadWorkbookXlsx(
        `reportes-iwm-${today}.xlsx`,
        buildReportWorkbook(overview, pnlData, cashData, settlementData),
      );
    } catch {
      setExportError('No se pudo generar el archivo de Excel. Inténtalo nuevamente.');
    }
  }

  return (
    <section aria-label="Reportes financieros avanzados" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-bold tracking-tight text-text-primary">
            Reportes financieros
          </h2>
          <p className="mt-1 text-xs text-text-muted">
            Estado de resultados, flujo de caja proyectado y cuadre de cobradores.
          </p>
        </div>
        {canExport && (
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-4 text-xs font-bold text-text-inverse shadow-action transition hover:bg-primary-hover"
          >
            <Download className="size-4" aria-hidden="true" />
            Exportar Excel (.xlsx)
          </button>
        )}
      </div>

      {exportError ? (
        <div
          role="alert"
          className="rounded-2xl border border-state-danger/25 bg-state-danger-bg px-4 py-3 text-xs font-semibold text-state-danger"
        >
          {exportError}
        </div>
      ) : null}

      {isAdmin ? (
        <>
          {/* Estado de Resultados */}
          <section
            aria-labelledby="pnl-title"
            className="rounded-panel border border-border-soft/70 bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
                  <TrendingUp className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 id="pnl-title" className="text-[15px] font-bold">
                    Estado de Resultados (Ganancia Neta)
                  </h2>
                  <p className="mt-1 text-xs text-text-muted">
                    Ingresos, gastos y utilidad neta del período seleccionado.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-text-muted">
                  Desde
                  <input
                    type="date"
                    value={from}
                    max={to || undefined}
                    onChange={(event) => setFrom(event.target.value)}
                    className={dateInputClass}
                  />
                </label>
                <label className="flex items-center gap-2 text-xs font-semibold text-text-muted">
                  Hasta
                  <input
                    type="date"
                    value={to}
                    min={from || undefined}
                    onChange={(event) => setTo(event.target.value)}
                    className={dateInputClass}
                  />
                </label>
              </div>
            </div>

            {pnlError ? (
              <div className="mt-4">
                <PanelError message={pnlError} onRetry={retryPnl} />
              </div>
            ) : null}

            {pnlLoading && !pnlData ? (
              <PanelSkeleton rows={4} />
            ) : pnlData ? (
              <>
                <div className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
                  <KpiCard
                    label="Ingresos totales"
                    icon={<Landmark className="size-4" aria-hidden="true" />}
                  >
                    <ScaledMoney value={pnlData.totalIncome} decimals={2} />
                  </KpiCard>
                  <KpiCard
                    label="Gastos totales"
                    icon={<Wallet className="size-4" aria-hidden="true" />}
                    tone="bg-rose-500/12 text-rose-700 dark:text-rose-300"
                  >
                    <ScaledMoney value={pnlData.totalExpenses} decimals={2} />
                  </KpiCard>
                  <KpiCard
                    label="Ganancia neta"
                    icon={<TrendingUp className="size-4" aria-hidden="true" />}
                    tone={
                      pnlData.netProfit >= 0
                        ? 'bg-state-success-bg text-state-success'
                        : 'bg-state-danger-bg text-state-danger'
                    }
                  >
                    <span
                      className={
                        pnlData.netProfit >= 0 ? 'text-state-success' : 'text-state-danger'
                      }
                    >
                      <ScaledMoney
                        value={pnlData.netProfit}
                        decimals={2}
                        sign={pnlData.netProfit < 0 ? '−' : undefined}
                      />
                    </span>
                  </KpiCard>
                  <KpiCard
                    label="Margen neto"
                    icon={<Percent className="size-4" aria-hidden="true" />}
                    tone="bg-violet-500/12 text-violet-600 dark:text-violet-300"
                  >
                    <span
                      className={
                        pnlData.netMarginPct >= 0 ? 'text-text-primary' : 'text-state-danger'
                      }
                    >
                      {pnlData.netMarginPct.toFixed(1)}%
                    </span>
                  </KpiCard>
                </div>

                <div className="mt-5 grid gap-4 lg:grid-cols-2">
                  <div className="rounded-2xl bg-surface-subtle/50 p-4">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-text-secondary">
                      Ingresos
                    </h3>
                    <dl className="mt-3 space-y-2.5 text-sm">
                      {[
                        { label: 'Intereses cobrados', value: pnlData.interestCollected },
                        { label: 'Moras cobradas', value: pnlData.lateFeesCollected },
                        { label: 'Gastos de cierre', value: pnlData.closingFeesCollected },
                        { label: 'Otros ingresos', value: pnlData.otherIncome },
                      ].map((row) => (
                        <div key={row.label} className="flex items-baseline justify-between gap-3">
                          <dt className="text-text-secondary">{row.label}</dt>
                          <dd className="font-semibold text-text-primary">
                            <ScaledMoney value={row.value} decimals={2} />
                          </dd>
                        </div>
                      ))}
                      <div className="flex items-baseline justify-between gap-3 border-t border-border-soft pt-3">
                        <dt className="font-bold text-text-primary">Total ingresos</dt>
                        <dd className="font-bold text-state-success">
                          <ScaledMoney value={pnlData.totalIncome} decimals={2} />
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="rounded-2xl bg-surface-subtle/50 p-4">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-text-secondary">
                      Gastos
                    </h3>
                    <dl className="mt-3 space-y-2.5 text-sm">
                      <div className="flex items-baseline justify-between gap-3">
                        <dt className="text-text-secondary">Rendimientos a inversionistas</dt>
                        <dd className="font-semibold text-text-primary">
                          <ScaledMoney value={pnlData.investorInterestPaid} decimals={2} />
                        </dd>
                      </div>
                      {pnlData.expensesByCategory.length === 0 ? (
                        <div>
                          <dt className="text-text-secondary">Gastos operativos por categoría</dt>
                          <dd className="mt-1 text-xs text-text-muted">
                            Sin gastos operativos por categoría en el período.
                          </dd>
                        </div>
                      ) : (
                        pnlData.expensesByCategory.map((category) => (
                          <div
                            key={category.category}
                            className="flex items-baseline justify-between gap-3 pl-3"
                          >
                            <dt className="text-text-secondary">{category.category}</dt>
                            <dd className="font-semibold text-text-primary">
                              <ScaledMoney value={category.amount} decimals={2} />
                            </dd>
                          </div>
                        ))
                      )}
                      <div className="flex items-baseline justify-between gap-3 border-t border-border-soft pt-3">
                        <dt className="font-bold text-text-primary">Total gastos</dt>
                        <dd className="font-bold text-state-danger">
                          <ScaledMoney value={pnlData.totalExpenses} decimals={2} />
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>
              </>
            ) : (
              <PanelEmpty message="No hay datos del estado de resultados para el rango seleccionado." />
            )}
          </section>

          {/* Proyección de Flujo de Caja */}
          <section
            aria-labelledby="cashflow-title"
            className="rounded-panel border border-border-soft/70 bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                  <BarChart3 className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 id="cashflow-title" className="text-[15px] font-bold">
                    Proyección de Flujo de Caja
                  </h2>
                  <p className="mt-1 text-xs text-text-muted">
                    Cobros esperados frente a pagos a inversionistas por día.
                  </p>
                </div>
              </div>
              <div
                role="group"
                aria-label="Ventana de proyección"
                className="inline-flex items-center gap-1 rounded-full bg-surface-subtle p-1"
              >
                {([7, 15, 30] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={days === option}
                    onClick={() => setDays(option)}
                    className={cn(
                      'h-8 rounded-full px-3.5 text-xs font-bold transition',
                      days === option
                        ? 'bg-card text-text-primary shadow-soft'
                        : 'text-text-secondary hover:text-primary',
                    )}
                  >
                    {option} días
                  </button>
                ))}
              </div>
            </div>

            {cashError ? (
              <div className="mt-4">
                <PanelError message={cashError} onRetry={retryCash} />
              </div>
            ) : null}

            {cashLoading && !cashData ? (
              <PanelSkeleton rows={5} />
            ) : cashData ? (
              <>
                <div className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
                  <KpiCard
                    label="Cobros esperados"
                    icon={<Wallet className="size-4" aria-hidden="true" />}
                  >
                    <ScaledMoney value={cashData.totalExpectedInflow} decimals={2} />
                  </KpiCard>
                  <KpiCard
                    label="Pagos a inversionistas"
                    icon={<Users className="size-4" aria-hidden="true" />}
                    tone="bg-rose-500/12 text-rose-700 dark:text-rose-300"
                  >
                    <ScaledMoney value={cashData.totalExpectedInvestorOutflow} decimals={2} />
                  </KpiCard>
                  <KpiCard
                    label="Flujo neto proyectado"
                    icon={<TrendingUp className="size-4" aria-hidden="true" />}
                    tone={
                      cashData.netProjected >= 0
                        ? 'bg-state-success-bg text-state-success'
                        : 'bg-state-danger-bg text-state-danger'
                    }
                  >
                    <span
                      className={
                        cashData.netProjected >= 0 ? 'text-state-success' : 'text-state-danger'
                      }
                    >
                      <ScaledMoney
                        value={cashData.netProjected}
                        decimals={2}
                        sign={cashData.netProjected < 0 ? '−' : undefined}
                      />
                    </span>
                  </KpiCard>
                  <KpiCard
                    label="Atraso acumulado"
                    icon={<AlertTriangle className="size-4" aria-hidden="true" />}
                    tone="bg-state-warning-bg text-state-warning"
                  >
                    <ScaledMoney value={cashData.overdueBacklog} decimals={2} />
                  </KpiCard>
                </div>

                {chartData.length === 0 ? (
                  <PanelEmpty message="No hay proyección de flujo para la ventana seleccionada." />
                ) : (
                  <>
                    <div className="mb-3 mt-5 flex flex-wrap gap-4 text-xs text-text-secondary">
                      <span className="flex items-center gap-2">
                        <span className="size-2 rounded-full bg-primary" />
                        Cobros esperados
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="size-2 rounded-full bg-state-danger" />
                        Pagos a inversionistas
                      </span>
                    </div>
                    <div
                      className="h-72 w-full tabular-nums"
                      role="img"
                      aria-label="Comparación diaria de cobros esperados y pagos a inversionistas"
                    >
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={chartData}
                          margin={{ top: 8, right: 8, left: 4, bottom: 0 }}
                        >
                          <CartesianGrid
                            stroke="var(--border-soft)"
                            strokeDasharray="3 3"
                            vertical={false}
                          />
                          <XAxis
                            dataKey="label"
                            tickLine={false}
                            axisLine={false}
                            tick={axisTick}
                            minTickGap={20}
                          />
                          <YAxis
                            width={64}
                            tickLine={false}
                            axisLine={false}
                            tickFormatter={(value) => compactMoney(Number(value))}
                            tick={axisTick}
                          />
                          <Tooltip
                            contentStyle={tooltipStyle}
                            cursor={{ fill: 'var(--surface-subtle)' }}
                            formatter={(value, name) => [money(Number(value)), name]}
                          />
                          <Bar
                            dataKey="expectedInflow"
                            name="Cobros esperados"
                            fill="var(--primary)"
                            radius={[6, 6, 0, 0]}
                            maxBarSize={22}
                          />
                          <Bar
                            dataKey="expectedInvestorOutflow"
                            name="Pagos a inversionistas"
                            fill="var(--state-danger)"
                            radius={[6, 6, 0, 0]}
                            maxBarSize={22}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </>
                )}
              </>
            ) : (
              <PanelEmpty message="No hay datos de proyección de flujo disponibles." />
            )}
          </section>
        </>
      ) : null}

      {canSettlement ? (
        <section
          aria-labelledby="settlement-title"
          className="rounded-panel border border-border-soft/70 bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-violet-500/12 text-violet-600 dark:text-violet-300">
                <CalendarDays className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h2 id="settlement-title" className="text-[15px] font-bold">
                  Cuadre y Comisiones de Cobradores
                </h2>
                <p className="mt-1 text-xs text-text-muted">
                  Cobros por método de pago y comisión estimada por cobrador.
                </p>
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-text-muted">
              Fecha
              <input
                type="date"
                value={settlementDate}
                onChange={(event) => setSettlementDate(event.target.value)}
                className={dateInputClass}
              />
            </label>
          </div>

          {settlementError ? (
            <div className="mt-4">
              <PanelError message={settlementError} onRetry={retrySettlement} />
            </div>
          ) : null}

          {settlementLoading && !settlementData ? (
            <PanelSkeleton rows={4} />
          ) : settlementData && settlementData.collectors.length > 0 ? (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead>
                  <tr className="border-b border-border-soft text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                    <th className="py-2.5 pr-3 font-semibold">Cobrador</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Cobros (#)</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Efectivo</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Transferencia</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Total cobrado</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Tasa comisión (%)</th>
                    <th className="py-2.5 pl-3 text-right font-semibold">
                      Comisión estimada (RD$)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-soft">
                  {settlementData.collectors.map((collector) => (
                    <tr key={collector.id} className="hover:bg-surface-subtle">
                      <td className="py-3 pr-3 font-semibold text-text-primary">
                        {collector.name}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-text-secondary">
                        {collector.paymentsCount}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        <ScaledMoney value={collector.cashCollected} decimals={2} />
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        <ScaledMoney value={collector.transferCollected} decimals={2} />
                      </td>
                      <td className="px-3 py-3 text-right font-semibold tabular-nums">
                        <ScaledMoney value={collector.totalCollected} decimals={2} />
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-text-secondary">
                        {collector.commissionRate.toFixed(2)}%
                      </td>
                      <td className="py-3 pl-3 text-right font-semibold tabular-nums">
                        <ScaledMoney value={collector.estimatedCommission} decimals={2} />
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-border-soft font-bold text-text-primary">
                    <td className="py-3 pr-3">Totales</td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      {settlementData.collectors.reduce(
                        (sum, item) => sum + item.paymentsCount,
                        0,
                      )}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      <ScaledMoney value={settlementData.totalCash} decimals={2} />
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      <ScaledMoney value={settlementData.totalTransfer} decimals={2} />
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      <ScaledMoney value={settlementData.totalCollected} decimals={2} />
                    </td>
                    <td className="px-3 py-3 text-right text-text-muted">—</td>
                    <td className="py-3 pl-3 text-right tabular-nums">
                      <ScaledMoney value={settlementData.totalCommissions} decimals={2} />
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : (
            <PanelEmpty message="No hay cobradores registrados para la fecha seleccionada." />
          )}
        </section>
      ) : null}
    </section>
  );
}
