import Foundation

public struct DashboardData: Decodable, Equatable {
    public let activeLoans: Int
    public let totalClients: Int
    public let collectionsToday: Double
    public let portfolioBalance: Double
    public let overdueLoans: Int
}

public struct DashboardOverview: Decodable, Equatable {
    public let dashboard: DashboardData
    public let portfolio: [PortfolioGroup]
    public let monthlyCollections: [MonthlyCollection]
    public let dailyIncome: [DailyIncome]
    public let weeklyMovement: [WeeklyMovement]
    public let upcomingPayments: [UpcomingPayment]
    public let collectionPriorities: [CollectionPriority]
}

public struct PortfolioGroup: Decodable, Equatable, Identifiable {
    public var id: String { status }
    public let status: String
    public let count: Int
    public let balance: Double
    public let principal: Double
}

public struct MonthlyCollection: Decodable, Equatable {
    public let month: String
    public let collected: Double
    public let expected: Double
}

public struct DailyIncome: Decodable, Equatable, Identifiable {
    public var id: String { date }
    public let date: String
    public let label: String
    public let capital: Double
    public let interest: Double
    public let lateFee: Double
}

public struct WeeklyMovement: Decodable, Equatable {
    public let day: String
    public let nuevos: Int
    public let cerrados: Int
}

public struct CollectionPriority: Decodable, Equatable, Identifiable {
    public var id: String { loanId }
    public let loanId: String
    public let loanNumber: Int
    public let clientId: Int
    public let clientName: String
    public let phone: String?
    public let balance: Double
    public let overdueAmount: Double
    public let daysOverdue: Int
    public let overdueInstallments: Int
    public let lastContactAt: String?
    public let score: Int
    public let level: String
    public let reasons: [String]
    public let suggestedAction: String
}
