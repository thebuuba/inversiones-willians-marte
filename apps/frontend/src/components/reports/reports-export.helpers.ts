import type {
  BusinessIntelligenceReport,
  DashboardHomeInvestorSummary,
  DashboardOverview,
} from '../../lib/api/dashboard';
import type { ExcelSheet } from '../../lib/excel-io';
import { formatDop } from '../../lib/currency.ts';

export type PnlPreset = 'this_month' | 'last_month' | 'last_90d' | 'this_year';

export function getPnlDateRange(
  preset: PnlPreset,
  refDate = new Date(),
): { from: string; to: string } {
  const from = new Date(refDate);
  const to = new Date(refDate);
  switch (preset) {
    case 'this_month':
      from.setDate(1);
      break;
    case 'last_month':
      from.setDate(1);
      from.setMonth(from.getMonth() - 1);
      to.setDate(0);
      break;
    case 'last_90d':
      from.setDate(from.getDate() - 89);
      break;
    case 'this_year':
      from.setMonth(0, 1);
      break;
  }
  return { from: toIsoDate(from), to: toIsoDate(to) };
}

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

export function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function compactMoney(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return 'RD$' + (value / 1_000_000).toFixed(1) + 'M';
  if (abs >= 1_000) return 'RD$' + Math.round(value / 1_000) + 'k';
  return formatDop(value, { decimals: 0 });
}

// ---------------------------------------------------------------------------
// Normalized data shapes (accepts both nested and flat API payloads)
// ---------------------------------------------------------------------------

export interface NormalizedPnl {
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

export interface NormalizedCashFlowDay {
  date: string;
  expectedInflow: number;
  expectedInvestorOutflow: number;
}

export interface NormalizedCashFlow {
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

export interface NormalizedCollector {
  id: string;
  name: string;
  paymentsCount: number;
  cashCollected: number;
  transferCollected: number;
  totalCollected: number;
  commissionRate: number;
  estimatedCommission: number;
}

export interface NormalizedSettlement {
  date: string;
  collectors: NormalizedCollector[];
  totalCollected: number;
  totalCash: number;
  totalTransfer: number;
  totalCommissions: number;
}

export function normalizePnl(raw: unknown): NormalizedPnl {
  const payload = asRecord(raw);
  const root = { ...asRecord(payload.summary), ...payload };
  const income = asRecord(root.income);
  const expenses = asRecord(root.expenses);

  const interestCollected = num(income.interestCollected ?? root.interestCollected);
  const lateFeesCollected = num(income.lateFeesCollected ?? root.lateFeesCollected);
  const closingFeesCollected = num(income.closingFeesCollected ?? root.closingFeesCollected);
  const otherIncome = num(
    income.otherCashIncome ?? income.otherIncome ?? root.otherCashIncome ?? root.otherIncome,
  );
  const totalIncome = num(
    income.totalIncome ?? root.totalIncome,
    interestCollected + lateFeesCollected + closingFeesCollected + otherIncome,
  );

  const investorInterestPaid = num(
    expenses.investorInterestPaid ?? root.investorInterestPaid,
  );
  const categories: Array<{ category: string; amount: number }> = [];
  const categorySource = expenses.operatingByCategory ?? expenses.expensesByCategory ??
    (typeof expenses.operatingExpenses === 'object' ? expenses.operatingExpenses : undefined) ??
    root.expensesByCategory;
  if (Array.isArray(categorySource)) {
    for (const entry of categorySource) {
      const item = asRecord(entry);
      categories.push({
        category: typeof item.category === 'string' ? item.category : 'Otros gastos',
        amount: num(item.amount),
      });
    }
  } else {
    for (const [category, amount] of Object.entries(asRecord(categorySource))) {
      categories.push({ category, amount: num(amount) });
    }
  }
  const operatingExpenses = firstNumber(
    expenses.operatingExpensesTotal, expenses.operatingExpenses, root.operatingExpenses,
  ) ?? categories.reduce((sum, item) => sum + item.amount, 0);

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

export function normalizeCashFlow(raw: unknown): NormalizedCashFlow {
  const payload = asRecord(raw);
  const root = { ...asRecord(payload.summary), ...payload };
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

export function normalizeSettlement(raw: unknown): NormalizedSettlement {
  const payload = asRecord(raw);
  const root = { ...asRecord(payload.summary), ...payload };
  const rawCollectors = Array.isArray(root.collectors) ? root.collectors : [];
  const collectors: NormalizedCollector[] = rawCollectors.map((entry) => {
    const item = asRecord(entry);
    const totalCollected = num(item.totalCollected, num(item.cashCollected) + num(item.transferCollected));
    const commissionRate = firstNumber(item.commissionRate) ?? 0;
    // expectedToHandIn is a remittance total, not a collector commission.
    const estimatedCommission =
      firstNumber(item.estimatedCommission) ??
      (totalCollected * commissionRate) / 100;
    return {
      id:
        (typeof item.id === 'string' && item.id) ||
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
    totalCash: firstNumber(root.totalCash, root.cashCollected) ?? sumCash,
    totalTransfer: firstNumber(root.totalTransfer, root.transferCollected) ?? sumTransfer,
    totalCommissions: num(root.totalCommissions, sumCommissions),
  };
}

export function buildExecutiveReportWorkbook(input: {
  overview: DashboardOverview | null;
  pnl?: NormalizedPnl | null;
  cash?: NormalizedCashFlow | null;
  settlement?: NormalizedSettlement | null;
  intelligence?: BusinessIntelligenceReport | null;
  investors?: DashboardHomeInvestorSummary | null;
}): ExcelSheet[] {
  const { overview, pnl, cash, settlement, intelligence, investors } = input;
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
    name: 'Resumen Ejecutivo',
    columns: [
      { header: 'Indicador', key: 'indicador', type: 'string', width: 32 },
      { header: 'Valor (RD$)', key: 'valor', type: 'currency', width: 18 },
      { header: 'Detalle', key: 'detalle', type: 'string', width: 36 },
    ],
    rows: [
      { indicador: 'Balance cartera', valor: portfolioBalance, detalle: 'Saldo pendiente total' },
      { indicador: 'Capital sano', valor: healthyCapital, detalle: 'Balance menos mora vencida' },
      { indicador: 'Mora vencida', valor: overdue, detalle: 'Importe vencido por antigüedad' },
      { indicador: 'Cobrado 30d', valor: collected30d, detalle: 'Capital, interés y mora' },
      { indicador: 'Cobrado 12m', valor: collected12m, detalle: 'Recuperación mensual' },
      ...(pnl
        ? [
            { indicador: 'Ingresos del período', valor: pnl.totalIncome, detalle: 'Estado de resultados' },
            { indicador: 'Gastos del período', valor: pnl.totalExpenses, detalle: 'Estado de resultados' },
            { indicador: 'Ganancia neta', valor: pnl.netProfit, detalle: 'Estado de resultados' },
          ]
        : []),
      ...(investors ? [
        { indicador: 'Pasivo Inversionistas', valor: investors.totalCapital, detalle: 'Capital de inversionistas' },
        { indicador: 'Obligación mensual', valor: investors.monthlyObligation, detalle: 'Rendimientos mensuales' },
      ] : []),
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
        ...(pnl.expensesByCategory.length ? pnl.expensesByCategory.map((category) => ({
          concepto: category.category,
          monto: category.amount,
          tipo: 'Gasto operativo',
        })) : [{ concepto: 'Gastos operativos', monto: pnl.operatingExpenses, tipo: 'Gasto operativo' }]),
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

  const portfolioSheet: ExcelSheet = {
    name: 'Rendimiento por Cartera',
    columns: [
      { header: 'Cartera', key: 'cartera', type: 'string', width: 28 },
      { header: 'Préstamos activos', key: 'prestamosActivos', type: 'number', width: 18 },
      { header: 'Balance', key: 'balance', type: 'currency', width: 20 },
      { header: 'Tasa prom. %', key: 'tasaPromedio', type: 'number', width: 16 },
      { header: 'Cobrado 30d', key: 'cobrado30d', type: 'currency', width: 20 },
      { header: 'Interés 30d', key: 'interes30d', type: 'currency', width: 20 },
      { header: 'Mora %', key: 'moraPct', type: 'number', width: 14 },
    ],
    rows: (intelligence?.portfolioPerformance ?? []).map((portfolio) => ({
      cartera: portfolio.portfolioName,
      prestamosActivos: portfolio.activeLoans,
      balance: portfolio.totalBalance,
      tasaPromedio: portfolio.avgMonthlyRatePct,
      cobrado30d: portfolio.collected30d,
      interes30d: portfolio.interestCollected30d,
      moraPct: portfolio.delinquencyRatePct,
    })),
  };
  const agingSheet: ExcelSheet = {
    name: 'Antigüedad de Mora',
    columns: [
      { header: 'Tramo', key: 'tramo', type: 'string', width: 24 },
      { header: 'Préstamos', key: 'prestamos', type: 'number', width: 16 },
      { header: 'Monto RD$', key: 'monto', type: 'currency', width: 20 },
      { header: 'Participación %', key: 'participacion', type: 'number', width: 18 },
    ],
    rows: aging.map((bucket) => ({
      tramo: bucket.label,
      prestamos: bucket.count,
      monto: bucket.amount,
      participacion: overdue > 0 ? bucket.amount / overdue * 100 : 0,
    })),
  };
  return [summarySheet, pnlSheet, ...(cash ? [cashSheet] : []), portfolioSheet,
    agingSheet, ...(settlement ? [settlementSheet] : [])];
}

