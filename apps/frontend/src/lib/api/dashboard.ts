import { api } from '../api';
import type {
  ApiResponse,
  CashFlowProjectionReport,
  CollectorSettlementReport,
  ProfitLossReport,
} from '@inversiones/shared';
import type { CashLedgerDay as CashLedger, CashWeekSummary } from './cash';

export interface DashboardData {
  activeLoans: number;
  totalClients: number;
  collectionsToday: number;
  portfolioBalance: number;
  totalContracted: number;
  overdueLoans: number;
}

export interface PortfolioGroup {
  status: string;
  count: number;
  balance: number;
  principal: number;
}

export interface AuditEntry {
  id: string;
  userId: string;
  action: string;
  entityType: string;
  entityId: string;
  oldValues?: unknown;
  newValues?: unknown;
  createdAt: string;
  user?: { id: string; name: string } | null;
  loanId?: string;
  loanNumber?: number;
}

export interface MonthlyCollection {
  month: string;
  collected: number;
  expected: number;
}

export interface DailyIncome {
  date: string;
  label: string;
  capital: number;
  interest: number;
  lateFee: number;
}

export interface WeeklyMovementItem {
  day: string;
  nuevos: number;
  cerrados: number;
}

export interface UpcomingPayment {
  id: string;
  loanId: string;
  phone: string | null;
  clientName: string;
  dueDate: string;
  amount: number;
  status: string;
}

export interface CollectionPriority {
  loanId: string;
  loanNumber: number;
  clientId: number;
  clientName: string;
  phone: string | null;
  balance: number;
  overdueAmount: number;
  daysOverdue: number;
  overdueInstallments: number;
  lastContactAt: string | null;
  score: number;
  level: 'URGENT' | 'HIGH' | 'MEDIUM';
  reasons: string[];
  suggestedAction: string;
}

export interface DashboardOverview {
  dashboard: DashboardData;
  portfolio: PortfolioGroup[];
  monthlyCollections: MonthlyCollection[];
  dailyIncome: DailyIncome[];
  overdueAging: Array<{ label: string; amount: number; count: number }>;
  weeklyMovement: WeeklyMovementItem[];
  upcomingPayments: UpcomingPayment[];
  collectionPriorities: CollectionPriority[];
}

export interface DashboardHomeInvestorSummary {
  activeCount: number;
  pendingCount: number;
  totalCapital: number;
  monthlyObligation: number;
  pendingAmount: number;
  weightedRate: number;
  pending: Array<{
    investor: { id: string; name: string };
    pendingAmount: number;
    pendingMonths: number;
    monthlyReturn: number;
  }>;
  upcoming: Array<{
    investor: { id: string; name: string };
    nextDueDate: string;
    daysUntilDue: number;
    monthlyReturn: number;
  }>;
  scheduledWithdrawals: Array<{
    investmentId: string;
    investor: { id: string; name: string };
    amount: number;
    timing: { shortDateLabel: string };
  }>;
  scheduledWithdrawalsCount: number;
  scheduledWithdrawalsTotal: number;
}

export interface DashboardHomeBundle {
  date: string;
  overview: DashboardOverview;
  cash: CashLedger | null;
  cashWeek: CashWeekSummary | null;
  audit: AuditEntry[];
  investorsSummary: DashboardHomeInvestorSummary | null;
  requestsCount: number;
  collectionCount: CollectionCountSummary;
}

export async function getDashboardHome(date?: string): Promise<DashboardHomeBundle> {
  const { data } = await api.get<ApiResponse<DashboardHomeBundle>>('/reports/home', {
    params: date ? { date } : undefined,
  });
  return data.data as DashboardHomeBundle;
}

export async function getDashboardOverview(): Promise<DashboardOverview> {
  const { data } = await api.get<ApiResponse<DashboardOverview>>('/reports/overview');
  return data.data as DashboardOverview;
}

export async function getDashboard(): Promise<DashboardData> {
  const { data } = await api.get<ApiResponse<DashboardData>>('/reports/dashboard');
  return data.data as DashboardData;
}

export interface CollectionCenterDay {
  date: string;
  dayShort: string;
  dayNumber: number;
  isToday: boolean;
  expectedAmount: number;
  count: number;
}

export interface CollectionCenterQueueItem {
  id: string;
  loanId: string;
  loanNumber: number;
  clientId: number;
  clientName: string;
  phone: string | null;
  portfolioName: string | null;
  paymentFreq: string;
  group: 'HIGH' | 'PROMISE_SHORT' | 'UPCOMING';
  amount: number;
  balance: number;
  daysOverdue: number;
  overdueInstallments: number;
  paidInstallments: number;
  totalInstallments: number;
  dueDate: string | null;
  dueLabel: string;
  note: string;
  punctualityScore: number;
  punctualityGrade: 'A' | 'B' | 'C' | 'D';
  managedToday: boolean;
  hasPromiseToday: boolean;
  brokenPromisesCount?: number;
  hasFuturePromise?: boolean;
  guarantorName?: string | null;
  guarantorPhone?: string | null;
  escalationLevel?: 'NONE' | 'GUARANTOR' | 'CRITICAL';
  escalationReason?: string | null;
  hasCard?: boolean;
  payrollDay?: string | null;
  lastContactAt?: string | null;
  lastContactDaysAgo?: number | null;
  lastContactResult?: string | null;
  lastContactChannel?: string | null;
  lastContactNote?: string | null;
  activePromise: {
    id: string;
    amount: number;
    dueDate: string;
    status: string;
  } | null;
}

export interface CollectionCenterAlert {
  id: string;
  kind: 'DELINQUENCY_RISK' | 'INVESTOR_INTEREST' | 'PEAK_DAY';
  title: string;
  detail: string;
  href: string;
  amount?: number;
}

export interface CollectionCenterData {
  weekDays: CollectionCenterDay[];
  queue: CollectionCenterQueueItem[];
  summary: {
    totalQueue: number;
    managedCount: number;
    queueAmount: number;
    promisesToday: number;
    urgentCount: number;
    overdueTotalCount: number;
  };
  earlyAlerts: CollectionCenterAlert[];
}

export async function getCollectionCenter(): Promise<CollectionCenterData> {
  const { data } = await api.get<ApiResponse<CollectionCenterData>>('/reports/collections/center');
  return (
    data.data ?? {
      weekDays: [],
      queue: [],
      summary: {
        totalQueue: 0,
        managedCount: 0,
        queueAmount: 0,
        promisesToday: 0,
        urgentCount: 0,
        overdueTotalCount: 0,
      },
      earlyAlerts: [],
    }
  );
}

export interface CollectionCountSummary {
  overdueLoansCount: number;
  overdueInvestmentsCount: number;
  overdueTotalCount: number;
}

export async function getCollectionCount(): Promise<CollectionCountSummary> {
  const { data } = await api.get<ApiResponse<CollectionCountSummary>>(
    '/reports/collection-count',
    { silentBackground: true },
  );
  return data.data as CollectionCountSummary;
}

export async function getCollectionPriorities(): Promise<CollectionPriority[]> {
  const { data } = await api.get<ApiResponse<CollectionPriority[]>>(
    '/reports/collections/priorities',
  );
  return data.data ?? [];
}

export async function getPortfolio(): Promise<PortfolioGroup[]> {
  const { data } = await api.get<ApiResponse<PortfolioGroup[]>>('/reports/portfolio');
  return data.data ?? [];
}

export async function getAudit(take = 6): Promise<AuditEntry[]> {
  const { data } = await api.get<ApiResponse<AuditEntry[]>>('/audit', { params: { take } });
  return data.data ?? [];
}

export async function getMonthlyCollections(): Promise<MonthlyCollection[]> {
  const { data } = await api.get<ApiResponse<MonthlyCollection[]>>('/reports/collections/monthly');
  return data.data ?? [];
}

export async function getWeeklyMovement(): Promise<WeeklyMovementItem[]> {
  const { data } = await api.get<ApiResponse<WeeklyMovementItem[]>>('/reports/movement/weekly');
  return data.data ?? [];
}

export async function getUpcomingPayments(): Promise<UpcomingPayment[]> {
  const { data } = await api.get<ApiResponse<UpcomingPayment[]>>('/reports/payments/upcoming');
  return data.data ?? [];
}

export async function getProfitLossReport(from?: string, to?: string): Promise<ProfitLossReport> {
  const params: Record<string, string> = {};
  if (from) params.from = from;
  if (to) params.to = to;
  const { data } = await api.get<ApiResponse<ProfitLossReport>>('/reports/profit-loss', {
    params,
  });
  return data.data as ProfitLossReport;
}

export async function getCashFlowProjection(days = 30): Promise<CashFlowProjectionReport> {
  const { data } = await api.get<ApiResponse<CashFlowProjectionReport>>(
    '/reports/cash-flow-projection',
    { params: { days } },
  );
  return data.data as CashFlowProjectionReport;
}

export async function getCollectorSettlement(date?: string): Promise<CollectorSettlementReport> {
  const params: Record<string, string> = {};
  if (date) params.date = date;
  const { data } = await api.get<ApiResponse<CollectorSettlementReport>>(
    '/reports/collector-settlement',
    { params },
  );
  return data.data as CollectorSettlementReport;
}

export interface LiquidityHorizonItem {
  days: 7 | 15 | 30;
  expectedInflows: number;
  adjustedInflows: number;
  investorInterestDue: number;
  scheduledWithdrawals: number;
  totalOutflows: number;
  projectedCash: number;
  netGap: number;
  coveragePct: number;
  status: 'HEALTHY' | 'TIGHT' | 'DEFICIT';
}

export interface PortfolioPerformanceItem {
  portfolioId: string | null;
  portfolioName: string;
  activeLoans: number;
  totalPrincipal: number;
  totalBalance: number;
  overdueLoans: number;
  overdueBalance: number;
  delinquencyRatePct: number;
  avgMonthlyRatePct: number;
  collected30d: number;
  interestCollected30d: number;
}

export interface PaymentDayRiskItem {
  day: number;
  activeLoans: number;
  overdueLoans: number;
  delinquencyRatePct: number;
  overdueBalance: number;
}

export interface BusinessIntelligenceReport {
  cashAvailable: number;
  collectionReliabilityFactor: number;
  horizons: LiquidityHorizonItem[];
  idleCashAlert: {
    active: boolean;
    idleAmount: number;
    message: string | null;
  };
  alertHeadline: string;
  portfolioPerformance: PortfolioPerformanceItem[];
  paymentDayRisk: PaymentDayRiskItem[];
}

export async function getBusinessIntelligence(): Promise<BusinessIntelligenceReport> {
  const { data } = await api.get<ApiResponse<BusinessIntelligenceReport>>('/reports/intelligence');
  return data.data as BusinessIntelligenceReport;
}
