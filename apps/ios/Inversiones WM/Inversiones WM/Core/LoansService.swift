import Foundation

public struct LoansService: Sendable {
    public let baseURL: URL
    private let session: URLSession

    public init(baseURL: URL, session: URLSession = .shared) {
        self.baseURL = baseURL
        self.session = session
    }

    public func list(accessToken: String, take: Int = 50, skip: Int = 0) async throws -> LoansPage {
        let request = try APIClient.loansRequest(
            baseURL: baseURL,
            accessToken: accessToken,
            take: take,
            skip: skip
        )
        let wrapped: APIResponse<LoansPage> = try await APIClient.sendRaw(request, session: session)
        return wrapped.data ?? LoansPage(data: [], total: 0)
    }

    public func create(accessToken: String, input: CreateLoanInput) async throws -> Loan {
        let request = try APIClient.createLoanRequest(baseURL: baseURL, accessToken: accessToken, input: input)
        return try await APIClient.send(request, session: session)
    }

    public func detail(accessToken: String, id: String) async throws -> LoanDetail {
        let request = try APIClient.loanDetailRequest(baseURL: baseURL, accessToken: accessToken, id: id)
        return try await APIClient.send(request, session: session)
    }
}
