import XCTest
@testable import InversionesIOS

final class DashboardServiceTests: XCTestCase {
    override func tearDown() {
        DashboardURLProtocolStub.handler = nil
        super.tearDown()
    }

    func testGetReturnsDecodedDashboard() async throws {
        DashboardURLProtocolStub.handler = { request in
            XCTAssertEqual(request.url?.absoluteString, "http://localhost:3000/api/v1/reports/overview")
            XCTAssertEqual(request.value(forHTTPHeaderField: "Authorization"), "Bearer token-123")

            let data = Data("""
            {
              "success": true,
              "data": {
                "dashboard": {
                  "activeLoans": 4,
                  "totalClients": 12,
                  "collectionsToday": 1500,
                  "portfolioBalance": 42000,
                  "overdueLoans": 1
                },
                "portfolio": [
                  {"status":"CURRENT","count":3,"balance":30000,"principal":36000}
                ],
                "monthlyCollections": [
                  {"month":"2026-07","collected":1500,"expected":2200}
                ],
                "dailyIncome": [
                  {"date":"2026-07-28","label":"28 jul","capital":1000,"interest":400,"lateFee":100}
                ],
                "weeklyMovement": [
                  {"day":"Lun","nuevos":2,"cerrados":1}
                ],
                "upcomingPayments": [
                  {"id":"p1","clientName":"Ana Pérez","dueDate":"2026-07-28T00:00:00.000Z","amount":900,"status":"PENDING"}
                ],
                "collectionPriorities": [
                  {
                    "loanId":"loan-1","loanNumber":101,"clientId":1,"clientName":"Juan Díaz",
                    "phone":null,"balance":5000,"overdueAmount":1200,"daysOverdue":35,
                    "overdueInstallments":2,"lastContactAt":null,"score":80,"level":"HIGH",
                    "reasons":["35 días de atraso"],"suggestedAction":"Llamar hoy"
                  }
                ]
              }
            }
            """.utf8)
            let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (response, data)
        }

        let service = DashboardService(
            baseURL: URL(string: "http://localhost:3000/api/v1")!,
            session: URLSession(configuration: .dashboardStubbed)
        )

        let overview = try await service.get(accessToken: "token-123")
        let dashboard = overview.dashboard

        XCTAssertEqual(dashboard.activeLoans, 4)
        XCTAssertEqual(dashboard.totalClients, 12)
        XCTAssertEqual(dashboard.collectionsToday, 1500)
        XCTAssertEqual(dashboard.portfolioBalance, 42000)
        XCTAssertEqual(dashboard.overdueLoans, 1)
        XCTAssertEqual(overview.dailyIncome.first?.capital, 1000)
        XCTAssertEqual(overview.portfolio.first?.status, "CURRENT")
        XCTAssertEqual(overview.collectionPriorities.first?.suggestedAction, "Llamar hoy")
        XCTAssertEqual(overview.upcomingPayments.first?.clientName, "Ana Pérez")
    }

    func testGetPreservesUnauthorizedStatus() async throws {
        DashboardURLProtocolStub.handler = { request in
            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 401,
                httpVersion: nil,
                headerFields: nil
            )!
            return (response, Data(#"{"success":false}"#.utf8))
        }

        let service = DashboardService(
            baseURL: URL(string: "http://localhost:3000/api/v1")!,
            session: URLSession(configuration: .dashboardStubbed)
        )

        do {
            _ = try await service.get(accessToken: "expired")
            XCTFail("Expected an unauthorized error")
        } catch APIError.httpStatus(let status) {
            XCTAssertEqual(status, 401)
        }
    }

    func testGetUsesCachedDashboardWhenConnectionFails() async throws {
        var isOffline = false
        DashboardURLProtocolStub.handler = { request in
            if isOffline {
                throw URLError(.notConnectedToInternet)
            }
            let data = Data("""
            {
              "success": true,
              "data": {
                "dashboard": {
                  "activeLoans": 2,
                  "totalClients": 8,
                  "collectionsToday": 500,
                  "portfolioBalance": 12000,
                  "overdueLoans": 0
                },
                "portfolio": [],
                "monthlyCollections": [],
                "dailyIncome": [],
                "weeklyMovement": [],
                "upcomingPayments": [],
                "collectionPriorities": []
              }
            }
            """.utf8)
            let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (response, data)
        }

        let service = DashboardService(
            baseURL: URL(string: "http://localhost:3000/api/v1")!,
            session: URLSession(configuration: .dashboardCachedStubbed)
        )

        _ = try await service.get(accessToken: "token-123")
        isOffline = true
        let cached = try await service.get(accessToken: "token-123")

        XCTAssertEqual(cached.dashboard.activeLoans, 2)
        XCTAssertEqual(cached.dashboard.portfolioBalance, 12000)
    }
}

private final class DashboardURLProtocolStub: URLProtocol {
    nonisolated(unsafe) static var handler: ((URLRequest) throws -> (HTTPURLResponse, Data))?

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        do {
            let (response, data) = try Self.handler?(request) ?? {
                throw URLError(.badServerResponse)
            }()
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: data)
            client?.urlProtocolDidFinishLoading(self)
        } catch {
            client?.urlProtocol(self, didFailWithError: error)
        }
    }

    override func stopLoading() {}
}

private extension URLSessionConfiguration {
    static var dashboardStubbed: URLSessionConfiguration {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [DashboardURLProtocolStub.self]
        return configuration
    }

    static var dashboardCachedStubbed: URLSessionConfiguration {
        let configuration = dashboardStubbed
        configuration.urlCache = URLCache(memoryCapacity: 1_000_000, diskCapacity: 0)
        return configuration
    }
}
