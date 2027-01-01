import Foundation
import Security
import Combine

// MARK: - API Error & Envelope

public enum IwmApiError: LocalizedError, Sendable {
    case http(Int, String)
    case invalidResponse
    case invalidURL

    public var errorDescription: String? {
        switch self {
        case .http(401, _): "Tu sesión expiró. Inicia sesión nuevamente."
        case .http(_, let message): message
        case .invalidResponse: "El servidor devolvió una respuesta inválida."
        case .invalidURL: "Dirección del servidor inválida."
        }
    }
}

private struct ApiEnvelope<T: Decodable>: Decodable {
    let success: Bool?
    let data: T?
    let error: String?
    let message: FlexibleErrorMessage?
}

private enum FlexibleErrorMessage: Decodable {
    case string(String)
    case array([String])

    init(from decoder: Decoder) throws {
        let single = try decoder.singleValueContainer()
        if let str = try? single.decode(String.self) {
            self = .string(str)
        } else if let arr = try? single.decode([String].self) {
            self = .array(arr)
        } else {
            self = .string("")
        }
    }

    var text: String? {
        switch self {
        case .string(let s): s.isEmpty ? nil : s
        case .array(let arr): arr.isEmpty ? nil : arr.joined(separator: "; ")
        }
    }
}

private struct EmptyPayload: Decodable {}

// MARK: - Session Store (Keychain + UserDefaults)

@MainActor
public final class IwmSessionStore: ObservableObject {
    public static let defaultProductionBaseURL =
        "https://inversiones-willians-marte-api-staging.natanaelpena1202.workers.dev/api/v1"

    @Published public private(set) var user: AuthUser?
    @Published public private(set) var isLoggedIn: Bool = false
    @Published public var apiBaseURL: String {
        didSet {
            let clean = apiBaseURL.trimmingCharacters(in: .whitespacesAndNewlines).trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            UserDefaults.standard.set(clean.isEmpty ? Self.defaultProductionBaseURL : clean, forKey: Keys.apiBaseUrl)
        }
    }
    @Published public var printerName: String? {
        didSet { UserDefaults.standard.set(printerName, forKey: Keys.printerName) }
    }
    @Published public var printerIdentifier: String? {
        didSet { UserDefaults.standard.set(printerIdentifier, forKey: Keys.printerIdentifier) }
    }
    @Published public var printerWidthChars: Int {
        didSet { UserDefaults.standard.set(printerWidthChars == 48 ? 48 : 32, forKey: Keys.printerWidth) }
    }
    @Published public var printMode: IwmPrintMode {
        didSet { UserDefaults.standard.set(printMode.rawValue, forKey: Keys.printMode) }
    }

    public var isAdmin: Bool { user?.isAdmin == true }
    public var isCollector: Bool { user?.isCollector == true }
    public var isOfficeStaff: Bool { user?.isOfficeStaff == true }
    public var accessToken: String? { readKeychain(Keys.accessToken) }
    public var refreshToken: String? { readKeychain(Keys.refreshToken) }

    public func can(_ permission: String) -> Bool {
        user?.hasPermission(permission) ?? false
    }

    public func canAny(_ permissions: [String]) -> Bool {
        permissions.contains { can($0) }
    }

    public init() {
        let savedBase = UserDefaults.standard.string(forKey: Keys.apiBaseUrl)
            ?? (Bundle.main.object(forInfoDictionaryKey: "API_BASE_URL") as? String)
            ?? Self.defaultProductionBaseURL
        self.apiBaseURL = savedBase.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        self.printerName = UserDefaults.standard.string(forKey: Keys.printerName)
        let savedPrinterId = UserDefaults.standard.string(forKey: Keys.printerIdentifier)
        self.printerIdentifier = savedPrinterId
        let savedWidth = UserDefaults.standard.integer(forKey: Keys.printerWidth)
        self.printerWidthChars = savedWidth == 48 ? 48 : 32
        if let rawMode = UserDefaults.standard.string(forKey: Keys.printMode),
           let parsedMode = IwmPrintMode(rawValue: rawMode) {
            self.printMode = parsedMode
        } else if let savedId = savedPrinterId, !savedId.isEmpty {
            self.printMode = .bluetooth
        } else {
            self.printMode = .officePc
        }

        if let data = UserDefaults.standard.data(forKey: Keys.user),
           let decoded = try? JSONDecoder().decode(AuthUser.self, from: data),
           let token = readKeychain(Keys.accessToken), !token.isEmpty {
            self.user = decoded
            self.isLoggedIn = true
        }
    }

    public func saveAuth(_ response: LoginResponse) {
        writeKeychain(Keys.accessToken, value: response.accessToken)
        if let refresh = response.refreshToken, !refresh.isEmpty {
            writeKeychain(Keys.refreshToken, value: refresh)
        }
        if let encoded = try? JSONEncoder().encode(response.user) {
            UserDefaults.standard.set(encoded, forKey: Keys.user)
        }
        self.user = response.user
        self.isLoggedIn = true
    }

    public func updateUser(_ updated: AuthUser) {
        if let encoded = try? JSONEncoder().encode(updated) {
            UserDefaults.standard.set(encoded, forKey: Keys.user)
        }
        self.user = updated
    }

    public func updateTokens(access: String, refresh: String?) {
        writeKeychain(Keys.accessToken, value: access)
        if let refresh, !refresh.isEmpty {
            writeKeychain(Keys.refreshToken, value: refresh)
        }
    }

    public func savePrinter(identifier: String, name: String, widthChars: Int) {
        printerIdentifier = identifier
        printerName = name
        printerWidthChars = widthChars == 48 ? 48 : 32
    }

    public func clearSession() {
        deleteKeychain(Keys.accessToken)
        deleteKeychain(Keys.refreshToken)
        UserDefaults.standard.removeObject(forKey: Keys.user)
        self.user = nil
        self.isLoggedIn = false
    }

    private enum Keys {
        static let service = "com.inversioneswilliansmarte.ios"
        static let accessToken = "access_token"
        static let refreshToken = "refresh_token"
        static let user = "iwm_ios_user"
        static let apiBaseUrl = "iwm_ios_api_base_url"
        static let printerName = "iwm_ios_printer_name"
        static let printerIdentifier = "iwm_ios_printer_id"
        static let printerWidth = "iwm_ios_printer_width"
        static let printMode = "iwm.print.mode"
    }

    private func writeKeychain(_ account: String, value: String) {
        let data = Data(value.utf8)
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: Keys.service,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(query as CFDictionary)
        var item = query
        item[kSecValueData as String] = data
        SecItemAdd(item as CFDictionary, nil)
    }

    private func readKeychain(_ account: String) -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: Keys.service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var out: AnyObject?
        guard SecItemCopyMatching(query as CFDictionary, &out) == errSecSuccess,
              let data = out as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    private func deleteKeychain(_ account: String) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: Keys.service,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(query as CFDictionary)
    }
}

// MARK: - API Client

@MainActor
public final class IwmApiClient: ObservableObject {
    public let session: IwmSessionStore
    private let urlSession: URLSession
    private var isRefreshing = false
    private var hasPrefetched = false
    private var lastSyncEtag: String?
    private var lastHeadSignature: String?

    @Published public var syncRevision: Int = 0

    // MARK: Fast In-Memory SWR Cache (0ms tab switch + background sync)
    public private(set) var cachedHome: [String: DashboardHomeBundle] = [:]
    public private(set) var cachedClients: PaginatedClients?
    public private(set) var cachedLoans: PaginatedLoans?
    public private(set) var cachedLoanProducts: [LoanProductItem]?
    public private(set) var cachedCash: [String: CashLedgerDay] = [:]
    public private(set) var cachedPayrollRun: [String: PayrollRunDetail] = [:]
    public private(set) var cachedPortfolios: [PortfolioItem]?
    public private(set) var cachedInvestors: [InvestorItem]?
    public private(set) var cachedCollections: [CollectionPriority]?
    public private(set) var cachedVisitRoutes: [String: VisitRouteResponse] = [:]
    public private(set) var cachedRequests: [LoanRequestItem]?
    public private(set) var cachedSettings: SystemSettings?
    public private(set) var cachedClientDetails: [Int: ClientDetail] = [:]
    public private(set) var cachedLoanDetails: [String: LoanDetail] = [:]

    public init(session: IwmSessionStore) {
        self.session = session
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 20
        config.timeoutIntervalForResource = 60
        config.httpMaximumConnectionsPerHost = 8
        config.waitsForConnectivity = true
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        self.urlSession = URLSession(configuration: config)
    }

    public func invalidateCaches() {
        cachedHome.removeAll()
        cachedClients = nil
        cachedLoans = nil
        cachedCash.removeAll()
        cachedPayrollRun.removeAll()
        cachedPortfolios = nil
        cachedInvestors = nil
        cachedCollections = nil
        cachedVisitRoutes.removeAll()
        cachedRequests = nil
        cachedClientDetails.removeAll()
        cachedLoanDetails.removeAll()
        syncRevision += 1
    }

    public func clearAllCaches() {
        invalidateCaches()
        cachedLoanProducts = nil
        cachedSettings = nil
        hasPrefetched = false
        lastSyncEtag = nil
        lastHeadSignature = nil
    }

    /// Lightweight ETag-based live sync check (`GET /sync/head`).
    /// Returns `true` only when remote data actually changed after the initial baseline poll.
    public func pollSyncHead() async -> Bool {
        guard session.isLoggedIn, let token = session.accessToken, !token.isEmpty else { return false }
        guard let url = try? buildURL(path: "/sync/head") else { return false }

        var req = URLRequest(url: url)
        req.httpMethod = "GET"
        req.timeoutInterval = 10
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        if let lastSyncEtag, !lastSyncEtag.isEmpty {
            req.setValue(lastSyncEtag, forHTTPHeaderField: "If-None-Match")
        }

        do {
            let (data, response) = try await urlSession.data(for: req)
            guard let http = response as? HTTPURLResponse else { return false }
            if http.statusCode == 304 { return false }
            guard http.statusCode == 200 else { return false }

            let newEtag = http.value(forHTTPHeaderField: "ETag")
            let signature = Self.buildHeadSignature(from: data) ?? newEtag ?? ""
            let hadBaseline = lastHeadSignature != nil || lastSyncEtag != nil
            let etagChanged = newEtag != nil && lastSyncEtag != nil && newEtag != lastSyncEtag
            let sigChanged = lastHeadSignature != nil && !signature.isEmpty && signature != lastHeadSignature

            if let newEtag, !newEtag.isEmpty { lastSyncEtag = newEtag }
            if !signature.isEmpty { lastHeadSignature = signature }

            if hadBaseline && (sigChanged || etagChanged) {
                await syncProfile()
                invalidateCaches()
                return true
            }
            return false
        } catch {
            return false
        }
    }

    /// Silently refreshes the logged-in user's profile and permissions from the server.
    public func syncProfile() async {
        guard session.isLoggedIn else { return }
        if let freshUser = try? await getProfile() {
            session.updateUser(freshUser)
        }
    }

    private static func buildHeadSignature(from data: Data) -> String? {
        guard let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return nil }
        let payload = (root["data"] as? [String: Any]) ?? root
        let latest = (payload["latestMutationAt"] as? String) ?? ""
        var countsParts: [String] = []
        if let counts = payload["counts"] as? [String: Any] {
            for key in counts.keys.sorted() {
                countsParts.append("\(key)=\(counts[key] ?? "")")
            }
        }
        let sig = "\(latest)|\(countsParts.joined(separator: ","))"
        return sig == "|" ? nil : sig
    }

    public func buildManualCashMovementDate(isoDay: String) -> String {
        let trimmed = isoDay.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.contains("T") { return trimmed }
        if trimmed == IwmFormat.todayIso() {
            let f = ISO8601DateFormatter()
            f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
            return f.string(from: Date())
        }
        return "\(trimmed)T16:00:00.000Z"
    }

    public func can(_ permission: String) -> Bool { session.can(permission) }
    public func canAny(_ permissions: [String]) -> Bool { session.canAny(permissions) }

    /// Warms up live permissions + core tabs in parallel after login/launch so navigation renders in 0ms.
    public func prefetchCoreData(force: Bool = false) async {
        guard session.isLoggedIn else { return }
        if hasPrefetched && !force { return }
        hasPrefetched = true
        // Sync live profile & permissions first so role/permission changes apply immediately
        if let freshUser = try? await getProfile() {
            session.updateUser(freshUser)
        }
        let today = IwmFormat.todayIso()
        let canCash = session.can("cash.view")
        let canInvestors = session.can("investors.view")
        let canRequests = session.can("requests.view")
        let canCollections = session.can("collections.view")
        let canClients = session.can("clients.view")
        let canLoans = session.can("loans.view")
        let canPortfolios = session.can("portfolios.view")
        await withTaskGroup(of: Void.self) { group in
            group.addTask { _ = try? await self.getDashboardHome(date: today) }
            if canClients { group.addTask { _ = try? await self.getClients(search: nil, filter: "ALL", take: 80) } }
            if canLoans {
                group.addTask { _ = try? await self.getLoans(search: nil, status: nil, take: 80) }
                group.addTask { _ = try? await self.getLoanProducts() }
            }
            if canPortfolios { group.addTask { _ = try? await self.getPortfolios() } }
            if canCollections { group.addTask { _ = try? await self.getCollectionPriorities() } }
            if canCash { group.addTask { _ = try? await self.getCashLedger(date: today) } }
            if canInvestors { group.addTask { _ = try? await self.getInvestors() } }
            if canRequests { group.addTask { _ = try? await self.getRequests() } }
        }
    }

    // MARK: Core HTTP

    private func buildURL(path: String, query: [String: String?] = [:]) throws -> URL {
        let base = session.apiBaseURL.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        guard var components = URLComponents(string: base + path) else { throw IwmApiError.invalidURL }
        let items = query.compactMap { key, val -> URLQueryItem? in
            guard let val, !val.isEmpty else { return nil }
            return URLQueryItem(name: key, value: val)
        }
        if !items.isEmpty { components.queryItems = items }
        guard let url = components.url else { throw IwmApiError.invalidURL }
        return url
    }

    private func send<T: Decodable>(
        path: String,
        method: String = "GET",
        query: [String: String?] = [:],
        body: Data? = nil,
        contentType: String = "application/json",
        authenticated: Bool = true,
        allowRetry: Bool = true,
        timeout: TimeInterval? = nil
    ) async throws -> T {
        let url = try buildURL(path: path, query: query)
        var req = URLRequest(url: url)
        req.httpMethod = method
        if let timeout { req.timeoutInterval = timeout }
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        if method.uppercased() == "GET" {
            req.setValue("no-cache", forHTTPHeaderField: "Cache-Control")
        }
        if let body {
            req.setValue(contentType, forHTTPHeaderField: "Content-Type")
            req.httpBody = body
        }
        if authenticated, let token = session.accessToken, !token.isEmpty {
            req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }

        let (data, response) = try await urlSession.data(for: req)
        guard let http = response as? HTTPURLResponse else { throw IwmApiError.invalidResponse }

        if http.statusCode == 401 && authenticated && allowRetry {
            if await tryRefreshSession() {
                return try await send(
                    path: path,
                    method: method,
                    query: query,
                    body: body,
                    contentType: contentType,
                    authenticated: authenticated,
                    allowRetry: false
                )
            } else {
                session.clearSession()
                throw IwmApiError.http(401, "Tu sesión expiró. Inicia sesión nuevamente.")
            }
        }

        if !(200...299).contains(http.statusCode) {
            let env = try? JSONDecoder().decode(ApiEnvelope<EmptyPayload>.self, from: data)
            let msg = env?.message?.text ?? env?.error ?? "Error del servidor (\(http.statusCode))"
            throw IwmApiError.http(http.statusCode, msg)
        }

        if T.self == EmptyPayload.self, let empty = EmptyPayload() as? T {
            return empty
        }

        let decoder = JSONDecoder()
        if let envelope = try? decoder.decode(ApiEnvelope<T>.self, from: data), let unwrapped = envelope.data {
            return unwrapped
        }
        if let direct = try? decoder.decode(T.self, from: data) {
            return direct
        }
        throw IwmApiError.invalidResponse
    }

    private func tryRefreshSession() async -> Bool {
        guard !isRefreshing, let refresh = session.refreshToken, !refresh.isEmpty else { return false }
        isRefreshing = true
        defer { isRefreshing = false }
        do {
            let payload = try JSONSerialization.data(withJSONObject: ["refreshToken": refresh])
            let refreshed: LoginResponse = try await send(
                path: "/auth/refresh",
                method: "POST",
                body: payload,
                authenticated: false,
                allowRetry: false
            )
            session.updateTokens(access: refreshed.accessToken, refresh: refreshed.refreshToken)
            return true
        } catch {
            return false
        }
    }

    private func jsonBody(_ dict: [String: Any?]) throws -> Data {
        let clean = dict.compactMapValues { $0 }
        return try JSONSerialization.data(withJSONObject: clean)
    }

    private func multipart(fields: [String: String], fileField: String, fileName: String, mimeType: String, fileData: Data) -> (Data, String) {
        let boundary = "IWM-\(UUID().uuidString)"
        var body = Data()
        for (k, v) in fields {
            body.append(Data("--\(boundary)\r\n".utf8))
            body.append(Data("Content-Disposition: form-data; name=\"\(k)\"\r\n\r\n".utf8))
            body.append(Data("\(v)\r\n".utf8))
        }
        body.append(Data("--\(boundary)\r\n".utf8))
        body.append(Data("Content-Disposition: form-data; name=\"\(fileField)\"; filename=\"\(fileName)\"\r\n".utf8))
        body.append(Data("Content-Type: \(mimeType)\r\n\r\n".utf8))
        body.append(fileData)
        body.append(Data("\r\n--\(boundary)--\r\n".utf8))
        return (body, "multipart/form-data; boundary=\(boundary)")
    }

    // MARK: Auth

    public func login(username: String, password: String) async throws -> LoginResponse {
        let body = try jsonBody(["username": username, "password": password])
        let res: LoginResponse = try await send(path: "/auth/login", method: "POST", body: body, authenticated: false)
        session.saveAuth(res)
        return res
    }

    public func getProfile() async throws -> AuthUser {
        try await send(path: "/auth/profile")
    }

    public func logout() async {
        if let refresh = session.refreshToken, !refresh.isEmpty,
           let body = try? jsonBody(["refreshToken": refresh]) {
            let _: EmptyPayload? = try? await send(path: "/auth/logout", method: "POST", body: body, authenticated: false)
        }
        clearAllCaches()
        session.clearSession()
    }

    // MARK: Dashboard & Collections

    public func getDashboardHome(date: String? = nil) async throws -> DashboardHomeBundle {
        let key = date ?? IwmFormat.todayIso()
        let result: DashboardHomeBundle = try await send(path: "/reports/home", query: ["date": date])
        cachedHome[key] = result
        if let cash = result.cash {
            cachedCash[cash.date] = cash
        }
        return result
    }

    public func getCollectionPriorities() async throws -> [CollectionPriority] {
        let result: [CollectionPriority] = try await send(path: "/reports/collections/priorities")
        cachedCollections = result
        return result
    }

    // MARK: Visit Routes (Mi Ruta)

    public func getVisitRoute(date: String, collectorId: String? = nil) async throws -> VisitRouteResponse {
        let cacheKey = "\(date)|\(collectorId ?? "me")"
        let result: VisitRouteResponse = try await send(
            path: "/visit-routes",
            query: ["date": date, "collectorId": collectorId]
        )
        cachedVisitRoutes[cacheKey] = result
        return result
    }

    public func updateVisitRouteItem(id: String, status: String, outcomeNote: String? = nil) async throws -> VisitRouteItem {
        let trimmedNote = outcomeNote?.trimmingCharacters(in: .whitespacesAndNewlines)
        let body = try jsonBody([
            "status": status,
            "outcomeNote": (trimmedNote?.isEmpty == false) ? trimmedNote : nil,
        ])
        let updated: VisitRouteItem = try await send(path: "/visit-routes/items/\(id)", method: "PATCH", body: body)
        invalidateCaches()
        return updated
    }

    public func generateVisitRoute(collectorId: String, date: String) async throws -> VisitRouteResponse {
        let body = try jsonBody([
            "collectorId": collectorId,
            "routeDate": date,
        ])
        let result: VisitRouteResponse = try await send(path: "/visit-routes/generate", method: "POST", body: body)
        invalidateCaches()
        return result
    }

    // MARK: Clients

    public func getClients(search: String? = nil, filter: String = "ALL", take: Int = 80) async throws -> PaginatedClients {
        let result: PaginatedClients = try await send(path: "/clients", query: ["search": search, "filter": filter == "ALL" ? nil : filter, "take": "\(take)"])
        if (search == nil || search?.isEmpty == true) && filter == "ALL" {
            cachedClients = result
        }
        return result
    }

    public func getClient(id: Int) async throws -> ClientDetail {
        let result: ClientDetail = try await send(path: "/clients/\(id)")
        cachedClientDetails[id] = result
        return result
    }

    public func getClientIntelligence(id: Int) async throws -> ClientIntelligenceReport {
        try await send(path: "/clients/\(id)/intelligence")
    }

    public func createClient(firstName: String, lastName: String, identification: String, phone: String, address: String, workplace: String, notes: String) async throws -> ClientListItem {
        let body = try jsonBody([
            "firstName": firstName,
            "lastName": lastName,
            "identification": identification.isEmpty ? nil : identification,
            "phone": phone.isEmpty ? nil : phone,
            "address": address.isEmpty ? nil : address,
            "workplace": workplace.isEmpty ? nil : workplace,
            "notes": notes.isEmpty ? nil : notes,
        ])
        let created: ClientListItem = try await send(path: "/clients", method: "POST", body: body)
        invalidateCaches()
        return created
    }

    public func addClientCard(clientId: Int, bank: String, last4: String, pin: String?) async throws -> ClientCardSummary {
        let body = try jsonBody(["bank": bank, "last4": last4, "pin": pin?.isEmpty == true ? nil : pin])
        let created: ClientCardSummary = try await send(path: "/clients/\(clientId)/cards", method: "POST", body: body)
        cachedClientDetails.removeValue(forKey: clientId)
        cachedPayrollRun.removeAll()
        return created
    }

    public func revealCardPin(clientId: Int, cardId: String, accessPin: String) async throws -> RevealPinResponse {
        let body = try jsonBody(["accessPin": accessPin])
        return try await send(path: "/clients/\(clientId)/cards/\(cardId)/reveal-pin", method: "POST", body: body)
    }

    public func getDocuments(clientId: Int) async throws -> [DocumentItem] {
        try await send(path: "/documents", query: ["clientId": "\(clientId)"])
    }

    public func uploadClientDocument(clientId: Int, name: String, category: String, jpegData: Data) async throws -> DocumentItem {
        let (body, contentType) = multipart(
            fields: ["clientId": "\(clientId)", "name": name, "category": category],
            fileField: "file",
            fileName: "doc_\(Int(Date().timeIntervalSince1970)).jpg",
            mimeType: "image/jpeg",
            fileData: jpegData
        )
        return try await send(path: "/documents", method: "POST", body: body, contentType: contentType)
    }

    // MARK: Loans & Payments

    public func getLoans(search: String? = nil, status: String? = nil, take: Int = 80) async throws -> PaginatedLoans {
        let result: PaginatedLoans = try await send(path: "/loans", query: ["search": search, "status": status, "take": "\(take)"])
        if (search == nil || search?.isEmpty == true) && (status == nil || status?.isEmpty == true) {
            cachedLoans = result
        }
        return result
    }

    public func getLoan(id: String) async throws -> LoanDetail {
        let result: LoanDetail = try await send(path: "/loans/\(id)")
        cachedLoanDetails[id] = result
        return result
    }

    public func getLoanProducts() async throws -> [LoanProductItem] {
        let result: [LoanProductItem] = try await send(path: "/loan-products")
        cachedLoanProducts = result
        return result
    }

    public func createLoan(_ input: CreateLoanBody) async throws -> LoanDetail {
        let body = try JSONEncoder().encode(input)
        let created: LoanDetail = try await send(path: "/loans", method: "POST", body: body)
        invalidateCaches()
        return created.id.isEmpty ? created : (try? await getLoan(id: created.id)) ?? created
    }

    public func createPayment(_ input: CreatePaymentBody) async throws {
        let body = try JSONEncoder().encode(input)
        let _: EmptyPayload = try await send(path: "/payments", method: "POST", body: body)
        invalidateCaches()
    }

    // MARK: Payroll & Voucher Scanner

    public func getPayrollRuns() async throws -> [PayrollRunSummary] {
        try await send(path: "/payroll/runs")
    }

    public func ensurePayrollMonthRun(periodMonth: String, cutDay: Int = 25) async throws -> PayrollRunSummary {
        let body = try jsonBody(["periodMonth": periodMonth, "cutDay": cutDay])
        return try await send(path: "/payroll/runs/ensure-month", method: "POST", body: body)
    }

    public func getPayrollRunDetail(runId: String) async throws -> PayrollRunDetail {
        let result: PayrollRunDetail = try await send(path: "/payroll/runs/\(runId)")
        if let month = result.run.periodMonth {
            cachedPayrollRun[month] = result
        }
        return result
    }

    public func createPayrollEntry(runId: String, clientId: Int, cardId: String?, withdrawnAmount: Double, withdrawnDate: String, loans: [(String, Double)]) async throws -> PayrollEntryItem {
        let roundedWithdrawn = (withdrawnAmount * 100.0).rounded() / 100.0
        let loanObjs = loans.map {
            [
                "loanId": $0.0,
                "amount": ($0.1 * 100.0).rounded() / 100.0,
                "applicationMode": "AUTOMATIC",
            ] as [String: Any]
        }
        var dict: [String: Any] = [
            "clientId": clientId,
            "withdrawnAmount": roundedWithdrawn,
            "withdrawnDate": withdrawnDate,
            "loans": loanObjs,
        ]
        if let cardId, !cardId.isEmpty { dict["cardId"] = cardId }
        let body = try JSONSerialization.data(withJSONObject: dict)
        let entry: PayrollEntryItem = try await send(path: "/payroll/runs/\(runId)/entries", method: "POST", body: body)
        invalidateCaches()
        return entry
    }

    public func deliverPayrollChange(entryId: String) async throws -> PayrollEntryItem {
        let entry: PayrollEntryItem = try await send(path: "/payroll/entries/\(entryId)/deliver-change", method: "POST")
        invalidateCaches()
        return entry
    }

    public func skipPayrollClient(runId: String, clientId: Int, date: String) async throws {
        let body = try jsonBody(["clientId": clientId, "date": date])
        let _: EmptyPayload = try await send(path: "/payroll/runs/\(runId)/skip", method: "POST", body: body)
        cachedPayrollRun.removeAll()
    }

    public func unskipPayrollClient(runId: String, clientId: Int) async throws {
        let _: EmptyPayload = try await send(path: "/payroll/runs/\(runId)/skip/\(clientId)", method: "DELETE")
        cachedPayrollRun.removeAll()
    }

    public func createVoucherCaptureSession(runId: String) async throws -> VoucherCaptureSession {
        let body = try jsonBody(["runId": runId])
        return try await send(path: "/payroll/voucher-capture-sessions", method: "POST", body: body)
    }

    public func scanVoucherImage(token: String, jpegData: Data) async throws -> VoucherScanResult {
        let (body, contentType) = multipart(
            fields: [:],
            fileField: "file",
            fileName: "voucher_\(Int(Date().timeIntervalSince1970)).jpg",
            mimeType: "image/jpeg",
            fileData: jpegData
        )
        return try await send(
            path: "/payroll/voucher-capture-sessions/\(token)/scan",
            method: "POST",
            body: body,
            contentType: contentType,
            authenticated: false,
            timeout: 65
        )
    }

    public func confirmVoucherDraft(token: String, clientId: Int, amount: Double, mode: String = "REPLACE", cardId: String?, bank: String?, last4: String?) async throws {
        let roundedAmount = (amount * 100.0).rounded() / 100.0
        let body = try jsonBody([
            "clientId": clientId,
            "amount": roundedAmount,
            "mode": mode,
            "cardId": cardId,
            "bankSnapshot": bank,
            "last4Snapshot": last4,
        ])
        let _: EmptyPayload = try await send(
            path: "/payroll/voucher-capture-sessions/\(token)/confirm",
            method: "POST",
            body: body,
            authenticated: false
        )
        cachedPayrollRun.removeAll()
    }

    public func closeVoucherSession(token: String) async {
        let _: EmptyPayload? = try? await send(path: "/payroll/voucher-capture-sessions/\(token)/close", method: "POST")
    }

    // MARK: Cash

    public func getCashLedger(date: String) async throws -> CashLedgerDay {
        let result: CashLedgerDay = try await send(path: "/cash", query: ["date": date])
        cachedCash[date] = result
        return result
    }

    public func createCashMovement(type: String, person: String, amount: Double, date: String, category: String, paymentMethod: String, description: String?, affectsBalance: Bool) async throws -> CashLedgerMovement {
        let roundedAmount = (amount * 100.0).rounded() / 100.0
        let movementDate = buildManualCashMovementDate(isoDay: date)
        let body = try jsonBody([
            "type": type,
            "person": person,
            "amount": roundedAmount,
            "movementDate": movementDate,
            "category": category,
            "paymentMethod": paymentMethod,
            "description": description?.isEmpty == true ? nil : description,
            "affectsBalance": affectsBalance,
        ])
        let created: CashLedgerMovement = try await send(path: "/cash/movements", method: "POST", body: body)
        invalidateCaches()
        return created
    }

    public func updateCashMovement(id: String, sourceType: String, body input: UpdateCashMovementBody) async throws {
        let encoded = try JSONEncoder().encode(input)
        let safeSource = sourceType.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        let _: EmptyPayload = try await send(path: "/cash/movements/\(safeSource)/\(id)", method: "PATCH", body: encoded)
        invalidateCaches()
    }

    public func deleteCashMovement(id: String, sourceType: String) async throws {
        let safeSource = sourceType.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        let _: EmptyPayload = try await send(path: "/cash/movements/\(safeSource)/\(id)", method: "DELETE")
        invalidateCaches()
    }

    // MARK: Portfolios, Investors, Requests, Reports, Settings

    public func getPortfolios() async throws -> [PortfolioItem] {
        let result: [PortfolioItem] = try await send(path: "/portfolios")
        cachedPortfolios = result
        return result
    }

    public func getPortfolio(id: String) async throws -> PortfolioItem {
        try await send(path: "/portfolios/\(id)")
    }

    public func getInvestors() async throws -> [InvestorItem] {
        let result: [InvestorItem] = try await send(path: "/investors")
        cachedInvestors = result
        return result
    }

    public func getInvestor(id: String) async throws -> InvestorItem {
        try await send(path: "/investors/\(id)")
    }

    public func registerInvestorPayment(investmentId: String, amount: Double, paymentDate: String, paymentMethod: String, affectsBalance: Bool, notes: String?) async throws {
        struct InvestmentPeriodStub: Decodable { let currentPeriodMonth: Int?; let currentPeriodYear: Int? }
        let stub: InvestmentPeriodStub = try await send(path: "/investments/\(investmentId)")
        guard let month = stub.currentPeriodMonth, let year = stub.currentPeriodYear else {
            throw IwmApiError.http(400, "La inversión no tiene período de pago activo.")
        }
        let body = try jsonBody([
            "investmentId": investmentId,
            "amount": amount,
            "paymentDate": paymentDate,
            "periodMonth": month,
            "periodYear": year,
            "paymentMethod": paymentMethod,
            "affectsBalance": affectsBalance,
            "notes": notes?.isEmpty == true ? nil : notes,
        ])
        let _: EmptyPayload = try await send(path: "/investor-payments", method: "POST", body: body)
        invalidateCaches()
    }

    public func getRequests() async throws -> [LoanRequestItem] {
        let result: [LoanRequestItem] = try await send(path: "/requests", query: ["take": "100", "skip": "0"])
        cachedRequests = result
        return result
    }

    public func createRequest(_ input: CreateRequestBody) async throws -> LoanRequestItem {
        let body = try JSONEncoder().encode(input)
        let created: LoanRequestItem = try await send(path: "/requests", method: "POST", body: body)
        invalidateCaches()
        return created
    }

    public func createRequest(firstName: String, lastName: String, phone: String?, identification: String?, amount: Double, description: String?, reference: String? = nil, clientId: Int? = nil) async throws -> LoanRequestItem {
        try await createRequest(CreateRequestBody(
            firstName: firstName.isEmpty ? nil : firstName,
            lastName: lastName.isEmpty ? nil : lastName,
            identification: identification?.isEmpty == true ? nil : identification,
            phone: phone?.isEmpty == true ? nil : phone,
            amount: amount > 0 ? amount : nil,
            description: description?.isEmpty == true ? nil : description,
            reference: reference?.isEmpty == true ? nil : reference,
            clientId: clientId
        ))
    }

    public func uploadRequestPhoto(requestId: String, jpegData: Data) async throws {
        let (body, contentType) = multipart(
            fields: [:],
            fileField: "file",
            fileName: "req_\(Int(Date().timeIntervalSince1970)).jpg",
            mimeType: "image/jpeg",
            fileData: jpegData
        )
        let _: EmptyPayload = try await send(path: "/requests/\(requestId)/photos", method: "POST", body: body, contentType: contentType)
        invalidateCaches()
    }

    public func approveRequest(id: String) async throws {
        let _: EmptyPayload = try await send(path: "/requests/\(id)/approve", method: "PATCH")
        invalidateCaches()
    }

    public func rejectRequest(id: String) async throws {
        let _: EmptyPayload = try await send(path: "/requests/\(id)/reject", method: "PATCH")
        invalidateCaches()
    }

    public func getSettings() async throws -> SystemSettings {
        let result: SystemSettings = try await send(path: "/settings")
        cachedSettings = result
        return result
    }

    public func updateSettings(_ input: UpdateSettingsBody) async throws -> SystemSettings {
        let body = try JSONEncoder().encode(input)
        let updated: SystemSettings = try await send(path: "/settings", method: "PATCH", body: body)
        cachedSettings = updated
        return updated
    }

    public func updateCardPinVault(currentPin: String?, newPin: String) async throws {
        let body = try jsonBody([
            "currentAccessPin": currentPin?.isEmpty == true ? nil : currentPin,
            "newAccessPin": newPin,
        ])
        let _: EmptyPayload = try await send(path: "/settings/card-pin-vault", method: "PATCH", body: body)
        cachedSettings = nil
    }

    public func updateGeminiApiKey(_ apiKey: String) async throws -> Bool {
        struct GeminiKeyResponse: Decodable { let hasGeminiApiKey: Bool? }
        let body = try jsonBody(["apiKey": apiKey.trimmingCharacters(in: .whitespacesAndNewlines)])
        let res: GeminiKeyResponse = try await send(path: "/settings/gemini-key", method: "PATCH", body: body)
        cachedSettings = nil
        return res.hasGeminiApiKey ?? true
    }

    // MARK: Users & Role Permissions (Admin / users.manage)

    public func getUsers() async throws -> [ManagedUserItem] {
        try await send(path: "/users")
    }

    public func createUser(_ input: CreateUserBody) async throws -> ManagedUserItem {
        let body = try JSONEncoder().encode(input)
        return try await send(path: "/users", method: "POST", body: body)
    }

    public func updateUser(id: String, body input: UpdateUserBody) async throws -> ManagedUserItem {
        let body = try JSONEncoder().encode(input)
        return try await send(path: "/users/\(id)", method: "PATCH", body: body)
    }

    public func toggleUserActive(id: String) async throws -> ManagedUserItem {
        try await send(path: "/users/\(id)/toggle-active", method: "POST")
    }

    public func getRoleTemplates() async throws -> RoleTemplatesResponse {
        try await send(path: "/users/role-templates")
    }

    public func updateRoleTemplate(role: String, permissions: [String: Bool], applyMode: String = "future_and_unmodified") async throws -> RoleTemplatesResponse {
        struct Payload: Encodable {
            let permissions: [String: Bool]
            let applyMode: String
        }
        let body = try JSONEncoder().encode(Payload(permissions: permissions, applyMode: applyMode))
        return try await send(path: "/users/role-templates/\(role)", method: "PUT", body: body)
    }

    public func getMarketRates() async throws -> DrMarketRates {
        try await send(path: "/settings/market-rates")
    }

    public func getProfitLoss(from: String, to: String) async throws -> ProfitLossReport {
        try await send(path: "/reports/profit-loss", query: ["from": from, "to": to])
    }

    public func getReportsOverview() async throws -> ReportsOverview {
        try await send(path: "/reports/overview")
    }

    public func getCashFlowProjection(days: Int = 30) async throws -> CashFlowProjectionReport {
        try await send(path: "/reports/cashflow-projection", query: ["days": "\(days)"])
    }

    // MARK: Remote Office Print Bridge

    public func enqueuePrintJob(title: String, kind: String = "RECEIPT_THERMAL", html: String) async throws -> RemotePrintJobCreated {
        let body = try JSONEncoder().encode(RemotePrintJobRequest(
            title: title,
            kind: kind,
            html: html,
            sourceDevice: "IOS"
        ))
        return try await send(path: "/print-jobs", method: "POST", body: body)
    }

    public func getPrintBridgeStatus() async throws -> RemotePrintBridgeStatus {
        try await send(path: "/print-jobs/bridge-status")
    }

    public func getPrintJobStatus(id: String) async throws -> RemotePrintJobStatus {
        try await send(path: "/print-jobs/\(id)")
    }

    public func sendToOfficePrinterAndConfirm(title: String, kind: String = "RECEIPT_THERMAL", html: String) async throws -> String {
        let created = try await enqueuePrintJob(title: title, kind: kind, html: html)
        guard created.bridgeOnline else {
            return "En cola · abre la app en la PC de oficina"
        }
        let bridgeName = created.activeBridgeName ?? "PC de oficina"
        for _ in 0..<8 {
            try? await Task.sleep(nanoseconds: 700_000_000)
            if let job = try? await getPrintJobStatus(id: created.id) {
                let status = job.status.uppercased()
                if status == "PRINTED" {
                    let target = job.printerName ?? created.activePrinterName ?? bridgeName
                    return "Impreso en \(target) ✓"
                }
                if status == "FAILED" {
                    throw IwmApiError.http(500, job.errorMessage ?? "La PC de oficina no pudo imprimir el documento.")
                }
            }
        }
        return "Enviado a \(bridgeName)…"
    }
}
