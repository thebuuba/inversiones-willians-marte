import Foundation
import Combine

@MainActor
public final class DashboardViewModel: ObservableObject {
    @Published public private(set) var overview: DashboardOverview?
    @Published public private(set) var isLoading = false
    @Published public private(set) var errorMessage: String?

    private let accessToken: String
    private let service: DashboardService
    private let onUnauthorized: () -> Void

    public var dashboard: DashboardData? { overview?.dashboard }
    public var upcomingPayments: [UpcomingPayment] { overview?.upcomingPayments ?? [] }

    public init(
        accessToken: String,
        service: DashboardService,
        upcomingPaymentsService: UpcomingPaymentsService? = nil,
        onUnauthorized: @escaping () -> Void = {}
    ) {
        self.accessToken = accessToken
        self.service = service
        _ = upcomingPaymentsService
        self.onUnauthorized = onUnauthorized
    }

    public func load() async {
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }

        do {
            overview = try await service.get(accessToken: accessToken)
        } catch {
            if case APIError.httpStatus(401) = error {
                onUnauthorized()
                return
            }
            errorMessage = "No se pudo cargar el inicio: \(error.localizedDescription)"
        }
    }
}
