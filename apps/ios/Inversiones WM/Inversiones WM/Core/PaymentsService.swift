import Foundation

public struct PaymentsService: Sendable {
    private let baseURL: URL
    private let session: URLSession

    public init(baseURL: URL, session: URLSession = .shared) {
        self.baseURL = baseURL
        self.session = session
    }

    public func create(accessToken: String, input: CreatePaymentInput) async throws -> PaymentRecord {
        let request = try APIClient.createPaymentRequest(baseURL: baseURL, accessToken: accessToken, input: input)
        return try await APIClient.send(request, session: session)
    }
}
