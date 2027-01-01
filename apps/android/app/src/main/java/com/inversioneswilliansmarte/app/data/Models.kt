package com.inversioneswilliansmarte.app.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

// ─── Auth ────────────────────────────────────────────────────────────────────

@Serializable
data class AuthUser(
    val id: String = "",
    val name: String = "",
    val username: String = "",
    val role: String = "USER",
    val email: String? = null,
    val permissions: Map<String, Boolean>? = null,
    val commissionRate: Double? = null,
)

@Serializable
data class LoginResponse(
    val accessToken: String = "",
    val refreshToken: String = "",
    val user: AuthUser = AuthUser(),
)

// ─── Dashboard / Home ────────────────────────────────────────────────────────

@Serializable
data class DashboardData(
    val activeLoans: Int = 0,
    val totalClients: Int = 0,
    val collectionsToday: Double = 0.0,
    val portfolioBalance: Double = 0.0,
    val totalContracted: Double = 0.0,
    val overdueLoans: Int = 0,
)

@Serializable
data class UpcomingPayment(
    val id: String = "",
    val loanId: String = "",
    val phone: String? = null,
    val clientName: String = "",
    val dueDate: String = "",
    val amount: Double = 0.0,
    val status: String = "PENDING",
)

@Serializable
data class CollectionPriority(
    val loanId: String = "",
    val loanNumber: Int = 0,
    val clientId: Int = 0,
    val clientName: String = "",
    val phone: String? = null,
    val balance: Double = 0.0,
    val overdueAmount: Double = 0.0,
    val daysOverdue: Int = 0,
    val overdueInstallments: Int = 0,
    val lastContactAt: String? = null,
    val score: Double = 0.0,
    val level: String = "MEDIUM",
    val reasons: List<String> = emptyList(),
    val suggestedAction: String = "",
)

@Serializable
data class VisitRouteSummary(
    val total: Int = 0,
    val pending: Int = 0,
    val collected: Int = 0,
    val promised: Int = 0,
    val notHome: Int = 0,
    val skipped: Int = 0,
    val completed: Int = 0,
    val totalDue: Double = 0.0,
)

@Serializable
data class VisitRouteItem(
    val id: String = "",
    val collectorId: String = "",
    val routeDate: String = "",
    val clientId: Int = 0,
    val clientName: String = "",
    val phone: String? = null,
    val address: String? = null,
    val workplace: String? = null,
    val loanId: String? = null,
    val loanNumber: Int? = null,
    val balance: Double = 0.0,
    val overdueAmount: Double = 0.0,
    val daysOverdue: Int = 0,
    val nextDueAmount: Double = 0.0,
    val nextDueDate: String? = null,
    val sortOrder: Int = 0,
    val status: String = "PENDING",
    val note: String? = null,
    val outcomeNote: String? = null,
    val visitedAt: String? = null,
)

@Serializable
data class VisitRouteResponse(
    val collectorId: String = "",
    val collectorName: String = "",
    val routeDate: String = "",
    val summary: VisitRouteSummary = VisitRouteSummary(),
    val items: List<VisitRouteItem> = emptyList(),
)

@Serializable
data class DashboardOverview(
    val dashboard: DashboardData = DashboardData(),
    val upcomingPayments: List<UpcomingPayment> = emptyList(),
    val collectionPriorities: List<CollectionPriority> = emptyList(),
)

@Serializable
data class AuditUserSummary(
    val id: String = "",
    val name: String = "",
)

@Serializable
data class AuditEntry(
    val id: String = "",
    val userId: String = "",
    val action: String = "",
    val entityType: String = "",
    val entityId: String = "",
    val createdAt: String = "",
    val user: AuditUserSummary? = null,
    val loanId: String? = null,
    val loanNumber: Int? = null,
)

@Serializable
data class InvestorRef(
    val id: String = "",
    val name: String = "",
)

@Serializable
data class DashboardInvestorPending(
    val investor: InvestorRef = InvestorRef(),
    val pendingAmount: Double = 0.0,
    val pendingMonths: Int = 0,
    val monthlyReturn: Double = 0.0,
)

@Serializable
data class DashboardInvestorUpcoming(
    val investor: InvestorRef = InvestorRef(),
    val nextDueDate: String = "",
    val daysUntilDue: Int = 0,
    val monthlyReturn: Double = 0.0,
)

@Serializable
data class DashboardHomeInvestorSummary(
    val activeCount: Int = 0,
    val pendingCount: Int = 0,
    val totalCapital: Double = 0.0,
    val monthlyObligation: Double = 0.0,
    val pendingAmount: Double = 0.0,
    val weightedRate: Double = 0.0,
    val pending: List<DashboardInvestorPending> = emptyList(),
    val upcoming: List<DashboardInvestorUpcoming> = emptyList(),
)

@Serializable
data class CollectionCountSummary(
    val overdueLoansCount: Int = 0,
    val overdueInvestmentsCount: Int = 0,
    val overdueTotalCount: Int = 0,
)

@Serializable
data class DashboardHomeBundle(
    val date: String = "",
    val overview: DashboardOverview = DashboardOverview(),
    val cash: CashLedgerDay? = null,
    val cashWeek: CashWeekSummary? = null,
    val audit: List<AuditEntry> = emptyList(),
    val investorsSummary: DashboardHomeInvestorSummary? = null,
    val requestsCount: Int = 0,
    val collectionCount: CollectionCountSummary = CollectionCountSummary(),
)

// ─── Clients ─────────────────────────────────────────────────────────────────

@Serializable
data class ClientCardSummary(
    val id: String = "",
    val bank: String = "",
    val last4: String = "",
    val hasPin: Boolean = false,
    val active: Boolean = true,
    val inCustody: Boolean = true,
    val label: String? = null,
)

@Serializable
data class ClientListItem(
    val id: Int = 0,
    val firstName: String = "",
    val lastName: String = "",
    val identification: String? = null,
    val phone: String? = null,
    val altPhone: String? = null,
    val address: String? = null,
    val workplace: String? = null,
    val activeLoans: Int = 0,
    val balance: Double = 0.0,
    val loanStatus: String = "NO_LOANS",
    val collectionStatus: String? = null,
    val daysOverdue: Int = 0,
    val nextPaymentDate: String? = null,
    val portfolioName: String? = null,
    val payrollDay: String? = null,
    val cards: List<ClientCardSummary> = emptyList(),
) {
    val fullName: String get() = "$firstName $lastName".trim()
}

@Serializable
data class PaginatedClients(
    val data: List<ClientListItem> = emptyList(),
    val total: Int = 0,
)

@Serializable
data class ClientLoanPortfolioRef(
    val id: String = "",
    val name: String = "",
    val color: String? = null,
)

@Serializable
data class ClientLoanSummary(
    val id: String = "",
    val loanNumber: Int = 0,
    val principal: Double = 0.0,
    val interestRate: Double = 0.0,
    val interestType: String = "FIXED",
    val totalAmount: Double = 0.0,
    val paymentFreq: String = "MONTHLY",
    val term: Int = 1,
    val startDate: String = "",
    val endDate: String? = null,
    val status: String = "ACTIVE",
    val balance: Double = 0.0,
    val portfolio: ClientLoanPortfolioRef? = null,
)

@Serializable
data class ClientDetail(
    val id: Int = 0,
    val firstName: String = "",
    val lastName: String = "",
    val identification: String? = null,
    val phone: String? = null,
    val altPhone: String? = null,
    val address: String? = null,
    val workplace: String? = null,
    val email: String? = null,
    val notes: String? = null,
    val payrollDay: String? = null,
    val cards: List<ClientCardSummary> = emptyList(),
    val loans: List<ClientLoanSummary> = emptyList(),
) {
    val fullName: String get() = "$firstName $lastName".trim()
}

@Serializable
data class ClientRiskAlert(
    val code: String = "",
    val severity: String = "MEDIUM",
    val message: String = "",
)

@Serializable
data class ClientPaymentBehavior(
    val sampleSize: Int = 0,
    val avgDaysOffset: Double? = null,
    val typicalPayDay: Int? = null,
    val earlyCount: Int = 0,
    val onTimeCount: Int = 0,
    val lateCount: Int = 0,
    val summary: String = "",
)

@Serializable
data class ClientCreditMetrics(
    val totalLoans: Int = 0,
    val activeLoans: Int = 0,
    val paidLoans: Int = 0,
    val overdueLoans: Int = 0,
    val currentExposure: Double = 0.0,
    val onTimeRatePct: Double? = null,
    val suggestedMaxAmount: Double? = null,
)

@Serializable
data class ClientIntelligenceReport(
    val clientId: Int = 0,
    val score: Int = 0,
    val grade: String = "B",
    val trafficLight: String = "GREEN",
    val headline: String = "",
    val metrics: ClientCreditMetrics = ClientCreditMetrics(),
    val paymentBehavior: ClientPaymentBehavior = ClientPaymentBehavior(),
    val riskAlerts: List<ClientRiskAlert> = emptyList(),
)

@Serializable
data class RevealPinResponse(
    val pin: String = "",
    val expiresInSeconds: Int = 30,
)

@Serializable
data class DocumentItem(
    val id: String = "",
    val name: String = "",
    val type: String? = null,
    val category: String? = null,
    val mimeType: String? = null,
    val createdAt: String = "",
)

// ─── Loans & Payments ────────────────────────────────────────────────────────

@Serializable
data class LoanListClient(
    val id: Int = 0,
    val firstName: String = "",
    val lastName: String = "",
    val identification: String? = null,
    val phone: String? = null,
) {
    val fullName: String get() = "$firstName $lastName".trim()
}

@Serializable
data class LoanListProduct(
    val id: String = "",
    val name: String = "",
)

@Serializable
data class LoanListPortfolio(
    val id: String = "",
    val name: String = "",
    val color: String? = null,
    val defaultPaymentMethod: String? = null,
)

@Serializable
data class LoanUserSummary(
    val id: String = "",
    val name: String = "",
)

@Serializable
data class LoanListItem(
    val id: String = "",
    val loanNumber: Int = 0,
    val clientId: Int = 0,
    val productId: String = "",
    val principal: Double = 0.0,
    val interestRate: Double = 0.0,
    val interestType: String = "FIXED",
    val totalAmount: Double = 0.0,
    val paymentFreq: String = "MONTHLY",
    val term: Int = 1,
    val startDate: String = "",
    val endDate: String? = null,
    val status: String = "ACTIVE",
    val collectionStatus: String = "CURRENT",
    val balance: Double = 0.0,
    val notes: String? = null,
    val paidInstallments: Int = 0,
    val totalInstallments: Int = 0,
    val paymentProgress: Double = 0.0,
    val nextPaymentDate: String? = null,
    val client: LoanListClient = LoanListClient(),
    val product: LoanListProduct = LoanListProduct(),
    val portfolio: LoanListPortfolio? = null,
)

@Serializable
data class PaginatedLoans(
    val data: List<LoanListItem> = emptyList(),
    val total: Int = 0,
    val totalPrincipal: Double = 0.0,
)

@Serializable
data class LoanScheduleItem(
    val id: String = "",
    val loanId: String = "",
    val dueDate: String = "",
    val amount: Double = 0.0,
    val principalPart: Double = 0.0,
    val interestPart: Double = 0.0,
    val balanceAfter: Double = 0.0,
    val status: String = "PENDING",
    val paidDate: String? = null,
    val paidAmount: Double? = null,
)

@Serializable
data class LoanDetailPayment(
    val id: String = "",
    val createdAt: String? = null,
    val amount: Double = 0.0,
    val paymentDate: String = "",
    val paymentMethod: String? = null,
    val reference: String? = null,
    val notes: String? = null,
    val affectsBalance: Boolean = true,
    val receivedBy: LoanUserSummary? = null,
)

@Serializable
data class LoanDetail(
    val id: String = "",
    val loanNumber: Int = 0,
    val clientId: Int = 0,
    val productId: String = "",
    val principal: Double = 0.0,
    val interestRate: Double = 0.0,
    val interestType: String = "FIXED",
    val totalAmount: Double = 0.0,
    val paymentFreq: String = "MONTHLY",
    val term: Int = 1,
    val startDate: String = "",
    val endDate: String? = null,
    val status: String = "ACTIVE",
    val collectionStatus: String = "CURRENT",
    val balance: Double = 0.0,
    val notes: String? = null,
    val paidInstallments: Int = 0,
    val totalInstallments: Int = 0,
    val paymentProgress: Double = 0.0,
    val nextPaymentDate: String? = null,
    val client: LoanListClient = LoanListClient(),
    val product: LoanListProduct = LoanListProduct(),
    val portfolio: LoanListPortfolio? = null,
    val schedule: List<LoanScheduleItem> = emptyList(),
    val payments: List<LoanDetailPayment> = emptyList(),
)

@Serializable
data class LoanProductItem(
    val id: String = "",
    val name: String = "",
    val interestType: String = "FIXED",
    val interestRate: Double = 10.0,
    val paymentFrequency: String = "MONTHLY",
    val defaultTerm: Int? = null,
)

@Serializable
data class CreateLoanRequest(
    val clientId: Int,
    val productId: String,
    val principal: Double,
    val interestRate: Double? = null,
    val term: Int,
    val startDate: String,
    val firstPaymentDate: String? = null,
    val portfolioId: String? = null,
    val amortizationType: String? = null, // "FIXED" | "INDEFINITE" | "REDUCING"
    val paymentFrequency: String? = null, // "MONTHLY" | "BIWEEKLY" | "WEEKLY"
    val customPayment: Double? = null,
    val lateFeeEnabled: Boolean? = null,
    val closingFeeAmount: Double? = null,
    val skipNonWorkingDays: Boolean? = null,
    val notes: String? = null,
)

@Serializable
data class CreatePaymentRequest(
    val loanId: String,
    val clientId: Int,
    val amount: Double,
    val paymentDate: String,
    val paymentMethod: String = "Efectivo",
    val reference: String? = null,
    val notes: String? = null,
    val applicationMode: String = "AUTOMATIC",
    val affectsBalance: Boolean = true,
    val discountAmount: Double? = null,
)

@Serializable
data class PaymentResult(
    val id: String = "",
    val loanId: String = "",
    val clientId: Int = 0,
    val amount: Double = 0.0,
    val paymentDate: String = "",
    val paymentMethod: String? = null,
    val reference: String? = null,
    val notes: String? = null,
)

// ─── Payroll (Nómina) ────────────────────────────────────────────────────────

@Serializable
data class PayrollRunSummary(
    val id: String = "",
    val title: String = "",
    val periodMonth: String? = null,
    val cutDay: Int? = null,
    val status: String = "OPEN",
    val totalWithdrawn: Double = 0.0,
    val totalApplied: Double = 0.0,
    val pendingChangeCount: Int = 0,
    val pendingChangeTotal: Double = 0.0,
    val createdAt: String = "",
)

@Serializable
data class PayrollQueueLoan(
    val id: String = "",
    val loanNumber: Int = 0,
    val balance: Double = 0.0,
    val nextInstallmentAmount: Double = 0.0,
    val overdueAmount: Double = 0.0,
    val interestType: String = "FIXED",
    val paymentFreq: String = "MONTHLY",
    val portfolioName: String? = null,
    val status: String = "ACTIVE",
    val coveredInRun: Boolean = false,
    val paidInRun: Double = 0.0,
)

@Serializable
data class PayrollEntryItem(
    val id: String = "",
    val runId: String = "",
    val clientId: Int = 0,
    val clientName: String = "",
    val runTitle: String? = null,
    val entryStatus: String = "COLLECTED",
    val withdrawnAmount: Double = 0.0,
    val appliedTotal: Double = 0.0,
    val changeAmount: Double = 0.0,
    val changeStatus: String = "NONE",
    val withdrawnDate: String = "",
    val bankSnapshot: String? = null,
    val cardLast4Snapshot: String? = null,
    val paymentIds: List<String> = emptyList(),
    val createdAt: String = "",
)

@Serializable
data class PayrollVoucherDraftItem(
    val clientId: Int = 0,
    val amount: Double = 0.0,
    val scanCount: Int = 1,
    val cardId: String? = null,
    val bankSnapshot: String? = null,
    val last4Snapshot: String? = null,
)

@Serializable
data class PayrollQueueClient(
    val clientId: Int = 0,
    val firstName: String = "",
    val lastName: String = "",
    val phone: String? = null,
    val identification: String? = null,
    val cards: List<ClientCardSummary> = emptyList(),
    val activeLoans: List<PayrollQueueLoan> = emptyList(),
    val entries: List<PayrollEntryItem> = emptyList(),
    val expectedTotal: Double = 0.0,
    val remainingToCollect: Double = 0.0,
    val withdrawnInRun: Double = 0.0,
    val appliedInRun: Double = 0.0,
    val externalAppliedInRun: Double = 0.0,
    val pendingChangeInRun: Double = 0.0,
    val deliveredChangeInRun: Double = 0.0,
    val rowStatus: String = "PENDING_COLLECTION",
    val skipReason: String? = null,
    val voucherDraft: PayrollVoucherDraftItem? = null,
) {
    val fullName: String get() = "$firstName $lastName".trim()
}

@Serializable
data class PayrollSummary(
    val totalClients: Int = 0,
    val processedClients: Int = 0,
    val pendingClients: Int = 0,
    val skippedClients: Int = 0,
    val totalWithdrawn: Double = 0.0,
    val totalApplied: Double = 0.0,
    val pendingChangeCount: Int = 0,
    val pendingChangeTotal: Double = 0.0,
    val deliveredChangeTotal: Double = 0.0,
)

@Serializable
data class PayrollRunDetail(
    val run: PayrollRunSummary = PayrollRunSummary(),
    val queue: List<PayrollQueueClient> = emptyList(),
    val summary: PayrollSummary = PayrollSummary(),
)

@Serializable
data class CreatePayrollEntryLoanItem(
    val loanId: String,
    val amount: Double,
    val applicationMode: String = "AUTOMATIC",
)

@Serializable
data class CreatePayrollEntryRequest(
    val clientId: Int,
    val cardId: String? = null,
    val withdrawnAmount: Double,
    val withdrawnDate: String,
    val loans: List<CreatePayrollEntryLoanItem>,
    val notes: String? = null,
)

@Serializable
data class VoucherCaptureSessionItem(
    val token: String = "",
    val runId: String = "",
    val status: String = "ACTIVE",
    val confirmedCount: Int = 0,
)

@Serializable
data class VoucherExtracted(
    val bank: String? = null,
    val last4: String? = null,
    val withdrawnAmount: Double? = null,
    val availableBalance: Double? = null,
    val transactionDate: String? = null,
    val confidence: String = "MEDIUM",
    val summary: String? = null,
)

@Serializable
data class VoucherScanCandidate(
    val clientId: Int = 0,
    val clientName: String = "",
    val cardId: String? = null,
    val bank: String? = null,
    val last4: String? = null,
    val expectedTotal: Double = 0.0,
    val existingDraftAmount: Double = 0.0,
    val matchRank: String = "MANUAL",
)

@Serializable
data class VoucherScanResult(
    val extracted: VoucherExtracted = VoucherExtracted(),
    val matchedCandidates: List<VoucherScanCandidate> = emptyList(),
    val allRunClients: List<VoucherScanCandidate> = emptyList(),
)

@Serializable
data class ConfirmVoucherDraftRequest(
    val clientId: Int,
    val amount: Double,
    val mode: String = "REPLACE",
    val cardId: String? = null,
    val bankSnapshot: String? = null,
    val last4Snapshot: String? = null,
)

// ─── Cash (Caja) ─────────────────────────────────────────────────────────────

@Serializable
data class CashTotals(
    val openingBalance: Double = 0.0,
    val income: Double = 0.0,
    val expense: Double = 0.0,
    val balance: Double = 0.0,
) {
    val availableBalance: Double get() = openingBalance + income - expense
}

@Serializable
data class CashLedgerMovement(
    val id: String = "",
    val type: String = "IN",
    val person: String = "",
    val code: String = "",
    val description: String = "",
    val amount: Double = 0.0,
    val movementDate: String = "",
    val category: String = "",
    val paymentMethod: String? = null,
    val affectsBalance: Boolean = true,
    val sourceType: String = "MANUAL",
    val registeredBy: String = "",
)

@Serializable
data class CashLedgerDay(
    val date: String = "",
    val movements: List<CashLedgerMovement> = emptyList(),
    val totals: CashTotals = CashTotals(),
)

@Serializable
data class CashWeekDay(
    val date: String = "",
    val income: Double = 0.0,
    val expense: Double = 0.0,
)

@Serializable
data class CashWeekSummary(
    val days: List<CashWeekDay> = emptyList(),
)

@Serializable
data class CreateCashMovementRequest(
    val type: String,
    val person: String,
    val amount: Double,
    val movementDate: String,
    val category: String = "Movimiento manual",
    val paymentMethod: String = "Efectivo",
    val description: String? = null,
    val affectsBalance: Boolean = true,
)

// ─── Portfolios (Carteras) ───────────────────────────────────────────────────

@Serializable
data class PortfolioCount(
    val loans: Int = 0,
)

@Serializable
data class PortfolioTotals(
    val principal: Double = 0.0,
    val balance: Double = 0.0,
)

@Serializable
data class PortfolioLoanClient(
    val id: Int = 0,
    val firstName: String = "",
    val lastName: String = "",
    val identification: String? = null,
    val phone: String? = null,
) {
    val fullName: String get() = "$firstName $lastName".trim()
}

@Serializable
data class PortfolioLoanItem(
    val id: String = "",
    val loanNumber: Int = 0,
    val clientId: Int = 0,
    val principal: Double = 0.0,
    val interestRate: Double = 0.0,
    val interestType: String = "FIXED",
    val balance: Double = 0.0,
    val status: String = "ACTIVE",
    val collectionStatus: String = "CURRENT",
    val nextPaymentDate: String? = null,
    val endDate: String? = null,
    val amountToCollect: Double = 0.0,
    val client: PortfolioLoanClient = PortfolioLoanClient(),
)

@Serializable
data class PortfolioItem(
    val id: String = "",
    val name: String = "",
    val description: String? = null,
    val color: String = "#10B981",
    val noLateFee: Boolean = false,
    val defaultPaymentMethod: String? = null,
    val totals: PortfolioTotals? = null,
    val loans: List<PortfolioLoanItem> = emptyList(),
    @SerialName("_count")
    val count: PortfolioCount? = null,
)

// ─── Investors (Inversionistas) ──────────────────────────────────────────────

@Serializable
data class InvestorInvestmentSummary(
    val id: String = "",
    val investorId: String = "",
    val code: String = "",
    val capital: Double = 0.0,
    val rate: Double = 0.0,
    val monthlyPayment: Double = 0.0,
    val status: String = "ACTIVE",
    val startDate: String? = null,
    val pendingAmount: Double = 0.0,
    val pendingMonths: Int = 0,
)

@Serializable
data class InvestorItem(
    val id: String = "",
    val code: String = "",
    val name: String = "",
    val cedula: String? = null,
    val phone: String? = null,
    val phone2: String? = null,
    val email: String? = null,
    val notes: String? = null,
    val status: String = "ACTIVE",
    val totalCapital: Double = 0.0,
    val totalMonthlyReturn: Double = 0.0,
    val totalGainsPaid: Double = 0.0,
    val activeInvestments: Int = 0,
    val investments: List<InvestorInvestmentSummary> = emptyList(),
)

// ─── Requests (Solicitudes) ──────────────────────────────────────────────────

@Serializable
data class LoanRequestItem(
    val id: String = "",
    val clientName: String = "",
    val phone: String? = null,
    val identification: String? = null,
    val amount: Double = 0.0,
    val status: String = "PENDING",
    val notes: String? = null,
    val reference: String? = null,
    val clientId: Int? = null,
    val createdAt: String = "",
)

// ─── Settings & Reports ──────────────────────────────────────────────────────

@Serializable
data class SystemSettings(
    val graceDays: Int = 0,
    val companyName: String = "Inversiones Willians Marte",
    val companyTaxId: String? = null,
    val companyEmail: String? = null,
    val companyPhone: String? = null,
    val companyAddress: String? = null,
    val earlyPayoffMinInterestDays: Int = 0,
    val hasCardPinVault: Boolean = false,
    val hasCardPinVaultCode: Boolean = false,
    val hasGeminiApiKey: Boolean = false,
)

@Serializable
data class DrMarketRates(
    val source: String = "fallback",
    val sourceLabel: String = "BCRD",
    val usdBuy: Double = 0.0,
    val usdSell: Double = 0.0,
    val tpmAnnual: Double = 0.0,
    val activeBankRateAnnual: Double = 0.0,
    val inflationAnnual: Double = 0.0,
)

@Serializable
data class ProfitLossIncome(
    val interestCollected: Double = 0.0,
    val lateFeesCollected: Double = 0.0,
    val closingFeesCollected: Double = 0.0,
    val otherCashIncome: Double = 0.0,
    val totalIncome: Double = 0.0,
)

@Serializable
data class OperatingExpenseCategory(
    val category: String = "",
    val amount: Double = 0.0,
)

@Serializable
data class ProfitLossExpenses(
    val investorInterestPaid: Double = 0.0,
    val operatingExpensesTotal: Double = 0.0,
    val operatingByCategory: List<OperatingExpenseCategory> = emptyList(),
    val totalExpenses: Double = 0.0,
)

@Serializable
data class ProfitLossReport(
    val from: String = "",
    val to: String = "",
    val income: ProfitLossIncome = ProfitLossIncome(),
    val expenses: ProfitLossExpenses = ProfitLossExpenses(),
    val netProfit: Double = 0.0,
    val netMarginPct: Double = 0.0,
)

@Serializable
data class PortfolioStatusSlice(
    val status: String = "",
    val count: Int = 0,
    val balance: Double = 0.0,
    val principal: Double = 0.0,
)

@Serializable
data class MonthlyCollectionPoint(
    val month: String = "",
    val collected: Double = 0.0,
    val expected: Double = 0.0,
)

@Serializable
data class OverdueAgingBucket(
    val label: String = "",
    val amount: Double = 0.0,
    val count: Int = 0,
)

@Serializable
data class ReportsOverview(
    val dashboard: DashboardData? = null,
    val portfolio: List<PortfolioStatusSlice> = emptyList(),
    val monthlyCollections: List<MonthlyCollectionPoint> = emptyList(),
    val overdueAging: List<OverdueAgingBucket> = emptyList(),
    val collectionPriorities: List<CollectionPriority> = emptyList(),
)

@Serializable
data class CashFlowProjectionDay(
    val date: String = "",
    val expectedInflow: Double = 0.0,
    val expectedInvestorOutflow: Double = 0.0,
    val net: Double = 0.0,
)

@Serializable
data class CashFlowProjectionReport(
    val overdueBacklog: Double = 0.0,
    val totalExpectedInflow: Double = 0.0,
    val totalExpectedInvestorOutflow: Double = 0.0,
    val netProjected: Double = 0.0,
    val days: List<CashFlowProjectionDay> = emptyList(),
)

// ─── Cash Edit, Requests, Settings & Users/Permissions ──────────────────────

@Serializable
data class UpdateCashMovementRequest(
    val type: String? = null,
    val person: String? = null,
    val amount: Double? = null,
    val category: String? = null,
    val paymentMethod: String? = null,
    val description: String? = null,
    val affectsBalance: Boolean? = null,
)

@Serializable
data class CreateRequestPayload(
    val firstName: String? = null,
    val lastName: String? = null,
    val identification: String? = null,
    val phone: String? = null,
    val amount: Double? = null,
    val description: String? = null,
    val reference: String? = null,
    val clientId: Int? = null,
)

@Serializable
data class UpdateSettingsRequest(
    val companyName: String? = null,
    val companyTaxId: String? = null,
    val companyEmail: String? = null,
    val companyPhone: String? = null,
    val companyAddress: String? = null,
    val graceDays: Int? = null,
    val earlyPayoffMinInterestDays: Int? = null,
)

@Serializable
data class ManagedUserItem(
    val id: String = "",
    val name: String = "",
    val username: String = "",
    val email: String? = null,
    val role: String = "COLLECTOR",
    val active: Boolean = true,
    val permissions: Map<String, Boolean> = emptyMap(),
    val portfolioIds: List<String> = emptyList(),
    val activePermissionsCount: Int = 0,
    val totalPermissionsCount: Int = 0,
)

@Serializable
data class CreateUserPayload(
    val name: String,
    val username: String,
    val password: String,
    val role: String,
    val permissions: Map<String, Boolean>? = null,
    val portfolioIds: List<String>? = null,
)

@Serializable
data class UpdateUserPayload(
    val name: String? = null,
    val role: String? = null,
    val password: String? = null,
    val permissions: Map<String, Boolean>? = null,
)

@Serializable
data class RoleTemplatesResponse(
    val templates: Map<String, Map<String, Boolean>> = emptyMap(),
    val defaults: Map<String, Map<String, Boolean>> = emptyMap(),
)

data class PermissionItemDef(
    val key: String,
    val label: String,
    val description: String,
)

data class PermissionModuleDef(
    val id: String,
    val label: String,
    val permissions: List<PermissionItemDef>,
)

object IwmPermissions {
    val modules: List<PermissionModuleDef> = listOf(
        PermissionModuleDef(
            id = "scope",
            label = "Alcance",
            permissions = listOf(
                PermissionItemDef("scope.allPortfolios", "Todas las carteras", "Acceder a carteras fuera de las asignadas."),
            ),
        ),
        PermissionModuleDef(
            id = "dashboard",
            label = "Inicio",
            permissions = listOf(
                PermissionItemDef("dashboard.view", "Ver inicio", "Consultar el panel de inicio."),
                PermissionItemDef("dashboard.viewInvestorsWidget", "Ver indicadores de inversionistas", "Consultar el widget de inversionistas en inicio."),
            ),
        ),
        PermissionModuleDef(
            id = "clients",
            label = "Clientes",
            permissions = listOf(
                PermissionItemDef("clients.view", "Ver clientes", "Consultar expedientes de clientes."),
                PermissionItemDef("clients.create", "Crear clientes", "Registrar nuevos clientes."),
                PermissionItemDef("clients.edit", "Modificar clientes", "Actualizar datos de clientes."),
                PermissionItemDef("clients.delete", "Eliminar clientes", "Eliminar expedientes de clientes."),
                PermissionItemDef("clients.revealCardPin", "Revelar PIN de tarjeta", "Consultar el PIN protegido de una tarjeta."),
            ),
        ),
        PermissionModuleDef(
            id = "loans",
            label = "Préstamos",
            permissions = listOf(
                PermissionItemDef("loans.view", "Ver préstamos", "Consultar préstamos y sus detalles."),
                PermissionItemDef("loans.create", "Crear préstamos", "Registrar nuevos préstamos."),
                PermissionItemDef("loans.edit", "Modificar préstamos", "Actualizar datos generales de préstamos."),
                PermissionItemDef("loans.editConditions", "Editar condiciones de préstamo", "Cambiar las condiciones financieras de un préstamo."),
                PermissionItemDef("loans.addCapital", "Agregar capital", "Ampliar el capital de un préstamo."),
                PermissionItemDef("loans.overrideCreditLimit", "Exceder límite de crédito", "Autorizar préstamos sobre el límite de crédito."),
                PermissionItemDef("loans.writeOff", "Castigar préstamos incobrables", "Registrar un préstamo como incobrable."),
                PermissionItemDef("loans.delete", "Eliminar préstamos", "Eliminar registros de préstamos."),
            ),
        ),
        PermissionModuleDef(
            id = "payments",
            label = "Pagos",
            permissions = listOf(
                PermissionItemDef("payments.view", "Ver pagos", "Consultar pagos registrados."),
                PermissionItemDef("payments.create", "Crear pagos", "Registrar cobros de préstamos."),
                PermissionItemDef("payments.edit", "Modificar pagos", "Corregir datos de pagos."),
                PermissionItemDef("payments.waiveLateFees", "Exonerar moras y descuentos", "Autorizar exoneraciones de mora y descuentos."),
                PermissionItemDef("payments.void", "Anular pagos", "Revertir pagos registrados."),
            ),
        ),
        PermissionModuleDef(
            id = "collections",
            label = "Cobranza",
            permissions = listOf(
                PermissionItemDef("collections.view", "Ver cobranza", "Consultar seguimiento de cobranza."),
                PermissionItemDef("collections.manage", "Gestionar cobranza", "Crear y modificar gestiones de cobranza."),
                PermissionItemDef("collections.deleteTasks", "Eliminar tareas", "Eliminar tareas de cobranza."),
            ),
        ),
        PermissionModuleDef(
            id = "requests",
            label = "Solicitudes",
            permissions = listOf(
                PermissionItemDef("requests.view", "Ver solicitudes", "Consultar solicitudes registradas."),
                PermissionItemDef("requests.create", "Crear solicitudes", "Registrar nuevas solicitudes."),
                PermissionItemDef("requests.approve", "Aprobar solicitudes", "Autorizar solicitudes pendientes."),
            ),
        ),
        PermissionModuleDef(
            id = "payroll",
            label = "Nómina",
            permissions = listOf(
                PermissionItemDef("payroll.view", "Ver nómina", "Consultar la nómina."),
                PermissionItemDef("payroll.operate", "Operar nómina", "Ejecutar operaciones de nómina."),
            ),
        ),
        PermissionModuleDef(
            id = "cash",
            label = "Caja",
            permissions = listOf(
                PermissionItemDef("cash.view", "Ver caja", "Consultar saldos y movimientos de caja."),
                PermissionItemDef("cash.createMovement", "Crear movimientos", "Registrar movimientos de caja."),
                PermissionItemDef("cash.closeSession", "Cerrar caja y arqueo", "Realizar el cierre y arqueo de caja."),
                PermissionItemDef("cash.manageAccounts", "Gestionar cuentas", "Administrar las cuentas de caja."),
                PermissionItemDef("cash.deleteMovement", "Eliminar movimientos", "Eliminar movimientos de caja."),
            ),
        ),
        PermissionModuleDef(
            id = "portfolios",
            label = "Carteras",
            permissions = listOf(
                PermissionItemDef("portfolios.view", "Ver carteras", "Consultar carteras disponibles."),
                PermissionItemDef("portfolios.manage", "Gestionar carteras", "Crear y modificar carteras y asignaciones."),
                PermissionItemDef("portfolios.delete", "Eliminar carteras", "Eliminar carteras."),
            ),
        ),
        PermissionModuleDef(
            id = "investors",
            label = "Inversionistas",
            permissions = listOf(
                PermissionItemDef("investors.view", "Ver inversionistas", "Consultar inversionistas e inversiones."),
                PermissionItemDef("investors.manage", "Gestionar inversionistas", "Registrar y modificar inversionistas e inversiones."),
                PermissionItemDef("investors.payInterest", "Pagar intereses", "Registrar pagos de intereses vencidos."),
                PermissionItemDef("investors.delete", "Eliminar inversionistas", "Eliminar registros de inversionistas."),
            ),
        ),
        PermissionModuleDef(
            id = "documents",
            label = "Documentos",
            permissions = listOf(
                PermissionItemDef("documents.view", "Ver documentos", "Consultar documentos disponibles."),
                PermissionItemDef("documents.upload", "Subir documentos", "Adjuntar documentos a expedientes."),
                PermissionItemDef("documents.delete", "Eliminar documentos", "Eliminar documentos adjuntos."),
            ),
        ),
        PermissionModuleDef(
            id = "reports",
            label = "Reportes",
            permissions = listOf(
                PermissionItemDef("reports.viewOperational", "Ver reportes operativos", "Consultar reportes de la operación."),
                PermissionItemDef("reports.viewFinancial", "Ver reportes financieros", "Consultar reportes financieros consolidados."),
                PermissionItemDef("reports.export", "Exportar reportes", "Descargar reportes operativos."),
            ),
        ),
        PermissionModuleDef(
            id = "audit",
            label = "Auditoría",
            permissions = listOf(
                PermissionItemDef("audit.view", "Ver auditoría", "Consultar el registro de acciones y cambios."),
            ),
        ),
        PermissionModuleDef(
            id = "administration",
            label = "Administración",
            permissions = listOf(
                PermissionItemDef("users.manage", "Gestionar usuarios", "Administrar usuarios, roles y permisos."),
                PermissionItemDef("settings.manage", "Gestionar configuración", "Modificar la configuración del sistema."),
                PermissionItemDef("backup.manage", "Gestionar respaldos", "Administrar respaldos del sistema."),
            ),
        ),
    )

    val allKeys: List<String> = modules.flatMap { module -> module.permissions.map { it.key } }

    private val officePermissions: Set<String> = setOf(
        "scope.allPortfolios", "dashboard.view",
        "clients.view", "clients.create", "clients.edit",
        "loans.view", "loans.create", "loans.edit",
        "payments.view", "payments.create", "payments.edit",
        "collections.view", "collections.manage",
        "requests.view", "requests.create",
        "payroll.view", "payroll.operate",
        "cash.view", "cash.createMovement",
        "portfolios.view",
        "documents.view", "documents.upload",
        "reports.viewOperational", "reports.export",
    )

    private val collectorPermissions: Set<String> = setOf(
        "dashboard.view", "clients.view", "clients.create", "loans.view",
        "payments.view", "payments.create",
        "collections.view", "collections.manage",
        "requests.view", "requests.create",
        "portfolios.view",
        "documents.view", "documents.upload",
        "reports.viewOperational",
    )

    fun defaultForRole(role: String): Map<String, Boolean> {
        val normalized = role.trim().uppercase()
        return when (normalized) {
            "ADMIN" -> allKeys.associateWith { true }
            "SECRETARIA", "SECRETARIO" -> allKeys.associateWith { it in officePermissions }
            else -> allKeys.associateWith { it in collectorPermissions }
        }
    }
}

// ─── Remote Print Bridge ─────────────────────────────────────────────────────

@Serializable
data class CreatePrintJobRequest(
    val title: String,
    val kind: String = "RECEIPT_THERMAL",
    val html: String,
    val sourceDevice: String = "ANDROID",
)

@Serializable
data class RemotePrintJobCreated(
    val id: String = "",
    val title: String = "",
    val kind: String = "RECEIPT_THERMAL",
    val sourceDevice: String = "ANDROID",
    val status: String = "PENDING",
    val createdAt: String = "",
    val bridgeOnline: Boolean = false,
    val activeBridgeName: String? = null,
    val activePrinterName: String? = null,
)

@Serializable
data class RemotePrintBridgeInfo(
    val id: String = "",
    val name: String = "",
    val receiptPrinter: String? = null,
    val documentPrinter: String? = null,
    val lastSeenAt: String = "",
)

@Serializable
data class RemotePrintJobStatus(
    val id: String = "",
    val title: String = "",
    val kind: String = "RECEIPT_THERMAL",
    val sourceDevice: String = "ANDROID",
    val status: String = "PENDING",
    val printerName: String? = null,
    val errorMessage: String? = null,
    val createdAt: String = "",
    val printedAt: String? = null,
)

@Serializable
data class RemotePrintBridgeStatus(
    val online: Boolean = false,
    val activeBridge: RemotePrintBridgeInfo? = null,
    val pendingCount: Int = 0,
    val recentJobs: List<RemotePrintJobStatus> = emptyList(),
)
