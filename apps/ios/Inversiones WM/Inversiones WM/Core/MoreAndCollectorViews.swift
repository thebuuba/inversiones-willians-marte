import SwiftUI

// MARK: - Shared Helpers

private func iwmParseAmount(_ raw: String) -> Double {
    let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else { return 0 }
    let normalized: String
    if trimmed.contains(",") && trimmed.contains(".") {
        normalized = trimmed.replacingOccurrences(of: ",", with: "")
    } else {
        normalized = trimmed.replacingOccurrences(of: ",", with: ".")
    }
    return Double(normalized) ?? 0
}

private struct IwmProfileHeaderCard: View {
    let name: String
    let subtitle: String
    let roleText: String

    var body: some View {
        PolymetCard(padding: 16) {
            HStack(spacing: 14) {
                ZStack {
                    Circle()
                        .fill(
                            LinearGradient(
                                colors: [IwmPalette.emeraldHeroStart, IwmPalette.emeraldHeroEnd],
                                startPoint: .topLeading,
                                endPoint: .bottomTrailing
                            )
                        )
                    Text(IwmFormat.initials(name))
                        .font(.headline.weight(.heavy))
                        .foregroundStyle(.white)
                }
                .frame(width: 54, height: 54)

                VStack(alignment: .leading, spacing: 4) {
                    Text(name)
                        .font(.headline.weight(.heavy))
                        .foregroundStyle(IwmPalette.textPrimary)
                        .lineLimit(1)
                    Text(subtitle)
                        .font(.caption.weight(.medium))
                        .foregroundStyle(IwmPalette.textMuted)
                        .lineLimit(1)
                    PolymetStatusPill(roleText, background: IwmPalette.primarySoft, foreground: IwmPalette.brandInk)
                }
                Spacer(minLength: 0)
            }
        }
    }
}

private struct IwmHubMedallionLink<Destination: View>: View {
    let title: String
    let symbol: String
    let background: Color
    let tint: Color
    let destination: Destination

    var body: some View {
        NavigationLink {
            destination
        } label: {
            VStack(spacing: 8) {
                PolymetMedallion(symbol: symbol, background: background, tint: tint, size: 54)
                Text(title)
                    .font(.caption.weight(.bold))
                    .foregroundStyle(IwmPalette.textPrimary)
                    .multilineTextAlignment(.center)
                    .lineLimit(2)
                    .minimumScaleFactor(0.85)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 14)
            .padding(.horizontal, 8)
            .background(IwmPalette.card, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: 22, style: .continuous)
                    .stroke(IwmPalette.borderSoft.opacity(0.7), lineWidth: 1)
            }
            .shadow(color: IwmPalette.textPrimary.opacity(0.035), radius: 8, y: 2)
        }
        .buttonStyle(.plain)
    }
}

private struct IwmProfileLinkRow<Destination: View>: View {
    let title: String
    let subtitle: String
    let symbol: String
    let background: Color
    let tint: Color
    let destination: Destination

    var body: some View {
        NavigationLink {
            destination
        } label: {
            PolymetCard(padding: 14) {
                HStack(spacing: 12) {
                    PolymetMedallion(symbol: symbol, background: background, tint: tint, size: 42)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(title)
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(IwmPalette.textPrimary)
                        Text(subtitle)
                            .font(.caption)
                            .foregroundStyle(IwmPalette.textMuted)
                            .lineLimit(2)
                    }
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.right")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(IwmPalette.textMuted)
                }
            }
        }
        .buttonStyle(.plain)
    }
}

private struct IwmLogoutButton: View {
    @ObservedObject var api: IwmApiClient
    @State private var showConfirm = false

    var body: some View {
        PolymetPrimaryButton(
            "Cerrar sesión",
            symbol: "rectangle.portrait.and.arrow.right",
            background: IwmPalette.dangerBg,
            foreground: IwmPalette.dangerInk
        ) {
            showConfirm = true
        }
        .confirmationDialog("¿Cerrar sesión?", isPresented: $showConfirm, titleVisibility: .visible) {
            Button("Cerrar sesión", role: .destructive) {
                Task { await api.logout() }
            }
            Button("Cancelar", role: .cancel) {}
        }
    }
}

private struct IwmMiniStat: View {
    let label: String
    let value: String
    var valueColor: Color = IwmPalette.textPrimary

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label)
                .font(.caption2.weight(.semibold))
                .foregroundStyle(IwmPalette.textMuted)
                .lineLimit(1)
            Text(value)
                .font(.subheadline.weight(.heavy))
                .monospacedDigit()
                .foregroundStyle(valueColor)
                .lineLimit(1)
                .minimumScaleFactor(0.75)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

private struct IwmActionPillLabel: View {
    let title: String
    let symbol: String
    let background: Color
    let foreground: Color

    var body: some View {
        HStack(spacing: 6) {
            Image(systemName: symbol)
                .font(.caption.weight(.bold))
            Text(title)
                .font(.caption.weight(.bold))
                .lineLimit(1)
        }
        .foregroundStyle(foreground)
        .padding(.horizontal, 12)
        .frame(height: 44)
        .background(background, in: Capsule())
    }
}

private struct IwmInfoRow: View {
    let label: String
    let value: String

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Text(label)
                .font(.footnote.weight(.semibold))
                .foregroundStyle(IwmPalette.textMuted)
            Spacer(minLength: 8)
            Text(value)
                .font(.footnote.weight(.semibold))
                .foregroundStyle(IwmPalette.textPrimary)
                .multilineTextAlignment(.trailing)
        }
    }
}

// MARK: - 1. Más (Admin Hub)

struct IwmMoreHubView: View {
    @ObservedObject var api: IwmApiClient
    @ObservedObject var session: IwmSessionStore
    @ObservedObject var printer: IosPrinterManager

    private let columns = [
        GridItem(.flexible(), spacing: 12),
        GridItem(.flexible(), spacing: 12),
    ]

    private var profileName: String {
        if let name = session.user?.name, !name.isEmpty { return name }
        return "Usuario"
    }

    private var profileSubtitle: String {
        guard let user = session.user else { return "Sesión activa" }
        if let username = user.username, !username.isEmpty { return "@\(username)" }
        if let email = user.email, !email.isEmpty { return email }
        return "Sesión activa"
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                IwmProfileHeaderCard(
                    name: profileName,
                    subtitle: profileSubtitle,
                    roleText: session.user?.roleLabel ?? "Usuario"
                )

                Text("Módulos")
                    .font(.subheadline.weight(.heavy))
                    .foregroundStyle(IwmPalette.textPrimary)

                LazyVGrid(columns: columns, spacing: 12) {
                    IwmHubMedallionLink(
                        title: "Caja",
                        symbol: "wallet.bifold.fill",
                        background: IwmPalette.infoBg,
                        tint: IwmPalette.infoInk,
                        destination: IwmCashView(api: api, printer: printer)
                    )
                    IwmHubMedallionLink(
                        title: "Cobranza",
                        symbol: "exclamationmark.triangle.fill",
                        background: IwmPalette.dangerBg,
                        tint: IwmPalette.dangerInk,
                        destination: IwmCollectionsView(api: api, printer: printer, isCollector: false)
                    )
                    IwmHubMedallionLink(
                        title: "Carteras",
                        symbol: "folder.fill",
                        background: IwmPalette.primarySoft,
                        tint: IwmPalette.brandInk,
                        destination: IwmPortfoliosView(api: api, printer: printer)
                    )
                    IwmHubMedallionLink(
                        title: "Inversionistas",
                        symbol: "building.columns.fill",
                        background: IwmPalette.violetBg,
                        tint: IwmPalette.violetInk,
                        destination: IwmInvestorsView(api: api)
                    )
                    IwmHubMedallionLink(
                        title: "Solicitudes",
                        symbol: "tray.full.fill",
                        background: IwmPalette.warningBg,
                        tint: IwmPalette.warningInk,
                        destination: IwmRequestsView(api: api, isCollector: false)
                    )
                    IwmHubMedallionLink(
                        title: "Reportes",
                        symbol: "chart.pie.fill",
                        background: IwmPalette.successBg,
                        tint: IwmPalette.successInk,
                        destination: IwmReportsView(api: api)
                    )
                    IwmHubMedallionLink(
                        title: "Impresora",
                        symbol: "printer.fill",
                        background: IwmPalette.surfaceMuted,
                        tint: IwmPalette.textPrimary,
                        destination: IwmSettingsPrinterView(api: api, session: session, printer: printer, isCollector: false)
                    )
                }

                IwmLogoutButton(api: api)
                    .padding(.top, 6)
            }
            .padding(16)
        }
        .background(IwmPalette.canvas.ignoresSafeArea())
        .navigationTitle("Más")
        .iwmInlineTitle()
    }
}

// MARK: - 2. Perfil del Cobrador

struct IwmCollectorProfileView: View {
    @ObservedObject var api: IwmApiClient
    @ObservedObject var session: IwmSessionStore
    @ObservedObject var printer: IosPrinterManager

    private var profileName: String {
        if let name = session.user?.name, !name.isEmpty { return name }
        return "Cobrador"
    }

    private var profileSubtitle: String {
        guard let user = session.user else { return "Sesión activa" }
        if let username = user.username, !username.isEmpty { return "@\(username)" }
        if let email = user.email, !email.isEmpty { return email }
        return "Sesión activa"
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                IwmProfileHeaderCard(
                    name: profileName,
                    subtitle: profileSubtitle,
                    roleText: "Cobrador"
                )

                Text("Accesos")
                    .font(.subheadline.weight(.heavy))
                    .foregroundStyle(IwmPalette.textPrimary)

                IwmProfileLinkRow(
                    title: "Solicitudes",
                    subtitle: "Crear y consultar solicitudes de préstamo",
                    symbol: "tray.full.fill",
                    background: IwmPalette.warningBg,
                    tint: IwmPalette.warningInk,
                    destination: IwmRequestsView(api: api, isCollector: true)
                )

                IwmProfileLinkRow(
                    title: "Impresora Bluetooth / AirPrint",
                    subtitle: "Configurar impresora térmica y ancho de papel",
                    symbol: "printer.fill",
                    background: IwmPalette.infoBg,
                    tint: IwmPalette.infoInk,
                    destination: IwmSettingsPrinterView(api: api, session: session, printer: printer, isCollector: true)
                )

                IwmLogoutButton(api: api)
                    .padding(.top, 6)
            }
            .padding(16)
        }
        .background(IwmPalette.canvas.ignoresSafeArea())
        .navigationTitle("Perfil")
        .iwmInlineTitle()
    }
}

// MARK: - 3. Cobranza (Mi Ruta + Mora general)

private enum IwmCollectionsMode: String, CaseIterable, Identifiable {
    case route
    case overdue

    var id: String { rawValue }
    var title: String {
        switch self {
        case .route: "Mi Ruta"
        case .overdue: "Mora general"
        }
    }
}

private enum IwmRouteDayOption: String, CaseIterable, Identifiable {
    case today
    case tomorrow

    var id: String { rawValue }
    var label: String {
        switch self {
        case .today: "Hoy"
        case .tomorrow: "Mañana"
        }
    }

    var isoDate: String {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        let calendar = Calendar.current
        let target = self == .today
            ? Date()
            : (calendar.date(byAdding: .day, value: 1, to: Date()) ?? Date())
        return formatter.string(from: target)
    }
}

private enum IwmVisitOutcomeOption: String, CaseIterable, Identifiable {
    case collected = "COLLECTED"
    case promised = "PROMISED"
    case notHome = "NOT_HOME"
    case skipped = "SKIPPED"
    case pending = "PENDING"

    var id: String { rawValue }

    var label: String {
        switch self {
        case .collected: "Cobrado"
        case .promised: "Promesa"
        case .notHome: "No encontrado"
        case .skipped: "Omitido"
        case .pending: "Pendiente"
        }
    }

    var symbol: String {
        switch self {
        case .collected: "checkmark.circle.fill"
        case .promised: "clock.badge.exclamationmark.fill"
        case .notHome: "house.slash.fill"
        case .skipped: "forward.circle.fill"
        case .pending: "circle"
        }
    }

    var badgeBg: Color {
        switch self {
        case .collected: IwmPalette.successBg
        case .promised: IwmPalette.warningBg
        case .notHome: IwmPalette.dangerBg
        case .skipped: IwmPalette.surfaceMuted
        case .pending: IwmPalette.surfaceSubtle
        }
    }

    var badgeFg: Color {
        switch self {
        case .collected: IwmPalette.successInk
        case .promised: IwmPalette.warningInk
        case .notHome: IwmPalette.dangerInk
        case .skipped: IwmPalette.textSecondary
        case .pending: IwmPalette.textSecondary
        }
    }

    static func from(_ raw: String) -> IwmVisitOutcomeOption {
        IwmVisitOutcomeOption(rawValue: raw.uppercased()) ?? .pending
    }
}

struct IwmCollectionsView: View {
    @ObservedObject var api: IwmApiClient
    @ObservedObject var printer: IosPrinterManager
    let isCollector: Bool

    @State private var selectedMode: IwmCollectionsMode
    @State private var selectedDay: IwmRouteDayOption = .today

    @State private var routeResponse: VisitRouteResponse?
    @State private var isLoadingRoute = true
    @State private var routeError: String?
    @State private var isGeneratingRoute = false
    @State private var activeStatusItem: VisitRouteItem?

    @State private var items: [CollectionPriority] = []
    @State private var isLoading = true
    @State private var errorMessage: String?

    init(api: IwmApiClient, printer: IosPrinterManager, isCollector: Bool) {
        self.api = api
        self.printer = printer
        self.isCollector = isCollector
        _selectedMode = State(initialValue: isCollector ? .route : .overdue)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Picker("Vista de cobranza", selection: $selectedMode) {
                    ForEach(IwmCollectionsMode.allCases) { mode in
                        Text(mode.title).tag(mode)
                    }
                }
                .pickerStyle(.segmented)

                if selectedMode == .route {
                    routeContent
                } else {
                    overdueContent
                }
            }
            .padding(16)
        }
        .background(IwmPalette.canvas.ignoresSafeArea())
        .navigationTitle(selectedMode == .route ? "Mi Ruta" : "Cobranza")
        .iwmInlineTitle()
        .task {
            await loadRoute(showLoader: routeResponse == nil)
            await loadOverdue(showLoader: items.isEmpty)
        }
        .refreshable {
            if selectedMode == .route {
                await loadRoute(showLoader: false)
            } else {
                await loadOverdue(showLoader: false)
            }
        }
        .onChange(of: selectedDay) { _, _ in
            Task { await loadRoute(showLoader: true) }
        }
        .onChange(of: api.syncRevision) { _, _ in
            Task {
                await loadRoute(showLoader: false)
                await loadOverdue(showLoader: false)
            }
        }
        .sheet(item: $activeStatusItem) { item in
            IwmVisitStatusSheet(
                item: item,
                onSave: { newStatus, note in
                    let _ = try await api.updateVisitRouteItem(id: item.id, status: newStatus, outcomeNote: note)
                    await loadRoute(showLoader: false)
                }
            )
            .presentationDetents([.medium, .large])
            .presentationDragIndicator(.visible)
        }
    }

    @ViewBuilder
    private var routeContent: some View {
        HStack(spacing: 8) {
            ForEach(IwmRouteDayOption.allCases) { day in
                let isSelected = selectedDay == day
                Button {
                    selectedDay = day
                } label: {
                    Text(day.label)
                        .font(.caption.weight(.bold))
                        .foregroundStyle(isSelected ? .white : IwmPalette.textSecondary)
                        .padding(.horizontal, 14)
                        .frame(height: 36)
                        .background(
                            isSelected ? IwmPalette.actionPrimary : IwmPalette.card,
                            in: Capsule()
                        )
                        .overlay {
                            Capsule()
                                .stroke(isSelected ? Color.clear : IwmPalette.borderSoft, lineWidth: 1)
                        }
                }
                .buttonStyle(.plain)
            }
            Spacer()
            Text(IwmFormat.shortDate(selectedDay.isoDate))
                .font(.caption.weight(.semibold))
                .foregroundStyle(IwmPalette.textMuted)
        }

        if isLoadingRoute && routeResponse == nil {
            PolymetLoadingView("Cargando tu ruta...")
        } else if let routeError, routeResponse == nil {
            PolymetErrorCard(message: routeError) {
                Task { await loadRoute(showLoader: true) }
            }
        } else if let routeResponse, !routeResponse.items.isEmpty {
            IwmVisitRouteProgressCard(summary: routeResponse.summary)

            ForEach(Array(routeResponse.items.enumerated()), id: \.element.id) { index, stop in
                IwmVisitRouteStopCard(
                    api: api,
                    printer: printer,
                    isCollector: isCollector,
                    stopNumber: index + 1,
                    item: stop,
                    onTapStatus: { activeStatusItem = stop }
                )
            }
        } else {
            PolymetCard(padding: 20) {
                VStack(spacing: 12) {
                    PolymetMedallion(
                        symbol: "map.fill",
                        background: IwmPalette.primarySoft,
                        tint: IwmPalette.brandInk,
                        size: 52
                    )
                    Text(selectedDay == .today ? "Sin visitas asignadas para hoy" : "Sin visitas asignadas para mañana")
                        .font(.subheadline.weight(.heavy))
                        .foregroundStyle(IwmPalette.textPrimary)
                        .multilineTextAlignment(.center)
                    Text("Cuando oficina programe tus paradas aparecerán aquí en orden.")
                        .font(.caption)
                        .foregroundStyle(IwmPalette.textMuted)
                        .multilineTextAlignment(.center)

                    if let routeError {
                        Text(routeError)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(IwmPalette.dangerInk)
                            .multilineTextAlignment(.center)
                    }

                    if api.can("collections.manage") {
                        PolymetPrimaryButton(
                            "Generar ruta automática",
                            symbol: "wand.and.stars",
                            height: 44,
                            isLoading: isGeneratingRoute
                        ) {
                            Task { await generateRoute() }
                        }
                        .padding(.top, 4)
                    }
                }
                .frame(maxWidth: .infinity)
            }
        }
    }

    @ViewBuilder
    private var overdueContent: some View {
        if isLoading && items.isEmpty {
            PolymetLoadingView("Cargando cobranza...")
        } else if let errorMessage, items.isEmpty {
            PolymetErrorCard(message: errorMessage) { Task { await loadOverdue(showLoader: true) } }
        } else if items.isEmpty {
            PolymetEmptyCard(
                symbol: "checkmark.seal.fill",
                title: "Sin prioridades pendientes",
                subtitle: isCollector
                    ? "No tienes préstamos en atraso en tu ruta."
                    : "No hay préstamos en atraso para gestionar."
            )
        } else {
            HStack {
                Text(isCollector ? "Prioridades de tu ruta" : "Prioridades de cobranza")
                    .font(.subheadline.weight(.heavy))
                    .foregroundStyle(IwmPalette.textPrimary)
                Spacer()
                Text("\(items.count)")
                    .font(.caption.weight(.bold))
                    .foregroundStyle(IwmPalette.dangerInk)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 4)
                    .background(IwmPalette.dangerBg, in: Capsule())
            }

            ForEach(items) { item in
                IwmCollectionPriorityCard(api: api, printer: printer, item: item)
            }
        }
    }

    private func loadRoute(showLoader: Bool) async {
        let day = selectedDay.isoDate
        let cacheKey = "\(day)|me"
        if routeResponse == nil, let cached = api.cachedVisitRoutes[cacheKey] {
            routeResponse = cached
        }
        if showLoader && routeResponse == nil {
            isLoadingRoute = true
        }
        routeError = nil
        do {
            routeResponse = try await api.getVisitRoute(date: day)
        } catch {
            if routeResponse == nil {
                routeError = error.localizedDescription
            }
        }
        isLoadingRoute = false
    }

    private func generateRoute() async {
        guard let collectorId = api.session.user?.id, !collectorId.isEmpty else { return }
        isGeneratingRoute = true
        routeError = nil
        do {
            routeResponse = try await api.generateVisitRoute(collectorId: collectorId, date: selectedDay.isoDate)
        } catch {
            routeError = error.localizedDescription
        }
        isGeneratingRoute = false
    }

    private func loadOverdue(showLoader: Bool) async {
        if items.isEmpty, let cached = api.cachedCollections {
            items = cached
        }
        if showLoader && items.isEmpty {
            isLoading = true
        }
        errorMessage = nil
        do {
            items = try await api.getCollectionPriorities()
        } catch {
            if items.isEmpty {
                errorMessage = error.localizedDescription
            }
        }
        isLoading = false
    }
}

private struct IwmVisitRouteProgressCard: View {
    let summary: VisitRouteSummary

    private var progress: Double {
        guard summary.total > 0 else { return 0 }
        return min(max(Double(summary.completed) / Double(summary.total), 0), 1)
    }

    var body: some View {
        PolymetCard(padding: 16) {
            VStack(alignment: .leading, spacing: 10) {
                HStack(alignment: .firstTextBaseline) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("\(summary.completed) de \(summary.total) visitados")
                            .font(.subheadline.weight(.heavy))
                            .foregroundStyle(IwmPalette.textPrimary)
                        Text("Por cobrar \(IwmFormat.dop(summary.totalDue))")
                            .font(.caption.weight(.bold))
                            .monospacedDigit()
                            .foregroundStyle(IwmPalette.brandInk)
                    }
                    Spacer()
                    Text("\(Int((progress * 100).rounded()))%")
                        .font(.headline.weight(.heavy))
                        .monospacedDigit()
                        .foregroundStyle(IwmPalette.actionPrimary)
                }

                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        Capsule()
                            .fill(IwmPalette.surfaceMuted)
                            .frame(height: 8)
                        Capsule()
                            .fill(IwmPalette.actionPrimary)
                            .frame(width: max(progress > 0 ? 10 : 0, geo.size.width * progress), height: 8)
                    }
                }
                .frame(height: 8)

                HStack(spacing: 10) {
                    IwmMiniStat(label: "Cobrados", value: "\(summary.collected)", valueColor: IwmPalette.successInk)
                    IwmMiniStat(label: "Promesas", value: "\(summary.promised)", valueColor: IwmPalette.warningInk)
                    IwmMiniStat(label: "Pendientes", value: "\(summary.pending)")
                }
            }
        }
    }
}

private struct IwmVisitRouteStopCard: View {
    @ObservedObject var api: IwmApiClient
    @ObservedObject var printer: IosPrinterManager
    let isCollector: Bool
    let stopNumber: Int
    let item: VisitRouteItem
    let onTapStatus: () -> Void

    private var outcome: IwmVisitOutcomeOption {
        IwmVisitOutcomeOption.from(item.status)
    }

    private var hasPhone: Bool {
        guard let phone = item.phone else { return false }
        return !phone.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    private var locationText: String? {
        let addr = item.address?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let work = item.workplace?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if !addr.isEmpty && !work.isEmpty { return "\(addr) · \(work)" }
        if !addr.isEmpty { return addr }
        if !work.isEmpty { return work }
        return nil
    }

    private var mapQuery: String? {
        let addr = item.address?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let work = item.workplace?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let raw = !addr.isEmpty ? addr : work
        return raw.isEmpty ? nil : raw
    }

    private var dueAmount: Double {
        item.overdueAmount > 0 ? item.overdueAmount : item.nextDueAmount
    }

    private var dueLabel: String {
        if item.overdueAmount > 0 {
            return item.daysOverdue > 0 ? "Vencido (\(item.daysOverdue)d)" : "Vencido"
        }
        return "Próxima cuota"
    }

    var body: some View {
        PolymetCard(padding: 14) {
            VStack(alignment: .leading, spacing: 10) {
                HStack(alignment: .top, spacing: 10) {
                    stopBadge

                    VStack(alignment: .leading, spacing: 3) {
                        HStack(alignment: .firstTextBaseline, spacing: 6) {
                            Text(item.clientName)
                                .font(.subheadline.weight(.bold))
                                .foregroundStyle(IwmPalette.textPrimary)
                                .lineLimit(1)
                            Spacer(minLength: 4)
                            PolymetStatusPill(outcome.label, background: outcome.badgeBg, foreground: outcome.badgeFg)
                        }

                        if let locationText {
                            HStack(spacing: 4) {
                                Image(systemName: "mappin.and.ellipse")
                                    .font(.caption2.weight(.bold))
                                    .foregroundStyle(IwmPalette.textMuted)
                                Text(locationText)
                                    .font(.caption)
                                    .foregroundStyle(IwmPalette.textSecondary)
                                    .lineLimit(2)
                            }
                        }

                        HStack(spacing: 8) {
                            if let loanNumber = item.loanNumber {
                                Text("Préstamo #\(loanNumber)")
                                    .font(.caption.weight(.bold).monospacedDigit())
                                    .foregroundStyle(IwmPalette.brandInk)
                            }
                            if dueAmount > 0 {
                                Text("\(dueLabel): \(IwmFormat.dop(dueAmount))")
                                    .font(.caption.weight(.bold).monospacedDigit())
                                    .foregroundStyle(item.overdueAmount > 0 ? IwmPalette.dangerInk : IwmPalette.textPrimary)
                            }
                        }
                    }
                }

                if let note = item.note?.trimmingCharacters(in: .whitespacesAndNewlines), !note.isEmpty {
                    HStack(alignment: .top, spacing: 6) {
                        Image(systemName: "note.text")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(IwmPalette.infoInk)
                        Text(note)
                            .font(.caption.weight(.medium))
                            .foregroundStyle(IwmPalette.textSecondary)
                    }
                    .padding(.horizontal, 10)
                    .padding(.vertical, 8)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(IwmPalette.infoBg.opacity(0.65), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                }

                if let outcomeNote = item.outcomeNote?.trimmingCharacters(in: .whitespacesAndNewlines), !outcomeNote.isEmpty {
                    HStack(alignment: .top, spacing: 6) {
                        Image(systemName: outcome.symbol)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(outcome.badgeFg)
                        Text(outcomeNote)
                            .font(.caption.weight(.medium))
                            .foregroundStyle(IwmPalette.textPrimary)
                    }
                    .padding(.horizontal, 10)
                    .padding(.vertical, 8)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(outcome.badgeBg.opacity(0.65), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                }

                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        if let loanId = item.loanId, !loanId.isEmpty {
                            NavigationLink {
                                IwmLoanDetailView(api: api, printer: printer, loanId: loanId)
                            } label: {
                                IwmActionPillLabel(
                                    title: "Cobrar",
                                    symbol: "banknote.fill",
                                    background: IwmPalette.actionPrimary,
                                    foreground: .white
                                )
                            }
                            .buttonStyle(.plain)
                        } else {
                            NavigationLink {
                                IwmClientDetailView(api: api, printer: printer, clientId: item.clientId, isCollector: isCollector)
                            } label: {
                                IwmActionPillLabel(
                                    title: "Cobrar",
                                    symbol: "banknote.fill",
                                    background: IwmPalette.actionPrimary,
                                    foreground: .white
                                )
                            }
                            .buttonStyle(.plain)
                        }

                        Button {
                            IwmIntents.call(item.phone)
                        } label: {
                            IwmActionPillLabel(
                                title: "Llamar",
                                symbol: "phone.fill",
                                background: IwmPalette.infoBg,
                                foreground: IwmPalette.infoInk
                            )
                        }
                        .buttonStyle(.plain)
                        .disabled(!hasPhone)
                        .opacity(hasPhone ? 1 : 0.45)

                        Button {
                            let loanRef = item.loanNumber.map { " su préstamo #\($0)" } ?? " su cuenta"
                            let msg = "Hola \(item.clientName), paso a saludarle respecto a\(loanRef)."
                            IwmIntents.whatsApp(item.phone, message: msg)
                        } label: {
                            IwmActionPillLabel(
                                title: "WhatsApp",
                                symbol: "message.fill",
                                background: IwmPalette.primarySoft,
                                foreground: IwmPalette.brandInk
                            )
                        }
                        .buttonStyle(.plain)
                        .disabled(!hasPhone)
                        .opacity(hasPhone ? 1 : 0.45)

                        if let mapQuery {
                            Button {
                                openInMaps(query: mapQuery)
                            } label: {
                                IwmActionPillLabel(
                                    title: "Mapa",
                                    symbol: "map.fill",
                                    background: IwmPalette.violetBg,
                                    foreground: IwmPalette.violetInk
                                )
                            }
                            .buttonStyle(.plain)
                        }

                        Button {
                            onTapStatus()
                        } label: {
                            IwmActionPillLabel(
                                title: "Estado",
                                symbol: "checkmark.circle",
                                background: IwmPalette.surfaceMuted,
                                foreground: IwmPalette.textPrimary
                            )
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
    }

    @ViewBuilder
    private var stopBadge: some View {
        switch outcome {
        case .collected:
            ZStack {
                Circle().fill(IwmPalette.actionPrimary)
                Image(systemName: "checkmark")
                    .font(.caption.weight(.heavy))
                    .foregroundStyle(.white)
            }
            .frame(width: 34, height: 34)
        case .promised:
            ZStack {
                Circle().fill(IwmPalette.warningBg)
                Text("\(stopNumber)")
                    .font(.caption.weight(.heavy).monospacedDigit())
                    .foregroundStyle(IwmPalette.warningInk)
            }
            .frame(width: 34, height: 34)
        case .notHome:
            ZStack {
                Circle().fill(IwmPalette.dangerBg)
                Text("\(stopNumber)")
                    .font(.caption.weight(.heavy).monospacedDigit())
                    .foregroundStyle(IwmPalette.dangerInk)
            }
            .frame(width: 34, height: 34)
        case .skipped, .pending:
            ZStack {
                Circle().fill(IwmPalette.surfaceMuted)
                Text("\(stopNumber)")
                    .font(.caption.weight(.heavy).monospacedDigit())
                    .foregroundStyle(IwmPalette.textPrimary)
            }
            .frame(width: 34, height: 34)
        }
    }

    private func openInMaps(query: String) {
        guard let encoded = query.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed),
              let url = URL(string: "http://maps.apple.com/?q=\(encoded)") else { return }
#if os(iOS)
        UIApplication.shared.open(url)
#endif
    }
}

private struct IwmVisitStatusSheet: View {
    let item: VisitRouteItem
    let onSave: (_ status: String, _ note: String?) async throws -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var selectedStatus: IwmVisitOutcomeOption
    @State private var outcomeNote: String
    @State private var isSaving = false
    @State private var errorMessage: String?

    init(item: VisitRouteItem, onSave: @escaping (_ status: String, _ note: String?) async throws -> Void) {
        self.item = item
        self.onSave = onSave
        _selectedStatus = State(initialValue: IwmVisitOutcomeOption.from(item.status))
        _outcomeNote = State(initialValue: item.outcomeNote ?? "")
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    Text(item.clientName)
                        .font(.headline.weight(.heavy))
                        .foregroundStyle(IwmPalette.textPrimary)

                    VStack(spacing: 8) {
                        ForEach(IwmVisitOutcomeOption.allCases) { option in
                            let isSelected = selectedStatus == option
                            Button {
                                selectedStatus = option
                            } label: {
                                HStack(spacing: 12) {
                                    Image(systemName: option.symbol)
                                        .font(.body.weight(.bold))
                                        .foregroundStyle(option.badgeFg)
                                        .frame(width: 28)
                                    Text(option.label)
                                        .font(.subheadline.weight(.bold))
                                        .foregroundStyle(IwmPalette.textPrimary)
                                    Spacer()
                                    if isSelected {
                                        Image(systemName: "checkmark.circle.fill")
                                            .foregroundStyle(IwmPalette.actionPrimary)
                                    }
                                }
                                .padding(.horizontal, 14)
                                .frame(height: 48)
                                .background(
                                    isSelected ? option.badgeBg : IwmPalette.card,
                                    in: RoundedRectangle(cornerRadius: 16, style: .continuous)
                                )
                                .overlay {
                                    RoundedRectangle(cornerRadius: 16, style: .continuous)
                                        .stroke(isSelected ? option.badgeFg.opacity(0.35) : IwmPalette.borderSoft, lineWidth: 1)
                                }
                            }
                            .buttonStyle(.plain)
                        }
                    }

                    VStack(alignment: .leading, spacing: 6) {
                        Text("Nota de resultado (opcional)")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(IwmPalette.textSecondary)
                        TextField("Ej. Prometió pagar el viernes", text: $outcomeNote, axis: .vertical)
                            .lineLimit(2...4)
                            .font(.subheadline)
                            .foregroundStyle(IwmPalette.textPrimary)
                            .padding(12)
                            .background(IwmPalette.surfaceSubtle, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                            .overlay {
                                RoundedRectangle(cornerRadius: 14, style: .continuous)
                                    .stroke(IwmPalette.borderSoft, lineWidth: 1)
                            }
                    }

                    if let errorMessage {
                        Text(errorMessage)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(IwmPalette.dangerInk)
                    }

                    PolymetPrimaryButton(
                        "Guardar estado",
                        symbol: "checkmark.circle.fill",
                        height: 48,
                        isLoading: isSaving
                    ) {
                        Task { await save() }
                    }
                }
                .padding(16)
            }
            .background(IwmPalette.canvas.ignoresSafeArea())
            .navigationTitle("Estado de visita")
            .iwmInlineTitle()
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cerrar") { dismiss() }
                }
            }
        }
    }

    private func save() async {
        isSaving = true
        errorMessage = nil
        do {
            try await onSave(selectedStatus.rawValue, outcomeNote)
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
            isSaving = false
        }
    }
}

private struct IwmCollectionPriorityCard: View {
    @ObservedObject var api: IwmApiClient
    @ObservedObject var printer: IosPrinterManager
    let item: CollectionPriority

    private var isUrgent: Bool {
        let level = item.level.uppercased()
        return level == "URGENT" || level == "HIGH" || level == "CRITICAL"
    }

    private var overdueBackground: Color {
        isUrgent ? IwmPalette.dangerBg : IwmPalette.warningBg
    }

    private var overdueForeground: Color {
        isUrgent ? IwmPalette.dangerInk : IwmPalette.warningInk
    }

    private var hasPhone: Bool {
        guard let phone = item.phone else { return false }
        return !phone.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    private var daysLabel: String {
        item.daysOverdue == 1 ? "1 día" : "\(item.daysOverdue) días"
    }

    var body: some View {
        PolymetCard(padding: 14) {
            VStack(alignment: .leading, spacing: 10) {
                NavigationLink {
                    IwmLoanDetailView(api: api, printer: printer, loanId: item.loanId)
                } label: {
                    VStack(alignment: .leading, spacing: 8) {
                        HStack(alignment: .top, spacing: 8) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(item.clientName)
                                    .font(.subheadline.weight(.bold))
                                    .foregroundStyle(IwmPalette.textPrimary)
                                    .lineLimit(1)
                                Text("#\(item.loanNumber) · \(item.overdueInstallments) cuota(s) vencida(s)")
                                    .font(.caption)
                                    .foregroundStyle(IwmPalette.textMuted)
                                    .lineLimit(1)
                            }
                            Spacer(minLength: 6)
                            PolymetStatusPill(daysLabel, background: overdueBackground, foreground: overdueForeground)
                        }

                        HStack(spacing: 12) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Monto vencido")
                                    .font(.caption2.weight(.semibold))
                                    .foregroundStyle(IwmPalette.textMuted)
                                Text(IwmFormat.dop(item.overdueAmount))
                                    .font(.headline.weight(.heavy))
                                    .monospacedDigit()
                                    .foregroundStyle(IwmPalette.dangerInk)
                            }
                            Spacer(minLength: 6)
                            VStack(alignment: .trailing, spacing: 2) {
                                Text("Saldo")
                                    .font(.caption2.weight(.semibold))
                                    .foregroundStyle(IwmPalette.textMuted)
                                Text(IwmFormat.dop(item.balance))
                                    .font(.subheadline.weight(.bold))
                                    .monospacedDigit()
                                    .foregroundStyle(IwmPalette.textPrimary)
                            }
                        }
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)

                if !item.suggestedAction.isEmpty {
                    Text(item.suggestedAction)
                        .font(.caption.weight(.medium))
                        .foregroundStyle(IwmPalette.textSecondary)
                        .padding(.horizontal, 10)
                        .padding(.vertical, 8)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(IwmPalette.surfaceSubtle, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                }

                HStack(spacing: 8) {
                    Button {
                        IwmIntents.call(item.phone)
                    } label: {
                        IwmActionPillLabel(
                            title: "Llamar",
                            symbol: "phone.fill",
                            background: IwmPalette.infoBg,
                            foreground: IwmPalette.infoInk
                        )
                    }
                    .buttonStyle(.plain)
                    .disabled(!hasPhone)
                    .opacity(hasPhone ? 1 : 0.45)

                    Button {
                        let message = "Hola \(item.clientName), le recordamos su préstamo #\(item.loanNumber) con \(IwmFormat.dop(item.overdueAmount)) vencidos."
                        IwmIntents.whatsApp(item.phone, message: message)
                    } label: {
                        IwmActionPillLabel(
                            title: "WhatsApp",
                            symbol: "message.fill",
                            background: IwmPalette.primarySoft,
                            foreground: IwmPalette.brandInk
                        )
                    }
                    .buttonStyle(.plain)
                    .disabled(!hasPhone)
                    .opacity(hasPhone ? 1 : 0.45)

                    Spacer(minLength: 0)

                    NavigationLink {
                        IwmLoanDetailView(api: api, printer: printer, loanId: item.loanId)
                    } label: {
                        HStack(spacing: 4) {
                            Text("Ver")
                            Image(systemName: "chevron.right")
                        }
                        .font(.caption.weight(.bold))
                        .foregroundStyle(IwmPalette.brandInk)
                        .padding(.horizontal, 8)
                        .frame(height: 44)
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }
}

// MARK: - 4. Carteras

struct IwmPortfoliosView: View {
    @ObservedObject var api: IwmApiClient
    @ObservedObject var printer: IosPrinterManager

    @State private var portfolios: [PortfolioItem] = []
    @State private var isLoading = true
    @State private var errorMessage: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if isLoading && portfolios.isEmpty {
                    PolymetLoadingView("Cargando carteras...")
                } else if let errorMessage, portfolios.isEmpty {
                    PolymetErrorCard(message: errorMessage) { Task { await load() } }
                } else if portfolios.isEmpty {
                    PolymetEmptyCard(
                        symbol: "folder",
                        title: "Sin carteras",
                        subtitle: "No hay carteras registradas en el sistema."
                    )
                } else {
                    ForEach(portfolios) { portfolio in
                        NavigationLink {
                            IwmPortfolioDetailView(api: api, printer: printer, portfolioId: portfolio.id)
                        } label: {
                            IwmPortfolioSummaryCard(portfolio: portfolio)
                        }
                        .buttonStyle(.plain)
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
        .onChange(of: api.syncRevision) { _, _ in
            Task { await load(silent: true) }
        }
    }

    private func load(silent: Bool = false) async {
        if portfolios.isEmpty, let cached = api.cachedPortfolios {
            portfolios = cached
        }
        let hasVisible = !portfolios.isEmpty
        if !silent && !hasVisible {
            isLoading = true
            errorMessage = nil
        } else if hasVisible {
            isLoading = false
        }
        do {
            portfolios = try await api.getPortfolios()
            errorMessage = nil
        } catch {
            if !(error is CancellationError) && portfolios.isEmpty {
                errorMessage = error.localizedDescription
            }
        }
        isLoading = false
    }
}

private struct IwmPortfolioSummaryCard: View {
    let portfolio: PortfolioItem

    private var loanCount: Int {
        portfolio.count?.loans ?? portfolio.loans?.count ?? 0
    }

    var body: some View {
        PolymetCard(padding: 16) {
            VStack(alignment: .leading, spacing: 12) {
                HStack(spacing: 12) {
                    PolymetMedallion(
                        symbol: "folder.fill",
                        background: IwmPalette.primarySoft,
                        tint: IwmPalette.brandInk,
                        size: 42
                    )
                    VStack(alignment: .leading, spacing: 2) {
                        Text(portfolio.name)
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(IwmPalette.textPrimary)
                            .lineLimit(1)
                        if let description = portfolio.description, !description.isEmpty {
                            Text(description)
                                .font(.caption)
                                .foregroundStyle(IwmPalette.textMuted)
                                .lineLimit(2)
                        }
                    }
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.right")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(IwmPalette.textMuted)
                }

                HStack(spacing: 10) {
                    IwmMiniStat(label: "Préstamos", value: "\(loanCount)")
                    IwmMiniStat(label: "Capital", value: IwmFormat.dop(portfolio.totals?.principal ?? 0, decimals: 0))
                    IwmMiniStat(label: "Saldo", value: IwmFormat.dop(portfolio.totals?.balance ?? 0, decimals: 0))
                }

                if portfolio.noLateFee == true {
                    PolymetStatusPill("Sin mora", background: IwmPalette.infoBg, foreground: IwmPalette.infoInk)
                }
            }
        }
    }
}

// MARK: - 5. Detalle de Cartera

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
                } else if let portfolio {
                    let loans = portfolio.loans ?? []

                    PolymetCard(padding: 16) {
                        VStack(alignment: .leading, spacing: 12) {
                            HStack(spacing: 12) {
                                PolymetMedallion(
                                    symbol: "folder.fill",
                                    background: IwmPalette.primarySoft,
                                    tint: IwmPalette.brandInk,
                                    size: 42
                                )
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(portfolio.name)
                                        .font(.headline.weight(.heavy))
                                        .foregroundStyle(IwmPalette.textPrimary)
                                    if let description = portfolio.description, !description.isEmpty {
                                        Text(description)
                                            .font(.caption)
                                            .foregroundStyle(IwmPalette.textMuted)
                                    }
                                }
                                Spacer(minLength: 0)
                            }

                            HStack(spacing: 10) {
                                IwmMiniStat(label: "Préstamos", value: "\(portfolio.count?.loans ?? loans.count)")
                                IwmMiniStat(label: "Capital", value: IwmFormat.dop(portfolio.totals?.principal ?? 0, decimals: 0))
                                IwmMiniStat(label: "Saldo", value: IwmFormat.dop(portfolio.totals?.balance ?? 0, decimals: 0))
                            }

                            if portfolio.noLateFee == true {
                                PolymetStatusPill("Sin mora", background: IwmPalette.infoBg, foreground: IwmPalette.infoInk)
                            }
                        }
                    }

                    if loans.isEmpty {
                        PolymetEmptyCard(
                            symbol: "doc.text",
                            title: "Sin préstamos",
                            subtitle: "Esta cartera no tiene préstamos asignados."
                        )
                    } else {
                        Text("Préstamos (\(loans.count))")
                            .font(.subheadline.weight(.heavy))
                            .foregroundStyle(IwmPalette.textPrimary)

                        PolymetCard(padding: 0) {
                            ForEach(Array(loans.enumerated()), id: \.element.id) { index, loan in
                                if index > 0 {
                                    Divider().overlay(IwmPalette.borderSoft.opacity(0.7))
                                }
                                IwmPortfolioLoanRow(api: api, printer: printer, loan: loan)
                            }
                        }
                    }
                }
            }
            .padding(16)
        }
        .background(IwmPalette.canvas.ignoresSafeArea())
        .navigationTitle("Cartera")
        .iwmInlineTitle()
        .task { await load() }
        .refreshable { await load() }
        .onChange(of: api.syncRevision) { _, _ in
            Task { await load(silent: true) }
        }
    }

    private func load(silent: Bool = false) async {
        let hasVisible = portfolio != nil
        if !silent && !hasVisible {
            isLoading = true
            errorMessage = nil
        } else if hasVisible {
            isLoading = false
        }
        do {
            portfolio = try await api.getPortfolio(id: portfolioId)
            errorMessage = nil
        } catch {
            if !(error is CancellationError) && portfolio == nil {
                errorMessage = error.localizedDescription
            }
        }
        isLoading = false
    }
}

private struct IwmPortfolioLoanRow: View {
    @ObservedObject var api: IwmApiClient
    @ObservedObject var printer: IosPrinterManager
    let loan: PortfolioLoanItem

    var body: some View {
        let statusSource = loan.collectionStatus.isEmpty ? loan.status : loan.collectionStatus
        let status = IwmFormat.loanStatus(statusSource)

        NavigationLink {
            IwmLoanDetailView(api: api, printer: printer, loanId: loan.id)
        } label: {
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 6) {
                    Text(loan.client.fullName)
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(IwmPalette.textPrimary)
                        .lineLimit(1)
                    Text("#\(loan.loanNumber)")
                        .font(.caption.weight(.bold).monospaced())
                        .foregroundStyle(IwmPalette.brandInk)
                    Spacer(minLength: 4)
                    PolymetStatusPill(status.label, background: status.bg, foreground: status.fg)
                }

                HStack(spacing: 8) {
                    Label("Próximo: \(IwmFormat.shortDate(loan.nextPaymentDate))", systemImage: "calendar")
                        .font(.caption)
                        .foregroundStyle(IwmPalette.textMuted)
                        .lineLimit(1)
                    Spacer(minLength: 4)
                    VStack(alignment: .trailing, spacing: 1) {
                        Text("Saldo")
                            .font(.caption2)
                            .foregroundStyle(IwmPalette.textMuted)
                        Text(IwmFormat.dop(loan.balance, decimals: 0))
                            .font(.caption.weight(.heavy))
                            .monospacedDigit()
                            .foregroundStyle(IwmPalette.textPrimary)
                    }
                }

                if loan.amountToCollect > 0 {
                    HStack {
                        Text("A cobrar")
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(IwmPalette.textSecondary)
                        Spacer()
                        Text(IwmFormat.dop(loan.amountToCollect, decimals: 0))
                            .font(.caption.weight(.heavy))
                            .monospacedDigit()
                            .foregroundStyle(IwmPalette.actionPrimaryHover)
                    }
                }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 11)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

// MARK: - 6. Inversionistas

struct IwmInvestorsView: View {
    @ObservedObject var api: IwmApiClient

    @State private var investors: [InvestorItem] = []
    @State private var searchText = ""
    @State private var filter = "ALL"
    @State private var isLoading = true
    @State private var errorMessage: String?

    private func isActiveInvestor(_ investor: InvestorItem) -> Bool {
        investor.status.uppercased() == "ACTIVE" || (investor.activeInvestments ?? 0) > 0
    }

    private func investmentCount(_ investor: InvestorItem) -> Int {
        investor.activeInvestments ?? investor.investments?.count ?? 0
    }

    private var activeInvestorsCount: Int {
        investors.filter { isActiveInvestor($0) }.count
    }

    private var noInvestmentsCount: Int {
        investors.filter { investmentCount($0) == 0 }.count
    }

    private var totalCapital: Double {
        investors.reduce(0) { $0 + ($1.totalCapital ?? 0) }
    }

    private var totalMonthly: Double {
        investors.reduce(0) { $0 + ($1.totalMonthlyReturn ?? 0) }
    }

    private var filteredInvestors: [InvestorItem] {
        let query = searchText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let digitsQuery = query.filter(\.isNumber)

        return investors.filter { inv in
            switch filter {
            case "ACTIVE":
                if !isActiveInvestor(inv) { return false }
            case "NONE":
                if investmentCount(inv) > 0 { return false }
            default:
                break
            }

            guard !query.isEmpty else { return true }
            let fields = [
                inv.name,
                inv.code,
                inv.phone ?? "",
                inv.cedula ?? "",
                inv.identification ?? "",
                inv.email ?? "",
                inv.notes ?? "",
            ]
            if fields.contains(where: { $0.lowercased().contains(query) }) {
                return true
            }
            if !digitsQuery.isEmpty {
                let phoneDigits = (inv.phone ?? "").filter(\.isNumber)
                let idDigits = (inv.displayIdNumber ?? "").filter(\.isNumber)
                if phoneDigits.contains(digitsQuery) || idDigits.contains(digitsQuery) {
                    return true
                }
            }
            return false
        }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                PolymetSearchBar(
                    text: $searchText,
                    placeholder: "Buscar por nombre, teléfono o cédula..."
                )

                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        PolymetFilterChip("Todos (\(investors.count))", selected: filter == "ALL") {
                            filter = "ALL"
                        }
                        PolymetFilterChip("Activos (\(activeInvestorsCount))", selected: filter == "ACTIVE") {
                            filter = "ACTIVE"
                        }
                        PolymetFilterChip("Sin inversiones (\(noInvestmentsCount))", selected: filter == "NONE") {
                            filter = "NONE"
                        }
                    }
                }

                if isLoading && investors.isEmpty {
                    PolymetLoadingView("Cargando inversionistas...")
                } else if let errorMessage, investors.isEmpty {
                    PolymetErrorCard(message: errorMessage) { Task { await load() } }
                } else if investors.isEmpty {
                    PolymetEmptyCard(
                        symbol: "building.columns",
                        title: "Sin inversionistas",
                        subtitle: "No hay inversionistas registrados."
                    )
                } else {
                    // Calm unified summary card with hairline dividers
                    PolymetHeroCard(colors: [IwmPalette.violetHeroStart, IwmPalette.violetHeroEnd]) {
                        HStack {
                            Label("Capital activo total", systemImage: "building.columns.fill")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(.white.opacity(0.9))
                            Spacer()
                            Text("\(activeInvestorsCount) activos")
                                .font(.caption2.weight(.bold))
                                .foregroundStyle(.white)
                                .padding(.horizontal, 10)
                                .padding(.vertical, 4)
                                .background(.white.opacity(0.2), in: Capsule())
                        }
                        Text(IwmFormat.dop(totalCapital, decimals: 0))
                            .font(.system(size: 28, weight: .heavy, design: .rounded))
                            .monospacedDigit()
                            .foregroundStyle(.white)
                        Text("Interés mensual est. \(IwmFormat.dop(totalMonthly, decimals: 0)) · \(investors.count) inversionistas")
                            .font(.caption.weight(.semibold))
                            .monospacedDigit()
                            .foregroundStyle(.white.opacity(0.9))
                            .lineLimit(1)
                            .minimumScaleFactor(0.8)
                    }

                    HStack {
                        Text(filteredInvestors.count == investors.count ? "Directorio" : "Resultados")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(IwmPalette.textSecondary)
                        Spacer()
                        Text("\(filteredInvestors.count)")
                            .font(.caption.weight(.bold))
                            .monospacedDigit()
                            .foregroundStyle(IwmPalette.actionPrimaryHover)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 3)
                            .background(IwmPalette.primarySoft, in: Capsule())
                    }
                    .padding(.horizontal, 2)

                    if filteredInvestors.isEmpty {
                        PolymetEmptyCard(
                            symbol: "magnifyingglass",
                            title: "Sin resultados",
                            subtitle: "No hay inversionistas que coincidan con tu búsqueda o filtro."
                        )
                    } else {
                        PolymetCard(padding: 0, cornerRadius: 20) {
                            ForEach(Array(filteredInvestors.enumerated()), id: \.element.id) { index, investor in
                                if index > 0 {
                                    Divider()
                                        .overlay(IwmPalette.borderSoft.opacity(0.7))
                                        .padding(.leading, 68)
                                }
                                IwmInvestorRow(api: api, investor: investor)
                            }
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
        .onChange(of: api.syncRevision) { _, _ in
            Task { await load(silent: true) }
        }
    }

    private func load(silent: Bool = false) async {
        if !silent {
            if investors.isEmpty, let cached = api.cachedInvestors {
                investors = cached
                isLoading = false
            } else if investors.isEmpty {
                isLoading = true
            }
            errorMessage = nil
        }
        do {
            investors = try await api.getInvestors()
        } catch {
            if !silent && investors.isEmpty {
                errorMessage = error.localizedDescription
            }
        }
        isLoading = false
    }
}

private struct IwmInvestorRow: View {
    @ObservedObject var api: IwmApiClient
    let investor: InvestorItem

    private var investmentCount: Int {
        investor.activeInvestments ?? investor.investments?.count ?? 0
    }

    private var isActive: Bool {
        investor.status.uppercased() == "ACTIVE" || investmentCount > 0
    }

    private var hasPhone: Bool {
        guard let phone = investor.phone?.trimmingCharacters(in: .whitespacesAndNewlines) else { return false }
        return !phone.isEmpty
    }

    private var subtitleText: String {
        var parts: [String] = []
        if let phone = investor.phone?.trimmingCharacters(in: .whitespacesAndNewlines), !phone.isEmpty {
            parts.append(phone)
        }
        if let idNumber = investor.displayIdNumber {
            parts.append(idNumber)
        }
        if parts.isEmpty {
            parts.append(investor.code)
        }
        return parts.joined(separator: " · ")
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 12) {
                NavigationLink {
                    IwmInvestorDetailView(api: api, investorId: investor.id)
                } label: {
                    HStack(spacing: 12) {
                        ZStack {
                            Circle()
                                .fill(isActive ? IwmPalette.primarySoft : IwmPalette.surfaceMuted)
                            Text(IwmFormat.initials(investor.name))
                                .font(.subheadline.weight(.bold))
                                .foregroundStyle(isActive ? IwmPalette.actionPrimaryHover : IwmPalette.textSecondary)
                        }
                        .frame(width: 42, height: 42)

                        VStack(alignment: .leading, spacing: 3) {
                            Text(investor.name)
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(IwmPalette.textPrimary)
                                .lineLimit(1)

                            Text(subtitleText)
                                .font(.caption)
                                .foregroundStyle(IwmPalette.textMuted)
                                .lineLimit(1)

                            HStack(spacing: 6) {
                                PolymetStatusPill(
                                    investmentCount > 0
                                        ? "\(investmentCount) activa\(investmentCount == 1 ? "" : "s")"
                                        : "Sin inversiones",
                                    background: investmentCount > 0 ? IwmPalette.successBg : IwmPalette.surfaceMuted,
                                    foreground: investmentCount > 0 ? IwmPalette.successInk : IwmPalette.textSecondary
                                )
                            }
                        }

                        Spacer(minLength: 6)

                        VStack(alignment: .trailing, spacing: 2) {
                            Text(IwmFormat.dop(investor.totalCapital ?? 0, decimals: 0))
                                .font(.subheadline.weight(.semibold))
                                .monospacedDigit()
                                .foregroundStyle(IwmPalette.textPrimary)
                                .lineLimit(1)
                                .minimumScaleFactor(0.75)

                            if let monthly = investor.totalMonthlyReturn, monthly > 0 {
                                Text("\(IwmFormat.dop(monthly, decimals: 0))/mes")
                                    .font(.caption2)
                                    .monospacedDigit()
                                    .foregroundStyle(IwmPalette.actionPrimaryHover)
                                    .lineLimit(1)
                                    .minimumScaleFactor(0.75)
                            }
                        }
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)

                #if os(iOS)
                if hasPhone {
                    HStack(spacing: 6) {
                        Button {
                            IwmIntents.call(investor.phone)
                        } label: {
                            PolymetMedallion(
                                symbol: "phone.fill",
                                background: IwmPalette.infoBg,
                                tint: IwmPalette.infoInk,
                                size: 32
                            )
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Llamar a \(investor.name)")

                        Button {
                            IwmIntents.whatsApp(investor.phone)
                        } label: {
                            PolymetMedallion(
                                symbol: "message.fill",
                                background: IwmPalette.primarySoft,
                                tint: IwmPalette.actionPrimaryHover,
                                size: 32
                            )
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("WhatsApp a \(investor.name)")
                    }
                }
                #endif
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 12)
        }
    }
}

// MARK: - 7. Detalle de Inversionista

struct IwmInvestorDetailView: View {
    @ObservedObject var api: IwmApiClient
    let investorId: String

    @State private var investor: InvestorItem?
    @State private var isLoading = true
    @State private var errorMessage: String?
    @State private var paymentTarget: InvestorInvestmentItem?

    private func preferredInvestment(for investor: InvestorItem) -> InvestorInvestmentItem? {
        let list = investor.investments ?? []
        return list.first(where: { $0.status.uppercased() == "ACTIVE" }) ?? list.first
    }

    private func statusStyle(_ raw: String) -> (label: String, bg: Color, fg: Color) {
        switch raw.uppercased() {
        case "ACTIVE":
            ("Activa", IwmPalette.successBg, IwmPalette.successInk)
        case "PAUSED":
            ("Pausada", IwmPalette.warningBg, IwmPalette.warningInk)
        case "CLOSED":
            ("Cerrada", IwmPalette.surfaceMuted, IwmPalette.textSecondary)
        default:
            (raw.capitalized, IwmPalette.surfaceMuted, IwmPalette.textSecondary)
        }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if isLoading && investor == nil {
                    PolymetLoadingView("Cargando inversionista...")
                } else if let errorMessage, investor == nil {
                    PolymetErrorCard(message: errorMessage) { Task { await load() } }
                } else if let investor {
                    let hasPhone = !(investor.phone ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                    let payable = preferredInvestment(for: investor)
                    let active = investor.status.uppercased() == "ACTIVE"

                    PolymetHeroCard(colors: [IwmPalette.violetHeroStart, IwmPalette.violetHeroEnd]) {
                        HStack(alignment: .top) {
                            VStack(alignment: .leading, spacing: 3) {
                                Text(investor.name)
                                    .font(.title3.weight(.heavy))
                                    .foregroundStyle(.white)
                                    .lineLimit(1)
                                Text("\(investor.code) · \(investor.status)")
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(.white.opacity(0.88))
                            }
                            Spacer()
                            PolymetMedallion(
                                symbol: "building.columns.fill",
                                background: .white.opacity(0.2),
                                tint: .white,
                                size: 44
                            )
                        }
                        Text(IwmFormat.dop(investor.totalCapital ?? 0, decimals: 0))
                            .font(.system(size: 28, weight: .heavy, design: .rounded))
                            .monospacedDigit()
                            .foregroundStyle(.white)
                        Text("Obligación mensual: \(IwmFormat.dop(investor.totalMonthlyReturn ?? 0, decimals: 0)) · \(investor.activeInvestments ?? investor.investments?.count ?? 0) inversiones activas")
                            .font(.caption)
                            .foregroundStyle(.white.opacity(0.9))
                    }

                    HStack(spacing: 10) {
                        Button {
                            IwmIntents.call(investor.phone)
                        } label: {
                            IwmActionPillLabel(
                                title: "Llamar",
                                symbol: "phone.fill",
                                background: IwmPalette.infoBg,
                                foreground: IwmPalette.infoInk
                            )
                            .frame(maxWidth: .infinity)
                            .background(IwmPalette.infoBg, in: Capsule())
                        }
                        .buttonStyle(.plain)
                        .disabled(!hasPhone)
                        .opacity(hasPhone ? 1 : 0.45)

                        Button {
                            IwmIntents.whatsApp(investor.phone)
                        } label: {
                            IwmActionPillLabel(
                                title: "WhatsApp",
                                symbol: "message.fill",
                                background: IwmPalette.primarySoft,
                                foreground: IwmPalette.brandInk
                            )
                            .frame(maxWidth: .infinity)
                            .background(IwmPalette.primarySoft, in: Capsule())
                        }
                        .buttonStyle(.plain)
                        .disabled(!hasPhone)
                        .opacity(hasPhone ? 1 : 0.45)
                    }

                    PolymetPrimaryButton(
                        "Pagar interés",
                        symbol: "dollarsign.circle.fill",
                        isDisabled: payable == nil
                    ) {
                        paymentTarget = payable
                    }

                    PolymetCard(padding: 16) {
                        VStack(alignment: .leading, spacing: 8) {
                            HStack {
                                Text("Datos del inversionista")
                                    .font(.headline.weight(.bold))
                                    .foregroundStyle(IwmPalette.textPrimary)
                                Spacer()
                                PolymetStatusPill(
                                    active ? "Activo" : investor.status,
                                    background: active ? IwmPalette.successBg : IwmPalette.surfaceMuted,
                                    foreground: active ? IwmPalette.successInk : IwmPalette.textSecondary
                                )
                            }
                            IwmInfoRow(label: "Código", value: investor.code)
                            IwmInfoRow(label: "Teléfono", value: hasPhone ? (investor.phone ?? "—") : "—")
                            IwmInfoRow(label: "Capital total", value: IwmFormat.dop(investor.totalCapital ?? 0))
                            IwmInfoRow(label: "Mensual", value: IwmFormat.dop(investor.totalMonthlyReturn ?? 0))
                        }
                    }

                    Text("Inversiones")
                        .font(.subheadline.weight(.heavy))
                        .foregroundStyle(IwmPalette.textPrimary)

                    let investments = investor.investments ?? []
                    if investments.isEmpty {
                        PolymetEmptyCard(
                            symbol: "banknote",
                            title: "Sin inversiones",
                            subtitle: "Este inversionista no tiene inversiones registradas."
                        )
                    } else {
                        ForEach(investments) { investment in
                            IwmInvestmentCard(
                                investment: investment,
                                statusStyle: statusStyle(investment.status)
                            ) {
                                paymentTarget = investment
                            }
                        }
                    }
                }
            }
            .padding(16)
        }
        .background(IwmPalette.canvas.ignoresSafeArea())
        .navigationTitle("Inversionista")
        .iwmInlineTitle()
        .task { await load() }
        .refreshable { await load() }
        .onChange(of: api.syncRevision) { _, _ in
            Task { await load(silent: true) }
        }
        .sheet(item: $paymentTarget) { target in
            IwmInvestorPaymentSheet(
                api: api,
                investments: investor?.investments ?? [],
                initialInvestment: target
            ) {
                Task { await load() }
            }
        }
    }

    private func load(silent: Bool = false) async {
        let hasVisible = investor != nil
        if !silent && !hasVisible {
            isLoading = true
            errorMessage = nil
        } else if hasVisible {
            isLoading = false
        }
        do {
            investor = try await api.getInvestor(id: investorId)
            errorMessage = nil
        } catch {
            if !(error is CancellationError) && investor == nil {
                errorMessage = error.localizedDescription
            }
        }
        isLoading = false
    }
}

private struct IwmInvestmentCard: View {
    let investment: InvestorInvestmentItem
    let statusStyle: (label: String, bg: Color, fg: Color)
    let onPay: () -> Void

    var body: some View {
        PolymetCard(padding: 14) {
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Text(investment.code)
                        .font(.subheadline.weight(.bold).monospaced())
                        .foregroundStyle(IwmPalette.textPrimary)
                    Spacer()
                    PolymetStatusPill(statusStyle.label, background: statusStyle.bg, foreground: statusStyle.fg)
                }

                HStack(spacing: 10) {
                    IwmMiniStat(label: "Capital", value: IwmFormat.dop(investment.capital, decimals: 0))
                    IwmMiniStat(label: "Tasa", value: String(format: "%.2f%%", investment.rate))
                    IwmMiniStat(label: "Mensual", value: IwmFormat.dop(investment.monthlyPayment, decimals: 0))
                }

                if let pending = investment.pendingAmount, pending > 0 {
                    Text("Pendiente: \(IwmFormat.dop(pending))")
                        .font(.caption.weight(.semibold))
                        .monospacedDigit()
                        .foregroundStyle(IwmPalette.warningInk)
                }

                PolymetSecondaryButton("Pagar interés", symbol: "dollarsign.circle", height: 40, action: onPay)
            }
        }
    }
}

private struct IwmInvestorPaymentSheet: View {
    @ObservedObject var api: IwmApiClient
    let investments: [InvestorInvestmentItem]
    let initialInvestment: InvestorInvestmentItem
    let onSaved: () -> Void

    @Environment(\.dismiss) private var dismiss

    @State private var selectedInvestmentId: String
    @State private var amountText: String
    @State private var paymentDate = Date()
    @State private var paymentMethod = "Transferencia"
    @State private var affectsBalance = true
    @State private var notes = ""
    @State private var isSaving = false
    @State private var errorMessage: String?

    init(
        api: IwmApiClient,
        investments: [InvestorInvestmentItem],
        initialInvestment: InvestorInvestmentItem,
        onSaved: @escaping () -> Void
    ) {
        _api = ObservedObject(wrappedValue: api)
        self.investments = investments
        self.initialInvestment = initialInvestment
        self.onSaved = onSaved
        _selectedInvestmentId = State(initialValue: initialInvestment.id)
        _amountText = State(initialValue: String(format: "%.2f", initialInvestment.monthlyPayment))
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    if investments.count > 1 {
                        Text("Inversión")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(IwmPalette.textSecondary)
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                ForEach(investments) { investment in
                                    PolymetFilterChip(
                                        "\(investment.code) · \(IwmFormat.dop(investment.monthlyPayment, decimals: 0))",
                                        selected: selectedInvestmentId == investment.id
                                    ) {
                                        selectedInvestmentId = investment.id
                                        amountText = String(format: "%.2f", investment.monthlyPayment)
                                    }
                                }
                            }
                        }
                    } else {
                        PolymetCard(padding: 12) {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(initialInvestment.code)
                                    .font(.subheadline.weight(.bold).monospaced())
                                    .foregroundStyle(IwmPalette.textPrimary)
                                Text("Capital \(IwmFormat.dop(initialInvestment.capital, decimals: 0)) · Mensual \(IwmFormat.dop(initialInvestment.monthlyPayment))")
                                    .font(.caption)
                                    .foregroundStyle(IwmPalette.textMuted)
                            }
                        }
                    }

                    PolymetFormField("Monto a pagar (RD$)", placeholder: "0.00", text: $amountText, isDecimal: true)

                    DatePicker("Fecha de pago", selection: $paymentDate, displayedComponents: .date)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(IwmPalette.textPrimary)

                    VStack(alignment: .leading, spacing: 6) {
                        Text("Método de pago")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(IwmPalette.textSecondary)
                        HStack(spacing: 8) {
                            ForEach(["Efectivo", "Transferencia", "Cheque"], id: \.self) { method in
                                PolymetFilterChip(method, selected: paymentMethod == method) {
                                    paymentMethod = method
                                }
                            }
                        }
                    }

                    Toggle("Afecta el saldo de Caja", isOn: $affectsBalance)
                        .font(.subheadline.weight(.semibold))
                        .tint(IwmPalette.actionPrimary)

                    PolymetFormField("Notas (opcional)", placeholder: "Referencia o detalle", text: $notes)

                    if let errorMessage {
                        Text(errorMessage)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(IwmPalette.dangerInk)
                    }

                    PolymetPrimaryButton("Registrar pago", symbol: "checkmark.circle.fill", isLoading: isSaving) {
                        save()
                    }
                }
                .padding(18)
            }
            .background(IwmPalette.canvas.ignoresSafeArea())
            .navigationTitle("Pagar interés")
            .iwmInlineTitle()
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { dismiss() }
                }
            }
        }
    }

    private func save() {
        let amount = iwmParseAmount(amountText)
        guard !selectedInvestmentId.isEmpty, amount > 0 else {
            errorMessage = "Indica una inversión y un monto válido."
            return
        }
        isSaving = true
        errorMessage = nil
        let cleanNotes = notes.trimmingCharacters(in: .whitespacesAndNewlines)
        Task {
            do {
                try await api.registerInvestorPayment(
                    investmentId: selectedInvestmentId,
                    amount: amount,
                    paymentDate: IwmFormat.isoDate(paymentDate),
                    paymentMethod: paymentMethod,
                    affectsBalance: affectsBalance,
                    notes: cleanNotes.isEmpty ? nil : cleanNotes
                )
                onSaved()
                dismiss()
            } catch {
                errorMessage = error.localizedDescription
                isSaving = false
            }
        }
    }
}

// MARK: - 8. Solicitudes

struct IwmRequestsView: View {
    @ObservedObject var api: IwmApiClient
    let isCollector: Bool

    @State private var requests: [LoanRequestItem] = []
    @State private var isLoading = true
    @State private var errorMessage: String?
    @State private var showingNewRequest = false
    @State private var busyId: String?
    @State private var busyAction: String?
    @State private var actionError: String?

    private func statusStyle(_ raw: String) -> (label: String, bg: Color, fg: Color) {
        switch raw.uppercased() {
        case "PENDING":
            ("Pendiente", IwmPalette.warningBg, IwmPalette.warningInk)
        case "APPROVED":
            ("Aprobada", IwmPalette.successBg, IwmPalette.successInk)
        case "REJECTED":
            ("Rechazada", IwmPalette.dangerBg, IwmPalette.dangerInk)
        default:
            (raw.capitalized, IwmPalette.surfaceMuted, IwmPalette.textSecondary)
        }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if let actionError {
                    Text(actionError)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(IwmPalette.dangerInk)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(IwmPalette.dangerBg, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                }

                if isLoading && requests.isEmpty {
                    PolymetLoadingView("Cargando solicitudes...")
                } else if let errorMessage, requests.isEmpty {
                    PolymetErrorCard(message: errorMessage) { Task { await load() } }
                } else if requests.isEmpty {
                    PolymetEmptyCard(
                        symbol: "tray",
                        title: "Sin solicitudes",
                        subtitle: "No hay solicitudes registradas. Usa '+ Nueva' para crear una."
                    )
                } else {
                    ForEach(requests) { item in
                        let style = statusStyle(item.status)
                        PolymetCard(padding: 14) {
                            VStack(alignment: .leading, spacing: 8) {
                                HStack(alignment: .top, spacing: 8) {
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(item.displayName)
                                            .font(.subheadline.weight(.bold))
                                            .foregroundStyle(IwmPalette.textPrimary)
                                            .lineLimit(1)
                                        if let code = item.code, !code.isEmpty {
                                            Text(code)
                                                .font(.caption2.weight(.bold).monospaced())
                                                .foregroundStyle(IwmPalette.brandInk)
                                        }
                                    }
                                    Spacer(minLength: 6)
                                    PolymetStatusPill(style.label, background: style.bg, foreground: style.fg)
                                }

                                HStack(spacing: 8) {
                                    Text(IwmFormat.dop(item.amount))
                                        .font(.headline.weight(.heavy))
                                        .monospacedDigit()
                                        .foregroundStyle(IwmPalette.textPrimary)
                                    Spacer(minLength: 6)
                                    if let phone = item.phone, !phone.isEmpty {
                                        Text(phone)
                                            .font(.caption.weight(.semibold))
                                            .foregroundStyle(IwmPalette.textSecondary)
                                    }
                                }

                                if let identification = item.identification, !identification.isEmpty {
                                    Text("Cédula: \(identification)")
                                        .font(.caption)
                                        .foregroundStyle(IwmPalette.textMuted)
                                }
                                if let description = item.description, !description.isEmpty {
                                    Text(description)
                                        .font(.caption)
                                        .foregroundStyle(IwmPalette.textSecondary)
                                }
                                if let notes = item.notes, !notes.isEmpty {
                                    Text(notes)
                                        .font(.caption)
                                        .foregroundStyle(IwmPalette.textMuted)
                                }

                                Text(IwmFormat.shortDate(item.createdAt))
                                    .font(.caption2)
                                    .foregroundStyle(IwmPalette.textMuted)

                                if !isCollector && item.status.uppercased() == "PENDING" {
                                    HStack(spacing: 10) {
                                        PolymetPrimaryButton(
                                            "Aprobar",
                                            symbol: "checkmark.circle.fill",
                                            height: 40,
                                            isLoading: busyId == item.id && busyAction == "approve",
                                            isDisabled: busyId != nil
                                        ) {
                                            Task { await approve(item) }
                                        }
                                        PolymetPrimaryButton(
                                            "Rechazar",
                                            symbol: "xmark.circle.fill",
                                            background: IwmPalette.dangerBg,
                                            foreground: IwmPalette.dangerInk,
                                            height: 40,
                                            isLoading: busyId == item.id && busyAction == "reject",
                                            isDisabled: busyId != nil
                                        ) {
                                            Task { await reject(item) }
                                        }
                                    }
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
            ToolbarItem(placement: .primaryAction) {
                Button("+ Nueva") { showingNewRequest = true }
            }
        }
        .sheet(isPresented: $showingNewRequest) {
            IwmNewRequestSheet(api: api) {
                Task { await load() }
            }
        }
        .task { await load() }
        .refreshable { await load() }
        .onChange(of: api.syncRevision) { _, _ in
            Task { await load(silent: true) }
        }
    }

    private func load(silent: Bool = false) async {
        if requests.isEmpty, let cached = api.cachedRequests {
            requests = cached
        }
        let hasVisible = !requests.isEmpty
        if !silent && !hasVisible {
            isLoading = true
            errorMessage = nil
        } else if hasVisible {
            isLoading = false
        }
        do {
            requests = try await api.getRequests()
            errorMessage = nil
        } catch {
            if !(error is CancellationError) && requests.isEmpty {
                errorMessage = error.localizedDescription
            }
        }
        isLoading = false
    }

    private func approve(_ item: LoanRequestItem) async {
        busyId = item.id
        busyAction = "approve"
        actionError = nil
        do {
            try await api.approveRequest(id: item.id)
        } catch {
            actionError = error.localizedDescription
        }
        busyId = nil
        busyAction = nil
        await load()
    }

    private func reject(_ item: LoanRequestItem) async {
        busyId = item.id
        busyAction = "reject"
        actionError = nil
        do {
            try await api.rejectRequest(id: item.id)
        } catch {
            actionError = error.localizedDescription
        }
        busyId = nil
        busyAction = nil
        await load()
    }
}

private struct IwmNewRequestSheet: View {
    @ObservedObject var api: IwmApiClient
    let onSaved: () -> Void

    @Environment(\.dismiss) private var dismiss

    @State private var firstName = ""
    @State private var lastName = ""
    @State private var phone = ""
    @State private var identification = ""
    @State private var amountText = ""
    @State private var descriptionText = ""
    @State private var isSaving = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    PolymetFormField("Nombre", placeholder: "Nombre del cliente", text: $firstName)
                    PolymetFormField("Apellido", placeholder: "Apellido del cliente", text: $lastName)
                    PolymetFormField("Teléfono", placeholder: "809-000-0000", text: $phone)
                    PolymetFormField("Cédula / Identificación", placeholder: "Opcional", text: $identification)
                    PolymetFormField("Monto solicitado (RD$)", placeholder: "0.00", text: $amountText, isDecimal: true)
                    PolymetFormField("Descripción / Motivo", placeholder: "Detalle de la solicitud", text: $descriptionText)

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
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { dismiss() }
                }
            }
        }
    }

    private func save() {
        let first = firstName.trimmingCharacters(in: .whitespacesAndNewlines)
        let last = lastName.trimmingCharacters(in: .whitespacesAndNewlines)
        let amount = iwmParseAmount(amountText)
        guard !first.isEmpty, !last.isEmpty, amount > 0 else {
            errorMessage = "Completa nombre, apellido y un monto válido."
            return
        }
        let cleanPhone = phone.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanId = identification.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanDesc = descriptionText.trimmingCharacters(in: .whitespacesAndNewlines)

        isSaving = true
        errorMessage = nil
        Task {
            do {
                try await api.createRequest(
                    firstName: first,
                    lastName: last,
                    phone: cleanPhone.isEmpty ? nil : cleanPhone,
                    identification: cleanId.isEmpty ? nil : cleanId,
                    amount: amount,
                    description: cleanDesc.isEmpty ? nil : cleanDesc
                )
                onSaved()
                dismiss()
            } catch {
                errorMessage = error.localizedDescription
                isSaving = false
            }
        }
    }
}

// MARK: - 9. Reportes Ejecutivos (Resumen · P&G · Cartera · Flujo 30d)

private enum ReportPeriod: String, CaseIterable, Identifiable {
    case thisMonth = "Este mes"
    case lastMonth = "Mes pasado"
    case threeMonths = "3 meses"
    case thisYear = "Este año"

    var id: String { rawValue }

    var range: (from: String, to: String) {
        let cal = Calendar.current
        let now = Date()
        let today = IwmFormat.todayIso()
        switch self {
        case .thisMonth:
            let start = cal.date(from: cal.dateComponents([.year, .month], from: now)) ?? now
            return (IwmFormat.isoDate(start), today)
        case .lastMonth:
            let startOfThis = cal.date(from: cal.dateComponents([.year, .month], from: now)) ?? now
            let startOfLast = cal.date(byAdding: .month, value: -1, to: startOfThis) ?? startOfThis
            let endOfLast = cal.date(byAdding: .day, value: -1, to: startOfThis) ?? startOfThis
            return (IwmFormat.isoDate(startOfLast), IwmFormat.isoDate(endOfLast))
        case .threeMonths:
            let start = cal.date(byAdding: .month, value: -3, to: now) ?? now
            return (IwmFormat.isoDate(start), today)
        case .thisYear:
            let year = cal.component(.year, from: now)
            return ("\(year)-01-01", today)
        }
    }
}

private enum ReportTab: String, CaseIterable, Identifiable {
    case summary = "Resumen"
    case pnl = "P&G"
    case portfolio = "Cartera"
    case cashflow = "Flujo 30d"

    var id: String { rawValue }
}

struct IwmReportsView: View {
    @ObservedObject var api: IwmApiClient

    @State private var selectedPeriod: ReportPeriod = .thisMonth
    @State private var selectedTab: ReportTab = .summary
    @State private var overview: ReportsOverview?
    @State private var profitLoss: ProfitLossReport?
    @State private var cashFlow: CashFlowProjectionReport?
    @State private var rates: DrMarketRates?
    @State private var isLoading = true
    @State private var errorMessage: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(ReportPeriod.allCases) { period in
                            PolymetFilterChip(period.rawValue, selected: selectedPeriod == period) {
                                guard selectedPeriod != period else { return }
                                selectedPeriod = period
                                Task { await loadProfitLossOnly() }
                            }
                        }
                    }
                }

                Picker("Sección", selection: $selectedTab) {
                    ForEach(ReportTab.allCases) { tab in
                        Text(tab.rawValue).tag(tab)
                    }
                }
                .pickerStyle(.segmented)

                if let errorMessage, overview != nil || profitLoss != nil || cashFlow != nil {
                    Text(errorMessage)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(IwmPalette.dangerInk)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(IwmPalette.dangerBg, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                }

                if isLoading && overview == nil && profitLoss == nil && cashFlow == nil {
                    PolymetLoadingView("Cargando reportes...")
                } else if let errorMessage, overview == nil && profitLoss == nil && cashFlow == nil {
                    PolymetErrorCard(message: errorMessage) { Task { await loadAll() } }
                } else {
                    switch selectedTab {
                    case .summary:
                        summaryTab
                    case .pnl:
                        pnlTab
                    case .portfolio:
                        portfolioTab
                    case .cashflow:
                        cashFlowTab
                    }
                }
            }
            .padding(16)
        }
        .background(IwmPalette.canvas.ignoresSafeArea())
        .navigationTitle("Reportes")
        .iwmInlineTitle()
        .task { await loadAll() }
        .refreshable { await loadAll() }
        .onChange(of: api.syncRevision) { _, _ in
            Task { await loadAll(silent: true) }
        }
    }

    // MARK: Tab 1 — Resumen
    @ViewBuilder
    private var summaryTab: some View {
        let range = selectedPeriod.range
        if let pnl = profitLoss {
            PolymetHeroCard(colors: [IwmPalette.emeraldHeroStart, IwmPalette.emeraldHeroEnd]) {
                HStack {
                    Text("Utilidad neta · \(selectedPeriod.rawValue)")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.white.opacity(0.9))
                    Spacer()
                    Text(String(format: "Margen %.1f%%", pnl.netMarginPct))
                        .font(.caption2.weight(.bold))
                        .monospacedDigit()
                        .foregroundStyle(.white)
                        .padding(.horizontal, 9)
                        .padding(.vertical, 3)
                        .background(.white.opacity(0.2), in: Capsule())
                }
                Text(IwmFormat.dop(pnl.netProfit))
                    .font(.system(size: 30, weight: .bold, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(.white)
                Text("\(IwmFormat.shortDate(range.from)) — \(IwmFormat.shortDate(range.to))")
                    .font(.caption2.weight(.medium))
                    .foregroundStyle(.white.opacity(0.85))
                Text("Ingresos \(IwmFormat.dop(pnl.totalIncome, decimals: 0)) · Gastos \(IwmFormat.dop(pnl.totalExpenses, decimals: 0))")
                    .font(.caption.weight(.semibold))
                    .monospacedDigit()
                    .foregroundStyle(.white.opacity(0.92))
            }
        } else if let dash = overview?.dashboard {
            PolymetHeroCard(colors: [IwmPalette.emeraldHeroStart, IwmPalette.emeraldHeroEnd]) {
                Text("Cartera activa")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.white.opacity(0.9))
                Text(IwmFormat.dop(dash.portfolioBalance))
                    .font(.system(size: 30, weight: .bold, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(.white)
                Text("\(dash.activeLoans) préstamos activos · \(dash.overdueLoans) en atraso")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.white.opacity(0.9))
            }
        }

        if let dash = overview?.dashboard {
            PolymetCard(padding: 0, cornerRadius: 22) {
                VStack(spacing: 0) {
                    HStack(spacing: 0) {
                        ReportMetricCell(
                            label: "Cartera activa",
                            value: IwmFormat.dop(dash.portfolioBalance, decimals: 0),
                            sub: "\(dash.activeLoans) préstamos",
                            tint: IwmPalette.actionPrimaryHover
                        )
                        Rectangle().fill(IwmPalette.borderSoft.opacity(0.75)).frame(width: 1)
                        ReportMetricCell(
                            label: "Cobrado hoy",
                            value: IwmFormat.dop(dash.collectionsToday, decimals: 0),
                            sub: "\(dash.totalClients) clientes",
                            tint: IwmPalette.infoInk
                        )
                    }
                    Divider().overlay(IwmPalette.borderSoft.opacity(0.75))
                    HStack(spacing: 0) {
                        ReportMetricCell(
                            label: "En atraso",
                            value: "\(dash.overdueLoans)",
                            sub: "Préstamos",
                            tint: dash.overdueLoans > 0 ? IwmPalette.dangerInk : IwmPalette.successInk
                        )
                        Rectangle().fill(IwmPalette.borderSoft.opacity(0.75)).frame(width: 1)
                        ReportMetricCell(
                            label: "Flujo 30d est.",
                            value: IwmFormat.dop(cashFlow?.netProjected ?? 0, decimals: 0),
                            sub: "Proyección neta",
                            tint: IwmPalette.violetInk
                        )
                    }
                }
            }
        }

        if let monthly = overview?.monthlyCollections, !monthly.isEmpty {
            PolymetCard(padding: 16, cornerRadius: 22) {
                VStack(alignment: .leading, spacing: 12) {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Cobros mensuales")
                                .font(.headline.weight(.bold))
                                .foregroundStyle(IwmPalette.textPrimary)
                            Text("Últimos 6 meses · Cobrado vs Esperado")
                                .font(.caption)
                                .foregroundStyle(IwmPalette.textMuted)
                        }
                        Spacer()
                        HStack(spacing: 10) {
                            HStack(spacing: 4) {
                                Circle().fill(IwmPalette.actionPrimary).frame(width: 7, height: 7)
                                Text("Cobrado").font(.caption2).foregroundStyle(IwmPalette.textMuted)
                            }
                            HStack(spacing: 4) {
                                Circle().fill(IwmPalette.borderSoft).frame(width: 7, height: 7)
                                Text("Esperado").font(.caption2).foregroundStyle(IwmPalette.textMuted)
                            }
                        }
                    }

                    MonthlyCollectionsBarChart(points: Array(monthly.suffix(6)))
                        .frame(height: 170)
                }
            }
        }

        if let rates {
            PolymetCard(padding: 16, cornerRadius: 22) {
                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Tasas del mercado")
                                .font(.headline.weight(.bold))
                                .foregroundStyle(IwmPalette.textPrimary)
                            Text(rates.sourceLabel)
                                .font(.caption)
                                .foregroundStyle(IwmPalette.textMuted)
                        }
                        Spacer()
                        PolymetMedallion(
                            symbol: "chart.bar.fill",
                            background: IwmPalette.infoBg,
                            tint: IwmPalette.infoInk,
                            size: 36
                        )
                    }
                    IwmReportRow(label: "Dólar compra", value: IwmFormat.dop(rates.usdBuy))
                    IwmReportRow(label: "Dólar venta", value: IwmFormat.dop(rates.usdSell))
                    Divider().overlay(IwmPalette.borderSoft)
                    IwmReportRow(label: "TPM (anual)", value: String(format: "%.2f%%", rates.tpmAnnual))
                    IwmReportRow(label: "Tasa bancaria activa", value: String(format: "%.2f%%", rates.activeBankRateAnnual))
                    IwmReportRow(label: "Inflación anual", value: String(format: "%.2f%%", rates.inflationAnnual))
                }
            }
        }
    }

    // MARK: Tab 2 — P&G
    @ViewBuilder
    private var pnlTab: some View {
        if let report = profitLoss {
            let maxSide = max(report.totalIncome, report.totalExpenses, 1)
            let incomeRatio = min(max(report.totalIncome / maxSide, 0), 1)
            let expenseRatio = min(max(report.totalExpenses / maxSide, 0), 1)

            PolymetCard(padding: 16, cornerRadius: 22) {
                VStack(alignment: .leading, spacing: 12) {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Utilidad neta")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(IwmPalette.textMuted)
                            Text(IwmFormat.dop(report.netProfit))
                                .font(.system(size: 26, weight: .bold, design: .rounded))
                                .monospacedDigit()
                                .foregroundStyle(report.netProfit >= 0 ? IwmPalette.successInk : IwmPalette.dangerInk)
                        }
                        Spacer()
                        PolymetStatusPill(
                            String(format: "%.1f%% margen", report.netMarginPct),
                            background: report.netProfit >= 0 ? IwmPalette.successBg : IwmPalette.dangerBg,
                            foreground: report.netProfit >= 0 ? IwmPalette.successInk : IwmPalette.dangerInk
                        )
                    }

                    VStack(spacing: 8) {
                        ReportProportionBar(
                            label: "Ingresos",
                            value: IwmFormat.dop(report.totalIncome, decimals: 0),
                            ratio: incomeRatio,
                            tint: IwmPalette.actionPrimary
                        )
                        ReportProportionBar(
                            label: "Gastos",
                            value: IwmFormat.dop(report.totalExpenses, decimals: 0),
                            ratio: expenseRatio,
                            tint: IwmPalette.dangerSolid
                        )
                    }
                }
            }

            PolymetCard(padding: 16, cornerRadius: 22) {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Ingresos")
                        .font(.headline.weight(.bold))
                        .foregroundStyle(IwmPalette.textPrimary)
                    IwmReportRow(label: "Intereses cobrados", value: IwmFormat.dop(report.income.interestCollected))
                    IwmReportRow(label: "Mora cobrada", value: IwmFormat.dop(report.income.lateFeesCollected))
                    IwmReportRow(label: "Gastos de cierre", value: IwmFormat.dop(report.income.closingFeesCollected))
                    IwmReportRow(label: "Otros ingresos", value: IwmFormat.dop(report.income.otherCashIncome))
                    Divider().overlay(IwmPalette.borderSoft)
                    IwmReportRow(label: "Total ingresos", value: IwmFormat.dop(report.totalIncome), bold: true, valueColor: IwmPalette.successInk)
                }
            }

            PolymetCard(padding: 16, cornerRadius: 22) {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Gastos")
                        .font(.headline.weight(.bold))
                        .foregroundStyle(IwmPalette.textPrimary)
                    IwmReportRow(
                        label: "Pago a inversionistas",
                        value: IwmFormat.dop(report.expenses.investorInterestPaid),
                        valueColor: IwmPalette.dangerInk
                    )
                    IwmReportRow(
                        label: "Gastos operativos",
                        value: IwmFormat.dop(report.expenses.operatingExpensesTotal),
                        valueColor: IwmPalette.dangerInk
                    )

                    if !report.expenses.operatingByCategory.isEmpty {
                        Divider().overlay(IwmPalette.borderSoft.opacity(0.6))
                        Text("Por categoría")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(IwmPalette.textMuted)
                        ForEach(report.expenses.operatingByCategory) { item in
                            IwmReportRow(
                                label: "· \(item.category)",
                                value: IwmFormat.dop(item.amount),
                                valueColor: IwmPalette.textSecondary
                            )
                        }
                    }

                    Divider().overlay(IwmPalette.borderSoft)
                    IwmReportRow(
                        label: "Total gastos",
                        value: IwmFormat.dop(report.totalExpenses),
                        bold: true,
                        valueColor: IwmPalette.dangerInk
                    )
                }
            }
        } else {
            PolymetEmptyCard(symbol: "chart.pie", title: "Sin datos de P&G", subtitle: "No se pudo cargar el estado de pérdidas y ganancias para este período.")
        }
    }

    // MARK: Tab 3 — Cartera
    @ViewBuilder
    private var portfolioTab: some View {
        let items = overview?.portfolio ?? []
        let orderedStatuses = ["CURRENT", "PENDING", "LATE", "EXPIRED", "PAID", "RESTRUCTURED", "WRITTEN_OFF"]
        let sorted = items.sorted { a, b in
            let ia = orderedStatuses.firstIndex(of: a.status.uppercased()) ?? 99
            let ib = orderedStatuses.firstIndex(of: b.status.uppercased()) ?? 99
            return ia < ib
        }
        let totalCount = max(sorted.reduce(0) { $0 + $1.count }, 1)

        if sorted.isEmpty {
            PolymetEmptyCard(symbol: "folder", title: "Sin datos de cartera", subtitle: "No hay resumen de cartera disponible.")
        } else {
            PolymetCard(padding: 16, cornerRadius: 22) {
                VStack(alignment: .leading, spacing: 12) {
                    Text("Estado de la cartera")
                        .font(.headline.weight(.bold))
                        .foregroundStyle(IwmPalette.textPrimary)

                    ForEach(sorted) { row in
                        let meta = portfolioStatusMeta(row.status)
                        let ratio = Double(row.count) / Double(totalCount)
                        VStack(alignment: .leading, spacing: 6) {
                            HStack(spacing: 8) {
                                Circle().fill(meta.tint).frame(width: 8, height: 8)
                                Text(meta.label)
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(IwmPalette.textPrimary)
                                Text("\(row.count)")
                                    .font(.caption2.weight(.bold))
                                    .monospacedDigit()
                                    .foregroundStyle(meta.tint)
                                    .padding(.horizontal, 7)
                                    .padding(.vertical, 2)
                                    .background(meta.bg, in: Capsule())
                                Spacer()
                                Text(IwmFormat.dop(row.balance, decimals: 0))
                                    .font(.subheadline.weight(.semibold))
                                    .monospacedDigit()
                                    .foregroundStyle(IwmPalette.textPrimary)
                            }
                            GeometryReader { geo in
                                ZStack(alignment: .leading) {
                                    Capsule()
                                        .fill(IwmPalette.surfaceSubtle)
                                    Capsule()
                                        .fill(meta.tint)
                                        .frame(width: max(geo.size.width * ratio, row.count > 0 ? 6 : 0))
                                }
                            }
                            .frame(height: 6)
                        }
                    }
                }
            }
        }

        let priorities = overview?.collectionPriorities ?? []
        if !priorities.isEmpty {
            VStack(alignment: .leading, spacing: 8) {
                Text("Cuentas críticas en atraso")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(IwmPalette.textSecondary)
                    .padding(.horizontal, 2)

                PolymetCard(padding: 0, cornerRadius: 20) {
                    let top = Array(priorities.prefix(8))
                    ForEach(Array(top.enumerated()), id: \.element.id) { idx, item in
                        if idx > 0 {
                            Divider().overlay(IwmPalette.borderSoft.opacity(0.7)).padding(.leading, 16)
                        }
                        HStack(spacing: 10) {
                            VStack(alignment: .leading, spacing: 3) {
                                HStack(spacing: 6) {
                                    Text(item.clientName)
                                        .font(.subheadline.weight(.semibold))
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
                            Spacer(minLength: 8)
                            VStack(alignment: .trailing, spacing: 2) {
                                Text(IwmFormat.dop(item.overdueAmount, decimals: 0))
                                    .font(.subheadline.weight(.semibold))
                                    .monospacedDigit()
                                    .foregroundStyle(IwmPalette.dangerInk)
                                Text("Saldo \(IwmFormat.dop(item.balance, decimals: 0))")
                                    .font(.caption2)
                                    .monospacedDigit()
                                    .foregroundStyle(IwmPalette.textMuted)
                            }
                        }
                        .padding(.horizontal, 14)
                        .padding(.vertical, 11)
                    }
                }
            }
        }
    }

    // MARK: Tab 4 — Flujo 30d
    @ViewBuilder
    private var cashFlowTab: some View {
        if let cf = cashFlow {
            PolymetHeroCard(colors: [IwmPalette.emeraldHeroStart, IwmPalette.emeraldHeroEnd]) {
                Text("Flujo neto proyectado · 30 días")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.white.opacity(0.9))
                Text(IwmFormat.dop(cf.netProjected))
                    .font(.system(size: 30, weight: .bold, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(.white)
                HStack(spacing: 0) {
                    ReportHeroMetric(label: "Entradas", value: IwmFormat.dop(cf.totalExpectedInflow, decimals: 0))
                    ReportHeroMetric(label: "Compromisos", value: IwmFormat.dop(cf.totalExpectedInvestorOutflow, decimals: 0))
                    ReportHeroMetric(label: "Atraso", value: IwmFormat.dop(cf.overdueBacklog, decimals: 0))
                }
                .padding(.vertical, 8)
                .background(.white.opacity(0.14), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            }

            let activeDays = cf.days.filter { $0.expectedInflow > 0 || $0.expectedInvestorOutflow > 0 }
            if activeDays.isEmpty {
                PolymetEmptyCard(
                    symbol: "calendar",
                    title: "Sin movimientos proyectados",
                    subtitle: "No hay vencimientos ni compromisos programados en los próximos 30 días."
                )
            } else {
                PolymetCard(padding: 0, cornerRadius: 20) {
                    let preview = Array(activeDays.prefix(14))
                    ForEach(Array(preview.enumerated()), id: \.element.id) { idx, day in
                        if idx > 0 {
                            Divider().overlay(IwmPalette.borderSoft.opacity(0.7)).padding(.leading, 14)
                        }
                        HStack(spacing: 10) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(IwmFormat.shortDate(day.date))
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(IwmPalette.textPrimary)
                                HStack(spacing: 8) {
                                    if day.expectedInflow > 0 {
                                        Text("+\(IwmFormat.dop(day.expectedInflow, decimals: 0))")
                                            .font(.caption2.weight(.semibold))
                                            .monospacedDigit()
                                            .foregroundStyle(IwmPalette.successInk)
                                    }
                                    if day.expectedInvestorOutflow > 0 {
                                        Text("−\(IwmFormat.dop(day.expectedInvestorOutflow, decimals: 0))")
                                            .font(.caption2.weight(.semibold))
                                            .monospacedDigit()
                                            .foregroundStyle(IwmPalette.dangerInk)
                                    }
                                }
                            }
                            Spacer()
                            Text(IwmFormat.dop(day.net, decimals: 0))
                                .font(.subheadline.weight(.semibold))
                                .monospacedDigit()
                                .foregroundStyle(day.net >= 0 ? IwmPalette.textPrimary : IwmPalette.dangerInk)
                        }
                        .padding(.horizontal, 14)
                        .padding(.vertical, 11)
                    }
                }
            }
        } else {
            PolymetEmptyCard(symbol: "chart.line.uptrend.xyaxis", title: "Sin proyección", subtitle: "No se pudo cargar la proyección de flujo de caja.")
        }
    }

    private func portfolioStatusMeta(_ raw: String) -> (label: String, tint: Color, bg: Color) {
        switch raw.uppercased() {
        case "CURRENT": ("Al día", IwmPalette.actionPrimary, IwmPalette.successBg)
        case "PENDING": ("Por vencer", IwmPalette.warningInk, IwmPalette.warningBg)
        case "LATE": ("Atrasado", IwmPalette.dangerSolid, IwmPalette.dangerBg)
        case "EXPIRED": ("Vencido", IwmPalette.dangerInk, IwmPalette.dangerBg)
        case "PAID": ("Pagado", IwmPalette.infoInk, IwmPalette.infoBg)
        case "RESTRUCTURED": ("Reestructurado", IwmPalette.violetInk, IwmPalette.violetBg)
        case "WRITTEN_OFF": ("Castigado", IwmPalette.textSecondary, IwmPalette.surfaceMuted)
        default: (raw.capitalized, IwmPalette.textSecondary, IwmPalette.surfaceMuted)
        }
    }

    private func loadAll(silent: Bool = false) async {
        if !silent {
            if overview == nil && profitLoss == nil && cashFlow == nil {
                isLoading = true
            }
            errorMessage = nil
        }
        let range = selectedPeriod.range
        var firstError: String?

        async let ovTask: Result<ReportsOverview, Error> = {
            do { return .success(try await api.getReportsOverview()) }
            catch { return .failure(error) }
        }()
        async let plTask: Result<ProfitLossReport, Error> = {
            do { return .success(try await api.getProfitLoss(from: range.from, to: range.to)) }
            catch { return .failure(error) }
        }()
        async let cfTask: Result<CashFlowProjectionReport, Error> = {
            do { return .success(try await api.getCashFlowProjection(days: 30)) }
            catch { return .failure(error) }
        }()
        async let rtTask: Result<DrMarketRates, Error> = {
            do { return .success(try await api.getMarketRates()) }
            catch { return .failure(error) }
        }()

        let (ovRes, plRes, cfRes, rtRes) = await (ovTask, plTask, cfTask, rtTask)
        if case .success(let v) = ovRes { overview = v } else if case .failure(let e) = ovRes { firstError = firstError ?? e.localizedDescription }
        if case .success(let v) = plRes { profitLoss = v } else if case .failure(let e) = plRes { firstError = firstError ?? e.localizedDescription }
        if case .success(let v) = cfRes { cashFlow = v } else if case .failure(let e) = cfRes { firstError = firstError ?? e.localizedDescription }
        if case .success(let v) = rtRes { rates = v }

        if !silent, let firstError {
            errorMessage = firstError
        }
        isLoading = false
    }

    private func loadProfitLossOnly() async {
        let range = selectedPeriod.range
        do {
            profitLoss = try await api.getProfitLoss(from: range.from, to: range.to)
            errorMessage = nil
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

private struct ReportHeroMetric: View {
    let label: String
    let value: String

    var body: some View {
        VStack(spacing: 2) {
            Text(label)
                .font(.caption2)
                .foregroundStyle(.white.opacity(0.8))
            Text(value)
                .font(.caption.weight(.bold))
                .monospacedDigit()
                .foregroundStyle(.white)
                .lineLimit(1)
                .minimumScaleFactor(0.75)
        }
        .frame(maxWidth: .infinity)
    }
}

private struct ReportMetricCell: View {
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
                .minimumScaleFactor(0.8)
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

private struct ReportProportionBar: View {
    let label: String
    let value: String
    let ratio: Double
    let tint: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text(label)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(IwmPalette.textSecondary)
                Spacer()
                Text(value)
                    .font(.caption.weight(.bold))
                    .monospacedDigit()
                    .foregroundStyle(IwmPalette.textPrimary)
            }
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(IwmPalette.surfaceSubtle)
                    Capsule()
                        .fill(tint)
                        .frame(width: max(geo.size.width * ratio, ratio > 0 ? 6 : 0))
                }
            }
            .frame(height: 8)
        }
    }
}

private struct MonthlyCollectionsBarChart: View {
    let points: [MonthlyCollectionPoint]

    var body: some View {
        let maxVal = max(points.map { max($0.collected, $0.expected) }.max() ?? 1, 1)
        GeometryReader { geo in
            let barAreaHeight = max(geo.size.height - 26, 40)
            HStack(alignment: .bottom, spacing: 10) {
                ForEach(points) { point in
                    let collectedH = max(CGFloat(point.collected / maxVal) * barAreaHeight, point.collected > 0 ? 4 : 2)
                    let expectedH = max(CGFloat(point.expected / maxVal) * barAreaHeight, point.expected > 0 ? 4 : 2)
                    VStack(spacing: 6) {
                        HStack(alignment: .bottom, spacing: 3) {
                            RoundedRectangle(cornerRadius: 4, style: .continuous)
                                .fill(IwmPalette.borderSoft)
                                .frame(maxWidth: 14)
                                .frame(height: expectedH)
                            RoundedRectangle(cornerRadius: 4, style: .continuous)
                                .fill(IwmPalette.actionPrimary)
                                .frame(maxWidth: 14)
                                .frame(height: collectedH)
                        }
                        .frame(height: barAreaHeight, alignment: .bottom)
                        Text(point.month)
                            .font(.caption2.weight(.medium))
                            .foregroundStyle(IwmPalette.textMuted)
                            .lineLimit(1)
                            .minimumScaleFactor(0.75)
                    }
                    .frame(maxWidth: .infinity)
                }
            }
        }
    }
}

private struct IwmReportRow: View {
    let label: String
    let value: String
    var bold: Bool = false
    var valueColor: Color = IwmPalette.textPrimary

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Text(label)
                .font(bold ? Font.subheadline.weight(.bold) : Font.footnote.weight(.medium))
                .foregroundStyle(bold ? IwmPalette.textPrimary : IwmPalette.textSecondary)
            Spacer(minLength: 8)
            Text(value)
                .font(bold ? Font.subheadline.weight(.heavy) : Font.footnote.weight(.semibold))
                .monospacedDigit()
                .foregroundStyle(valueColor)
        }
    }
}

// MARK: - 10. Configuración de Impresora (BLE + AirPrint)

struct IwmSettingsPrinterView: View {
    @ObservedObject var api: IwmApiClient
    @ObservedObject var session: IwmSessionStore
    @ObservedObject var printer: IosPrinterManager
    let isCollector: Bool

    @State private var widthChars = 32
    @State private var selectedPrinterId: String?
    @State private var selectedPrinterName: String?
    @State private var companySettings: SystemSettings?
    @State private var isLoadingSettings = false
    @State private var settingsError: String?
    @State private var printStatus: String?
    @State private var isPrintingBle = false

    private var companyDisplayName: String {
        if let name = companySettings?.companyName, !name.isEmpty { return name }
        return "Inversiones Willians Marte"
    }

    private var savedPrinterName: String? {
        if let name = session.printerName, !name.isEmpty { return name }
        return nil
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                // Bluetooth BLE Scanner
                PolymetCard(padding: 16) {
                    VStack(alignment: .leading, spacing: 12) {
                        HStack(spacing: 12) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Impresora térmica Bluetooth")
                                    .font(.headline.weight(.bold))
                                    .foregroundStyle(IwmPalette.textPrimary)
                                Text(printer.isScanning ? "Buscando impresoras BLE..." : "Escanea para encontrar tu impresora")
                                    .font(.caption)
                                    .foregroundStyle(IwmPalette.textMuted)
                            }
                            Spacer(minLength: 0)
                            PolymetMedallion(
                                symbol: "dot.radiowaves.left.and.right",
                                background: IwmPalette.infoBg,
                                tint: IwmPalette.infoInk,
                                size: 38
                            )
                        }

                        PolymetPrimaryButton(
                            printer.isScanning ? "Detener búsqueda" : "Buscar impresoras",
                            symbol: printer.isScanning ? "stop.circle.fill" : "magnifyingglass"
                        ) {
                            if printer.isScanning {
                                printer.stopScan()
                            } else {
                                printer.startScan()
                            }
                        }

                        if let status = printer.statusMessage, !status.isEmpty {
                            Text(status)
                                .font(.caption.weight(.medium))
                                .foregroundStyle(IwmPalette.textSecondary)
                                .padding(.horizontal, 10)
                                .padding(.vertical, 8)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(IwmPalette.surfaceSubtle, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                        }

                        if printer.discoveredPrinters.isEmpty {
                            Text(printer.isScanning
                                 ? "No se han encontrado impresoras todavía."
                                 : "Toca 'Buscar impresoras' para iniciar el escaneo BLE.")
                                .font(.caption)
                                .foregroundStyle(IwmPalette.textMuted)
                        } else {
                            VStack(spacing: 8) {
                                ForEach(printer.discoveredPrinters) { discovered in
                                    let isSelected = selectedPrinterId == discovered.id
                                    Button {
                                        selectPrinter(discovered)
                                    } label: {
                                        HStack(spacing: 10) {
                                            PolymetMedallion(
                                                symbol: "printer.fill",
                                                background: isSelected ? IwmPalette.primarySoft : IwmPalette.surfaceSubtle,
                                                tint: isSelected ? IwmPalette.brandInk : IwmPalette.textSecondary,
                                                size: 34
                                            )
                                            VStack(alignment: .leading, spacing: 2) {
                                                Text(discovered.name)
                                                    .font(.subheadline.weight(.bold))
                                                    .foregroundStyle(IwmPalette.textPrimary)
                                                    .lineLimit(1)
                                                Text(discovered.id)
                                                    .font(.caption2.monospaced())
                                                    .foregroundStyle(IwmPalette.textMuted)
                                                    .lineLimit(1)
                                            }
                                            Spacer(minLength: 0)
                                            Image(systemName: isSelected ? "checkmark.circle.fill" : "circle")
                                                .foregroundStyle(isSelected ? IwmPalette.actionPrimary : IwmPalette.textMuted)
                                        }
                                        .padding(10)
                                        .background(
                                            isSelected ? IwmPalette.primarySoft.opacity(0.7) : IwmPalette.surfaceSubtle,
                                            in: RoundedRectangle(cornerRadius: 14, style: .continuous)
                                        )
                                    }
                                    .buttonStyle(.plain)
                                }
                            }
                        }
                    }
                }

                // Paper width + saved printer
                PolymetCard(padding: 16) {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Ancho del papel")
                            .font(.headline.weight(.bold))
                            .foregroundStyle(IwmPalette.textPrimary)
                        HStack(spacing: 8) {
                            PolymetFilterChip("58 mm · 32 col", selected: widthChars == 32) {
                                selectWidth(32)
                            }
                            PolymetFilterChip("80 mm · 48 col", selected: widthChars == 48) {
                                selectWidth(48)
                            }
                        }
                        if let name = savedPrinterName {
                            IwmInfoRow(label: "Impresora guardada", value: name)
                        } else {
                            Text("Ninguna impresora guardada todavía.")
                                .font(.caption)
                                .foregroundStyle(IwmPalette.textMuted)
                        }
                    }
                }

                // Test prints
                PolymetCard(padding: 16) {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Pruebas de impresión")
                            .font(.headline.weight(.bold))
                            .foregroundStyle(IwmPalette.textPrimary)

                        PolymetPrimaryButton(
                            "Imprimir prueba BLE",
                            symbol: "printer.fill",
                            isLoading: isPrintingBle,
                            isDisabled: printerIdentifierIsMissing
                        ) {
                            printBleTest()
                        }

                        PolymetPrimaryButton(
                            "Imprimir prueba AirPrint",
                            symbol: "airprint",
                            background: IwmPalette.infoBg,
                            foreground: IwmPalette.infoInk
                        ) {
                            printAirPrintTest()
                        }

                        if printerIdentifierIsMissing {
                            Text("Selecciona una impresora BLE para la prueba Bluetooth. AirPrint está disponible siempre.")
                                .font(.caption)
                                .foregroundStyle(IwmPalette.textMuted)
                        }

                        if let printStatus, !printStatus.isEmpty {
                            Text(printStatus)
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(IwmPalette.brandInk)
                                .padding(.horizontal, 10)
                                .padding(.vertical, 8)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(IwmPalette.primarySoft, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                        }
                    }
                }

                if !isCollector {
                    // Company info
                    PolymetCard(padding: 16) {
                        VStack(alignment: .leading, spacing: 10) {
                            HStack {
                                Text("Datos de la empresa")
                                    .font(.headline.weight(.bold))
                                    .foregroundStyle(IwmPalette.textPrimary)
                                Spacer()
                                PolymetMedallion(
                                    symbol: "building.2.fill",
                                    background: IwmPalette.violetBg,
                                    tint: IwmPalette.violetInk,
                                    size: 36
                                )
                            }
                            if isLoadingSettings && companySettings == nil {
                                ProgressView()
                                    .tint(IwmPalette.actionPrimary)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                            } else if let settingsError, companySettings == nil {
                                Text(settingsError)
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(IwmPalette.dangerInk)
                                Button("Reintentar") {
                                    Task { await loadSettings() }
                                }
                                .font(.caption.weight(.bold))
                                .foregroundStyle(IwmPalette.brandInk)
                            } else if let settings = companySettings {
                                IwmInfoRow(label: "Empresa", value: settings.companyName)
                                if let phone = settings.companyPhone, !phone.isEmpty {
                                    IwmInfoRow(label: "Teléfono", value: phone)
                                }
                                if let address = settings.companyAddress, !address.isEmpty {
                                    IwmInfoRow(label: "Dirección", value: address)
                                }
                                IwmInfoRow(label: "Días de gracia", value: "\(settings.graceDays)")
                            } else {
                                Text("Sin información de la empresa.")
                                    .font(.caption)
                                    .foregroundStyle(IwmPalette.textMuted)
                            }
                        }
                    }

                    // Server URL
                    PolymetCard(padding: 16) {
                        VStack(alignment: .leading, spacing: 8) {
                            Text("Servidor")
                                .font(.headline.weight(.bold))
                                .foregroundStyle(IwmPalette.textPrimary)
                            Text(session.apiBaseURL)
                                .font(.caption.monospaced())
                                .foregroundStyle(IwmPalette.textSecondary)
                                .textSelection(.enabled)
                            IwmInfoRow(label: "Sesión", value: session.user?.roleLabel ?? "—")
                            if let user = session.user {
                                IwmInfoRow(label: "Usuario", value: user.username ?? user.email ?? user.name)
                            }
                        }
                    }
                }

                IwmLogoutButton(api: api)
                    .padding(.top, 4)
            }
            .padding(16)
        }
        .background(IwmPalette.canvas.ignoresSafeArea())
        .navigationTitle(isCollector ? "Impresora" : "Configuración")
        .iwmInlineTitle()
        .onAppear {
            widthChars = session.printerWidthChars == 48 ? 48 : 32
            selectedPrinterId = session.printerIdentifier
            selectedPrinterName = session.printerName
        }
        .task {
            if !isCollector {
                await loadSettings()
            }
        }
    }

    private var printerIdentifierIsMissing: Bool {
        guard let id = session.printerIdentifier else { return true }
        return id.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    private func selectPrinter(_ discovered: DiscoveredBlePrinter) {
        selectedPrinterId = discovered.id
        selectedPrinterName = discovered.name
        let width = widthChars == 48 ? 48 : 32
        session.savePrinter(identifier: discovered.id, name: discovered.name, widthChars: width)
        printer.stopScan()
        printStatus = "Impresora guardada: \(discovered.name) (\(width == 48 ? "80mm" : "58mm"))"
    }

    private func selectWidth(_ newWidth: Int) {
        widthChars = newWidth == 48 ? 48 : 32
        if let id = session.printerIdentifier, !id.isEmpty, let name = session.printerName {
            session.savePrinter(identifier: id, name: name, widthChars: widthChars)
        } else {
            session.printerWidthChars = widthChars
        }
    }

    private func loadSettings() async {
        guard !isCollector else { return }
        isLoadingSettings = true
        settingsError = nil
        do {
            companySettings = try await api.getSettings()
        } catch {
            settingsError = error.localizedDescription
        }
        isLoadingSettings = false
    }

    private func printBleTest() {
        guard let targetId = session.printerIdentifier, !targetId.isEmpty else {
            printStatus = "Primero selecciona una impresora Bluetooth."
            return
        }
        let name = savedPrinterName ?? selectedPrinterName ?? "Impresora térmica"
        let width = widthChars == 48 ? 48 : 32
        let payload = IosEscPosFormatter.testReceiptEscPos(
            companyName: companyDisplayName,
            printerName: name,
            widthChars: width
        )
        isPrintingBle = true
        printStatus = nil
        Task {
            do {
                try await printer.printEscPos(targetId: targetId, data: payload)
                printStatus = "Prueba BLE enviada a \(name)."
            } catch {
                printStatus = error.localizedDescription
            }
            isPrintingBle = false
        }
    }

    private func printAirPrintTest() {
        let name = savedPrinterName ?? "AirPrint"
        let width = widthChars == 48 ? 48 : 32
        let html = printer.buildReceiptHtml(
            title: "PRUEBA DE IMPRESORA",
            lines: [
                ("Empresa", companyDisplayName),
                ("Impresora", name),
                ("Papel", width == 48 ? "80mm (48 col)" : "58mm (32 col)"),
                ("Estado", "CONECTADA OK"),
            ],
            footer: companyDisplayName
        )
        printer.printAirPrintHtml(title: "Prueba de impresora", html: html)
        printStatus = "Documento de prueba AirPrint enviado."
    }
}
