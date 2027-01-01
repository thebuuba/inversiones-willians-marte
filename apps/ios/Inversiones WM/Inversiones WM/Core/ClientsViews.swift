import SwiftUI

// MARK: - Clients Directory

public struct IwmClientsView: View {
    @ObservedObject public var api: IwmApiClient
    @ObservedObject public var printer: IosPrinterManager
    public let isCollector: Bool

    @State private var search = ""
    @State private var selectedFilter = "ALL"
    @State private var clients: [ClientListItem] = []
    @State private var totalCount = 0
    @State private var isLoading = true
    @State private var errorMessage: String?
    @State private var showCreateSheet = false
    @State private var searchTask: Task<Void, Never>?

    private let filters: [(label: String, value: String)] = [
        ("Todos", "ALL"),
        ("Al día", "CURRENT"),
        ("Próximos", "UPCOMING"),
        ("Atraso", "OVERDUE"),
        ("Sin préstamos", "NO_LOANS"),
    ]

    public init(api: IwmApiClient, printer: IosPrinterManager, isCollector: Bool) {
        self.api = api
        self.printer = printer
        self.isCollector = isCollector
    }

    public var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                PolymetSearchBar(text: $search, placeholder: "Buscar cliente, cédula o teléfono")
                    .padding(.horizontal, 16)

                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(filters, id: \.value) { item in
                            PolymetFilterChip(item.label, selected: selectedFilter == item.value) {
                                guard selectedFilter != item.value else { return }
                                selectedFilter = item.value
                                Task { await loadClients() }
                            }
                        }
                    }
                    .padding(.horizontal, 16)
                }

                if isLoading && clients.isEmpty {
                    PolymetLoadingView("Cargando clientes...")
                } else if let errorMessage, clients.isEmpty {
                    PolymetErrorCard(message: errorMessage) {
                        Task { await loadClients() }
                    }
                } else if clients.isEmpty {
                    PolymetEmptyCard(
                        symbol: "person.2.slash",
                        title: "Sin clientes",
                        subtitle: search.isEmpty ? "" : "Sin resultados para «\(search)»."
                    )
                    .padding(.horizontal, 16)
                } else {
                    HStack {
                        Text("\(totalCount) cliente\(totalCount == 1 ? "" : "s")")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(IwmPalette.textMuted)
                        Spacer()
                        if isLoading {
                            ProgressView()
                                .tint(IwmPalette.actionPrimary)
                                .scaleEffect(0.75)
                        }
                    }
                    .padding(.horizontal, 20)

                    PolymetCard(padding: 0) {
                        ForEach(Array(clients.enumerated()), id: \.element.id) { index, client in
                            NavigationLink {
                                IwmClientDetailView(
                                    api: api,
                                    printer: printer,
                                    clientId: client.id,
                                    isCollector: isCollector
                                )
                            } label: {
                                ClientRowView(client: client)
                            }
                            .buttonStyle(.plain)

                            if index < clients.count - 1 {
                                Divider()
                                    .overlay(IwmPalette.borderSoft.opacity(0.75))
                                    .padding(.leading, 72)
                            }
                        }
                    }
                    .padding(.horizontal, 16)
                }
            }
            .padding(.top, 12)
            .padding(.bottom, 28)
        }
        .background(IwmPalette.canvas)
        .navigationTitle("Clientes")
#if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
#endif
        .toolbar {
            if api.can("clients.create") {
                ToolbarItem(placement: .primaryAction) {
                    Button {
                        showCreateSheet = true
                    } label: {
                        Image(systemName: "plus.circle.fill")
                    }
                    .accessibilityLabel("Nuevo cliente")
                }
            }
        }
        .refreshable {
            await loadClients()
        }
        .task {
            await loadClients()
        }
        .onChange(of: search) { _, _ in
            searchTask?.cancel()
            searchTask = Task {
                try? await Task.sleep(nanoseconds: 320_000_000)
                if !Task.isCancelled {
                    await loadClients()
                }
            }
        }
        .onChange(of: api.syncRevision) { _, _ in
            Task { await loadClients(silent: true) }
        }
        .sheet(isPresented: $showCreateSheet) {
            CreateClientSheet(api: api) {
                Task { await loadClients() }
            }
        }
    }

    @MainActor
    private func loadClients(silent: Bool = false) async {
        let trimmed = search.trimmingCharacters(in: .whitespacesAndNewlines)
        let isDefaultQuery = trimmed.isEmpty && selectedFilter == "ALL"
        if isDefaultQuery, let cached = api.cachedClients {
            clients = cached.data
            totalCount = cached.total
        }
        let hasVisible = !clients.isEmpty
        if !silent && !hasVisible {
            isLoading = true
            errorMessage = nil
        } else if hasVisible {
            isLoading = false
        }
        do {
            let res = try await api.getClients(
                search: trimmed.isEmpty ? nil : trimmed,
                filter: selectedFilter,
                take: 100
            )
            clients = res.data
            totalCount = res.total
            errorMessage = nil
        } catch {
            if !(error is CancellationError) && clients.isEmpty {
                errorMessage = error.localizedDescription
            }
        }
        isLoading = false
    }
}

private struct ClientRowView: View {
    let client: ClientListItem

    var body: some View {
        let status = IwmFormat.loanStatus(client.loanStatus)
        HStack(spacing: 12) {
            Text(IwmFormat.initials(client.fullName))
                .font(.subheadline.weight(.bold))
                .foregroundStyle(IwmPalette.brandInk)
                .frame(width: 44, height: 44)
                .background(IwmPalette.primarySoft, in: Circle())
                .overlay {
                    Circle().stroke(IwmPalette.primaryBorder.opacity(0.7), lineWidth: 1)
                }

            VStack(alignment: .leading, spacing: 3) {
                Text(client.fullName)
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(IwmPalette.textPrimary)
                    .lineLimit(1)

                let subtitle = [client.phone, client.identification]
                    .compactMap { value -> String? in
                        guard let value, !value.trimmingCharacters(in: .whitespaces).isEmpty else { return nil }
                        return value
                    }
                    .joined(separator: " · ")

                if !subtitle.isEmpty {
                    Text(subtitle)
                        .font(.caption)
                        .foregroundStyle(IwmPalette.textMuted)
                        .lineLimit(1)
                }

                HStack(spacing: 6) {
                    PolymetStatusPill(status.label, background: status.bg, foreground: status.fg)
                    if client.daysOverdue > 0 {
                        Text("\(client.daysOverdue)d atraso")
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(IwmPalette.dangerInk)
                    }
                }
            }

            Spacer(minLength: 8)

            VStack(alignment: .trailing, spacing: 4) {
                Text(IwmFormat.dop(client.balance, decimals: 0))
                    .font(.subheadline.weight(.bold))
                    .monospacedDigit()
                    .foregroundStyle(client.daysOverdue > 0 ? IwmPalette.dangerInk : IwmPalette.textPrimary)
                    .lineLimit(1)
                Image(systemName: "chevron.right")
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(IwmPalette.textMuted.opacity(0.7))
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .contentShape(Rectangle())
    }
}

private struct CreateClientSheet: View {
    @ObservedObject var api: IwmApiClient
    let onCreated: () -> Void
    @Environment(\.dismiss) private var dismiss

    @State private var firstName = ""
    @State private var lastName = ""
    @State private var identification = ""
    @State private var phone = ""
    @State private var address = ""
    @State private var workplace = ""
    @State private var notes = ""
    @State private var isSaving = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    PolymetCard(padding: 16) {
                        VStack(spacing: 12) {
                            PolymetFormField("Nombre *", placeholder: "Nombre", text: $firstName)
                            PolymetFormField("Apellido *", placeholder: "Apellido", text: $lastName)
                            PolymetFormField("Cédula", placeholder: "001-0000000-0", text: $identification)
                            PolymetFormField("Teléfono", placeholder: "809-000-0000", text: $phone)
                            PolymetFormField("Dirección", placeholder: "Dirección", text: $address)
                            PolymetFormField("Trabajo", placeholder: "Empresa", text: $workplace)
                            PolymetFormField("Notas", placeholder: "Notas", text: $notes)
                        }
                    }

                    if let errorMessage {
                        Text(errorMessage)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(IwmPalette.dangerInk)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.horizontal, 4)
                    }

                    PolymetPrimaryButton(
                        "Guardar cliente",
                        symbol: "person.badge.plus",
                        isLoading: isSaving,
                        isDisabled: firstName.trimmingCharacters(in: .whitespaces).isEmpty ||
                            lastName.trimmingCharacters(in: .whitespaces).isEmpty
                    ) {
                        Task { await save() }
                    }
                }
                .padding(16)
            }
            .background(IwmPalette.canvas)
            .navigationTitle("Nuevo cliente")
#if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
#endif
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { dismiss() }
                        .foregroundStyle(IwmPalette.textSecondary)
                }
            }
        }
    }

    @MainActor
    private func save() async {
        isSaving = true
        errorMessage = nil
        do {
            _ = try await api.createClient(
                firstName: firstName.trimmingCharacters(in: .whitespacesAndNewlines),
                lastName: lastName.trimmingCharacters(in: .whitespacesAndNewlines),
                identification: identification.trimmingCharacters(in: .whitespacesAndNewlines),
                phone: phone.trimmingCharacters(in: .whitespacesAndNewlines),
                address: address.trimmingCharacters(in: .whitespacesAndNewlines),
                workplace: workplace.trimmingCharacters(in: .whitespacesAndNewlines),
                notes: notes.trimmingCharacters(in: .whitespacesAndNewlines)
            )
            onCreated()
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
        isSaving = false
    }
}

// MARK: - Client Detail View

private enum ClientDetailTab: String, CaseIterable, Identifiable {
    case loans = "Préstamos"
    case cards = "Tarjetas"
    case docs = "Documentos"
    case credit = "Crédito"
    var id: String { rawValue }
}

private struct ClientCapturedDoc: Identifiable {
    let id = UUID()
    let data: Data
}

public struct IwmClientDetailView: View {
    @ObservedObject public var api: IwmApiClient
    @ObservedObject public var printer: IosPrinterManager
    public let clientId: Int
    public let isCollector: Bool

    @State private var client: ClientDetail?
    @State private var intelligence: ClientIntelligenceReport?
    @State private var documents: [DocumentItem] = []
    @State private var selectedTab: ClientDetailTab = .loans
    @State private var isLoading = true
    @State private var errorMessage: String?

    @State private var showCameraSheet = false
    @State private var pendingDocData: ClientCapturedDoc?
    @State private var showAddCardSheet = false
    @State private var showCreateLoanSheet = false
    @State private var pinTargetCard: ClientCardSummary?
    @State private var uploadStatusMessage: String?

    public init(api: IwmApiClient, printer: IosPrinterManager, clientId: Int, isCollector: Bool) {
        self.api = api
        self.printer = printer
        self.clientId = clientId
        self.isCollector = isCollector
    }

    public var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if isLoading && client == nil {
                    PolymetLoadingView("Cargando ficha del cliente...")
                } else if let errorMessage, client == nil {
                    PolymetErrorCard(message: errorMessage) {
                        Task { await loadAll() }
                    }
                } else if let client {
                    headerCard(client)

                    if let uploadStatusMessage {
                        HStack(spacing: 8) {
                            Image(systemName: "checkmark.circle.fill")
                                .foregroundStyle(IwmPalette.successInk)
                            Text(uploadStatusMessage)
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(IwmPalette.successInk)
                            Spacer()
                            Button { self.uploadStatusMessage = nil } label: {
                                Image(systemName: "xmark")
                                    .font(.caption2.weight(.bold))
                                    .foregroundStyle(IwmPalette.successInk)
                            }
                            .buttonStyle(.plain)
                        }
                        .padding(.horizontal, 14)
                        .padding(.vertical, 10)
                        .background(IwmPalette.successBg, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                        .padding(.horizontal, 16)
                    }

                    segmentedTabs

                    tabContent(client)
                        .padding(.horizontal, 16)
                }
            }
            .padding(.top, 12)
            .padding(.bottom, 28)
        }
        .background(IwmPalette.canvas)
        .navigationTitle(client?.fullName ?? "Cliente")
#if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
#endif
        .refreshable {
            await loadAll()
        }
        .task {
            if client == nil {
                await loadAll()
            }
        }
        .onChange(of: api.syncRevision) { _, _ in
            Task { await loadAll(silent: true) }
        }
        .sheet(isPresented: $showCameraSheet) {
            IosCameraCaptureSheet(
                onCaptured: { data in
                    showCameraSheet = false
                    pendingDocData = ClientCapturedDoc(data: data)
                },
                onCancel: {
                    showCameraSheet = false
                }
            )
        }
        .sheet(item: $pendingDocData) { captured in
            UploadDocumentNameSheet(api: api, clientId: clientId, jpegData: captured.data) { doc in
                documents.insert(doc, at: 0)
                uploadStatusMessage = "Documento guardado."
                selectedTab = .docs
            }
        }
        .sheet(isPresented: $showAddCardSheet) {
            AddClientCardSheet(api: api, clientId: clientId) {
                Task { await loadAll() }
                selectedTab = .cards
            }
        }
        .sheet(isPresented: $showCreateLoanSheet) {
            CreateLoanSheet(api: api, preselectedClientId: clientId) {
                uploadStatusMessage = "Préstamo creado."
                selectedTab = .loans
                Task { await loadAll() }
            }
        }
        .sheet(item: $pinTargetCard) { card in
            ClientRevealPinSheet(api: api, clientId: clientId, card: card)
        }
    }

    @ViewBuilder
    private func headerCard(_ client: ClientDetail) -> some View {
        PolymetCard(padding: 18) {
            VStack(alignment: .leading, spacing: 14) {
                HStack(alignment: .top, spacing: 14) {
                    Text(IwmFormat.initials(client.fullName))
                        .font(.title3.weight(.bold))
                        .foregroundStyle(IwmPalette.actionForeground)
                        .frame(width: 56, height: 56)
                        .background(
                            LinearGradient(
                                colors: [IwmPalette.emeraldHeroStart, IwmPalette.emeraldHeroEnd],
                                startPoint: .topLeading,
                                endPoint: .bottomTrailing
                            ),
                            in: Circle()
                        )

                    VStack(alignment: .leading, spacing: 4) {
                        Text(client.fullName)
                            .font(.title3.weight(.bold))
                            .foregroundStyle(IwmPalette.textPrimary)

                        if let idNum = client.identification, !idNum.isEmpty {
                            metaLine(icon: "person.text.rectangle", text: idNum)
                        }
                        if let phone = client.phone, !phone.isEmpty {
                            metaLine(icon: "phone", text: phone)
                        }
                        if let address = client.address, !address.isEmpty {
                            metaLine(icon: "mappin.and.ellipse", text: address)
                        }
                        if let workplace = client.workplace, !workplace.isEmpty {
                            metaLine(icon: "briefcase", text: workplace)
                        }
                    }
                }

                Divider().overlay(IwmPalette.borderSoft.opacity(0.75))

                HStack(spacing: 8) {
                    PastelCircleAction(
                        label: "Llamar",
                        symbol: "phone.fill",
                        background: IwmPalette.infoBg,
                        tint: IwmPalette.infoInk,
                        isDisabled: (client.phone ?? "").trimmingCharacters(in: .whitespaces).isEmpty
                    ) {
                        IwmIntents.call(client.phone)
                    }
                    .frame(maxWidth: .infinity)

                    PastelCircleAction(
                        label: "WhatsApp",
                        symbol: "message.fill",
                        background: IwmPalette.successBg,
                        tint: IwmPalette.successInk,
                        isDisabled: (client.phone ?? "").trimmingCharacters(in: .whitespaces).isEmpty
                    ) {
                        IwmIntents.whatsApp(client.phone)
                    }
                    .frame(maxWidth: .infinity)

                    if api.can("documents.upload") {
                        PastelCircleAction(
                            label: "Foto",
                            symbol: "camera.fill",
                            background: IwmPalette.violetBg,
                            tint: IwmPalette.violetInk
                        ) {
                            showCameraSheet = true
                        }
                        .frame(maxWidth: .infinity)
                    }

                    if api.can("clients.edit") {
                        PastelCircleAction(
                            label: "Tarjeta",
                            symbol: "creditcard.fill",
                            background: IwmPalette.warningBg,
                            tint: IwmPalette.warningInk
                        ) {
                            showAddCardSheet = true
                        }
                        .frame(maxWidth: .infinity)
                    }
                }

                if api.can("loans.create") {
                    PolymetPrimaryButton("+ Nuevo préstamo", symbol: "plus.circle.fill", height: 46) {
                        showCreateLoanSheet = true
                    }
                    .padding(.top, 4)
                }
            }
        }
        .padding(.horizontal, 16)
    }

    private func metaLine(icon: String, text: String) -> some View {
        HStack(spacing: 6) {
            Image(systemName: icon)
                .font(.caption2.weight(.semibold))
                .foregroundStyle(IwmPalette.textMuted)
                .frame(width: 14)
            Text(text)
                .font(.caption)
                .foregroundStyle(IwmPalette.textSecondary)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var segmentedTabs: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(ClientDetailTab.allCases) { tab in
                    PolymetFilterChip(tab.rawValue, selected: selectedTab == tab) {
                        selectedTab = tab
                    }
                }
            }
            .padding(.horizontal, 16)
        }
    }

    @ViewBuilder
    private func tabContent(_ client: ClientDetail) -> some View {
        switch selectedTab {
        case .loans:
            if client.loans.isEmpty {
                PolymetEmptyCard(
                    symbol: "banknote",
                    title: "Sin préstamos",
                    subtitle: ""
                )
            } else {
                PolymetCard(padding: 0) {
                    ForEach(Array(client.loans.enumerated()), id: \.element.id) { idx, loan in
                        NavigationLink {
                            IwmLoanDetailView(api: api, printer: printer, loanId: loan.id)
                        } label: {
                            let status = IwmFormat.loanStatus(loan.status)
                            HStack(spacing: 12) {
                                PolymetMedallion(
                                    symbol: "banknote.fill",
                                    background: IwmPalette.primarySoft,
                                    tint: IwmPalette.brandInk,
                                    size: 40
                                )
                                VStack(alignment: .leading, spacing: 3) {
                                    HStack(spacing: 6) {
                                        Text("#\(loan.loanNumber)")
                                            .font(.subheadline.weight(.bold))
                                            .foregroundStyle(IwmPalette.textPrimary)
                                        PolymetStatusPill(status.label, background: status.bg, foreground: status.fg)
                                    }
                                    Text("Inicio \(IwmFormat.shortDate(loan.startDate)) · \(String(format: "%.1f", loan.interestRate))%")
                                        .font(.caption)
                                        .foregroundStyle(IwmPalette.textMuted)
                                }
                                Spacer(minLength: 6)
                                VStack(alignment: .trailing, spacing: 2) {
                                    Text(IwmFormat.dop(loan.balance))
                                        .font(.subheadline.weight(.bold))
                                        .monospacedDigit()
                                        .foregroundStyle(IwmPalette.textPrimary)
                                    Text("Saldo")
                                        .font(.caption2)
                                        .foregroundStyle(IwmPalette.textMuted)
                                }
                            }
                            .padding(.horizontal, 16)
                            .padding(.vertical, 12)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)

                        if idx < client.loans.count - 1 {
                            Divider().overlay(IwmPalette.borderSoft.opacity(0.75)).padding(.leading, 68)
                        }
                    }
                }
            }

        case .cards:
            if client.cards.isEmpty {
                PolymetEmptyCard(
                    symbol: "creditcard",
                    title: "Sin tarjetas",
                    subtitle: ""
                )
            } else {
                PolymetCard(padding: 0) {
                    ForEach(Array(client.cards.enumerated()), id: \.element.id) { idx, card in
                        HStack(spacing: 12) {
                            PolymetMedallion(
                                symbol: "creditcard.fill",
                                background: IwmPalette.warningBg,
                                tint: IwmPalette.warningInk,
                                size: 40
                            )
                            VStack(alignment: .leading, spacing: 3) {
                                Text("\(card.bank) •••• \(card.last4)")
                                    .font(.subheadline.weight(.bold))
                                    .foregroundStyle(IwmPalette.textPrimary)
                                HStack(spacing: 6) {
                                    if let label = card.label, !label.isEmpty {
                                        Text(label)
                                            .font(.caption)
                                            .foregroundStyle(IwmPalette.textMuted)
                                    }
                                    PolymetStatusPill(
                                        card.active ? "Activa" : "Inactiva",
                                        background: card.active ? IwmPalette.successBg : IwmPalette.surfaceMuted,
                                        foreground: card.active ? IwmPalette.successInk : IwmPalette.textMuted
                                    )
                                }
                            }
                            Spacer(minLength: 6)
                            if api.can("clients.revealCardPin") && card.hasPin {
                                Button {
                                    pinTargetCard = card
                                } label: {
                                    HStack(spacing: 4) {
                                        Image(systemName: "key.fill")
                                            .font(.caption2.weight(.bold))
                                        Text("Ver PIN")
                                            .font(.caption.weight(.bold))
                                    }
                                    .foregroundStyle(IwmPalette.warningInk)
                                    .padding(.horizontal, 10)
                                    .padding(.vertical, 7)
                                    .background(IwmPalette.warningBg, in: Capsule())
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        .padding(.horizontal, 16)
                        .padding(.vertical, 12)

                        if idx < client.cards.count - 1 {
                            Divider().overlay(IwmPalette.borderSoft.opacity(0.75)).padding(.leading, 68)
                        }
                    }
                }
            }

        case .docs:
            VStack(spacing: 12) {
                PolymetSecondaryButton("Subir documento", symbol: "camera.fill") {
                    showCameraSheet = true
                }
                if documents.isEmpty {
                    PolymetEmptyCard(
                        symbol: "doc.text",
                        title: "Sin documentos",
                        subtitle: ""
                    )
                } else {
                    PolymetCard(padding: 0) {
                        ForEach(Array(documents.enumerated()), id: \.element.id) { idx, doc in
                            HStack(spacing: 12) {
                                PolymetMedallion(
                                    symbol: "doc.fill",
                                    background: IwmPalette.violetBg,
                                    tint: IwmPalette.violetInk,
                                    size: 40
                                )
                                VStack(alignment: .leading, spacing: 3) {
                                    Text(doc.name)
                                        .font(.subheadline.weight(.bold))
                                        .foregroundStyle(IwmPalette.textPrimary)
                                        .lineLimit(1)
                                    Text("\(documentCategoryLabel(doc.category)) · \(IwmFormat.shortDate(doc.createdAt))")
                                        .font(.caption)
                                        .foregroundStyle(IwmPalette.textMuted)
                                }
                                Spacer()
                            }
                            .padding(.horizontal, 16)
                            .padding(.vertical, 12)

                            if idx < documents.count - 1 {
                                Divider().overlay(IwmPalette.borderSoft.opacity(0.75)).padding(.leading, 68)
                            }
                        }
                    }
                }
            }

        case .credit:
            if let intel = intelligence {
                CreditIntelligenceCard(report: intel)
            } else {
                PolymetEmptyCard(
                    symbol: "chart.line.uptrend.xyaxis",
                    title: "Sin historial",
                    subtitle: ""
                )
            }
        }
    }

    private func documentCategoryLabel(_ raw: String?) -> String {
        switch (raw ?? "").uppercased() {
        case "IDENTIFICATION", "ID": "Cédula"
        case "RECEIPT", "VOUCHER": "Comprobante"
        case "CONTRACT": "Contrato"
        case "GENERAL", "OTHER", "": "Documento"
        default: "Documento"
        }
    }

    @MainActor
    private func loadAll(silent: Bool = false) async {
        if let cached = api.cachedClientDetails[clientId] {
            client = cached
        }
        let hasVisible = client != nil
        if !silent && !hasVisible {
            isLoading = true
            errorMessage = nil
        } else if hasVisible {
            isLoading = false
        }
        do {
            async let detailTask = api.getClient(id: clientId)
            async let intelTask: ClientIntelligenceReport? = try? api.getClientIntelligence(id: clientId)
            async let docsTask: [DocumentItem] = (try? api.getDocuments(clientId: clientId)) ?? []
            let (loadedClient, loadedIntel, loadedDocs) = try await (detailTask, intelTask, docsTask)
            client = loadedClient
            intelligence = loadedIntel
            documents = loadedDocs
            errorMessage = nil
        } catch {
            if !(error is CancellationError) && client == nil {
                errorMessage = error.localizedDescription
            }
        }
        isLoading = false
    }
}

private struct PastelCircleAction: View {
    let label: String
    let symbol: String
    let background: Color
    let tint: Color
    var isDisabled: Bool = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(spacing: 5) {
                Image(systemName: symbol)
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(tint)
                    .frame(width: 44, height: 44)
                    .background(background, in: Circle())
                    .opacity(isDisabled ? 0.4 : 1)
                Text(label)
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(IwmPalette.textSecondary)
                    .lineLimit(1)
            }
        }
        .buttonStyle(.plain)
        .disabled(isDisabled)
        .accessibilityLabel(label)
    }
}

private struct CreditIntelligenceCard: View {
    let report: ClientIntelligenceReport

    private var trafficInfo: (label: String, bg: Color, fg: Color) {
        switch report.trafficLight.uppercased() {
        case "GREEN": ("Bajo", IwmPalette.successBg, IwmPalette.successInk)
        case "YELLOW", "AMBER": ("Medio", IwmPalette.warningBg, IwmPalette.warningInk)
        default: ("Alto", IwmPalette.dangerBg, IwmPalette.dangerInk)
        }
    }

    var body: some View {
        VStack(spacing: 12) {
            PolymetCard(padding: 16) {
                HStack(alignment: .center, spacing: 14) {
                    VStack(spacing: 2) {
                        Text("\(report.score)")
                            .font(.title.weight(.heavy))
                            .monospacedDigit()
                            .foregroundStyle(trafficInfo.fg)
                        Text("SCORE")
                            .font(.caption2.weight(.bold))
                            .foregroundStyle(trafficInfo.fg.opacity(0.8))
                    }
                    .frame(width: 72, height: 72)
                    .background(trafficInfo.bg, in: RoundedRectangle(cornerRadius: 20, style: .continuous))

                    VStack(alignment: .leading, spacing: 5) {
                        HStack(spacing: 6) {
                            Text("Grado \(report.grade)")
                                .font(.headline.weight(.bold))
                                .foregroundStyle(IwmPalette.textPrimary)
                            PolymetStatusPill(trafficInfo.label, background: trafficInfo.bg, foreground: trafficInfo.fg)
                        }
                        Text(report.headline)
                            .font(.footnote.weight(.medium))
                            .foregroundStyle(IwmPalette.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }

                Divider().overlay(IwmPalette.borderSoft.opacity(0.75)).padding(.vertical, 12)

                HStack(spacing: 8) {
                    metricBox("Total", "\(report.metrics.totalLoans)")
                    metricBox("Activos", "\(report.metrics.activeLoans)")
                    metricBox("Saldados", "\(report.metrics.paidLoans)")
                    metricBox("Atrasados", "\(report.metrics.overdueLoans)")
                }

                if let rate = report.metrics.onTimeRatePct {
                    HStack {
                        Text("Puntualidad de pago")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(IwmPalette.textMuted)
                        Spacer()
                        Text("\(String(format: "%.0f", rate))%")
                            .font(.caption.weight(.bold))
                            .monospacedDigit()
                            .foregroundStyle(IwmPalette.textPrimary)
                    }
                    .padding(.top, 10)
                }

                if let suggested = report.metrics.suggestedMaxAmount {
                    HStack {
                        Text("Monto máximo sugerido")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(IwmPalette.textMuted)
                        Spacer()
                        Text(IwmFormat.dop(suggested, decimals: 0))
                            .font(.caption.weight(.bold))
                            .monospacedDigit()
                            .foregroundStyle(IwmPalette.brandInk)
                    }
                    .padding(.top, 4)
                }

                Text(report.paymentBehavior.summary)
                    .font(.footnote)
                    .foregroundStyle(IwmPalette.textSecondary)
                    .padding(.top, 10)
            }

            if !report.riskAlerts.isEmpty {
                PolymetCard(padding: 16) {
                    Text("Alertas de riesgo")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(IwmPalette.textPrimary)
                        .padding(.bottom, 8)

                    VStack(spacing: 8) {
                        ForEach(report.riskAlerts) { alert in
                            let isHigh = alert.severity.uppercased() == "HIGH" || alert.severity.uppercased() == "CRITICAL"
                            HStack(alignment: .top, spacing: 10) {
                                Image(systemName: isHigh ? "exclamationmark.triangle.fill" : "info.circle.fill")
                                    .foregroundStyle(isHigh ? IwmPalette.dangerInk : IwmPalette.warningInk)
                                    .padding(.top, 2)
                                Text(alert.message)
                                    .font(.caption.weight(.medium))
                                    .foregroundStyle(IwmPalette.textPrimary)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                            }
                            .padding(10)
                            .background(
                                isHigh ? IwmPalette.dangerBg.opacity(0.7) : IwmPalette.warningBg.opacity(0.7),
                                in: RoundedRectangle(cornerRadius: 12, style: .continuous)
                            )
                        }
                    }
                }
            }
        }
    }

    private func metricBox(_ title: String, _ value: String) -> some View {
        VStack(spacing: 2) {
            Text(value)
                .font(.subheadline.weight(.bold))
                .monospacedDigit()
                .foregroundStyle(IwmPalette.textPrimary)
            Text(title)
                .font(.caption2)
                .foregroundStyle(IwmPalette.textMuted)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 8)
        .background(IwmPalette.surfaceSubtle, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
}

private struct UploadDocumentNameSheet: View {
    @ObservedObject var api: IwmApiClient
    let clientId: Int
    let jpegData: Data
    let onUploaded: (DocumentItem) -> Void
    @Environment(\.dismiss) private var dismiss

    @State private var name = ""
    @State private var category = "IDENTIFICATION"
    @State private var isUploading = false
    @State private var errorMessage: String?

    private let categories: [(label: String, value: String)] = [
        ("Cédula", "IDENTIFICATION"),
        ("Comprobante", "RECEIPT"),
        ("Contrato", "CONTRACT"),
        ("Otro", "OTHER"),
    ]

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    PolymetCard(padding: 16) {
                        VStack(alignment: .leading, spacing: 12) {
                            PolymetFormField("Nombre *", placeholder: "Cédula frontal", text: $name)

                            Text("Categoría")
                                .font(.caption.weight(.bold))
                                .foregroundStyle(IwmPalette.textSecondary)
                            ScrollView(.horizontal, showsIndicators: false) {
                                HStack(spacing: 8) {
                                    ForEach(categories, id: \.value) { cat in
                                        PolymetFilterChip(cat.label, selected: category == cat.value) {
                                            category = cat.value
                                        }
                                    }
                                }
                            }
                            Text("Tamaño: \(max(1, jpegData.count / 1024)) KB")
                                .font(.caption2)
                                .foregroundStyle(IwmPalette.textMuted)
                        }
                    }

                    if let errorMessage {
                        Text(errorMessage)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(IwmPalette.dangerInk)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }

                    PolymetPrimaryButton(
                        "Subir documento",
                        symbol: "arrow.up.doc.fill",
                        isLoading: isUploading,
                        isDisabled: name.trimmingCharacters(in: .whitespaces).isEmpty
                    ) {
                        Task { await upload() }
                    }
                }
                .padding(16)
            }
            .background(IwmPalette.canvas)
            .navigationTitle("Guardar documento")
#if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
#endif
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { dismiss() }
                        .foregroundStyle(IwmPalette.textSecondary)
                }
            }
        }
    }

    @MainActor
    private func upload() async {
        isUploading = true
        errorMessage = nil
        do {
            let doc = try await api.uploadClientDocument(
                clientId: clientId,
                name: name.trimmingCharacters(in: .whitespacesAndNewlines),
                category: category,
                jpegData: jpegData
            )
            onUploaded(doc)
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
        isUploading = false
    }
}

private struct AddClientCardSheet: View {
    @ObservedObject var api: IwmApiClient
    let clientId: Int
    let onAdded: () -> Void
    @Environment(\.dismiss) private var dismiss

    @State private var bank = "BHD"
    @State private var last4 = ""
    @State private var pin = ""
    @State private var isSaving = false
    @State private var errorMessage: String?

    private let commonBanks = ["BHD", "Popular", "Banreservas", "Scotiabank", "Santa Cruz"]

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    PolymetCard(padding: 16) {
                        VStack(alignment: .leading, spacing: 12) {
                            Text("Banco")
                                .font(.caption.weight(.bold))
                                .foregroundStyle(IwmPalette.textSecondary)
                            ScrollView(.horizontal, showsIndicators: false) {
                                HStack(spacing: 8) {
                                    ForEach(commonBanks, id: \.self) { b in
                                        PolymetFilterChip(b, selected: bank == b) { bank = b }
                                    }
                                }
                            }
                            PolymetFormField("Otro banco", placeholder: "Nombre del banco", text: $bank)
                            PolymetFormField("Últimos 4 dígitos *", placeholder: "1234", text: $last4, isDecimal: true)
                            PolymetFormField("PIN de tarjeta (opcional)", placeholder: "4 dígitos", text: $pin, isDecimal: true)
                        }
                    }

                    if let errorMessage {
                        Text(errorMessage)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(IwmPalette.dangerInk)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }

                    PolymetPrimaryButton(
                        "Agregar tarjeta",
                        symbol: "creditcard.fill",
                        isLoading: isSaving,
                        isDisabled: bank.trimmingCharacters(in: .whitespaces).isEmpty ||
                            last4.filter(\.isNumber).count != 4
                    ) {
                        Task { await save() }
                    }
                }
                .padding(16)
            }
            .background(IwmPalette.canvas)
            .navigationTitle("Agregar tarjeta")
#if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
#endif
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { dismiss() }
                        .foregroundStyle(IwmPalette.textSecondary)
                }
            }
        }
    }

    @MainActor
    private func save() async {
        isSaving = true
        errorMessage = nil
        do {
            _ = try await api.addClientCard(
                clientId: clientId,
                bank: bank.trimmingCharacters(in: .whitespacesAndNewlines),
                last4: String(last4.filter(\.isNumber).suffix(4)),
                pin: pin.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : pin.trimmingCharacters(in: .whitespacesAndNewlines)
            )
            onAdded()
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
        isSaving = false
    }
}

private struct ClientRevealPinSheet: View {
    @ObservedObject var api: IwmApiClient
    let clientId: Int
    let card: ClientCardSummary
    @Environment(\.dismiss) private var dismiss

    @State private var accessPin = ""
    @State private var revealedPin: String?
    @State private var isLoading = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            VStack(spacing: 16) {
                PolymetCard(padding: 18) {
                    VStack(spacing: 14) {
                        PolymetMedallion(symbol: "key.fill", background: IwmPalette.warningBg, tint: IwmPalette.warningInk, size: 48)
                        Text("\(card.bank) •••• \(card.last4)")
                            .font(.headline.weight(.bold))
                            .foregroundStyle(IwmPalette.textPrimary)

                        if let revealedPin {
                            Text(revealedPin)
                                .font(.system(size: 36, weight: .heavy, design: .rounded))
                                .monospacedDigit()
                                .tracking(6)
                                .foregroundStyle(IwmPalette.brandInk)
                                .padding(.vertical, 10)
                                .padding(.horizontal, 24)
                                .background(IwmPalette.primarySoft, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                        } else {
                            SecureField("PIN de acceso", text: $accessPin)
                                .font(.title3.weight(.semibold))
                                .multilineTextAlignment(.center)
#if os(iOS)
                                .keyboardType(.numberPad)
#endif
                                .frame(height: 48)
                                .background(IwmPalette.surfaceSubtle, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                                .overlay {
                                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                                        .stroke(IwmPalette.borderSoft, lineWidth: 1)
                                }

                            if let errorMessage {
                                Text(errorMessage)
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(IwmPalette.dangerInk)
                            }

                            PolymetPrimaryButton(
                                "Mostrar PIN",
                                symbol: "eye.fill",
                                isLoading: isLoading,
                                isDisabled: accessPin.trimmingCharacters(in: .whitespaces).isEmpty
                            ) {
                                Task { await reveal() }
                            }
                        }
                    }
                    .frame(maxWidth: .infinity)
                }
                Spacer()
            }
            .padding(16)
            .background(IwmPalette.canvas)
            .navigationTitle("Ver PIN")
#if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
#endif
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cerrar") { dismiss() }
                        .foregroundStyle(IwmPalette.textSecondary)
                }
            }
        }
    }

    @MainActor
    private func reveal() async {
        isLoading = true
        errorMessage = nil
        do {
            let res = try await api.revealCardPin(
                clientId: clientId,
                cardId: card.id,
                accessPin: accessPin.trimmingCharacters(in: .whitespacesAndNewlines)
            )
            revealedPin = res.pin
        } catch {
            errorMessage = error.localizedDescription
        }
        isLoading = false
    }
}
