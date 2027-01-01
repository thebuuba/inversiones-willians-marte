import SwiftUI
import Combine
#if canImport(UIKit)
import UIKit
#endif
#if canImport(PhotosUI) && os(iOS)
import PhotosUI
#endif

// MARK: - Loans Directory

public struct IwmLoansView: View {
    @ObservedObject public var api: IwmApiClient
    @ObservedObject public var printer: IosPrinterManager
    public let isCollector: Bool

    @State private var search = ""
    @State private var selectedStatus = ""
    @State private var loans: [LoanListItem] = []
    @State private var totalCount = 0
    @State private var isLoading = true
    @State private var errorMessage: String?
    @State private var showCreateSheet = false
    @State private var searchTask: Task<Void, Never>?

    private let filters: [(label: String, value: String)] = [
        ("Todos", ""),
        ("Activos", "ACTIVE"),
        ("Atrasados", "OVERDUE"),
        ("Saldados", "PAID"),
    ]

    public init(api: IwmApiClient, printer: IosPrinterManager, isCollector: Bool) {
        self.api = api
        self.printer = printer
        self.isCollector = isCollector
    }

    public var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                PolymetSearchBar(text: $search, placeholder: "Buscar por # préstamo o cliente")
                    .padding(.horizontal, 16)

                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(filters, id: \.value) { item in
                            PolymetFilterChip(item.label, selected: selectedStatus == item.value) {
                                guard selectedStatus != item.value else { return }
                                selectedStatus = item.value
                                Task { await loadLoans() }
                            }
                        }
                    }
                    .padding(.horizontal, 16)
                }

                if isLoading && loans.isEmpty {
                    PolymetLoadingView("Cargando préstamos...")
                } else if let errorMessage, loans.isEmpty {
                    PolymetErrorCard(message: errorMessage) {
                        Task { await loadLoans() }
                    }
                } else if loans.isEmpty {
                    PolymetEmptyCard(
                        symbol: "banknote",
                        title: "Sin préstamos",
                        subtitle: "No hay resultados para este filtro."
                    )
                    .padding(.horizontal, 16)
                } else {
                    HStack {
                        Text("\(totalCount) préstamo\(totalCount == 1 ? "" : "s")")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(IwmPalette.textMuted)
                        Spacer()
                        if isLoading {
                            ProgressView().tint(IwmPalette.actionPrimary).scaleEffect(0.75)
                        }
                    }
                    .padding(.horizontal, 20)

                    PolymetCard(padding: 0) {
                        ForEach(Array(loans.enumerated()), id: \.element.id) { index, loan in
                            NavigationLink {
                                IwmLoanDetailView(api: api, printer: printer, loanId: loan.id)
                            } label: {
                                LoanListRow(loan: loan)
                            }
                            .buttonStyle(.plain)

                            if index < loans.count - 1 {
                                Divider()
                                    .overlay(IwmPalette.borderSoft.opacity(0.75))
                                    .padding(.leading, 16)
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
        .navigationTitle("Préstamos")
#if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
#endif
        .toolbar {
            if api.can("loans.create") {
                ToolbarItem(placement: .primaryAction) {
                    Button {
                        showCreateSheet = true
                    } label: {
                        HStack(spacing: 4) {
                            Image(systemName: "plus").font(.caption.weight(.bold))
                            Text("Nuevo").font(.caption.weight(.bold))
                        }
                        .foregroundStyle(IwmPalette.actionForeground)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 6)
                        .background(IwmPalette.actionPrimary, in: Capsule())
                    }
                    .buttonStyle(.plain)
                }
            }
        }
        .refreshable {
            await loadLoans()
        }
        .task {
            await loadLoans()
        }
        .onChange(of: search) { _, _ in
            searchTask?.cancel()
            searchTask = Task {
                try? await Task.sleep(nanoseconds: 320_000_000)
                if !Task.isCancelled {
                    await loadLoans()
                }
            }
        }
        .onChange(of: api.syncRevision) { _, _ in
            Task { await loadLoans(silent: true) }
        }
        .sheet(isPresented: $showCreateSheet) {
            CreateLoanSheet(api: api) {
                Task { await loadLoans() }
            }
        }
    }

    @MainActor
    private func loadLoans(silent: Bool = false) async {
        let trimmed = search.trimmingCharacters(in: .whitespacesAndNewlines)
        let isDefaultQuery = trimmed.isEmpty && selectedStatus.isEmpty
        if isDefaultQuery, let cached = api.cachedLoans {
            loans = cached.data
            totalCount = cached.total
        }
        let hasVisibleData = !loans.isEmpty
        if !silent && !hasVisibleData {
            isLoading = true
            errorMessage = nil
        } else if hasVisibleData {
            isLoading = false
        }
        do {
            let res = try await api.getLoans(
                search: trimmed.isEmpty ? nil : trimmed,
                status: selectedStatus.isEmpty ? nil : selectedStatus,
                take: 100
            )
            loans = res.data
            totalCount = res.total
            errorMessage = nil
        } catch {
            if !(error is CancellationError) && loans.isEmpty {
                errorMessage = error.localizedDescription
            }
        }
        isLoading = false
    }
}

private struct LoanListRow: View {
    let loan: LoanListItem

    private var effectiveStatus: (label: String, bg: Color, fg: Color) {
        let s = loan.status.uppercased()
        if s == "PAID" || s == "WRITTEN_OFF" {
            return IwmFormat.loanStatus(s)
        }
        return IwmFormat.loanStatus(loan.collectionStatus)
    }

    private var isDelinquent: Bool {
        let cs = loan.collectionStatus.uppercased()
        return cs == "LATE" || cs == "OVERDUE" || cs == "EXPIRED"
    }

    private var progress: Double {
        guard loan.totalInstallments > 0 else { return 0 }
        return min(1, max(0, Double(loan.paidInstallments) / Double(loan.totalInstallments)))
    }

    var body: some View {
        let st = effectiveStatus
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top, spacing: 10) {
                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 6) {
                        Text("#\(loan.loanNumber)")
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(IwmPalette.brandInk)
                        PolymetStatusPill(st.label, background: st.bg, foreground: st.fg)
                    }
                    Text(loan.client.fullName)
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(IwmPalette.textPrimary)
                        .lineLimit(1)
                }

                Spacer(minLength: 6)

                VStack(alignment: .trailing, spacing: 2) {
                    Text(IwmFormat.dop(loan.balance, decimals: 0))
                        .font(.subheadline.weight(.bold))
                        .monospacedDigit()
                        .foregroundStyle(isDelinquent ? IwmPalette.dangerInk : IwmPalette.textPrimary)
                    Text("Próx: \(IwmFormat.shortDate(loan.nextPaymentDate))")
                        .font(.caption2)
                        .foregroundStyle(IwmPalette.textMuted)
                }
            }

            HStack(spacing: 8) {
                ProgressView(value: progress)
                    .tint(isDelinquent ? IwmPalette.dangerSolid : IwmPalette.actionPrimary)
                Text("\(loan.paidInstallments)/\(loan.totalInstallments)")
                    .font(.caption2.weight(.bold))
                    .monospacedDigit()
                    .foregroundStyle(IwmPalette.textMuted)
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .contentShape(Rectangle())
    }
}

public struct CreateLoanSheet: View {
    @ObservedObject var api: IwmApiClient
    let preselectedClientId: Int?
    let onCreated: () -> Void
    @Environment(\.dismiss) private var dismiss

    @State private var clients: [ClientListItem] = []
    @State private var products: [LoanProductItem] = []
    @State private var portfolios: [PortfolioItem] = []

    @State private var selectedClientId: Int?
    @State private var clientSearch = ""
    @State private var isPickingClient = false
    @State private var selectedPortfolioId: String? = nil

    // Calculation mode: "FIXED", "INDEFINITE", "NO_INTEREST"
    @State private var mode = "FIXED"
    // Payment frequency: "MONTHLY", "BIWEEKLY", "WEEKLY"
    @State private var paymentFrequency = "MONTHLY"

    @State private var principalText = ""
    @State private var interestRateText = "10"
    @State private var termText = "12"
    @State private var startDateValue = Date()
    @State private var firstPaymentDateValue = Calendar.current.date(byAdding: .month, value: 1, to: Date()) ?? Date()
    @State private var customPaymentText = ""
    @State private var closingFeeText = ""
    @State private var skipNonWorkingDays = false
    @State private var lateFeeEnabled = true
    @State private var notes = ""

    @State private var isLoading = true
    @State private var isSaving = false
    @State private var errorMessage: String?

    private let modes: [(label: String, value: String)] = [
        ("Tasa fija", "FIXED"),
        ("Indefinido", "INDEFINITE"),
        ("Sin interés", "NO_INTEREST"),
    ]

    private let frequencies: [(label: String, value: String)] = [
        ("Mensual", "MONTHLY"),
        ("Quincenal", "BIWEEKLY"),
        ("Semanal", "WEEKLY"),
    ]

    private let quickPrincipals: [Double] = [5_000, 10_000, 20_000, 50_000]
    private let quickRates: [Double] = [5, 10, 15, 20]

    public init(api: IwmApiClient, preselectedClientId: Int? = nil, onCreated: @escaping () -> Void) {
        self.api = api
        self.preselectedClientId = preselectedClientId
        self.onCreated = onCreated
        _selectedClientId = State(initialValue: preselectedClientId)
    }

    private var amortizationType: String {
        switch mode {
        case "INDEFINITE": "INDEFINITE"
        case "NO_INTEREST": "REDUCING"
        default: "FIXED"
        }
    }

    private var selectedClient: ClientListItem? {
        guard let id = selectedClientId else { return nil }
        return clients.first(where: { $0.id == id })
    }

    private var selectedPortfolio: PortfolioItem? {
        guard let id = selectedPortfolioId else { return nil }
        return portfolios.first(where: { $0.id == id })
    }

    private var isNoLateFeePortfolio: Bool {
        selectedPortfolio?.noLateFee == true
    }

    private var filteredClients: [ClientListItem] {
        let q = clientSearch.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if q.isEmpty {
            return Array(clients.prefix(8))
        }
        return Array(clients.filter {
            $0.fullName.lowercased().contains(q)
                || ($0.identification ?? "").lowercased().contains(q)
                || ($0.phone ?? "").lowercased().contains(q)
        }.prefix(12))
    }

    private var principalValue: Double {
        max(0, parseDouble(principalText) ?? 0)
    }

    private var effectiveRate: Double {
        mode == "NO_INTEREST" ? 0 : max(0, parseDouble(interestRateText) ?? 0)
    }

    private var effectiveTerm: Int {
        if mode == "INDEFINITE" { return 1 }
        return max(1, Int(termText.trimmingCharacters(in: .whitespaces)) ?? 1)
    }

    private var customPaymentValue: Double {
        max(0, parseDouble(customPaymentText) ?? 0)
    }

    private var closingFeeValue: Double {
        max(0, parseDouble(closingFeeText) ?? 0)
    }

    private var periodicRate: Double {
        switch paymentFrequency {
        case "BIWEEKLY": effectiveRate / 2.0
        case "WEEKLY": effectiveRate / 4.0
        default: effectiveRate
        }
    }

    private var loanPreview: (installment: Double, interest: Double, total: Double, netDisbursed: Double) {
        let p = principalValue
        let t = Double(effectiveTerm)
        let custom = customPaymentValue
        let cuota: Double
        let interes: Double
        let total: Double

        switch mode {
        case "NO_INTEREST":
            cuota = t > 0 ? (p / t) : 0
            interes = 0
            total = p
        case "INDEFINITE":
            cuota = custom > 0 ? custom : p * (periodicRate / 100.0)
            interes = cuota
            total = p + cuota
        default:
            cuota = custom > 0 ? custom : ((t > 0 ? (p / t) : 0) + p * (periodicRate / 100.0))
            total = cuota * t
            interes = max(0, total - p)
        }

        let net = max(0, p - closingFeeValue)
        return (cuota, interes, total, net)
    }

    private var closingFeeInvalid: Bool {
        closingFeeValue > 0 && principalValue > 0 && closingFeeValue >= principalValue
    }

    public var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    if isLoading && clients.isEmpty {
                        PolymetLoadingView("Cargando datos...")
                    } else {
                        clientSection
                        portfolioSection
                        modeAndFrequencySection
                        amountsAndTermsSection
                        datesAndOptionsSection
                        liveSummaryCard

                        if let errorMessage {
                            Text(errorMessage)
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(IwmPalette.dangerInk)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .padding(.horizontal, 4)
                        }

                        PolymetPrimaryButton(
                            "Crear préstamo",
                            symbol: "plus.circle.fill",
                            isLoading: isSaving,
                            isDisabled: selectedClientId == nil || principalValue <= 0 || closingFeeInvalid
                        ) {
                            Task { await create() }
                        }
                    }
                }
                .padding(16)
                .padding(.bottom, 24)
            }
            .background(IwmPalette.canvas)
            .navigationTitle("Nuevo préstamo")
#if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
#endif
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { dismiss() }
                        .foregroundStyle(IwmPalette.textSecondary)
                }
            }
            .task { await loadOptions() }
            .onChange(of: startDateValue) { _, _ in
                syncFirstPaymentDate()
            }
            .onChange(of: paymentFrequency) { _, _ in
                syncFirstPaymentDate()
            }
            .onChange(of: mode) { _, newMode in
                if newMode == "NO_INTEREST" {
                    interestRateText = "0"
                } else if (parseDouble(interestRateText) ?? 0) <= 0 {
                    interestRateText = "10"
                }
            }
            .onChange(of: selectedPortfolioId) { _, _ in
                if isNoLateFeePortfolio {
                    lateFeeEnabled = false
                }
            }
        }
    }

    private var clientSection: some View {
        PolymetCard(padding: 16) {
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Text("Cliente *")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(IwmPalette.textSecondary)
                    Spacer()
                    if selectedClient != nil && !isPickingClient {
                        Button("Cambiar") {
                            isPickingClient = true
                        }
                        .font(.caption.weight(.bold))
                        .foregroundStyle(IwmPalette.brandInk)
                        .buttonStyle(.plain)
                    }
                }

                if let client = selectedClient, !isPickingClient {
                    HStack(spacing: 10) {
                        Text(IwmFormat.initials(client.fullName))
                            .font(.caption.weight(.bold))
                            .foregroundStyle(IwmPalette.brandInk)
                            .frame(width: 36, height: 36)
                            .background(IwmPalette.primarySoft, in: Circle())
                        VStack(alignment: .leading, spacing: 2) {
                            Text(client.fullName)
                                .font(.subheadline.weight(.bold))
                                .foregroundStyle(IwmPalette.textPrimary)
                            if let phone = client.phone, !phone.isEmpty {
                                Text(phone)
                                    .font(.caption2)
                                    .foregroundStyle(IwmPalette.textMuted)
                            }
                        }
                        Spacer()
                        Image(systemName: "checkmark.circle.fill")
                            .foregroundStyle(IwmPalette.actionPrimary)
                    }
                    .padding(10)
                    .background(IwmPalette.surfaceSubtle, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                } else {
                    PolymetSearchBar(text: $clientSearch, placeholder: "Buscar por nombre, cédula o teléfono")
                    if filteredClients.isEmpty {
                        Text("No se encontraron clientes.")
                            .font(.caption)
                            .foregroundStyle(IwmPalette.textMuted)
                            .padding(.vertical, 6)
                    } else {
                        VStack(spacing: 0) {
                            ForEach(Array(filteredClients.enumerated()), id: \.element.id) { idx, c in
                                Button {
                                    selectedClientId = c.id
                                    clientSearch = ""
                                    isPickingClient = false
                                } label: {
                                    HStack {
                                        VStack(alignment: .leading, spacing: 2) {
                                            Text(c.fullName)
                                                .font(.subheadline.weight(.semibold))
                                                .foregroundStyle(IwmPalette.textPrimary)
                                            if let sub = c.phone ?? c.identification, !sub.isEmpty {
                                                Text(sub)
                                                    .font(.caption2)
                                                    .foregroundStyle(IwmPalette.textMuted)
                                            }
                                        }
                                        Spacer()
                                        if selectedClientId == c.id {
                                            Image(systemName: "checkmark.circle.fill")
                                                .foregroundStyle(IwmPalette.actionPrimary)
                                        }
                                    }
                                    .padding(.vertical, 8)
                                    .padding(.horizontal, 6)
                                    .contentShape(Rectangle())
                                }
                                .buttonStyle(.plain)

                                if idx < filteredClients.count - 1 {
                                    Divider().overlay(IwmPalette.borderSoft.opacity(0.6))
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    private var portfolioSection: some View {
        PolymetCard(padding: 16) {
            VStack(alignment: .leading, spacing: 10) {
                Text("Cartera (opcional)")
                    .font(.caption.weight(.bold))
                    .foregroundStyle(IwmPalette.textSecondary)

                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        PolymetFilterChip("Sin cartera", selected: selectedPortfolioId == nil) {
                            selectedPortfolioId = nil
                        }
                        ForEach(portfolios) { p in
                            PolymetFilterChip(p.name, selected: selectedPortfolioId == p.id) {
                                selectedPortfolioId = p.id
                            }
                        }
                    }
                }

                if isNoLateFeePortfolio {
                    HStack(spacing: 6) {
                        Image(systemName: "info.circle.fill")
                            .font(.caption)
                            .foregroundStyle(IwmPalette.violetInk)
                        Text("Sin mora por política de cartera")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(IwmPalette.violetInk)
                    }
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .background(IwmPalette.violetBg, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                }
            }
        }
    }

    private var modeAndFrequencySection: some View {
        PolymetCard(padding: 16) {
            VStack(alignment: .leading, spacing: 12) {
                VStack(alignment: .leading, spacing: 6) {
                    Text("Modalidad de cálculo")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(IwmPalette.textSecondary)
                    HStack(spacing: 8) {
                        ForEach(modes, id: \.value) { m in
                            PolymetFilterChip(m.label, selected: mode == m.value) {
                                mode = m.value
                            }
                        }
                    }
                }

                VStack(alignment: .leading, spacing: 6) {
                    Text("Frecuencia de pago")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(IwmPalette.textSecondary)
                    HStack(spacing: 8) {
                        ForEach(frequencies, id: \.value) { f in
                            PolymetFilterChip(f.label, selected: paymentFrequency == f.value) {
                                paymentFrequency = f.value
                            }
                        }
                    }
                }
            }
        }
    }

    private var amountsAndTermsSection: some View {
        PolymetCard(padding: 16) {
            VStack(alignment: .leading, spacing: 12) {
                HStack(alignment: .top, spacing: 10) {
                    PolymetFormField("Capital (RD$) *", placeholder: "20000", text: $principalText, isDecimal: true)
                    if mode != "NO_INTEREST" {
                        PolymetFormField("Tasa mensual (%)", placeholder: "10", text: $interestRateText, isDecimal: true)
                    } else {
                        PolymetFormField("Cuotas", placeholder: "12", text: $termText, isDecimal: true)
                    }
                }

                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(quickPrincipals, id: \.self) { amt in
                            let label = "RD$ \(Int(amt).formatted())"
                            PolymetFilterChip(label, selected: principalValue == amt) {
                                principalText = "\(Int(amt))"
                            }
                        }
                    }
                }

                if mode != "NO_INTEREST" {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            ForEach(quickRates, id: \.self) { r in
                                PolymetFilterChip("\(Int(r))%", selected: effectiveRate == r) {
                                    interestRateText = "\(Int(r))"
                                }
                            }
                        }
                    }
                }

                if mode != "INDEFINITE" && mode != "NO_INTEREST" {
                    PolymetFormField("Número de cuotas", placeholder: "12", text: $termText, isDecimal: true)
                }

                PolymetFormField("Cuota fija personalizada (opcional)", placeholder: "Dejar vacío para cálculo automático", text: $customPaymentText, isDecimal: true)
                PolymetFormField("Gastos de cierre (RD$, opcional)", placeholder: "0.00", text: $closingFeeText, isDecimal: true)

                if closingFeeInvalid {
                    Text("Los gastos de cierre deben ser menores al capital.")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(IwmPalette.dangerInk)
                }
            }
        }
    }

    private var datesAndOptionsSection: some View {
        PolymetCard(padding: 16) {
            VStack(alignment: .leading, spacing: 12) {
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Inicio")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(IwmPalette.textSecondary)
                        DatePicker("Inicio", selection: $startDateValue, displayedComponents: .date)
                            .labelsHidden()
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)

                    VStack(alignment: .leading, spacing: 4) {
                        Text("Primer pago")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(IwmPalette.textSecondary)
                        DatePicker("Primer pago", selection: $firstPaymentDateValue, displayedComponents: .date)
                            .labelsHidden()
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }

                Divider().overlay(IwmPalette.borderSoft.opacity(0.75))

                Toggle("Saltar domingos y feriados RD", isOn: $skipNonWorkingDays)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(IwmPalette.textPrimary)
                    .tint(IwmPalette.actionPrimary)

                Toggle("Cobrar mora", isOn: $lateFeeEnabled)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(isNoLateFeePortfolio ? IwmPalette.textMuted : IwmPalette.textPrimary)
                    .tint(IwmPalette.actionPrimary)
                    .disabled(isNoLateFeePortfolio)

                PolymetFormField("Notas (opcional)", placeholder: "Observaciones del préstamo", text: $notes)
            }
        }
    }

    private var liveSummaryCard: some View {
        let preview = loanPreview
        return PolymetCard(padding: 16) {
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Text("Resumen")
                        .font(.subheadline.weight(.heavy))
                        .foregroundStyle(IwmPalette.textPrimary)
                    Spacer()
                    PolymetStatusPill(
                        IwmFormat.paymentFrequencyLabel(paymentFrequency),
                        background: IwmPalette.primarySoft,
                        foreground: IwmPalette.brandInk
                    )
                }

                Divider().overlay(IwmPalette.borderSoft.opacity(0.75))

                summaryRow(
                    mode == "INDEFINITE" ? "Interés por período" : "Cuota estimada",
                    IwmFormat.dop(preview.installment),
                    highlight: true
                )
                summaryRow("Tasa periódica", String(format: "%.2f%%", periodicRate))
                summaryRow("Interés total", IwmFormat.dop(preview.interest))
                summaryRow("Total a pagar", IwmFormat.dop(preview.total))

                if closingFeeValue > 0 {
                    Divider().overlay(IwmPalette.borderSoft.opacity(0.75))
                    summaryRow("Gastos de cierre", IwmFormat.dop(closingFeeValue))
                    summaryRow("Neto a entregar", IwmFormat.dop(preview.netDisbursed), highlight: true)
                }
            }
        }
    }

    private func summaryRow(_ label: String, _ value: String, highlight: Bool = false) -> some View {
        HStack {
            Text(label)
                .font(highlight ? .subheadline.weight(.bold) : .caption.weight(.semibold))
                .foregroundStyle(highlight ? IwmPalette.textPrimary : IwmPalette.textMuted)
            Spacer()
            Text(value)
                .font(highlight ? .subheadline.weight(.heavy) : .caption.weight(.bold))
                .monospacedDigit()
                .foregroundStyle(highlight ? IwmPalette.brandInk : IwmPalette.textPrimary)
        }
    }

    private func syncFirstPaymentDate() {
        let cal = Calendar.current
        switch paymentFrequency {
        case "BIWEEKLY":
            firstPaymentDateValue = cal.date(byAdding: .day, value: 15, to: startDateValue) ?? startDateValue
        case "WEEKLY":
            firstPaymentDateValue = cal.date(byAdding: .day, value: 7, to: startDateValue) ?? startDateValue
        default:
            firstPaymentDateValue = cal.date(byAdding: .month, value: 1, to: startDateValue) ?? startDateValue
        }
    }

    private func isoString(from date: Date) -> String {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: date)
    }

    @MainActor
    private func loadOptions() async {
        // Hydrate immediately from SWR cache for 0ms open
        if let cachedClients = api.cachedClients?.data {
            clients = cachedClients
        }
        if let cachedProducts = api.cachedLoanProducts {
            products = cachedProducts
        }
        if let cachedPortfolios = api.cachedPortfolios {
            portfolios = cachedPortfolios
        }
        if let pre = preselectedClientId {
            selectedClientId = pre
            isPickingClient = false
        }

        let needsSpinner = clients.isEmpty && products.isEmpty
        let shouldFetchProducts = products.isEmpty
        isLoading = needsSpinner

        async let cTask: PaginatedClients? = try? api.getClients(take: 200)
        async let pTask: [LoanProductItem]? = shouldFetchProducts ? (try? await api.getLoanProducts()) : nil
        async let pfTask: [PortfolioItem]? = try? api.getPortfolios()
        let (cRes, pRes, pfRes) = await (cTask, pTask, pfTask)

        if let cRes { clients = cRes.data }
        if let pRes { products = pRes }
        if let pfRes { portfolios = pfRes }

        if let pre = preselectedClientId {
            selectedClientId = pre
            isPickingClient = false
        } else if selectedClientId == nil {
            isPickingClient = true
        }
        isLoading = false
    }

    @MainActor
    private func resolveProductId() async throws -> String {
        let available: [LoanProductItem]
        if !products.isEmpty {
            available = products
        } else if let cached = api.cachedLoanProducts, !cached.isEmpty {
            available = cached
            products = cached
        } else {
            let fetched = try await api.getLoanProducts()
            available = fetched
            products = fetched
        }
        let targetType = amortizationType.uppercased()
        if let match = available.first(where: { $0.interestType.uppercased() == targetType }) {
            return match.id
        }
        if let fallback = available.first {
            return fallback.id
        }
        throw IwmApiError.http(400, "No hay productos de préstamo configurados en el servidor.")
    }

    @MainActor
    private func create() async {
        guard let clientId = selectedClientId, principalValue > 0 else {
            errorMessage = "Selecciona un cliente y un capital válido."
            return
        }
        if closingFeeInvalid {
            errorMessage = "Los gastos de cierre deben ser menores al capital."
            return
        }
        isSaving = true
        errorMessage = nil
        do {
            let productId = try await resolveProductId()
            let cleanNotes = notes.trimmingCharacters(in: .whitespacesAndNewlines)
            let body = CreateLoanBody(
                clientId: clientId,
                productId: productId,
                principal: principalValue,
                interestRate: effectiveRate,
                term: effectiveTerm,
                startDate: isoString(from: startDateValue),
                firstPaymentDate: isoString(from: firstPaymentDateValue),
                portfolioId: selectedPortfolioId,
                amortizationType: amortizationType,
                paymentFrequency: paymentFrequency,
                customPayment: customPaymentValue > 0 ? customPaymentValue : nil,
                lateFeeEnabled: isNoLateFeePortfolio ? false : lateFeeEnabled,
                closingFeeAmount: closingFeeValue > 0 ? closingFeeValue : nil,
                skipNonWorkingDays: skipNonWorkingDays,
                notes: cleanNotes.isEmpty ? nil : cleanNotes
            )
            _ = try await api.createLoan(body)
            onCreated()
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
        isSaving = false
    }
}

// MARK: - Loan Detail View

private enum LoanDetailTab: String, CaseIterable, Identifiable {
    case schedule = "Cuotas"
    case payments = "Pagos"
    case details = "Detalles"
    var id: String { rawValue }
}

public struct IwmLoanDetailView: View {
    @ObservedObject public var api: IwmApiClient
    @ObservedObject public var printer: IosPrinterManager
    public let loanId: String

    @State private var loan: LoanDetail?
    @State private var settings: SystemSettings?
    @State private var selectedTab: LoanDetailTab = .schedule
    @State private var isLoading = true
    @State private var errorMessage: String?
    @State private var showCollectSheet = false
    @State private var receiptData: IdentifiableReceipt?
    @State private var printBanner: String?

    public init(api: IwmApiClient, printer: IosPrinterManager, loanId: String) {
        self.api = api
        self.printer = printer
        self.loanId = loanId
    }

    public var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if isLoading && loan == nil {
                    PolymetLoadingView("Cargando préstamo...")
                } else if let errorMessage, loan == nil {
                    PolymetErrorCard(message: errorMessage) {
                        Task { await loadAll() }
                    }
                } else if let loan {
                    summaryCard(loan)

                    if let printBanner {
                        HStack(spacing: 8) {
                            Image(systemName: "printer.fill")
                                .foregroundStyle(IwmPalette.brandInk)
                            Text(printBanner)
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(IwmPalette.brandInk)
                            Spacer()
                            Button { self.printBanner = nil } label: {
                                Image(systemName: "xmark")
                                    .font(.caption2.weight(.bold))
                                    .foregroundStyle(IwmPalette.brandInk)
                            }
                            .buttonStyle(.plain)
                        }
                        .padding(.horizontal, 14)
                        .padding(.vertical, 10)
                        .background(IwmPalette.primarySoft, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                        .padding(.horizontal, 16)
                    }

                    HStack(spacing: 8) {
                        ForEach(LoanDetailTab.allCases) { tab in
                            PolymetFilterChip(tab.rawValue, selected: selectedTab == tab) {
                                selectedTab = tab
                            }
                        }
                    }
                    .padding(.horizontal, 16)

                    tabContent(loan)
                        .padding(.horizontal, 16)
                }
            }
            .padding(.top, 12)
            .padding(.bottom, 28)
        }
        .background(IwmPalette.canvas)
        .navigationTitle(loan.map { "Préstamo #\($0.loanNumber)" } ?? "Préstamo")
#if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
#endif
        .refreshable { await loadAll() }
        .task {
            if loan == nil { await loadAll() }
        }
        .onChange(of: api.syncRevision) { _, _ in
            Task { await loadAll(silent: true) }
        }
        .sheet(isPresented: $showCollectSheet) {
            if let loan {
                CollectLoanPaymentSheet(
                    api: api,
                    loan: loan,
                    companyName: settings?.companyName ?? "Inversiones Willians Marte",
                    companyPhone: settings?.companyPhone
                ) { updatedLoan, receipt in
                    self.loan = updatedLoan
                    self.receiptData = IdentifiableReceipt(receipt: receipt, phone: updatedLoan.client.phone)
                }
            }
        }
        .sheet(item: $receiptData) { item in
            PaymentReceiptSheet(
                api: api,
                printer: printer,
                receipt: item.receipt,
                clientPhone: item.phone
            )
        }
    }

    @ViewBuilder
    private func summaryCard(_ loan: LoanDetail) -> some View {
        let cs = loan.collectionStatus.uppercased()
        let isDelinquent = cs == "LATE" || cs == "OVERDUE" || cs == "EXPIRED"
        let isPaid = loan.status.uppercased() == "PAID" || loan.balance <= 0
        let st = isPaid ? IwmFormat.loanStatus("PAID") : IwmFormat.loanStatus(loan.collectionStatus)
        let normProgress = loan.paymentProgress > 1 ? min(1, loan.paymentProgress / 100) : max(0, min(1, loan.paymentProgress))

        PolymetCard(padding: 18) {
            VStack(alignment: .leading, spacing: 12) {
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 4) {
                        HStack(spacing: 8) {
                            Text("#\(loan.loanNumber)")
                                .font(.headline.weight(.bold))
                                .foregroundStyle(IwmPalette.brandInk)
                            PolymetStatusPill(st.label, background: st.bg, foreground: st.fg)
                        }
                        Text(loan.client.fullName)
                            .font(.title3.weight(.bold))
                            .foregroundStyle(IwmPalette.textPrimary)
                    }
                    Spacer()
                    HStack(spacing: 8) {
                        Button { IwmIntents.call(loan.client.phone) } label: {
                            PolymetMedallion(symbol: "phone.fill", background: IwmPalette.infoBg, tint: IwmPalette.infoInk, size: 40)
                        }
                        .buttonStyle(.plain)
                        .disabled((loan.client.phone ?? "").isEmpty)
                        .accessibilityLabel("Llamar")

                        Button { IwmIntents.whatsApp(loan.client.phone) } label: {
                            PolymetMedallion(symbol: "message.fill", background: IwmPalette.successBg, tint: IwmPalette.successInk, size: 40)
                        }
                        .buttonStyle(.plain)
                        .disabled((loan.client.phone ?? "").isEmpty)
                        .accessibilityLabel("WhatsApp")
                    }
                }

                VStack(alignment: .leading, spacing: 3) {
                    Text("Saldo pendiente")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(isDelinquent ? IwmPalette.dangerInk : IwmPalette.textMuted)
                    Text(IwmFormat.dop(loan.balance))
                        .font(.system(size: 32, weight: .heavy, design: .rounded))
                        .monospacedDigit()
                        .foregroundStyle(isDelinquent ? IwmPalette.dangerInk : IwmPalette.textPrimary)
                }

                VStack(spacing: 5) {
                    ProgressView(value: normProgress)
                        .tint(isDelinquent ? IwmPalette.dangerSolid : IwmPalette.actionPrimary)
                    HStack {
                        Text("\(loan.paidInstallments) de \(loan.totalInstallments) cuotas pagadas")
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(IwmPalette.textMuted)
                        Spacer()
                        Text("\(Int((normProgress * 100).rounded()))%")
                            .font(.caption2.weight(.bold))
                            .monospacedDigit()
                            .foregroundStyle(IwmPalette.textSecondary)
                    }
                }

                VStack(spacing: 10) {
                    HStack(spacing: 10) {
                        infoTile("Capital", IwmFormat.dop(loan.principal, decimals: 0))
                        infoTile("Total contrato", IwmFormat.dop(loan.totalAmount, decimals: 0))
                    }
                    HStack(spacing: 10) {
                        infoTile("Tasa", "\(String(format: "%.1f", loan.interestRate))% · \(IwmFormat.interestTypeLabel(loan.interestType))")
                        infoTile("Próximo pago", IwmFormat.shortDate(loan.nextPaymentDate))
                    }
                }

                PolymetPrimaryButton(
                    isPaid ? "Préstamo saldado" : "Cobrar préstamo",
                    symbol: isPaid ? "checkmark.seal.fill" : "dollarsign.circle.fill",
                    height: 46,
                    isDisabled: isPaid
                ) {
                    showCollectSheet = true
                }
                .padding(.top, 4)
            }
        }
        .padding(.horizontal, 16)
    }

    private func infoTile(_ title: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title)
                .font(.caption2.weight(.semibold))
                .foregroundStyle(IwmPalette.textMuted)
            Text(value)
                .font(.caption.weight(.bold))
                .monospacedDigit()
                .foregroundStyle(IwmPalette.textPrimary)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity, minHeight: 54, alignment: .leading)
        .padding(.horizontal, 12)
        .padding(.vertical, 9)
        .background(IwmPalette.surfaceSubtle, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    @ViewBuilder
    private func tabContent(_ loan: LoanDetail) -> some View {
        switch selectedTab {
        case .schedule:
            if loan.schedule.isEmpty {
                PolymetEmptyCard(symbol: "calendar", title: "Sin cuotas", subtitle: "No hay tabla de amortización.")
            } else {
                PolymetCard(padding: 0) {
                    ForEach(Array(loan.schedule.enumerated()), id: \.element.id) { idx, item in
                        let st = IwmFormat.loanStatus(item.status)
                        HStack(spacing: 12) {
                            Text("\(idx + 1)")
                                .font(.caption.weight(.bold))
                                .monospacedDigit()
                                .foregroundStyle(IwmPalette.textSecondary)
                                .frame(width: 28, height: 28)
                                .background(IwmPalette.surfaceMuted, in: Circle())
                            VStack(alignment: .leading, spacing: 2) {
                                Text(IwmFormat.shortDate(item.dueDate))
                                    .font(.subheadline.weight(.bold))
                                    .foregroundStyle(IwmPalette.textPrimary)
                                if let paid = item.paidAmount, paid > 0, paid < item.amount {
                                    Text("Abonado: \(IwmFormat.dop(paid))")
                                        .font(.caption2)
                                        .foregroundStyle(IwmPalette.brandInk)
                                }
                            }
                            Spacer()
                            VStack(alignment: .trailing, spacing: 4) {
                                Text(IwmFormat.dop(item.amount))
                                    .font(.subheadline.weight(.bold))
                                    .monospacedDigit()
                                    .foregroundStyle(IwmPalette.textPrimary)
                                PolymetStatusPill(st.label, background: st.bg, foreground: st.fg)
                            }
                        }
                        .padding(.horizontal, 16)
                        .padding(.vertical, 11)

                        if idx < loan.schedule.count - 1 {
                            Divider().overlay(IwmPalette.borderSoft.opacity(0.75)).padding(.leading, 56)
                        }
                    }
                }
            }

        case .payments:
            if loan.payments.isEmpty {
                PolymetEmptyCard(symbol: "receipt", title: "Sin pagos", subtitle: "Aún no se han registrado pagos en este préstamo.")
            } else {
                PolymetCard(padding: 0) {
                    ForEach(Array(loan.payments.enumerated()), id: \.element.id) { idx, payment in
                        VStack(alignment: .leading, spacing: 10) {
                            HStack(alignment: .top) {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(IwmFormat.dop(payment.amount))
                                        .font(.subheadline.weight(.bold))
                                        .monospacedDigit()
                                        .foregroundStyle(IwmPalette.successInk)
                                    Text("\(IwmFormat.shortDate(payment.paymentDate)) · \(paymentMethodLabel(payment.paymentMethod))")
                                        .font(.caption)
                                        .foregroundStyle(IwmPalette.textMuted)
                                    if let ref = payment.reference, !ref.isEmpty {
                                        Text("Ref: \(ref)")
                                            .font(.caption2)
                                            .foregroundStyle(IwmPalette.textSecondary)
                                    }
                                    if let notes = payment.notes, !notes.isEmpty {
                                        Text(notes)
                                            .font(.caption2)
                                            .foregroundStyle(IwmPalette.textSecondary)
                                    }
                                }
                                Spacer()
                            }

                            HStack(spacing: 8) {
                                Button {
                                    let rec = buildReceipt(loan: loan, payment: payment)
                                    Task { await printReceipt(rec) }
                                } label: {
                                    HStack(spacing: 5) {
                                        Image(systemName: "printer.fill").font(.caption2.weight(.bold))
                                        Text("Imprimir").font(.caption.weight(.bold))
                                    }
                                    .foregroundStyle(IwmPalette.brandInk)
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 7)
                                    .background(IwmPalette.primarySoft, in: Capsule())
                                }
                                .buttonStyle(.plain)

                                Button {
                                    let rec = buildReceipt(loan: loan, payment: payment)
                                    let msg = IosEscPosFormatter.loanPaymentWhatsApp(rec)
                                    if let phone = loan.client.phone, !phone.trimmingCharacters(in: .whitespaces).isEmpty {
                                        IwmIntents.whatsApp(phone, message: msg)
                                    } else {
                                        IwmIntents.shareText(msg)
                                    }
                                } label: {
                                    HStack(spacing: 5) {
                                        Image(systemName: "message.fill").font(.caption2.weight(.bold))
                                        Text("WhatsApp").font(.caption.weight(.bold))
                                    }
                                    .foregroundStyle(IwmPalette.successInk)
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 7)
                                    .background(IwmPalette.successBg, in: Capsule())
                                }
                                .buttonStyle(.plain)

                                Spacer()
                            }
                        }
                        .padding(.horizontal, 16)
                        .padding(.vertical, 12)

                        if idx < loan.payments.count - 1 {
                            Divider().overlay(IwmPalette.borderSoft.opacity(0.75))
                        }
                    }
                }
            }

        case .details:
            PolymetCard(padding: 16) {
                VStack(spacing: 10) {
                    detailRow("Número", "#\(loan.loanNumber)")
                    detailRow("Cliente", loan.client.fullName)
                    detailRow("Capital", IwmFormat.dop(loan.principal))
                    detailRow("Total contrato", IwmFormat.dop(loan.totalAmount))
                    detailRow("Tasa de interés", "\(String(format: "%.2f", loan.interestRate))% (\(IwmFormat.interestTypeLabel(loan.interestType)))")
                    detailRow("Frecuencia", IwmFormat.paymentFrequencyLabel(loan.paymentFreq))
                    detailRow("Plazo", "\(loan.term) cuotas")
                    detailRow("Fecha inicio", IwmFormat.shortDate(loan.startDate))
                    detailRow("Próximo pago", IwmFormat.shortDate(loan.nextPaymentDate))
                    if let notes = loan.notes, !notes.isEmpty {
                        Divider().overlay(IwmPalette.borderSoft.opacity(0.75))
                        VStack(alignment: .leading, spacing: 4) {
                            Text("Notas")
                                .font(.caption.weight(.bold))
                                .foregroundStyle(IwmPalette.textMuted)
                            Text(notes)
                                .font(.footnote)
                                .foregroundStyle(IwmPalette.textPrimary)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
            }
        }
    }

    private func detailRow(_ label: String, _ value: String) -> some View {
        HStack {
            Text(label)
                .font(.caption.weight(.semibold))
                .foregroundStyle(IwmPalette.textMuted)
            Spacer()
            Text(value)
                .font(.caption.weight(.bold))
                .monospacedDigit()
                .foregroundStyle(IwmPalette.textPrimary)
                .multilineTextAlignment(.trailing)
        }
    }

    private func buildReceipt(loan: LoanDetail, payment: LoanPaymentItem) -> IosLoanReceiptData {
        IosLoanReceiptData(
            companyName: settings?.companyName ?? "Inversiones Willians Marte",
            companyPhone: settings?.companyPhone,
            clientName: loan.client.fullName,
            loanNumber: loan.loanNumber,
            amountPaid: payment.amount,
            remainingBalance: loan.balance,
            paymentDate: payment.paymentDate,
            paymentMethod: paymentMethodLabel(payment.paymentMethod),
            reference: payment.reference,
            notes: payment.notes
        )
    }

    @MainActor
    private func printReceipt(_ rec: IosLoanReceiptData) async {
        printBanner = nil
        switch api.session.printMode {
        case .officePc:
            let html = IosReceiptHtmlBuilder.loanPaymentReceipt(rec)
            do {
                printBanner = try await api.sendToOfficePrinterAndConfirm(
                    title: "Recibo Préstamo #\(rec.loanNumber)",
                    kind: "RECEIPT_THERMAL",
                    html: html
                )
            } catch {
                printBanner = error.localizedDescription
            }

        case .bluetooth:
            if let printerId = api.session.printerIdentifier, !printerId.isEmpty {
                let esc = IosEscPosFormatter.loanPaymentEscPos(rec, widthChars: api.session.printerWidthChars)
                do {
                    try await printer.printEscPos(targetId: printerId, data: esc)
                    printBanner = "Recibo enviado a impresora Bluetooth."
                } catch {
                    printBanner = "BLE falló (\(error.localizedDescription)). Abriendo AirPrint..."
                    printer.printAirPrintHtml(
                        title: "Recibo Préstamo #\(rec.loanNumber)",
                        html: IosReceiptHtmlBuilder.loanPaymentReceipt(rec)
                    )
                }
            } else {
                printer.printAirPrintHtml(
                    title: "Recibo Préstamo #\(rec.loanNumber)",
                    html: IosReceiptHtmlBuilder.loanPaymentReceipt(rec)
                )
            }

        case .airprint:
            printer.printAirPrintHtml(
                title: "Recibo Préstamo #\(rec.loanNumber)",
                html: IosReceiptHtmlBuilder.loanPaymentReceipt(rec)
            )
        }
    }

    @MainActor
    private func loadAll(silent: Bool = false) async {
        if let cached = api.cachedLoanDetails[loanId] {
            loan = cached
        }
        if settings == nil, let cachedSettings = api.cachedSettings {
            settings = cachedSettings
        }
        let hasVisible = loan != nil
        if !silent && !hasVisible {
            isLoading = true
            errorMessage = nil
        } else if hasVisible {
            isLoading = false
        }
        do {
            async let loanTask = api.getLoan(id: loanId)
            async let settingsTask: SystemSettings? = try? api.getSettings()
            let (loadedLoan, loadedSettings) = try await (loanTask, settingsTask)
            loan = loadedLoan
            if let loadedSettings {
                settings = loadedSettings
            }
            errorMessage = nil
        } catch {
            if !(error is CancellationError) && loan == nil {
                errorMessage = error.localizedDescription
            }
        }
        isLoading = false
    }
}

private struct IdentifiableReceipt: Identifiable {
    let id = UUID()
    let receipt: IosLoanReceiptData
    let phone: String?
}

private struct CollectLoanPaymentSheet: View {
    @ObservedObject var api: IwmApiClient
    let loan: LoanDetail
    let companyName: String
    let companyPhone: String?
    let onPaid: (LoanDetail, IosLoanReceiptData) -> Void
    @Environment(\.dismiss) private var dismiss

    @State private var amountText: String
    @State private var paymentMethod = "CASH"
    @State private var affectsBalance = true
    @State private var reference = ""
    @State private var notes = ""
    @State private var isSaving = false
    @State private var errorMessage: String?

    private let methods: [(label: String, value: String)] = [
        ("Efectivo", "CASH"),
        ("Transferencia", "TRANSFER"),
        ("Tarjeta", "CARD"),
    ]

    init(
        api: IwmApiClient,
        loan: LoanDetail,
        companyName: String,
        companyPhone: String?,
        onPaid: @escaping (LoanDetail, IosLoanReceiptData) -> Void
    ) {
        self.api = api
        self.loan = loan
        self.companyName = companyName
        self.companyPhone = companyPhone
        self.onPaid = onPaid

        let nextUnpaid = loan.schedule.first { $0.status.uppercased() != "PAID" }
        let suggested: Double
        if let nextUnpaid {
            suggested = max(0, nextUnpaid.amount - (nextUnpaid.paidAmount ?? 0))
        } else {
            suggested = loan.balance
        }
        let initial = suggested > 0 ? suggested : loan.balance
        _amountText = State(initialValue: String(format: "%.2f", initial))
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    PolymetCard(padding: 16) {
                        VStack(alignment: .leading, spacing: 14) {
                            HStack {
                                Text("Saldo actual")
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(IwmPalette.textMuted)
                                Spacer()
                                Text(IwmFormat.dop(loan.balance))
                                    .font(.subheadline.weight(.bold))
                                    .monospacedDigit()
                                    .foregroundStyle(IwmPalette.textPrimary)
                            }

                            PolymetFormField("Monto a cobrar (RD$) *", placeholder: "0.00", text: $amountText, isDecimal: true)

                            VStack(alignment: .leading, spacing: 6) {
                                Text("Método de pago")
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(IwmPalette.textSecondary)
                                HStack(spacing: 8) {
                                    ForEach(methods, id: \.value) { m in
                                        PolymetFilterChip(m.label, selected: paymentMethod == m.value) {
                                            paymentMethod = m.value
                                        }
                                    }
                                }
                            }

                            Toggle(isOn: $affectsBalance) {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("Cuenta en Caja")
                                        .font(.subheadline.weight(.semibold))
                                        .foregroundStyle(IwmPalette.textPrimary)
                                    Text("Registra este ingreso en el cuadre diario")
                                        .font(.caption2)
                                        .foregroundStyle(IwmPalette.textMuted)
                                }
                            }
                            .tint(IwmPalette.actionPrimary)

                            PolymetFormField("Referencia (opcional)", placeholder: "No. comprobante", text: $reference)
                            PolymetFormField("Notas (opcional)", placeholder: "Observaciones del cobro", text: $notes)
                        }
                    }

                    if let errorMessage {
                        Text(errorMessage)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(IwmPalette.dangerInk)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }

                    PolymetPrimaryButton(
                        "Registrar pago",
                        symbol: "checkmark.circle.fill",
                        isLoading: isSaving,
                        isDisabled: (parseDouble(amountText) ?? 0) <= 0
                    ) {
                        Task { await submit() }
                    }
                }
                .padding(16)
            }
            .background(IwmPalette.canvas)
            .navigationTitle("Cobrar #\(loan.loanNumber)")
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
    private func submit() async {
        guard let rawAmount = parseDouble(amountText), rawAmount > 0 else {
            errorMessage = "Ingresa un monto válido mayor a cero."
            return
        }
        let amount = (rawAmount * 100.0).rounded() / 100.0
        let resolvedClientId = loan.clientId > 0 ? loan.clientId : loan.client.id
        isSaving = true
        errorMessage = nil
        let today = IwmFormat.todayIso()
        let cleanRef = reference.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanNotes = notes.trimmingCharacters(in: .whitespacesAndNewlines)
        do {
            try await api.createPayment(CreatePaymentBody(
                loanId: loan.id,
                clientId: resolvedClientId,
                amount: amount,
                paymentDate: today,
                paymentMethod: paymentMethod,
                reference: cleanRef.isEmpty ? nil : cleanRef,
                notes: cleanNotes.isEmpty ? nil : cleanNotes,
                applicationMode: "AUTOMATIC",
                affectsBalance: affectsBalance
            ))
            let updated = try await api.getLoan(id: loan.id)
            let receipt = IosLoanReceiptData(
                companyName: companyName,
                companyPhone: companyPhone,
                clientName: updated.client.fullName,
                loanNumber: updated.loanNumber,
                amountPaid: amount,
                remainingBalance: updated.balance,
                paymentDate: today,
                paymentMethod: paymentMethodLabel(paymentMethod),
                reference: cleanRef.isEmpty ? nil : cleanRef,
                notes: cleanNotes.isEmpty ? nil : cleanNotes
            )
            dismiss()
            onPaid(updated, receipt)
        } catch {
            errorMessage = error.localizedDescription
        }
        isSaving = false
    }
}

private struct PaymentReceiptSheet: View {
    @ObservedObject var api: IwmApiClient
    @ObservedObject var printer: IosPrinterManager
    let receipt: IosLoanReceiptData
    let clientPhone: String?
    @Environment(\.dismiss) private var dismiss

    @State private var isPrinting = false
    @State private var statusMessage: String?

    var body: some View {
        NavigationStack {
            VStack(spacing: 16) {
                PolymetCard(padding: 20) {
                    VStack(spacing: 12) {
                        PolymetMedallion(symbol: "checkmark.circle.fill", background: IwmPalette.successBg, tint: IwmPalette.successInk, size: 54)
                        Text("Pago registrado")
                            .font(.title3.weight(.bold))
                            .foregroundStyle(IwmPalette.textPrimary)
                        Text(IwmFormat.dop(receipt.amountPaid))
                            .font(.system(size: 32, weight: .heavy, design: .rounded))
                            .monospacedDigit()
                            .foregroundStyle(IwmPalette.successInk)

                        Divider().overlay(IwmPalette.borderSoft.opacity(0.75))

                        receiptRow("Cliente", receipt.clientName)
                        receiptRow("Préstamo", "#\(receipt.loanNumber)")
                        receiptRow("Fecha", IwmFormat.shortDate(receipt.paymentDate))
                        receiptRow("Método", receipt.paymentMethod)
                        receiptRow("Saldo restante", IwmFormat.dop(receipt.remainingBalance))
                    }
                    .frame(maxWidth: .infinity)
                }

                if let statusMessage {
                    Text(statusMessage)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(IwmPalette.brandInk)
                        .multilineTextAlignment(.center)
                }

                HStack(spacing: 6) {
                    Image(systemName: api.session.printMode.symbol)
                        .font(.caption2.weight(.bold))
                    Text("Destino: \(api.session.printMode.label)")
                        .font(.caption2.weight(.semibold))
                }
                .foregroundStyle(IwmPalette.textSecondary)
                .padding(.horizontal, 10)
                .padding(.vertical, 5)
                .background(IwmPalette.surfaceSubtle, in: Capsule())

                PolymetPrimaryButton("Imprimir recibo", symbol: "printer.fill", isLoading: isPrinting) {
                    Task { await printNow() }
                }

                PolymetSecondaryButton("Enviar por WhatsApp", symbol: "message.fill") {
                    let msg = IosEscPosFormatter.loanPaymentWhatsApp(receipt)
                    if let phone = clientPhone, !phone.trimmingCharacters(in: .whitespaces).isEmpty {
                        IwmIntents.whatsApp(phone, message: msg)
                    } else {
                        IwmIntents.shareText(msg)
                    }
                }

                Spacer()
            }
            .padding(16)
            .background(IwmPalette.canvas)
            .navigationTitle("Comprobante")
#if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
#endif
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Listo") { dismiss() }
                        .foregroundStyle(IwmPalette.brandInk)
                }
            }
        }
    }

    private func receiptRow(_ label: String, _ value: String) -> some View {
        HStack {
            Text(label)
                .font(.caption.weight(.semibold))
                .foregroundStyle(IwmPalette.textMuted)
            Spacer()
            Text(value)
                .font(.caption.weight(.bold))
                .monospacedDigit()
                .foregroundStyle(IwmPalette.textPrimary)
        }
    }

    @MainActor
    private func printNow() async {
        isPrinting = true
        statusMessage = nil
        switch api.session.printMode {
        case .officePc:
            let html = IosReceiptHtmlBuilder.loanPaymentReceipt(receipt)
            do {
                statusMessage = try await api.sendToOfficePrinterAndConfirm(
                    title: "Recibo Préstamo #\(receipt.loanNumber)",
                    kind: "RECEIPT_THERMAL",
                    html: html
                )
            } catch {
                statusMessage = error.localizedDescription
            }

        case .bluetooth:
            if let printerId = api.session.printerIdentifier, !printerId.isEmpty {
                let data = IosEscPosFormatter.loanPaymentEscPos(receipt, widthChars: api.session.printerWidthChars)
                do {
                    try await printer.printEscPos(targetId: printerId, data: data)
                    statusMessage = "Recibo impreso en impresora térmica."
                } catch {
                    statusMessage = "BLE no disponible. Abriendo AirPrint..."
                    openAirPrint()
                }
            } else {
                openAirPrint()
            }

        case .airprint:
            openAirPrint()
        }
        isPrinting = false
    }

    private func openAirPrint() {
        printer.printAirPrintHtml(
            title: "Recibo #\(receipt.loanNumber)",
            html: IosReceiptHtmlBuilder.loanPaymentReceipt(receipt)
        )
    }
}

// MARK: - Payroll Queue & Batch Voucher Scanner

private struct PayrollHandoverReceipt: Identifiable {
    let id = UUID()
    let clientName: String
    let bankCard: String
    let withdrawn: Double
    let applied: Double
    let change: Double
}

private struct PayrollPinTarget: Identifiable {
    let id = UUID()
    let clientId: Int
    let clientName: String
    let card: ClientCardSummary
}

@MainActor
private final class VoucherBatchStore: ObservableObject {
    static let shared = VoucherBatchStore()

    @Published var activeRunId: String?
    @Published var activeSession: VoucherCaptureSession?
    @Published var activeQueue: VoucherBatchQueue?
    @Published var savedVersion: Int = 0
    private var queueCancellable: AnyCancellable?

    func queue(for runId: String) -> VoucherBatchQueue? {
        guard activeRunId == runId, let q = activeQueue, !q.isSessionExpired else { return nil }
        return q
    }

    func session(for runId: String) -> VoucherCaptureSession? {
        guard activeRunId == runId, let q = activeQueue, !q.isSessionExpired else { return nil }
        return activeSession
    }

    func activate(api: IwmApiClient, runId: String, session: VoucherCaptureSession) -> VoucherBatchQueue {
        let q = VoucherBatchQueue(api: api, token: session.token) { [weak self] in
            self?.savedVersion += 1
        }
        activeRunId = runId
        activeSession = session
        activeQueue = q
        queueCancellable = q.objectWillChange.sink { [weak self] _ in
            self?.objectWillChange.send()
        }
        return q
    }

    func clearAndClose(api: IwmApiClient) async {
        let token = activeSession?.token
        activeRunId = nil
        activeSession = nil
        activeQueue = nil
        queueCancellable = nil
        if let token, !token.isEmpty {
            await api.closeVoucherSession(token: token)
        }
    }
}

public struct IwmPayrollView: View {
    @ObservedObject public var api: IwmApiClient
    @ObservedObject public var printer: IosPrinterManager
    @ObservedObject private var voucherStore = VoucherBatchStore.shared

    @State private var periodMonth = IwmFormat.currentPeriodMonth()
    @State private var runDetail: PayrollRunDetail?
    @State private var companyName = "Inversiones Willians Marte"
    @State private var search = ""
    @State private var selectedFilter = "ALL"
    @State private var isLoading = true
    @State private var isBusyAction = false
    @State private var errorMessage: String?
    @State private var toastMessage: String?

    @State private var collectTarget: PayrollQueueClient?
    @State private var changeTarget: PayrollQueueClient?
    @State private var handoverReceipt: PayrollHandoverReceipt?
    @State private var pinTarget: PayrollPinTarget?

    @State private var showVoucherCamera = false
    @State private var showStandaloneQueueSheet = false
    @State private var showGeminiKeySheet = false

    private let filters: [(label: String, value: String)] = [
        ("Todos", "ALL"),
        ("Pendientes", "PENDING_COLLECTION"),
        ("Sobrante", "PENDING_CHANGE"),
        ("Completados", "COMPLETED"),
        ("No pagó", "SKIPPED"),
    ]

    public init(api: IwmApiClient, printer: IosPrinterManager) {
        self.api = api
        self.printer = printer
    }

    private var filteredQueue: [PayrollQueueClient] {
        guard let queue = runDetail?.queue else { return [] }
        let q = search.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return queue.filter { item in
            let statusMatch = selectedFilter == "ALL" || item.rowStatus.uppercased() == selectedFilter
            if !statusMatch { return false }
            if q.isEmpty { return true }
            if item.fullName.lowercased().contains(q) { return true }
            if item.cards.contains(where: { "\($0.bank) \($0.last4)".lowercased().contains(q) }) { return true }
            if item.activeLoans.contains(where: { "\($0.loanNumber)".contains(q) }) { return true }
            return false
        }
    }

    public var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                monthSwitcher
                    .padding(.horizontal, 16)

                if IwmFormat.isFuturePeriodMonth(runDetail?.run.periodMonth ?? periodMonth) {
                    HStack(spacing: 10) {
                        Image(systemName: "exclamationmark.triangle.fill")
                            .font(.subheadline)
                            .foregroundStyle(IwmPalette.warningInk)
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Nómina adelantada")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(IwmPalette.warningInk)
                            Text("Estás viendo \(IwmFormat.formatPeriodMonth(runDetail?.run.periodMonth ?? periodMonth)) (mes actual: \(IwmFormat.formatPeriodMonth(IwmFormat.currentPeriodMonth()))).")
                                .font(.caption2)
                                .foregroundStyle(IwmPalette.warningInk.opacity(0.9))
                        }
                        Spacer(minLength: 0)
                    }
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)
                    .background(IwmPalette.warningBg, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .padding(.horizontal, 16)
                }

                PolymetPrimaryButton(
                    "Escanear vouchers",
                    symbol: "qrcode.viewfinder",
                    height: 46,
                    isLoading: isBusyAction,
                    isDisabled: runDetail == nil
                ) {
                    Task { await startVoucherScan() }
                }
                .padding(.horizontal, 16)

                if let runId = runDetail?.run.id,
                   let activeQueue = voucherStore.queue(for: runId),
                   !activeQueue.visibleItems.isEmpty {
                    activeVoucherBanner(queue: activeQueue)
                        .padding(.horizontal, 16)
                }

                if let errorMessage, runDetail != nil {
                    HStack(spacing: 8) {
                        Image(systemName: "exclamationmark.triangle.fill").foregroundStyle(IwmPalette.dangerInk)
                        Text(errorMessage)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(IwmPalette.dangerInk)
                        Spacer()
                        Button { self.errorMessage = nil } label: {
                            Image(systemName: "xmark").font(.caption2.weight(.bold)).foregroundStyle(IwmPalette.dangerInk)
                        }
                        .buttonStyle(.plain)
                    }
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)
                    .background(IwmPalette.dangerBg, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .padding(.horizontal, 16)
                }

                if let toastMessage {
                    HStack(spacing: 8) {
                        Image(systemName: "checkmark.circle.fill").foregroundStyle(IwmPalette.successInk)
                        Text(toastMessage)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(IwmPalette.successInk)
                        Spacer()
                        Button { self.toastMessage = nil } label: {
                            Image(systemName: "xmark").font(.caption2.weight(.bold)).foregroundStyle(IwmPalette.successInk)
                        }
                        .buttonStyle(.plain)
                    }
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)
                    .background(IwmPalette.successBg, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .padding(.horizontal, 16)
                }

                if let summary = runDetail?.summary {
                    kpiStrip(summary)
                        .padding(.horizontal, 16)
                }

                PolymetSearchBar(text: $search, placeholder: "Buscar cliente, banco o # préstamo")
                    .padding(.horizontal, 16)

                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(filters, id: \.value) { f in
                            PolymetFilterChip(f.label, selected: selectedFilter == f.value) {
                                selectedFilter = f.value
                            }
                        }
                    }
                    .padding(.horizontal, 16)
                }

                if isLoading && runDetail == nil {
                    PolymetLoadingView("Cargando cola de nómina...")
                } else if let errorMessage, runDetail == nil {
                    PolymetErrorCard(message: errorMessage) {
                        Task { await loadRun() }
                    }
                } else if filteredQueue.isEmpty {
                    PolymetEmptyCard(
                        symbol: "tray",
                        title: "Cola vacía",
                        subtitle: "No hay clientes en nómina para este filtro."
                    )
                    .padding(.horizontal, 16)
                } else {
                    PolymetCard(padding: 0) {
                        ForEach(Array(filteredQueue.enumerated()), id: \.element.id) { idx, item in
                            payrollRow(item, index: idx + 1)
                            if idx < filteredQueue.count - 1 {
                                Divider().overlay(IwmPalette.borderSoft.opacity(0.75))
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
        .navigationTitle("Nómina")
#if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
#endif
        .refreshable { await loadRun() }
        .task {
            if runDetail == nil { await loadRun() }
        }
        .onChange(of: api.syncRevision) { _, _ in
            Task { await loadRun(silent: true) }
        }
        .sheet(item: $collectTarget) { item in
            if let runId = runDetail?.run.id {
                PayrollCollectSheet(
                    api: api,
                    printer: printer,
                    runId: runId,
                    periodMonth: runDetail?.run.periodMonth ?? periodMonth,
                    item: item
                ) { msg in
                    toastMessage = msg
                    Task { await loadRun() }
                }
            }
        }
        .sheet(item: $changeTarget) { item in
            PayrollDeliverChangeSheet(api: api, item: item) { receipt in
                handoverReceipt = receipt
                toastMessage = "Sobrante entregado a \(item.fullName)."
                Task { await loadRun() }
            }
        }
        .sheet(item: $handoverReceipt) { rec in
            PayrollHandoverReceiptSheet(
                api: api,
                printer: printer,
                companyName: companyName,
                receipt: rec
            )
        }
        .sheet(item: $pinTarget) { target in
            PayrollRevealPinSheet(api: api, target: target)
        }
#if os(iOS)
        .fullScreenCover(isPresented: $showVoucherCamera) {
            if let runId = runDetail?.run.id,
               let session = voucherStore.session(for: runId),
               let queue = voucherStore.queue(for: runId) {
                VoucherBatchCaptureView(
                    api: api,
                    session: session,
                    queue: queue,
                    onDone: {
                        showVoucherCamera = false
                        Task { await loadRun() }
                    }
                )
            }
        }
#else
        .sheet(isPresented: $showVoucherCamera) {
            if let runId = runDetail?.run.id,
               let session = voucherStore.session(for: runId),
               let queue = voucherStore.queue(for: runId) {
                VoucherBatchCaptureView(
                    api: api,
                    session: session,
                    queue: queue,
                    onDone: {
                        showVoucherCamera = false
                        Task { await loadRun() }
                    }
                )
            }
        }
#endif
        .sheet(isPresented: $showStandaloneQueueSheet) {
            if let runId = runDetail?.run.id,
               let session = voucherStore.session(for: runId),
               let queue = voucherStore.queue(for: runId) {
                VoucherQueueSheet(api: api, token: session.token, queue: queue)
            }
        }
        .onChange(of: voucherStore.savedVersion) { _, _ in
            Task { await loadRun() }
        }
        .sheet(isPresented: $showGeminiKeySheet) {
            SaveGeminiKeySheet(api: api) {
                showGeminiKeySheet = false
                toastMessage = "Clave guardada."
                Task { await startVoucherScan() }
            }
        }
    }

    private var monthSwitcher: some View {
        PolymetCard(padding: 10) {
            HStack {
                Button {
                    periodMonth = IwmFormat.shiftPeriodMonth(periodMonth, by: -1)
                    Task { await loadRun() }
                } label: {
                    Image(systemName: "chevron.left")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(IwmPalette.textPrimary)
                        .frame(width: 40, height: 40)
                        .background(IwmPalette.surfaceSubtle, in: Circle())
                }
                .buttonStyle(.plain)

                Spacer()

                VStack(spacing: 2) {
                    Text(IwmFormat.formatPeriodMonth(periodMonth))
                        .font(.headline.weight(.bold))
                        .foregroundStyle(IwmPalette.textPrimary)
                    if let title = runDetail?.run.title, !title.isEmpty {
                        Text(title)
                            .font(.caption2)
                            .foregroundStyle(IwmPalette.textMuted)
                            .lineLimit(1)
                    }
                }

                Spacer()

                Button {
                    periodMonth = IwmFormat.shiftPeriodMonth(periodMonth, by: 1)
                    Task { await loadRun() }
                } label: {
                    Image(systemName: "chevron.right")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(IwmPalette.textPrimary)
                        .frame(width: 40, height: 40)
                        .background(IwmPalette.surfaceSubtle, in: Circle())
                }
                .buttonStyle(.plain)
            }
        }
    }

    private func kpiStrip(_ s: PayrollSummary) -> some View {
        VStack(spacing: 10) {
            HStack(spacing: 10) {
                kpiTile("Procesados", "\(s.processedClients)/\(s.totalClients)", tint: IwmPalette.textPrimary)
                kpiTile("Retirado", IwmFormat.dop(s.totalWithdrawn, decimals: 0), tint: IwmPalette.brandInk)
            }
            HStack(spacing: 10) {
                kpiTile("Aplicado", IwmFormat.dop(s.totalApplied, decimals: 0), tint: IwmPalette.successInk)
                kpiTile("Sobrante pend.", IwmFormat.dop(s.pendingChangeTotal, decimals: 0), tint: s.pendingChangeCount > 0 ? IwmPalette.warningInk : IwmPalette.textMuted)
            }
        }
    }

    private func kpiTile(_ label: String, _ value: String, tint: Color) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(label)
                .font(.caption2.weight(.semibold))
                .foregroundStyle(IwmPalette.textMuted)
                .lineLimit(1)
            Text(value)
                .font(.subheadline.weight(.bold))
                .monospacedDigit()
                .foregroundStyle(tint)
                .lineLimit(1)
                .minimumScaleFactor(0.85)
        }
        .frame(maxWidth: .infinity, minHeight: 54, alignment: .leading)
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .background(IwmPalette.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .stroke(IwmPalette.borderSoft.opacity(0.75), lineWidth: 1)
        }
    }

    private func payrollRow(_ item: PayrollQueueClient, index: Int) -> some View {
        let st = payrollStatusBadge(item.rowStatus)
        return VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top, spacing: 10) {
                Text("#\(index)")
                    .font(.caption.weight(.bold))
                    .monospacedDigit()
                    .foregroundStyle(IwmPalette.textSecondary)
                    .frame(width: 30, height: 30)
                    .background(IwmPalette.surfaceMuted, in: Circle())

                VStack(alignment: .leading, spacing: 4) {
                    Text(item.fullName)
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(IwmPalette.textPrimary)
                        .lineLimit(1)
                    HStack(spacing: 6) {
                        PolymetStatusPill(st.label, background: st.bg, foreground: st.fg)
                        if let draft = item.voucherDraft, draft.amount > 0 {
                            PolymetStatusPill(
                                "Voucher \(IwmFormat.dop(draft.amount, decimals: 0))",
                                background: IwmPalette.violetBg,
                                foreground: IwmPalette.violetInk
                            )
                        }
                    }
                }

                Spacer(minLength: 6)

                VStack(alignment: .trailing, spacing: 2) {
                    Text("A cobrar")
                        .font(.caption2)
                        .foregroundStyle(IwmPalette.textMuted)
                    Text(IwmFormat.dop(item.remainingToCollect, decimals: 0))
                        .font(.subheadline.weight(.bold))
                        .monospacedDigit()
                        .foregroundStyle(IwmPalette.textPrimary)
                }
            }

            if let card = item.cards.first {
                HStack(spacing: 8) {
                    HStack(spacing: 5) {
                        Image(systemName: "creditcard.fill")
                            .font(.caption2)
                            .foregroundStyle(IwmPalette.textSecondary)
                        Text("\(card.bank) •••• \(card.last4)")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(IwmPalette.textPrimary)
                    }
                    .padding(.horizontal, 10)
                    .padding(.vertical, 5)
                    .background(IwmPalette.surfaceSubtle, in: Capsule())

                    if card.hasPin {
                        Button {
                            pinTarget = PayrollPinTarget(clientId: item.clientId, clientName: item.fullName, card: card)
                        } label: {
                            HStack(spacing: 4) {
                                Image(systemName: "key.fill").font(.caption2.weight(.bold))
                                Text("Ver PIN").font(.caption2.weight(.bold))
                            }
                            .foregroundStyle(IwmPalette.warningInk)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 5)
                            .background(IwmPalette.warningBg, in: Capsule())
                        }
                        .buttonStyle(.plain)
                    }
                    Spacer()
                }
            }

            if !item.activeLoans.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        ForEach(item.activeLoans) { loan in
                            NavigationLink {
                                IwmLoanDetailView(api: api, printer: printer, loanId: loan.id)
                            } label: {
                                HStack(spacing: 4) {
                                    Text("#\(loan.loanNumber)")
                                        .font(.caption2.weight(.bold))
                                    Text(IwmFormat.dop(loan.nextInstallmentAmount, decimals: 0))
                                        .font(.caption2)
                                        .monospacedDigit()
                                }
                                .foregroundStyle(loan.coveredInRun ? IwmPalette.successInk : IwmPalette.brandInk)
                                .padding(.horizontal, 9)
                                .padding(.vertical, 5)
                                .background(loan.coveredInRun ? IwmPalette.successBg : IwmPalette.primarySoft, in: Capsule())
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
            }

            payrollRowActions(item)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 13)
    }

    @ViewBuilder
    private func payrollRowActions(_ item: PayrollQueueClient) -> some View {
        switch item.rowStatus.uppercased() {
        case "PENDING_COLLECTION":
            HStack(spacing: 8) {
                PolymetPrimaryButton("Cobrar", symbol: "dollarsign.circle.fill", height: 40) {
                    collectTarget = item
                }
                Button {
                    Task { await skipClient(item) }
                } label: {
                    Text("No pagó")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(IwmPalette.textSecondary)
                        .padding(.horizontal, 14)
                        .frame(height: 40)
                        .background(IwmPalette.surfaceMuted, in: Capsule())
                }
                .buttonStyle(.plain)
                .disabled(isBusyAction)
            }

        case "PENDING_CHANGE":
            PolymetPrimaryButton(
                "Entregar sobrante (\(IwmFormat.dop(item.pendingChangeInRun, decimals: 0)))",
                symbol: "banknote.fill",
                background: IwmPalette.warningSolid,
                foreground: IwmPalette.warningSolidInk,
                height: 40
            ) {
                changeTarget = item
            }

        case "COMPLETED":
            HStack {
                if item.deliveredChangeInRun > 0 {
                    Text("Sobrante entregado: \(IwmFormat.dop(item.deliveredChangeInRun, decimals: 0))")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(IwmPalette.successInk)
                }
                Spacer()
                Button {
                    let cardDesc = item.cards.first.map { "\($0.bank) •••• \($0.last4)" } ?? "N/A"
                    handoverReceipt = PayrollHandoverReceipt(
                        clientName: item.fullName,
                        bankCard: cardDesc,
                        withdrawn: item.withdrawnInRun,
                        applied: item.appliedInRun,
                        change: item.deliveredChangeInRun
                    )
                } label: {
                    HStack(spacing: 5) {
                        Image(systemName: "printer.fill").font(.caption2.weight(.bold))
                        Text("Comprobante").font(.caption.weight(.bold))
                    }
                    .foregroundStyle(IwmPalette.brandInk)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                    .background(IwmPalette.primarySoft, in: Capsule())
                }
                .buttonStyle(.plain)
            }

        case "SKIPPED":
            HStack {
                Spacer()
                Button {
                    Task { await unskipClient(item) }
                } label: {
                    HStack(spacing: 5) {
                        Image(systemName: "arrow.uturn.backward").font(.caption2.weight(.bold))
                        Text("Deshacer").font(.caption.weight(.bold))
                    }
                    .foregroundStyle(IwmPalette.textSecondary)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 8)
                    .background(IwmPalette.surfaceMuted, in: Capsule())
                }
                .buttonStyle(.plain)
                .disabled(isBusyAction)
            }

        default:
            EmptyView()
        }
    }

    private func payrollStatusBadge(_ status: String) -> (label: String, bg: Color, fg: Color) {
        switch status.uppercased() {
        case "PENDING_COLLECTION": ("Pendiente", IwmPalette.infoBg, IwmPalette.infoInk)
        case "PENDING_CHANGE": ("Sobrante pend.", IwmPalette.warningBg, IwmPalette.warningInk)
        case "COMPLETED": ("Completado", IwmPalette.successBg, IwmPalette.successInk)
        case "SKIPPED": ("No pagó", IwmPalette.surfaceMuted, IwmPalette.textSecondary)
        default: (status, IwmPalette.surfaceMuted, IwmPalette.textSecondary)
        }
    }

    @MainActor
    private func loadRun(silent: Bool = false) async {
        if let cached = api.cachedPayrollRun[periodMonth] {
            runDetail = cached
        }
        if let cachedSettings = api.cachedSettings, !cachedSettings.companyName.isEmpty {
            companyName = cachedSettings.companyName
        }
        let hasVisible = runDetail != nil
        if !silent && !hasVisible {
            isLoading = true
            errorMessage = nil
        } else if hasVisible {
            isLoading = false
        }
        do {
            let run: PayrollRunSummary
            if api.can("payroll.operate") {
                run = try await api.ensurePayrollMonthRun(periodMonth: periodMonth)
            } else {
                let runs = try await api.getPayrollRuns()
                guard let found = runs.first(where: { $0.periodMonth == periodMonth }) ?? runs.first else {
                    runDetail = nil
                    errorMessage = "Aún no hay una nómina abierta para este mes."
                    isLoading = false
                    return
                }
                run = found
            }
            async let detailTask = api.getPayrollRunDetail(runId: run.id)
            async let settingsTask: SystemSettings? = try? api.getSettings()
            let (detail, loadedSettings) = try await (detailTask, settingsTask)
            runDetail = detail
            if let loadedSettings, !loadedSettings.companyName.isEmpty {
                companyName = loadedSettings.companyName
            }
            errorMessage = nil
        } catch {
            if !(error is CancellationError) && runDetail == nil {
                errorMessage = error.localizedDescription
            }
        }
        isLoading = false
    }

    @MainActor
    private func skipClient(_ item: PayrollQueueClient) async {
        guard let runId = runDetail?.run.id else { return }
        isBusyAction = true
        do {
            try await api.skipPayrollClient(runId: runId, clientId: item.clientId, date: IwmFormat.todayIso())
            toastMessage = "\(item.fullName) marcado como No pagó."
            await loadRun()
        } catch {
            errorMessage = error.localizedDescription
        }
        isBusyAction = false
    }

    @MainActor
    private func unskipClient(_ item: PayrollQueueClient) async {
        guard let runId = runDetail?.run.id else { return }
        isBusyAction = true
        do {
            try await api.unskipPayrollClient(runId: runId, clientId: item.clientId)
            toastMessage = "\(item.fullName) regresó a la cola."
            await loadRun()
        } catch {
            errorMessage = error.localizedDescription
        }
        isBusyAction = false
    }

    @ViewBuilder
    private func activeVoucherBanner(queue: VoucherBatchQueue) -> some View {
        PolymetCard(padding: 12, cornerRadius: 18) {
            HStack(spacing: 10) {
                if queue.processingCount > 0 {
                    ProgressView()
                        .tint(IwmPalette.actionPrimary)
                        .scaleEffect(0.85)
                        .frame(width: 28, height: 28)
                } else {
                    PolymetMedallion(
                        symbol: queue.reviewCount > 0 ? "exclamationmark.circle.fill" : "checkmark.circle.fill",
                        background: queue.reviewCount > 0 ? IwmPalette.warningBg : IwmPalette.successBg,
                        tint: queue.reviewCount > 0 ? IwmPalette.warningInk : IwmPalette.successInk,
                        size: 32
                    )
                }

                VStack(alignment: .leading, spacing: 2) {
                    Text(queue.processingCount > 0 ? "Subiendo vouchers" : "Cola de vouchers")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(IwmPalette.textPrimary)
                    HStack(spacing: 8) {
                        Text("\(queue.savedCount) guardados")
                            .foregroundStyle(IwmPalette.successInk)
                        if queue.processingCount > 0 {
                            Text("· \(queue.processingCount) leyendo")
                                .foregroundStyle(IwmPalette.infoInk)
                        }
                        if queue.reviewCount > 0 {
                            Text("· \(queue.reviewCount) revisar")
                                .foregroundStyle(IwmPalette.warningInk)
                        }
                    }
                    .font(.caption2.weight(.semibold))
                    .monospacedDigit()
                }

                Spacer(minLength: 4)

                Button {
                    showStandaloneQueueSheet = true
                } label: {
                    Text("Ver cola")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(IwmPalette.brandInk)
                        .padding(.horizontal, 10)
                        .padding(.vertical, 6)
                        .background(IwmPalette.primarySoft, in: Capsule())
                }
                .buttonStyle(.plain)

                if queue.processingCount == 0 {
                    Button {
                        Task {
                            await voucherStore.clearAndClose(api: api)
                            await loadRun()
                        }
                    } label: {
                        Image(systemName: "xmark")
                            .font(.caption2.weight(.bold))
                            .foregroundStyle(IwmPalette.textMuted)
                            .frame(width: 26, height: 26)
                            .background(IwmPalette.surfaceSubtle, in: Circle())
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    @MainActor
    private func startVoucherScan() async {
        guard let runId = runDetail?.run.id else { return }
        if voucherStore.session(for: runId) != nil, voucherStore.queue(for: runId) != nil {
            showVoucherCamera = true
            return
        }
        isBusyAction = true
        errorMessage = nil
        do {
            let session = try await api.createVoucherCaptureSession(runId: runId)
            guard !session.token.isEmpty else {
                errorMessage = "No se recibió el token de captura del servidor."
                isBusyAction = false
                return
            }
            if !session.hasGeminiApiKey {
                await api.closeVoucherSession(token: session.token)
                showGeminiKeySheet = true
                isBusyAction = false
                return
            }
            _ = voucherStore.activate(api: api, runId: runId, session: session)
            showVoucherCamera = true
        } catch {
            errorMessage = error.localizedDescription
            toastMessage = nil
        }
        isBusyAction = false
    }
}

private struct PayrollCollectSheet: View {
    @ObservedObject var api: IwmApiClient
    @ObservedObject var printer: IosPrinterManager
    let runId: String
    let periodMonth: String
    let item: PayrollQueueClient
    let onSaved: (String) -> Void
    @Environment(\.dismiss) private var dismiss

    @State private var withdrawnText: String
    @State private var isSaving = false
    @State private var errorMessage: String?
    @State private var showAdvanceWarning = false

    init(api: IwmApiClient, printer: IosPrinterManager, runId: String, periodMonth: String, item: PayrollQueueClient, onSaved: @escaping (String) -> Void) {
        self.api = api
        self.printer = printer
        self.runId = runId
        self.periodMonth = periodMonth
        self.item = item
        self.onSaved = onSaved
        let initial = (item.voucherDraft?.amount ?? 0) > 0
            ? (item.voucherDraft?.amount ?? item.remainingToCollect)
            : item.remainingToCollect
        _withdrawnText = State(initialValue: String(format: "%.2f", initial))
    }

    private var isFutureMonth: Bool {
        IwmFormat.isFuturePeriodMonth(periodMonth)
    }

    private var withdrawnAmount: Double {
        parseDouble(withdrawnText) ?? 0
    }

    private var plannedAllocations: [(String, Double)] {
        var remaining = max(0, withdrawnAmount)
        var pairs: [(String, Double)] = []
        for loan in item.activeLoans where !loan.coveredInRun && remaining > 0 {
            let due = max(0, loan.nextInstallmentAmount - loan.paidInRun)
            guard due > 0 else { continue }
            let applied = min(due, remaining)
            if applied > 0 {
                pairs.append((loan.id, applied))
                remaining -= applied
            }
        }
        return pairs
    }

    private func plannedAmount(for loanId: String) -> Double {
        plannedAllocations.first(where: { $0.0 == loanId })?.1 ?? 0
    }

    private var totalApplied: Double {
        plannedAllocations.reduce(0) { $0 + $1.1 }
    }

    private var sobrantePreview: Double {
        max(0, withdrawnAmount - totalApplied)
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    if isFutureMonth {
                        HStack(alignment: .top, spacing: 10) {
                            Image(systemName: "exclamationmark.triangle.fill")
                                .font(.subheadline)
                                .foregroundStyle(IwmPalette.warningInk)
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Nómina adelantada (\(IwmFormat.formatPeriodMonth(periodMonth)))")
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(IwmPalette.warningInk)
                                Text("El mes actual es \(IwmFormat.formatPeriodMonth(IwmFormat.currentPeriodMonth())). Este cobro se registrará por adelantado.")
                                    .font(.caption2)
                                    .foregroundStyle(IwmPalette.warningInk.opacity(0.9))
                            }
                            Spacer(minLength: 0)
                        }
                        .padding(12)
                        .background(IwmPalette.warningBg, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    }

                    PolymetCard(padding: 16) {
                        VStack(alignment: .leading, spacing: 12) {
                            Text(item.fullName)
                                .font(.headline.weight(.semibold))
                                .foregroundStyle(IwmPalette.textPrimary)

                            HStack {
                                Text("A cobrar")
                                    .font(.caption)
                                    .foregroundStyle(IwmPalette.textMuted)
                                Spacer()
                                Text(IwmFormat.dop(item.remainingToCollect))
                                    .font(.subheadline.weight(.semibold))
                                    .monospacedDigit()
                                    .foregroundStyle(IwmPalette.textPrimary)
                            }

                            HStack(alignment: .bottom, spacing: 8) {
                                PolymetFormField("Monto retirado (RD$)", placeholder: "0.00", text: $withdrawnText, isDecimal: true)
                                Button {
                                    withdrawnText = String(format: "%.2f", item.remainingToCollect)
                                } label: {
                                    Text("Exacto")
                                        .font(.caption.weight(.semibold))
                                        .foregroundStyle(IwmPalette.brandInk)
                                        .padding(.horizontal, 14)
                                        .frame(height: 44)
                                        .background(IwmPalette.primarySoft, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                                }
                                .buttonStyle(.plain)
                            }

                            Divider().overlay(IwmPalette.borderSoft.opacity(0.75))

                            HStack {
                                Text("Aplicado a préstamos")
                                    .font(.caption)
                                    .foregroundStyle(IwmPalette.textMuted)
                                Spacer()
                                Text(IwmFormat.dop(totalApplied))
                                    .font(.subheadline.weight(.semibold))
                                    .monospacedDigit()
                                    .foregroundStyle(IwmPalette.successInk)
                            }

                            HStack {
                                Text("Sobrante estimado")
                                    .font(.caption.weight(.medium))
                                    .foregroundStyle(sobrantePreview > 0 ? IwmPalette.warningInk : IwmPalette.textMuted)
                                Spacer()
                                Text(IwmFormat.dop(sobrantePreview))
                                    .font(.headline.weight(.semibold))
                                    .monospacedDigit()
                                    .foregroundStyle(sobrantePreview > 0 ? IwmPalette.warningInk : IwmPalette.textPrimary)
                            }
                            .padding(10)
                            .background(
                                sobrantePreview > 0 ? IwmPalette.warningBg : IwmPalette.surfaceSubtle,
                                in: RoundedRectangle(cornerRadius: 12, style: .continuous)
                            )
                        }
                    }

                    // Key details of each active loan so the user never collects blind
                    if !item.activeLoans.isEmpty {
                        VStack(alignment: .leading, spacing: 8) {
                            Text("Préstamos incluidos (\(item.activeLoans.count))")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(IwmPalette.textSecondary)
                                .padding(.horizontal, 4)

                            ForEach(item.activeLoans) { loan in
                                let st = IwmFormat.loanStatus(loan.status)
                                let applied = plannedAmount(for: loan.id)
                                PolymetCard(padding: 14, cornerRadius: 18) {
                                    VStack(alignment: .leading, spacing: 10) {
                                        HStack(spacing: 8) {
                                            Text("#\(loan.loanNumber)")
                                                .font(.subheadline.weight(.semibold))
                                                .monospacedDigit()
                                                .foregroundStyle(IwmPalette.textPrimary)
                                            PolymetStatusPill(st.label, background: st.bg, foreground: st.fg)
                                            Spacer()
                                            NavigationLink {
                                                IwmLoanDetailView(api: api, printer: printer, loanId: loan.id)
                                            } label: {
                                                HStack(spacing: 3) {
                                                    Text("Ver detalle")
                                                    Image(systemName: "chevron.right")
                                                        .font(.system(size: 10, weight: .semibold))
                                                }
                                                .font(.caption.weight(.semibold))
                                                .foregroundStyle(IwmPalette.brandInk)
                                            }
                                            .buttonStyle(.plain)
                                        }

                                        let meta = [
                                            IwmFormat.interestTypeLabel(loan.interestType),
                                            IwmFormat.paymentFrequencyLabel(loan.paymentFreq),
                                            loan.portfolioName,
                                        ].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")

                                        Text(meta)
                                            .font(.caption2)
                                            .foregroundStyle(IwmPalette.textMuted)

                                        HStack(spacing: 0) {
                                            loanStat("Saldo", IwmFormat.dop(loan.balance, decimals: 0), color: IwmPalette.textPrimary)
                                            loanStat("Cuota", IwmFormat.dop(loan.nextInstallmentAmount, decimals: 0), color: IwmPalette.textPrimary)
                                            if loan.overdueAmount > 0 {
                                                loanStat("Atraso", IwmFormat.dop(loan.overdueAmount, decimals: 0), color: IwmPalette.dangerInk)
                                            } else {
                                                loanStat("Aplicar", IwmFormat.dop(applied, decimals: 0), color: IwmPalette.successInk)
                                            }
                                        }
                                        .padding(.vertical, 8)
                                        .background(IwmPalette.surfaceSubtle, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                                    }
                                }
                            }
                        }
                    }

                    if let errorMessage {
                        Text(errorMessage)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(IwmPalette.dangerInk)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }

                    PolymetPrimaryButton(
                        isFutureMonth ? "Cobrar adelantado" : "Confirmar cobro",
                        symbol: "checkmark.circle.fill",
                        background: isFutureMonth ? IwmPalette.warningSolid : IwmPalette.actionPrimary,
                        foreground: isFutureMonth ? IwmPalette.warningSolidInk : IwmPalette.actionForeground,
                        isLoading: isSaving,
                        isDisabled: withdrawnAmount <= 0
                    ) {
                        if isFutureMonth {
                            showAdvanceWarning = true
                        } else {
                            Task { await submit() }
                        }
                    }
                }
                .padding(16)
            }
            .background(IwmPalette.canvas)
            .navigationTitle("Cobrar en nómina")
#if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
#endif
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { dismiss() }
                        .foregroundStyle(IwmPalette.textSecondary)
                }
            }
            .alert("Cobro en nómina adelantada", isPresented: $showAdvanceWarning) {
                Button("Cancelar", role: .cancel) {}
                Button("Sí, cobrar adelantado", role: .destructive) {
                    Task { await submit() }
                }
            } message: {
                Text("Estás registrando un cobro en \(IwmFormat.formatPeriodMonth(periodMonth)), pero el mes actual es \(IwmFormat.formatPeriodMonth(IwmFormat.currentPeriodMonth())). Se aplicará como pago adelantado a los préstamos de \(item.fullName). ¿Seguro que deseas continuar?")
            }
        }
    }

    private func loanStat(_ label: String, _ value: String, color: Color) -> some View {
        VStack(spacing: 2) {
            Text(label)
                .font(.caption2)
                .foregroundStyle(IwmPalette.textMuted)
            Text(value)
                .font(.caption.weight(.semibold))
                .monospacedDigit()
                .foregroundStyle(color)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity)
    }

    @MainActor
    private func submit() async {
        isSaving = true
        errorMessage = nil
        do {
            _ = try await api.createPayrollEntry(
                runId: runId,
                clientId: item.clientId,
                cardId: item.voucherDraft?.cardId ?? item.cards.first?.id,
                withdrawnAmount: withdrawnAmount,
                withdrawnDate: IwmFormat.todayIso(),
                loans: plannedAllocations
            )
            onSaved("Cobro registrado para \(item.fullName).")
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
        isSaving = false
    }
}

private struct PayrollDeliverChangeSheet: View {
    @ObservedObject var api: IwmApiClient
    let item: PayrollQueueClient
    let onDelivered: (PayrollHandoverReceipt) -> Void
    @Environment(\.dismiss) private var dismiss

    @State private var isSaving = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            VStack(spacing: 16) {
                PolymetCard(padding: 18) {
                    VStack(spacing: 12) {
                        PolymetMedallion(symbol: "banknote.fill", background: IwmPalette.warningBg, tint: IwmPalette.warningInk, size: 50)
                        Text(item.fullName)
                            .font(.headline.weight(.bold))
                            .foregroundStyle(IwmPalette.textPrimary)
                        Text("Sobrante por entregar")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(IwmPalette.warningInk)
                        Text(IwmFormat.dop(item.pendingChangeInRun))
                            .font(.system(size: 32, weight: .heavy, design: .rounded))
                            .monospacedDigit()
                            .foregroundStyle(IwmPalette.warningInk)
                    }
                    .frame(maxWidth: .infinity)
                }

                if let errorMessage {
                    Text(errorMessage)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(IwmPalette.dangerInk)
                }

                PolymetPrimaryButton(
                    "Confirmar entrega",
                    symbol: "checkmark.circle.fill",
                    background: IwmPalette.warningSolid,
                    foreground: IwmPalette.warningSolidInk,
                    isLoading: isSaving
                ) {
                    Task { await deliver() }
                }

                Spacer()
            }
            .padding(16)
            .background(IwmPalette.canvas)
            .navigationTitle("Entregar sobrante")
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
    private func deliver() async {
        guard let entry = item.entries.first(where: { $0.changeAmount > 0 && $0.changeStatus.uppercased() != "DELIVERED" }) ?? item.entries.first else {
            errorMessage = "No se encontró el movimiento con sobrante pendiente."
            return
        }
        isSaving = true
        errorMessage = nil
        do {
            let updated = try await api.deliverPayrollChange(entryId: entry.id)
            let bankCard = [updated.bankSnapshot ?? item.cards.first?.bank, updated.cardLast4Snapshot.map { "•••• \($0)" } ?? item.cards.first.map { "•••• \($0.last4)" }]
                .compactMap { $0 }
                .joined(separator: " ")
            let receipt = PayrollHandoverReceipt(
                clientName: item.fullName,
                bankCard: bankCard.isEmpty ? "N/A" : bankCard,
                withdrawn: updated.withdrawnAmount,
                applied: updated.appliedTotal,
                change: updated.changeAmount
            )
            dismiss()
            onDelivered(receipt)
        } catch {
            errorMessage = error.localizedDescription
        }
        isSaving = false
    }
}

private struct PayrollHandoverReceiptSheet: View {
    @ObservedObject var api: IwmApiClient
    @ObservedObject var printer: IosPrinterManager
    let companyName: String
    let receipt: PayrollHandoverReceipt
    @Environment(\.dismiss) private var dismiss

    @State private var isPrinting = false
    @State private var statusMessage: String?

    var body: some View {
        NavigationStack {
            VStack(spacing: 16) {
                PolymetCard(padding: 18) {
                    VStack(spacing: 10) {
                        PolymetMedallion(symbol: "printer.fill", background: IwmPalette.primarySoft, tint: IwmPalette.brandInk, size: 48)
                        Text("Comprobante de sobrante")
                            .font(.headline.weight(.bold))
                            .foregroundStyle(IwmPalette.textPrimary)
                        Divider().overlay(IwmPalette.borderSoft.opacity(0.75))
                        row("Cliente", receipt.clientName)
                        row("Tarjeta", receipt.bankCard)
                        row("Retirado", IwmFormat.dop(receipt.withdrawn))
                        row("Cobrado", IwmFormat.dop(receipt.applied))
                        row("Entregado", IwmFormat.dop(receipt.change))
                    }
                }

                if let statusMessage {
                    Text(statusMessage)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(IwmPalette.brandInk)
                        .multilineTextAlignment(.center)
                }

                HStack(spacing: 6) {
                    Image(systemName: api.session.printMode.symbol)
                        .font(.caption2.weight(.bold))
                    Text("Destino: \(api.session.printMode.label)")
                        .font(.caption2.weight(.semibold))
                }
                .foregroundStyle(IwmPalette.textSecondary)
                .padding(.horizontal, 10)
                .padding(.vertical, 5)
                .background(IwmPalette.surfaceSubtle, in: Capsule())

                PolymetPrimaryButton("Imprimir comprobante", symbol: "printer.fill", isLoading: isPrinting) {
                    Task { await printNow() }
                }

                Spacer()
            }
            .padding(16)
            .background(IwmPalette.canvas)
            .navigationTitle("Comprobante")
#if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
#endif
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Listo") { dismiss() }
                        .foregroundStyle(IwmPalette.brandInk)
                }
            }
        }
    }

    private func row(_ label: String, _ value: String) -> some View {
        HStack {
            Text(label).font(.caption.weight(.semibold)).foregroundStyle(IwmPalette.textMuted)
            Spacer()
            Text(value).font(.caption.weight(.bold)).monospacedDigit().foregroundStyle(IwmPalette.textPrimary)
        }
    }

    @MainActor
    private func printNow() async {
        isPrinting = true
        statusMessage = nil
        let html = IosReceiptHtmlBuilder.payrollHandoverReceipt(
            companyName: companyName,
            clientName: receipt.clientName,
            bankCard: receipt.bankCard,
            periodLabel: IwmFormat.shortDate(IwmFormat.todayIso()),
            withdrawn: receipt.withdrawn,
            applied: receipt.applied,
            change: receipt.change
        )
        switch api.session.printMode {
        case .officePc:
            do {
                statusMessage = try await api.sendToOfficePrinterAndConfirm(
                    title: "Sobrante \(receipt.clientName)",
                    kind: "RECEIPT_THERMAL",
                    html: html
                )
            } catch {
                statusMessage = error.localizedDescription
            }

        case .bluetooth:
            if let printerId = api.session.printerIdentifier, !printerId.isEmpty {
                let esc = IosEscPosFormatter.payrollHandoverEscPos(
                    companyName: companyName,
                    clientName: receipt.clientName,
                    bankCard: receipt.bankCard,
                    withdrawn: receipt.withdrawn,
                    applied: receipt.applied,
                    change: receipt.change,
                    widthChars: api.session.printerWidthChars
                )
                do {
                    try await printer.printEscPos(targetId: printerId, data: esc)
                    statusMessage = "Comprobante enviado a impresora Bluetooth."
                } catch {
                    statusMessage = "BLE no disponible. Abriendo AirPrint..."
                    printer.printAirPrintHtml(title: "Sobrante \(receipt.clientName)", html: html)
                }
            } else {
                printer.printAirPrintHtml(title: "Sobrante \(receipt.clientName)", html: html)
            }

        case .airprint:
            printer.printAirPrintHtml(title: "Sobrante \(receipt.clientName)", html: html)
        }
        isPrinting = false
    }
}

private struct PayrollRevealPinSheet: View {
    @ObservedObject var api: IwmApiClient
    let target: PayrollPinTarget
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
                        Text(target.clientName)
                            .font(.headline.weight(.bold))
                            .foregroundStyle(IwmPalette.textPrimary)
                        Text("\(target.card.bank) •••• \(target.card.last4)")
                            .font(.subheadline)
                            .foregroundStyle(IwmPalette.textSecondary)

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
                clientId: target.clientId,
                cardId: target.card.id,
                accessPin: accessPin.trimmingCharacters(in: .whitespacesAndNewlines)
            )
            revealedPin = res.pin
        } catch {
            errorMessage = error.localizedDescription
        }
        isLoading = false
    }
}

// MARK: - Multi-Photo Batch Voucher Queue & Camera

private enum VoucherQueueItemStatus: Sendable {
    case queued
    case scanning
    case autoConfirmed(clientName: String, amount: Double)
    case needsReview(result: VoucherScanResult, reason: String)
    case confirmedManually(clientName: String, amount: Double)
    case discarded
    case failed(message: String)
}

private struct VoucherQueueItem: Identifiable, Sendable {
    let id: UUID
    let jpegData: Data
    let createdAt: Date
    var status: VoucherQueueItemStatus
}

@MainActor
private final class VoucherBatchQueue: ObservableObject {
    @Published private(set) var items: [VoucherQueueItem] = []
    @Published private(set) var confirmedClientIds: Set<Int> = []

    private let api: IwmApiClient
    let token: String
    private let onItemSaved: @MainActor () -> Void
    private var isProcessing = false
    private var processedInStreak = 0
    @Published var isSessionExpired = false

    init(api: IwmApiClient, token: String, onItemSaved: @escaping @MainActor () -> Void = {}) {
        self.api = api
        self.token = token
        self.onItemSaved = onItemSaved
    }

    var savedCount: Int {
        items.filter {
            switch $0.status {
            case .autoConfirmed, .confirmedManually: true
            default: false
            }
        }.count
    }

    var processingCount: Int {
        items.filter {
            switch $0.status {
            case .queued, .scanning: true
            default: false
            }
        }.count
    }

    var reviewCount: Int {
        items.filter {
            switch $0.status {
            case .needsReview, .failed: true
            default: false
            }
        }.count
    }

    var visibleItems: [VoucherQueueItem] {
        items.filter {
            if case .discarded = $0.status { return false }
            return true
        }.reversed()
    }

    var latestThumbnailData: Data? {
        items.last(where: {
            if case .discarded = $0.status { return false }
            return true
        })?.jpegData
    }

    func enqueue(jpegData: Data) {
        let item = VoucherQueueItem(
            id: UUID(),
            jpegData: jpegData,
            createdAt: Date(),
            status: .queued
        )
        items.append(item)
        drainQueue()
    }

    func retry(itemId: UUID) {
        guard let idx = items.firstIndex(where: { $0.id == itemId }) else { return }
        items[idx].status = .queued
        drainQueue()
    }

    func markConfirmed(itemId: UUID, clientId: Int, clientName: String, amount: Double) {
        guard let idx = items.firstIndex(where: { $0.id == itemId }) else { return }
        confirmedClientIds.insert(clientId)
        items[idx].status = .confirmedManually(clientName: clientName, amount: amount)
        onItemSaved()
    }

    func discard(itemId: UUID) {
        guard let idx = items.firstIndex(where: { $0.id == itemId }) else { return }
        items[idx].status = .discarded
    }

    private func drainQueue() {
        guard !isProcessing, !isSessionExpired else { return }
        isProcessing = true
        Task { [weak self] in
            await self?.runSequentialLoop()
        }
    }

    private func runSequentialLoop() async {
        defer { isProcessing = false }
        while !isSessionExpired {
            guard let nextIdx = items.firstIndex(where: {
                if case .queued = $0.status { return true }
                return false
            }) else {
                break
            }
            if processedInStreak > 0 {
                try? await Task.sleep(nanoseconds: 400_000_000)
                if isSessionExpired { break }
            }
            processedInStreak += 1
            let itemId = items[nextIdx].id
            let jpegData = items[nextIdx].jpegData
            items[nextIdx].status = .scanning
            await process(itemId: itemId, jpegData: jpegData)
        }
    }

    private func process(itemId: UUID, jpegData: Data) async {
        do {
            let result = try await scanWithRetry(jpegData: jpegData)
            guard let idx = items.firstIndex(where: { $0.id == itemId }) else { return }
            if case .discarded = items[idx].status { return }

            let decision = evaluateVoucherAutoConfirm(
                result: result,
                confirmedClientIds: confirmedClientIds
            )
            switch decision {
            case .autoConfirm(let candidate, let amount):
                try await api.confirmVoucherDraft(
                    token: token,
                    clientId: candidate.clientId,
                    amount: amount,
                    mode: "REPLACE",
                    cardId: candidate.cardId,
                    bank: result.extracted.bank ?? candidate.bank,
                    last4: result.extracted.last4 ?? candidate.last4
                )
                guard let confirmIdx = items.firstIndex(where: { $0.id == itemId }) else { return }
                confirmedClientIds.insert(candidate.clientId)
                items[confirmIdx].status = .autoConfirmed(clientName: candidate.clientName, amount: amount)
                onItemSaved()

            case .needsReview(let reason):
                items[idx].status = .needsReview(result: result, reason: reason)
            }
        } catch {
            if isExpiredError(error) {
                isSessionExpired = true
            }
            guard let idx = items.firstIndex(where: { $0.id == itemId }) else { return }
            if case .discarded = items[idx].status { return }
            items[idx].status = .failed(message: error.localizedDescription)
        }
    }

    private func scanWithRetry(jpegData: Data) async throws -> VoucherScanResult {
        var attempt = 0
        while true {
            do {
                return try await api.scanVoucherImage(token: token, jpegData: jpegData)
            } catch {
                if isExpiredError(error) { throw error }
                attempt += 1
                guard attempt <= 2 && shouldRetry(error) else { throw error }
                let delayNs = UInt64(attempt) * 2_500_000_000
                try await Task.sleep(nanoseconds: delayNs)
            }
        }
    }

    private func isExpiredError(_ error: Error) -> Bool {
        if let apiError = error as? IwmApiError, case .http(let status, _) = apiError {
            return status == 404 || status == 410
        }
        return false
    }

    private func shouldRetry(_ error: Error) -> Bool {
        if let apiError = error as? IwmApiError {
            if case .http(let status, _) = apiError {
                return status == 408 || status == 429 || (500...599).contains(status)
            }
            return true
        }
        return true
    }
}

private struct VoucherBatchCaptureView: View {
    @ObservedObject var api: IwmApiClient
    let session: VoucherCaptureSession
    @ObservedObject var queue: VoucherBatchQueue
    let onDone: () -> Void

    @StateObject private var camera = IosContinuousCameraController()
    @State private var showQueueSheet = false
    @State private var shutterPulse = false
    @State private var flashOpacity: Double = 0
#if canImport(PhotosUI) && os(iOS)
    @State private var pickedPhotos: [PhotosPickerItem] = []
#endif

    init(api: IwmApiClient, session: VoucherCaptureSession, queue: VoucherBatchQueue, onDone: @escaping () -> Void) {
        self.api = api
        self.session = session
        self.queue = queue
        self.onDone = onDone
    }

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()

            IosContinuousCameraPreview(controller: camera)
                .ignoresSafeArea()

            // Subtle shutter flash
            Color.white
                .opacity(flashOpacity)
                .ignoresSafeArea()
                .allowsHitTesting(false)

            // Center clean framing guide
            framingGuide
                .allowsHitTesting(false)

            if let camError = camera.errorMessage, !camera.isReady {
                VStack(spacing: 10) {
                    Image(systemName: "camera.fill")
                        .font(.title2)
                        .foregroundStyle(.white.opacity(0.85))
                    Text(camError)
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(.white.opacity(0.9))
                        .multilineTextAlignment(.center)
                }
                .padding(.horizontal, 24)
                .padding(.vertical, 16)
                .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            }

            VStack(spacing: 0) {
                topBar
                Spacer()
                bottomBar
            }
        }
        .onAppear { camera.start() }
        .onDisappear { camera.stop() }
        .sheet(isPresented: $showQueueSheet) {
            VoucherQueueSheet(api: api, token: session.token, queue: queue)
        }
#if canImport(PhotosUI) && os(iOS)
        .onChange(of: pickedPhotos) { _, newItems in
            guard !newItems.isEmpty else { return }
            pickedPhotos = []
            Task {
                for item in newItems {
                    if let raw = try? await item.loadTransferable(type: Data.self),
                       let compressed = iwmDownscaleJpegData(raw, maxDimension: 1600, quality: 0.78) {
                        queue.enqueue(jpegData: compressed)
                    }
                }
            }
        }
#endif
    }

    private var topBar: some View {
        HStack(spacing: 10) {
            Button {
                onDone()
            } label: {
                Text("Listo")
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(.white)
                    .padding(.horizontal, 14)
                    .frame(height: 36)
                    .background(Color.black.opacity(0.45), in: Capsule())
            }
            .buttonStyle(.plain)

            Spacer(minLength: 4)

            HStack(spacing: 6) {
                liveCounterPill(
                    icon: "checkmark",
                    count: queue.savedCount,
                    bg: IwmPalette.actionPrimary.opacity(0.92),
                    fg: .white,
                    showSpinner: false
                )
                liveCounterPill(
                    icon: "arrow.triangle.2.circlepath",
                    count: queue.processingCount,
                    bg: Color.black.opacity(0.55),
                    fg: .white,
                    showSpinner: queue.processingCount > 0
                )
                liveCounterPill(
                    icon: "exclamationmark",
                    count: queue.reviewCount,
                    bg: queue.reviewCount > 0 ? IwmPalette.warningSolid : Color.black.opacity(0.45),
                    fg: queue.reviewCount > 0 ? IwmPalette.warningSolidInk : .white.opacity(0.85),
                    showSpinner: false
                )
            }
            .onTapGesture {
                showQueueSheet = true
            }

            Spacer(minLength: 4)

            Button {
                camera.toggleTorch()
            } label: {
                Image(systemName: camera.isTorchOn ? "bolt.fill" : "bolt.slash")
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(camera.isTorchOn ? IwmPalette.warningSolid : .white)
                    .frame(width: 36, height: 36)
                    .background(Color.black.opacity(0.45), in: Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(camera.isTorchOn ? "Apagar linterna" : "Encender linterna")
        }
        .padding(.horizontal, 16)
        .padding(.top, 12)
        .padding(.bottom, 10)
    }

    private func liveCounterPill(icon: String, count: Int, bg: Color, fg: Color, showSpinner: Bool) -> some View {
        HStack(spacing: 4) {
            if showSpinner {
                ProgressView()
                    .tint(fg)
                    .scaleEffect(0.62)
                    .frame(width: 12, height: 12)
            } else {
                Image(systemName: icon)
                    .font(.system(size: 10, weight: .heavy))
            }
            Text("\(count)")
                .font(.caption.weight(.bold))
                .monospacedDigit()
        }
        .foregroundStyle(fg)
        .padding(.horizontal, 9)
        .frame(height: 28)
        .background(bg, in: Capsule())
    }

    private var framingGuide: some View {
        RoundedRectangle(cornerRadius: 22, style: .continuous)
            .stroke(Color.white.opacity(0.45), style: StrokeStyle(lineWidth: 2, dash: [14, 10]))
            .frame(maxWidth: 300, maxHeight: 420)
            .padding(.horizontal, 32)
    }

    private var bottomBar: some View {
        HStack(alignment: .center) {
            // Left: Gallery multi-picker
            galleryButton
                .frame(width: 64, height: 64)

            Spacer()

            // Center: Continuous shutter button
            Button(action: captureNow) {
                ZStack {
                    Circle()
                        .stroke(Color.white, lineWidth: 4)
                        .frame(width: 74, height: 74)
                    Circle()
                        .fill(Color.white)
                        .frame(width: 60, height: 60)
                        .scaleEffect(shutterPulse ? 0.86 : 1.0)
                }
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Capturar voucher")

            Spacer()

            // Right: Queue thumbnail + badge
            queueButton
                .frame(width: 64, height: 64)
        }
        .padding(.horizontal, 28)
        .padding(.top, 16)
        .padding(.bottom, 28)
        .background(
            LinearGradient(
                colors: [Color.black.opacity(0), Color.black.opacity(0.58)],
                startPoint: .top,
                endPoint: .bottom
            )
        )
    }

    @ViewBuilder
    private var galleryButton: some View {
#if canImport(PhotosUI) && os(iOS)
        PhotosPicker(selection: $pickedPhotos, maxSelectionCount: 30, matching: .images) {
            Image(systemName: "photo.on.rectangle.angled")
                .font(.title3.weight(.semibold))
                .foregroundStyle(.white)
                .frame(width: 50, height: 50)
                .background(Color.white.opacity(0.2), in: Circle())
        }
        .accessibilityLabel("Elegir de galería")
#else
        Color.clear
#endif
    }

    private var queueButton: some View {
        let total = queue.visibleItems.count
        let review = queue.reviewCount
        return Button {
            showQueueSheet = true
        } label: {
            ZStack(alignment: .topTrailing) {
                VoucherThumbnailView(data: queue.latestThumbnailData, size: 50, cornerRadius: 12)
                    .overlay {
                        RoundedRectangle(cornerRadius: 12, style: .continuous)
                            .stroke(Color.white.opacity(0.7), lineWidth: 1.5)
                    }

                if total > 0 {
                    Text("\(review > 0 ? review : total)")
                        .font(.system(size: 11, weight: .heavy))
                        .monospacedDigit()
                        .foregroundStyle(review > 0 ? IwmPalette.warningSolidInk : .white)
                        .padding(.horizontal, 6)
                        .frame(minWidth: 20, minHeight: 20)
                        .background(
                            review > 0 ? IwmPalette.warningSolid : IwmPalette.actionPrimary,
                            in: Capsule()
                        )
                        .offset(x: 6, y: -6)
                }
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Abrir cola de vouchers")
    }

    private func captureNow() {
#if os(iOS)
        let generator = UIImpactFeedbackGenerator(style: .medium)
        generator.impactOccurred()
#endif
        withAnimation(.easeOut(duration: 0.08)) {
            shutterPulse = true
            flashOpacity = 0.35
        }
        withAnimation(.easeIn(duration: 0.16).delay(0.08)) {
            shutterPulse = false
            flashOpacity = 0
        }
        camera.capturePhoto { data in
            guard let data else { return }
            queue.enqueue(jpegData: data)
        }
    }
}

private struct VoucherThumbnailView: View {
    let data: Data?
    var size: CGFloat = 48
    var cornerRadius: CGFloat = 10

    var body: some View {
        Group {
#if canImport(UIKit)
            if let data, let img = UIImage(data: data) {
                Image(uiImage: img)
                    .resizable()
                    .scaledToFill()
            } else {
                placeholder
            }
#else
            placeholder
#endif
        }
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
    }

    private var placeholder: some View {
        ZStack {
            Color.white.opacity(0.18)
            Image(systemName: "doc.text.viewfinder")
                .font(.system(size: size * 0.38, weight: .semibold))
                .foregroundStyle(.white.opacity(0.9))
        }
    }
}

private struct VoucherReviewTarget: Identifiable {
    let id: UUID
    let itemId: UUID
    let jpegData: Data
    let result: VoucherScanResult
    let reason: String
}

private struct VoucherQueueSheet: View {
    @ObservedObject var api: IwmApiClient
    let token: String
    @ObservedObject var queue: VoucherBatchQueue
    @Environment(\.dismiss) private var dismiss

    @State private var reviewTarget: VoucherReviewTarget?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    // Symmetric 3-counter summary
                    HStack(spacing: 10) {
                        summaryCounter("Guardados", queue.savedCount, bg: IwmPalette.successBg, fg: IwmPalette.successInk)
                        summaryCounter("Procesando", queue.processingCount, bg: IwmPalette.infoBg, fg: IwmPalette.infoInk)
                        summaryCounter("Revisar", queue.reviewCount, bg: IwmPalette.warningBg, fg: IwmPalette.warningInk)
                    }

                    if queue.visibleItems.isEmpty {
                        PolymetEmptyCard(
                            symbol: "photo.stack",
                            title: "Cola vacía",
                            subtitle: "Las fotos capturadas aparecerán aquí."
                        )
                    } else {
                        PolymetCard(padding: 0) {
                            ForEach(Array(queue.visibleItems.enumerated()), id: \.element.id) { idx, item in
                                queueRow(item)
                                if idx < queue.visibleItems.count - 1 {
                                    Divider().overlay(IwmPalette.borderSoft.opacity(0.75)).padding(.leading, 76)
                                }
                            }
                        }
                    }
                }
                .padding(16)
            }
            .background(IwmPalette.canvas)
            .navigationTitle("Cola de vouchers")
            .iwmInlineTitle()
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Listo") { dismiss() }
                        .foregroundStyle(IwmPalette.brandInk)
                }
            }
            .sheet(item: $reviewTarget) { target in
                VoucherReviewSheet(
                    api: api,
                    token: token,
                    jpegData: target.jpegData,
                    result: target.result,
                    reason: target.reason,
                    onConfirmed: { clientId, clientName, amount in
                        queue.markConfirmed(itemId: target.itemId, clientId: clientId, clientName: clientName, amount: amount)
                        reviewTarget = nil
                    },
                    onDiscard: {
                        queue.discard(itemId: target.itemId)
                        reviewTarget = nil
                    }
                )
            }
        }
    }

    private func summaryCounter(_ label: String, _ value: Int, bg: Color, fg: Color) -> some View {
        VStack(spacing: 3) {
            Text("\(value)")
                .font(.title3.weight(.heavy))
                .monospacedDigit()
                .foregroundStyle(fg)
            Text(label)
                .font(.caption2.weight(.bold))
                .foregroundStyle(fg.opacity(0.85))
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity, minHeight: 60)
        .background(bg, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    }

    @ViewBuilder
    private func queueRow(_ item: VoucherQueueItem) -> some View {
        let content = HStack(spacing: 12) {
            VoucherThumbnailView(data: item.jpegData, size: 48, cornerRadius: 10)
                .background(IwmPalette.surfaceMuted, in: RoundedRectangle(cornerRadius: 10, style: .continuous))

            VStack(alignment: .leading, spacing: 3) {
                switch item.status {
                case .queued:
                    Text("Voucher en cola")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(IwmPalette.textPrimary)
                    Text("Esperando turno")
                        .font(.caption2)
                        .foregroundStyle(IwmPalette.textMuted)

                case .scanning:
                    Text("Leyendo voucher...")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(IwmPalette.textPrimary)
                    Text("Procesando imagen")
                        .font(.caption2)
                        .foregroundStyle(IwmPalette.infoInk)

                case .autoConfirmed(let clientName, let amount),
                     .confirmedManually(let clientName, let amount):
                    Text(clientName)
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(IwmPalette.textPrimary)
                        .lineLimit(1)
                    Text(IwmFormat.dop(amount))
                        .font(.caption.weight(.bold))
                        .monospacedDigit()
                        .foregroundStyle(IwmPalette.successInk)

                case .needsReview(let result, let reason):
                    let title = result.matchedCandidates.first?.clientName
                        ?? [result.extracted.bank, result.extracted.last4.map { "•••• \($0)" }].compactMap { $0 }.joined(separator: " ")
                    Text(title.isEmpty ? "Voucher por revisar" : title)
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(IwmPalette.textPrimary)
                        .lineLimit(1)
                    HStack(spacing: 6) {
                        if let amt = result.extracted.withdrawnAmount, amt > 0 {
                            Text(IwmFormat.dop(amt))
                                .font(.caption2.weight(.bold))
                                .monospacedDigit()
                                .foregroundStyle(IwmPalette.textSecondary)
                        }
                        Text(reason)
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(IwmPalette.warningInk)
                            .lineLimit(1)
                    }

                case .failed(let message):
                    Text("No se pudo leer")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(IwmPalette.dangerInk)
                    Text(message)
                        .font(.caption2)
                        .foregroundStyle(IwmPalette.textMuted)
                        .lineLimit(1)

                case .discarded:
                    EmptyView()
                }
            }

            Spacer(minLength: 6)

            queueTrailing(item)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 11)
        .contentShape(Rectangle())

        if case .needsReview(let result, let reason) = item.status {
            Button {
                reviewTarget = VoucherReviewTarget(
                    id: item.id,
                    itemId: item.id,
                    jpegData: item.jpegData,
                    result: result,
                    reason: reason
                )
            } label: {
                content
            }
            .buttonStyle(.plain)
        } else {
            content
        }
    }

    @ViewBuilder
    private func queueTrailing(_ item: VoucherQueueItem) -> some View {
        switch item.status {
        case .queued:
            PolymetStatusPill("En cola", background: IwmPalette.surfaceMuted, foreground: IwmPalette.textSecondary)
        case .scanning:
            HStack(spacing: 4) {
                ProgressView().tint(IwmPalette.infoInk).scaleEffect(0.7)
                Text("Leyendo")
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(IwmPalette.infoInk)
            }
            .padding(.horizontal, 9)
            .padding(.vertical, 4)
            .background(IwmPalette.infoBg, in: Capsule())
        case .autoConfirmed, .confirmedManually:
            PolymetStatusPill("Guardado", background: IwmPalette.successBg, foreground: IwmPalette.successInk)
        case .needsReview:
            PolymetStatusPill("Revisar", background: IwmPalette.warningBg, foreground: IwmPalette.warningInk)
        case .failed:
            Button {
                queue.retry(itemId: item.id)
            } label: {
                Text("Reintentar")
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(IwmPalette.dangerInk)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 5)
                    .background(IwmPalette.dangerBg, in: Capsule())
            }
            .buttonStyle(.plain)
        case .discarded:
            EmptyView()
        }
    }
}

private struct VoucherReviewSheet: View {
    @ObservedObject var api: IwmApiClient
    let token: String
    let jpegData: Data
    let result: VoucherScanResult
    let reason: String
    let onConfirmed: (Int, String, Double) -> Void
    let onDiscard: () -> Void
    @Environment(\.dismiss) private var dismiss

    @State private var amountText: String
    @State private var selectedCandidateId: Int?
    @State private var applyMode = "REPLACE" // "ADD" or "REPLACE"
    @State private var clientSearch = ""
    @State private var isSaving = false
    @State private var errorMessage: String?

    init(
        api: IwmApiClient,
        token: String,
        jpegData: Data,
        result: VoucherScanResult,
        reason: String,
        onConfirmed: @escaping (Int, String, Double) -> Void,
        onDiscard: @escaping () -> Void
    ) {
        self.api = api
        self.token = token
        self.jpegData = jpegData
        self.result = result
        self.reason = reason
        self.onConfirmed = onConfirmed
        self.onDiscard = onDiscard
        let initialAmt = result.extracted.withdrawnAmount ?? 0
        _amountText = State(initialValue: initialAmt > 0 ? String(format: "%.2f", initialAmt) : "")
        _selectedCandidateId = State(initialValue: result.matchedCandidates.first?.clientId ?? result.allRunClients.first?.clientId)
    }

    private var allOptions: [VoucherScanCandidate] {
        let matchedIds = Set(result.matchedCandidates.map(\.clientId))
        let others = result.allRunClients.filter { !matchedIds.contains($0.clientId) }
        return result.matchedCandidates + others
    }

    private var filteredOptions: [VoucherScanCandidate] {
        let q = clientSearch.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if q.isEmpty { return allOptions }
        return allOptions.filter {
            $0.clientName.lowercased().contains(q)
                || ($0.bank ?? "").lowercased().contains(q)
                || ($0.last4 ?? "").contains(q)
        }
    }

    private var selectedCandidate: VoucherScanCandidate? {
        allOptions.first { $0.clientId == selectedCandidateId }
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    PolymetCard(padding: 14) {
                        VStack(alignment: .leading, spacing: 12) {
                            HStack(spacing: 12) {
                                VoucherThumbnailView(data: jpegData, size: 54, cornerRadius: 12)
                                VStack(alignment: .leading, spacing: 3) {
                                    Text(reason)
                                        .font(.subheadline.weight(.bold))
                                        .foregroundStyle(IwmPalette.warningInk)
                                    let bankLine = [result.extracted.bank, result.extracted.last4.map { "•••• \($0)" }]
                                        .compactMap { $0 }
                                        .joined(separator: " ")
                                    if !bankLine.isEmpty {
                                        Text(bankLine)
                                            .font(.caption.weight(.semibold))
                                            .foregroundStyle(IwmPalette.textSecondary)
                                    }
                                }
                                Spacer()
                            }

                            PolymetFormField("Monto del voucher (RD$)", placeholder: "0.00", text: $amountText, isDecimal: true)

                            if let cand = selectedCandidate, cand.existingDraftAmount > 0 {
                                VStack(alignment: .leading, spacing: 6) {
                                    Text("Ya tiene \(IwmFormat.dop(cand.existingDraftAmount)) registrado")
                                        .font(.caption.weight(.semibold))
                                        .foregroundStyle(IwmPalette.textMuted)
                                    HStack(spacing: 8) {
                                        PolymetFilterChip("Sumar", selected: applyMode == "ADD") {
                                            applyMode = "ADD"
                                        }
                                        PolymetFilterChip("Reemplazar", selected: applyMode == "REPLACE") {
                                            applyMode = "REPLACE"
                                        }
                                    }
                                }
                            }
                        }
                    }

                    PolymetSearchBar(text: $clientSearch, placeholder: "Buscar cliente o tarjeta")

                    PolymetCard(padding: 0) {
                        VStack(alignment: .leading, spacing: 0) {
                            Text("Cliente")
                                .font(.caption.weight(.bold))
                                .foregroundStyle(IwmPalette.textMuted)
                                .padding(.horizontal, 16)
                                .padding(.top, 12)
                                .padding(.bottom, 6)

                            ForEach(Array(filteredOptions.enumerated()), id: \.element.id) { idx, cand in
                                let isMatched = result.matchedCandidates.contains(where: { $0.clientId == cand.clientId })
                                let isSelected = selectedCandidateId == cand.clientId
                                Button {
                                    selectedCandidateId = cand.clientId
                                } label: {
                                    HStack(spacing: 10) {
                                        Image(systemName: isSelected ? "checkmark.circle.fill" : "circle")
                                            .foregroundStyle(isSelected ? IwmPalette.actionPrimary : IwmPalette.textMuted)
                                        VStack(alignment: .leading, spacing: 2) {
                                            HStack(spacing: 6) {
                                                Text(cand.clientName)
                                                    .font(.subheadline.weight(.bold))
                                                    .foregroundStyle(IwmPalette.textPrimary)
                                                    .lineLimit(1)
                                                if isMatched {
                                                    PolymetStatusPill("Coincide", background: IwmPalette.successBg, foreground: IwmPalette.successInk)
                                                }
                                            }
                                            let sub = [cand.bank, cand.last4.map { "•••• \($0)" }]
                                                .compactMap { $0 }
                                                .joined(separator: " ")
                                            if !sub.isEmpty {
                                                Text(sub)
                                                    .font(.caption2)
                                                    .foregroundStyle(IwmPalette.textMuted)
                                            }
                                        }
                                        Spacer()
                                        Text(IwmFormat.dop(cand.expectedTotal, decimals: 0))
                                            .font(.caption.weight(.bold))
                                            .monospacedDigit()
                                            .foregroundStyle(IwmPalette.textSecondary)
                                    }
                                    .padding(.horizontal, 16)
                                    .padding(.vertical, 10)
                                    .contentShape(Rectangle())
                                }
                                .buttonStyle(.plain)

                                if idx < filteredOptions.count - 1 {
                                    Divider().overlay(IwmPalette.borderSoft.opacity(0.75)).padding(.leading, 44)
                                }
                            }
                        }
                    }

                    if let errorMessage {
                        Text(errorMessage)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(IwmPalette.dangerInk)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }

                    PolymetPrimaryButton(
                        "Confirmar",
                        symbol: "checkmark.circle.fill",
                        isLoading: isSaving,
                        isDisabled: selectedCandidate == nil || (parseDouble(amountText) ?? 0) <= 0
                    ) {
                        Task { await confirm() }
                    }

                    PolymetSecondaryButton("Descartar", symbol: "trash") {
                        onDiscard()
                        dismiss()
                    }
                    .disabled(isSaving)
                }
                .padding(16)
            }
            .background(IwmPalette.canvas)
            .navigationTitle("Revisar voucher")
            .iwmInlineTitle()
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cerrar") { dismiss() }
                        .foregroundStyle(IwmPalette.textSecondary)
                }
            }
        }
    }

    @MainActor
    private func confirm() async {
        guard let cand = selectedCandidate, let amount = parseDouble(amountText), amount > 0 else {
            errorMessage = "Selecciona un cliente y un monto válido."
            return
        }
        let mode = cand.existingDraftAmount > 0 ? applyMode : "REPLACE"
        isSaving = true
        errorMessage = nil
        do {
            try await api.confirmVoucherDraft(
                token: token,
                clientId: cand.clientId,
                amount: amount,
                mode: mode,
                cardId: cand.cardId,
                bank: result.extracted.bank ?? cand.bank,
                last4: result.extracted.last4 ?? cand.last4
            )
            onConfirmed(cand.clientId, cand.clientName, amount)
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
        isSaving = false
    }
}

private struct SaveGeminiKeySheet: View {
    @ObservedObject var api: IwmApiClient
    let onSaved: () -> Void
    @Environment(\.dismiss) private var dismiss

    @State private var apiKey = ""
    @State private var isSaving = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    PolymetCard(padding: 16) {
                        VStack(alignment: .leading, spacing: 12) {
                            HStack(spacing: 10) {
                                PolymetMedallion(symbol: "key.fill", background: IwmPalette.primarySoft, tint: IwmPalette.brandInk, size: 40)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("Clave de lectura")
                                        .font(.headline.weight(.bold))
                                        .foregroundStyle(IwmPalette.textPrimary)
                                    Text("Requerida para leer vouchers automáticamente.")
                                        .font(.caption)
                                        .foregroundStyle(IwmPalette.textMuted)
                                }
                            }
                            PolymetFormField("Clave API", placeholder: "Pega la clave", text: $apiKey)
                            if let errorMessage {
                                Text(errorMessage)
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(IwmPalette.dangerInk)
                            }
                            PolymetPrimaryButton(
                                "Guardar y continuar",
                                symbol: "checkmark.circle.fill",
                                isLoading: isSaving,
                                isDisabled: apiKey.trimmingCharacters(in: .whitespacesAndNewlines).count < 16
                            ) {
                                save()
                            }
                        }
                    }
                }
                .padding(16)
            }
            .background(IwmPalette.canvas.ignoresSafeArea())
            .navigationTitle("Clave de lectura")
            .iwmInlineTitle()
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { dismiss() }
                        .foregroundStyle(IwmPalette.textSecondary)
                }
            }
        }
    }

    private func save() {
        let trimmed = apiKey.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.count >= 16 else {
            errorMessage = "La clave debe tener al menos 16 caracteres."
            return
        }
        isSaving = true
        errorMessage = nil
        Task {
            do {
                _ = try await api.updateGeminiApiKey(trimmed)
                onSaved()
            } catch {
                errorMessage = error.localizedDescription
                isSaving = false
            }
        }
    }
}

// MARK: - Helpers

private func parseDouble(_ raw: String) -> Double? {
    let cleaned = raw
        .trimmingCharacters(in: .whitespacesAndNewlines)
        .replacingOccurrences(of: ",", with: "")
    return Double(cleaned)
}

private func paymentMethodLabel(_ raw: String?) -> String {
    switch raw?.uppercased() {
    case "CASH", "EFECTIVO": "Efectivo"
    case "TRANSFER", "TRANSFERENCIA": "Transferencia"
    case "CARD", "TARJETA": "Tarjeta"
    default: raw?.isEmpty == false ? (raw ?? "Efectivo") : "Efectivo"
    }
}
