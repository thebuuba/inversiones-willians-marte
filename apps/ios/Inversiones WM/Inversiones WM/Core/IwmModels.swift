import Foundation

private extension KeyedDecodingContainer {
    func decodeFlexibleDouble(forKey key: Key, default defaultValue: Double = 0) -> Double {
        if let value = try? decode(Double.self, forKey: key) { return value }
        if let value = try? decode(Int.self, forKey: key) { return Double(value) }
        if let raw = try? decode(String.self, forKey: key), let parsed = Double(raw.trimmingCharacters(in: .whitespaces)) {
            return parsed
        }
        return defaultValue
    }

    func decodeFlexibleDoubleIfPresent(forKey key: Key) -> Double? {
        if let value = try? decodeIfPresent(Double.self, forKey: key) { return value }
        if let value = try? decodeIfPresent(Int.self, forKey: key) { return Double(value) }
        if let raw = try? decodeIfPresent(String.self, forKey: key), let parsed = Double(raw.trimmingCharacters(in: .whitespaces)) {
            return parsed
        }
        return nil
    }
}

// MARK: - Roles & Auth

public enum IwmUserRole: String, Codable, Sendable {
    case admin = "ADMIN"
    case secretaria = "SECRETARIA"
    case secretario = "SECRETARIO"
    case collector = "COLLECTOR"

    public static func from(_ raw: String?) -> IwmUserRole? {
        guard let raw else { return nil }
        return IwmUserRole(rawValue: raw.trimmingCharacters(in: .whitespacesAndNewlines).uppercased())
    }

    public static func isCollector(_ raw: String?) -> Bool {
        from(raw) == .collector
    }

    public static func displayName(_ raw: String?) -> String {
        switch from(raw) {
        case .admin: "Administrador"
        case .secretaria: "Secretaria"
        case .secretario: "Secretario"
        case .collector: "Cobrador"
        case nil: raw ?? "Usuario"
        }
    }
}

public struct AuthUser: Codable, Equatable, Sendable {
    public let id: String
    public let name: String
    public let username: String?
    public let email: String?
    public let role: String
    public let permissions: [String: Bool]?
    public let commissionRate: Double?

    public var isAdmin: Bool { IwmUserRole.from(role) == .admin }
    public var isCollector: Bool { IwmUserRole.isCollector(role) }
    public var isOfficeStaff: Bool {
        let r = IwmUserRole.from(role)
        return r == .secretaria || r == .secretario
    }
    public var roleLabel: String { IwmUserRole.displayName(role) }
    public var firstName: String {
        name.trimmingCharacters(in: .whitespacesAndNewlines).split(separator: " ").first.map(String.init) ?? "Usuario"
    }

    public init(id: String, name: String, username: String? = nil, email: String? = nil, role: String, permissions: [String: Bool]? = nil, commissionRate: Double? = nil) {
        self.id = id
        self.name = name
        self.username = username
        self.email = email
        self.role = role
        self.permissions = permissions
        self.commissionRate = commissionRate
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(String.self, forKey: .id)) ?? ""
        name = (try? c.decode(String.self, forKey: .name)) ?? "Usuario"
        username = try? c.decodeIfPresent(String.self, forKey: .username)
        email = try? c.decodeIfPresent(String.self, forKey: .email)
        role = (try? c.decode(String.self, forKey: .role)) ?? "COLLECTOR"
        permissions = try? c.decodeIfPresent([String: Bool].self, forKey: .permissions)
        commissionRate = c.decodeFlexibleDoubleIfPresent(forKey: .commissionRate)
    }

    public func hasPermission(_ key: String) -> Bool {
        if isAdmin { return true }
        if let explicit = permissions?[key] { return explicit }
        return IwmPermissionCatalog.defaults(for: role)[key] ?? false
    }
}

public struct PermissionItemDef: Identifiable, Sendable {
    public var id: String { key }
    public let key: String
    public let label: String
    public let description: String
}

public struct PermissionModuleDef: Identifiable, Sendable {
    public let id: String
    public let label: String
    public let permissions: [PermissionItemDef]
}

public enum IwmPermissionCatalog {
    public static let editableRoles: [(code: String, label: String)] = [
        ("SECRETARIA", "Secretaria"),
        ("SECRETARIO", "Secretario"),
        ("COLLECTOR", "Cobrador"),
    ]

    public static let modules: [PermissionModuleDef] = [
        PermissionModuleDef(id: "scope", label: "Alcance", permissions: [
            PermissionItemDef(key: "scope.allPortfolios", label: "Todas las carteras", description: "Acceder a carteras fuera de las asignadas."),
        ]),
        PermissionModuleDef(id: "dashboard", label: "Inicio", permissions: [
            PermissionItemDef(key: "dashboard.view", label: "Ver inicio", description: "Consultar el panel de inicio."),
            PermissionItemDef(key: "dashboard.viewInvestorsWidget", label: "Ver indicadores de inversionistas", description: "Consultar el resumen de inversionistas en inicio."),
        ]),
        PermissionModuleDef(id: "clients", label: "Clientes", permissions: [
            PermissionItemDef(key: "clients.view", label: "Ver clientes", description: "Consultar expedientes de clientes."),
            PermissionItemDef(key: "clients.create", label: "Crear clientes", description: "Registrar nuevos clientes."),
            PermissionItemDef(key: "clients.edit", label: "Modificar clientes", description: "Actualizar datos de clientes."),
            PermissionItemDef(key: "clients.delete", label: "Eliminar clientes", description: "Eliminar expedientes de clientes."),
            PermissionItemDef(key: "clients.revealCardPin", label: "Revelar PIN de tarjeta", description: "Consultar el PIN protegido de una tarjeta."),
        ]),
        PermissionModuleDef(id: "loans", label: "Préstamos", permissions: [
            PermissionItemDef(key: "loans.view", label: "Ver préstamos", description: "Consultar préstamos y detalles."),
            PermissionItemDef(key: "loans.create", label: "Crear préstamos", description: "Registrar nuevos préstamos."),
            PermissionItemDef(key: "loans.edit", label: "Modificar préstamos", description: "Actualizar datos de préstamos."),
            PermissionItemDef(key: "loans.editConditions", label: "Editar condiciones", description: "Cambiar condiciones financieras."),
            PermissionItemDef(key: "loans.addCapital", label: "Agregar capital", description: "Ampliar el capital de un préstamo."),
            PermissionItemDef(key: "loans.overrideCreditLimit", label: "Exceder límite", description: "Autorizar sobre el límite de crédito."),
            PermissionItemDef(key: "loans.writeOff", label: "Castigar incobrables", description: "Registrar préstamo incobrable."),
            PermissionItemDef(key: "loans.delete", label: "Eliminar préstamos", description: "Eliminar registros de préstamos."),
        ]),
        PermissionModuleDef(id: "payments", label: "Pagos", permissions: [
            PermissionItemDef(key: "payments.view", label: "Ver pagos", description: "Consultar pagos registrados."),
            PermissionItemDef(key: "payments.create", label: "Crear pagos", description: "Registrar cobros de préstamos."),
            PermissionItemDef(key: "payments.edit", label: "Modificar pagos", description: "Corregir datos de pagos."),
            PermissionItemDef(key: "payments.waiveLateFees", label: "Exonerar moras", description: "Autorizar exoneraciones de mora."),
            PermissionItemDef(key: "payments.void", label: "Anular pagos", description: "Revertir pagos registrados."),
        ]),
        PermissionModuleDef(id: "collections", label: "Cobranza", permissions: [
            PermissionItemDef(key: "collections.view", label: "Ver cobranza", description: "Consultar seguimiento de cobranza."),
            PermissionItemDef(key: "collections.manage", label: "Gestionar cobranza", description: "Crear y modificar gestiones."),
            PermissionItemDef(key: "collections.deleteTasks", label: "Eliminar tareas", description: "Eliminar tareas de cobranza."),
        ]),
        PermissionModuleDef(id: "requests", label: "Solicitudes", permissions: [
            PermissionItemDef(key: "requests.view", label: "Ver solicitudes", description: "Consultar solicitudes registradas."),
            PermissionItemDef(key: "requests.create", label: "Crear solicitudes", description: "Registrar nuevas solicitudes."),
            PermissionItemDef(key: "requests.approve", label: "Aprobar solicitudes", description: "Aprobar o rechazar solicitudes."),
        ]),
        PermissionModuleDef(id: "payroll", label: "Nómina", permissions: [
            PermissionItemDef(key: "payroll.view", label: "Ver nómina", description: "Consultar la nómina mensual."),
            PermissionItemDef(key: "payroll.operate", label: "Operar nómina", description: "Cobrar nómina y entregar sobrantes."),
        ]),
        PermissionModuleDef(id: "cash", label: "Caja", permissions: [
            PermissionItemDef(key: "cash.view", label: "Ver caja", description: "Consultar saldos y movimientos."),
            PermissionItemDef(key: "cash.createMovement", label: "Crear/editar movimientos", description: "Registrar y editar movimientos de caja."),
            PermissionItemDef(key: "cash.closeSession", label: "Cerrar caja y arqueo", description: "Realizar el cuadre de caja."),
            PermissionItemDef(key: "cash.manageAccounts", label: "Gestionar cuentas", description: "Administrar cuentas de caja."),
            PermissionItemDef(key: "cash.deleteMovement", label: "Eliminar movimientos", description: "Eliminar o excluir movimientos."),
        ]),
        PermissionModuleDef(id: "portfolios", label: "Carteras", permissions: [
            PermissionItemDef(key: "portfolios.view", label: "Ver carteras", description: "Consultar carteras."),
            PermissionItemDef(key: "portfolios.manage", label: "Gestionar carteras", description: "Crear y modificar carteras."),
            PermissionItemDef(key: "portfolios.delete", label: "Eliminar carteras", description: "Eliminar carteras."),
        ]),
        PermissionModuleDef(id: "investors", label: "Inversionistas", permissions: [
            PermissionItemDef(key: "investors.view", label: "Ver inversionistas", description: "Consultar inversionistas."),
            PermissionItemDef(key: "investors.manage", label: "Gestionar inversionistas", description: "Registrar y modificar inversionistas."),
            PermissionItemDef(key: "investors.payInterest", label: "Pagar intereses", description: "Registrar pagos a inversionistas."),
            PermissionItemDef(key: "investors.delete", label: "Eliminar inversionistas", description: "Eliminar registros."),
        ]),
        PermissionModuleDef(id: "documents", label: "Documentos", permissions: [
            PermissionItemDef(key: "documents.view", label: "Ver documentos", description: "Consultar documentos."),
            PermissionItemDef(key: "documents.upload", label: "Subir documentos", description: "Adjuntar documentos a expedientes."),
            PermissionItemDef(key: "documents.delete", label: "Eliminar documentos", description: "Eliminar documentos."),
        ]),
        PermissionModuleDef(id: "reports", label: "Reportes", permissions: [
            PermissionItemDef(key: "reports.viewOperational", label: "Reportes operativos", description: "Consultar reportes operativos."),
            PermissionItemDef(key: "reports.viewFinancial", label: "Reportes financieros", description: "Consultar utilidades y reportes financieros."),
            PermissionItemDef(key: "reports.export", label: "Exportar reportes", description: "Descargar reportes."),
        ]),
        PermissionModuleDef(id: "audit", label: "Auditoría", permissions: [
            PermissionItemDef(key: "audit.view", label: "Ver auditoría", description: "Consultar historial de cambios."),
        ]),
        PermissionModuleDef(id: "administration", label: "Administración", permissions: [
            PermissionItemDef(key: "users.manage", label: "Gestionar usuarios y roles", description: "Administrar usuarios, roles y permisos."),
            PermissionItemDef(key: "settings.manage", label: "Gestionar configuración", description: "Modificar configuración del sistema."),
            PermissionItemDef(key: "backup.manage", label: "Gestionar respaldos", description: "Administrar respaldos."),
        ]),
    ]

    public static var allKeys: [String] { modules.flatMap { $0.permissions.map(\.key) } }

    public static func defaults(for role: String) -> [String: Bool] {
        let normalized = IwmUserRole.from(role) ?? .collector
        let enabled: Set<String>
        switch normalized {
        case .admin:
            enabled = Set(allKeys)
        case .secretaria, .secretario:
            enabled = [
                "scope.allPortfolios", "dashboard.view",
                "clients.view", "clients.create", "clients.edit",
                "loans.view", "loans.create", "loans.edit",
                "payments.view", "payments.create", "payments.edit",
                "collections.view", "collections.manage", "requests.view", "requests.create",
                "payroll.view", "payroll.operate", "cash.view", "cash.createMovement",
                "portfolios.view", "documents.view", "documents.upload",
                "reports.viewOperational", "reports.export",
            ]
        case .collector:
            enabled = [
                "dashboard.view", "clients.view", "clients.create", "loans.view",
                "payments.view", "payments.create", "collections.view", "collections.manage",
                "requests.view", "requests.create", "portfolios.view",
                "documents.view", "documents.upload", "reports.viewOperational",
            ]
        }
        return Dictionary(uniqueKeysWithValues: allKeys.map { ($0, enabled.contains($0)) })
    }
}

public struct LoginResponse: Codable, Equatable, Sendable {
    public let accessToken: String
    public let refreshToken: String?
    public let user: AuthUser
}

// MARK: - Dashboard / Home

public struct DashboardData: Codable, Sendable {
    public let activeLoans: Int
    public let totalClients: Int
    public let collectionsToday: Double
    public let portfolioBalance: Double
    public let totalContracted: Double
    public let overdueLoans: Int

    public init(activeLoans: Int = 0, totalClients: Int = 0, collectionsToday: Double = 0, portfolioBalance: Double = 0, totalContracted: Double = 0, overdueLoans: Int = 0) {
        self.activeLoans = activeLoans
        self.totalClients = totalClients
        self.collectionsToday = collectionsToday
        self.portfolioBalance = portfolioBalance
        self.totalContracted = totalContracted
        self.overdueLoans = overdueLoans
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        activeLoans = (try? c.decode(Int.self, forKey: .activeLoans)) ?? 0
        totalClients = (try? c.decode(Int.self, forKey: .totalClients)) ?? 0
        collectionsToday = (try? c.decode(Double.self, forKey: .collectionsToday)) ?? 0
        portfolioBalance = (try? c.decode(Double.self, forKey: .portfolioBalance)) ?? 0
        totalContracted = (try? c.decode(Double.self, forKey: .totalContracted)) ?? 0
        overdueLoans = (try? c.decode(Int.self, forKey: .overdueLoans)) ?? 0
    }
}

public struct UpcomingPayment: Codable, Identifiable, Sendable {
    public let id: String
    public let loanId: String
    public let phone: String?
    public let clientName: String
    public let dueDate: String
    public let amount: Double
    public let status: String
}

public struct CollectionPriority: Codable, Identifiable, Sendable {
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
    public let level: String
    public let suggestedAction: String

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        loanId = (try? c.decode(String.self, forKey: .loanId)) ?? UUID().uuidString
        loanNumber = (try? c.decode(Int.self, forKey: .loanNumber)) ?? 0
        clientId = (try? c.decode(Int.self, forKey: .clientId)) ?? 0
        clientName = (try? c.decode(String.self, forKey: .clientName)) ?? "Cliente"
        phone = try? c.decodeIfPresent(String.self, forKey: .phone)
        balance = (try? c.decode(Double.self, forKey: .balance)) ?? 0
        overdueAmount = (try? c.decode(Double.self, forKey: .overdueAmount)) ?? 0
        daysOverdue = (try? c.decode(Int.self, forKey: .daysOverdue)) ?? 0
        overdueInstallments = (try? c.decode(Int.self, forKey: .overdueInstallments)) ?? 0
        level = (try? c.decode(String.self, forKey: .level)) ?? "MEDIUM"
        suggestedAction = (try? c.decode(String.self, forKey: .suggestedAction)) ?? ""
    }
}

public struct DashboardOverview: Codable, Sendable {
    public let dashboard: DashboardData
    public let upcomingPayments: [UpcomingPayment]
    public let collectionPriorities: [CollectionPriority]

    public init(dashboard: DashboardData = DashboardData(), upcomingPayments: [UpcomingPayment] = [], collectionPriorities: [CollectionPriority] = []) {
        self.dashboard = dashboard
        self.upcomingPayments = upcomingPayments
        self.collectionPriorities = collectionPriorities
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        dashboard = (try? c.decode(DashboardData.self, forKey: .dashboard)) ?? DashboardData()
        upcomingPayments = (try? c.decode([UpcomingPayment].self, forKey: .upcomingPayments)) ?? []
        collectionPriorities = (try? c.decode([CollectionPriority].self, forKey: .collectionPriorities)) ?? []
    }
}

public struct DashboardHomeInvestorSummary: Codable, Sendable {
    public let activeCount: Int
    public let pendingCount: Int
    public let totalCapital: Double
    public let monthlyObligation: Double
    public let pendingAmount: Double

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        activeCount = (try? c.decode(Int.self, forKey: .activeCount)) ?? 0
        pendingCount = (try? c.decode(Int.self, forKey: .pendingCount)) ?? 0
        totalCapital = (try? c.decode(Double.self, forKey: .totalCapital)) ?? 0
        monthlyObligation = (try? c.decode(Double.self, forKey: .monthlyObligation)) ?? 0
        pendingAmount = (try? c.decode(Double.self, forKey: .pendingAmount)) ?? 0
    }
}

public struct CollectionCountSummary: Codable, Sendable {
    public let overdueLoansCount: Int
    public let overdueInvestmentsCount: Int
    public let overdueTotalCount: Int

    public init(overdueLoansCount: Int = 0, overdueInvestmentsCount: Int = 0, overdueTotalCount: Int = 0) {
        self.overdueLoansCount = overdueLoansCount
        self.overdueInvestmentsCount = overdueInvestmentsCount
        self.overdueTotalCount = overdueTotalCount
    }
}

public struct DashboardHomeBundle: Codable, Sendable {
    public let date: String
    public let overview: DashboardOverview
    public let cash: CashLedgerDay?
    public let investorsSummary: DashboardHomeInvestorSummary?
    public let requestsCount: Int
    public let collectionCount: CollectionCountSummary

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        date = (try? c.decode(String.self, forKey: .date)) ?? IwmFormat.todayIso()
        overview = (try? c.decode(DashboardOverview.self, forKey: .overview)) ?? DashboardOverview()
        cash = try? c.decodeIfPresent(CashLedgerDay.self, forKey: .cash)
        investorsSummary = try? c.decodeIfPresent(DashboardHomeInvestorSummary.self, forKey: .investorsSummary)
        requestsCount = (try? c.decode(Int.self, forKey: .requestsCount)) ?? 0
        collectionCount = (try? c.decode(CollectionCountSummary.self, forKey: .collectionCount)) ?? CollectionCountSummary()
    }
}

// MARK: - Clients

public struct ClientCardSummary: Codable, Identifiable, Sendable {
    public let id: String
    public let bank: String
    public let last4: String
    public let hasPin: Bool
    public let active: Bool
    public let label: String?

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(String.self, forKey: .id)) ?? UUID().uuidString
        bank = (try? c.decode(String.self, forKey: .bank)) ?? ""
        last4 = (try? c.decode(String.self, forKey: .last4)) ?? ""
        hasPin = (try? c.decode(Bool.self, forKey: .hasPin)) ?? false
        active = (try? c.decode(Bool.self, forKey: .active)) ?? true
        label = try? c.decodeIfPresent(String.self, forKey: .label)
    }
}

public struct ClientListItem: Codable, Identifiable, Sendable {
    public let id: Int
    public let firstName: String
    public let lastName: String
    public let identification: String?
    public let phone: String?
    public let address: String?
    public let workplace: String?
    public let activeLoans: Int
    public let balance: Double
    public let loanStatus: String
    public let collectionStatus: String?
    public let daysOverdue: Int
    public let portfolioName: String?

    public var fullName: String { "\(firstName) \(lastName)".trimmingCharacters(in: .whitespaces) }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(Int.self, forKey: .id)) ?? 0
        firstName = (try? c.decode(String.self, forKey: .firstName)) ?? ""
        lastName = (try? c.decode(String.self, forKey: .lastName)) ?? ""
        identification = try? c.decodeIfPresent(String.self, forKey: .identification)
        phone = try? c.decodeIfPresent(String.self, forKey: .phone)
        address = try? c.decodeIfPresent(String.self, forKey: .address)
        workplace = try? c.decodeIfPresent(String.self, forKey: .workplace)
        activeLoans = (try? c.decode(Int.self, forKey: .activeLoans)) ?? 0
        balance = (try? c.decode(Double.self, forKey: .balance)) ?? 0
        loanStatus = (try? c.decode(String.self, forKey: .loanStatus)) ?? "NO_LOANS"
        collectionStatus = try? c.decodeIfPresent(String.self, forKey: .collectionStatus)
        daysOverdue = (try? c.decode(Int.self, forKey: .daysOverdue)) ?? 0
        portfolioName = try? c.decodeIfPresent(String.self, forKey: .portfolioName)
    }
}

public struct PaginatedClients: Codable, Sendable {
    public let data: [ClientListItem]
    public let total: Int
}

public struct ClientLoanPortfolioRef: Codable, Sendable {
    public let id: String
    public let name: String
}

public struct ClientLoanSummary: Codable, Identifiable, Sendable {
    public let id: String
    public let loanNumber: Int
    public let principal: Double
    public let interestRate: Double
    public let interestType: String
    public let totalAmount: Double
    public let status: String
    public let balance: Double
    public let startDate: String
    public let portfolio: ClientLoanPortfolioRef?

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(String.self, forKey: .id)) ?? ""
        loanNumber = (try? c.decode(Int.self, forKey: .loanNumber)) ?? 0
        principal = (try? c.decode(Double.self, forKey: .principal)) ?? 0
        interestRate = (try? c.decode(Double.self, forKey: .interestRate)) ?? 0
        interestType = (try? c.decode(String.self, forKey: .interestType)) ?? "FIXED"
        totalAmount = (try? c.decode(Double.self, forKey: .totalAmount)) ?? 0
        status = (try? c.decode(String.self, forKey: .status)) ?? "ACTIVE"
        balance = (try? c.decode(Double.self, forKey: .balance)) ?? 0
        startDate = (try? c.decode(String.self, forKey: .startDate)) ?? ""
        portfolio = try? c.decodeIfPresent(ClientLoanPortfolioRef.self, forKey: .portfolio)
    }
}

public struct ClientDetail: Codable, Identifiable, Sendable {
    public let id: Int
    public let firstName: String
    public let lastName: String
    public let identification: String?
    public let phone: String?
    public let address: String?
    public let workplace: String?
    public let notes: String?
    public let cards: [ClientCardSummary]
    public let loans: [ClientLoanSummary]

    public var fullName: String { "\(firstName) \(lastName)".trimmingCharacters(in: .whitespaces) }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(Int.self, forKey: .id)) ?? 0
        firstName = (try? c.decode(String.self, forKey: .firstName)) ?? ""
        lastName = (try? c.decode(String.self, forKey: .lastName)) ?? ""
        identification = try? c.decodeIfPresent(String.self, forKey: .identification)
        phone = try? c.decodeIfPresent(String.self, forKey: .phone)
        address = try? c.decodeIfPresent(String.self, forKey: .address)
        workplace = try? c.decodeIfPresent(String.self, forKey: .workplace)
        notes = try? c.decodeIfPresent(String.self, forKey: .notes)
        cards = (try? c.decode([ClientCardSummary].self, forKey: .cards)) ?? []
        loans = (try? c.decode([ClientLoanSummary].self, forKey: .loans)) ?? []
    }
}

public struct ClientCreditMetrics: Codable, Sendable {
    public let totalLoans: Int
    public let activeLoans: Int
    public let paidLoans: Int
    public let overdueLoans: Int
    public let onTimeRatePct: Double?
    public let suggestedMaxAmount: Double?
}

public struct ClientPaymentBehavior: Codable, Sendable {
    public let summary: String
}

public struct ClientRiskAlert: Codable, Identifiable, Sendable {
    public var id: String { code + message }
    public let code: String
    public let severity: String
    public let message: String
}

public struct ClientIntelligenceReport: Codable, Sendable {
    public let score: Int
    public let grade: String
    public let trafficLight: String
    public let headline: String
    public let metrics: ClientCreditMetrics
    public let paymentBehavior: ClientPaymentBehavior
    public let riskAlerts: [ClientRiskAlert]
}

public struct RevealPinResponse: Codable, Sendable {
    public let pin: String
    public let expiresInSeconds: Int?
}

public struct DocumentItem: Codable, Identifiable, Sendable {
    public let id: String
    public let name: String
    public let category: String?
    public let createdAt: String
}

// MARK: - Loans & Payments

public struct LoanClientRef: Codable, Sendable {
    public let id: Int
    public let firstName: String
    public let lastName: String
    public let phone: String?
    public var fullName: String { "\(firstName) \(lastName)".trimmingCharacters(in: .whitespaces) }
}

public struct LoanProductRef: Codable, Sendable {
    public let id: String
    public let name: String
}

public struct LoanListItem: Codable, Identifiable, Sendable {
    public let id: String
    public let loanNumber: Int
    public let clientId: Int
    public let principal: Double
    public let interestRate: Double
    public let interestType: String
    public let paymentFreq: String
    public let status: String
    public let collectionStatus: String
    public let balance: Double
    public let paidInstallments: Int
    public let totalInstallments: Int
    public let nextPaymentDate: String?
    public let client: LoanClientRef
    public let product: LoanProductRef?

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(String.self, forKey: .id)) ?? ""
        loanNumber = (try? c.decode(Int.self, forKey: .loanNumber)) ?? 0
        clientId = (try? c.decode(Int.self, forKey: .clientId)) ?? 0
        principal = (try? c.decode(Double.self, forKey: .principal)) ?? 0
        interestRate = (try? c.decode(Double.self, forKey: .interestRate)) ?? 0
        interestType = (try? c.decode(String.self, forKey: .interestType)) ?? "FIXED"
        paymentFreq = (try? c.decode(String.self, forKey: .paymentFreq)) ?? "MONTHLY"
        status = (try? c.decode(String.self, forKey: .status)) ?? "ACTIVE"
        collectionStatus = (try? c.decode(String.self, forKey: .collectionStatus)) ?? "CURRENT"
        balance = (try? c.decode(Double.self, forKey: .balance)) ?? 0
        paidInstallments = (try? c.decode(Int.self, forKey: .paidInstallments)) ?? 0
        totalInstallments = (try? c.decode(Int.self, forKey: .totalInstallments)) ?? 0
        nextPaymentDate = try? c.decodeIfPresent(String.self, forKey: .nextPaymentDate)
        client = (try? c.decode(LoanClientRef.self, forKey: .client)) ?? LoanClientRef(id: 0, firstName: "Cliente", lastName: "", phone: nil)
        product = try? c.decodeIfPresent(LoanProductRef.self, forKey: .product)
    }
}

public struct PaginatedLoans: Codable, Sendable {
    public let data: [LoanListItem]
    public let total: Int
    public let totalPrincipal: Double?
}

public struct LoanScheduleItem: Codable, Identifiable, Sendable {
    public let id: String
    public let dueDate: String
    public let amount: Double
    public let paidAmount: Double?
    public let status: String
}

public struct LoanPaymentItem: Codable, Identifiable, Sendable {
    public let id: String
    public let amount: Double
    public let paymentDate: String
    public let paymentMethod: String?
    public let reference: String?
    public let notes: String?
}

public struct LoanDetail: Codable, Identifiable, Sendable {
    public let id: String
    public let loanNumber: Int
    public let clientId: Int
    public let principal: Double
    public let interestRate: Double
    public let interestType: String
    public let totalAmount: Double
    public let paymentFreq: String
    public let term: Int
    public let startDate: String
    public let status: String
    public let collectionStatus: String
    public let balance: Double
    public let notes: String?
    public let paidInstallments: Int
    public let totalInstallments: Int
    public let paymentProgress: Double
    public let nextPaymentDate: String?
    public let client: LoanClientRef
    public let schedule: [LoanScheduleItem]
    public let payments: [LoanPaymentItem]

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(String.self, forKey: .id)) ?? ""
        loanNumber = (try? c.decode(Int.self, forKey: .loanNumber)) ?? 0
        clientId = (try? c.decode(Int.self, forKey: .clientId)) ?? 0
        principal = (try? c.decode(Double.self, forKey: .principal)) ?? 0
        interestRate = (try? c.decode(Double.self, forKey: .interestRate)) ?? 0
        interestType = (try? c.decode(String.self, forKey: .interestType)) ?? "FIXED"
        totalAmount = (try? c.decode(Double.self, forKey: .totalAmount)) ?? 0
        paymentFreq = (try? c.decode(String.self, forKey: .paymentFreq)) ?? "MONTHLY"
        term = (try? c.decode(Int.self, forKey: .term)) ?? 1
        startDate = (try? c.decode(String.self, forKey: .startDate)) ?? ""
        status = (try? c.decode(String.self, forKey: .status)) ?? "ACTIVE"
        collectionStatus = (try? c.decode(String.self, forKey: .collectionStatus)) ?? "CURRENT"
        balance = (try? c.decode(Double.self, forKey: .balance)) ?? 0
        notes = try? c.decodeIfPresent(String.self, forKey: .notes)
        paidInstallments = (try? c.decode(Int.self, forKey: .paidInstallments)) ?? 0
        totalInstallments = (try? c.decode(Int.self, forKey: .totalInstallments)) ?? 0
        paymentProgress = (try? c.decode(Double.self, forKey: .paymentProgress)) ?? 0
        nextPaymentDate = try? c.decodeIfPresent(String.self, forKey: .nextPaymentDate)
        client = (try? c.decode(LoanClientRef.self, forKey: .client)) ?? LoanClientRef(id: 0, firstName: "Cliente", lastName: "", phone: nil)
        schedule = (try? c.decode([LoanScheduleItem].self, forKey: .schedule)) ?? []
        payments = (try? c.decode([LoanPaymentItem].self, forKey: .payments)) ?? []
    }
}

public struct LoanProductItem: Codable, Identifiable, Sendable {
    public let id: String
    public let name: String
    public let interestType: String
    public let interestRate: Double
    public let paymentFrequency: String
    public let defaultTerm: Int?
}

public struct CreateLoanBody: Encodable, Sendable {
    public let clientId: Int
    public let productId: String
    public let principal: Double
    public let interestRate: Double
    public let term: Int
    public let startDate: String
    public let firstPaymentDate: String?
    public let portfolioId: String?
    public let amortizationType: String
    public let paymentFrequency: String
    public let customPayment: Double?
    public let lateFeeEnabled: Bool
    public let closingFeeAmount: Double?
    public let skipNonWorkingDays: Bool?
    public let notes: String?

    public init(
        clientId: Int,
        productId: String,
        principal: Double,
        interestRate: Double,
        term: Int,
        startDate: String,
        firstPaymentDate: String? = nil,
        portfolioId: String? = nil,
        amortizationType: String,
        paymentFrequency: String,
        customPayment: Double? = nil,
        lateFeeEnabled: Bool = true,
        closingFeeAmount: Double? = nil,
        skipNonWorkingDays: Bool? = nil,
        notes: String? = nil
    ) {
        self.clientId = clientId
        self.productId = productId
        self.principal = principal
        self.interestRate = interestRate
        self.term = term
        self.startDate = startDate
        self.firstPaymentDate = firstPaymentDate
        self.portfolioId = portfolioId
        self.amortizationType = amortizationType
        self.paymentFrequency = paymentFrequency
        self.customPayment = customPayment
        self.lateFeeEnabled = lateFeeEnabled
        self.closingFeeAmount = closingFeeAmount
        self.skipNonWorkingDays = skipNonWorkingDays
        self.notes = notes
    }
}

public struct CreatePaymentBody: Encodable, Sendable {
    public let loanId: String
    public let clientId: Int
    public let amount: Double
    public let paymentDate: String
    public let paymentMethod: String
    public let reference: String?
    public let notes: String?
    public let applicationMode: String
    public let affectsBalance: Bool
}

// MARK: - Payroll (Nómina)

public struct PayrollRunSummary: Codable, Identifiable, Sendable {
    public let id: String
    public let title: String
    public let periodMonth: String?
    public let status: String

    public init(id: String = "", title: String = "Nómina", periodMonth: String? = nil, status: String = "OPEN") {
        self.id = id
        self.title = title
        self.periodMonth = periodMonth
        self.status = status
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(String.self, forKey: .id)) ?? ""
        title = (try? c.decode(String.self, forKey: .title)) ?? "Nómina"
        periodMonth = try? c.decodeIfPresent(String.self, forKey: .periodMonth)
        status = (try? c.decode(String.self, forKey: .status)) ?? "OPEN"
    }
}

public struct PayrollQueueLoan: Codable, Identifiable, Sendable {
    public let id: String
    public let loanNumber: Int
    public let balance: Double
    public let nextInstallmentAmount: Double
    public let overdueAmount: Double
    public let status: String
    public let interestType: String
    public let paymentFreq: String
    public let portfolioName: String?
    public let coveredInRun: Bool
    public let paidInRun: Double

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(String.self, forKey: .id)) ?? UUID().uuidString
        loanNumber = (try? c.decode(Int.self, forKey: .loanNumber)) ?? 0
        balance = c.decodeFlexibleDouble(forKey: .balance)
        nextInstallmentAmount = c.decodeFlexibleDouble(forKey: .nextInstallmentAmount)
        overdueAmount = c.decodeFlexibleDouble(forKey: .overdueAmount)
        status = (try? c.decodeIfPresent(String.self, forKey: .status)) ?? "ACTIVE"
        interestType = (try? c.decodeIfPresent(String.self, forKey: .interestType)) ?? "FIXED"
        paymentFreq = (try? c.decodeIfPresent(String.self, forKey: .paymentFreq)) ?? "MONTHLY"
        portfolioName = try? c.decodeIfPresent(String.self, forKey: .portfolioName)
        coveredInRun = (try? c.decodeIfPresent(Bool.self, forKey: .coveredInRun)) ?? false
        paidInRun = c.decodeFlexibleDouble(forKey: .paidInRun)
    }
}

public struct PayrollEntryItem: Codable, Identifiable, Sendable {
    public let id: String
    public let runId: String
    public let clientId: Int
    public let clientName: String?
    public let runTitle: String?
    public let entryStatus: String
    public let withdrawnAmount: Double
    public let appliedTotal: Double
    public let changeAmount: Double
    public let changeStatus: String
    public let bankSnapshot: String?
    public let cardLast4Snapshot: String?

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(String.self, forKey: .id)) ?? UUID().uuidString
        runId = (try? c.decode(String.self, forKey: .runId)) ?? ""
        clientId = (try? c.decode(Int.self, forKey: .clientId)) ?? 0
        clientName = try? c.decodeIfPresent(String.self, forKey: .clientName)
        runTitle = try? c.decodeIfPresent(String.self, forKey: .runTitle)
        entryStatus = (try? c.decode(String.self, forKey: .entryStatus)) ?? "COLLECTED"
        withdrawnAmount = c.decodeFlexibleDouble(forKey: .withdrawnAmount)
        appliedTotal = c.decodeFlexibleDouble(forKey: .appliedTotal)
        changeAmount = c.decodeFlexibleDouble(forKey: .changeAmount)
        changeStatus = (try? c.decode(String.self, forKey: .changeStatus)) ?? "NONE"
        bankSnapshot = try? c.decodeIfPresent(String.self, forKey: .bankSnapshot)
        cardLast4Snapshot = try? c.decodeIfPresent(String.self, forKey: .cardLast4Snapshot)
    }
}

public struct PayrollVoucherDraft: Codable, Sendable {
    public let clientId: Int
    public let amount: Double
    public let scanCount: Int
    public let cardId: String?

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        clientId = (try? c.decode(Int.self, forKey: .clientId)) ?? 0
        amount = c.decodeFlexibleDouble(forKey: .amount)
        scanCount = (try? c.decode(Int.self, forKey: .scanCount)) ?? 1
        cardId = try? c.decodeIfPresent(String.self, forKey: .cardId)
    }
}

public struct PayrollQueueClient: Codable, Identifiable, Sendable {
    public var id: Int { clientId }
    public let clientId: Int
    public let firstName: String
    public let lastName: String
    public let phone: String?
    public let cards: [ClientCardSummary]
    public let activeLoans: [PayrollQueueLoan]
    public let entries: [PayrollEntryItem]
    public let expectedTotal: Double
    public let remainingToCollect: Double
    public let withdrawnInRun: Double
    public let appliedInRun: Double
    public let pendingChangeInRun: Double
    public let deliveredChangeInRun: Double
    public let rowStatus: String
    public let voucherDraft: PayrollVoucherDraft?

    public var fullName: String { "\(firstName) \(lastName)".trimmingCharacters(in: .whitespaces) }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        clientId = (try? c.decode(Int.self, forKey: .clientId)) ?? 0
        firstName = (try? c.decode(String.self, forKey: .firstName)) ?? ""
        lastName = (try? c.decode(String.self, forKey: .lastName)) ?? ""
        phone = try? c.decodeIfPresent(String.self, forKey: .phone)
        cards = (try? c.decode([ClientCardSummary].self, forKey: .cards)) ?? []
        activeLoans = (try? c.decode([PayrollQueueLoan].self, forKey: .activeLoans)) ?? []
        entries = (try? c.decode([PayrollEntryItem].self, forKey: .entries)) ?? []
        expectedTotal = c.decodeFlexibleDouble(forKey: .expectedTotal)
        remainingToCollect = c.decodeFlexibleDouble(forKey: .remainingToCollect)
        withdrawnInRun = c.decodeFlexibleDouble(forKey: .withdrawnInRun)
        appliedInRun = c.decodeFlexibleDouble(forKey: .appliedInRun)
        pendingChangeInRun = c.decodeFlexibleDouble(forKey: .pendingChangeInRun)
        deliveredChangeInRun = c.decodeFlexibleDouble(forKey: .deliveredChangeInRun)
        rowStatus = (try? c.decode(String.self, forKey: .rowStatus)) ?? "PENDING_COLLECTION"
        voucherDraft = try? c.decodeIfPresent(PayrollVoucherDraft.self, forKey: .voucherDraft)
    }
}

public struct PayrollSummary: Codable, Sendable {
    public let totalClients: Int
    public let processedClients: Int
    public let pendingClients: Int
    public let totalWithdrawn: Double
    public let totalApplied: Double
    public let pendingChangeCount: Int
    public let pendingChangeTotal: Double

    public init(totalClients: Int = 0, processedClients: Int = 0, pendingClients: Int = 0, totalWithdrawn: Double = 0, totalApplied: Double = 0, pendingChangeCount: Int = 0, pendingChangeTotal: Double = 0) {
        self.totalClients = totalClients
        self.processedClients = processedClients
        self.pendingClients = pendingClients
        self.totalWithdrawn = totalWithdrawn
        self.totalApplied = totalApplied
        self.pendingChangeCount = pendingChangeCount
        self.pendingChangeTotal = pendingChangeTotal
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        totalClients = (try? c.decode(Int.self, forKey: .totalClients)) ?? 0
        processedClients = (try? c.decode(Int.self, forKey: .processedClients)) ?? 0
        pendingClients = (try? c.decode(Int.self, forKey: .pendingClients)) ?? 0
        totalWithdrawn = c.decodeFlexibleDouble(forKey: .totalWithdrawn)
        totalApplied = c.decodeFlexibleDouble(forKey: .totalApplied)
        pendingChangeCount = (try? c.decode(Int.self, forKey: .pendingChangeCount)) ?? 0
        pendingChangeTotal = c.decodeFlexibleDouble(forKey: .pendingChangeTotal)
    }
}

public struct PayrollRunDetail: Codable, Sendable {
    public let run: PayrollRunSummary
    public let queue: [PayrollQueueClient]
    public let summary: PayrollSummary

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        run = (try? c.decode(PayrollRunSummary.self, forKey: .run)) ?? PayrollRunSummary()
        queue = (try? c.decode([PayrollQueueClient].self, forKey: .queue)) ?? []
        summary = (try? c.decode(PayrollSummary.self, forKey: .summary)) ?? PayrollSummary()
    }
}

public struct VoucherCaptureSession: Codable, Sendable {
    public let token: String
    public let runId: String
    public let runTitle: String?
    public let expiresAt: String?
    public let confirmedCount: Int
    public let hasGeminiApiKey: Bool
    public let status: String?

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        token = (try? c.decode(String.self, forKey: .token)) ?? ""
        runId = (try? c.decode(String.self, forKey: .runId)) ?? ""
        runTitle = try? c.decodeIfPresent(String.self, forKey: .runTitle)
        expiresAt = try? c.decodeIfPresent(String.self, forKey: .expiresAt)
        confirmedCount = (try? c.decode(Int.self, forKey: .confirmedCount)) ?? 0
        hasGeminiApiKey = (try? c.decode(Bool.self, forKey: .hasGeminiApiKey)) ?? true
        status = try? c.decodeIfPresent(String.self, forKey: .status)
    }
}

public struct VoucherExtracted: Codable, Sendable {
    public let bank: String?
    public let last4: String?
    public let withdrawnAmount: Double?
    public let availableBalance: Double?
    public let transactionDate: String?
    public let confidence: String?
    public let summary: String?

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        bank = try? c.decodeIfPresent(String.self, forKey: .bank)
        last4 = try? c.decodeIfPresent(String.self, forKey: .last4)
        withdrawnAmount = try? c.decodeIfPresent(Double.self, forKey: .withdrawnAmount)
        availableBalance = try? c.decodeIfPresent(Double.self, forKey: .availableBalance)
        transactionDate = try? c.decodeIfPresent(String.self, forKey: .transactionDate)
        confidence = try? c.decodeIfPresent(String.self, forKey: .confidence)
        summary = try? c.decodeIfPresent(String.self, forKey: .summary)
    }
}

public struct VoucherScanCandidate: Codable, Identifiable, Sendable {
    public var id: String { "\(clientId):\(cardId ?? "none")" }
    public let clientId: Int
    public let clientName: String
    public let cardId: String?
    public let bank: String?
    public let last4: String?
    public let expectedTotal: Double
    public let existingDraftAmount: Double
    public let existingScanCount: Int
    public let matchRank: String?

    public init(
        clientId: Int,
        clientName: String,
        cardId: String? = nil,
        bank: String? = nil,
        last4: String? = nil,
        expectedTotal: Double = 0,
        existingDraftAmount: Double = 0,
        existingScanCount: Int = 0,
        matchRank: String? = nil
    ) {
        self.clientId = clientId
        self.clientName = clientName
        self.cardId = cardId
        self.bank = bank
        self.last4 = last4
        self.expectedTotal = expectedTotal
        self.existingDraftAmount = existingDraftAmount
        self.existingScanCount = existingScanCount
        self.matchRank = matchRank
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        clientId = (try? c.decode(Int.self, forKey: .clientId)) ?? 0
        clientName = (try? c.decode(String.self, forKey: .clientName)) ?? "Cliente"
        cardId = try? c.decodeIfPresent(String.self, forKey: .cardId)
        bank = try? c.decodeIfPresent(String.self, forKey: .bank)
        last4 = try? c.decodeIfPresent(String.self, forKey: .last4)
        expectedTotal = c.decodeFlexibleDouble(forKey: .expectedTotal)
        existingDraftAmount = c.decodeFlexibleDouble(forKey: .existingDraftAmount)
        existingScanCount = (try? c.decode(Int.self, forKey: .existingScanCount)) ?? 0
        matchRank = try? c.decodeIfPresent(String.self, forKey: .matchRank)
    }
}

public enum VoucherAutoConfirmDecision: Sendable {
    case autoConfirm(candidate: VoucherScanCandidate, amount: Double)
    case needsReview(reason: String)
}

public func evaluateVoucherAutoConfirm(
    result: VoucherScanResult,
    confirmedClientIds: Set<Int>
) -> VoucherAutoConfirmDecision {
    guard let amount = result.extracted.withdrawnAmount, amount.isFinite, amount > 0 else {
        return .needsReview(reason: "Monto no detectado")
    }
    if (result.extracted.confidence ?? "").uppercased() != "HIGH" {
        return .needsReview(reason: "Confirmar monto")
    }
    if result.matchedCandidates.isEmpty {
        return .needsReview(reason: "Elegir cliente")
    }
    if result.matchedCandidates.count > 1 {
        return .needsReview(reason: "\(result.matchedCandidates.count) coincidencias")
    }
    let candidate = result.matchedCandidates[0]
    if let rank = candidate.matchRank, rank != "EXACT_BANK_AND_LAST4" {
        return .needsReview(reason: "Confirmar tarjeta")
    }
    if candidate.existingDraftAmount > 0 || confirmedClientIds.contains(candidate.clientId) {
        return .needsReview(reason: "Sumar o reemplazar")
    }
    return .autoConfirm(candidate: candidate, amount: amount)
}

public struct VoucherScanResult: Codable, Sendable {
    public let extracted: VoucherExtracted
    public let matchedCandidates: [VoucherScanCandidate]
    public let allRunClients: [VoucherScanCandidate]

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        extracted = try c.decode(VoucherExtracted.self, forKey: .extracted)
        matchedCandidates = (try? c.decode([VoucherScanCandidate].self, forKey: .matchedCandidates)) ?? []
        allRunClients = (try? c.decode([VoucherScanCandidate].self, forKey: .allRunClients)) ?? []
    }
}

// MARK: - Cash (Caja)

public struct CashTotals: Codable, Sendable {
    public let openingBalance: Double
    public let income: Double
    public let expense: Double
    public let balance: Double

    /// Real available cash balance matching Web: Apertura + Entradas - Salidas.
    public var availableBalance: Double { openingBalance + income - expense }

    public init(openingBalance: Double = 0, income: Double = 0, expense: Double = 0, balance: Double = 0) {
        self.openingBalance = openingBalance
        self.income = income
        self.expense = expense
        self.balance = balance
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        openingBalance = c.decodeFlexibleDouble(forKey: .openingBalance)
        income = c.decodeFlexibleDouble(forKey: .income)
        expense = c.decodeFlexibleDouble(forKey: .expense)
        balance = c.decodeFlexibleDouble(forKey: .balance)
    }
}

public struct UpdateCashMovementBody: Encodable, Sendable {
    public let type: String?
    public let person: String?
    public let amount: Double?
    public let category: String?
    public let paymentMethod: String?
    public let description: String?
    public let affectsBalance: Bool?

    public init(
        type: String? = nil,
        person: String? = nil,
        amount: Double? = nil,
        category: String? = nil,
        paymentMethod: String? = nil,
        description: String? = nil,
        affectsBalance: Bool? = nil
    ) {
        self.type = type
        self.person = person
        self.amount = amount
        self.category = category
        self.paymentMethod = paymentMethod
        self.description = description
        self.affectsBalance = affectsBalance
    }
}

public func isCashMovementEditable(_ sourceType: String) -> Bool {
    ["MANUAL", "PAYMENT", "INVESTOR_PAYMENT", "INVESTMENT_CAPITAL"].contains(
        sourceType.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
    )
}

public struct CashLedgerMovement: Codable, Identifiable, Sendable {
    public let id: String
    public let type: String
    public let person: String
    public let code: String
    public let description: String
    public let amount: Double
    public let movementDate: String
    public let category: String
    public let paymentMethod: String?
    public let affectsBalance: Bool
    public let sourceType: String

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(String.self, forKey: .id)) ?? UUID().uuidString
        type = (try? c.decode(String.self, forKey: .type)) ?? "IN"
        person = (try? c.decode(String.self, forKey: .person)) ?? ""
        code = (try? c.decodeIfPresent(String.self, forKey: .code)) ?? ""
        description = (try? c.decodeIfPresent(String.self, forKey: .description)) ?? ""
        amount = c.decodeFlexibleDouble(forKey: .amount)
        movementDate = (try? c.decodeIfPresent(String.self, forKey: .movementDate)) ?? IwmFormat.todayIso()
        category = (try? c.decodeIfPresent(String.self, forKey: .category)) ?? ""
        paymentMethod = try? c.decodeIfPresent(String.self, forKey: .paymentMethod)
        affectsBalance = (try? c.decodeIfPresent(Bool.self, forKey: .affectsBalance)) ?? true
        sourceType = (try? c.decodeIfPresent(String.self, forKey: .sourceType)) ?? "MANUAL"
    }
}

public struct CashLedgerDay: Codable, Sendable {
    public let date: String
    public let movements: [CashLedgerMovement]
    public let totals: CashTotals

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        date = (try? c.decodeIfPresent(String.self, forKey: .date)) ?? IwmFormat.todayIso()
        movements = (try? c.decode([CashLedgerMovement].self, forKey: .movements)) ?? []
        totals = (try? c.decode(CashTotals.self, forKey: .totals)) ?? CashTotals()
    }
}

// MARK: - Portfolios, Investors, Requests, Reports, Settings

public struct PortfolioCount: Codable, Sendable { public let loans: Int }
public struct PortfolioTotals: Codable, Sendable { public let principal: Double; public let balance: Double }

public struct PortfolioLoanItem: Codable, Identifiable, Sendable {
    public let id: String
    public let loanNumber: Int
    public let clientId: Int
    public let balance: Double
    public let status: String
    public let collectionStatus: String
    public let nextPaymentDate: String?
    public let amountToCollect: Double
    public let client: LoanClientRef
}

public struct PortfolioItem: Codable, Identifiable, Sendable {
    public let id: String
    public let name: String
    public let description: String?
    public let noLateFee: Bool?
    public let totals: PortfolioTotals?
    public let loans: [PortfolioLoanItem]?
    public let count: PortfolioCount?

    enum CodingKeys: String, CodingKey {
        case id, name, description, noLateFee, totals, loans
        case count = "_count"
    }
}

public struct InvestorInvestmentItem: Codable, Identifiable, Sendable {
    public let id: String
    public let code: String
    public let capital: Double
    public let rate: Double
    public let monthlyPayment: Double
    public let status: String
    public let pendingAmount: Double?
}

public struct InvestorItem: Codable, Identifiable, Sendable {
    public let id: String
    public let code: String
    public let name: String
    public let phone: String?
    public let cedula: String?
    public let identification: String?
    public let email: String?
    public let notes: String?
    public let status: String
    public let totalCapital: Double?
    public let totalMonthlyReturn: Double?
    public let activeInvestments: Int?
    public let investments: [InvestorInvestmentItem]?

    public var displayIdNumber: String? {
        if let c = cedula?.trimmingCharacters(in: .whitespacesAndNewlines), !c.isEmpty { return c }
        if let i = identification?.trimmingCharacters(in: .whitespacesAndNewlines), !i.isEmpty { return i }
        return nil
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(String.self, forKey: .id)) ?? UUID().uuidString
        code = (try? c.decodeIfPresent(String.self, forKey: .code)) ?? ""
        name = (try? c.decodeIfPresent(String.self, forKey: .name)) ?? "Inversionista"
        phone = try? c.decodeIfPresent(String.self, forKey: .phone)
        cedula = try? c.decodeIfPresent(String.self, forKey: .cedula)
        identification = try? c.decodeIfPresent(String.self, forKey: .identification)
        email = try? c.decodeIfPresent(String.self, forKey: .email)
        notes = try? c.decodeIfPresent(String.self, forKey: .notes)
        status = (try? c.decodeIfPresent(String.self, forKey: .status)) ?? "ACTIVE"
        totalCapital = c.decodeFlexibleDoubleIfPresent(forKey: .totalCapital)
        totalMonthlyReturn = c.decodeFlexibleDoubleIfPresent(forKey: .totalMonthlyReturn)
        activeInvestments = try? c.decodeIfPresent(Int.self, forKey: .activeInvestments)
        investments = try? c.decodeIfPresent([InvestorInvestmentItem].self, forKey: .investments)
    }
}

public struct LoanRequestPhotoRef: Codable, Identifiable, Sendable {
    public let id: String
    public let createdAt: String?
}

public struct LoanRequestCreatorRef: Codable, Sendable {
    public let name: String?
}

public struct LoanRequestItem: Codable, Identifiable, Sendable {
    public let id: String
    public let code: String?
    public let firstName: String?
    public let lastName: String?
    public let clientName: String?
    public let phone: String?
    public let identification: String?
    public let amount: Double
    public let status: String
    public let description: String?
    public let reference: String?
    public let notes: String?
    public let clientId: Int?
    public let client: LoanClientRef?
    public let createdBy: LoanRequestCreatorRef?
    public let photos: [LoanRequestPhotoRef]
    public let createdAt: String

    public var displayName: String {
        if let client {
            let n = client.fullName
            if !n.isEmpty { return n }
        }
        if let clientName, !clientName.isEmpty { return clientName }
        let combined = "\(firstName ?? "") \(lastName ?? "")".trimmingCharacters(in: .whitespaces)
        return combined.isEmpty ? "Solicitud" : combined
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(String.self, forKey: .id)) ?? UUID().uuidString
        code = try? c.decodeIfPresent(String.self, forKey: .code)
        firstName = try? c.decodeIfPresent(String.self, forKey: .firstName)
        lastName = try? c.decodeIfPresent(String.self, forKey: .lastName)
        clientName = try? c.decodeIfPresent(String.self, forKey: .clientName)
        phone = try? c.decodeIfPresent(String.self, forKey: .phone)
        identification = try? c.decodeIfPresent(String.self, forKey: .identification)
        amount = c.decodeFlexibleDouble(forKey: .amount)
        status = (try? c.decodeIfPresent(String.self, forKey: .status)) ?? "PENDING"
        description = try? c.decodeIfPresent(String.self, forKey: .description)
        reference = try? c.decodeIfPresent(String.self, forKey: .reference)
        notes = try? c.decodeIfPresent(String.self, forKey: .notes)
        clientId = try? c.decodeIfPresent(Int.self, forKey: .clientId)
        client = try? c.decodeIfPresent(LoanClientRef.self, forKey: .client)
        createdBy = try? c.decodeIfPresent(LoanRequestCreatorRef.self, forKey: .createdBy)
        photos = (try? c.decodeIfPresent([LoanRequestPhotoRef].self, forKey: .photos)) ?? []
        createdAt = (try? c.decodeIfPresent(String.self, forKey: .createdAt)) ?? ""
    }
}

public struct CreateRequestBody: Encodable, Sendable {
    public let firstName: String?
    public let lastName: String?
    public let identification: String?
    public let phone: String?
    public let amount: Double?
    public let description: String?
    public let reference: String?
    public let clientId: Int?

    public init(firstName: String? = nil, lastName: String? = nil, identification: String? = nil, phone: String? = nil, amount: Double? = nil, description: String? = nil, reference: String? = nil, clientId: Int? = nil) {
        self.firstName = firstName
        self.lastName = lastName
        self.identification = identification
        self.phone = phone
        self.amount = amount
        self.description = description
        self.reference = reference
        self.clientId = clientId
    }
}

public struct SystemSettings: Codable, Sendable {
    public let graceDays: Int
    public let earlyPayoffMinInterestDays: Int
    public let companyName: String
    public let companyTaxId: String?
    public let companyEmail: String?
    public let companyPhone: String?
    public let companyAddress: String?
    public let hasGeminiApiKey: Bool
    public let hasCardPinVault: Bool

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        graceDays = (try? c.decode(Int.self, forKey: .graceDays)) ?? 0
        earlyPayoffMinInterestDays = (try? c.decode(Int.self, forKey: .earlyPayoffMinInterestDays)) ?? 0
        companyName = (try? c.decode(String.self, forKey: .companyName)) ?? "Inversiones Willians Marte"
        companyTaxId = try? c.decodeIfPresent(String.self, forKey: .companyTaxId)
        companyEmail = try? c.decodeIfPresent(String.self, forKey: .companyEmail)
        companyPhone = try? c.decodeIfPresent(String.self, forKey: .companyPhone)
        companyAddress = try? c.decodeIfPresent(String.self, forKey: .companyAddress)
        hasGeminiApiKey = (try? c.decode(Bool.self, forKey: .hasGeminiApiKey)) ?? false
        hasCardPinVault = (try? c.decode(Bool.self, forKey: .hasCardPinVault)) ?? false
    }
}

public struct UpdateSettingsBody: Encodable, Sendable {
    public let companyName: String?
    public let companyTaxId: String?
    public let companyEmail: String?
    public let companyPhone: String?
    public let companyAddress: String?
    public let graceDays: Int?
    public let earlyPayoffMinInterestDays: Int?

    public init(companyName: String? = nil, companyTaxId: String? = nil, companyEmail: String? = nil, companyPhone: String? = nil, companyAddress: String? = nil, graceDays: Int? = nil, earlyPayoffMinInterestDays: Int? = nil) {
        self.companyName = companyName
        self.companyTaxId = companyTaxId
        self.companyEmail = companyEmail
        self.companyPhone = companyPhone
        self.companyAddress = companyAddress
        self.graceDays = graceDays
        self.earlyPayoffMinInterestDays = earlyPayoffMinInterestDays
    }
}

public struct ManagedUserItem: Codable, Identifiable, Sendable {
    public let id: String
    public let name: String
    public let username: String
    public let email: String?
    public let role: String
    public let active: Bool
    public let permissions: [String: Bool]
    public let portfolioIds: [String]
    public let activePermissionsCount: Int
    public let totalPermissionsCount: Int

    public var roleLabel: String { IwmUserRole.displayName(role) }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(String.self, forKey: .id)) ?? UUID().uuidString
        name = (try? c.decode(String.self, forKey: .name)) ?? "Usuario"
        username = (try? c.decode(String.self, forKey: .username)) ?? ""
        email = try? c.decodeIfPresent(String.self, forKey: .email)
        role = (try? c.decode(String.self, forKey: .role)) ?? "COLLECTOR"
        active = (try? c.decode(Bool.self, forKey: .active)) ?? true
        permissions = (try? c.decode([String: Bool].self, forKey: .permissions)) ?? [:]
        portfolioIds = (try? c.decode([String].self, forKey: .portfolioIds)) ?? []
        activePermissionsCount = (try? c.decode(Int.self, forKey: .activePermissionsCount)) ?? 0
        totalPermissionsCount = (try? c.decode(Int.self, forKey: .totalPermissionsCount)) ?? 0
    }
}

public struct CreateUserBody: Encodable, Sendable {
    public let name: String
    public let username: String
    public let password: String
    public let role: String
    public let permissions: [String: Bool]?
    public let portfolioIds: [String]?

    public init(name: String, username: String, password: String, role: String, permissions: [String: Bool]? = nil, portfolioIds: [String]? = nil) {
        self.name = name
        self.username = username
        self.password = password
        self.role = role
        self.permissions = permissions
        self.portfolioIds = portfolioIds
    }
}

public struct UpdateUserBody: Encodable, Sendable {
    public let name: String?
    public let role: String?
    public let password: String?
    public let permissions: [String: Bool]?

    public init(name: String? = nil, role: String? = nil, password: String? = nil, permissions: [String: Bool]? = nil) {
        self.name = name
        self.role = role
        self.password = password
        self.permissions = permissions
    }
}

public struct RoleTemplatesResponse: Codable, Sendable {
    public let templates: [String: [String: Bool]]
    public let defaults: [String: [String: Bool]]

    public init(templates: [String: [String: Bool]] = [:], defaults: [String: [String: Bool]] = [:]) {
        self.templates = templates
        self.defaults = defaults
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        templates = (try? c.decode([String: [String: Bool]].self, forKey: .templates)) ?? [:]
        defaults = (try? c.decode([String: [String: Bool]].self, forKey: .defaults)) ?? [:]
    }
}

public struct DrMarketRates: Codable, Sendable {
    public let sourceLabel: String
    public let usdBuy: Double
    public let usdSell: Double
    public let tpmAnnual: Double
    public let activeBankRateAnnual: Double
    public let inflationAnnual: Double
}

public struct ProfitLossIncome: Codable, Sendable {
    public let interestCollected: Double
    public let lateFeesCollected: Double
    public let closingFeesCollected: Double
    public let otherCashIncome: Double
    public let totalIncome: Double

    public init(
        interestCollected: Double = 0,
        lateFeesCollected: Double = 0,
        closingFeesCollected: Double = 0,
        otherCashIncome: Double = 0,
        totalIncome: Double = 0
    ) {
        self.interestCollected = interestCollected
        self.lateFeesCollected = lateFeesCollected
        self.closingFeesCollected = closingFeesCollected
        self.otherCashIncome = otherCashIncome
        self.totalIncome = totalIncome
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        interestCollected = c.decodeFlexibleDouble(forKey: .interestCollected)
        lateFeesCollected = c.decodeFlexibleDouble(forKey: .lateFeesCollected)
        closingFeesCollected = c.decodeFlexibleDouble(forKey: .closingFeesCollected)
        otherCashIncome = c.decodeFlexibleDouble(forKey: .otherCashIncome)
        let computed = interestCollected + lateFeesCollected + closingFeesCollected + otherCashIncome
        totalIncome = c.decodeFlexibleDouble(forKey: .totalIncome, default: computed)
    }
}

public struct OperatingExpenseCategory: Codable, Identifiable, Sendable {
    public var id: String { category }
    public let category: String
    public let amount: Double

    public init(category: String = "", amount: Double = 0) {
        self.category = category
        self.amount = amount
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        category = (try? c.decodeIfPresent(String.self, forKey: .category)) ?? "General"
        amount = c.decodeFlexibleDouble(forKey: .amount)
    }
}

public struct ProfitLossExpenses: Codable, Sendable {
    public let investorInterestPaid: Double
    public let operatingExpensesTotal: Double
    public let operatingByCategory: [OperatingExpenseCategory]
    public let totalExpenses: Double

    public init(
        investorInterestPaid: Double = 0,
        operatingExpensesTotal: Double = 0,
        operatingByCategory: [OperatingExpenseCategory] = [],
        totalExpenses: Double = 0
    ) {
        self.investorInterestPaid = investorInterestPaid
        self.operatingExpensesTotal = operatingExpensesTotal
        self.operatingByCategory = operatingByCategory
        self.totalExpenses = totalExpenses
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        investorInterestPaid = c.decodeFlexibleDouble(forKey: .investorInterestPaid)
        operatingExpensesTotal = c.decodeFlexibleDouble(forKey: .operatingExpensesTotal)
        operatingByCategory = (try? c.decodeIfPresent([OperatingExpenseCategory].self, forKey: .operatingByCategory)) ?? []
        let computed = investorInterestPaid + operatingExpensesTotal
        totalExpenses = c.decodeFlexibleDouble(forKey: .totalExpenses, default: computed)
    }
}

public struct ProfitLossReport: Codable, Sendable {
    public let from: String
    public let to: String
    public let income: ProfitLossIncome
    public let expenses: ProfitLossExpenses
    public let netProfit: Double
    public let netMarginPct: Double

    public var totalIncome: Double { income.totalIncome }
    public var interestIncome: Double { income.interestCollected }
    public var lateFeeIncome: Double { income.lateFeesCollected }
    public var closingFeeIncome: Double { income.closingFeesCollected }
    public var otherCashIncome: Double { income.otherCashIncome }
    public var investorExpenses: Double { expenses.investorInterestPaid }
    public var operatingExpenses: Double { expenses.operatingExpensesTotal }
    public var totalExpenses: Double { expenses.totalExpenses }

    private enum CodingKeys: String, CodingKey {
        case from, to, income, expenses, netProfit, netMarginPct
        case totalIncome, interestIncome, lateFeeIncome, investorExpenses, operatingExpenses
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        from = (try? c.decodeIfPresent(String.self, forKey: .from)) ?? ""
        to = (try? c.decodeIfPresent(String.self, forKey: .to)) ?? ""

        if let nestedIncome = try? c.decode(ProfitLossIncome.self, forKey: .income) {
            income = nestedIncome
        } else {
            let interest = c.decodeFlexibleDouble(forKey: .interestIncome)
            let late = c.decodeFlexibleDouble(forKey: .lateFeeIncome)
            let total = c.decodeFlexibleDouble(forKey: .totalIncome, default: interest + late)
            income = ProfitLossIncome(interestCollected: interest, lateFeesCollected: late, totalIncome: total)
        }

        if let nestedExpenses = try? c.decode(ProfitLossExpenses.self, forKey: .expenses) {
            expenses = nestedExpenses
        } else {
            let inv = c.decodeFlexibleDouble(forKey: .investorExpenses)
            let ops = c.decodeFlexibleDouble(forKey: .operatingExpenses)
            expenses = ProfitLossExpenses(investorInterestPaid: inv, operatingExpensesTotal: ops, totalExpenses: inv + ops)
        }

        let computedNet = income.totalIncome - expenses.totalExpenses
        netProfit = c.decodeFlexibleDouble(forKey: .netProfit, default: computedNet)
        let computedMargin = income.totalIncome > 0 ? (netProfit / income.totalIncome) * 100 : 0
        netMarginPct = c.decodeFlexibleDouble(forKey: .netMarginPct, default: computedMargin)
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(from, forKey: .from)
        try c.encode(to, forKey: .to)
        try c.encode(income, forKey: .income)
        try c.encode(expenses, forKey: .expenses)
        try c.encode(netProfit, forKey: .netProfit)
        try c.encode(netMarginPct, forKey: .netMarginPct)
    }
}

public struct PortfolioStatusItem: Codable, Identifiable, Sendable {
    public var id: String { status }
    public let status: String
    public let count: Int
    public let balance: Double
    public let principal: Double

    public init(status: String = "CURRENT", count: Int = 0, balance: Double = 0, principal: Double = 0) {
        self.status = status
        self.count = count
        self.balance = balance
        self.principal = principal
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        status = (try? c.decodeIfPresent(String.self, forKey: .status)) ?? "CURRENT"
        count = (try? c.decodeIfPresent(Int.self, forKey: .count)) ?? 0
        balance = c.decodeFlexibleDouble(forKey: .balance)
        principal = c.decodeFlexibleDouble(forKey: .principal)
    }
}

public struct MonthlyCollectionPoint: Codable, Identifiable, Sendable {
    public var id: String { month }
    public let month: String
    public let collected: Double
    public let expected: Double

    public init(month: String = "", collected: Double = 0, expected: Double = 0) {
        self.month = month
        self.collected = collected
        self.expected = expected
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        month = (try? c.decodeIfPresent(String.self, forKey: .month)) ?? ""
        collected = c.decodeFlexibleDouble(forKey: .collected)
        expected = c.decodeFlexibleDouble(forKey: .expected)
    }
}

public struct ReportsOverview: Codable, Sendable {
    public let dashboard: DashboardData
    public let portfolio: [PortfolioStatusItem]
    public let monthlyCollections: [MonthlyCollectionPoint]
    public let upcomingPayments: [UpcomingPayment]
    public let collectionPriorities: [CollectionPriority]

    public init(
        dashboard: DashboardData = DashboardData(),
        portfolio: [PortfolioStatusItem] = [],
        monthlyCollections: [MonthlyCollectionPoint] = [],
        upcomingPayments: [UpcomingPayment] = [],
        collectionPriorities: [CollectionPriority] = []
    ) {
        self.dashboard = dashboard
        self.portfolio = portfolio
        self.monthlyCollections = monthlyCollections
        self.upcomingPayments = upcomingPayments
        self.collectionPriorities = collectionPriorities
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        dashboard = (try? c.decode(DashboardData.self, forKey: .dashboard)) ?? DashboardData()
        portfolio = (try? c.decodeIfPresent([PortfolioStatusItem].self, forKey: .portfolio)) ?? []
        monthlyCollections = (try? c.decodeIfPresent([MonthlyCollectionPoint].self, forKey: .monthlyCollections)) ?? []
        upcomingPayments = (try? c.decodeIfPresent([UpcomingPayment].self, forKey: .upcomingPayments)) ?? []
        collectionPriorities = (try? c.decodeIfPresent([CollectionPriority].self, forKey: .collectionPriorities)) ?? []
    }
}

public struct CashFlowProjectionDay: Codable, Identifiable, Sendable {
    public var id: String { date }
    public let date: String
    public let expectedInflow: Double
    public let expectedInvestorOutflow: Double
    public let net: Double

    public init(date: String = "", expectedInflow: Double = 0, expectedInvestorOutflow: Double = 0, net: Double = 0) {
        self.date = date
        self.expectedInflow = expectedInflow
        self.expectedInvestorOutflow = expectedInvestorOutflow
        self.net = net
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        date = (try? c.decodeIfPresent(String.self, forKey: .date)) ?? ""
        expectedInflow = c.decodeFlexibleDouble(forKey: .expectedInflow)
        expectedInvestorOutflow = c.decodeFlexibleDouble(forKey: .expectedInvestorOutflow)
        net = c.decodeFlexibleDouble(forKey: .net, default: expectedInflow - expectedInvestorOutflow)
    }
}

public struct CashFlowProjectionReport: Codable, Sendable {
    public let overdueBacklog: Double
    public let totalExpectedInflow: Double
    public let totalExpectedInvestorOutflow: Double
    public let netProjected: Double
    public let days: [CashFlowProjectionDay]

    public init(
        overdueBacklog: Double = 0,
        totalExpectedInflow: Double = 0,
        totalExpectedInvestorOutflow: Double = 0,
        netProjected: Double = 0,
        days: [CashFlowProjectionDay] = []
    ) {
        self.overdueBacklog = overdueBacklog
        self.totalExpectedInflow = totalExpectedInflow
        self.totalExpectedInvestorOutflow = totalExpectedInvestorOutflow
        self.netProjected = netProjected
        self.days = days
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        overdueBacklog = c.decodeFlexibleDouble(forKey: .overdueBacklog)
        totalExpectedInflow = c.decodeFlexibleDouble(forKey: .totalExpectedInflow)
        totalExpectedInvestorOutflow = c.decodeFlexibleDouble(forKey: .totalExpectedInvestorOutflow)
        let computedNet = totalExpectedInflow - totalExpectedInvestorOutflow
        netProjected = c.decodeFlexibleDouble(forKey: .netProjected, default: computedNet)
        days = (try? c.decodeIfPresent([CashFlowProjectionDay].self, forKey: .days)) ?? []
    }
}

// MARK: - Remote Office Print Bridge

public enum IwmPrintMode: String, CaseIterable, Codable, Identifiable, Sendable {
    case officePc = "OFFICE_PC"
    case bluetooth = "BLUETOOTH"
    case airprint = "AIRPRINT"

    public var id: String { rawValue }

    public var label: String {
        switch self {
        case .officePc: "PC de oficina"
        case .bluetooth: "Bluetooth"
        case .airprint: "AirPrint"
        }
    }

    public var subtitle: String {
        switch self {
        case .officePc: "Automático"
        case .bluetooth: "Térmica BLE"
        case .airprint: "Impresora iOS"
        }
    }

    public var symbol: String {
        switch self {
        case .officePc: "desktopcomputer"
        case .bluetooth: "dot.radiowaves.left.and.right"
        case .airprint: "printer"
        }
    }
}

public struct RemotePrintJobRequest: Encodable, Sendable {
    public let title: String
    public let kind: String
    public let html: String
    public let sourceDevice: String

    public init(title: String, kind: String = "RECEIPT_THERMAL", html: String, sourceDevice: String = "IOS") {
        self.title = title
        self.kind = kind
        self.html = html
        self.sourceDevice = sourceDevice
    }
}

public struct RemotePrintJobCreated: Codable, Sendable {
    public let id: String
    public let title: String
    public let kind: String
    public let sourceDevice: String
    public let status: String
    public let createdAt: String
    public let bridgeOnline: Bool
    public let activeBridgeName: String?
    public let activePrinterName: String?

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(String.self, forKey: .id)) ?? ""
        title = (try? c.decode(String.self, forKey: .title)) ?? ""
        kind = (try? c.decode(String.self, forKey: .kind)) ?? "RECEIPT_THERMAL"
        sourceDevice = (try? c.decode(String.self, forKey: .sourceDevice)) ?? "IOS"
        status = (try? c.decode(String.self, forKey: .status)) ?? "PENDING"
        createdAt = (try? c.decode(String.self, forKey: .createdAt)) ?? ""
        bridgeOnline = (try? c.decode(Bool.self, forKey: .bridgeOnline)) ?? false
        activeBridgeName = try? c.decodeIfPresent(String.self, forKey: .activeBridgeName)
        activePrinterName = try? c.decodeIfPresent(String.self, forKey: .activePrinterName)
    }
}

public struct RemotePrintBridgeInfo: Codable, Sendable {
    public let id: String
    public let name: String
    public let receiptPrinter: String?
    public let documentPrinter: String?
    public let lastSeenAt: String

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(String.self, forKey: .id)) ?? ""
        name = (try? c.decode(String.self, forKey: .name)) ?? "PC de oficina"
        receiptPrinter = try? c.decodeIfPresent(String.self, forKey: .receiptPrinter)
        documentPrinter = try? c.decodeIfPresent(String.self, forKey: .documentPrinter)
        lastSeenAt = (try? c.decode(String.self, forKey: .lastSeenAt)) ?? ""
    }
}

public struct RemotePrintJobStatus: Codable, Identifiable, Sendable {
    public let id: String
    public let title: String
    public let kind: String
    public let sourceDevice: String
    public let status: String
    public let printerName: String?
    public let errorMessage: String?
    public let createdAt: String
    public let printedAt: String?

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(String.self, forKey: .id)) ?? UUID().uuidString
        title = (try? c.decode(String.self, forKey: .title)) ?? ""
        kind = (try? c.decode(String.self, forKey: .kind)) ?? "RECEIPT_THERMAL"
        sourceDevice = (try? c.decode(String.self, forKey: .sourceDevice)) ?? "IOS"
        status = (try? c.decode(String.self, forKey: .status)) ?? "PENDING"
        printerName = try? c.decodeIfPresent(String.self, forKey: .printerName)
        errorMessage = try? c.decodeIfPresent(String.self, forKey: .errorMessage)
        createdAt = (try? c.decode(String.self, forKey: .createdAt)) ?? ""
        printedAt = try? c.decodeIfPresent(String.self, forKey: .printedAt)
    }
}

public struct RemotePrintBridgeStatus: Codable, Sendable {
    public let online: Bool
    public let activeBridge: RemotePrintBridgeInfo?
    public let pendingCount: Int
    public let recentJobs: [RemotePrintJobStatus]

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        online = (try? c.decode(Bool.self, forKey: .online)) ?? false
        activeBridge = try? c.decodeIfPresent(RemotePrintBridgeInfo.self, forKey: .activeBridge)
        pendingCount = (try? c.decode(Int.self, forKey: .pendingCount)) ?? 0
        recentJobs = (try? c.decode([RemotePrintJobStatus].self, forKey: .recentJobs)) ?? []
    }
}

// MARK: - Visit Routes (Mi Ruta)

public struct VisitRouteSummary: Codable, Equatable, Sendable {
    public let total: Int
    public let pending: Int
    public let collected: Int
    public let promised: Int
    public let notHome: Int
    public let skipped: Int
    public let completed: Int
    public let totalDue: Double

    public init(
        total: Int = 0,
        pending: Int = 0,
        collected: Int = 0,
        promised: Int = 0,
        notHome: Int = 0,
        skipped: Int = 0,
        completed: Int = 0,
        totalDue: Double = 0
    ) {
        self.total = total
        self.pending = pending
        self.collected = collected
        self.promised = promised
        self.notHome = notHome
        self.skipped = skipped
        self.completed = completed
        self.totalDue = totalDue
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        total = (try? c.decode(Int.self, forKey: .total)) ?? 0
        pending = (try? c.decode(Int.self, forKey: .pending)) ?? 0
        collected = (try? c.decode(Int.self, forKey: .collected)) ?? 0
        promised = (try? c.decode(Int.self, forKey: .promised)) ?? 0
        notHome = (try? c.decode(Int.self, forKey: .notHome)) ?? 0
        skipped = (try? c.decode(Int.self, forKey: .skipped)) ?? 0
        completed = (try? c.decode(Int.self, forKey: .completed)) ?? 0
        totalDue = c.decodeFlexibleDouble(forKey: .totalDue)
    }
}

public struct VisitRouteItem: Codable, Identifiable, Equatable, Sendable {
    public let id: String
    public let collectorId: String
    public let routeDate: String
    public let clientId: Int
    public let clientName: String
    public let phone: String?
    public let address: String?
    public let workplace: String?
    public let loanId: String?
    public let loanNumber: Int?
    public let balance: Double
    public let overdueAmount: Double
    public let daysOverdue: Int
    public let nextDueAmount: Double
    public let nextDueDate: String?
    public let sortOrder: Int
    public let status: String
    public let note: String?
    public let outcomeNote: String?
    public let visitedAt: String?

    public init(
        id: String,
        collectorId: String,
        routeDate: String,
        clientId: Int,
        clientName: String,
        phone: String? = nil,
        address: String? = nil,
        workplace: String? = nil,
        loanId: String? = nil,
        loanNumber: Int? = nil,
        balance: Double = 0,
        overdueAmount: Double = 0,
        daysOverdue: Int = 0,
        nextDueAmount: Double = 0,
        nextDueDate: String? = nil,
        sortOrder: Int = 0,
        status: String = "PENDING",
        note: String? = nil,
        outcomeNote: String? = nil,
        visitedAt: String? = nil
    ) {
        self.id = id
        self.collectorId = collectorId
        self.routeDate = routeDate
        self.clientId = clientId
        self.clientName = clientName
        self.phone = phone
        self.address = address
        self.workplace = workplace
        self.loanId = loanId
        self.loanNumber = loanNumber
        self.balance = balance
        self.overdueAmount = overdueAmount
        self.daysOverdue = daysOverdue
        self.nextDueAmount = nextDueAmount
        self.nextDueDate = nextDueDate
        self.sortOrder = sortOrder
        self.status = status
        self.note = note
        self.outcomeNote = outcomeNote
        self.visitedAt = visitedAt
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(String.self, forKey: .id)) ?? UUID().uuidString
        collectorId = (try? c.decode(String.self, forKey: .collectorId)) ?? ""
        routeDate = (try? c.decode(String.self, forKey: .routeDate)) ?? ""
        clientId = (try? c.decode(Int.self, forKey: .clientId)) ?? 0
        clientName = (try? c.decode(String.self, forKey: .clientName)) ?? "Cliente"
        phone = try? c.decodeIfPresent(String.self, forKey: .phone)
        address = try? c.decodeIfPresent(String.self, forKey: .address)
        workplace = try? c.decodeIfPresent(String.self, forKey: .workplace)
        loanId = try? c.decodeIfPresent(String.self, forKey: .loanId)
        loanNumber = try? c.decodeIfPresent(Int.self, forKey: .loanNumber)
        balance = c.decodeFlexibleDouble(forKey: .balance)
        overdueAmount = c.decodeFlexibleDouble(forKey: .overdueAmount)
        daysOverdue = (try? c.decode(Int.self, forKey: .daysOverdue)) ?? 0
        nextDueAmount = c.decodeFlexibleDouble(forKey: .nextDueAmount)
        nextDueDate = try? c.decodeIfPresent(String.self, forKey: .nextDueDate)
        sortOrder = (try? c.decode(Int.self, forKey: .sortOrder)) ?? 0
        status = (try? c.decode(String.self, forKey: .status)) ?? "PENDING"
        note = try? c.decodeIfPresent(String.self, forKey: .note)
        outcomeNote = try? c.decodeIfPresent(String.self, forKey: .outcomeNote)
        visitedAt = try? c.decodeIfPresent(String.self, forKey: .visitedAt)
    }
}

public struct VisitRouteResponse: Codable, Sendable {
    public let collectorId: String
    public let collectorName: String
    public let routeDate: String
    public let summary: VisitRouteSummary
    public let items: [VisitRouteItem]

    public init(
        collectorId: String = "",
        collectorName: String = "",
        routeDate: String = "",
        summary: VisitRouteSummary = VisitRouteSummary(),
        items: [VisitRouteItem] = []
    ) {
        self.collectorId = collectorId
        self.collectorName = collectorName
        self.routeDate = routeDate
        self.summary = summary
        self.items = items
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        collectorId = (try? c.decode(String.self, forKey: .collectorId)) ?? ""
        collectorName = (try? c.decode(String.self, forKey: .collectorName)) ?? ""
        routeDate = (try? c.decode(String.self, forKey: .routeDate)) ?? ""
        summary = (try? c.decode(VisitRouteSummary.self, forKey: .summary)) ?? VisitRouteSummary()
        items = (try? c.decode([VisitRouteItem].self, forKey: .items)) ?? []
    }
}
