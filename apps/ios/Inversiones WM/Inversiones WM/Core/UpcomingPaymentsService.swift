import Foundation

public struct UpcomingPaymentsService: Sendable {
    private let baseURL: URL
    private let session: URLSession

    public init(baseURL: URL, session: URLSession = .shared) {
        self.baseURL = baseURL
        self.session = session
    }

    public func list(accessToken: String) async throws -> [UpcomingPayment] {
        let request = try APIClient.upcomingPaymentsRequest(baseURL: baseURL, accessToken: accessToken)
        let wrapped: APIResponse<[UpcomingPayment]> = try await APIClient.sendRaw(request, session: session)
        return wrapped.data ?? []
    }
}
