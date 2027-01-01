package com.inversioneswilliansmarte.app.hardware

import com.inversioneswilliansmarte.app.ui.components.formatDop
import com.inversioneswilliansmarte.app.ui.components.formatShortDate
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter

object ReceiptHtmlBuilder {

    private fun escapeHtml(raw: String): String = buildString(raw.length) {
        for (ch in raw) {
            when (ch) {
                '&' -> append("&amp;")
                '<' -> append("&lt;")
                '>' -> append("&gt;")
                '"' -> append("&quot;")
                '\'' -> append("&#39;")
                else -> append(ch)
            }
        }
    }

    private fun wrapThermalHtml(title: String, body: String): String = """
<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(title)}</title>
<style>
  @page { size: 76mm auto; margin: 0; }
  * { box-sizing: border-box; }
  body {
    width: 72mm;
    max-width: 72mm;
    margin: 0 auto;
    padding: 4mm 2.5mm 6mm;
    font-family: Arial, Helvetica, sans-serif;
    font-size: 12px;
    line-height: 1.35;
    color: #000000;
    background: #FFFFFF;
  }
  .center { text-align: center; }
  .right { text-align: right; }
  .bold { font-weight: 700; }
  .title {
    font-size: 15px;
    font-weight: 700;
    letter-spacing: 0.3px;
    margin: 0 0 2px;
  }
  .subtitle {
    font-size: 11px;
    margin: 0 0 2px;
  }
  .doc-title {
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.4px;
    margin: 2px 0;
    text-transform: uppercase;
  }
  .divider {
    border: 0;
    border-top: 1px dashed #000000;
    margin: 7px 0;
  }
  .row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 8px;
    margin: 2.5px 0;
  }
  .label {
    font-size: 11.5px;
    color: #000000;
    flex-shrink: 0;
  }
  .value {
    font-size: 11.5px;
    font-weight: 700;
    text-align: right;
    word-break: break-word;
  }
  .num {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .amount-box {
    text-align: center;
    padding: 6px 4px;
    margin: 4px 0;
    border-top: 1px dashed #000000;
    border-bottom: 1px dashed #000000;
  }
  .amount-label {
    font-size: 10.5px;
    font-weight: 700;
    letter-spacing: 0.5px;
    text-transform: uppercase;
  }
  .amount-value {
    font-size: 20px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    margin-top: 2px;
  }
  .sig {
    margin-top: 22px;
    border-top: 1px solid #000000;
    padding-top: 3px;
    text-align: center;
    font-size: 11px;
  }
  .footer {
    margin-top: 10px;
    text-align: center;
    font-size: 10.5px;
  }
  .note {
    font-size: 11px;
    margin-top: 3px;
    word-break: break-word;
  }
</style>
</head>
<body>
$body
</body>
</html>
""".trimIndent()

    private fun rowHtml(label: String, value: String, numericValue: Boolean = false): String {
        val numClass = if (numericValue) " num" else ""
        return """<div class="row"><span class="label">${escapeHtml(label)}</span><span class="value$numClass">${escapeHtml(value)}</span></div>"""
    }

    fun loanPaymentReceipt(receipt: LoanReceiptPrintData): String {
        val company = receipt.companyName.ifBlank { "Inversiones Willians Marte" }
        val dateText = formatShortDate(receipt.paymentDate)
        val method = receipt.paymentMethod.ifBlank { "Efectivo" }
        val body = buildString {
            appendLine("""<div class="center">""")
            appendLine("""  <div class="title">${escapeHtml(company.uppercase())}</div>""")
            if (!receipt.companyPhone.isNullOrBlank()) {
                appendLine("""  <div class="subtitle">Tel: ${escapeHtml(receipt.companyPhone.trim())}</div>""")
            }
            appendLine("""</div>""")
            appendLine("""<hr class="divider" />""")
            appendLine("""<div class="center">""")
            appendLine("""  <div class="doc-title">Comprobante de Pago</div>""")
            appendLine("""  <div class="subtitle bold">Préstamo #${receipt.loanNumber}</div>""")
            appendLine("""</div>""")
            appendLine("""<hr class="divider" />""")
            appendLine(rowHtml("Fecha:", dateText))
            appendLine(rowHtml("Cliente:", receipt.clientName.ifBlank { "Cliente" }))
            appendLine(rowHtml("Método:", method))
            if (!receipt.reference.isNullOrBlank()) {
                appendLine(rowHtml("Referencia:", receipt.reference.trim()))
            }
            if (!receipt.receivedBy.isNullOrBlank()) {
                appendLine(rowHtml("Recibido por:", receipt.receivedBy.trim()))
            }
            appendLine("""<div class="amount-box">""")
            appendLine("""  <div class="amount-label">Monto abonado</div>""")
            appendLine("""  <div class="amount-value">${escapeHtml(formatDop(receipt.amountPaid))}</div>""")
            appendLine("""</div>""")
            appendLine(rowHtml("Saldo restante:", formatDop(receipt.remainingBalance), numericValue = true))
            if (!receipt.notes.isNullOrBlank()) {
                appendLine("""<hr class="divider" />""")
                appendLine("""<div class="label bold">Notas:</div>""")
                appendLine("""<div class="note">${escapeHtml(receipt.notes.trim())}</div>""")
            }
            appendLine("""<hr class="divider" />""")
            appendLine("""<div class="footer">""")
            appendLine("""  <div>¡Gracias por su pago puntual!</div>""")
            appendLine("""  <div>Conserve este comprobante</div>""")
            appendLine("""</div>""")
        }
        return wrapThermalHtml("Recibo Préstamo #${receipt.loanNumber}", body)
    }

    fun payrollHandoverReceipt(
        companyName: String,
        clientName: String,
        periodLabel: String,
        withdrawn: Double,
        applied: Double,
        change: Double,
        lines: List<Pair<String, String>> = emptyList(),
    ): String {
        val company = companyName.ifBlank { "Inversiones Willians Marte" }
        val body = buildString {
            appendLine("""<div class="center">""")
            appendLine("""  <div class="title">${escapeHtml(company.uppercase())}</div>""")
            appendLine("""</div>""")
            appendLine("""<hr class="divider" />""")
            appendLine("""<div class="center">""")
            appendLine("""  <div class="doc-title">Entrega de Nómina</div>""")
            if (periodLabel.isNotBlank()) {
                appendLine("""  <div class="subtitle">${escapeHtml(periodLabel)}</div>""")
            }
            appendLine("""</div>""")
            appendLine("""<hr class="divider" />""")
            appendLine(rowHtml("Cliente:", clientName.ifBlank { "Cliente" }))
            lines.forEach { (label, value) ->
                if (label.isNotBlank() || value.isNotBlank()) {
                    appendLine(rowHtml(label, value))
                }
            }
            appendLine("""<hr class="divider" />""")
            appendLine(rowHtml("Retirado:", formatDop(withdrawn), numericValue = true))
            appendLine(rowHtml("Aplicado:", formatDop(applied), numericValue = true))
            appendLine("""<div class="amount-box">""")
            appendLine("""  <div class="amount-label">Devolución / Cambio</div>""")
            appendLine("""  <div class="amount-value">${escapeHtml(formatDop(change))}</div>""")
            appendLine("""</div>""")
            appendLine("""<div class="sig">Firma de recibido</div>""")
            appendLine("""<div class="footer">Conserve este comprobante</div>""")
        }
        return wrapThermalHtml("Entrega de Nómina - $clientName", body)
    }

    fun cashCuadre(
        companyName: String,
        date: String,
        opening: Double,
        income: Double,
        expense: Double,
        available: Double,
        movementsCount: Int,
    ): String {
        val company = companyName.ifBlank { "Inversiones Willians Marte" }
        val body = buildString {
            appendLine("""<div class="center">""")
            appendLine("""  <div class="title">${escapeHtml(company.uppercase())}</div>""")
            appendLine("""</div>""")
            appendLine("""<hr class="divider" />""")
            appendLine("""<div class="center">""")
            appendLine("""  <div class="doc-title">Cuadre de Caja</div>""")
            appendLine("""  <div class="subtitle">${escapeHtml(date)}</div>""")
            appendLine("""</div>""")
            appendLine("""<hr class="divider" />""")
            appendLine(rowHtml("Apertura:", formatDop(opening), numericValue = true))
            appendLine(rowHtml("Entradas (+):", formatDop(income), numericValue = true))
            appendLine(rowHtml("Salidas (-):", formatDop(expense), numericValue = true))
            appendLine("""<div class="amount-box">""")
            appendLine("""  <div class="amount-label">Disponible</div>""")
            appendLine("""  <div class="amount-value">${escapeHtml(formatDop(available))}</div>""")
            appendLine("""</div>""")
            appendLine(rowHtml("Movimientos:", movementsCount.toString(), numericValue = true))
            appendLine("""<hr class="divider" />""")
            appendLine("""<div class="footer">Fin del resumen de caja</div>""")
        }
        return wrapThermalHtml("Cuadre de Caja $date", body)
    }

    fun testTicket(deviceLabel: String = "Android"): String {
        val timestamp = runCatching {
            LocalDateTime.now().format(DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm"))
        }.getOrDefault("")
        val body = buildString {
            appendLine("""<div class="center">""")
            appendLine("""  <div class="title">INVERSIONES WILLIANS MARTE</div>""")
            appendLine("""  <div class="doc-title">Prueba de Impresión</div>""")
            appendLine("""</div>""")
            appendLine("""<hr class="divider" />""")
            appendLine(rowHtml("Origen:", deviceLabel.ifBlank { "Android" }))
            if (timestamp.isNotBlank()) {
                appendLine(rowHtml("Fecha:", timestamp))
            }
            appendLine(rowHtml("Formato:", "Térmico 76 mm"))
            appendLine("""<hr class="divider" />""")
            appendLine("""<div class="center bold">PRUEBA EXITOSA ✓</div>""")
            appendLine("""<div class="footer">Puente de impresión PC conectado correctamente.</div>""")
        }
        return wrapThermalHtml("Prueba PC - $deviceLabel", body)
    }
}
