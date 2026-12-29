import SwiftUI
import Charts

public struct DashboardView: View {
    @StateObject private var viewModel: DashboardViewModel
    @State private var isShowingCreateClient = false
    @State private var isShowingCreateLoan = false
    private let userName: String
    private let accessToken: String
    private let clientsService: ClientsService
    private let loansService: LoansService
    private let productsService: LoanProductsService
    private let openLoans: () -> Void
    private let logout: () -> Void

    public init(
        userName: String,
        accessToken: String,
        service: DashboardService,
        clientsService: ClientsService,
        loansService: LoansService,
        upcomingPaymentsService: UpcomingPaymentsService,
        openLoans: @escaping () -> Void,
        logout: @escaping () -> Void
    ) {
        self.userName = userName
        self.accessToken = accessToken
        self.clientsService = clientsService
        self.loansService = loansService
        self.productsService = LoanProductsService(baseURL: loansService.baseURL)
        self.openLoans = openLoans
        self.logout = logout
        _viewModel = StateObject(
            wrappedValue: DashboardViewModel(
                accessToken: accessToken,
                service: service,
                upcomingPaymentsService: upcomingPaymentsService,
                onUnauthorized: logout
            )
        )
    }

    public var body: some View {
        NavigationStack {
            ScrollView {
                if viewModel.isLoading && viewModel.dashboard == nil {
                    ProgressView("Cargando inicio")
                        .frame(maxWidth: .infinity, minHeight: 320)
                } else if let errorMessage = viewModel.errorMessage {
                    VStack(spacing: 16) {
                        Image(systemName: "exclamationmark.triangle")
                            .font(.system(size: 42))
                            .foregroundStyle(Color.appRust)
                        Text("Inicio no disponible")
                            .font(.title3.weight(.semibold))
                            .foregroundStyle(Color.appText)
                        Text(errorMessage)
                            .font(.footnote)
                            .foregroundStyle(Color.appMuted)
                            .multilineTextAlignment(.center)
                        Button("Reintentar") {
                            Task { await viewModel.load() }
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(Color.appGreen)
                    }
                    .frame(maxWidth: .infinity, minHeight: 320)
                    .padding(24)
                    .appCard()
                    .padding(16)
                } else if let overview = viewModel.overview {
                    let dashboard = overview.dashboard
                    VStack(alignment: .leading, spacing: 20) {
                        DashboardHeader(userName: userName)

                        QuickActions(
                            newClient: { isShowingCreateClient = true },
                            newLoan: { isShowingCreateLoan = true },
                            registerPayment: openLoans
                        )

                        LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 12) {
                            MetricCard(
                                title: "Préstamos activos",
                                value: "\(dashboard.activeLoans)",
                                symbol: "briefcase.fill",
                                tint: .appGreen,
                                tintBackground: .appGreenSoft
                            )
                            MetricCard(
                                title: "Cobrado hoy",
                                value: dashboard.collectionsToday.formatted(.currency(code: "DOP")),
                                symbol: "dollarsign.circle.fill",
                                tint: .appGold,
                                tintBackground: .appGoldSoft
                            )
                            MetricCard(
                                title: "Por cobrar hoy",
                                value: dueToday(overview.upcomingPayments).formatted(.currency(code: "DOP")),
                                symbol: "calendar.badge.clock",
                                tint: .appBlue,
                                tintBackground: .appBlueSoft
                            )
                            MetricCard(
                                title: "Total vencido",
                                value: overdueTotal(overview.collectionPriorities).formatted(.currency(code: "DOP")),
                                symbol: "exclamationmark.triangle.fill",
                                tint: .appRust,
                                tintBackground: .appRustSoft
                            )
                        }

                        DailyIncomeCard(income: overview.dailyIncome)
                        AgingCard(priorities: overview.collectionPriorities)
                        CollectionPrioritiesCard(priorities: overview.collectionPriorities)

                        UpcomingPaymentsCard(
                            payments: Array(overview.upcomingPayments.prefix(3)),
                            openLoans: openLoans
                        )

                        PortfolioStatusCard(groups: overview.portfolio)
                    }
                    .padding(16)
                }
            }
            .background(Color.appBackground)
            .tint(.appGreen)
            .navigationTitle("Inicio")
            .appInlineNavigationTitle()
            .sheet(isPresented: $isShowingCreateClient) {
                CreateClientView { input in
                    await createClient(input)
                }
            }
            .sheet(isPresented: $isShowingCreateLoan) {
                CreateLoanView(
                    accessToken: accessToken,
                    clientsService: clientsService,
                    productsService: productsService
                ) { input in
                    await createLoan(input)
                }
            }
            .task {
                await viewModel.load()
            }
            .refreshable {
                await viewModel.load()
            }
        }
    }

    private func createClient(_ input: CreateClientInput) async -> Bool {
        do {
            _ = try await clientsService.create(accessToken: accessToken, input: input)
            await viewModel.load()
            return true
        } catch {
            return false
        }
    }

    private func createLoan(_ input: CreateLoanInput) async -> Bool {
        do {
            _ = try await loansService.create(accessToken: accessToken, input: input)
            await viewModel.load()
            return true
        } catch {
            return false
        }
    }

    private func dueToday(_ payments: [UpcomingPayment]) -> Double {
        let calendar = Calendar.current
        return payments.reduce(0) { total, payment in
            guard let date = ISO8601DateFormatter().date(from: payment.dueDate),
                  calendar.isDateInToday(date) else { return total }
            return total + payment.amount
        }
    }

    private func overdueTotal(_ priorities: [CollectionPriority]) -> Double {
        priorities.reduce(0) { $0 + $1.overdueAmount }
    }
}

private struct UpcomingPaymentsCard: View {
    let payments: [UpcomingPayment]
    let openLoans: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                VStack(alignment: .leading, spacing: 3) {
                    Text("Próximos cobros")
                        .font(.headline)
                        .foregroundStyle(Color.appText)
                    Text("Cuotas que requieren seguimiento")
                        .font(.caption)
                        .foregroundStyle(Color.appMuted)
                }
                Spacer()
                Button("Ver todos", action: openLoans)
                    .font(.caption.weight(.bold))
                    .foregroundStyle(Color.appGreen)
            }

            if payments.isEmpty {
                Label("No hay cobros próximos", systemImage: "checkmark.circle.fill")
                    .font(.subheadline)
                    .foregroundStyle(Color.appGreen)
                    .padding(.vertical, 8)
            } else {
                ForEach(payments) { payment in
                    HStack(spacing: 12) {
                        Image(systemName: "calendar")
                            .foregroundStyle(Color.appGreen)
                            .frame(width: 36, height: 36)
                            .background(Color.appGreenSoft)
                            .clipShape(Circle())

                        VStack(alignment: .leading, spacing: 3) {
                            Text(payment.clientName)
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(Color.appText)
                                .lineLimit(1)
                            Text(formattedDate(payment.dueDate))
                                .font(.caption)
                                .foregroundStyle(Color.appMuted)
                        }
                        Spacer()
                        Text(payment.amount, format: .currency(code: "DOP"))
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(Color.appText)
                            .lineLimit(1)
                            .minimumScaleFactor(0.75)
                    }
                    .padding(.vertical, 4)
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .appCard()
    }

    private func formattedDate(_ value: String) -> String {
        guard let date = ISO8601DateFormatter().date(from: value) else { return value }
        return date.formatted(date: .abbreviated, time: .omitted)
    }
}

private struct DashboardHeader: View {
    let userName: String

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Hola, \(userName)")
                .font(.title2.weight(.bold))
                .foregroundStyle(Color.appText)
            Text(Date.now.formatted(date: .complete, time: .omitted))
                .font(.subheadline)
                .foregroundStyle(Color.appMuted)
        }
    }
}

private struct QuickActions: View {
    let newClient: () -> Void
    let newLoan: () -> Void
    let registerPayment: () -> Void

    var body: some View {
        HStack(spacing: 12) {
            ActionButton(title: "Cliente", symbol: "person.badge.plus", action: newClient, isPrimary: false)
            ActionButton(title: "Préstamo", symbol: "plus", action: newLoan, isPrimary: true)
            ActionButton(title: "Pago", symbol: "creditcard", action: registerPayment, isPrimary: false)
        }
    }
}

private struct ActionButton: View {
    let title: String
    let symbol: String
    let action: () -> Void
    let isPrimary: Bool

    var body: some View {
        Button(action: action) {
            VStack(spacing: 8) {
                Image(systemName: symbol)
                    .font(.title3)
                Text(title)
                    .font(.caption.weight(.semibold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .frame(maxWidth: .infinity, minHeight: 72)
            .foregroundStyle(isPrimary ? Color.white : Color.appGreen)
            .background(isPrimary ? Color.appGreen : Color.appSurface)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .stroke(isPrimary ? Color.appGreen : Color.appBorder, lineWidth: 1)
            }
        }
        .buttonStyle(.plain)
    }
}

private struct MetricCard: View {
    let title: String
    let value: String
    let symbol: String
    let tint: Color
    let tintBackground: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Image(systemName: symbol)
                    .font(.headline)
                    .foregroundStyle(tint)
                    .frame(width: 38, height: 38)
                    .background(tintBackground)
                    .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                Spacer()
            }

            Text(value)
                .font(.title3.weight(.bold))
                .foregroundStyle(Color.appText)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            Text(title)
                .font(.caption.weight(.semibold))
                .foregroundStyle(Color.appMuted)
                .lineLimit(2)
        }
        .padding(14)
        .frame(maxWidth: .infinity, minHeight: 108, alignment: .leading)
        .appCard()
    }
}

private struct DailyIncomeCard: View {
    let income: [DailyIncome]

    private var recent: [DailyIncome] { Array(income.suffix(14)) }
    private var total: Double { income.reduce(0) { $0 + $1.capital + $1.interest + $1.lateFee } }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            DashboardSectionHeader(
                title: "Ingresos diarios",
                subtitle: "Capital, interés y mora · últimos 30 días",
                value: total.formatted(.currency(code: "DOP"))
            )

            if recent.isEmpty {
                Text("Aún no hay ingresos registrados.")
                    .font(.subheadline)
                    .foregroundStyle(Color.appMuted)
                    .frame(maxWidth: .infinity, minHeight: 120)
            } else {
                Chart(recent) { item in
                    AreaMark(
                        x: .value("Día", item.label),
                        y: .value("Total", item.capital + item.interest + item.lateFee)
                    )
                    .foregroundStyle(Color.appGreen.opacity(0.12))

                    LineMark(
                        x: .value("Día", item.label),
                        y: .value("Total", item.capital + item.interest + item.lateFee)
                    )
                    .foregroundStyle(Color.appGreen)
                    .lineStyle(StrokeStyle(lineWidth: 2.5, lineCap: .round, lineJoin: .round))
                }
                .chartXAxis(.hidden)
                .chartYAxis {
                    AxisMarks(position: .leading, values: .automatic(desiredCount: 3)) {
                        AxisGridLine()
                            .foregroundStyle(Color.appBorder)
                        AxisValueLabel()
                            .foregroundStyle(Color.appMuted)
                    }
                }
                .frame(height: 150)
            }
        }
        .padding(16)
        .appCard()
    }
}

private struct AgingCard: View {
    let priorities: [CollectionPriority]

    private var buckets: [(String, Double, Int)] {
        let ranges = [("1–30", 1, 30), ("31–60", 31, 60), ("61–90", 61, 90), ("90+", 91, Int.max)]
        return ranges.map { label, minimum, maximum in
            let matches = priorities.filter { (minimum...maximum).contains($0.daysOverdue) }
            return (label, matches.reduce(0) { $0 + $1.overdueAmount }, matches.count)
        }
    }

    private var maximum: Double { max(buckets.map(\.1).max() ?? 0, 1) }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            DashboardSectionHeader(title: "Mora por antigüedad", subtitle: "Monto vencido por días de atraso")

            ForEach(buckets, id: \.0) { bucket in
                VStack(alignment: .leading, spacing: 7) {
                    HStack {
                        Text(bucket.0 + " días")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(Color.appMuted)
                        Spacer()
                        Text(bucket.1, format: .currency(code: "DOP"))
                            .font(.caption.weight(.bold))
                            .foregroundStyle(Color.appText)
                    }
                    GeometryReader { proxy in
                        ZStack(alignment: .leading) {
                            Capsule().fill(Color.appRustSoft)
                            Capsule()
                                .fill(Color.appRust)
                                .frame(width: proxy.size.width * (bucket.1 / maximum))
                        }
                    }
                    .frame(height: 8)
                }
            }
        }
        .padding(16)
        .appCard()
    }
}

private struct CollectionPrioritiesCard: View {
    let priorities: [CollectionPriority]

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            DashboardSectionHeader(
                title: "Cobros prioritarios",
                subtitle: "Casos ordenados por urgencia",
                value: "\(priorities.count)"
            )

            if priorities.isEmpty {
                Label("No hay préstamos vencidos", systemImage: "checkmark.circle.fill")
                    .font(.subheadline)
                    .foregroundStyle(Color.appGreen)
                    .frame(maxWidth: .infinity, minHeight: 72)
            } else {
                ForEach(Array(priorities.prefix(4))) { item in
                    HStack(alignment: .top, spacing: 12) {
                        Circle()
                            .fill(priorityColor(item.level))
                            .frame(width: 10, height: 10)
                            .padding(.top, 5)
                        VStack(alignment: .leading, spacing: 4) {
                            HStack {
                                Text(item.clientName)
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(Color.appText)
                                    .lineLimit(1)
                                Spacer()
                                Text(item.overdueAmount, format: .currency(code: "DOP"))
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(Color.appRust)
                            }
                            Text("Préstamo #\(item.loanNumber) · \(item.daysOverdue) días")
                                .font(.caption)
                                .foregroundStyle(Color.appMuted)
                            Text(item.suggestedAction)
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(Color.appGreen)
                                .lineLimit(2)
                        }
                    }
                    .padding(.vertical, 4)
                }
            }
        }
        .padding(16)
        .appCard()
    }

    private func priorityColor(_ level: String) -> Color {
        switch level {
        case "URGENT": return .appRust
        case "HIGH": return .appGold
        default: return .appBlue
        }
    }
}

private struct PortfolioStatusCard: View {
    let groups: [PortfolioGroup]

    private let labels = [
        "CURRENT": "Al día",
        "PENDING": "Pendientes",
        "LATE": "Atrasados",
        "EXPIRED": "Vencidos",
        "PAID": "Pagados",
        "WRITTEN_OFF": "Castigados",
    ]

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            DashboardSectionHeader(
                title: "Estado de cartera",
                subtitle: "Distribución de préstamos",
                value: "\(groups.reduce(0) { $0 + $1.count })"
            )

            ForEach(groups) { group in
                HStack(spacing: 10) {
                    Circle()
                        .fill(statusColor(group.status))
                        .frame(width: 10, height: 10)
                    Text(labels[group.status] ?? group.status)
                        .font(.subheadline)
                        .foregroundStyle(Color.appText)
                    Spacer()
                    Text("\(group.count)")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(Color.appText)
                }
            }
        }
        .padding(16)
        .appCard()
    }

    private func statusColor(_ status: String) -> Color {
        switch status {
        case "CURRENT", "PAID": return .appGreen
        case "PENDING": return .appGold
        case "LATE", "EXPIRED": return .appRust
        default: return .appMuted
        }
    }
}

private struct DashboardSectionHeader: View {
    let title: String
    let subtitle: String
    var value: String? = nil

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                Text(title)
                    .font(.headline)
                    .foregroundStyle(Color.appText)
                Text(subtitle)
                    .font(.caption)
                    .foregroundStyle(Color.appMuted)
            }
            Spacer()
            if let value {
                Text(value)
                    .font(.caption.weight(.bold))
                    .foregroundStyle(Color.appGreen)
                    .multilineTextAlignment(.trailing)
            }
        }
    }
}
