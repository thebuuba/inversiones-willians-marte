import XCTest
@testable import InversionesIOS

final class IwmIosTests: XCTestCase {
    func testRoleIdentifiesCollectorModeCleanly() {
        XCTAssertTrue(IwmUserRole.isCollector("COLLECTOR"))
        XCTAssertTrue(IwmUserRole.isCollector(" collector "))
        XCTAssertFalse(IwmUserRole.isCollector("ADMIN"))
        XCTAssertFalse(IwmUserRole.isCollector("SECRETARIA"))
        XCTAssertEqual(IwmUserRole.displayName("COLLECTOR"), "Cobrador")
        XCTAssertEqual(IwmUserRole.displayName("ADMIN"), "Administrador")
    }

    func testDopFormattingUsesExpectedDominicanCurrency() {
        XCTAssertEqual(IwmFormat.dop(12500.5, decimals: 2), "RD$ 12,500.50")
        XCTAssertEqual(IwmFormat.dop(6000, decimals: 0), "RD$ 6,000")
        XCTAssertEqual(IwmFormat.dop(-150, decimals: 2), "-RD$ 150.00")
    }

    func testEscPosSanitizesSpanishCharactersAndIncludesInitBytes() {
        let clean = IosEscPosFormatter.sanitize("Préstamo #219 · Nómina — Niño ¡Éxito!")
        XCTAssertTrue(clean.contains("Prestamo #219"))
        XCTAssertTrue(clean.contains("Nomina"))
        XCTAssertTrue(clean.contains("Nino"))
        XCTAssertFalse(clean.unicodeScalars.contains { $0.value > 127 })

        let bytes = IosEscPosFormatter.loanPaymentEscPos(
            IosLoanReceiptData(
                companyName: "Inversiones Willians Marte",
                companyPhone: "809-555-0100",
                clientName: "Basilio Polanco",
                loanNumber: 219,
                amountPaid: 4650,
                remainingBalance: 6000,
                paymentDate: "2026-12-31",
                paymentMethod: "Efectivo",
                reference: nil,
                notes: nil
            )
        )
        XCTAssertGreaterThan(bytes.count, 60)
        XCTAssertEqual(bytes[0], 0x1B)
        XCTAssertEqual(bytes[1], 0x40)
    }

    func testDecodesRealBackendVoucherCaptureSessionWithoutStatusField() throws {
        let json = """
        {
          "token": "abc123token",
          "runId": "run-25",
          "runTitle": "Nómina 25 · Dic 2026",
          "expiresAt": "2026-12-31T20:30:00.000Z",
          "confirmedCount": 0,
          "hasGeminiApiKey": true
        }
        """
        let session = try JSONDecoder().decode(VoucherCaptureSession.self, from: Data(json.utf8))
        XCTAssertEqual(session.token, "abc123token")
        XCTAssertEqual(session.runId, "run-25")
        XCTAssertTrue(session.hasGeminiApiKey)
        XCTAssertEqual(session.confirmedCount, 0)
    }

    func testDecodesRealBackendCreateCashMovementPayload() throws {
        let json = """
        {
          "id": "mov-1",
          "type": "IN",
          "person": "Juan Perez",
          "amount": "1250.50",
          "movementDate": "2026-12-31T12:00:00.000Z",
          "category": "Entrada manual",
          "paymentMethod": "Efectivo",
          "description": null,
          "affectsBalance": true
        }
        """
        let movement = try JSONDecoder().decode(CashLedgerMovement.self, from: Data(json.utf8))
        XCTAssertEqual(movement.id, "mov-1")
        XCTAssertEqual(movement.amount, 1250.50, accuracy: 0.001)
        XCTAssertEqual(movement.description, "")
        XCTAssertEqual(movement.sourceType, "MANUAL")
    }

    func testCashTotalsAvailableBalanceIncludesOpeningBalance() {
        let totals = CashTotals(openingBalance: 10000, income: 5500, expense: 2000, balance: 3500)
        XCTAssertEqual(totals.availableBalance, 13500, accuracy: 0.001)
    }

    func testDecodesRealBackendLoanRequestsWithDecimalStringAndNullAmount() throws {
        let json = """
        [
          {
            "id": "req-1",
            "code": "SOL-001",
            "firstName": "Ana",
            "lastName": "Gomez",
            "amount": "15000.00",
            "status": "PENDING",
            "reference": "Carlos",
            "photos": [{"id": "ph-1"}]
          },
          {
            "id": "req-2",
            "firstName": "Luis",
            "lastName": "Diaz",
            "amount": null,
            "status": "APPROVED"
          }
        ]
        """
        let list = try JSONDecoder().decode([LoanRequestItem].self, from: Data(json.utf8))
        XCTAssertEqual(list.count, 2)
        XCTAssertEqual(list[0].amount, 15000, accuracy: 0.001)
        XCTAssertEqual(list[0].reference, "Carlos")
        XCTAssertEqual(list[0].photos.count, 1)
        XCTAssertEqual(list[1].amount, 0, accuracy: 0.001)
    }

    func testDecodesRealBackendPayrollDetailWithoutOptionalLoanStatus() throws {
        let json = """
        {
          "run": {"id": "run-1", "title": "Nómina Dic 2026", "periodMonth": "2026-12", "status": "OPEN"},
          "queue": [
            {
              "clientId": 7,
              "firstName": "Basilio",
              "lastName": "Polanco",
              "cards": [],
              "activeLoans": [
                {"id": "l-1", "loanNumber": 219, "balance": "6000.00", "nextInstallmentAmount": "400.00", "coveredInRun": false, "paidInRun": 0}
              ],
              "entries": [],
              "expectedTotal": "4700.00",
              "remainingToCollect": "4700.00",
              "withdrawnInRun": 0,
              "appliedInRun": 0,
              "pendingChangeInRun": 0,
              "deliveredChangeInRun": 0,
              "rowStatus": "PENDING_COLLECTION"
            }
          ],
          "summary": {
            "totalClients": 1,
            "processedClients": 0,
            "pendingClients": 1,
            "totalWithdrawn": 0,
            "totalApplied": 0,
            "pendingChangeCount": 0,
            "pendingChangeTotal": 0
          }
        }
        """
        let detail = try JSONDecoder().decode(PayrollRunDetail.self, from: Data(json.utf8))
        XCTAssertEqual(detail.queue.count, 1)
        XCTAssertEqual(detail.queue[0].activeLoans[0].balance, 6000, accuracy: 0.001)
        XCTAssertEqual(detail.queue[0].activeLoans[0].status, "ACTIVE")
    }

    func testDynamicRolePermissionsRespectServerOverrides() {
        let admin = AuthUser(id: "1", name: "Admin", role: "ADMIN")
        XCTAssertTrue(admin.hasPermission("users.manage"))
        XCTAssertTrue(admin.hasPermission("cash.deleteMovement"))

        let collectorDefault = AuthUser(id: "2", name: "Cobrador", role: "COLLECTOR")
        XCTAssertFalse(collectorDefault.hasPermission("loans.create"))
        XCTAssertFalse(collectorDefault.hasPermission("cash.view"))
        XCTAssertTrue(collectorDefault.hasPermission("collections.view"))

        let collectorCustom = AuthUser(
            id: "3",
            name: "Cobrador Plus",
            role: "COLLECTOR",
            permissions: ["loans.create": true, "cash.view": true]
        )
        XCTAssertTrue(collectorCustom.hasPermission("loans.create"))
        XCTAssertTrue(collectorCustom.hasPermission("cash.view"))
    }

    func testVoucherAutoConfirmEngineMatchesWebRules() throws {
        let exactJson = """
        {
          "extracted": {"bank": "BHD", "last4": "8431", "withdrawnAmount": 6000, "confidence": "HIGH"},
          "matchedCandidates": [
            {"clientId": 10, "clientName": "Basilio Polanco", "cardId": "c-1", "bank": "BHD", "last4": "8431", "expectedTotal": 4700, "existingDraftAmount": 0, "matchRank": "EXACT_BANK_AND_LAST4"}
          ],
          "allRunClients": []
        }
        """
        let exact = try JSONDecoder().decode(VoucherScanResult.self, from: Data(exactJson.utf8))
        switch evaluateVoucherAutoConfirm(result: exact, confirmedClientIds: []) {
        case .autoConfirm(let candidate, let amount):
            XCTAssertEqual(candidate.clientId, 10)
            XCTAssertEqual(amount, 6000, accuracy: 0.001)
        case .needsReview(let reason):
            XCTFail("Expected autoConfirm, got needsReview: \(reason)")
        }

        // Second voucher for same client must prompt Sumar o reemplazar
        switch evaluateVoucherAutoConfirm(result: exact, confirmedClientIds: [10]) {
        case .autoConfirm:
            XCTFail("Expected needsReview for duplicate client in session")
        case .needsReview(let reason):
            XCTAssertEqual(reason, "Sumar o reemplazar")
        }
    }
}
