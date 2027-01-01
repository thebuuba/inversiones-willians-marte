package com.inversioneswilliansmarte.app.hardware

import com.inversioneswilliansmarte.app.ui.components.formatDop
import com.inversioneswilliansmarte.app.ui.components.formatShortDate
import java.io.ByteArrayOutputStream
import java.text.Normalizer
import java.util.Locale

data class LoanReceiptPrintData(
    val companyName: String,
    val companyPhone: String?,
    val clientName: String,
    val loanNumber: Int,
    val amountPaid: Double,
    val remainingBalance: Double,
    val paymentDate: String,
    val paymentMethod: String,
    val reference: String?,
    val receivedBy: String?,
    val notes: String?,
)

data class PayrollHandoverPrintData(
    val companyName: String,
    val clientName: String,
    val runTitle: String,
    val bankCard: String,
    val withdrawnAmount: Double,
    val appliedTotal: Double,
    val changeAmount: Double,
    val dateLabel: String,
)

data class CashSummaryPrintData(
    val companyName: String,
    val dateLabel: String,
    val openingBalance: Double,
    val totalIncome: Double,
    val totalExpense: Double,
    val closingBalance: Double,
    val movementLines: List<Triple<String, String, Double>>,
)

object EscPosReceiptFormatter {

    private const val DEFAULT_WIDTH_58MM = 32
    private const val MIN_WIDTH = 24
    private const val MAX_WIDTH = 64

    private val COMBINING_MARKS_REGEX = Regex("\\p{InCombiningDiacriticalMarks}+")
    private val WHITESPACE_RUN_REGEX = Regex("[ \\t]+")

    /**
     * Normalizes Spanish accents, ñ/Ñ, and non-ASCII symbols to plain 7-bit ASCII
     * so generic 58mm/80mm Bluetooth thermal printers never print garbled glyphs.
     */
    fun sanitizeForThermal(text: String): String {
        if (text.isEmpty()) return ""
        val preNormalized = buildString(text.length) {
            for (ch in text) {
                when (ch) {
                    'ñ' -> append('n')
                    'Ñ' -> append('N')
                    'ç' -> append('c')
                    'Ç' -> append('C')
                    'ü' -> append('u')
                    'Ü' -> append('U')
                    'ß' -> append("ss")
                    '¿', '¡' -> Unit
                    '°', 'º' -> append('o')
                    'ª' -> append('a')
                    '—', '–', '−' -> append('-')
                    '•', '·' -> append('*')
                    '“', '”', '«', '»' -> append('"')
                    '‘', '’' -> append('\'')
                    '…' -> append("...")
                    '\u00A0', '\t' -> append(' ')
                    '\r' -> Unit
                    else -> append(ch)
                }
            }
        }
        val stripped = Normalizer.normalize(preNormalized, Normalizer.Form.NFD)
            .replace(COMBINING_MARKS_REGEX, "")
        return buildString(stripped.length) {
            for (ch in stripped) {
                if (ch == '\n' || ch.code in 32..126) {
                    append(ch)
                }
            }
        }
    }

    fun formatLoanPaymentEscPos(
        data: LoanReceiptPrintData,
        widthChars: Int = DEFAULT_WIDTH_58MM,
    ): ByteArray {
        val width = normalizeWidth(widthChars)
        val methodLabel = paymentMethodLabel(data.paymentMethod)
        val dateText = formatShortDate(data.paymentDate)

        return EscPosBuilder(width).apply {
            init()

            alignCenter()
            bold(true)
            doubleSize(false)
            wrappedText(data.companyName.uppercase(Locale.getDefault()))
            bold(false)
            if (!data.companyPhone.isNullOrBlank()) {
                textLine("Tel: ${data.companyPhone.trim()}")
            }
            divider('=')

            bold(true)
            textLine("COMPROBANTE DE PAGO")
            bold(false)
            textLine("Prestamo #${data.loanNumber}")
            divider('-')

            alignLeft()
            keyValue("Fecha:", dateText)
            keyValue("Cliente:", data.clientName)
            keyValue("Metodo:", methodLabel)
            if (!data.reference.isNullOrBlank()) {
                keyValue("Referencia:", data.reference.trim())
            }
            if (!data.receivedBy.isNullOrBlank()) {
                keyValue("Recibido por:", data.receivedBy.trim())
            }

            divider('-')
            alignCenter()
            textLine("MONTO ABONADO")
            bold(true)
            doubleSize(true)
            textLine(formatDop(data.amountPaid))
            doubleSize(false)
            bold(false)
            spacer()

            alignLeft()
            bold(true)
            keyValue("Saldo restante:", formatDop(data.remainingBalance))
            bold(false)

            if (!data.notes.isNullOrBlank()) {
                divider('-')
                textLine("Notas:")
                wrappedText(data.notes.trim())
            }

            divider('=')
            alignCenter()
            textLine("Gracias por su pago puntual!")
            textLine("Conserve este comprobante")
            feedAndCut()
        }.toByteArray()
    }

    fun formatLoanPaymentWhatsApp(data: LoanReceiptPrintData): String {
        val methodLabel = paymentMethodLabel(data.paymentMethod, asciiOnly = false)
        val dateText = formatShortDate(data.paymentDate)
        return buildString {
            appendLine("*${data.companyName.trim()}*")
            if (!data.companyPhone.isNullOrBlank()) {
                appendLine("Tel: ${data.companyPhone.trim()}")
            }
            appendLine()
            appendLine("*COMPROBANTE DE PAGO*")
            appendLine("Préstamo: #${data.loanNumber}")
            appendLine("Cliente: ${data.clientName.trim()}")
            appendLine("Fecha: $dateText")
            appendLine("Método: $methodLabel")
            if (!data.reference.isNullOrBlank()) {
                appendLine("Referencia: ${data.reference.trim()}")
            }
            appendLine()
            appendLine("💰 *Monto pagado:* ${formatDop(data.amountPaid)}")
            appendLine("📌 *Saldo restante:* ${formatDop(data.remainingBalance)}")
            if (!data.receivedBy.isNullOrBlank()) {
                appendLine("Recibido por: ${data.receivedBy.trim()}")
            }
            if (!data.notes.isNullOrBlank()) {
                appendLine("Nota: ${data.notes.trim()}")
            }
            appendLine()
            append("¡Gracias por su pago puntual!")
        }
    }

    fun formatPayrollHandoverEscPos(
        data: PayrollHandoverPrintData,
        widthChars: Int = DEFAULT_WIDTH_58MM,
    ): ByteArray {
        val width = normalizeWidth(widthChars)

        return EscPosBuilder(width).apply {
            init()

            alignCenter()
            bold(true)
            wrappedText(data.companyName.uppercase(Locale.getDefault()))
            bold(false)
            divider('=')

            bold(true)
            textLine("ENTREGA DE NOMINA")
            bold(false)
            wrappedText(data.runTitle)
            divider('-')

            alignLeft()
            keyValue("Fecha:", data.dateLabel)
            keyValue("Cliente:", data.clientName)
            keyValue("Tarjeta:", data.bankCard)

            divider('-')
            keyValue("Retirado:", formatDop(data.withdrawnAmount))
            keyValue("Aplicado:", formatDop(data.appliedTotal))
            divider('-')

            alignCenter()
            textLine("DEVOLUCION / CAMBIO")
            bold(true)
            doubleSize(true)
            textLine(formatDop(data.changeAmount))
            doubleSize(false)
            bold(false)

            spacer()
            spacer()
            divider('_')
            alignCenter()
            textLine("Firma de recibido")
            spacer()
            textLine("Conserve este comprobante")
            feedAndCut()
        }.toByteArray()
    }

    fun formatCashSummaryEscPos(
        data: CashSummaryPrintData,
        widthChars: Int = DEFAULT_WIDTH_58MM,
    ): ByteArray {
        val width = normalizeWidth(widthChars)

        return EscPosBuilder(width).apply {
            init()

            alignCenter()
            bold(true)
            wrappedText(data.companyName.uppercase(Locale.getDefault()))
            bold(false)
            divider('=')

            bold(true)
            textLine("CUADRE DE CAJA")
            bold(false)
            textLine(data.dateLabel)
            divider('-')

            alignLeft()
            keyValue("Apertura:", formatDop(data.openingBalance))
            keyValue("Entradas (+):", formatDop(data.totalIncome))
            keyValue("Salidas (-):", formatDop(data.totalExpense))
            divider('-')

            val availableBalance = data.openingBalance + data.totalIncome - data.totalExpense
            bold(true)
            keyValue("Disponible:", formatDop(availableBalance))
            bold(false)

            if (data.movementLines.isNotEmpty()) {
                divider('=')
                alignCenter()
                bold(true)
                textLine("MOVIMIENTOS (${data.movementLines.size})")
                bold(false)
                alignLeft()
                divider('-')

                for ((rawType, person, amount) in data.movementLines) {
                    val isIncome = rawType.equals("IN", ignoreCase = true) ||
                        rawType.equals("INCOME", ignoreCase = true) ||
                        rawType.equals("ENTRADA", ignoreCase = true)
                    val tag = if (isIncome) "[+]" else "[-]"
                    val sign = if (isIncome) "" else "-"
                    val amountText = "$sign${formatDop(kotlin.math.abs(amount))}"
                    val label = "$tag ${person.ifBlank { "Movimiento" }.trim()}"
                    keyValue(label, amountText)
                }
            }

            divider('=')
            alignCenter()
            textLine("Fin del resumen de caja")
            feedAndCut()
        }.toByteArray()
    }

    fun formatTestReceiptEscPos(
        companyName: String,
        printerName: String,
        widthChars: Int = DEFAULT_WIDTH_58MM,
    ): ByteArray {
        val width = normalizeWidth(widthChars)
        val paperLabel = if (width >= 44) "80mm ($width cols)" else "58mm ($width cols)"

        return EscPosBuilder(width).apply {
            init()

            alignCenter()
            bold(true)
            doubleSize(true)
            textLine("PRUEBA OK")
            doubleSize(false)
            wrappedText(companyName.uppercase(Locale.getDefault()))
            bold(false)
            divider('=')

            alignLeft()
            keyValue("Impresora:", printerName.ifBlank { "Bluetooth" })
            keyValue("Ancho:", paperLabel)
            keyValue("Formato:", "ESC/POS ASCII")
            divider('-')

            alignCenter()
            textLine("Acentos normalizados:")
            textLine("Credito, Nomina, Ano, Pago")
            divider('-')
            textLine("0123456789 RD$ 1,234.56")
            divider('=')
            bold(true)
            textLine("LISTA PARA IMPRIMIR")
            bold(false)
            feedAndCut()
        }.toByteArray()
    }

    private fun normalizeWidth(widthChars: Int): Int = widthChars.coerceIn(MIN_WIDTH, MAX_WIDTH)

    private fun paymentMethodLabel(raw: String, asciiOnly: Boolean = true): String {
        return when (raw.trim().uppercase(Locale.getDefault())) {
            "CASH", "EFECTIVO" -> "Efectivo"
            "TRANSFER", "TRANSFERENCIA", "BANK_TRANSFER" -> "Transferencia"
            "CARD", "TARJETA" -> "Tarjeta"
            "CHECK", "CHEQUE" -> "Cheque"
            "PAYROLL", "NOMINA" -> if (asciiOnly) "Nomina" else "Nómina"
            "OTHER", "OTRO" -> "Otro"
            "" -> "Efectivo"
            else -> raw.trim()
        }
    }

    private class EscPosBuilder(private val width: Int) {
        private val out = ByteArrayOutputStream(512)

        fun init() {
            out.write(0x1B)
            out.write(0x40)
        }

        fun alignLeft() = align(0x00)

        fun alignCenter() = align(0x01)

        fun alignRight() = align(0x02)

        private fun align(mode: Int) {
            out.write(0x1B)
            out.write(0x61)
            out.write(mode)
        }

        fun bold(enabled: Boolean) {
            out.write(0x1B)
            out.write(0x45)
            out.write(if (enabled) 0x01 else 0x00)
        }

        fun doubleSize(enabled: Boolean) {
            out.write(0x1D)
            out.write(0x21)
            out.write(if (enabled) 0x11 else 0x00)
        }

        fun spacer() {
            out.write(0x0A)
        }

        fun divider(char: Char = '-') {
            writeRawAscii(char.toString().repeat(width))
            out.write(0x0A)
        }

        fun textLine(text: String) {
            val clean = sanitizeForThermal(text)
                .replace('\n', ' ')
                .replace(WHITESPACE_RUN_REGEX, " ")
                .trim()
            if (clean.length <= width) {
                writeRawAscii(clean)
                out.write(0x0A)
            } else {
                wrappedText(clean)
            }
        }

        fun wrappedText(text: String) {
            val paragraphs = sanitizeForThermal(text).split('\n')
            for (paragraph in paragraphs) {
                val normalized = paragraph.replace(WHITESPACE_RUN_REGEX, " ").trim()
                if (normalized.isEmpty()) {
                    spacer()
                    continue
                }
                val words = normalized.split(' ')
                val line = StringBuilder()
                for (word in words) {
                    if (word.length > width) {
                        if (line.isNotEmpty()) {
                            writeRawAscii(line.toString())
                            out.write(0x0A)
                            line.clear()
                        }
                        var idx = 0
                        while (idx < word.length) {
                            val end = (idx + width).coerceAtMost(word.length)
                            writeRawAscii(word.substring(idx, end))
                            out.write(0x0A)
                            idx = end
                        }
                    } else if (line.isEmpty()) {
                        line.append(word)
                    } else if (line.length + 1 + word.length <= width) {
                        line.append(' ').append(word)
                    } else {
                        writeRawAscii(line.toString())
                        out.write(0x0A)
                        line.clear()
                        line.append(word)
                    }
                }
                if (line.isNotEmpty()) {
                    writeRawAscii(line.toString())
                    out.write(0x0A)
                }
            }
        }

        fun keyValue(label: String, value: String) {
            val cleanLabel = sanitizeForThermal(label)
                .replace('\n', ' ')
                .replace(WHITESPACE_RUN_REGEX, " ")
                .trim()
            val cleanValue = sanitizeForThermal(value)
                .replace('\n', ' ')
                .replace(WHITESPACE_RUN_REGEX, " ")
                .trim()

            if (cleanLabel.length + 1 + cleanValue.length <= width) {
                val gap = width - cleanLabel.length - cleanValue.length
                writeRawAscii(cleanLabel + " ".repeat(gap) + cleanValue)
                out.write(0x0A)
            } else if (cleanValue.length <= width) {
                val maxLabel = width - cleanValue.length - 1
                if (maxLabel >= 10) {
                    val truncated = cleanLabel.take(maxLabel - 1).trimEnd() + "."
                    val gap = width - truncated.length - cleanValue.length
                    writeRawAscii(truncated + " ".repeat(gap.coerceAtLeast(1)) + cleanValue)
                    out.write(0x0A)
                } else {
                    wrappedText(cleanLabel)
                    writeRawAscii(cleanValue.padStart(width))
                    out.write(0x0A)
                }
            } else {
                wrappedText(cleanLabel)
                wrappedText(cleanValue)
            }
        }

        fun feedAndCut() {
            // Feed 4 lines + GS V 66 0 (partial cut)
            out.write(byteArrayOf(0x1B, 0x64, 0x04, 0x1D, 0x56, 0x42, 0x00))
        }

        private fun writeRawAscii(ascii: String) {
            out.write(ascii.toByteArray(Charsets.US_ASCII))
        }

        fun toByteArray(): ByteArray = out.toByteArray()
    }
}
