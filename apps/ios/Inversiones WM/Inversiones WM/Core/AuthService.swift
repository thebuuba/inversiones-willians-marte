import Foundation

public struct AuthService: Sendable {
    private let baseURL: URL
    private let session: URLSession

    public init(baseURL: URL, session: URLSession = .shared) {
        self.baseURL = baseURL
        self.session = session
    }

    public func login(username: String, password: String) async throws -> AuthSession {
        let request = try APIClient.loginRequest(baseURL: baseURL, username: username, password: password)
        return try await APIClient.send(request, session: session)
    }
}
