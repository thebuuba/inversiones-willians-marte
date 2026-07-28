import Foundation
import Combine

public struct BackendHealthStatus: Decodable, Equatable, Sendable {
    public let status: String
    public let service: String
}

public struct IntegrationsSettingsService: Sendable {
    private let baseURL: URL
    private let session: URLSession

    public init(baseURL: URL, session: URLSession = .shared) {
        self.baseURL = baseURL
        self.session = session
    }

    public func health() async throws -> BackendHealthStatus {
        let request = try APIClient.healthRequest(baseURL: baseURL)
        return try await APIClient.send(request, session: session)
    }
}

@MainActor
public final class IntegrationsSettingsViewModel: ObservableObject {
    @Published public private(set) var status: BackendHealthStatus?
    @Published public private(set) var isLoading = false
    @Published public private(set) var errorMessage: String?

    private let healthAction: () async throws -> BackendHealthStatus

    public convenience init(service: IntegrationsSettingsService) {
        self.init {
            try await service.health()
        }
    }

    public init(health: @escaping () async throws -> BackendHealthStatus) {
        healthAction = health
    }

    public func refresh() async {
        isLoading = true
        errorMessage = nil
        do {
            status = try await healthAction()
        } catch {
            errorMessage = error.appMessage(fallback: "No se pudo conectar con el servidor.")
        }
        isLoading = false
    }
}
