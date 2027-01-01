import SwiftUI

public struct IwmAppRootView: View {
    @StateObject private var session: IwmSessionStore
    @StateObject private var api: IwmApiClient
    @StateObject private var printer: IosPrinterManager

    public init() {
        let store = IwmSessionStore()
        _session = StateObject(wrappedValue: store)
        _api = StateObject(wrappedValue: IwmApiClient(session: store))
        _printer = StateObject(wrappedValue: IosPrinterManager())
    }

    public var body: some View {
        Group {
            if session.isLoggedIn {
                IwmMainShellView(api: api, session: session, printer: printer)
            } else {
                IwmLoginView(api: api)
            }
        }
        .tint(IwmPalette.actionPrimary)
    }
}

struct IwmLoginView: View {
    @ObservedObject var api: IwmApiClient
    @State private var username = ""
    @State private var password = ""
    @State private var showPassword = false
    @State private var isLoading = false
    @State private var errorMessage: String?

    var body: some View {
        ScrollView {
            VStack(spacing: 24) {
                Spacer(minLength: 44)

                VStack(spacing: 12) {
                    ZStack {
                        Circle()
                            .fill(IwmPalette.actionPrimary)
                            .frame(width: 72, height: 72)
                            .shadow(color: IwmPalette.actionPrimary.opacity(0.28), radius: 14, y: 6)
                        Text("IW")
                            .font(.system(size: 26, weight: .heavy, design: .rounded))
                            .foregroundStyle(.white)
                    }
                    VStack(spacing: 3) {
                        Text("Willians Marte")
                            .font(.title2.weight(.heavy))
                            .foregroundStyle(IwmPalette.textPrimary)
                        Text("Inversiones")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(IwmPalette.textMuted)
                    }
                }

                PolymetCard(padding: 22) {
                    VStack(alignment: .leading, spacing: 16) {
                        Text("Iniciar sesión")
                            .font(.title3.weight(.heavy))
                            .foregroundStyle(IwmPalette.textPrimary)

                        VStack(alignment: .leading, spacing: 6) {
                            Text("Usuario")
                                .font(.caption.weight(.bold))
                                .foregroundStyle(IwmPalette.textSecondary)
                            TextField("Tu usuario", text: $username)
                                .font(.subheadline.weight(.medium))
                                .foregroundStyle(IwmPalette.textPrimary)
                                .autocorrectionDisabled()
#if os(iOS)
                                .textInputAutocapitalization(.never)
                                .textContentType(.username)
#endif
                                .padding(.horizontal, 14)
                                .frame(height: 48)
                                .background(IwmPalette.surfaceSubtle, in: RoundedRectangle(cornerRadius: 15, style: .continuous))
                                .overlay {
                                    RoundedRectangle(cornerRadius: 15, style: .continuous)
                                        .stroke(IwmPalette.borderSoft, lineWidth: 1)
                                }
                        }

                        VStack(alignment: .leading, spacing: 6) {
                            Text("Contraseña")
                                .font(.caption.weight(.bold))
                                .foregroundStyle(IwmPalette.textSecondary)
                            HStack {
                                if showPassword {
                                    TextField("Tu contraseña", text: $password)
                                } else {
                                    SecureField("Tu contraseña", text: $password)
                                }
                                Button { showPassword.toggle() } label: {
                                    Image(systemName: showPassword ? "eye.slash" : "eye")
                                        .foregroundStyle(IwmPalette.textMuted)
                                }
                                .buttonStyle(.plain)
                            }
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(IwmPalette.textPrimary)
                            .padding(.horizontal, 14)
                            .frame(height: 48)
                            .background(IwmPalette.surfaceSubtle, in: RoundedRectangle(cornerRadius: 15, style: .continuous))
                            .overlay {
                                RoundedRectangle(cornerRadius: 15, style: .continuous)
                                    .stroke(IwmPalette.borderSoft, lineWidth: 1)
                            }
                        }

                        if let errorMessage {
                            Text(errorMessage)
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(IwmPalette.dangerInk)
                                .padding(.horizontal, 12)
                                .padding(.vertical, 10)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(IwmPalette.dangerBg, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                        }

                        PolymetPrimaryButton(
                            "Entrar",
                            symbol: "arrow.right.circle.fill",
                            height: 48,
                            isLoading: isLoading,
                            action: submit
                        )
                        .padding(.top, 4)
                    }
                }
            }
            .padding(22)
        }
        .background(IwmPalette.canvas.ignoresSafeArea())
    }

    private func submit() {
        let user = username.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !user.isEmpty, !password.isEmpty else {
            errorMessage = "Escribe tu usuario y contraseña."
            return
        }
        isLoading = true
        errorMessage = nil
        Task {
            do {
                _ = try await api.login(username: user, password: password)
            } catch {
                errorMessage = error.localizedDescription
                isLoading = false
            }
        }
    }
}

struct IwmMainShellView: View {
    @ObservedObject var api: IwmApiClient
    @ObservedObject var session: IwmSessionStore
    @ObservedObject var printer: IosPrinterManager
    @Environment(\.scenePhase) private var scenePhase
    @State private var selectedTab = 0

    var body: some View {
        Group {
            if session.isCollector {
                // Streamlined Field-Collector Shell: ONLY what a collector needs!
                TabView(selection: $selectedTab) {
                    NavigationStack {
                        IwmHomeView(
                            api: api,
                            printer: printer,
                            isCollector: true,
                            onJumpToTab: { selectedTab = $0 }
                        )
                    }
                    .tabItem { Label("Mi Ruta", systemImage: "house.fill") }
                    .tag(0)

                    NavigationStack {
                        IwmCollectionsView(api: api, printer: printer, isCollector: true)
                    }
                    .tabItem { Label("Cobranza", systemImage: "banknote.fill") }
                    .tag(1)

                    NavigationStack {
                        IwmClientsView(api: api, printer: printer, isCollector: true)
                    }
                    .tabItem { Label("Clientes", systemImage: "person.2.fill") }
                    .tag(2)

                    NavigationStack {
                        IwmLoansView(api: api, printer: printer, isCollector: true)
                    }
                    .tabItem { Label("Préstamos", systemImage: "doc.text.fill") }
                    .tag(3)

                    NavigationStack {
                        IwmCollectorProfileView(api: api, session: session, printer: printer)
                    }
                    .tabItem { Label("Perfil", systemImage: "person.crop.circle.fill") }
                    .tag(4)
                }
                .tint(IwmPalette.actionPrimary)
            } else {
                // Admin & Office Staff (Secretaria / Secretario) — permission-driven Shell
                TabView(selection: $selectedTab) {
                    NavigationStack {
                        IwmHomeView(
                            api: api,
                            printer: printer,
                            isCollector: false,
                            onJumpToTab: { selectedTab = $0 }
                        )
                    }
                    .tabItem { Label("Inicio", systemImage: "house.fill") }
                    .tag(0)

                    if session.can("clients.view") {
                        NavigationStack {
                            IwmClientsView(api: api, printer: printer, isCollector: false)
                        }
                        .tabItem { Label("Clientes", systemImage: "person.2.fill") }
                        .tag(1)
                    }

                    if session.can("loans.view") {
                        NavigationStack {
                            IwmLoansView(api: api, printer: printer, isCollector: false)
                        }
                        .tabItem { Label("Préstamos", systemImage: "banknote.fill") }
                        .tag(2)
                    }

                    if session.can("payroll.view") {
                        NavigationStack {
                            IwmPayrollView(api: api, printer: printer)
                        }
                        .tabItem { Label("Nómina", systemImage: "creditcard.fill") }
                        .tag(3)
                    } else if session.can("collections.view") {
                        NavigationStack {
                            IwmCollectionsView(api: api, printer: printer, isCollector: false)
                        }
                        .tabItem { Label("Cobranza", systemImage: "exclamationmark.triangle.fill") }
                        .tag(3)
                    }

                    NavigationStack {
                        IwmMoreHubView(api: api, session: session, printer: printer)
                    }
                    .tabItem { Label("Más", systemImage: "square.grid.2x2.fill") }
                    .tag(4)
                }
                .tint(IwmPalette.actionPrimary)
            }
        }
        .task { await api.prefetchCoreData() }
        .task(id: "\(session.isLoggedIn)-\(scenePhase == .active)") {
            guard session.isLoggedIn, scenePhase == .active else { return }
            _ = await api.pollSyncHead()
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 3_500_000_000)
                guard !Task.isCancelled, session.isLoggedIn, scenePhase == .active else { break }
                _ = await api.pollSyncHead()
            }
        }
    }
}
