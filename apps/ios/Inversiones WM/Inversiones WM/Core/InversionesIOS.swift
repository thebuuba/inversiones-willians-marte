import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

public enum InversionesIOS {}

public enum APIError: LocalizedError, Sendable {
    case httpStatus(Int)
    case invalidResponse
    case missingData

    public var errorDescription: String? {
        switch self {
        case .httpStatus(401): return "Tu sesión expiró. Inicia sesión nuevamente."
        case .httpStatus(403): return "No tienes permiso para realizar esta acción."
        case .httpStatus(404): return "La información solicitada no está disponible."
        case .httpStatus(500...599): return "El servidor no está disponible en este momento."
        case .httpStatus(let status): return "El servidor respondió con el código \(status)."
        case .invalidResponse: return "No se recibió una respuesta válida del servidor."
        case .missingData: return "El servidor respondió sin la información solicitada."
        }
    }
}

extension Error {
    func appMessage(fallback: String) -> String {
        if let apiError = self as? APIError {
            return apiError.errorDescription ?? fallback
        }
        if let urlError = self as? URLError {
            switch urlError.code {
            case .notConnectedToInternet, .networkConnectionLost:
                return "No hay conexión a internet. Revisa tu conexión e inténtalo nuevamente."
            case .timedOut:
                return "La solicitud tardó demasiado. Inténtalo nuevamente."
            default:
                return fallback
            }
        }
        return fallback
    }
}

enum AppEnvironment {
    private static let fallbackAPIBaseURL = URL(
        string: "https://inversiones-willians-marte-api-staging.natanaelpena1202.workers.dev/api/v1"
    )!

    static var apiBaseURL: URL {
        resolveAPIBaseURL(
            environmentValue: ProcessInfo.processInfo.environment["IWM_API_BASE_URL"],
            bundleValue: Bundle.main.object(forInfoDictionaryKey: "API_BASE_URL") as? String,
            fallback: fallbackAPIBaseURL
        )
    }

    static func resolveAPIBaseURL(environmentValue: String?, bundleValue: String?, fallback: URL) -> URL {
        [environmentValue, bundleValue]
            .compactMap { $0 }
            .compactMap(URL.init(string:))
            .first ?? fallback
    }
}

extension Color {
#if canImport(UIKit)
    static let appBackground = Color(uiColor: .systemGroupedBackground)
    static let appSurface = Color(uiColor: .secondarySystemGroupedBackground)
    static let appSurfaceSoft = Color(uiColor: .tertiarySystemGroupedBackground)
    static let appBorder = Color(uiColor: .separator).opacity(0.45)
#else
    static let appBackground = Color(red: 0.97, green: 0.98, blue: 0.98)
    static let appSurface = Color.white
    static let appSurfaceSoft = Color(red: 0.95, green: 0.96, blue: 0.96)
    static let appBorder = Color.black.opacity(0.12)
#endif
    static let appGreen = Color(red: 0.18, green: 0.46, blue: 0.33)
    static let appGreenSoft = appGreen.opacity(0.12)
    static let appGold = Color(red: 0.48, green: 0.35, blue: 0.04)
    static let appGoldSoft = appGold.opacity(0.12)
    static let appRust = Color(red: 0.62, green: 0.25, blue: 0.15)
    static let appRustSoft = appRust.opacity(0.12)
    static let appBlue = Color(red: 0.11, green: 0.30, blue: 0.85)
    static let appBlueSoft = appBlue.opacity(0.12)
    static let appText = Color.primary
    static let appMuted = Color.secondary
}

extension View {
    func appCard(cornerRadius: CGFloat = 16) -> some View {
        background(Color.appSurface, in: RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                    .stroke(Color.appBorder, lineWidth: 1)
            }
            .shadow(color: Color.black.opacity(0.035), radius: 6, y: 2)
    }

    @ViewBuilder
    func appInlineNavigationTitle() -> some View {
#if os(iOS)
        navigationBarTitleDisplayMode(.inline)
#else
        self
#endif
    }

    @ViewBuilder
    func appTabBarSurface() -> some View {
#if os(iOS)
        toolbarBackground(Color.appSurface, for: .tabBar)
            .toolbarBackground(.visible, for: .tabBar)
#else
        self
#endif
    }
}

struct PanelHero: View {
    let title: String
    let subtitle: String
    let symbol: String

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            Image(systemName: symbol)
                .font(.headline)
                .foregroundStyle(Color.appGreen)
                .frame(width: 44, height: 44)
                .background(Color.appGreenSoft)
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))

            VStack(alignment: .leading, spacing: 4) {
                Text(title)
                    .font(.title2.weight(.bold))
                    .foregroundStyle(Color.appText)
                Text(subtitle)
                    .font(.subheadline)
                    .foregroundStyle(Color.appMuted)
                    .lineLimit(2)
            }
            Spacer()
        }
        .padding(.vertical, 2)
    }
}

struct EmptyStateCard: View {
    let symbol: String
    let title: String
    let subtitle: String

    var body: some View {
        VStack(spacing: 12) {
            Image(systemName: symbol)
                .font(.title3)
                .foregroundStyle(Color.appGreen)
                .frame(width: 48, height: 48)
                .background(Color.appGreenSoft)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            Text(title)
                .font(.headline)
                .foregroundStyle(Color.appText)
            Text(subtitle)
                .font(.subheadline)
                .foregroundStyle(Color.appMuted)
                .multilineTextAlignment(.center)
        }
        .padding(24)
        .frame(maxWidth: .infinity)
        .appCard()
    }
}

public struct CreateRequestInput: Encodable, Equatable, Sendable {
    public let firstName: String
    public let lastName: String
    public let identification: String?
    public let phone: String?
    public let amount: Double
    public let description: String?
    public let reference: String?

    public init(
        firstName: String,
        lastName: String,
        identification: String? = nil,
        phone: String? = nil,
        amount: Double,
        description: String? = nil,
        reference: String? = nil
    ) {
        self.firstName = firstName
        self.lastName = lastName
        self.identification = identification
        self.phone = phone
        self.amount = amount
        self.description = description
        self.reference = reference
    }
}

public struct LoanRequestItem: Decodable, Equatable, Identifiable {
    public let id: String
    public let code: String
    public let firstName: String
    public let lastName: String
    public let identification: String?
    public let phone: String?
    public let amount: Double
    public let description: String?
    public let reference: String?
    public let status: String
    public let createdAt: String

    public var fullName: String {
        "\(firstName) \(lastName)"
    }
}

public struct RequestsService: Sendable {
    private let baseURL: URL
    private let session: URLSession

    public init(baseURL: URL, session: URLSession = .shared) {
        self.baseURL = baseURL
        self.session = session
    }

    public func list(accessToken: String) async throws -> [LoanRequestItem] {
        let request = try APIClient.requestsRequest(baseURL: baseURL, accessToken: accessToken)
        let wrapped: APIResponse<[LoanRequestItem]> = try await APIClient.sendRaw(request, session: session)
        return wrapped.data ?? []
    }

    public func create(accessToken: String, input: CreateRequestInput) async throws -> LoanRequestItem {
        let request = try APIClient.createRequestRequest(baseURL: baseURL, accessToken: accessToken, input: input)
        return try await sendRequestMutation(request)
    }

    public func approve(accessToken: String, id: String) async throws -> LoanRequestItem {
        let request = try APIClient.approveRequestRequest(baseURL: baseURL, accessToken: accessToken, id: id)
        return try await sendRequestMutation(request)
    }

    public func reject(accessToken: String, id: String) async throws -> LoanRequestItem {
        let request = try APIClient.rejectRequestRequest(baseURL: baseURL, accessToken: accessToken, id: id)
        return try await sendRequestMutation(request)
    }

    private func sendRequestMutation(_ request: URLRequest) async throws -> LoanRequestItem {
        try await APIClient.send(request, session: session)
    }
}
