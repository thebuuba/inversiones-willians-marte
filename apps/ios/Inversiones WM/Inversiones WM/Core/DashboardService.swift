import Foundation

public struct DashboardService: Sendable {
    private let baseURL: URL
    private let session: URLSession

    public init(baseURL: URL, session: URLSession = .shared) {
        self.baseURL = baseURL
        self.session = session
    }

    public func get(accessToken: String) async throws -> DashboardOverview {
        let request = try APIClient.dashboardRequest(baseURL: baseURL, accessToken: accessToken)
        return try await APIClient.send(request, session: session)
    }
}
