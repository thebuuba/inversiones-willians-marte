import Foundation

public struct ClientsService: Sendable {
    public let baseURL: URL
    private let session: URLSession

    public init(baseURL: URL, session: URLSession = .shared) {
        self.baseURL = baseURL
        self.session = session
    }

    public func list(accessToken: String, take: Int = 50, skip: Int = 0) async throws -> ClientsPage {
        let request = try APIClient.clientsRequest(
            baseURL: baseURL,
            accessToken: accessToken,
            take: take,
            skip: skip
        )
        let wrapped: APIResponse<ClientsPage> = try await APIClient.sendRaw(request, session: session)
        return wrapped.data ?? ClientsPage(data: [], total: 0)
    }

    public func create(accessToken: String, input: CreateClientInput) async throws -> Client {
        let request = try APIClient.createClientRequest(
            baseURL: baseURL,
            accessToken: accessToken,
            input: input
        )
        return try await APIClient.send(request, session: session)
    }

    public func detail(accessToken: String, id: Int) async throws -> ClientDetail {
        let request = try APIClient.clientDetailRequest(baseURL: baseURL, accessToken: accessToken, id: id)
        return try await APIClient.send(request, session: session)
    }

    public func update(accessToken: String, id: Int, input: CreateClientInput) async throws -> Client {
        let request = try APIClient.updateClientRequest(
            baseURL: baseURL,
            accessToken: accessToken,
            id: id,
            input: input
        )
        return try await APIClient.send(request, session: session)
    }
}
