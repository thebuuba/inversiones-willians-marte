import SwiftUI

// MARK: - 1. Admin More Hub

struct IwmMoreHubView: View {
    @ObservedObject var api: IwmApiClient
    @ObservedObject var session: IwmSessionStore
    @ObservedObject var printer: IosPrinterManager

    private let columns = [
        GridItem(.flexible(), spacing: 12),
        GridItem(.flexible(), spacing: 12),
    ]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                // Compact User Profile Card
                PolymetCard(padding: 16) {
                    HStack(spacing: 12) {
                        ZStack {
                            Circle()
                                .fill(IwmPalette.actionPrimary)
                                .frame(width: 48, height: 48)
                            Text(IwmFormat.initials(session.user?.name ?? "IW"))
                                .font(.headline.weight(.heavy))
                                .foregroundStyle(.white)
                        }
                        VStack(alignment: .leading, spacing: 4) {
                            Text(session.user?.name ?? "Usuario")
                                .font(.headline.weight(.bold))
                                .foregroundStyle(IwmPalette.textPrimary)
                                .lineLimit(1)
                            HStack(spacing: 8) {
                                PolymetStatusPill(
                                    session.user?.roleLabel ?? "Administrador",
                                    background: IwmPalette.primarySoft,
                                    foreground: IwmPalette.brandInk
                                )
                                if let username = session.user?.username, !username.isEmpty {
                                    Text("@\(username)")
                                        .font(.caption)
                                        .foregroundStyle(IwmPalette.textMuted)
                                }
                            }
                        }
                        Spacer()
                    }
                }

                // Symmetric 2-column modules grid
                LazyVGrid(columns: columns, spacing: 12) {
                    if session.can("cash.view") {
                        NavigationLink { IwmCashView(api: api, printer: printer) } label: {
                            HubTile(title: "Caja", symbol: "wallet.bifold.fill", bg: IwmPalette.primarySoft, tint: IwmPalette.brandInk)
                        }.buttonStyle(.plain)
                    }

                    if session.can("collections.view") {
                        NavigationLink { IwmCollectionsView(api: api, printer: printer, isCollector: false) } label: {
                            HubTile(title: "Cobranza", symbol: "exclamationmark.triangle.fill", bg: IwmPalette.warningBg, tint: IwmPalette.warningInk)
                        }.buttonStyle(.plain)
                    }

                    if session.can("portfolios.view") {
                        NavigationLink { IwmPortfoliosView(api: api, printer: printer) } label: {
                            HubTile(title: "Carteras", symbol: "briefcase.fill", bg: IwmPalette.infoBg, tint: IwmPalette.infoInk)
                        }.buttonStyle(.plain)
                    }

                    if session.can("investors.view") {
                        NavigationLink { IwmInvestorsView(api: api) } label: {
                            HubTile(title: "Inversionistas", symbol: "building.columns.fill", bg: IwmPalette.violetBg, tint: IwmPalette.violetInk)
                        }.buttonStyle(.plain)
                    }

                    if session.can("requests.view") {
                        NavigationLink { IwmRequestsView(api: api, isCollector: false) } label: {
                            HubTile(title: "Solicitudes", symbol: "tray.full.fill", bg: IwmPalette.successBg, tint: IwmPalette.successInk)
                        }.buttonStyle(.plain)
                    }

                    if session.canAny(["reports.viewOperational", "reports.viewFinancial"]) {
                        NavigationLink { IwmReportsView(api: api) } label: {
                            HubTile(title: "Reportes", symbol: "chart.bar.fill", bg: IwmPalette.primarySoft, tint: IwmPalette.brandInk)
                        }.buttonStyle(.plain)
                    }

                    NavigationLink {
                        IwmSettingsPrinterView(api: api, session: session, printer: printer, isCollector: false)
                    } label: {
                        HubTile(title: "Configuración", symbol: "gearshape.fill", bg: IwmPalette.infoBg, tint: IwmPalette.infoInk)
                    }.buttonStyle(.plain)
                }

                PolymetSecondaryButton("Cerrar sesión", symbol: "rectangle.portrait.and.arrow.right") {
                    Task { await api.logout() }
                }
                .padding(.top, 4)
            }
            .padding(16)
        }
        .background(IwmPalette.canvas.ignoresSafeArea())
        .navigationTitle("Más")
        .iwmInlineTitle()
    }
}

private struct HubTile: View {
    let title: String
    let symbol: String
    let bg: Color
    let tint: Color

    var body: some View {
        PolymetCard(padding: 16, cornerRadius: 22) {
            VStack(alignment: .leading, spacing: 10) {
                PolymetMedallion(symbol: symbol, background: bg, tint: tint, size: 42)
                Text(title)
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(IwmPalette.textPrimary)
                    .lineLimit(1)
            }
            .frame(maxWidth: .infinity, minHeight: 74, alignment: .leading)
        }
        .frame(maxWidth: .infinity, minHeight: 96)
    }
}

// MARK: - 2. Collector-Only Profile (Streamlined Field Mode)

struct IwmCollectorProfileView: View {
    @ObservedObject var api: IwmApiClient
    @ObservedObject var session: IwmSessionStore
    @ObservedObject var printer: IosPrinterManager

    private let columns = [
        GridItem(.flexible(), spacing: 12),
        GridItem(.flexible(), spacing: 12),
    ]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                PolymetCard(padding: 16) {
                    HStack(spacing: 12) {
                        ZStack {
                            Circle()
                                .fill(IwmPalette.actionPrimary)
                                .frame(width: 48, height: 48)
                            Text(IwmFormat.initials(session.user?.name ?? "CB"))
                                .font(.headline.weight(.heavy))
                                .foregroundStyle(.white)
                        }
                        VStack(alignment: .leading, spacing: 4) {
                            Text(session.user?.name ?? "Cobrador")
                                .font(.headline.weight(.bold))
                                .foregroundStyle(IwmPalette.textPrimary)
                                .lineLimit(1)
                            HStack(spacing: 8) {
                                PolymetStatusPill("Cobrador", background: IwmPalette.primarySoft, foreground: IwmPalette.brandInk)
                                if let username = session.user?.username, !username.isEmpty {
                                    Text("@\(username)")
                                        .font(.caption)
                                        .foregroundStyle(IwmPalette.textMuted)
                                }
                            }
                        }
                        Spacer()
                    }
                }

                // Symmetric 2-column grid for all enabled accesses
                LazyVGrid(columns: columns, spacing: 12) {
                    if session.can("requests.view") {
                        NavigationLink { IwmRequestsView(api: api, isCollector: true) } label: {
                            HubTile(title: "Solicitudes", symbol: "tray.full.fill", bg: IwmPalette.successBg, tint: IwmPalette.successInk)
                        }.buttonStyle(.plain)
                    }

                    if session.can("cash.view") {
                        NavigationLink { IwmCashView(api: api, printer: printer) } label: {
                            HubTile(title: "Caja", symbol: "wallet.bifold.fill", bg: IwmPalette.primarySoft, tint: IwmPalette.brandInk)
                        }.buttonStyle(.plain)
                    }

                    if session.can("payroll.view") {
                        NavigationLink { IwmPayrollView(api: api, printer: printer) } label: {
                            HubTile(title: "Nómina", symbol: "person.badge.clock.fill", bg: IwmPalette.successBg, tint: IwmPalette.successInk)
                        }.buttonStyle(.plain)
                    }

                    if session.can("portfolios.view") {
                        NavigationLink { IwmPortfoliosView(api: api, printer: printer) } label: {
                            HubTile(title: "Carteras", symbol: "briefcase.fill", bg: IwmPalette.infoBg, tint: IwmPalette.infoInk)
                        }.buttonStyle(.plain)
                    }

                    if session.can("collections.view") {
                        NavigationLink { IwmCollectionsView(api: api, printer: printer, isCollector: true) } label: {
                            HubTile(title: "Cobranza", symbol: "exclamationmark.triangle.fill", bg: IwmPalette.warningBg, tint: IwmPalette.warningInk)
                        }.buttonStyle(.plain)
                    }

                    if session.can("investors.view") {
                        NavigationLink { IwmInvestorsView(api: api) } label: {
                            HubTile(title: "Inversionistas", symbol: "building.columns.fill", bg: IwmPalette.violetBg, tint: IwmPalette.violetInk)
                        }.buttonStyle(.plain)
                    }

                    if session.canAny(["reports.viewOperational", "reports.viewFinancial"]) {
                        NavigationLink { IwmReportsView(api: api) } label: {
                            HubTile(title: "Reportes", symbol: "chart.bar.fill", bg: IwmPalette.primarySoft, tint: IwmPalette.brandInk)
                        }.buttonStyle(.plain)
                    }

                    NavigationLink {
                        IwmSettingsPrinterView(api: api, session: session, printer: printer, isCollector: true)
                    } label: {
                        HubTile(title: "Configuración", symbol: "gearshape.fill", bg: IwmPalette.infoBg, tint: IwmPalette.infoInk)
                    }.buttonStyle(.plain)
                }

                PolymetSecondaryButton("Cerrar sesión", symbol: "rectangle.portrait.and.arrow.right") {
                    Task { await api.logout() }
                }
                .padding(.top, 4)
            }
            .padding(16)
        }
        .background(IwmPalette.canvas.ignoresSafeArea())
        .navigationTitle("Perfil")
        .iwmInlineTitle()
    }
}

// MARK: - 3. Collections (Cobranza)

struct IwmCollectionsView: View {
    @ObservedObject var api: IwmApiClient
    @ObservedObject var printer: IosPrinterManager
    let isCollector: Bool

    @State private var items: [CollectionPriority] = []
    @State private var search = ""
    @State private var isLoading = true
    @State private var errorMessage: String?

    private var filtered: [CollectionPriority] {
        let q = search.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !q.isEmpty else { return items }
        return items.filter {
            $0.clientName.lowercased().contains(q) || "\($0.loanNumber)".contains(q) || ($0.phone ?? "").contains(q)
        }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                PolymetSearchBar(text: $search, placeholder: "Buscar cliente o # préstamo...")

                if isLoading && items.isEmpty {
                    PolymetLoadingView("Cargando cobranza...")
                } else if let errorMessage, items.isEmpty {
                    PolymetErrorCard(message: errorMessage) { Task { await load() } }
                } else if filtered.isEmpty {
                    PolymetEmptyCard(symbol: "checkmark.seal.fill", title: "Al día", subtitle: "")
                } else {
                    PolymetCard(padding: 0) {
                        ForEach(Array(filtered.enumerated()), id: \.element.id) { idx, item in
                            if idx > 0 { Divider().overlay(IwmPalette.borderSoft.opacity(0.7)) }
                            VStack(alignment: .leading, spacing: 8) {
                                NavigationLink {
                                    IwmLoanDetailView(api: api, printer: printer, loanId: item.loanId)
                                } label: {
                                    HStack(alignment: .top) {
                                        VStack(alignment: .leading, spacing: 3) {
                                            HStack(spacing: 6) {
                                                Text(item.clientName)
                                                    .font(.subheadline.weight(.bold))
                                                    .foregroundStyle(IwmPalette.textPrimary)
                                                    .lineLimit(1)
                                                Text("#\(item.loanNumber)")
                                                    .font(.caption.weight(.bold).monospaced())
                                                    .foregroundStyle(IwmPalette.brandInk)
                                            }
                                            if !item.suggestedAction.isEmpty {
                                                Text(item.suggestedAction)
                                                    .font(.caption)
                                                    .foregroundStyle(IwmPalette.textMuted)
                                                    .lineLimit(1)
                                            }
                                        }
                                        Spacer()
                                        VStack(alignment: .trailing, spacing: 3) {
                                            Text(IwmFormat.dop(item.overdueAmount, decimals: 0))
                                                .font(.subheadline.weight(.heavy))
                                                .monospacedDigit()
                                                .foregroundStyle(IwmPalette.dangerInk)
                                            PolymetStatusPill(
                                                "\(item.daysOverdue)d atraso",
                                                background: item.level == "URGENT" ? IwmPalette.dangerBg : IwmPalette.warningBg,
                                                foreground: item.level == "URGENT" ? IwmPalette.dangerInk : IwmPalette.warningInk
                                            )
                                        }
                                    }
                                }
                                .buttonStyle(.plain)

                                HStack(spacing: 8) {
                                    if let phone = item.phone, !phone.isEmpty {
                                        Button { IwmIntents.call(phone) } label: {
                                            Label("Llamar", systemImage: "phone.fill")
                                                .font(.caption.weight(.bold))
                                                .foregroundStyle(IwmPalette.infoInk)
                                                .padding(.horizontal, 12)
                                                .padding(.vertical, 6)
                                                .background(IwmPalette.infoBg, in: Capsule())
                                        }.buttonStyle(.plain)

                                        Button { IwmIntents.whatsApp(phone, message: "Hola \(item.clientName), le recordamos su pago pendiente de \(IwmFormat.dop(item.overdueAmount, decimals: 0)).") } label: {
                                            Label("WhatsApp", systemImage: "message.fill")
                                                .font(.caption.weight(.bold))
                                                .foregroundStyle(IwmPalette.successInk)
                                                .padding(.horizontal, 12)
                                                .padding(.vertical, 6)
                                                .background(IwmPalette.successBg, in: Capsule())
                                        }.buttonStyle(.plain)
                                    }
                                    Spacer()
                                    NavigationLink {
                                        IwmLoanDetailView(api: api, printer: printer, loanId: item.loanId)
                                    } label: {
                                        Text("Cobrar")
                                            .font(.caption.weight(.bold))
                                            .foregroundStyle(.white)
                                            .padding(.horizontal, 14)
                                            .padding(.vertical, 6)
                                            .background(IwmPalette.actionPrimary, in: Capsule())
                                    }.buttonStyle(.plain)
                                }
                            }
                            .padding(.horizontal, 16)
                            .padding(.vertical, 12)
                        }
                    }
                }
            }
            .padding(16)
        }
        .background(IwmPalette.canvas.ignoresSafeArea())
        .navigationTitle("Cobranza")
        .iwmInlineTitle()
        .task { await load() }
        .refreshable { await load() }
    }

    @MainActor
    private func load() async {
        if let cached = api.cachedCollections {
            items = cached
        }
        let hasVisible = !items.isEmpty
        isLoading = !hasVisible
        if !hasVisible { errorMessage = nil }
        do {
            items = try await api.getCollectionPriorities()
            errorMessage = nil
        } catch {
            if items.isEmpty { errorMessage = error.localizedDescription }
        }
        isLoading = false
    }
}

// MARK: - 4 & 5. Portfolios (Carteras)

struct IwmPortfoliosView: View {
    @ObservedObject var api: IwmApiClient
    @ObservedObject var printer: IosPrinterManager

    @State private var portfolios: [PortfolioItem] = []
    @State private var isLoading = true
    @State private var errorMessage: String?

    var body: some View {
        ScrollView {
            VStack(spacing: 12) {
                if isLoading && portfolios.isEmpty {
                    PolymetLoadingView("Cargando carteras...")
                } else if let errorMessage, portfolios.isEmpty {
                    PolymetErrorCard(message: errorMessage) { Task { await load() } }
                } else if portfolios.isEmpty {
                    PolymetEmptyCard(symbol: "briefcase", title: "Sin carteras", subtitle: "")
                } else {
                    ForEach(portfolios) { p in
                        NavigationLink {
                            IwmPortfolioDetailView(api: api, printer: printer, portfolioId: p.id)
                        } label: {
                            PolymetCard(padding: 16) {
                                HStack(spacing: 12) {
                                    PolymetMedallion(symbol: "briefcase.fill", background: IwmPalette.primarySoft, tint: IwmPalette.brandInk, size: 42)
                                    VStack(alignment: .leading, spacing: 3) {
                                        Text(p.name)
                                            .font(.subheadline.weight(.bold))
                                            .foregroundStyle(IwmPalette.textPrimary)
                                        HStack(spacing: 6) {
                                            Text("\(p.count?.loans ?? 0) préstamos")
                                                .font(.caption)
                                                .foregroundStyle(IwmPalette.textMuted)
                                            if p.noLateFee == true {
                                                PolymetStatusPill("Sin mora", background: IwmPalette.violetBg, foreground: IwmPalette.violetInk)
                                            }
                                        }
                                    }
                                    Spacer()
                                    if let balance = p.totals?.balance {
                                        Text(IwmFormat.dop(balance, decimals: 0))
                                            .font(.subheadline.weight(.heavy))
                                            .monospacedDigit()
                                            .foregroundStyle(IwmPalette.textPrimary)
                                    }
                                }
                            }
                        }.buttonStyle(.plain)
                    }
                }
            }
            .padding(16)
        }
        .background(IwmPalette.canvas.ignoresSafeArea())
        .navigationTitle("Carteras")
        .iwmInlineTitle()
        .task { await load() }
        .refreshable { await load() }
    }

    @MainActor
    private func load() async {
        if let cached = api.cachedPortfolios {
            portfolios = cached
        }
        let hasVisible = !portfolios.isEmpty
        isLoading = !hasVisible
        if !hasVisible { errorMessage = nil }
        do {
            portfolios = try await api.getPortfolios()
            errorMessage = nil
        } catch {
            if portfolios.isEmpty { errorMessage = error.localizedDescription }
        }
        isLoading = false
    }
}

struct IwmPortfolioDetailView: View {
    @ObservedObject var api: IwmApiClient
    @ObservedObject var printer: IosPrinterManager
    let portfolioId: String

    @State private var portfolio: PortfolioItem?
    @State private var isLoading = true
    @State private var errorMessage: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if isLoading && portfolio == nil {
                    PolymetLoadingView("Cargando cartera...")
                } else if let errorMessage, portfolio == nil {
                    PolymetErrorCard(message: errorMessage) { Task { await load() } }
                } else if let p = portfolio {
                    PolymetHeroCard(colors: [IwmPalette.emeraldHeroStart, IwmPalette.emeraldHeroEnd]) {
                        Text(p.name)
                            .font(.headline.weight(.heavy))
                            .foregroundStyle(.white)
                        Text(IwmFormat.dop(p.totals?.balance ?? 0))
                            .font(.title2.weight(.heavy))
                            .monospacedDigit()
                            .foregroundStyle(.white)
                        Text("\((p.loans ?? []).count) préstamos activos")
                            .font(.caption)
                            .foregroundStyle(.white.opacity(0.9))
                    }

                    let loans = p.loans ?? []
                    if loans.isEmpty {
                        PolymetEmptyCard(symbol: "doc.text", title: "Sin préstamos", subtitle: "")
                    } else {
                        PolymetCard(padding: 0) {
                            ForEach(Array(loans.enumerated()), id: \.element.id) { idx, loan in
                                if idx > 0 { Divider().overlay(IwmPalette.borderSoft.opacity(0.7)) }
                                let st = IwmFormat.loanStatus(loan.collectionStatus)
                                NavigationLink {
                                    IwmLoanDetailView(api: api, printer: printer, loanId: loan.id)
                                } label: {
                                    HStack(spacing: 10) {
                                        VStack(alignment: .leading, spacing: 3) {
                                            HStack(spacing: 6) {
                                                Text(loan.client.fullName)
                                                    .font(.subheadline.weight(.bold))
                                                    .foregroundStyle(IwmPalette.textPrimary)
                                                    .lineLimit(1)
                                                Text("#\(loan.loanNumber)")
                                                    .font(.caption.weight(.bold).monospaced())
                                                    .foregroundStyle(IwmPalette.brandInk)
                                            }
                                            HStack(spacing: 8) {
                                                PolymetStatusPill(st.label, background: st.bg, foreground: st.fg)
                                                Text(IwmFormat.shortDate(loan.nextPaymentDate))
                                                    .font(.caption2)
                                                    .foregroundStyle(IwmPalette.textMuted)
                                            }
                                        }
                                        Spacer()
                                        VStack(alignment: .trailing, spacing: 2) {
                                            Text(IwmFormat.dop(loan.balance))
                                                .font(.subheadline.weight(.heavy))
                                                .monospacedDigit()
                                                .foregroundStyle(IwmPalette.textPrimary)
                                            if loan.amountToCollect > 0 {
                                                Text("Por cobrar \(IwmFormat.dop(loan.amountToCollect, decimals: 0))")
                                                    .font(.caption2.weight(.bold))
                                                    .foregroundStyle(IwmPalette.warningInk)
                                            }
                                        }
                                    }
                                    .padding(.horizontal, 14)
                                    .padding(.vertical, 10)
                                }.buttonStyle(.plain)
                            }
                        }
                    }
                }
            }
            .padding(16)
        }
        .background(IwmPalette.canvas.ignoresSafeArea())
        .navigationTitle(portfolio?.name ?? "Cartera")
        .iwmInlineTitle()
        .task { await load() }
    }

    private func load() async {
        isLoading = true
        errorMessage = nil
        do { portfolio = try await api.getPortfolio(id: portfolioId) }
        catch { errorMessage = error.localizedDescription }
        isLoading = false
    }
}

// MARK: - 6 & 7. Investors (Inversionistas)

struct IwmInvestorsView: View {
    @ObservedObject var api: IwmApiClient
    @State private var investors: [InvestorItem] = []
    @State private var isLoading = true
    @State private var errorMessage: String?

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                if isLoading && investors.isEmpty {
                    PolymetLoadingView("Cargando inversionistas...")
                } else if let errorMessage, investors.isEmpty {
                    PolymetErrorCard(message: errorMessage) { Task { await load() } }
                } else {
                    let totalCap = investors.reduce(0.0) { $0 + ($1.totalCapital ?? 0) }
                    let totalMonthly = investors.reduce(0.0) { $0 + ($1.totalMonthlyReturn ?? 0) }
                    PolymetHeroCard(colors: [IwmPalette.violetHeroStart, IwmPalette.violetHeroEnd]) {
                        Text("Capital total")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(.white.opacity(0.9))
                        Text(IwmFormat.dop(totalCap, decimals: 0))
                            .font(.system(size: 26, weight: .heavy, design: .rounded))
                            .monospacedDigit()
                            .foregroundStyle(.white)
                    }

                    LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 12) {
                        SummaryMetricTile(label: "Inversionistas", value: "\(investors.count)", tint: IwmPalette.textPrimary)
                        SummaryMetricTile(label: "Interés mensual", value: IwmFormat.dop(totalMonthly, decimals: 0), tint: IwmPalette.violetInk)
                    }

                    PolymetCard(padding: 0) {
                        ForEach(Array(investors.enumerated()), id: \.element.id) { idx, inv in
                            if idx > 0 { Divider().overlay(IwmPalette.borderSoft.opacity(0.7)) }
                            NavigationLink {
                                IwmInvestorDetailView(api: api, investorId: inv.id)
                            } label: {
                                HStack(spacing: 10) {
                                    PolymetMedallion(symbol: "building.columns.fill", background: IwmPalette.violetBg, tint: IwmPalette.violetInk, size: 38)
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(inv.name)
                                            .font(.subheadline.weight(.bold))
                                            .foregroundStyle(IwmPalette.textPrimary)
                                            .lineLimit(1)
                                        Text("\(inv.code) · \(inv.activeInvestments ?? 0) activas")
                                            .font(.caption)
                                            .foregroundStyle(IwmPalette.textMuted)
                                    }
                                    Spacer()
                                    VStack(alignment: .trailing, spacing: 2) {
                                        Text(IwmFormat.dop(inv.totalCapital ?? 0, decimals: 0))
                                            .font(.subheadline.weight(.heavy))
                                            .monospacedDigit()
                                            .foregroundStyle(IwmPalette.textPrimary)
                                        Text("\(IwmFormat.dop(inv.totalMonthlyReturn ?? 0, decimals: 0))/mes")
                                            .font(.caption2.weight(.semibold))
                                            .foregroundStyle(IwmPalette.violetInk)
                                    }
                                }
                                .padding(.horizontal, 14)
                                .padding(.vertical, 11)
                            }.buttonStyle(.plain)
                        }
                    }
                }
            }
            .padding(16)
        }
        .background(IwmPalette.canvas.ignoresSafeArea())
        .navigationTitle("Inversionistas")
        .iwmInlineTitle()
        .task { await load() }
        .refreshable { await load() }
    }

    @MainActor
    private func load() async {
        if let cached = api.cachedInvestors {
            investors = cached
        }
        let hasVisible = !investors.isEmpty
        isLoading = !hasVisible
        if !hasVisible { errorMessage = nil }
        do {
            investors = try await api.getInvestors()
            errorMessage = nil
        } catch {
            if investors.isEmpty { errorMessage = error.localizedDescription }
        }
        isLoading = false
    }
}

struct IwmInvestorDetailView: View {
    @ObservedObject var api: IwmApiClient
    let investorId: String

    @State private var investor: InvestorItem?
    @State private var isLoading = true
    @State private var errorMessage: String?
    @State private var payingInvestment: InvestorInvestmentItem?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if isLoading && investor == nil {
                    PolymetLoadingView("Cargando inversionista...")
                } else if let errorMessage, investor == nil {
                    PolymetErrorCard(message: errorMessage) { Task { await load() } }
                } else if let inv = investor {
                    PolymetHeroCard(colors: [IwmPalette.violetHeroStart, IwmPalette.violetHeroEnd]) {
                        Text(inv.name)
                            .font(.headline.weight(.heavy))
                            .foregroundStyle(.white)
                        Text(IwmFormat.dop(inv.totalCapital ?? 0))
                            .font(.title2.weight(.heavy))
                            .monospacedDigit()
                            .foregroundStyle(.white)
                        HStack(spacing: 10) {
                            if let phone = inv.phone, !phone.isEmpty {
                                Button { IwmIntents.call(phone) } label: {
                                    Label("Llamar", systemImage: "phone.fill")
                                        .font(.caption.weight(.bold))
                                        .foregroundStyle(.white)
                                        .padding(.horizontal, 12)
                                        .padding(.vertical, 6)
                                        .background(.white.opacity(0.2), in: Capsule())
                                }.buttonStyle(.plain)
                                Button { IwmIntents.whatsApp(phone) } label: {
                                    Label("WhatsApp", systemImage: "message.fill")
                                        .font(.caption.weight(.bold))
                                        .foregroundStyle(.white)
                                        .padding(.horizontal, 12)
                                        .padding(.vertical, 6)
                                        .background(.white.opacity(0.2), in: Capsule())
                                }.buttonStyle(.plain)
                            }
                        }
                        .padding(.top, 4)
                    }

                    ForEach(inv.investments ?? []) { item in
                        PolymetCard(padding: 16) {
                            HStack {
                                VStack(alignment: .leading, spacing: 3) {
                                    Text(item.code)
                                        .font(.caption.weight(.bold).monospaced())
                                        .foregroundStyle(IwmPalette.violetInk)
                                    Text(IwmFormat.dop(item.capital, decimals: 0))
                                        .font(.headline.weight(.heavy))
                                        .monospacedDigit()
                                        .foregroundStyle(IwmPalette.textPrimary)
                                    Text("Tasa \(String(format: "%.1f", item.rate))% · \(IwmFormat.dop(item.monthlyPayment, decimals: 0))/mes")
                                        .font(.caption)
                                        .foregroundStyle(IwmPalette.textMuted)
                                }
                                Spacer()
                                PolymetStatusPill(
                                    item.status == "ACTIVE" ? "Activa" : "Cerrada",
                                    background: item.status == "ACTIVE" ? IwmPalette.successBg : IwmPalette.surfaceMuted,
                                    foreground: item.status == "ACTIVE" ? IwmPalette.successInk : IwmPalette.textSecondary
                                )
                            }
                            if item.status == "ACTIVE" {
                                PolymetPrimaryButton("Pagar interés", symbol: "banknote.fill", height: 40) {
                                    payingInvestment = item
                                }
                                .padding(.top, 10)
                            }
                        }
                    }
                }
            }
            .padding(16)
        }
        .background(IwmPalette.canvas.ignoresSafeArea())
        .navigationTitle(investor?.name ?? "Inversionista")
        .iwmInlineTitle()
        .sheet(item: $payingInvestment) { invItem in
            PayInvestorInterestSheet(api: api, investment: invItem) {
                payingInvestment = nil
                Task { await load() }
            }
        }
        .task { await load() }
    }

    private func load() async {
        isLoading = true
        errorMessage = nil
        do { investor = try await api.getInvestor(id: investorId) }
        catch { errorMessage = error.localizedDescription }
        isLoading = false
    }
}

private struct PayInvestorInterestSheet: View {
    @ObservedObject var api: IwmApiClient
    let investment: InvestorInvestmentItem
    let onPaid: () -> Void
    @Environment(\.dismiss) private var dismiss

    @State private var amountText = ""
    @State private var method = "Transferencia"
    @State private var affectsBalance = true
    @State private var notes = ""
    @State private var isSaving = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    PolymetFormField("Monto a pagar (RD$)", placeholder: "0.00", text: $amountText, isDecimal: true)
                    HStack(spacing: 8) {
                        ForEach(["Transferencia", "Efectivo"], id: \.self) { m in
                            PolymetFilterChip(m, selected: method == m) { method = m }
                        }
                    }
                    Toggle("Descontar de Caja", isOn: $affectsBalance)
                        .font(.subheadline.weight(.semibold))
                        .tint(IwmPalette.actionPrimary)
                    PolymetFormField("Notas (opcional)", placeholder: "Referencia o nota", text: $notes)
                    if let errorMessage {
                        Text(errorMessage).font(.caption.weight(.semibold)).foregroundStyle(IwmPalette.dangerInk)
                    }
                    PolymetPrimaryButton("Registrar pago de interés", symbol: "checkmark.circle.fill", isLoading: isSaving) {
                        save()
                    }
                }
                .padding(18)
            }
            .background(IwmPalette.canvas.ignoresSafeArea())
            .navigationTitle("Pagar interés · \(investment.code)")
            .iwmInlineTitle()
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { dismiss() } } }
            .onAppear {
                if amountText.isEmpty {
                    amountText = String(format: "%.2f", investment.pendingAmount ?? investment.monthlyPayment)
                }
            }
        }
    }

    private func save() {
        let amt = Double(amountText.replacingOccurrences(of: ",", with: "")) ?? 0
        guard amt > 0 else { errorMessage = "Ingresa un monto mayor a cero."; return }
        isSaving = true
        errorMessage = nil
        Task {
            do {
                try await api.registerInvestorPayment(
                    investmentId: investment.id,
                    amount: amt,
                    paymentDate: IwmFormat.todayIso(),
                    paymentMethod: method,
                    affectsBalance: affectsBalance,
                    notes: notes
                )
                onPaid()
            } catch {
                errorMessage = error.localizedDescription
                isSaving = false
            }
        }
    }
}

// MARK: - 8. Requests (Solicitudes — 1:1 with Web)

struct IwmRequestsView: View {
    @ObservedObject var api: IwmApiClient
    let isCollector: Bool

    @State private var requests: [LoanRequestItem] = []
    @State private var statusFilter: String = "ALL"
    @State private var isLoading = true
    @State private var errorMessage: String?
    @State private var actionError: String?
    @State private var actionSuccess: String?
    @State private var busyRequestId: String?
    @State private var showingNew = false

    private var filteredRequests: [LoanRequestItem] {
        switch statusFilter {
        case "PENDING": requests.filter { $0.status == "PENDING" }
        case "APPROVED": requests.filter { $0.status == "APPROVED" }
        case "REJECTED": requests.filter { $0.status == "REJECTED" }
        default: requests
        }
    }

    private var pendingCount: Int { requests.filter { $0.status == "PENDING" }.count }
    private var approvedCount: Int { requests.filter { $0.status == "APPROVED" }.count }
    private var rejectedCount: Int { requests.filter { $0.status == "REJECTED" }.count }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                // Quick status filters
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        PolymetFilterChip("Todas (\(requests.count))", selected: statusFilter == "ALL") { statusFilter = "ALL" }
                        PolymetFilterChip("Pendientes (\(pendingCount))", selected: statusFilter == "PENDING") { statusFilter = "PENDING" }
                        PolymetFilterChip("Aprobadas (\(approvedCount))", selected: statusFilter == "APPROVED") { statusFilter = "APPROVED" }
                        PolymetFilterChip("Rechazadas (\(rejectedCount))", selected: statusFilter == "REJECTED") { statusFilter = "REJECTED" }
                    }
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
                                .font(.caption.weight(.bold))
                                .foregroundStyle(IwmPalette.dangerInk)
                        }.buttonStyle(.plain)
                    }
                    .padding(12)
                    .background(IwmPalette.dangerBg, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                }

                if let actionSuccess {
                    HStack(spacing: 8) {
                        Image(systemName: "checkmark.circle.fill")
                            .foregroundStyle(IwmPalette.successInk)
                        Text(actionSuccess)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(IwmPalette.successInk)
                        Spacer()
                        Button { self.actionSuccess = nil } label: {
                            Image(systemName: "xmark")
                                .font(.caption.weight(.bold))
                                .foregroundStyle(IwmPalette.successInk)
                        }.buttonStyle(.plain)
                    }
                    .padding(12)
                    .background(IwmPalette.successBg, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                }

                if isLoading && requests.isEmpty {
                    PolymetLoadingView("Cargando solicitudes...")
                } else if let errorMessage, requests.isEmpty {
                    PolymetErrorCard(message: errorMessage) { Task { await load() } }
                } else if filteredRequests.isEmpty {
                    PolymetEmptyCard(
                        symbol: "tray",
                        title: requests.isEmpty ? "Sin solicitudes" : "Sin resultados",
                        subtitle: ""
                    )
                } else {
                    ForEach(filteredRequests) { req in
                        let statusMeta = requestStatusMeta(req.status)
                        PolymetCard(padding: 16) {
                            VStack(alignment: .leading, spacing: 8) {
                                HStack(alignment: .top) {
                                    VStack(alignment: .leading, spacing: 3) {
                                        HStack(spacing: 6) {
                                            Text(req.displayName)
                                                .font(.subheadline.weight(.bold))
                                                .foregroundStyle(IwmPalette.textPrimary)
                                                .lineLimit(1)
                                            if let code = req.code, !code.isEmpty {
                                                Text(code)
                                                    .font(.caption2.weight(.bold).monospaced())
                                                    .foregroundStyle(IwmPalette.brandInk)
                                                    .padding(.horizontal, 6)
                                                    .padding(.vertical, 2)
                                                    .background(IwmPalette.primarySoft, in: Capsule())
                                            }
                                        }
                                        Text(IwmFormat.dop(req.amount, decimals: 0))
                                            .font(.headline.weight(.heavy))
                                            .monospacedDigit()
                                            .foregroundStyle(IwmPalette.brandInk)
                                    }
                                    Spacer()
                                    PolymetStatusPill(statusMeta.label, background: statusMeta.bg, foreground: statusMeta.fg)
                                }

                                // Contact & Reference details
                                if let phone = req.phone, !phone.isEmpty {
                                    HStack(spacing: 6) {
                                        Image(systemName: "phone.fill")
                                            .font(.caption2)
                                            .foregroundStyle(IwmPalette.infoInk)
                                        Text(phone)
                                            .font(.caption.weight(.medium))
                                            .foregroundStyle(IwmPalette.textSecondary)
                                    }
                                }

                                if let ref = req.reference, !ref.isEmpty {
                                    HStack(spacing: 6) {
                                        Image(systemName: "person.wave.2.fill")
                                            .font(.caption2)
                                            .foregroundStyle(IwmPalette.violetInk)
                                        Text("Ref: \(ref)")
                                            .font(.caption)
                                            .foregroundStyle(IwmPalette.textSecondary)
                                            .lineLimit(1)
                                    }
                                }

                                if let desc = req.description ?? req.notes, !desc.isEmpty {
                                    Text(desc)
                                        .font(.caption)
                                        .foregroundStyle(IwmPalette.textMuted)
                                        .lineLimit(3)
                                }

                                // Meta footer: photos, creator, date
                                HStack(spacing: 10) {
                                    if !req.photos.isEmpty {
                                        HStack(spacing: 4) {
                                            Image(systemName: "photo.fill")
                                                .font(.caption2)
                                                .foregroundStyle(IwmPalette.infoInk)
                                            Text("\(req.photos.count) \(req.photos.count == 1 ? "foto" : "fotos")")
                                                .font(.caption2.weight(.semibold))
                                                .foregroundStyle(IwmPalette.infoInk)
                                        }
                                        .padding(.horizontal, 8)
                                        .padding(.vertical, 3)
                                        .background(IwmPalette.infoBg, in: Capsule())
                                    }
                                    if let creator = req.createdBy?.name, !creator.isEmpty {
                                        Label(creator, systemImage: "person.fill")
                                            .font(.caption2)
                                            .foregroundStyle(IwmPalette.textMuted)
                                            .lineLimit(1)
                                    }
                                    Spacer()
                                    if !req.createdAt.isEmpty {
                                        Text(IwmFormat.shortDate(req.createdAt))
                                            .font(.caption2)
                                            .foregroundStyle(IwmPalette.textMuted)
                                    }
                                }

                                // Approve / Reject actions strictly by permission
                                if api.can("requests.approve") && req.status == "PENDING" {
                                    HStack(spacing: 8) {
                                        PolymetSecondaryButton("Rechazar", symbol: "xmark", height: 38) {
                                            Task { await handleDecision(req: req, approve: false) }
                                        }
                                        .disabled(busyRequestId == req.id)
                                        PolymetPrimaryButton(
                                            "Aprobar",
                                            symbol: "checkmark",
                                            height: 38,
                                            isLoading: busyRequestId == req.id
                                        ) {
                                            Task { await handleDecision(req: req, approve: true) }
                                        }
                                        .disabled(busyRequestId != nil)
                                    }
                                    .padding(.top, 4)
                                }
                            }
                        }
                    }
                }
            }
            .padding(16)
        }
        .background(IwmPalette.canvas.ignoresSafeArea())
        .navigationTitle("Solicitudes")
        .iwmInlineTitle()
        .toolbar {
            if api.can("requests.create") {
                ToolbarItem(placement: .primaryAction) {
                    Button { showingNew = true } label: { Image(systemName: "plus.circle.fill") }
                }
            }
        }
        .sheet(isPresented: $showingNew) {
            CreateRequestSheet(api: api) {
                showingNew = false
                actionSuccess = "Solicitud enviada."
                Task { await load() }
            }
        }
        .task { await load() }
        .refreshable { await load() }
    }

    private func requestStatusMeta(_ status: String) -> (label: String, bg: Color, fg: Color) {
        switch status {
        case "APPROVED": ("Aprobada", IwmPalette.successBg, IwmPalette.successInk)
        case "REJECTED": ("Rechazada", IwmPalette.dangerBg, IwmPalette.dangerInk)
        default: ("Pendiente", IwmPalette.warningBg, IwmPalette.warningInk)
        }
    }

    @MainActor
    private func handleDecision(req: LoanRequestItem, approve: Bool) async {
        busyRequestId = req.id
        actionError = nil
        actionSuccess = nil
        do {
            if approve {
                try await api.approveRequest(id: req.id)
                actionSuccess = "Aprobada."
            } else {
                try await api.rejectRequest(id: req.id)
                actionSuccess = "Rechazada."
            }
            await load()
        } catch {
            actionError = error.localizedDescription
        }
        busyRequestId = nil
    }

    @MainActor
    private func load() async {
        if let cached = api.cachedRequests {
            requests = cached
        }
        let hasVisible = !requests.isEmpty
        isLoading = !hasVisible
        if !hasVisible { errorMessage = nil }
        do {
            requests = try await api.getRequests()
            errorMessage = nil
        } catch {
            if requests.isEmpty { errorMessage = error.localizedDescription }
        }
        isLoading = false
    }
}

private struct CreateRequestSheet: View {
    @ObservedObject var api: IwmApiClient
    let onSaved: () -> Void
    @Environment(\.dismiss) private var dismiss

    @State private var isExistingClient = false
    @State private var availableClients: [ClientListItem] = []
    @State private var clientSearch = ""
    @State private var selectedClient: ClientListItem?
    @State private var loadingClients = false

    @State private var firstName = ""
    @State private var lastName = ""
    @State private var phone = ""
    @State private var identification = ""
    @State private var amountText = ""
    @State private var reference = ""
    @State private var description = ""

    @State private var capturedPhotoData: Data?
    @State private var showCamera = false

    @State private var isSaving = false
    @State private var errorMessage: String?

    private let quickAmounts: [Double] = [5_000, 10_000, 20_000, 50_000]

    private var filteredClients: [ClientListItem] {
        let q = clientSearch.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !q.isEmpty else { return Array(availableClients.prefix(8)) }
        return Array(availableClients.filter {
            $0.fullName.lowercased().contains(q)
                || ($0.identification ?? "").lowercased().contains(q)
                || ($0.phone ?? "").contains(q)
        }.prefix(12))
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    // Mode toggle: Cliente nuevo vs Cliente existente
                    HStack(spacing: 8) {
                        PolymetFilterChip("Cliente nuevo", selected: !isExistingClient) {
                            isExistingClient = false
                            selectedClient = nil
                        }
                        PolymetFilterChip("Cliente existente", selected: isExistingClient) {
                            isExistingClient = true
                            Task { await loadClientsIfNeeded() }
                        }
                    }

                    if isExistingClient {
                        if let selected = selectedClient {
                            PolymetCard(padding: 14) {
                                HStack(spacing: 10) {
                                    PolymetMedallion(symbol: "person.fill.checkmark", background: IwmPalette.successBg, tint: IwmPalette.successInk, size: 38)
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(selected.fullName)
                                            .font(.subheadline.weight(.bold))
                                            .foregroundStyle(IwmPalette.textPrimary)
                                        let sub = [selected.identification, selected.phone].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
                                        if !sub.isEmpty {
                                            Text(sub)
                                                .font(.caption)
                                                .foregroundStyle(IwmPalette.textMuted)
                                        }
                                    }
                                    Spacer()
                                    Button("Cambiar") {
                                        selectedClient = nil
                                    }
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(IwmPalette.brandInk)
                                }
                            }
                        } else {
                            PolymetSearchBar(text: $clientSearch, placeholder: "Buscar por nombre, cédula o teléfono...")
                            if loadingClients && availableClients.isEmpty {
                                PolymetLoadingView("Cargando clientes...")
                            } else if filteredClients.isEmpty {
                                Text("No se encontraron clientes.")
                                    .font(.caption)
                                    .foregroundStyle(IwmPalette.textMuted)
                                    .padding(.vertical, 6)
                            } else {
                                PolymetCard(padding: 0) {
                                    ForEach(Array(filteredClients.enumerated()), id: \.element.id) { idx, client in
                                        if idx > 0 { Divider().overlay(IwmPalette.borderSoft.opacity(0.7)) }
                                        Button {
                                            selectedClient = client
                                            firstName = client.firstName
                                            lastName = client.lastName
                                            identification = client.identification ?? ""
                                            phone = client.phone ?? ""
                                        } label: {
                                            HStack {
                                                VStack(alignment: .leading, spacing: 2) {
                                                    Text(client.fullName)
                                                        .font(.subheadline.weight(.bold))
                                                        .foregroundStyle(IwmPalette.textPrimary)
                                                    let sub = [client.identification, client.phone].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
                                                    if !sub.isEmpty {
                                                        Text(sub)
                                                            .font(.caption)
                                                            .foregroundStyle(IwmPalette.textMuted)
                                                    }
                                                }
                                                Spacer()
                                                Image(systemName: "chevron.right")
                                                    .font(.caption.weight(.bold))
                                                    .foregroundStyle(IwmPalette.textMuted)
                                            }
                                            .padding(.horizontal, 14)
                                            .padding(.vertical, 10)
                                        }
                                        .buttonStyle(.plain)
                                    }
                                }
                            }
                        }
                    } else {
                        PolymetFormField("Nombre", placeholder: "Nombre del cliente", text: $firstName)
                        PolymetFormField("Apellido", placeholder: "Apellido", text: $lastName)
                        PolymetFormField("Cédula", placeholder: "000-0000000-0", text: $identification)
                        PolymetFormField("Teléfono", placeholder: "809-000-0000", text: $phone)
                    }

                    // Amount + quick chips
                    VStack(alignment: .leading, spacing: 8) {
                        PolymetFormField("Monto solicitado (RD$)", placeholder: "0.00", text: $amountText, isDecimal: true)
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                ForEach(quickAmounts, id: \.self) { amt in
                                    let isSelected = (Double(amountText.replacingOccurrences(of: ",", with: "")) ?? 0) == amt
                                    PolymetFilterChip(IwmFormat.dop(amt, decimals: 0), selected: isSelected) {
                                        amountText = String(Int(amt))
                                    }
                                }
                            }
                        }
                    }

                    PolymetFormField("Referencia", placeholder: "Nombre o nota", text: $reference)
                    PolymetFormField("Descripción", placeholder: "Detalles", text: $description)

                    // Photo attachment with camera
                    PolymetCard(padding: 16) {
                        VStack(alignment: .leading, spacing: 10) {
                            HStack {
                                PolymetMedallion(symbol: "camera.fill", background: IwmPalette.infoBg, tint: IwmPalette.infoInk, size: 36)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("Foto de soporte")
                                        .font(.subheadline.weight(.bold))
                                        .foregroundStyle(IwmPalette.textPrimary)
                                    Text(capturedPhotoData != nil ? "Adjunta" : "Opcional")
                                        .font(.caption)
                                        .foregroundStyle(capturedPhotoData != nil ? IwmPalette.successInk : IwmPalette.textMuted)
                                }
                                Spacer()
                                if capturedPhotoData != nil {
                                    Button {
                                        capturedPhotoData = nil
                                    } label: {
                                        Image(systemName: "trash.fill")
                                            .font(.caption)
                                            .foregroundStyle(IwmPalette.dangerInk)
                                    }
                                    .buttonStyle(.plain)
                                }
                            }

#if canImport(UIKit)
                            if let data = capturedPhotoData, let uiImg = UIImage(data: data) {
                                Image(uiImage: uiImg)
                                    .resizable()
                                    .scaledToFill()
                                    .frame(maxWidth: .infinity)
                                    .frame(height: 150)
                                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                            }
#endif

                            PolymetSecondaryButton(
                                capturedPhotoData != nil ? "Tomar otra foto" : "Adjuntar foto con cámara",
                                symbol: "camera.fill",
                                height: 40
                            ) {
                                showCamera = true
                            }
                        }
                    }

                    if let errorMessage {
                        Text(errorMessage)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(IwmPalette.dangerInk)
                    }

                    PolymetPrimaryButton("Enviar solicitud", symbol: "paperplane.fill", isLoading: isSaving) {
                        save()
                    }
                }
                .padding(18)
            }
            .background(IwmPalette.canvas.ignoresSafeArea())
            .navigationTitle("Nueva solicitud")
            .iwmInlineTitle()
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { dismiss() } } }
#if os(iOS)
            .fullScreenCover(isPresented: $showCamera) {
                IosCameraCaptureSheet(
                    onCaptured: { data in
                        capturedPhotoData = data
                        showCamera = false
                    },
                    onCancel: {
                        showCamera = false
                    }
                )
            }
#else
            .sheet(isPresented: $showCamera) {
                IosCameraCaptureSheet(
                    onCaptured: { data in
                        capturedPhotoData = data
                        showCamera = false
                    },
                    onCancel: {
                        showCamera = false
                    }
                )
            }
#endif
        }
    }

    @MainActor
    private func loadClientsIfNeeded() async {
        if let cached = api.cachedClients?.data, !cached.isEmpty {
            availableClients = cached
            return
        }
        guard availableClients.isEmpty else { return }
        loadingClients = true
        if let res = try? await api.getClients(search: nil, filter: "ALL", take: 100) {
            availableClients = res.data
        }
        loadingClients = false
    }

    private func save() {
        let amt = Double(amountText.replacingOccurrences(of: ",", with: "")) ?? 0
        guard amt > 0 else {
            errorMessage = "Ingresa un monto solicitado válido."
            return
        }

        if isExistingClient {
            guard selectedClient != nil else {
                errorMessage = "Selecciona un cliente existente."
                return
            }
        } else {
            guard firstName.trimmingCharacters(in: .whitespaces).count >= 2,
                  lastName.trimmingCharacters(in: .whitespaces).count >= 2 else {
                errorMessage = "Completa nombre y apellido del cliente."
                return
            }
        }

        let cleanRef = reference.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanDesc = description.trimmingCharacters(in: .whitespacesAndNewlines)
        let body: CreateRequestBody
        if let client = selectedClient, isExistingClient {
            body = CreateRequestBody(
                firstName: client.firstName,
                lastName: client.lastName,
                identification: client.identification,
                phone: client.phone,
                amount: amt,
                description: cleanDesc.isEmpty ? nil : cleanDesc,
                reference: cleanRef.isEmpty ? nil : cleanRef,
                clientId: client.id
            )
        } else {
            let cleanId = identification.trimmingCharacters(in: .whitespacesAndNewlines)
            let cleanPhone = phone.trimmingCharacters(in: .whitespacesAndNewlines)
            body = CreateRequestBody(
                firstName: firstName.trimmingCharacters(in: .whitespacesAndNewlines),
                lastName: lastName.trimmingCharacters(in: .whitespacesAndNewlines),
                identification: cleanId.isEmpty ? nil : cleanId,
                phone: cleanPhone.isEmpty ? nil : cleanPhone,
                amount: amt,
                description: cleanDesc.isEmpty ? nil : cleanDesc,
                reference: cleanRef.isEmpty ? nil : cleanRef,
                clientId: nil
            )
        }

        isSaving = true
        errorMessage = nil
        Task {
            do {
                let created = try await api.createRequest(body)
                if let photo = capturedPhotoData {
                    try await api.uploadRequestPhoto(requestId: created.id, jpegData: photo)
                }
                onSaved()
            } catch {
                errorMessage = error.localizedDescription
                isSaving = false
            }
        }
    }
}

// MARK: - 9. Reports & BCRD Market Rates

struct IwmReportsView: View {
    @ObservedObject var api: IwmApiClient
    @State private var pnl: ProfitLossReport?
    @State private var rates: DrMarketRates?
    @State private var isLoading = true
    @State private var errorMessage: String?

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                if isLoading && pnl == nil && rates == nil {
                    PolymetLoadingView("Cargando reportes...")
                } else if let errorMessage, pnl == nil && rates == nil {
                    PolymetErrorCard(message: errorMessage) { Task { await load() } }
                } else {
                    if let pnl {
                        PolymetHeroCard(colors: [IwmPalette.emeraldHeroStart, IwmPalette.emeraldHeroEnd]) {
                            Text("Utilidad neta")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(.white.opacity(0.9))
                            Text(IwmFormat.dop(pnl.netProfit))
                                .font(.system(size: 27, weight: .heavy, design: .rounded))
                                .monospacedDigit()
                                .foregroundStyle(.white)
                            Text("Ingresos \(IwmFormat.dop(pnl.totalIncome, decimals: 0))")
                                .font(.caption)
                                .foregroundStyle(.white.opacity(0.9))
                        }

                        LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 12) {
                            SummaryMetricTile(label: "Intereses", value: IwmFormat.dop(pnl.interestIncome, decimals: 0), tint: IwmPalette.successInk)
                            SummaryMetricTile(label: "Mora", value: IwmFormat.dop(pnl.lateFeeIncome, decimals: 0), tint: IwmPalette.warningInk)
                            SummaryMetricTile(label: "Inversionistas", value: IwmFormat.dop(pnl.investorExpenses, decimals: 0), tint: IwmPalette.violetInk)
                            SummaryMetricTile(label: "Gastos", value: IwmFormat.dop(pnl.operatingExpenses, decimals: 0), tint: IwmPalette.dangerInk)
                        }
                    }

                    if let rates {
                        VStack(alignment: .leading, spacing: 8) {
                            HStack {
                                Text("TASAS BCRD")
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(IwmPalette.textMuted)
                                Spacer()
                                PolymetStatusPill(rates.sourceLabel, background: IwmPalette.infoBg, foreground: IwmPalette.infoInk)
                            }
                            .padding(.horizontal, 4)

                            LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 12) {
                                SummaryMetricTile(label: "USD compra", value: String(format: "RD$ %.2f", rates.usdBuy), tint: IwmPalette.textPrimary)
                                SummaryMetricTile(label: "USD venta", value: String(format: "RD$ %.2f", rates.usdSell), tint: IwmPalette.textPrimary)
                                SummaryMetricTile(label: "TPM anual", value: String(format: "%.2f%%", rates.tpmAnnual), tint: IwmPalette.brandInk)
                                SummaryMetricTile(label: "Tasa activa", value: String(format: "%.2f%%", rates.activeBankRateAnnual), tint: IwmPalette.brandInk)
                            }

                            PolymetCard(padding: 16) {
                                ReportRow("Inflación interanual", String(format: "%.2f%%", rates.inflationAnnual))
                            }
                        }
                    }
                }
            }
            .padding(16)
        }
        .background(IwmPalette.canvas.ignoresSafeArea())
        .navigationTitle("Reportes")
        .iwmInlineTitle()
        .task { await load() }
        .refreshable { await load() }
    }

    private func load() async {
        isLoading = true
        errorMessage = nil
        let today = IwmFormat.todayIso()
        let first = String(today.prefix(7)) + "-01"
        do {
            pnl = try await api.getProfitLoss(from: first, to: today)
        } catch {
            errorMessage = error.localizedDescription
        }
        rates = try? await api.getMarketRates()
        isLoading = false
    }
}

private struct ReportRow: View {
    let label: String
    let value: String
    init(_ label: String, _ value: String) { self.label = label; self.value = value }
    var body: some View {
        HStack {
            Text(label).font(.subheadline).foregroundStyle(IwmPalette.textSecondary)
            Spacer()
            Text(value).font(.subheadline.weight(.bold)).monospacedDigit().foregroundStyle(IwmPalette.textPrimary)
        }
    }
}

private struct SummaryMetricTile: View {
    let label: String
    let value: String
    let tint: Color

    var body: some View {
        PolymetCard(padding: 16, cornerRadius: 20) {
            VStack(alignment: .leading, spacing: 4) {
                Text(label)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(IwmPalette.textMuted)
                    .lineLimit(1)
                Text(value)
                    .font(.headline.weight(.heavy))
                    .monospacedDigit()
                    .foregroundStyle(tint)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

// MARK: - 10. Settings Center (Impresora, Roles/Permisos, Usuarios, Empresa, Seguridad)

struct IwmSettingsPrinterView: View {
    @ObservedObject var api: IwmApiClient
    @ObservedObject var session: IwmSessionStore
    @ObservedObject var printer: IosPrinterManager
    let isCollector: Bool

    @State private var settings: SystemSettings?
    @State private var feedback: String?
    @State private var feedbackIsError = false
    @State private var isTestingBle = false
    @State private var isTestingOffice = false
    @State private var bridgeStatus: RemotePrintBridgeStatus?
    @State private var isLoadingBridge = false
    @State private var bridgeError: String?

    // Company & Loan Rules
    @State private var companyName = ""
    @State private var companyTaxId = ""
    @State private var companyPhone = ""
    @State private var companyEmail = ""
    @State private var companyAddress = ""
    @State private var graceDaysText = ""
    @State private var earlyPayoffMinDaysText = ""
    @State private var isSavingCompany = false
    @State private var companyFeedback: String?
    @State private var companyError: String?

    // Gemini AI Key
    @State private var geminiKeyInput = ""
    @State private var isSavingGemini = false
    @State private var geminiFeedback: String?

    // Card PIN Vault
    @State private var currentVaultPin = ""
    @State private var newVaultPin = ""
    @State private var isSavingVaultPin = false
    @State private var vaultFeedback: String?
    @State private var vaultError: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                // 1. EQUIPO Y PERMISOS (users.manage)
                if api.can("users.manage") {
                    VStack(alignment: .leading, spacing: 8) {
                        settingsSectionHeader("EQUIPO Y PERMISOS")
                        PolymetCard(padding: 0) {
                            NavigationLink {
                                IwmRolePermissionsView(api: api)
                            } label: {
                                HStack(spacing: 12) {
                                    PolymetMedallion(symbol: "checkmark.shield.fill", background: IwmPalette.primarySoft, tint: IwmPalette.brandInk, size: 38)
                                    Text("Roles y permisos")
                                        .font(.subheadline.weight(.bold))
                                        .foregroundStyle(IwmPalette.textPrimary)
                                    Spacer()
                                    Image(systemName: "chevron.right")
                                        .font(.caption.weight(.bold))
                                        .foregroundStyle(IwmPalette.textMuted)
                                }
                                .padding(.horizontal, 16)
                                .padding(.vertical, 14)
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)

                            Divider()
                                .overlay(IwmPalette.borderSoft.opacity(0.75))
                                .padding(.leading, 66)

                            NavigationLink {
                                IwmUsersManagementView(api: api)
                            } label: {
                                HStack(spacing: 12) {
                                    PolymetMedallion(symbol: "person.2.fill", background: IwmPalette.infoBg, tint: IwmPalette.infoInk, size: 38)
                                    Text("Usuarios")
                                        .font(.subheadline.weight(.bold))
                                        .foregroundStyle(IwmPalette.textPrimary)
                                    Spacer()
                                    Image(systemName: "chevron.right")
                                        .font(.caption.weight(.bold))
                                        .foregroundStyle(IwmPalette.textMuted)
                                }
                                .padding(.horizontal, 16)
                                .padding(.vertical, 14)
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }

                // 2. EMPRESA Y COBRO (settings.manage)
                if api.can("settings.manage") {
                    VStack(alignment: .leading, spacing: 8) {
                        settingsSectionHeader("EMPRESA Y COBRO")
                        PolymetCard(padding: 16) {
                            VStack(alignment: .leading, spacing: 12) {
                                PolymetFormField("Empresa", placeholder: "Nombre comercial", text: $companyName)

                                HStack(spacing: 12) {
                                    PolymetFormField("Teléfono", placeholder: "809-000-0000", text: $companyPhone)
                                    PolymetFormField("RNC", placeholder: "000-0000000-0", text: $companyTaxId)
                                }

                                PolymetFormField("Correo", placeholder: "contacto@empresa.com", text: $companyEmail)
                                PolymetFormField("Dirección", placeholder: "Dirección", text: $companyAddress)

                                HStack(spacing: 12) {
                                    PolymetFormField("Gracia (días)", placeholder: "0", text: $graceDaysText, isDecimal: true)
                                    PolymetFormField("Interés mín. (días)", placeholder: "0", text: $earlyPayoffMinDaysText, isDecimal: true)
                                }

                                if let companyError {
                                    Text(companyError)
                                        .font(.caption.weight(.semibold))
                                        .foregroundStyle(IwmPalette.dangerInk)
                                }
                                if let companyFeedback {
                                    Text(companyFeedback)
                                        .font(.caption.weight(.semibold))
                                        .foregroundStyle(IwmPalette.successInk)
                                }

                                PolymetPrimaryButton("Guardar", symbol: "checkmark.circle.fill", height: 42, isLoading: isSavingCompany) {
                                    saveCompanySettings()
                                }
                            }
                        }
                    }

                    // 3. SEGURIDAD Y LECTURA (settings.manage)
                    VStack(alignment: .leading, spacing: 8) {
                        settingsSectionHeader("SEGURIDAD Y LECTURA")
                        PolymetCard(padding: 16) {
                            VStack(alignment: .leading, spacing: 14) {
                                // Clave de lectura de vouchers
                                VStack(alignment: .leading, spacing: 10) {
                                    HStack {
                                        Text("Clave de lectura")
                                            .font(.subheadline.weight(.bold))
                                            .foregroundStyle(IwmPalette.textPrimary)
                                        Spacer()
                                        PolymetStatusPill(
                                            settings?.hasGeminiApiKey == true ? "Activa" : "Pendiente",
                                            background: settings?.hasGeminiApiKey == true ? IwmPalette.successBg : IwmPalette.warningBg,
                                            foreground: settings?.hasGeminiApiKey == true ? IwmPalette.successInk : IwmPalette.warningInk
                                        )
                                    }

                                    PolymetFormField("Vouchers", placeholder: "Clave API", text: $geminiKeyInput)

                                    PolymetPrimaryButton(
                                        "Guardar clave",
                                        symbol: "checkmark.shield.fill",
                                        height: 40,
                                        isLoading: isSavingGemini,
                                        isDisabled: geminiKeyInput.trimmingCharacters(in: .whitespacesAndNewlines).count < 16
                                    ) {
                                        isSavingGemini = true
                                        geminiFeedback = nil
                                        let key = geminiKeyInput.trimmingCharacters(in: .whitespacesAndNewlines)
                                        Task {
                                            do {
                                                _ = try await api.updateGeminiApiKey(key)
                                                geminiKeyInput = ""
                                                settings = try? await api.getSettings()
                                                geminiFeedback = "Clave guardada."
                                            } catch {
                                                geminiFeedback = error.localizedDescription
                                            }
                                            isSavingGemini = false
                                        }
                                    }

                                    if let geminiFeedback {
                                        Text(geminiFeedback)
                                            .font(.caption.weight(.semibold))
                                            .foregroundStyle(IwmPalette.brandInk)
                                    }
                                }

                                Divider().overlay(IwmPalette.borderSoft.opacity(0.75))

                                // PIN de bóveda
                                VStack(alignment: .leading, spacing: 10) {
                                    HStack {
                                        Text("Bóveda de PIN")
                                            .font(.subheadline.weight(.bold))
                                            .foregroundStyle(IwmPalette.textPrimary)
                                        Spacer()
                                        PolymetStatusPill(
                                            settings?.hasCardPinVault == true ? "Activa" : "Pendiente",
                                            background: settings?.hasCardPinVault == true ? IwmPalette.successBg : IwmPalette.warningBg,
                                            foreground: settings?.hasCardPinVault == true ? IwmPalette.successInk : IwmPalette.warningInk
                                        )
                                    }

                                    HStack(spacing: 12) {
                                        VStack(alignment: .leading, spacing: 6) {
                                            Text("PIN actual")
                                                .font(.caption.weight(.bold))
                                                .foregroundStyle(IwmPalette.textSecondary)
                                            SecureField("••••", text: $currentVaultPin)
                                                .font(.subheadline.weight(.medium))
                                                .foregroundStyle(IwmPalette.textPrimary)
#if os(iOS)
                                                .keyboardType(.numberPad)
#endif
                                                .padding(.horizontal, 14)
                                                .frame(height: 44)
                                                .background(IwmPalette.surfaceSubtle, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                                                .overlay { RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(IwmPalette.borderSoft, lineWidth: 1) }
                                        }

                                        VStack(alignment: .leading, spacing: 6) {
                                            Text("Nuevo PIN")
                                                .font(.caption.weight(.bold))
                                                .foregroundStyle(IwmPalette.textSecondary)
                                            SecureField("4–8 dígitos", text: $newVaultPin)
                                                .font(.subheadline.weight(.medium))
                                                .foregroundStyle(IwmPalette.textPrimary)
#if os(iOS)
                                                .keyboardType(.numberPad)
#endif
                                                .padding(.horizontal, 14)
                                                .frame(height: 44)
                                                .background(IwmPalette.surfaceSubtle, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                                                .overlay { RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(IwmPalette.borderSoft, lineWidth: 1) }
                                        }
                                    }

                                    if let vaultError {
                                        Text(vaultError)
                                            .font(.caption.weight(.semibold))
                                            .foregroundStyle(IwmPalette.dangerInk)
                                    }
                                    if let vaultFeedback {
                                        Text(vaultFeedback)
                                            .font(.caption.weight(.semibold))
                                            .foregroundStyle(IwmPalette.successInk)
                                    }

                                    PolymetPrimaryButton("Actualizar PIN", symbol: "key.fill", height: 40, isLoading: isSavingVaultPin) {
                                        saveVaultPin()
                                    }
                                }
                            }
                        }
                    }
                }

                // 4. IMPRESORA (All roles)
                VStack(alignment: .leading, spacing: 8) {
                    settingsSectionHeader("IMPRESORA")
                    PolymetCard(padding: 16) {
                        VStack(alignment: .leading, spacing: 14) {
                            HStack(spacing: 12) {
                                PolymetMedallion(
                                    symbol: session.printMode.symbol,
                                    background: IwmPalette.primarySoft,
                                    tint: IwmPalette.brandInk,
                                    size: 40
                                )
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("Destino de impresión")
                                        .font(.subheadline.weight(.bold))
                                        .foregroundStyle(IwmPalette.textPrimary)
                                    Text(session.printMode.label)
                                        .font(.caption)
                                        .foregroundStyle(IwmPalette.textMuted)
                                }
                                Spacer()
                            }

                            // Print mode selector
                            HStack(spacing: 8) {
                                ForEach(IwmPrintMode.allCases) { mode in
                                    printModeButton(mode)
                                }
                            }

                            Divider().overlay(IwmPalette.borderSoft.opacity(0.75))

                            switch session.printMode {
                            case .officePc:
                                officePcPrinterSection
                            case .bluetooth:
                                bluetoothPrinterSection
                            case .airprint:
                                airPrintSection
                            }

                            if let feedback {
                                Text(feedback)
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(feedbackIsError ? IwmPalette.dangerInk : IwmPalette.brandInk)
                            }
                        }
                    }
                }

                // 5. CUENTA
                VStack(alignment: .leading, spacing: 8) {
                    settingsSectionHeader("CUENTA")
                    PolymetCard(padding: 16) {
                        VStack(spacing: 10) {
                            ReportRow("Usuario", session.user?.name ?? "Usuario")
                            ReportRow("Rol", session.user?.roleLabel ?? "Usuario")
                        }
                    }
                    PolymetSecondaryButton("Cerrar sesión", symbol: "rectangle.portrait.and.arrow.right") {
                        Task { await api.logout() }
                    }
                }
            }
            .padding(16)
        }
        .background(IwmPalette.canvas.ignoresSafeArea())
        .navigationTitle("Configuración")
        .iwmInlineTitle()
        .task {
            await loadBridgeStatus()
            if api.can("settings.manage") {
                if let cached = api.cachedSettings {
                    applySettings(cached)
                }
                if let refreshed = try? await api.getSettings() {
                    applySettings(refreshed)
                }
            }
        }
    }

    @ViewBuilder
    private var officePcPrinterSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 8) {
                    if let status = bridgeStatus {
                        PolymetStatusPill(
                            status.online ? "En línea" : "Desconectada",
                            background: status.online ? IwmPalette.successBg : IwmPalette.warningBg,
                            foreground: status.online ? IwmPalette.successInk : IwmPalette.warningInk
                        )
                    } else if isLoadingBridge {
                        ProgressView().scaleEffect(0.8)
                    } else {
                        PolymetStatusPill(
                            "Sin datos",
                            background: IwmPalette.surfaceMuted,
                            foreground: IwmPalette.textSecondary
                        )
                    }
                    Spacer()
                    Button {
                        Task { await loadBridgeStatus() }
                    } label: {
                        HStack(spacing: 4) {
                            Image(systemName: "arrow.clockwise")
                                .font(.caption2.weight(.bold))
                            Text("Actualizar")
                                .font(.caption.weight(.semibold))
                        }
                        .foregroundStyle(IwmPalette.brandInk)
                        .padding(.horizontal, 10)
                        .padding(.vertical, 6)
                        .background(IwmPalette.primarySoft, in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .disabled(isLoadingBridge)
                }

                if let status = bridgeStatus, status.online, let bridge = status.activeBridge {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(bridge.name)
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(IwmPalette.textPrimary)
                        if let receiptPrinter = bridge.receiptPrinter, !receiptPrinter.isEmpty {
                            Text("Impresora: \(receiptPrinter)")
                                .font(.caption)
                                .foregroundStyle(IwmPalette.textSecondary)
                        }
                    }
                } else {
                    Text("Abre la app en la computadora de la oficina.")
                        .font(.caption)
                        .foregroundStyle(IwmPalette.textMuted)
                }

                if let bridgeError {
                    Text(bridgeError)
                        .font(.caption2.weight(.medium))
                        .foregroundStyle(IwmPalette.dangerInk)
                }
            }
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(IwmPalette.surfaceSubtle, in: RoundedRectangle(cornerRadius: 14, style: .continuous))

            PolymetPrimaryButton(
                "Imprimir prueba en PC",
                symbol: "printer.fill",
                height: 44,
                isLoading: isTestingOffice
            ) {
                Task { await testOfficePrint() }
            }
        }
    }

    @ViewBuilder
    private var bluetoothPrinterSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(session.printerName ?? "Sin impresora Bluetooth guardada")
                .font(.caption)
                .foregroundStyle(IwmPalette.textMuted)

            HStack(spacing: 10) {
                paperWidthButton("58 mm", widthChars: 32)
                paperWidthButton("80 mm", widthChars: 48)
            }

            PolymetPrimaryButton(
                printer.isScanning ? "Detener búsqueda" : "Buscar Bluetooth",
                symbol: "dot.radiowaves.left.and.right",
                height: 42
            ) {
                if printer.isScanning { printer.stopScan() } else { printer.startScan() }
            }

            if let msg = printer.statusMessage {
                Text(msg).font(.caption).foregroundStyle(IwmPalette.textMuted)
            }

            if !printer.discoveredPrinters.isEmpty {
                VStack(spacing: 6) {
                    ForEach(printer.discoveredPrinters) { dev in
                        Button {
                            session.savePrinter(identifier: dev.id, name: dev.name, widthChars: session.printerWidthChars)
                            printer.stopScan()
                            feedbackIsError = false
                            feedback = "Guardada: \(dev.name)"
                        } label: {
                            HStack {
                                Image(systemName: "printer.dotmatrix")
                                    .foregroundStyle(IwmPalette.brandInk)
                                Text(dev.name)
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(IwmPalette.textPrimary)
                                Spacer()
                                if session.printerIdentifier == dev.id {
                                    Image(systemName: "checkmark.circle.fill")
                                        .foregroundStyle(IwmPalette.actionPrimary)
                                }
                            }
                            .padding(10)
                            .background(IwmPalette.surfaceSubtle, in: RoundedRectangle(cornerRadius: 12))
                        }
                        .buttonStyle(.plain)
                    }
                }
            }

            if let printerId = session.printerIdentifier {
                PolymetSecondaryButton(isTestingBle ? "Imprimiendo…" : "Imprimir prueba Bluetooth", symbol: "checkmark.seal.fill", height: 42) {
                    guard !isTestingBle else { return }
                    isTestingBle = true
                    feedback = nil
                    feedbackIsError = false
                    let bytes = IosEscPosFormatter.testReceiptEscPos(
                        companyName: settings?.companyName ?? "Inversiones Willians Marte",
                        printerName: session.printerName ?? "Bluetooth",
                        widthChars: session.printerWidthChars
                    )
                    Task {
                        do {
                            try await printer.printEscPos(targetId: printerId, data: bytes)
                            feedback = "Prueba de impresión · OK"
                        } catch {
                            feedbackIsError = true
                            feedback = error.localizedDescription
                        }
                        isTestingBle = false
                    }
                }
                .disabled(isTestingBle)
            }
        }
    }

    @ViewBuilder
    private var airPrintSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Imprime usando el selector AirPrint del iPhone.")
                .font(.caption)
                .foregroundStyle(IwmPalette.textMuted)
            PolymetPrimaryButton("Imprimir prueba con AirPrint", symbol: "printer", height: 42) {
                let html = IosReceiptHtmlBuilder.testTicket(
                    deviceName: "iPhone (AirPrint)",
                    companyName: settings?.companyName ?? "Inversiones Willians Marte"
                )
                printer.printAirPrintHtml(title: "Prueba IWM", html: html)
            }
        }
    }

    private func printModeButton(_ mode: IwmPrintMode) -> some View {
        let isSelected = session.printMode == mode
        return Button {
            session.printMode = mode
            feedback = nil
            feedbackIsError = false
            if mode == .officePc {
                Task { await loadBridgeStatus() }
            }
        } label: {
            VStack(spacing: 4) {
                Image(systemName: mode.symbol)
                    .font(.caption.weight(.bold))
                Text(mode.label)
                    .font(.caption2.weight(.bold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .foregroundStyle(isSelected ? IwmPalette.actionForeground : IwmPalette.textSecondary)
            .frame(maxWidth: .infinity)
            .frame(height: 52)
            .background(
                isSelected ? IwmPalette.actionPrimary : IwmPalette.surfaceSubtle,
                in: RoundedRectangle(cornerRadius: 12, style: .continuous)
            )
            .overlay {
                if !isSelected {
                    RoundedRectangle(cornerRadius: 12, style: .continuous)
                        .stroke(IwmPalette.borderSoft, lineWidth: 1)
                }
            }
        }
        .buttonStyle(.plain)
    }

    @MainActor
    private func loadBridgeStatus() async {
        isLoadingBridge = true
        bridgeError = nil
        do {
            bridgeStatus = try await api.getPrintBridgeStatus()
        } catch {
            bridgeError = error.localizedDescription
        }
        isLoadingBridge = false
    }

    @MainActor
    private func testOfficePrint() async {
        isTestingOffice = true
        feedback = nil
        feedbackIsError = false
        let html = IosReceiptHtmlBuilder.testTicket(
            deviceName: "iPhone (\(session.user?.firstName ?? "IWM"))",
            companyName: settings?.companyName ?? "Inversiones Willians Marte"
        )
        do {
            feedback = try await api.sendToOfficePrinterAndConfirm(
                title: "Prueba iPhone IWM",
                kind: "RECEIPT_THERMAL",
                html: html
            )
            await loadBridgeStatus()
        } catch {
            feedbackIsError = true
            feedback = error.localizedDescription
        }
        isTestingOffice = false
    }

    private func settingsSectionHeader(_ title: String) -> some View {
        Text(title)
            .font(.caption.weight(.bold))
            .foregroundStyle(IwmPalette.textMuted)
            .padding(.horizontal, 4)
    }

    private func paperWidthButton(_ title: String, widthChars: Int) -> some View {
        let isSelected = session.printerWidthChars == widthChars
        return Button {
            session.printerWidthChars = widthChars
        } label: {
            Text(title)
                .font(.caption.weight(.bold))
                .foregroundStyle(isSelected ? IwmPalette.actionForeground : IwmPalette.textSecondary)
                .frame(maxWidth: .infinity)
                .frame(height: 36)
                .background(
                    isSelected ? IwmPalette.actionPrimary : IwmPalette.surfaceSubtle,
                    in: RoundedRectangle(cornerRadius: 12, style: .continuous)
                )
                .overlay {
                    if !isSelected {
                        RoundedRectangle(cornerRadius: 12, style: .continuous)
                            .stroke(IwmPalette.borderSoft, lineWidth: 1)
                    }
                }
        }
        .buttonStyle(.plain)
    }

    private func applySettings(_ s: SystemSettings) {
        settings = s
        companyName = s.companyName
        companyTaxId = s.companyTaxId ?? ""
        companyPhone = s.companyPhone ?? ""
        companyEmail = s.companyEmail ?? ""
        companyAddress = s.companyAddress ?? ""
        graceDaysText = "\(s.graceDays)"
        earlyPayoffMinDaysText = "\(s.earlyPayoffMinInterestDays)"
    }

    private func saveCompanySettings() {
        let trimmedName = companyName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedName.isEmpty else {
            companyError = "El nombre de la empresa es obligatorio."
            return
        }
        let grace = Int(graceDaysText.trimmingCharacters(in: .whitespacesAndNewlines)) ?? 0
        let early = Int(earlyPayoffMinDaysText.trimmingCharacters(in: .whitespacesAndNewlines)) ?? 0
        isSavingCompany = true
        companyError = nil
        companyFeedback = nil
        let body = UpdateSettingsBody(
            companyName: trimmedName,
            companyTaxId: companyTaxId.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : companyTaxId.trimmingCharacters(in: .whitespacesAndNewlines),
            companyEmail: companyEmail.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : companyEmail.trimmingCharacters(in: .whitespacesAndNewlines),
            companyPhone: companyPhone.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : companyPhone.trimmingCharacters(in: .whitespacesAndNewlines),
            companyAddress: companyAddress.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : companyAddress.trimmingCharacters(in: .whitespacesAndNewlines),
            graceDays: max(0, grace),
            earlyPayoffMinInterestDays: max(0, early)
        )
        Task {
            do {
                let updated = try await api.updateSettings(body)
                applySettings(updated)
                companyFeedback = "Guardado."
            } catch {
                companyError = error.localizedDescription
            }
            isSavingCompany = false
        }
    }

    private func saveVaultPin() {
        let cleanNew = newVaultPin.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanCurrent = currentVaultPin.trimmingCharacters(in: .whitespacesAndNewlines)
        guard cleanNew.count >= 4, cleanNew.count <= 8, cleanNew.allSatisfy(\.isNumber) else {
            vaultError = "Usa entre 4 y 8 dígitos."
            return
        }
        isSavingVaultPin = true
        vaultError = nil
        vaultFeedback = nil
        Task {
            do {
                try await api.updateCardPinVault(currentPin: cleanCurrent.isEmpty ? nil : cleanCurrent, newPin: cleanNew)
                currentVaultPin = ""
                newVaultPin = ""
                settings = try? await api.getSettings()
                vaultFeedback = "PIN actualizado."
            } catch {
                vaultError = error.localizedDescription
            }
            isSavingVaultPin = false
        }
    }
}

// MARK: - 11. Role Permissions Management (Permisos por rol)

struct IwmRolePermissionsView: View {
    @ObservedObject var api: IwmApiClient

    @State private var selectedRole: String = "SECRETARIA"
    @State private var templates: [String: [String: Bool]] = [:]
    @State private var defaults: [String: [String: Bool]] = [:]
    @State private var draftPermissions: [String: Bool] = [:]
    @State private var applyMode: String = "future_and_unmodified"

    @State private var isLoading = true
    @State private var isSaving = false
    @State private var errorMessage: String?
    @State private var feedbackMessage: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                // Role selector
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(IwmPermissionCatalog.editableRoles, id: \.code) { role in
                            PolymetFilterChip(role.label, selected: selectedRole == role.code) {
                                selectedRole = role.code
                                loadRoleIntoDraft(role.code)
                                feedbackMessage = nil
                                errorMessage = nil
                            }
                        }
                    }
                }

                // Apply mode selector
                PolymetCard(padding: 16) {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Aplicación")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(IwmPalette.textSecondary)
                        HStack(spacing: 8) {
                            PolymetFilterChip("Sin personalizar", selected: applyMode == "future_and_unmodified") {
                                applyMode = "future_and_unmodified"
                            }
                            PolymetFilterChip("Todo el rol", selected: applyMode == "reset_all_role_users") {
                                applyMode = "reset_all_role_users"
                            }
                        }
                    }
                }

                if let errorMessage {
                    Text(errorMessage)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(IwmPalette.dangerInk)
                        .padding(12)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(IwmPalette.dangerBg, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                }

                if let feedbackMessage {
                    Text(feedbackMessage)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(IwmPalette.successInk)
                        .padding(12)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(IwmPalette.successBg, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                }

                if isLoading && templates.isEmpty {
                    PolymetLoadingView("Cargando permisos...")
                } else {
                    ForEach(IwmPermissionCatalog.modules) { module in
                        let activeCount = module.permissions.filter { draftPermissions[$0.key] == true }.count
                        PolymetCard(padding: 16) {
                            VStack(alignment: .leading, spacing: 10) {
                                HStack {
                                    Text(module.label)
                                        .font(.subheadline.weight(.heavy))
                                        .foregroundStyle(IwmPalette.textPrimary)
                                    Spacer()
                                    PolymetStatusPill(
                                        "\(activeCount)/\(module.permissions.count)",
                                        background: activeCount > 0 ? IwmPalette.primarySoft : IwmPalette.surfaceMuted,
                                        foreground: activeCount > 0 ? IwmPalette.brandInk : IwmPalette.textSecondary
                                    )
                                }

                                ForEach(Array(module.permissions.enumerated()), id: \.element.id) { idx, perm in
                                    if idx > 0 { Divider().overlay(IwmPalette.borderSoft.opacity(0.6)) }
                                    Toggle(isOn: Binding(
                                        get: { draftPermissions[perm.key] ?? false },
                                        set: { draftPermissions[perm.key] = $0 }
                                    )) {
                                        VStack(alignment: .leading, spacing: 2) {
                                            Text(perm.label)
                                                .font(.subheadline.weight(.semibold))
                                                .foregroundStyle(IwmPalette.textPrimary)
                                            Text(perm.description)
                                                .font(.caption2)
                                                .foregroundStyle(IwmPalette.textMuted)
                                        }
                                    }
                                    .tint(IwmPalette.actionPrimary)
                                }
                            }
                        }
                    }

                    PolymetPrimaryButton(
                        "Guardar plantilla",
                        symbol: "checkmark.shield.fill",
                        isLoading: isSaving
                    ) {
                        saveTemplate()
                    }
                    .padding(.top, 4)
                }
            }
            .padding(16)
        }
        .background(IwmPalette.canvas.ignoresSafeArea())
        .navigationTitle("Roles y permisos")
        .iwmInlineTitle()
        .task { await loadTemplates() }
    }

    @MainActor
    private func loadTemplates() async {
        isLoading = true
        errorMessage = nil
        do {
            let res = try await api.getRoleTemplates()
            templates = res.templates
            defaults = res.defaults
            loadRoleIntoDraft(selectedRole)
        } catch {
            errorMessage = error.localizedDescription
            loadRoleIntoDraft(selectedRole)
        }
        isLoading = false
    }

    private func loadRoleIntoDraft(_ role: String) {
        let base = templates[role] ?? defaults[role] ?? IwmPermissionCatalog.defaults(for: role)
        var merged = IwmPermissionCatalog.defaults(for: role)
        for (k, v) in base {
            merged[k] = v
        }
        draftPermissions = merged
    }

    private func saveTemplate() {
        isSaving = true
        errorMessage = nil
        feedbackMessage = nil
        Task {
            do {
                let updated = try await api.updateRoleTemplate(role: selectedRole, permissions: draftPermissions, applyMode: applyMode)
                templates = updated.templates
                defaults = updated.defaults
                loadRoleIntoDraft(selectedRole)
                feedbackMessage = "Plantilla de \(IwmUserRole.displayName(selectedRole)) guardada."
            } catch {
                errorMessage = error.localizedDescription
            }
            isSaving = false
        }
    }
}

// MARK: - 12. Users & Team Management (Usuarios y equipo)

struct IwmUsersManagementView: View {
    @ObservedObject var api: IwmApiClient

    @State private var users: [ManagedUserItem] = []
    @State private var isLoading = true
    @State private var errorMessage: String?
    @State private var showingCreate = false
    @State private var editingUser: ManagedUserItem?

    var body: some View {
        ScrollView {
            VStack(spacing: 12) {
                if isLoading && users.isEmpty {
                    PolymetLoadingView("Cargando usuarios...")
                } else if let errorMessage, users.isEmpty {
                    PolymetErrorCard(message: errorMessage) { Task { await load() } }
                } else if users.isEmpty {
                    PolymetEmptyCard(symbol: "person.2", title: "Sin usuarios", subtitle: "")
                } else {
                    ForEach(users) { user in
                        Button {
                            editingUser = user
                        } label: {
                            PolymetCard(padding: 16) {
                                HStack(spacing: 12) {
                                    ZStack {
                                        Circle()
                                            .fill(user.active ? IwmPalette.primarySoft : IwmPalette.surfaceMuted)
                                            .frame(width: 42, height: 42)
                                        Text(IwmFormat.initials(user.name))
                                            .font(.caption.weight(.heavy))
                                            .foregroundStyle(user.active ? IwmPalette.brandInk : IwmPalette.textMuted)
                                    }

                                    VStack(alignment: .leading, spacing: 3) {
                                        HStack(spacing: 6) {
                                            Text(user.name)
                                                .font(.subheadline.weight(.bold))
                                                .foregroundStyle(IwmPalette.textPrimary)
                                                .lineLimit(1)
                                            PolymetStatusPill(
                                                user.active ? "Activo" : "Inactivo",
                                                background: user.active ? IwmPalette.successBg : IwmPalette.dangerBg,
                                                foreground: user.active ? IwmPalette.successInk : IwmPalette.dangerInk
                                            )
                                        }
                                        Text("@\(user.username)")
                                            .font(.caption)
                                            .foregroundStyle(IwmPalette.textMuted)
                                        HStack(spacing: 8) {
                                            PolymetStatusPill(user.roleLabel, background: IwmPalette.infoBg, foreground: IwmPalette.infoInk)
                                            Text("\(user.activePermissionsCount)/\(user.totalPermissionsCount) permisos")
                                                .font(.caption2.weight(.semibold))
                                                .foregroundStyle(IwmPalette.textSecondary)
                                        }
                                    }
                                    Spacer()
                                    Image(systemName: "chevron.right")
                                        .font(.caption.weight(.bold))
                                        .foregroundStyle(IwmPalette.textMuted)
                                }
                            }
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            .padding(16)
        }
        .background(IwmPalette.canvas.ignoresSafeArea())
        .navigationTitle("Usuarios")
        .iwmInlineTitle()
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button { showingCreate = true } label: {
                    Image(systemName: "plus.circle.fill")
                }
            }
        }
        .sheet(isPresented: $showingCreate) {
            CreateUserSheet(api: api) {
                showingCreate = false
                Task { await load() }
            }
        }
        .sheet(item: $editingUser) { user in
            EditUserPermissionsSheet(api: api, user: user) {
                editingUser = nil
                Task { await load() }
            }
        }
        .task { await load() }
        .refreshable { await load() }
    }

    @MainActor
    private func load() async {
        let hasVisible = !users.isEmpty
        isLoading = !hasVisible
        if !hasVisible { errorMessage = nil }
        do {
            users = try await api.getUsers()
            errorMessage = nil
        } catch {
            if users.isEmpty { errorMessage = error.localizedDescription }
        }
        isLoading = false
    }
}

private struct CreateUserSheet: View {
    @ObservedObject var api: IwmApiClient
    let onSaved: () -> Void
    @Environment(\.dismiss) private var dismiss

    @State private var name = ""
    @State private var username = ""
    @State private var password = ""
    @State private var selectedRole = "COLLECTOR"
    @State private var isSaving = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    PolymetFormField("Nombre completo", placeholder: "Ej. Juan Pérez", text: $name)
                    VStack(alignment: .leading, spacing: 6) {
                        Text("Usuario")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(IwmPalette.textSecondary)
                        TextField("ej. juan.perez", text: $username)
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(IwmPalette.textPrimary)
#if os(iOS)
                            .textInputAutocapitalization(.never)
#endif
                            .autocorrectionDisabled()
                            .padding(.horizontal, 14)
                            .frame(height: 44)
                            .background(IwmPalette.surfaceSubtle, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                            .overlay { RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(IwmPalette.borderSoft, lineWidth: 1) }
                    }

                    VStack(alignment: .leading, spacing: 6) {
                        Text("Contraseña (mínimo 10 caracteres)")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(IwmPalette.textSecondary)
                        SecureField("••••••••••", text: $password)
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(IwmPalette.textPrimary)
                            .padding(.horizontal, 14)
                            .frame(height: 44)
                            .background(IwmPalette.surfaceSubtle, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                            .overlay { RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(IwmPalette.borderSoft, lineWidth: 1) }
                    }

                    VStack(alignment: .leading, spacing: 8) {
                        Text("Rol")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(IwmPalette.textSecondary)
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                ForEach(IwmPermissionCatalog.editableRoles, id: \.code) { role in
                                    PolymetFilterChip(role.label, selected: selectedRole == role.code) {
                                        selectedRole = role.code
                                    }
                                }
                            }
                        }
                    }

                    if let errorMessage {
                        Text(errorMessage)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(IwmPalette.dangerInk)
                    }

                    PolymetPrimaryButton("Crear usuario", symbol: "person.badge.plus", isLoading: isSaving) {
                        save()
                    }
                }
                .padding(18)
            }
            .background(IwmPalette.canvas.ignoresSafeArea())
            .navigationTitle("Nuevo usuario")
            .iwmInlineTitle()
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { dismiss() } } }
        }
    }

    private func save() {
        let cleanName = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanUser = username.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard cleanName.count >= 2 else { errorMessage = "Ingresa el nombre completo."; return }
        guard cleanUser.count >= 3 else { errorMessage = "El usuario debe tener al menos 3 caracteres."; return }
        guard password.count >= 10 else { errorMessage = "La contraseña debe tener al menos 10 caracteres."; return }

        isSaving = true
        errorMessage = nil
        let body = CreateUserBody(name: cleanName, username: cleanUser, password: password, role: selectedRole)
        Task {
            do {
                _ = try await api.createUser(body)
                onSaved()
            } catch {
                errorMessage = error.localizedDescription
                isSaving = false
            }
        }
    }
}

private struct EditUserPermissionsSheet: View {
    @ObservedObject var api: IwmApiClient
    let user: ManagedUserItem
    let onSaved: () -> Void
    @Environment(\.dismiss) private var dismiss

    @State private var name: String = ""
    @State private var role: String = "COLLECTOR"
    @State private var newPassword: String = ""
    @State private var isActive: Bool = true
    @State private var permissions: [String: Bool] = [:]

    @State private var isSaving = false
    @State private var isTogglingActive = false
    @State private var errorMessage: String?
    @State private var feedbackMessage: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    // Status & Toggle Active
                    PolymetCard(padding: 16) {
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("@\(user.username)")
                                    .font(.subheadline.weight(.bold))
                                    .foregroundStyle(IwmPalette.textPrimary)
                                Text(isActive ? "Activa" : "Inactiva")
                                    .font(.caption)
                                    .foregroundStyle(isActive ? IwmPalette.successInk : IwmPalette.dangerInk)
                            }
                            Spacer()
                            PolymetSecondaryButton(isActive ? "Desactivar" : "Activar", height: 36) {
                                toggleActive()
                            }
                            .frame(width: 112)
                            .disabled(isTogglingActive)
                        }
                    }

                    // Basic Info
                    PolymetFormField("Nombre", placeholder: "Nombre completo", text: $name)

                    VStack(alignment: .leading, spacing: 6) {
                        Text("Nueva contraseña")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(IwmPalette.textSecondary)
                        SecureField("Opcional", text: $newPassword)
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(IwmPalette.textPrimary)
                            .padding(.horizontal, 14)
                            .frame(height: 44)
                            .background(IwmPalette.surfaceSubtle, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                            .overlay { RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(IwmPalette.borderSoft, lineWidth: 1) }
                    }

                    VStack(alignment: .leading, spacing: 8) {
                        Text("Rol")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(IwmPalette.textSecondary)
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                ForEach(IwmPermissionCatalog.editableRoles, id: \.code) { item in
                                    PolymetFilterChip(item.label, selected: role == item.code) {
                                        role = item.code
                                    }
                                }
                            }
                        }
                    }

                    // Individual permissions grouped by module
                    if IwmUserRole.from(user.role) != .admin {
                        ForEach(IwmPermissionCatalog.modules) { module in
                            let activeCount = module.permissions.filter { permissions[$0.key] == true }.count
                            PolymetCard(padding: 14) {
                                VStack(alignment: .leading, spacing: 10) {
                                    HStack {
                                        Text(module.label)
                                            .font(.subheadline.weight(.heavy))
                                            .foregroundStyle(IwmPalette.textPrimary)
                                        Spacer()
                                        PolymetStatusPill(
                                            "\(activeCount)/\(module.permissions.count)",
                                            background: activeCount > 0 ? IwmPalette.primarySoft : IwmPalette.surfaceMuted,
                                            foreground: activeCount > 0 ? IwmPalette.brandInk : IwmPalette.textSecondary
                                        )
                                    }

                                    ForEach(Array(module.permissions.enumerated()), id: \.element.id) { idx, perm in
                                        if idx > 0 { Divider().overlay(IwmPalette.borderSoft.opacity(0.6)) }
                                        Toggle(isOn: Binding(
                                            get: { permissions[perm.key] ?? false },
                                            set: { permissions[perm.key] = $0 }
                                        )) {
                                            VStack(alignment: .leading, spacing: 2) {
                                                Text(perm.label)
                                                    .font(.subheadline.weight(.semibold))
                                                    .foregroundStyle(IwmPalette.textPrimary)
                                                Text(perm.description)
                                                    .font(.caption2)
                                                    .foregroundStyle(IwmPalette.textMuted)
                                            }
                                        }
                                        .tint(IwmPalette.actionPrimary)
                                    }
                                }
                            }
                        }
                    } else {
                        PolymetCard(padding: 16) {
                            Text("Acceso total")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(IwmPalette.textSecondary)
                        }
                    }

                    if let errorMessage {
                        Text(errorMessage)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(IwmPalette.dangerInk)
                    }
                    if let feedbackMessage {
                        Text(feedbackMessage)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(IwmPalette.successInk)
                    }

                    PolymetPrimaryButton("Guardar cambios", symbol: "checkmark.circle.fill", isLoading: isSaving) {
                        saveChanges()
                    }
                }
                .padding(18)
            }
            .background(IwmPalette.canvas.ignoresSafeArea())
            .navigationTitle(user.name)
            .iwmInlineTitle()
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cerrar") { dismiss() } } }
            .onAppear {
                name = user.name
                role = user.role
                isActive = user.active
                var merged = IwmPermissionCatalog.defaults(for: user.role)
                for (k, v) in user.permissions {
                    merged[k] = v
                }
                permissions = merged
            }
        }
    }

    private func toggleActive() {
        isTogglingActive = true
        errorMessage = nil
        feedbackMessage = nil
        Task {
            do {
                let updated = try await api.toggleUserActive(id: user.id)
                isActive = updated.active
                feedbackMessage = updated.active ? "Usuario activado." : "Usuario desactivado."
            } catch {
                errorMessage = error.localizedDescription
            }
            isTogglingActive = false
        }
    }

    private func saveChanges() {
        let cleanName = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard cleanName.count >= 2 else { errorMessage = "El nombre es obligatorio."; return }
        if !newPassword.isEmpty && newPassword.count < 10 {
            errorMessage = "La nueva contraseña debe tener al menos 10 caracteres."
            return
        }

        isSaving = true
        errorMessage = nil
        feedbackMessage = nil
        let isUserAdmin = IwmUserRole.from(user.role) == .admin
        let body = UpdateUserBody(
            name: cleanName,
            role: isUserAdmin ? nil : role,
            password: newPassword.isEmpty ? nil : newPassword,
            permissions: isUserAdmin ? nil : permissions
        )
        Task {
            do {
                _ = try await api.updateUser(id: user.id, body: body)
                onSaved()
            } catch {
                errorMessage = error.localizedDescription
                isSaving = false
            }
        }
    }
}
