import SwiftUI

// MARK: - Inicio (Admin Full / Collector Streamlined Mi Ruta)

struct IwmHomeView: View {
    @ObservedObject var api: IwmApiClient
    @ObservedObject var printer: IosPrinterManager
    let isCollector: Bool
    let onJumpToTab: (Int) -> Void

    @State private var bundle: DashboardHomeBundle?
    @State private var isLoading = true
    @State private var errorMessage: String?

    private var greeting: String {
        let hour = Calendar.current.component(.hour, from: Date())
        if hour < 12 { return "Buenos días" }
        if hour < 19 { return "Buenas tardes" }
        return "Buenas noches"
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                // Clean, calm header
                HStack(alignment: .center, spacing: 10) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("\(greeting), \(api.session.user?.firstName ?? "Usuario")")
                            .font(.title3.weight(.semibold))
                            .foregroundStyle(IwmPalette.textPrimary)
                            .lineLimit(1)
                        Text(isCollector ? "Mi ruta · \(IwmFormat.shortDate(IwmFormat.todayIso()))" : IwmFormat.shortDate(bundle?.date ?? IwmFormat.todayIso()))
                            .font(.caption)
                            .foregroundStyle(IwmPalette.textMuted)
                    }
                    Spacer()
                    NavigationLink {
                        IwmSettingsPrinterView(api: api, session: api.session, printer: printer, isCollector: isCollector)
                    } label: {
                        PolymetMedallion(
                            symbol: "printer",
                            background: IwmPalette.card,
                            tint: api.session.printerIdentifier != nil ? IwmPalette.actionPrimary : IwmPalette.textSecondary,
                            size: 38
                        )
                    }
                    .buttonStyle(.plain)

                    Button { Task { await load() } } label: {
                        PolymetMedallion(symbol: "arrow.clockwise", background: IwmPalette.card, tint: IwmPalette.textSecondary, size: 38)
                    }
                    .buttonStyle(.plain)
                }

                if isLoading && bundle == nil {
                    PolymetLoadingView("Cargando inicio...")
                } else if let errorMessage, bundle == nil {
                    PolymetErrorCard(message: errorMessage) { Task { await load() } }
                } else if let data = bundle {
                    let dash = data.overview.dashboard

                    // 1. Single clean Emerald Hero Card
                    if isCollector {
                        PolymetHeroCard(colors: [IwmPalette.emeraldHeroStart, IwmPalette.emeraldHeroEnd]) {
                            HStack {
                                Text("Cobrado hoy")
                                    .font(.caption.weight(.medium))
                                    .foregroundStyle(.white.opacity(0.88))
                                Spacer()
                                Button { onJumpToTab(1) } label: {
                                    Text("Cobranza")
                                        .font(.caption2.weight(.semibold))
                                        .foregroundStyle(.white)
                                        .padding(.horizontal, 10)
                                        .padding(.vertical, 4)
                                        .background(.white.opacity(0.2), in: Capsule())
                                }
                                .buttonStyle(.plain)
                            }
                            Text(IwmFormat.dop(dash.collectionsToday))
                                .font(.system(size: 30, weight: .bold, design: .rounded))
                                .monospacedDigit()
                                .foregroundStyle(.white)
                                .padding(.bottom, 6)
                            HStack(spacing: 0) {
                                CashHeroMetric(label: "Préstamos", value: "\(dash.activeLoans)")
                                CashHeroMetric(label: "En atraso", value: "\(dash.overdueLoans)")
                                CashHeroMetric(label: "Clientes", value: "\(dash.totalClients)")
                            }
                            .padding(.vertical, 8)
                            .background(.white.opacity(0.14), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                        }
                    } else {
                        let cashTotals = data.cash?.totals
                        if api.can("cash.view") {
                            NavigationLink {
                                IwmCashView(api: api, printer: printer)
                            } label: {
                                PolymetHeroCard(colors: [IwmPalette.emeraldHeroStart, IwmPalette.emeraldHeroEnd]) {
                                    HStack {
                                        Text("Saldo disponible en caja")
                                            .font(.caption.weight(.medium))
                                            .foregroundStyle(.white.opacity(0.88))
                                        Spacer()
                                        Text("Abrir caja")
                                            .font(.caption2.weight(.semibold))
                                            .foregroundStyle(.white)
                                            .padding(.horizontal, 10)
                                            .padding(.vertical, 4)
                                            .background(.white.opacity(0.2), in: Capsule())
                                    }
                                    Text(IwmFormat.dop(cashTotals?.availableBalance ?? 0))
                                        .font(.system(size: 30, weight: .bold, design: .rounded))
                                        .monospacedDigit()
                                        .foregroundStyle(.white)
                                        .padding(.bottom, 6)
                                    HStack(spacing: 0) {
                                        CashHeroMetric(label: "Apertura", value: IwmFormat.dop(cashTotals?.openingBalance ?? 0, decimals: 0))
                                        CashHeroMetric(label: "Entradas", value: IwmFormat.dop(cashTotals?.income ?? 0, decimals: 0))
                                        CashHeroMetric(label: "Salidas", value: IwmFormat.dop(cashTotals?.expense ?? 0, decimals: 0))
                                    }
                                    .padding(.vertical, 8)
                                    .background(.white.opacity(0.14), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                                }
                            }
                            .buttonStyle(.plain)
                        } else {
                            PolymetHeroCard(colors: [IwmPalette.emeraldHeroStart, IwmPalette.emeraldHeroEnd]) {
                                Text("Cobrado hoy")
                                    .font(.caption.weight(.medium))
                                    .foregroundStyle(.white.opacity(0.88))
                                Text(IwmFormat.dop(dash.collectionsToday))
                                    .font(.system(size: 30, weight: .bold, design: .rounded))
                                    .monospacedDigit()
                                    .foregroundStyle(.white)
                                    .padding(.bottom, 6)
                                HStack(spacing: 0) {
                                    CashHeroMetric(label: "Préstamos", value: "\(dash.activeLoans)")
                                    CashHeroMetric(label: "En atraso", value: "\(dash.overdueLoans)")
                                    CashHeroMetric(label: "Clientes", value: "\(dash.totalClients)")
                                }
                                .padding(.vertical, 8)
                                .background(.white.opacity(0.14), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                            }
                        }

                        // 2. Clean circular quick actions directly on canvas (no extra boxes)
                        HStack(spacing: 0) {
                            if api.can("cash.view") {
                                NavigationLink {
                                    IwmCashView(api: api, printer: printer)
                                } label: {
                                    HomeActionCircle(title: "Caja", symbol: "wallet.bifold.fill", bg: IwmPalette.infoBg, tint: IwmPalette.infoInk)
                                }
                                .buttonStyle(.plain)
                            }
                            if api.can("payroll.view") {
                                Button { onJumpToTab(3) } label: {
                                    HomeActionCircle(title: "Nómina", symbol: "creditcard.fill", bg: IwmPalette.primarySoft, tint: IwmPalette.brandInk)
                                }
                                .buttonStyle(.plain)
                            }
                            if api.can("collections.view") {
                                NavigationLink {
                                    IwmCollectionsView(api: api, printer: printer, isCollector: false)
                                } label: {
                                    HomeActionCircle(title: "Cobranza", symbol: "exclamationmark.triangle.fill", bg: IwmPalette.warningBg, tint: IwmPalette.warningInk)
                                }
                                .buttonStyle(.plain)
                            }
                            if api.can("requests.view") {
                                NavigationLink {
                                    IwmRequestsView(api: api, isCollector: false)
                                } label: {
                                    HomeActionCircle(title: "Solicitudes", symbol: "tray.full.fill", bg: IwmPalette.violetBg, tint: IwmPalette.violetInk)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }

                    // 3. Single Unified Overview Sheet (clean 2x2 hairline grid — no scattered cards)
                    PolymetCard(padding: 0, cornerRadius: 22) {
                        if isCollector {
                            HStack(spacing: 0) {
                                HomeMetricCell(
                                    label: "Mi cartera",
                                    value: IwmFormat.dop(dash.portfolioBalance, decimals: 0),
                                    sub: "\(dash.activeLoans) préstamos",
                                    tint: IwmPalette.brandInk
                                )
                                Rectangle().fill(IwmPalette.borderSoft.opacity(0.75)).frame(width: 1)
                                HomeMetricCell(
                                    label: "En atraso",
                                    value: "\(dash.overdueLoans)",
                                    sub: "\(dash.totalClients) clientes",
                                    tint: dash.overdueLoans > 0 ? IwmPalette.dangerInk : IwmPalette.successInk
                                )
                            }
                        } else {
                            VStack(spacing: 0) {
                                HStack(spacing: 0) {
                                    HomeMetricCell(
                                        label: "Cartera activa",
                                        value: IwmFormat.dop(dash.portfolioBalance, decimals: 0),
                                        sub: "\(dash.activeLoans) préstamos",
                                        tint: IwmPalette.brandInk
                                    )
                                    Rectangle().fill(IwmPalette.borderSoft.opacity(0.75)).frame(width: 1)
                                    HomeMetricCell(
                                        label: "Cobrado hoy",
                                        value: IwmFormat.dop(dash.collectionsToday, decimals: 0),
                                        sub: "\(dash.totalClients) clientes",
                                        tint: IwmPalette.infoInk
                                    )
                                }
                                Divider().overlay(IwmPalette.borderSoft.opacity(0.75))
                                HStack(spacing: 0) {
                                    HomeMetricCell(
                                        label: "En atraso",
                                        value: "\(dash.overdueLoans)",
                                        sub: "\(data.collectionCount.overdueTotalCount) alertas",
                                        tint: dash.overdueLoans > 0 ? IwmPalette.dangerInk : IwmPalette.successInk
                                    )
                                    Rectangle().fill(IwmPalette.borderSoft.opacity(0.75)).frame(width: 1)
                                    HomeMetricCell(
                                        label: "Solicitudes",
                                        value: "\(data.requestsCount)",
                                        sub: "Pendientes",
                                        tint: IwmPalette.violetInk
                                    )
                                }
                            }
                        }
                    }

                    // 4. Clean compact Investors row (white card, does not compete with Emerald Hero)
                    if !isCollector, api.can("investors.view"), api.can("dashboard.viewInvestorsWidget"), let inv = data.investorsSummary {
                        NavigationLink {
                            IwmInvestorsView(api: api)
                        } label: {
                            PolymetCard(padding: 15, cornerRadius: 20) {
                                HStack(spacing: 12) {
                                    PolymetMedallion(symbol: "building.columns.fill", background: IwmPalette.violetBg, tint: IwmPalette.violetInk, size: 40)
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text("Inversionistas · \(inv.activeCount)")
                                            .font(.caption.weight(.medium))
                                            .foregroundStyle(IwmPalette.textMuted)
                                        Text(IwmFormat.dop(inv.totalCapital, decimals: 0))
                                            .font(.headline.weight(.semibold))
                                            .monospacedDigit()
                                            .foregroundStyle(IwmPalette.textPrimary)
                                        Text(inv.pendingCount > 0
                                             ? "\(inv.pendingCount) pendientes · \(IwmFormat.dop(inv.pendingAmount, decimals: 0))"
                                             : "Mensual · \(IwmFormat.dop(inv.monthlyObligation, decimals: 0))")
                                            .font(.caption2)
                                            .foregroundStyle(inv.pendingCount > 0 ? IwmPalette.warningInk : IwmPalette.textMuted)
                                    }
                                    Spacer()
                                    Image(systemName: "chevron.right")
                                        .font(.caption.weight(.semibold))
                                        .foregroundStyle(IwmPalette.textMuted.opacity(0.7))
                                }
                            }
                        }
                        .buttonStyle(.plain)
                    }

                    // 5. Priority Collections (calm typography)
                    if !data.overview.collectionPriorities.isEmpty {
                        VStack(alignment: .leading, spacing: 8) {
                            HStack {
                                Text(isCollector ? "Mi ruta prioritaria" : "Cobros prioritarios")
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(IwmPalette.textSecondary)
                                Spacer()
                                if isCollector {
                                    Button("Ver todos") { onJumpToTab(1) }
                                        .font(.caption.weight(.semibold))
                                        .foregroundStyle(IwmPalette.brandInk)
                                } else {
                                    NavigationLink("Ver todos") {
                                        IwmCollectionsView(api: api, printer: printer, isCollector: false)
                                    }
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(IwmPalette.brandInk)
                                }
                            }
                            .padding(.horizontal, 2)

                            PolymetCard(padding: 0, cornerRadius: 20) {
                                let items = Array(data.overview.collectionPriorities.prefix(5))
                                ForEach(Array(items.enumerated()), id: \.element.id) { idx, item in
                                    if idx > 0 { Divider().overlay(IwmPalette.borderSoft.opacity(0.7)).padding(.leading, 16) }
                                    HStack(spacing: 10) {
                                        NavigationLink {
                                            IwmLoanDetailView(api: api, printer: printer, loanId: item.loanId)
                                        } label: {
                                            HStack(spacing: 10) {
                                                VStack(alignment: .leading, spacing: 4) {
                                                    HStack(spacing: 6) {
                                                        Text(item.clientName)
                                                            .font(.subheadline.weight(.medium))
                                                            .foregroundStyle(IwmPalette.textPrimary)
                                                            .lineLimit(1)
                                                        Text("#\(item.loanNumber)")
                                                            .font(.caption2.weight(.medium).monospaced())
                                                            .foregroundStyle(IwmPalette.textMuted)
                                                    }
                                                    PolymetStatusPill(
                                                        "\(item.daysOverdue)d atraso",
                                                        background: item.level == "URGENT" ? IwmPalette.dangerBg : IwmPalette.warningBg,
                                                        foreground: item.level == "URGENT" ? IwmPalette.dangerInk : IwmPalette.warningInk
                                                    )
                                                }
                                                Spacer(minLength: 6)
                                                Text(IwmFormat.dop(item.overdueAmount, decimals: 0))
                                                    .font(.subheadline.weight(.semibold))
                                                    .monospacedDigit()
                                                    .foregroundStyle(IwmPalette.textPrimary)
                                            }
                                            .frame(maxWidth: .infinity, alignment: .leading)
                                        }
                                        .buttonStyle(.plain)

                                        if let phone = item.phone, !phone.isEmpty {
                                            Button { IwmIntents.call(phone) } label: {
                                                PolymetMedallion(symbol: "phone.fill", background: IwmPalette.infoBg, tint: IwmPalette.infoInk, size: 32)
                                            }
                                            .buttonStyle(.plain)
                                        }
                                    }
                                    .padding(.horizontal, 14)
                                    .padding(.vertical, 11)
                                }
                            }
                        }
                    }

                    // 6. Upcoming Payments
                    if !data.overview.upcomingPayments.isEmpty {
                        VStack(alignment: .leading, spacing: 8) {
                            Text("Próximos cobros")
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(IwmPalette.textSecondary)
                                .padding(.horizontal, 2)

                            PolymetCard(padding: 0, cornerRadius: 20) {
                                let items = Array(data.overview.upcomingPayments.prefix(5))
                                ForEach(Array(items.enumerated()), id: \.element.id) { idx, up in
                                    if idx > 0 { Divider().overlay(IwmPalette.borderSoft.opacity(0.7)).padding(.leading, 56) }
                                    NavigationLink {
                                        IwmLoanDetailView(api: api, printer: printer, loanId: up.loanId)
                                    } label: {
                                        HStack(spacing: 12) {
                                            PolymetMedallion(symbol: "calendar", background: IwmPalette.primarySoft, tint: IwmPalette.brandInk, size: 32)
                                            VStack(alignment: .leading, spacing: 2) {
                                                Text(up.clientName)
                                                    .font(.subheadline.weight(.medium))
                                                    .foregroundStyle(IwmPalette.textPrimary)
                                                    .lineLimit(1)
                                                Text(IwmFormat.shortDate(up.dueDate))
                                                    .font(.caption)
                                                    .foregroundStyle(IwmPalette.textMuted)
                                            }
                                            Spacer()
                                            Text(IwmFormat.dop(up.amount, decimals: 0))
                                                .font(.subheadline.weight(.semibold))
                                                .monospacedDigit()
                                                .foregroundStyle(IwmPalette.textPrimary)
                                        }
                                        .padding(.horizontal, 14)
                                        .padding(.vertical, 11)
                                    }
                                    .buttonStyle(.plain)
                                }
                            }
                        }
                    }
                }
            }
            .padding(16)
        }
        .background(IwmPalette.canvas.ignoresSafeArea())
        .iwmInlineTitle()
        .task { await load() }
        .refreshable { await load() }
        .onChange(of: api.syncRevision) { _, _ in
            Task { await load(silent: true) }
        }
    }

    private func load(silent: Bool = false) async {
        let today = IwmFormat.todayIso()
        if !silent {
            if bundle == nil, let cached = api.cachedHome[today] {
                bundle = cached
                isLoading = false
            } else if bundle == nil {
                isLoading = true
            }
            errorMessage = nil
        }
        do {
            bundle = try await api.getDashboardHome(date: today)
        } catch {
            if !silent && bundle == nil { errorMessage = error.localizedDescription }
        }
        isLoading = false
    }
}

private struct HomeActionCircle: View {
    let title: String
    let symbol: String
    let bg: Color
    let tint: Color

    var body: some View {
        VStack(spacing: 6) {
            PolymetMedallion(symbol: symbol, background: bg, tint: tint, size: 46)
            Text(title)
                .font(.caption2.weight(.medium))
                .foregroundStyle(IwmPalette.textSecondary)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity)
    }
}

private struct HomeMetricCell: View {
    let label: String
    let value: String
    let sub: String
    let tint: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 6) {
                Circle().fill(tint).frame(width: 6, height: 6)
                Text(label)
                    .font(.caption)
                    .foregroundStyle(IwmPalette.textMuted)
                    .lineLimit(1)
            }
            Text(value)
                .font(.headline.weight(.semibold))
                .monospacedDigit()
                .foregroundStyle(IwmPalette.textPrimary)
                .lineLimit(1)
                .minimumScaleFactor(0.82)
            Text(sub)
                .font(.caption2)
                .foregroundStyle(IwmPalette.textMuted)
                .lineLimit(1)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: - Caja (Daily Cash Ledger + Thermal/AirPrint Cuadre)

struct IwmCashView: View {
    @ObservedObject var api: IwmApiClient
    @ObservedObject var printer: IosPrinterManager

    @State private var selectedDate = Date()
    @State private var ledger: CashLedgerDay?
    @State private var isLoading = true
    @State private var errorMessage: String?
    @State private var filterType = "ALL"
    @State private var showingNewType: String?
    @State private var showingDatePicker = false
    @State private var editingMovement: CashLedgerMovement?
    @State private var deletingMovement: CashLedgerMovement?
    @State private var isDeleting = false
    @State private var actionFeedback: String?
    @State private var actionError: String?
    @State private var printStatus: String?

    private var isoDate: String { IwmFormat.isoDate(selectedDate) }

    var body: some View {
        let orderedMovements = sortedChronologically(ledger?.movements ?? [])
        let externalCount = orderedMovements.filter { !$0.affectsBalance }.count
        let filtered = orderedMovements.filter { m in
            switch filterType {
            case "IN": return m.type == "IN" && m.affectsBalance
            case "OUT": return m.type == "OUT" && m.affectsBalance
            case "EXTERNAL": return !m.affectsBalance
            default: return true
            }
        }
        let canEditCash = api.can("cash.createMovement")
        let canDeleteCash = api.can("cash.deleteMovement")

        List {
            // Top summary & controls (scrollable together with the ledger)
            Section {
                VStack(alignment: .leading, spacing: 12) {
                    // Date Navigator with direct Calendar DatePicker trigger
                    PolymetCard(padding: 8, cornerRadius: 18) {
                        HStack(spacing: 8) {
                            Button { shiftDay(-1) } label: {
                                PolymetMedallion(symbol: "chevron.left", background: IwmPalette.surfaceSubtle, tint: IwmPalette.textPrimary, size: 36)
                            }
                            .buttonStyle(.plain)

                            Button {
                                showingDatePicker = true
                            } label: {
                                HStack(spacing: 6) {
                                    Image(systemName: "calendar")
                                        .font(.caption.weight(.bold))
                                        .foregroundStyle(IwmPalette.brandInk)
                                    Text(IwmFormat.shortDate(isoDate))
                                        .font(.subheadline.weight(.bold))
                                        .foregroundStyle(IwmPalette.textPrimary)
                                    Image(systemName: "chevron.down")
                                        .font(.system(size: 10, weight: .bold))
                                        .foregroundStyle(IwmPalette.textMuted)
                                }
                                .frame(maxWidth: .infinity)
                                .frame(height: 36)
                                .background(IwmPalette.surfaceSubtle, in: Capsule())
                            }
                            .buttonStyle(.plain)

                            Button { shiftDay(1) } label: {
                                PolymetMedallion(symbol: "chevron.right", background: IwmPalette.surfaceSubtle, tint: IwmPalette.textPrimary, size: 36)
                            }
                            .buttonStyle(.plain)
                        }
                    }

                    if let printStatus {
                        Text(printStatus)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(IwmPalette.brandInk)
                            .padding(.horizontal, 12)
                            .padding(.vertical, 8)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(IwmPalette.primarySoft, in: RoundedRectangle(cornerRadius: 12))
                    }

                    if let actionFeedback {
                        HStack(spacing: 8) {
                            Image(systemName: "checkmark.circle.fill")
                                .foregroundStyle(IwmPalette.successInk)
                            Text(actionFeedback)
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(IwmPalette.successInk)
                            Spacer()
                            Button { self.actionFeedback = nil } label: {
                                Image(systemName: "xmark")
                                    .font(.caption2.weight(.bold))
                                    .foregroundStyle(IwmPalette.successInk)
                            }
                            .buttonStyle(.plain)
                        }
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        .background(IwmPalette.successBg, in: RoundedRectangle(cornerRadius: 12))
                    }

                    if let actionError {
                        HStack(spacing: 8) {
                            Image(systemName: "exclamationmark.triangle.fill")
                                .foregroundStyle(IwmPalette.dangerInk)
                            Text(actionError)
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(IwmPalette.dangerInk)
                            Spacer()
                            Button { self.actionError = nil } label: {
                                Image(systemName: "xmark")
                                    .font(.caption2.weight(.bold))
                                    .foregroundStyle(IwmPalette.dangerInk)
                            }
                            .buttonStyle(.plain)
                        }
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        .background(IwmPalette.dangerBg, in: RoundedRectangle(cornerRadius: 12))
                    }

                    if isLoading && ledger == nil {
                        PolymetLoadingView("Cargando caja...")
                    } else if let errorMessage, ledger == nil {
                        PolymetErrorCard(message: errorMessage) { Task { await load() } }
                    } else if let day = ledger {
                        PolymetHeroCard(colors: [IwmPalette.emeraldHeroStart, IwmPalette.emeraldHeroEnd]) {
                            Text("Saldo disponible")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(.white.opacity(0.9))
                            Text(IwmFormat.dop(day.totals.availableBalance))
                                .font(.system(size: 30, weight: .heavy, design: .rounded))
                                .monospacedDigit()
                                .foregroundStyle(.white)
                                .padding(.bottom, 6)
                            HStack(spacing: 0) {
                                CashHeroMetric(label: "Apertura", value: IwmFormat.dop(day.totals.openingBalance, decimals: 0))
                                CashHeroMetric(label: "Entradas", value: IwmFormat.dop(day.totals.income, decimals: 0))
                                CashHeroMetric(label: "Salidas", value: IwmFormat.dop(day.totals.expense, decimals: 0))
                            }
                            .padding(.vertical, 8)
                            .background(.white.opacity(0.14), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                        }

                        if api.can("cash.createMovement") {
                            HStack(spacing: 10) {
                                PolymetPrimaryButton("+ Entrada", symbol: "arrow.down.left", background: IwmPalette.actionPrimary) {
                                    showingNewType = "IN"
                                }
                                PolymetPrimaryButton("− Salida", symbol: "arrow.up.right", background: IwmPalette.dangerSolid) {
                                    showingNewType = "OUT"
                                }
                            }
                        }

                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                PolymetFilterChip("Todos (\(orderedMovements.count))", selected: filterType == "ALL") { filterType = "ALL" }
                                PolymetFilterChip("Entradas", selected: filterType == "IN") { filterType = "IN" }
                                PolymetFilterChip("Salidas", selected: filterType == "OUT") { filterType = "OUT" }
                                if externalCount > 0 {
                                    PolymetFilterChip("Externos (\(externalCount))", selected: filterType == "EXTERNAL") { filterType = "EXTERNAL" }
                                }
                            }
                        }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.top, 12)
                .padding(.bottom, 10)
                .listRowInsets(EdgeInsets())
                .listRowBackground(Color.clear)
                .listRowSeparator(.hidden)
            }

            // Clean flat native iOS list of movements with fluid swipe-left actions
            if ledger != nil {
                if filtered.isEmpty {
                    PolymetEmptyCard(symbol: "tray", title: "Sin movimientos", subtitle: "No hay movimientos en esta fecha.")
                        .padding(.horizontal, 16)
                        .padding(.vertical, 8)
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                        .listRowSeparator(.hidden)
                } else {
                    Section {
                        ForEach(filtered) { m in
                            let rowEditable = canEditCash && isCashMovementEditable(m.sourceType)
                            CashListRow(movement: m)
                                .listRowInsets(EdgeInsets(top: 0, leading: 0, bottom: 0, trailing: 0))
                                .listRowBackground(IwmPalette.card)
                                .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                                    if canDeleteCash {
                                        Button(role: .destructive) {
                                            deletingMovement = m
                                        } label: {
                                            Label("Eliminar", systemImage: "trash.fill")
                                        }
                                        .tint(IwmPalette.dangerSolid)
                                    }
                                    if rowEditable {
                                        Button {
                                            editingMovement = m
                                        } label: {
                                            Label("Editar", systemImage: "pencil")
                                        }
                                        .tint(IwmPalette.infoInk)
                                    }
                                }
                        }
                    }
                }
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(IwmPalette.canvas.ignoresSafeArea())
        .navigationTitle("Caja")
        .iwmInlineTitle()
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button { printCuadre() } label: {
                    Image(systemName: "printer.fill")
                }
            }
        }
        .sheet(isPresented: $showingDatePicker) {
            CashDatePickerSheet(selectedDate: $selectedDate) {
                showingDatePicker = false
                Task { await load() }
            }
        }
        .sheet(isPresented: Binding(get: { showingNewType != nil }, set: { if !$0 { showingNewType = nil } })) {
            if let type = showingNewType {
                NewCashMovementSheet(api: api, type: type, date: isoDate) {
                    showingNewType = nil
                    actionError = nil
                    actionFeedback = type == "IN" ? "Entrada registrada." : "Salida registrada."
                    Task { await load(forceFresh: true) }
                }
            }
        }
        .sheet(item: $editingMovement) { target in
            EditCashMovementSheet(api: api, movement: target) {
                editingMovement = nil
                actionError = nil
                actionFeedback = "Movimiento actualizado."
                Task { await load(forceFresh: true) }
            }
        }
        .confirmationDialog(
            "¿Eliminar movimiento de Caja?",
            isPresented: Binding(get: { deletingMovement != nil }, set: { if !$0 { deletingMovement = nil } }),
            titleVisibility: .visible
        ) {
            if let target = deletingMovement {
                Button("Eliminar", role: .destructive) {
                    Task { await confirmDelete(target) }
                }
            }
            Button("Cancelar", role: .cancel) { deletingMovement = nil }
        } message: {
            if let target = deletingMovement {
                Text(target.sourceType.uppercased() == "MANUAL"
                     ? "Se eliminará «\(target.person)» por \(IwmFormat.dop(target.amount))."
                     : "Se excluirá «\(target.person)» por \(IwmFormat.dop(target.amount)) del cuadre de Caja.")
            }
        }
        .task { await load() }
        .refreshable { await load(forceFresh: true) }
        .onChange(of: api.syncRevision) { _, _ in
            Task { await load(forceFresh: true, silent: true) }
        }
    }

    private func shiftDay(_ delta: Int) {
        if let next = Calendar.current.date(byAdding: .day, value: delta, to: selectedDate) {
            selectedDate = next
            Task { await load() }
        }
    }

    @MainActor
    private func confirmDelete(_ target: CashLedgerMovement) async {
        guard !isDeleting else { return }
        isDeleting = true
        actionError = nil
        actionFeedback = nil
        do {
            try await api.deleteCashMovement(id: target.id, sourceType: target.sourceType)
            deletingMovement = nil
            actionFeedback = "Movimiento eliminado."
            await load(forceFresh: true)
        } catch {
            deletingMovement = nil
            actionError = error.localizedDescription
        }
        isDeleting = false
    }

    private func sortedChronologically(_ movements: [CashLedgerMovement]) -> [CashLedgerMovement] {
        let isoFrac = ISO8601DateFormatter()
        isoFrac.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let isoBasic = ISO8601DateFormatter()
        isoBasic.formatOptions = [.withInternetDateTime]

        func parseTime(_ raw: String) -> TimeInterval {
            if let d = isoFrac.date(from: raw) ?? isoBasic.date(from: raw) {
                return d.timeIntervalSince1970
            }
            return 0
        }

        return movements.sorted { a, b in
            let ta = parseTime(a.movementDate)
            let tb = parseTime(b.movementDate)
            if ta != tb { return ta < tb }
            return a.id < b.id
        }
    }

    private func load(forceFresh: Bool = false, silent: Bool = false) async {
        let targetDate = isoDate
        if !silent {
            if !forceFresh, let cached = api.cachedCash[targetDate] {
                ledger = cached
                isLoading = false
            } else if ledger == nil {
                isLoading = true
            }
            errorMessage = nil
        }
        do {
            ledger = try await api.getCashLedger(date: targetDate)
        } catch {
            if !silent && ledger == nil { errorMessage = error.localizedDescription }
        }
        isLoading = false
    }

    private func printCuadre() {
        guard let day = ledger else { return }
        let companyName = api.cachedSettings?.companyName ?? "Inversiones Willians Marte"
        let html = IosReceiptHtmlBuilder.cashCuadre(
            companyName: companyName,
            date: day.date,
            opening: day.totals.openingBalance,
            income: day.totals.income,
            expense: day.totals.expense,
            available: day.totals.availableBalance,
            movementsCount: day.movements.count
        )
        switch api.session.printMode {
        case .officePc:
            printStatus = "Enviando cuadre a PC de oficina…"
            Task {
                do {
                    printStatus = try await api.sendToOfficePrinterAndConfirm(
                        title: "Cuadre de Caja \(IwmFormat.shortDate(day.date))",
                        kind: "RECEIPT_THERMAL",
                        html: html
                    )
                } catch {
                    printStatus = error.localizedDescription
                }
            }

        case .bluetooth:
            if let printerId = api.session.printerIdentifier, !printerId.isEmpty {
                let payload = IosEscPosFormatter.cashSummaryEscPos(
                    companyName: companyName,
                    day: day,
                    widthChars: api.session.printerWidthChars
                )
                Task {
                    do {
                        try await printer.printEscPos(targetId: printerId, data: payload)
                        printStatus = "Cuadre enviado a la impresora Bluetooth."
                    } catch {
                        printStatus = error.localizedDescription
                    }
                }
            } else {
                printer.printAirPrintHtml(title: "Cuadre de Caja", html: html)
            }

        case .airprint:
            printer.printAirPrintHtml(title: "Cuadre de Caja", html: html)
        }
    }
}

private struct CashListRow: View {
    let movement: CashLedgerMovement

    var body: some View {
        HStack(spacing: 12) {
            Rectangle()
                .fill((movement.type == "IN" ? IwmPalette.actionPrimary : IwmPalette.dangerSolid).opacity(movement.affectsBalance ? 1.0 : 0.60))
                .frame(width: 4)
                .frame(maxHeight: .infinity)

            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) {
                    Text(movement.person)
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(IwmPalette.textPrimary)
                        .lineLimit(1)
                    if !movement.affectsBalance {
                        PolymetStatusPill("Externo", background: IwmPalette.warningBg, foreground: IwmPalette.warningInk)
                    }
                }
                Text(movement.description.isEmpty ? movement.category : movement.description)
                    .font(.caption)
                    .foregroundStyle(IwmPalette.textMuted)
                    .lineLimit(1)
            }
            .padding(.vertical, 12)

            Spacer(minLength: 8)

            Text("\(movement.type == "IN" ? "+" : "−")\(IwmFormat.dop(movement.amount))")
                .font(.subheadline.weight(.heavy))
                .monospacedDigit()
                .foregroundStyle(
                    !movement.affectsBalance
                        ? IwmPalette.textMuted
                        : (movement.type == "IN" ? IwmPalette.successInk : IwmPalette.dangerInk)
                )
                .padding(.trailing, 16)
        }
        .contentShape(Rectangle())
    }
}

private struct CashDatePickerSheet: View {
    @Binding var selectedDate: Date
    let onApply: () -> Void
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    HStack(spacing: 8) {
                        PolymetFilterChip("Hoy", selected: Calendar.current.isDateInToday(selectedDate)) {
                            selectedDate = Date()
                            onApply()
                        }
                        PolymetFilterChip("Ayer", selected: Calendar.current.isDateInYesterday(selectedDate)) {
                            if let d = Calendar.current.date(byAdding: .day, value: -1, to: Date()) {
                                selectedDate = d
                                onApply()
                            }
                        }
                        PolymetFilterChip("Hace 7 días", selected: false) {
                            if let d = Calendar.current.date(byAdding: .day, value: -7, to: Date()) {
                                selectedDate = d
                                onApply()
                            }
                        }
                    }

                    PolymetCard(padding: 12, cornerRadius: 20) {
                        DatePicker(
                            "Fecha",
                            selection: $selectedDate,
                            displayedComponents: .date
                        )
#if os(iOS)
                        .datePickerStyle(.graphical)
#endif
                        .tint(IwmPalette.actionPrimary)
                        .environment(\.locale, Locale(identifier: "es_DO"))
                    }

                    PolymetPrimaryButton("Ver fecha", symbol: "calendar", height: 46) {
                        onApply()
                    }
                }
                .padding(16)
            }
            .background(IwmPalette.canvas.ignoresSafeArea())
            .navigationTitle("Seleccionar fecha")
            .iwmInlineTitle()
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { dismiss() }
                }
            }
        }
    }
}

private struct EditCashMovementSheet: View {
    @ObservedObject var api: IwmApiClient
    let movement: CashLedgerMovement
    let onSaved: () -> Void
    @Environment(\.dismiss) private var dismiss

    @State private var type: String
    @State private var person: String
    @State private var amountText: String
    @State private var descriptionText: String
    @State private var paymentMethod: String
    @State private var affectsBalance: Bool
    @State private var isSaving = false
    @State private var errorMessage: String?

    private var isManual: Bool { movement.sourceType.uppercased() == "MANUAL" }

    init(api: IwmApiClient, movement: CashLedgerMovement, onSaved: @escaping () -> Void) {
        self.api = api
        self.movement = movement
        self.onSaved = onSaved
        _type = State(initialValue: movement.type)
        _person = State(initialValue: movement.person)
        _amountText = State(initialValue: String(format: "%.2f", movement.amount))
        _descriptionText = State(initialValue: movement.description)
        _paymentMethod = State(initialValue: movement.paymentMethod ?? "Efectivo")
        _affectsBalance = State(initialValue: movement.affectsBalance)
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    if isManual {
                        HStack(spacing: 8) {
                            PolymetFilterChip("Entrada", selected: type == "IN") { type = "IN" }
                            PolymetFilterChip("Salida", selected: type == "OUT") { type = "OUT" }
                        }
                        PolymetFormField("Persona / Concepto", placeholder: "Nombre o concepto", text: $person)
                        PolymetFormField("Monto (RD$)", placeholder: "0.00", text: $amountText, isDecimal: true)
                        PolymetFormField("Detalle (opcional)", placeholder: "Nota o motivo", text: $descriptionText)

                        HStack(spacing: 8) {
                            ForEach(["Efectivo", "Transferencia", "Tarjeta"], id: \.self) { m in
                                PolymetFilterChip(m, selected: paymentMethod == m) { paymentMethod = m }
                            }
                        }
                    } else {
                        PolymetCard(padding: 16) {
                            VStack(alignment: .leading, spacing: 6) {
                                Text(movement.person)
                                    .font(.headline.weight(.bold))
                                    .foregroundStyle(IwmPalette.textPrimary)
                                Text(IwmFormat.dop(movement.amount))
                                    .font(.title3.weight(.heavy))
                                    .monospacedDigit()
                                    .foregroundStyle(IwmPalette.brandInk)
                                Text(movement.category)
                                    .font(.caption.weight(.medium))
                                    .foregroundStyle(IwmPalette.textMuted)
                            }
                        }
                    }

                    Toggle("Cuenta en el saldo de Caja", isOn: $affectsBalance)
                        .font(.subheadline.weight(.semibold))
                        .tint(IwmPalette.actionPrimary)

                    if let errorMessage {
                        Text(errorMessage).font(.caption.weight(.semibold)).foregroundStyle(IwmPalette.dangerInk)
                    }

                    PolymetPrimaryButton("Guardar cambios", symbol: "checkmark.circle.fill", isLoading: isSaving) {
                        save()
                    }
                }
                .padding(18)
            }
            .background(IwmPalette.canvas.ignoresSafeArea())
            .navigationTitle("Editar movimiento")
            .iwmInlineTitle()
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { dismiss() } }
            }
        }
    }

    private func save() {
        isSaving = true
        errorMessage = nil
        let body: UpdateCashMovementBody
        if isManual {
            let amt = Double(amountText.replacingOccurrences(of: ",", with: "")) ?? 0
            let cleanPerson = person.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !cleanPerson.isEmpty, amt > 0 else {
                errorMessage = "Completa persona/concepto y monto válido."
                isSaving = false
                return
            }
            body = UpdateCashMovementBody(
                type: type,
                person: cleanPerson,
                amount: (amt * 100.0).rounded() / 100.0,
                category: type == "IN" ? "Entrada manual" : "Salida manual",
                paymentMethod: paymentMethod,
                description: descriptionText.trimmingCharacters(in: .whitespacesAndNewlines),
                affectsBalance: affectsBalance
            )
        } else {
            body = UpdateCashMovementBody(affectsBalance: affectsBalance)
        }
        Task {
            do {
                try await api.updateCashMovement(id: movement.id, sourceType: movement.sourceType, body: body)
                onSaved()
            } catch {
                errorMessage = error.localizedDescription
                isSaving = false
            }
        }
    }
}

private struct CashHeroMetric: View {
    let label: String
    let value: String

    var body: some View {
        VStack(spacing: 2) {
            Text(label)
                .font(.caption2.weight(.medium))
                .foregroundStyle(.white.opacity(0.8))
            Text(value)
                .font(.caption.weight(.heavy))
                .monospacedDigit()
                .foregroundStyle(.white)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity)
    }
}

private struct NewCashMovementSheet: View {
    @ObservedObject var api: IwmApiClient
    let type: String
    let date: String
    let onSaved: () -> Void
    @Environment(\.dismiss) private var dismiss

    @State private var person = ""
    @State private var amountText = ""
    @State private var descriptionText = ""
    @State private var paymentMethod = "Efectivo"
    @State private var affectsBalance = true
    @State private var isSaving = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    PolymetFormField("Persona / Concepto", placeholder: "Nombre o concepto", text: $person)
                    PolymetFormField("Monto (RD$)", placeholder: "0.00", text: $amountText, isDecimal: true)
                    PolymetFormField("Detalle (opcional)", placeholder: "Nota o motivo", text: $descriptionText)

                    HStack(spacing: 8) {
                        ForEach(["Efectivo", "Transferencia", "Tarjeta"], id: \.self) { m in
                            PolymetFilterChip(m, selected: paymentMethod == m) { paymentMethod = m }
                        }
                    }

                    Toggle("Cuenta en el saldo de Caja", isOn: $affectsBalance)
                        .font(.subheadline.weight(.semibold))
                        .tint(IwmPalette.actionPrimary)

                    if let errorMessage {
                        Text(errorMessage).font(.caption.weight(.semibold)).foregroundStyle(IwmPalette.dangerInk)
                    }

                    PolymetPrimaryButton(
                        type == "IN" ? "Registrar entrada" : "Registrar salida",
                        symbol: "checkmark.circle.fill",
                        background: type == "IN" ? IwmPalette.actionPrimary : IwmPalette.dangerSolid,
                        isLoading: isSaving
                    ) { save() }
                }
                .padding(18)
            }
            .background(IwmPalette.canvas.ignoresSafeArea())
            .navigationTitle(type == "IN" ? "Nueva entrada" : "Nueva salida")
            .iwmInlineTitle()
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { dismiss() } }
            }
        }
    }

    private func save() {
        let amt = Double(amountText.replacingOccurrences(of: ",", with: "")) ?? 0
        let cleanPerson = person.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleanPerson.isEmpty, amt > 0 else {
            errorMessage = "Completa persona/concepto y monto válido."
            return
        }
        isSaving = true
        errorMessage = nil
        Task {
            do {
                _ = try await api.createCashMovement(
                    type: type,
                    person: cleanPerson.prefix(1).uppercased() + cleanPerson.dropFirst(),
                    amount: amt,
                    date: date,
                    category: type == "IN" ? "Entrada manual" : "Salida manual",
                    paymentMethod: paymentMethod,
                    description: descriptionText.trimmingCharacters(in: .whitespacesAndNewlines),
                    affectsBalance: affectsBalance
                )
                onSaved()
            } catch {
                errorMessage = error.localizedDescription
                isSaving = false
            }
        }
    }
}
