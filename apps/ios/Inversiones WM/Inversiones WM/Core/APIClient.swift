import Foundation

public enum APIClient {
    public static func loginRequest(baseURL: URL, username: String, password: String) throws -> URLRequest {
        let url = baseURL.appending(path: "auth/login")
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = Data(#"{"username":"\#(username)","password":"\#(password)"}"#.utf8)
        return request
    }

    public static func profileRequest(baseURL: URL, accessToken: String) throws -> URLRequest {
        let url = baseURL.appending(path: "auth/profile")
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        return request
    }

    public static func auditRequest(baseURL: URL, accessToken: String) throws -> URLRequest {
        let url = baseURL.appending(path: "audit")
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        return request
    }

    public static func healthRequest(baseURL: URL) throws -> URLRequest {
        let url = baseURL.appending(path: "health")
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        return request
    }

    public static func clientsRequest(
        baseURL: URL,
        accessToken: String,
        take: Int = 50,
        skip: Int = 0
    ) throws -> URLRequest {
        let url = baseURL
            .appending(path: "clients")
            .appending(queryItems: [
                URLQueryItem(name: "take", value: String(take)),
                URLQueryItem(name: "skip", value: String(skip)),
            ])
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        return request
    }

    public static func createClientRequest(
        baseURL: URL,
        accessToken: String,
        input: CreateClientInput
    ) throws -> URLRequest {
        let url = baseURL.appending(path: "clients")
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(input)
        return request
    }

    public static func clientDetailRequest(baseURL: URL, accessToken: String, id: Int) throws -> URLRequest {
        let url = baseURL.appending(path: "clients/\(id)")
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        return request
    }

    public static func loansRequest(
        baseURL: URL,
        accessToken: String,
        take: Int = 50,
        skip: Int = 0
    ) throws -> URLRequest {
        let url = baseURL
            .appending(path: "loans")
            .appending(queryItems: [
                URLQueryItem(name: "take", value: String(take)),
                URLQueryItem(name: "skip", value: String(skip)),
            ])
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        return request
    }

    public static func createLoanRequest(
        baseURL: URL,
        accessToken: String,
        input: CreateLoanInput
    ) throws -> URLRequest {
        let url = baseURL.appending(path: "loans")
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(input)
        return request
    }

    public static func loanDetailRequest(baseURL: URL, accessToken: String, id: String) throws -> URLRequest {
        let url = baseURL.appending(path: "loans/\(id)")
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        return request
    }

    public static func createPaymentRequest(
        baseURL: URL,
        accessToken: String,
        input: CreatePaymentInput
    ) throws -> URLRequest {
        let url = baseURL.appending(path: "payments")
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(input)
        return request
    }

    public static func loanProductsRequest(baseURL: URL, accessToken: String) throws -> URLRequest {
        let url = baseURL.appending(path: "loan-products")
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        return request
    }

    public static func createLoanProductRequest(
        baseURL: URL,
        accessToken: String,
        input: CreateLoanProductInput
    ) throws -> URLRequest {
        let url = baseURL.appending(path: "loan-products")
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(input)
        return request
    }

    public static func updateLoanProductRequest(
        baseURL: URL,
        accessToken: String,
        id: String,
        input: CreateLoanProductInput
    ) throws -> URLRequest {
        let url = baseURL.appending(path: "loan-products/\(id)")
        var request = URLRequest(url: url)
        request.httpMethod = "PATCH"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(input)
        return request
    }

    public static func deleteLoanProductRequest(baseURL: URL, accessToken: String, id: String) throws -> URLRequest {
        let url = baseURL.appending(path: "loan-products/\(id)")
        var request = URLRequest(url: url)
        request.httpMethod = "DELETE"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        return request
    }

    public static func dashboardRequest(baseURL: URL, accessToken: String) throws -> URLRequest {
        let url = baseURL.appending(path: "reports/dashboard")
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        return request
    }

    public static func upcomingPaymentsRequest(baseURL: URL, accessToken: String) throws -> URLRequest {
        let url = baseURL.appending(path: "reports/payments/upcoming")
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        return request
    }

    public static func requestsRequest(baseURL: URL, accessToken: String) throws -> URLRequest {
        let url = baseURL.appending(path: "requests")
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        return request
    }

    public static func createRequestRequest(
        baseURL: URL,
        accessToken: String,
        input: CreateRequestInput
    ) throws -> URLRequest {
        let url = baseURL.appending(path: "requests")
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(input)
        return request
    }

    public static func approveRequestRequest(baseURL: URL, accessToken: String, id: String) throws -> URLRequest {
        let url = baseURL.appending(path: "requests/\(id)/approve")
        var request = URLRequest(url: url)
        request.httpMethod = "PATCH"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        return request
    }

    public static func rejectRequestRequest(baseURL: URL, accessToken: String, id: String) throws -> URLRequest {
        let url = baseURL.appending(path: "requests/\(id)/reject")
        var request = URLRequest(url: url)
        request.httpMethod = "PATCH"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        return request
    }

    public static func updateClientRequest(
        baseURL: URL,
        accessToken: String,
        id: Int,
        input: CreateClientInput
    ) throws -> URLRequest {
        let url = baseURL.appending(path: "clients/\(id)")
        var request = URLRequest(url: url)
        request.httpMethod = "PATCH"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(input)
        return request
    }

    public static func usersRequest(baseURL: URL, accessToken: String) throws -> URLRequest {
        let url = baseURL.appending(path: "users")
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        return request
    }

    public static func createUserRequest(
        baseURL: URL,
        accessToken: String,
        input: CreateUserInput
    ) throws -> URLRequest {
        let url = baseURL.appending(path: "users")
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(input)
        return request
    }

    public static func toggleUserActiveRequest(baseURL: URL, accessToken: String, id: String) throws -> URLRequest {
        let url = baseURL.appending(path: "users/\(id)/toggle-active")
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        return request
    }

    public static func send<T: Decodable>(
        _ request: URLRequest,
        session: URLSession = .shared
    ) async throws -> T {
        let response: APIResponse<T> = try await sendRaw(request, session: session)
        guard let data = response.data else {
            throw APIError.missingData
        }
        return data
    }

    public static func sendRaw<T: Decodable>(
        _ request: URLRequest,
        session: URLSession = .shared
    ) async throws -> APIResponse<T> {
        do {
            let (data, response) = try await session.data(for: request)
            guard let httpResponse = response as? HTTPURLResponse else {
                throw APIError.invalidResponse
            }
            guard 200..<300 ~= httpResponse.statusCode else {
                throw APIError.httpStatus(httpResponse.statusCode)
            }
            if request.httpMethod == "GET" {
                responseCache(for: session).storeCachedResponse(
                    CachedURLResponse(response: httpResponse, data: data),
                    for: request
                )
            }
            return try JSONDecoder.inversiones.decode(APIResponse<T>.self, from: data)
        } catch let error as URLError where request.httpMethod == "GET" && isOfflineError(error) {
            guard let cached = responseCache(for: session).cachedResponse(for: request) else {
                throw error
            }
            return try JSONDecoder.inversiones.decode(APIResponse<T>.self, from: cached.data)
        }
    }

    private static func responseCache(for session: URLSession) -> URLCache {
        session.configuration.urlCache ?? .shared
    }

    private static func isOfflineError(_ error: URLError) -> Bool {
        switch error.code {
        case .notConnectedToInternet, .networkConnectionLost, .timedOut, .cannotFindHost, .cannotConnectToHost:
            return true
        default:
            return false
        }
    }
}
