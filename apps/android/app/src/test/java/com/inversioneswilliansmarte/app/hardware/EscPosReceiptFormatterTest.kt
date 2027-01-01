package com.inversioneswilliansmarte.app.hardware

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class EscPosReceiptFormatterTest {
    @Test
    fun sanitizesSpanishAccentsForThermalPrinters() {
        val clean = EscPosReceiptFormatter.sanitizeForThermal("Préstamo #219 · Nómina — Niño ¡Éxito!")
        assertTrue(clean.contains("Prestamo #219"))
        assertTrue(clean.contains("Nomina"))
        assertTrue(clean.contains("Nino"))
        assertTrue(clean.contains("Exito!"))
        assertFalse(clean.any { it.code > 127 })
    }

    @Test
    fun formatsLoanPaymentAndTestReceiptsWithEscPosCommands() {
        val bytes = EscPosReceiptFormatter.formatLoanPaymentEscPos(
            LoanReceiptPrintData(
                companyName = "Inversiones Willians Marte",
                companyPhone = "809-555-0100",
                clientName = "Basilio Polanco",
                loanNumber = 219,
                amountPaid = 4650.0,
                remainingBalance = 6000.0,
                paymentDate = "2026-12-31",
                paymentMethod = "Efectivo",
                reference = "REC-219",
                receivedBy = "Admin",
                notes = null,
            ),
            widthChars = 32,
        )
        assertTrue(bytes.size > 60)
        // Starts with ESC @ (0x1B, 0x40)
        assertTrue(bytes[0] == 0x1B.toByte() && bytes[1] == 0x40.toByte())
        val text = String(bytes, Charsets.US_ASCII)
        assertTrue(text.contains("Basilio Polanco"))
        assertTrue(text.contains("219"))
    }
}
