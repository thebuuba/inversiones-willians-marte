package com.inversioneswilliansmarte.app.ui.screens

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Block
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.CreditCard
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Payments
import androidx.compose.material.icons.rounded.Print
import androidx.compose.material.icons.rounded.QrCodeScanner
import androidx.compose.material.icons.rounded.ReceiptLong
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Undo
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.inversioneswilliansmarte.app.data.ClientCardSummary
import com.inversioneswilliansmarte.app.data.ConfirmVoucherDraftRequest
import com.inversioneswilliansmarte.app.data.CreatePayrollEntryLoanItem
import com.inversioneswilliansmarte.app.data.CreatePayrollEntryRequest
import com.inversioneswilliansmarte.app.data.IwmApiClient
import com.inversioneswilliansmarte.app.data.LoanDetail
import com.inversioneswilliansmarte.app.data.PayrollEntryItem
import com.inversioneswilliansmarte.app.data.PayrollQueueClient
import com.inversioneswilliansmarte.app.data.PayrollQueueLoan
import com.inversioneswilliansmarte.app.data.PayrollRunDetail
import com.inversioneswilliansmarte.app.data.SystemSettings
import com.inversioneswilliansmarte.app.data.VoucherCaptureSessionItem
import com.inversioneswilliansmarte.app.data.VoucherScanCandidate
import com.inversioneswilliansmarte.app.data.VoucherScanResult
import com.inversioneswilliansmarte.app.hardware.BluetoothPrinterManager
import com.inversioneswilliansmarte.app.hardware.CameraVoucherScannerDialog
import com.inversioneswilliansmarte.app.hardware.EscPosReceiptFormatter
import com.inversioneswilliansmarte.app.hardware.PayrollHandoverPrintData
import com.inversioneswilliansmarte.app.hardware.ReceiptHtmlBuilder
import com.inversioneswilliansmarte.app.ui.components.EmptyState
import com.inversioneswilliansmarte.app.ui.components.ErrorState
import com.inversioneswilliansmarte.app.ui.components.FilterPillChip
import com.inversioneswilliansmarte.app.ui.components.IconMedallion
import com.inversioneswilliansmarte.app.ui.components.LoadingState
import com.inversioneswilliansmarte.app.ui.components.MoneyText
import com.inversioneswilliansmarte.app.ui.components.PolymetCard
import com.inversioneswilliansmarte.app.ui.components.PolymetPrimaryButton
import com.inversioneswilliansmarte.app.ui.components.PolymetSearchBar
import com.inversioneswilliansmarte.app.ui.components.PolymetSecondaryButton
import com.inversioneswilliansmarte.app.ui.components.StatusPill
import com.inversioneswilliansmarte.app.ui.components.formatDop
import com.inversioneswilliansmarte.app.ui.components.formatShortDate
import com.inversioneswilliansmarte.app.ui.components.todayIsoDate
import com.inversioneswilliansmarte.app.ui.theme.IwmColors
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.io.File
import java.time.YearMonth
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.abs
import kotlin.math.roundToLong

private data class PayrollFilterOption(
    val label: String,
    val status: String?,
)

private val PAYROLL_FILTERS = listOf(
    PayrollFilterOption("Todos", null),
    PayrollFilterOption("Pendientes", "PENDING_COLLECTION"),
    PayrollFilterOption("Sobrante", "PENDING_CHANGE"),
    PayrollFilterOption("Completados", "COMPLETED"),
    PayrollFilterOption("No pagó", "SKIPPED"),
)

private val SPANISH_MONTHS = listOf(
    "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
)

private val MONTH_PARAM_FORMATTER: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyy-MM")

private data class PinDialogTarget(
    val clientId: Int,
    val clientName: String,
    val card: ClientCardSummary,
)

private data class VoidDialogTarget(
    val entry: PayrollEntryItem,
    val clientName: String,
)

@Composable
fun PayrollScreen(
    api: IwmApiClient,
    onOpenClient: (Int) -> Unit,
    onOpenLoan: (String) -> Unit,
    onOpenPrinterSettings: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val syncRevision by api.syncRevision.collectAsState()

    var periodMonth by remember { mutableStateOf(YearMonth.now()) }
    var refreshTick by remember { mutableIntStateOf(0) }

    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var runDetail by remember { mutableStateOf<PayrollRunDetail?>(null) }
    var settings by remember { mutableStateOf(SystemSettings()) }

    var search by remember { mutableStateOf("") }
    var selectedFilter by remember { mutableStateOf<String?>(null) }

    var busyAction by remember { mutableStateOf(false) }
    var printing by remember { mutableStateOf(false) }
    var pendingPrintBytes by remember { mutableStateOf<ByteArray?>(null) }

    // Dialog states
    var collectTarget by remember { mutableStateOf<PayrollQueueClient?>(null) }
    var changeTarget by remember { mutableStateOf<PayrollQueueClient?>(null) }
    var skipTarget by remember { mutableStateOf<PayrollQueueClient?>(null) }
    var voidTarget by remember { mutableStateOf<VoidDialogTarget?>(null) }
    var pinTarget by remember { mutableStateOf<PinDialogTarget?>(null) }
    var handoverReceipt by remember { mutableStateOf<PayrollHandoverPrintData?>(null) }
    var receiptDialogTitle by remember { mutableStateOf("Comprobante listo") }

    // CameraX Voucher Scanner states
    var creatingScanSession by remember { mutableStateOf(false) }
    var activeCaptureSession by remember { mutableStateOf<VoucherCaptureSessionItem?>(null) }
    var showCameraScanner by remember { mutableStateOf(false) }
    var scanningVoucher by remember { mutableStateOf(false) }
    var voucherScanResult by remember { mutableStateOf<VoucherScanResult?>(null) }

    fun sendToPrinter(bytes: ByteArray) {
        val address = api.session.printerAddress
        if (address.isNullOrBlank()) {
            Toast.makeText(context, "Configura una impresora Bluetooth primero.", Toast.LENGTH_LONG).show()
            onOpenPrinterSettings()
            return
        }
        printing = true
        scope.launch {
            val result = BluetoothPrinterManager.printBytes(context, address, bytes)
            printing = false
            result.onSuccess {
                Toast.makeText(context, "Comprobante enviado a la impresora.", Toast.LENGTH_SHORT).show()
            }.onFailure { err ->
                Toast.makeText(context, err.message ?: "No se pudo imprimir el comprobante.", Toast.LENGTH_LONG).show()
            }
        }
    }

    val btPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestMultiplePermissions()
    ) { grants ->
        val bytes = pendingPrintBytes
        pendingPrintBytes = null
        if (grants.values.all { it } && bytes != null) {
            sendToPrinter(bytes)
        } else if (!grants.values.all { it }) {
            Toast.makeText(context, "Se requieren permisos de Bluetooth para imprimir.", Toast.LENGTH_LONG).show()
            onOpenPrinterSettings()
        }
    }

    fun printHandoverReceipt(data: PayrollHandoverPrintData) {
        if (api.session.isOfficePcPrintMode()) {
            printing = true
            scope.launch {
                try {
                    val lines = buildList {
                        if (data.dateLabel.isNotBlank()) add("Fecha:" to data.dateLabel)
                        if (data.bankCard.isNotBlank()) add("Tarjeta:" to data.bankCard)
                    }
                    val html = ReceiptHtmlBuilder.payrollHandoverReceipt(
                        companyName = data.companyName,
                        clientName = data.clientName,
                        periodLabel = data.runTitle,
                        withdrawn = data.withdrawnAmount,
                        applied = data.appliedTotal,
                        change = data.changeAmount,
                        lines = lines,
                    )
                    val message = api.sendToOfficePrinterAndConfirm(
                        title = "Entrega Nómina - ${data.clientName}",
                        kind = "RECEIPT_THERMAL",
                        html = html,
                    )
                    Toast.makeText(context, message, Toast.LENGTH_LONG).show()
                } catch (err: Exception) {
                    Toast.makeText(
                        context,
                        err.message ?: "No se pudo imprimir en la PC de oficina.",
                        Toast.LENGTH_LONG,
                    ).show()
                } finally {
                    printing = false
                }
            }
            return
        }
        val address = api.session.printerAddress
        if (address.isNullOrBlank()) {
            Toast.makeText(context, "Configura una impresora Bluetooth para imprimir.", Toast.LENGTH_LONG).show()
            onOpenPrinterSettings()
            return
        }
        val bytes = EscPosReceiptFormatter.formatPayrollHandoverEscPos(
            data = data,
            widthChars = api.session.printerWidthChars,
        )
        if (!BluetoothPrinterManager.hasBluetoothPermissions(context)) {
            val required = BluetoothPrinterManager.requiredPermissions()
            if (required.isNotEmpty()) {
                pendingPrintBytes = bytes
                btPermissionLauncher.launch(required)
                return
            }
        }
        sendToPrinter(bytes)
    }

    fun closeActiveVoucherSession() {
        val session = activeCaptureSession
        activeCaptureSession = null
        showCameraScanner = false
        voucherScanResult = null
        if (session != null) {
            scope.launch {
                runCatching { api.closeVoucherCaptureSession(session.token) }
            }
        }
    }

    fun startVoucherScan() {
        val runId = runDetail?.run?.id ?: return
        if (creatingScanSession) return
        creatingScanSession = true
        scope.launch {
            try {
                val session = api.createVoucherCaptureSession(runId)
                activeCaptureSession = session
                voucherScanResult = null
                showCameraScanner = true
            } catch (e: Exception) {
                Toast.makeText(
                    context,
                    e.message ?: "No se pudo iniciar la sesión de escaneo.",
                    Toast.LENGTH_LONG,
                ).show()
            } finally {
                creatingScanSession = false
            }
        }
    }

    fun handleVoucherPhoto(file: File) {
        val session = activeCaptureSession
        if (session == null) {
            runCatching { file.delete() }
            showCameraScanner = false
            return
        }
        showCameraScanner = false
        scanningVoucher = true
        scope.launch {
            try {
                val result = api.scanVoucherImage(session.token, file)
                voucherScanResult = result
            } catch (e: Exception) {
                Toast.makeText(
                    context,
                    e.message ?: "No se pudo analizar el voucher. Intenta de nuevo.",
                    Toast.LENGTH_LONG,
                ).show()
                showCameraScanner = true
            } finally {
                runCatching { file.delete() }
                scanningVoucher = false
            }
        }
    }

    LaunchedEffect(periodMonth, refreshTick) {
        loading = runDetail == null || runDetail?.run?.periodMonth != periodMonth.format(MONTH_PARAM_FORMATTER)
        error = null
        try {
            val monthStr = periodMonth.format(MONTH_PARAM_FORMATTER)
            val run = api.ensurePayrollMonthRun(monthStr, 25)
            runDetail = api.getPayrollRunDetail(run.id)
            runCatching { api.getSettings() }.onSuccess { settings = it }
        } catch (e: Exception) {
            error = e.message ?: "Error al cargar la nómina."
        } finally {
            loading = false
        }
    }

    LaunchedEffect(syncRevision) {
        if (syncRevision <= 0) return@LaunchedEffect
        val hadData = runDetail != null
        val hadError = error != null
        if (!hadData) loading = true
        if (hadError) error = null
        try {
            val monthStr = periodMonth.format(MONTH_PARAM_FORMATTER)
            val run = api.ensurePayrollMonthRun(monthStr, 25)
            runDetail = api.getPayrollRunDetail(run.id)
            error = null
            runCatching { api.getSettings() }.onSuccess { settings = it }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (e: Exception) {
            if (!hadData || hadError) {
                error = e.message ?: "Error al cargar la nómina."
            }
        } finally {
            if (!hadData) loading = false
        }
    }

    val filteredQueue = remember(runDetail, search, selectedFilter) {
        val queue = runDetail?.queue.orEmpty()
        val q = search.trim().lowercase()
        queue.filter { item ->
            val statusMatches = selectedFilter == null || item.rowStatus.equals(selectedFilter, ignoreCase = true)
            val queryMatches = q.isEmpty() ||
                item.fullName.lowercase().contains(q) ||
                (item.identification?.lowercase()?.contains(q) == true) ||
                item.cards.any { it.last4.contains(q) || it.bank.lowercase().contains(q) } ||
                item.activeLoans.any { it.loanNumber.toString().contains(q) }
            statusMatches && queryMatches
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(IwmColors.Canvas),
    ) {
        // Top header bar
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "Nómina",
                    fontSize = 21.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = IwmColors.TextPrimary,
                )
                runDetail?.run?.title?.takeIf { it.isNotBlank() }?.let { title ->
                    Text(
                        text = title,
                        fontSize = 11.5.sp,
                        color = IwmColors.TextMuted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            IconButton(
                onClick = { refreshTick++ },
                modifier = Modifier
                    .size(40.dp)
                    .clip(CircleShape)
                    .background(IwmColors.Card),
            ) {
                Icon(
                    imageVector = Icons.Rounded.Refresh,
                    contentDescription = "Actualizar nómina",
                    tint = IwmColors.TextSecondary,
                    modifier = Modifier.size(20.dp),
                )
            }
            Spacer(Modifier.width(8.dp))
            PolymetPrimaryButton(
                text = "Escanear Voucher",
                icon = Icons.Rounded.QrCodeScanner,
                loading = creatingScanSession,
                enabled = runDetail != null && !loading,
                onClick = { startVoucherScan() },
                height = 42.dp,
            )
        }

        // Month switcher
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center,
        ) {
            Surface(
                shape = RoundedCornerShape(999.dp),
                color = IwmColors.Card,
                border = BorderStroke(1.dp, IwmColors.BorderSoft),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 6.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    IconButton(
                        onClick = { periodMonth = periodMonth.minusMonths(1) },
                        modifier = Modifier.size(34.dp),
                    ) {
                        Icon(Icons.Rounded.ChevronLeft, contentDescription = "Mes anterior", tint = IwmColors.TextPrimary)
                    }
                    Text(
                        text = "${SPANISH_MONTHS[periodMonth.monthValue - 1]} ${periodMonth.year}",
                        fontSize = 14.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = IwmColors.TextPrimary,
                    )
                    IconButton(
                        onClick = { periodMonth = periodMonth.plusMonths(1) },
                        modifier = Modifier.size(34.dp),
                    ) {
                        Icon(Icons.Rounded.ChevronRight, contentDescription = "Mes siguiente", tint = IwmColors.TextPrimary)
                    }
                }
            }
        }

        when {
            loading && runDetail == null -> LoadingState("Cargando nómina del mes...")
            error != null && runDetail == null -> ErrorState(error.orEmpty()) { refreshTick++ }
            runDetail != null -> {
                val detail = runDetail!!
                val summary = detail.summary
                val displayedPeriodStr = detail.run.periodMonth ?: periodMonth.format(MONTH_PARAM_FORMATTER)
                val isFutureMonth = isFuturePeriodMonth(displayedPeriodStr)
                val currentRdMonth = YearMonth.now(SANTO_DOMINGO_ZONE)

                Column(modifier = Modifier.padding(horizontal = 16.dp)) {
                    if (isFutureMonth) {
                        Spacer(Modifier.height(6.dp))
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = IwmColors.WarningBg,
                            border = BorderStroke(1.dp, IwmColors.WarningSolid.copy(alpha = 0.65f)),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.WarningAmber,
                                    contentDescription = null,
                                    tint = IwmColors.WarningInk,
                                    modifier = Modifier.size(18.dp),
                                )
                                Text(
                                    text = "Nómina adelantada · Estás viendo ${formatPeriodMonthLabel(displayedPeriodStr)} (mes actual: ${formatYearMonthSpanish(currentRdMonth)}).",
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = IwmColors.WarningSolidInk,
                                )
                            }
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                    // Read-only KPI Strip
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        PayrollKpiTile(
                            label = "Pendientes",
                            value = "${summary.pendingClients}",
                            valueColor = IwmColors.TextPrimary,
                            modifier = Modifier.weight(0.8f),
                        )
                        PayrollKpiTile(
                            label = "Cobrado",
                            value = formatDop(summary.totalApplied, 0),
                            valueColor = IwmColors.SuccessInk,
                            modifier = Modifier.weight(1.1f),
                        )
                        PayrollKpiTile(
                            label = "Sobrante pend.",
                            value = formatDop(summary.pendingChangeTotal, 0),
                            valueColor = if (summary.pendingChangeTotal > 0.0) IwmColors.WarningInk else IwmColors.TextSecondary,
                            modifier = Modifier.weight(1.1f),
                        )
                    }

                    Spacer(Modifier.height(10.dp))
                    PolymetSearchBar(
                        value = search,
                        onValueChange = { search = it },
                        placeholder = "Buscar cliente, tarjeta o # préstamo...",
                    )
                    Spacer(Modifier.height(8.dp))
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        PAYROLL_FILTERS.forEach { option ->
                            val count = if (option.status == null) {
                                detail.queue.size
                            } else {
                                detail.queue.count { it.rowStatus.equals(option.status, ignoreCase = true) }
                            }
                            FilterPillChip(
                                label = "${option.label} ($count)",
                                selected = selectedFilter == option.status,
                                onClick = { selectedFilter = option.status },
                            )
                        }
                    }
                    Spacer(Modifier.height(10.dp))
                }

                if (filteredQueue.isEmpty()) {
                    EmptyState(
                        title = "Sin clientes en esta vista",
                        subtitle = "Cambia el filtro o busca otro nombre.",
                    )
                } else {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 28.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        if (loading || busyAction) {
                            item(key = "progress") {
                                LinearProgressIndicator(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(999.dp)),
                                    color = IwmColors.ActionPrimary,
                                    trackColor = IwmColors.PrimarySoft,
                                )
                            }
                        }

                        itemsIndexed(
                            items = filteredQueue,
                            key = { _, item -> item.clientId },
                        ) { index, item ->
                            PayrollQueueRowCard(
                                index = index + 1,
                                item = item,
                                busy = busyAction || printing,
                                onOpenClient = { onOpenClient(item.clientId) },
                                onOpenLoan = onOpenLoan,
                                onRevealPin = { card ->
                                    pinTarget = PinDialogTarget(
                                        clientId = item.clientId,
                                        clientName = item.fullName,
                                        card = card,
                                    )
                                },
                                onCollect = { collectTarget = item },
                                onSkip = { skipTarget = item },
                                onDeliverChange = { changeTarget = item },
                                onPrintReceipt = {
                                    val entry = item.entries.lastOrNull()
                                    val data = buildPayrollHandoverData(
                                        companyName = settings.companyName,
                                        runTitle = detail.run.title.ifBlank {
                                            "${SPANISH_MONTHS[periodMonth.monthValue - 1]} ${periodMonth.year}"
                                        },
                                        item = item,
                                        entry = entry,
                                    )
                                    printHandoverReceipt(data)
                                },
                                onVoid = {
                                    val entry = item.entries.lastOrNull()
                                    if (entry != null) {
                                        voidTarget = VoidDialogTarget(entry, item.fullName)
                                    } else {
                                        Toast.makeText(context, "No hay registro para anular.", Toast.LENGTH_SHORT).show()
                                    }
                                },
                                onUnskip = {
                                    busyAction = true
                                    scope.launch {
                                        try {
                                            api.unskipPayrollClient(detail.run.id, item.clientId)
                                            Toast.makeText(context, "Cliente restaurado a pendientes.", Toast.LENGTH_SHORT).show()
                                            refreshTick++
                                        } catch (e: Exception) {
                                            Toast.makeText(context, e.message ?: "No se pudo deshacer.", Toast.LENGTH_LONG).show()
                                        } finally {
                                            busyAction = false
                                        }
                                    }
                                },
                            )
                        }
                    }
                }
            }
        }
    }

    val currentRun = runDetail?.run

    // ─── Quick Collect Dialog ───────────────────────────────────────────────
    val activeCollect = collectTarget
    if (activeCollect != null && currentRun != null) {
        PayrollQuickCollectDialog(
            api = api,
            runId = currentRun.id,
            periodMonth = currentRun.periodMonth ?: periodMonth.format(MONTH_PARAM_FORMATTER),
            item = activeCollect,
            onDismiss = { collectTarget = null },
            onCollected = { entry ->
                collectTarget = null
                refreshTick++
                receiptDialogTitle = "Cobro de nómina registrado"
                handoverReceipt = buildPayrollHandoverData(
                    companyName = settings.companyName,
                    runTitle = currentRun.title.ifBlank {
                        "${SPANISH_MONTHS[periodMonth.monthValue - 1]} ${periodMonth.year}"
                    },
                    item = activeCollect,
                    entry = entry,
                )
            },
        )
    }

    // ─── Deliver Change Confirmation Dialog ─────────────────────────────────
    val activeChange = changeTarget
    if (activeChange != null && currentRun != null) {
        val pendingEntry = activeChange.entries.lastOrNull {
            it.changeStatus.equals("PENDING", ignoreCase = true) || it.changeAmount > 0.0
        } ?: activeChange.entries.lastOrNull()

        if (pendingEntry != null) {
            DeliverChangeConfirmDialog(
                item = activeChange,
                entry = pendingEntry,
                submitting = busyAction,
                onDismiss = { if (!busyAction) changeTarget = null },
                onConfirm = {
                    busyAction = true
                    scope.launch {
                        try {
                            val updatedEntry = api.deliverPayrollChange(pendingEntry.id)
                            changeTarget = null
                            refreshTick++
                            Toast.makeText(context, "Sobrante entregado.", Toast.LENGTH_SHORT).show()
                            receiptDialogTitle = "Sobrante entregado"
                            handoverReceipt = buildPayrollHandoverData(
                                companyName = settings.companyName,
                                runTitle = currentRun.title.ifBlank {
                                    "${SPANISH_MONTHS[periodMonth.monthValue - 1]} ${periodMonth.year}"
                                },
                                item = activeChange,
                                entry = updatedEntry,
                            )
                        } catch (e: Exception) {
                            Toast.makeText(context, e.message ?: "No se pudo entregar el sobrante.", Toast.LENGTH_LONG).show()
                        } finally {
                            busyAction = false
                        }
                    }
                },
            )
        } else {
            changeTarget = null
        }
    }

    // ─── Skip ("No pagó") Confirm Dialog ────────────────────────────────────
    val activeSkip = skipTarget
    if (activeSkip != null && currentRun != null) {
        SimpleConfirmDialog(
            title = "Marcar como «No pagó»",
            message = "¿Confirmas marcar a ${activeSkip.fullName} como no pagó en esta nómina?",
            confirmLabel = "Marcar no pagó",
            confirmColor = IwmColors.DangerSolid,
            busy = busyAction,
            onDismiss = { if (!busyAction) skipTarget = null },
            onConfirm = {
                busyAction = true
                scope.launch {
                    try {
                        api.skipPayrollClient(currentRun.id, activeSkip.clientId, todayIsoDate())
                        skipTarget = null
                        Toast.makeText(context, "Marcado como no pagó.", Toast.LENGTH_SHORT).show()
                        refreshTick++
                    } catch (e: Exception) {
                        Toast.makeText(context, e.message ?: "No se pudo actualizar.", Toast.LENGTH_LONG).show()
                    } finally {
                        busyAction = false
                    }
                }
            },
        )
    }

    // ─── Void Entry Dialog ──────────────────────────────────────────────────
    val activeVoid = voidTarget
    if (activeVoid != null) {
        VoidPayrollEntryDialog(
            target = activeVoid,
            busy = busyAction,
            onDismiss = { if (!busyAction) voidTarget = null },
            onConfirm = { reason ->
                busyAction = true
                scope.launch {
                    try {
                        api.voidPayrollEntry(activeVoid.entry.id, reason)
                        voidTarget = null
                        Toast.makeText(context, "Registro anulado.", Toast.LENGTH_SHORT).show()
                        refreshTick++
                    } catch (e: Exception) {
                        Toast.makeText(context, e.message ?: "No se pudo anular el registro.", Toast.LENGTH_LONG).show()
                    } finally {
                        busyAction = false
                    }
                }
            },
        )
    }

    // ─── Reveal Card PIN Dialog ─────────────────────────────────────────────
    val activePin = pinTarget
    if (activePin != null) {
        RevealCardPinDialog(
            api = api,
            target = activePin,
            onDismiss = { pinTarget = null },
        )
    }

    // ─── Handover Receipt Ready Dialog ──────────────────────────────────────
    val activeReceipt = handoverReceipt
    if (activeReceipt != null) {
        PayrollReceiptReadyDialog(
            title = receiptDialogTitle,
            data = activeReceipt,
            printing = printing,
            isOfficePcMode = api.session.isOfficePcPrintMode(),
            hasPrinterConfigured = api.session.isOfficePcPrintMode() || !api.session.printerAddress.isNullOrBlank(),
            onPrint = { printHandoverReceipt(activeReceipt) },
            onOpenPrinterSettings = {
                handoverReceipt = null
                onOpenPrinterSettings()
            },
            onDone = { handoverReceipt = null },
        )
    }

    // ─── Native CameraX Voucher Scanner ─────────────────────────────────────
    if (showCameraScanner) {
        CameraVoucherScannerDialog(
            title = "Escanear Voucher",
            subtitle = "Enfoca el comprobante de retiro dentro del marco",
            onPhotoCaptured = { file -> handleVoucherPhoto(file) },
            onDismiss = { closeActiveVoucherSession() },
        )
    }

    if (scanningVoucher) {
        Dialog(onDismissRequest = {}) {
            Surface(
                shape = RoundedCornerShape(22.dp),
                color = IwmColors.Card,
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 24.dp, vertical = 22.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    CircularProgressIndicator(
                        color = IwmColors.ActionPrimary,
                        strokeWidth = 3.dp,
                        modifier = Modifier.size(28.dp),
                    )
                    Column {
                        Text(
                            text = "Analizando voucher...",
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Bold,
                            color = IwmColors.TextPrimary,
                        )
                        Text(
                            text = "Extrayendo banco, tarjeta y monto con IA",
                            fontSize = 12.sp,
                            color = IwmColors.TextMuted,
                        )
                    }
                }
            }
        }
    }

    val scanResult = voucherScanResult
    val session = activeCaptureSession
    if (scanResult != null && session != null) {
        VoucherReviewDialog(
            api = api,
            sessionToken = session.token,
            result = scanResult,
            onRescan = {
                voucherScanResult = null
                showCameraScanner = true
            },
            onCancel = { closeActiveVoucherSession() },
            onConfirmed = {
                voucherScanResult = null
                val tokenToClose = session.token
                activeCaptureSession = null
                scope.launch {
                    runCatching { api.closeVoucherCaptureSession(tokenToClose) }
                }
                Toast.makeText(context, "Voucher confirmado y listo para cobrar.", Toast.LENGTH_SHORT).show()
                refreshTick++
            },
        )
    }
}

@Composable
private fun PayrollKpiTile(
    label: String,
    value: String,
    valueColor: Color,
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(18.dp),
        color = IwmColors.Card,
        border = BorderStroke(1.dp, IwmColors.BorderSoft.copy(alpha = 0.7f)),
    ) {
        Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp)) {
            Text(
                text = label,
                fontSize = 10.5.sp,
                fontWeight = FontWeight.SemiBold,
                color = IwmColors.TextMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.height(2.dp))
            Text(
                text = value,
                fontSize = 14.5.sp,
                fontWeight = FontWeight.ExtraBold,
                color = valueColor,
                style = androidx.compose.ui.text.TextStyle(fontFeatureSettings = "tnum"),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun PayrollQueueRowCard(
    index: Int,
    item: PayrollQueueClient,
    busy: Boolean,
    onOpenClient: () -> Unit,
    onOpenLoan: (String) -> Unit,
    onRevealPin: (ClientCardSummary) -> Unit,
    onCollect: () -> Unit,
    onSkip: () -> Unit,
    onDeliverChange: () -> Unit,
    onPrintReceipt: () -> Unit,
    onVoid: () -> Unit,
    onUnskip: () -> Unit,
) {
    val (statusLabel, statusBg, statusInk) = when (item.rowStatus.uppercase()) {
        "PENDING_COLLECTION" -> Triple("Pendiente", IwmColors.InfoBg, IwmColors.InfoInk)
        "PENDING_CHANGE" -> Triple("Sobrante", IwmColors.WarningBg, IwmColors.WarningInk)
        "COMPLETED" -> Triple("Completado", IwmColors.SuccessBg, IwmColors.SuccessInk)
        "SKIPPED" -> Triple("No pagó", IwmColors.DangerBg, IwmColors.DangerInk)
        else -> Triple(item.rowStatus, IwmColors.SurfaceMuted, IwmColors.TextSecondary)
    }

    val primaryCard = item.cards.firstOrNull { it.active } ?: item.cards.firstOrNull()
    val voucher = item.voucherDraft

    PolymetCard(padding = 14.dp) {
        // Header row: #idx + Name + Status pill
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(28.dp)
                    .clip(CircleShape)
                    .background(IwmColors.SurfaceSubtle),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = "$index",
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = IwmColors.TextSecondary,
                )
            }
            Spacer(Modifier.width(9.dp))
            Text(
                text = item.fullName.ifBlank { "Cliente #${item.clientId}" },
                fontSize = 14.5.sp,
                fontWeight = FontWeight.Bold,
                color = IwmColors.TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(6.dp))
                    .clickable(onClick = onOpenClient),
            )
            Spacer(Modifier.width(8.dp))
            StatusPill(text = statusLabel, backgroundColor = statusBg, textColor = statusInk)
        }

        // Card chip + Ver PIN
        if (primaryCard != null || voucher != null) {
            Spacer(Modifier.height(8.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (primaryCard != null) {
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = IwmColors.SurfaceSubtle,
                        border = BorderStroke(1.dp, IwmColors.BorderSoft),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.CreditCard,
                                contentDescription = null,
                                tint = IwmColors.TextSecondary,
                                modifier = Modifier.size(13.dp),
                            )
                            Text(
                                text = "${primaryCard.bank.ifBlank { "Tarjeta" }} •••• ${primaryCard.last4}",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                color = IwmColors.TextSecondary,
                            )
                        }
                    }
                    if (primaryCard.hasPin) {
                        Surface(
                            shape = RoundedCornerShape(999.dp),
                            color = IwmColors.VioletBg,
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .clickable { onRevealPin(primaryCard) },
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Lock,
                                    contentDescription = null,
                                    tint = IwmColors.VioletInk,
                                    modifier = Modifier.size(12.dp),
                                )
                                Text(
                                    text = "Ver PIN",
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = IwmColors.VioletInk,
                                )
                            }
                        }
                    }
                }
                if (voucher != null) {
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = IwmColors.PrimarySoft,
                        border = BorderStroke(1.dp, IwmColors.PrimaryBorder),
                    ) {
                        Text(
                            text = "Voucher ${formatDop(voucher.amount, 0)}",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            color = IwmColors.BrandInk,
                            modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
                        )
                    }
                }
            }
        }

        // Amount + Loan chips
        Spacer(Modifier.height(10.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column {
                val (amountLabel, amountValue, amountColor) = when (item.rowStatus.uppercase()) {
                    "PENDING_CHANGE" -> Triple("Sobrante pendiente", item.pendingChangeInRun, IwmColors.WarningInk)
                    "COMPLETED" -> Triple("Aplicado", item.appliedInRun.takeIf { it > 0.0 } ?: item.withdrawnInRun, IwmColors.SuccessInk)
                    "SKIPPED" -> Triple("Esperado", item.expectedTotal, IwmColors.TextMuted)
                    else -> Triple("A cobrar", item.remainingToCollect, IwmColors.TextPrimary)
                }
                Text(
                    text = amountLabel,
                    fontSize = 10.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = IwmColors.TextMuted,
                )
                MoneyText(amount = amountValue, fontSize = 16.sp, color = amountColor)
            }

            if (item.activeLoans.isNotEmpty()) {
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    item.activeLoans.forEach { loan ->
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = if (loan.coveredInRun) IwmColors.SuccessBg else IwmColors.PrimarySoft,
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .clickable { onOpenLoan(loan.id) },
                        ) {
                            Text(
                                text = "#${loan.loanNumber}",
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = if (loan.coveredInRun) IwmColors.SuccessInk else IwmColors.BrandInk,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                            )
                        }
                    }
                }
            }
        }

        Spacer(Modifier.height(10.dp))
        HorizontalDivider(color = IwmColors.BorderSoft.copy(alpha = 0.7f))
        Spacer(Modifier.height(10.dp))

        // Action row per state
        when (item.rowStatus.uppercase()) {
            "PENDING_COLLECTION" -> {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    PolymetPrimaryButton(
                        text = "Cobrar",
                        icon = Icons.Rounded.Payments,
                        enabled = !busy,
                        onClick = onCollect,
                        height = 40.dp,
                        modifier = Modifier.weight(1.5f),
                    )
                    PolymetSecondaryButton(
                        text = "No pagó",
                        icon = Icons.Rounded.Block,
                        enabled = !busy,
                        onClick = onSkip,
                        height = 40.dp,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
            "PENDING_CHANGE" -> {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    PolymetPrimaryButton(
                        text = "Entregar sobrante",
                        icon = Icons.Rounded.Payments,
                        enabled = !busy,
                        containerColor = IwmColors.WarningSolid,
                        contentColor = IwmColors.WarningSolidInk,
                        onClick = onDeliverChange,
                        height = 40.dp,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
            "COMPLETED" -> {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    PolymetSecondaryButton(
                        text = "Comprobante",
                        icon = Icons.Rounded.Print,
                        enabled = !busy,
                        onClick = onPrintReceipt,
                        height = 40.dp,
                        modifier = Modifier.weight(1.3f),
                    )
                    PolymetSecondaryButton(
                        text = "Anular",
                        icon = Icons.Rounded.DeleteOutline,
                        enabled = !busy && item.entries.isNotEmpty(),
                        onClick = onVoid,
                        height = 40.dp,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
            "SKIPPED" -> {
                PolymetSecondaryButton(
                    text = "Deshacer",
                    icon = Icons.Rounded.Undo,
                    enabled = !busy,
                    onClick = onUnskip,
                    height = 40.dp,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

@Composable
private fun PayrollQuickCollectDialog(
    api: IwmApiClient,
    runId: String,
    periodMonth: String?,
    item: PayrollQueueClient,
    onDismiss: () -> Unit,
    onCollected: (PayrollEntryItem) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val syncRevision by api.syncRevision.collectAsState()

    val isFutureMonth = remember(periodMonth) { isFuturePeriodMonth(periodMonth) }
    val currentRdMonth = remember { YearMonth.now(SANTO_DOMINGO_ZONE) }

    val uncoveredLoans = remember(item) {
        item.activeLoans.filter { !it.coveredInRun }.ifEmpty { item.activeLoans }
    }
    val totalToApply = remember(uncoveredLoans, item) {
        val sum = uncoveredLoans.sumOf { it.nextInstallmentAmount.coerceAtLeast(0.0) }
        payrollRoundCents(if (sum > 0.0) sum else item.remainingToCollect.coerceAtLeast(0.0))
    }
    val defaultWithdrawn = remember(item, totalToApply) {
        payrollRoundCents(
            item.voucherDraft?.amount?.takeIf { it > 0.0 }
                ?: item.remainingToCollect.takeIf { it > 0.0 }
                ?: totalToApply
        )
    }

    var withdrawnText by remember { mutableStateOf(payrollFormatInput(defaultWithdrawn)) }
    var selectedCardId by remember {
        mutableStateOf(item.voucherDraft?.cardId ?: item.cards.firstOrNull { it.active }?.id ?: item.cards.firstOrNull()?.id)
    }
    var notesText by remember { mutableStateOf("") }
    var submitting by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    var showAdvanceConfirm by remember { mutableStateOf(false) }
    var detailLoanTarget by remember { mutableStateOf<PayrollQueueLoan?>(null) }

    val withdrawn = payrollParseAmount(withdrawnText) ?: 0.0
    val allocated = remember(withdrawn, uncoveredLoans) {
        var remaining = withdrawn.coerceAtLeast(0.0)
        uncoveredLoans.mapNotNull { loan ->
            val target = loan.nextInstallmentAmount.coerceAtLeast(0.0)
            if (target <= 0.0 || remaining <= 0.009) return@mapNotNull null
            val apply = payrollRoundCents(minOf(target, remaining))
            remaining = payrollRoundCents((remaining - apply).coerceAtLeast(0.0))
            CreatePayrollEntryLoanItem(loanId = loan.id, amount = apply, applicationMode = "AUTOMATIC")
        }
    }
    val appliedTotal = payrollRoundCents(allocated.sumOf { it.amount })
    val diff = payrollRoundCents(withdrawn - totalToApply)

    fun submitPayrollEntry() {
        errorMsg = null
        submitting = true
        scope.launch {
            try {
                val roundedLoans = allocated.map { it.copy(amount = payrollRoundCents(it.amount)) }
                val entry = api.createPayrollEntry(
                    runId = runId,
                    req = CreatePayrollEntryRequest(
                        clientId = item.clientId,
                        cardId = selectedCardId,
                        withdrawnAmount = payrollRoundCents(withdrawn),
                        withdrawnDate = todayIsoDate(),
                        loans = roundedLoans,
                        notes = notesText.trim().ifBlank { null },
                    ),
                )
                Toast.makeText(context, "Cobro de nómina registrado.", Toast.LENGTH_SHORT).show()
                onCollected(entry)
            } catch (e: Exception) {
                errorMsg = e.message ?: "No se pudo registrar el cobro."
            } finally {
                submitting = false
            }
        }
    }

    Dialog(
        onDismissRequest = { if (!submitting) onDismiss() },
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 20.dp)
                .heightIn(max = 680.dp),
            shape = RoundedCornerShape(26.dp),
            color = IwmColors.Card,
            shadowElevation = 8.dp,
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = 20.dp, end = 12.dp, top = 16.dp, bottom = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Cobrar en nómina",
                            fontSize = 18.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = IwmColors.TextPrimary,
                        )
                        Text(
                            text = "${item.fullName} · A cobrar ${formatDop(totalToApply)}",
                            fontSize = 12.sp,
                            color = IwmColors.TextMuted,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    IconButton(onClick = { if (!submitting) onDismiss() }) {
                        Icon(Icons.Rounded.Close, contentDescription = "Cerrar", tint = IwmColors.TextSecondary)
                    }
                }
                HorizontalDivider(color = IwmColors.BorderSoft)

                Column(
                    modifier = Modifier
                        .weight(1f, fill = false)
                        .verticalScroll(rememberScrollState())
                        .padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    if (isFutureMonth) {
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = IwmColors.WarningBg,
                            border = BorderStroke(1.dp, IwmColors.WarningSolid.copy(alpha = 0.65f)),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.WarningAmber,
                                    contentDescription = null,
                                    tint = IwmColors.WarningInk,
                                    modifier = Modifier.size(18.dp),
                                )
                                Text(
                                    text = "Estás cobrando en nómina adelantada (${formatPeriodMonthLabel(periodMonth)}). Mes actual: ${formatYearMonthSpanish(currentRdMonth)}.",
                                    color = IwmColors.WarningSolidInk,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Medium,
                                )
                            }
                        }
                    }

                    if (item.voucherDraft != null) {
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = IwmColors.PrimarySoft,
                            border = BorderStroke(1.dp, IwmColors.PrimaryBorder),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = "Monto precargado desde voucher escaneado: ${formatDop(item.voucherDraft.amount)}",
                                color = IwmColors.BrandInk,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.padding(10.dp),
                            )
                        }
                    }

                    OutlinedTextField(
                        value = withdrawnText,
                        onValueChange = { withdrawnText = it },
                        label = { Text("Monto retirado (RD$)") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        shape = RoundedCornerShape(14.dp),
                        colors = payrollFieldColors(),
                        modifier = Modifier.fillMaxWidth(),
                    )

                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterPillChip(
                            label = "Exacto (${formatDop(totalToApply, 0)})",
                            selected = abs(withdrawn - totalToApply) < 0.01,
                            onClick = { withdrawnText = payrollFormatInput(totalToApply) },
                        )
                        if (item.voucherDraft != null) {
                            FilterPillChip(
                                label = "Voucher (${formatDop(item.voucherDraft.amount, 0)})",
                                selected = abs(withdrawn - item.voucherDraft.amount) < 0.01,
                                onClick = { withdrawnText = payrollFormatInput(item.voucherDraft.amount) },
                            )
                        }
                    }

                    // Live Sobrante / Faltan preview
                    val (previewLabel, previewAmount, previewBg, previewInk) = when {
                        diff > 0.009 -> Quad("Sobrante a entregar", diff, IwmColors.WarningBg, IwmColors.WarningInk)
                        diff < -0.009 -> Quad("Faltan", abs(diff), IwmColors.DangerBg, IwmColors.DangerInk)
                        else -> Quad("Cuadra exacto", 0.0, IwmColors.SuccessBg, IwmColors.SuccessInk)
                    }
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = previewBg,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 14.dp, vertical = 10.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(previewLabel, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, color = previewInk)
                            Text(
                                text = if (abs(diff) < 0.01) formatDop(appliedTotal) else formatDop(previewAmount),
                                fontSize = 14.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = previewInk,
                                style = androidx.compose.ui.text.TextStyle(fontFeatureSettings = "tnum"),
                            )
                        }
                    }

                    // Card picker
                    if (item.cards.isNotEmpty()) {
                        Text("Tarjeta", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = IwmColors.TextSecondary)
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            item.cards.forEach { card ->
                                FilterPillChip(
                                    label = "${card.bank.ifBlank { "Tarjeta" }} •••• ${card.last4}",
                                    selected = selectedCardId == card.id,
                                    onClick = { selectedCardId = card.id },
                                )
                            }
                        }
                    }

                    // Loan cards with key details + Ver detalle
                    if (uncoveredLoans.isNotEmpty()) {
                        Text("Préstamos a aplicar", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = IwmColors.TextSecondary)
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            uncoveredLoans.forEach { loan ->
                                val applied = allocated.firstOrNull { it.loanId == loan.id }?.amount ?: 0.0
                                val (statusText, statusBg, statusInk) = payrollLoanStatusBadge(loan)
                                val metaSubtitle = buildList {
                                    add(formatInterestTypeSpanish(loan.interestType))
                                    add(formatPaymentFreqSpanish(loan.paymentFreq))
                                    loan.portfolioName?.takeIf { it.isNotBlank() }?.let { add(it) }
                                }.joinToString(" · ")

                                Surface(
                                    shape = RoundedCornerShape(14.dp),
                                    color = IwmColors.SurfaceSubtle,
                                    border = BorderStroke(1.dp, IwmColors.BorderSoft),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Column(
                                        modifier = Modifier.padding(12.dp),
                                        verticalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                        ) {
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                modifier = Modifier.weight(1f),
                                            ) {
                                                Text(
                                                    text = "#${loan.loanNumber}",
                                                    fontSize = 14.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                    color = IwmColors.TextPrimary,
                                                )
                                                StatusPill(
                                                    text = statusText,
                                                    backgroundColor = statusBg,
                                                    textColor = statusInk,
                                                )
                                            }
                                            TextButton(
                                                onClick = { detailLoanTarget = loan },
                                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp),
                                                modifier = Modifier.height(28.dp),
                                            ) {
                                                Icon(
                                                    imageVector = Icons.Rounded.Visibility,
                                                    contentDescription = null,
                                                    tint = IwmColors.BrandInk,
                                                    modifier = Modifier.size(14.dp),
                                                )
                                                Spacer(Modifier.width(4.dp))
                                                Text(
                                                    text = "Ver detalle",
                                                    fontSize = 11.5.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                    color = IwmColors.BrandInk,
                                                )
                                            }
                                        }

                                        Text(
                                            text = metaSubtitle,
                                            fontSize = 11.5.sp,
                                            color = IwmColors.TextMuted,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )

                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        ) {
                                            LoanMiniMetric(
                                                label = "Saldo",
                                                value = formatDop(loan.balance, 0),
                                                valueColor = IwmColors.TextPrimary,
                                                modifier = Modifier.weight(1f),
                                            )
                                            LoanMiniMetric(
                                                label = "Cuota",
                                                value = formatDop(loan.nextInstallmentAmount, 0),
                                                valueColor = IwmColors.TextPrimary,
                                                modifier = Modifier.weight(1f),
                                            )
                                            if (loan.overdueAmount > 0.0) {
                                                LoanMiniMetric(
                                                    label = "Atraso",
                                                    value = formatDop(loan.overdueAmount, 0),
                                                    valueColor = IwmColors.DangerInk,
                                                    modifier = Modifier.weight(1f),
                                                )
                                            } else {
                                                LoanMiniMetric(
                                                    label = "Aplicar",
                                                    value = formatDop(applied, 0),
                                                    valueColor = if (applied > 0.0) IwmColors.BrandInk else IwmColors.TextMuted,
                                                    modifier = Modifier.weight(1f),
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    OutlinedTextField(
                        value = notesText,
                        onValueChange = { notesText = it },
                        label = { Text("Notas (opcional)") },
                        maxLines = 2,
                        shape = RoundedCornerShape(14.dp),
                        colors = payrollFieldColors(),
                        modifier = Modifier.fillMaxWidth(),
                    )

                    if (!errorMsg.isNullOrBlank()) {
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = IwmColors.DangerBg,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = errorMsg.orEmpty(),
                                color = IwmColors.DangerInk,
                                fontSize = 12.5.sp,
                                modifier = Modifier.padding(12.dp),
                            )
                        }
                    }
                }

                HorizontalDivider(color = IwmColors.BorderSoft)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 20.dp, vertical = 14.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    PolymetSecondaryButton(
                        text = "Cancelar",
                        enabled = !submitting,
                        onClick = onDismiss,
                        modifier = Modifier.weight(1f),
                    )
                    PolymetPrimaryButton(
                        text = "Confirmar cobro",
                        icon = Icons.Rounded.CheckCircle,
                        loading = submitting,
                        onClick = {
                            if (withdrawn <= 0.0) {
                                errorMsg = "Ingresa un monto retirado mayor a 0."
                                return@PolymetPrimaryButton
                            }
                            if (allocated.isEmpty()) {
                                errorMsg = "No hay préstamos con cuota pendiente para aplicar este cobro."
                                return@PolymetPrimaryButton
                            }
                            if (isFutureMonth) {
                                showAdvanceConfirm = true
                            } else {
                                submitPayrollEntry()
                            }
                        },
                        modifier = Modifier.weight(1.4f),
                    )
                }
            }
        }
    }

    if (showAdvanceConfirm) {
        AlertDialog(
            onDismissRequest = { showAdvanceConfirm = false },
            containerColor = IwmColors.Card,
            title = {
                Text(
                    text = "Cobro en nómina adelantada",
                    fontSize = 17.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = IwmColors.TextPrimary,
                )
            },
            text = {
                Text(
                    text = "Estás registrando un cobro en la nómina de ${formatPeriodMonthLabel(periodMonth)}, pero el mes actual es ${formatYearMonthSpanish(currentRdMonth)}. Se aplicará como pago adelantado a los préstamos del cliente. ¿Deseas continuar?",
                    fontSize = 13.sp,
                    color = IwmColors.TextSecondary,
                )
            },
            dismissButton = {
                TextButton(onClick = { showAdvanceConfirm = false }) {
                    Text("Cancelar", color = IwmColors.TextSecondary, fontWeight = FontWeight.Medium)
                }
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        showAdvanceConfirm = false
                        submitPayrollEntry()
                    },
                ) {
                    Text("Sí, cobrar adelantado", color = IwmColors.WarningInk, fontWeight = FontWeight.SemiBold)
                }
            },
        )
    }

    val activeDetailLoan = detailLoanTarget
    if (activeDetailLoan != null) {
        PayrollLoanQuickDetailDialog(
            api = api,
            loanSummary = activeDetailLoan,
            onDismiss = { detailLoanTarget = null },
        )
    }
}

@Composable
private fun LoanMiniMetric(
    label: String,
    value: String,
    valueColor: Color,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier) {
        Text(
            text = label,
            fontSize = 10.5.sp,
            color = IwmColors.TextMuted,
            maxLines = 1,
        )
        Text(
            text = value,
            fontSize = 12.5.sp,
            fontWeight = FontWeight.SemiBold,
            color = valueColor,
            style = androidx.compose.ui.text.TextStyle(fontFeatureSettings = "tnum"),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun PayrollLoanQuickDetailDialog(
    api: IwmApiClient,
    loanSummary: PayrollQueueLoan,
    onDismiss: () -> Unit,
) {
    var loading by remember { mutableStateOf(true) }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    var detail by remember { mutableStateOf<LoanDetail?>(null) }

    LaunchedEffect(loanSummary.id) {
        loading = true
        errorMsg = null
        runCatching { api.getLoan(loanSummary.id) }
            .onSuccess {
                detail = it
                loading = false
            }
            .onFailure {
                errorMsg = it.message ?: "No se pudo cargar el detalle del préstamo."
                loading = false
            }
    }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp, vertical = 24.dp)
                .heightIn(max = 560.dp),
            shape = RoundedCornerShape(24.dp),
            color = IwmColors.Card,
            shadowElevation = 8.dp,
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = 20.dp, end = 12.dp, top = 16.dp, bottom = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Préstamo #${loanSummary.loanNumber}",
                            fontSize = 17.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = IwmColors.TextPrimary,
                        )
                        detail?.product?.name?.takeIf { it.isNotBlank() }?.let { prod ->
                            Text(prod, fontSize = 12.sp, color = IwmColors.TextMuted)
                        }
                    }
                    IconButton(onClick = onDismiss) {
                        Icon(Icons.Rounded.Close, contentDescription = "Cerrar", tint = IwmColors.TextSecondary)
                    }
                }
                HorizontalDivider(color = IwmColors.BorderSoft)

                when {
                    loading -> {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(36.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            CircularProgressIndicator(color = IwmColors.ActionPrimary, strokeWidth = 2.5.dp)
                        }
                    }
                    errorMsg != null -> {
                        Column(
                            modifier = Modifier.padding(20.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(errorMsg.orEmpty(), fontSize = 13.sp, color = IwmColors.DangerInk)
                        }
                    }
                    detail != null -> {
                        val loan = detail!!
                        Column(
                            modifier = Modifier
                                .weight(1f, fill = false)
                                .verticalScroll(rememberScrollState())
                                .padding(20.dp),
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Surface(
                                shape = RoundedCornerShape(14.dp),
                                color = IwmColors.SurfaceSubtle,
                                border = BorderStroke(1.dp, IwmColors.BorderSoft),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(
                                    modifier = Modifier.padding(14.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    QuickDetailRow("Capital prestado", formatDop(loan.principal))
                                    QuickDetailRow("Saldo actual", formatDop(loan.balance), IwmColors.BrandInk)
                                    QuickDetailRow("Tasa de interés", "${loan.interestRate}% · ${formatInterestTypeSpanish(loan.interestType)}")
                                    QuickDetailRow("Frecuencia", formatPaymentFreqSpanish(loan.paymentFreq))
                                    val progressLabel = if (loan.totalInstallments > 0) {
                                        "${loan.paidInstallments} / ${loan.totalInstallments} cuotas (${loan.paymentProgress.toInt()}%)"
                                    } else {
                                        "${loan.paidInstallments} cuotas pagadas"
                                    }
                                    QuickDetailRow("Progreso", progressLabel)
                                    QuickDetailRow("Próximo pago", formatShortDate(loan.nextPaymentDate))
                                }
                            }

                            if (loan.payments.isNotEmpty()) {
                                Text(
                                    text = "Últimos pagos",
                                    fontSize = 12.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = IwmColors.TextSecondary,
                                )
                                Surface(
                                    shape = RoundedCornerShape(14.dp),
                                    color = IwmColors.Card,
                                    border = BorderStroke(1.dp, IwmColors.BorderSoft),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Column {
                                        loan.payments.take(5).forEachIndexed { idx, pmt ->
                                            if (idx > 0) HorizontalDivider(color = IwmColors.BorderSoft.copy(alpha = 0.7f))
                                            Row(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                                horizontalArrangement = Arrangement.SpaceBetween,
                                                verticalAlignment = Alignment.CenterVertically,
                                            ) {
                                                Column {
                                                    Text(
                                                        text = formatShortDate(pmt.paymentDate),
                                                        fontSize = 12.5.sp,
                                                        fontWeight = FontWeight.Medium,
                                                        color = IwmColors.TextPrimary,
                                                    )
                                                    pmt.paymentMethod?.takeIf { it.isNotBlank() }?.let { method ->
                                                        Text(method, fontSize = 11.sp, color = IwmColors.TextMuted)
                                                    }
                                                }
                                                Text(
                                                    text = formatDop(pmt.amount),
                                                    fontSize = 13.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                    color = IwmColors.SuccessInk,
                                                    style = androidx.compose.ui.text.TextStyle(fontFeatureSettings = "tnum"),
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                HorizontalDivider(color = IwmColors.BorderSoft)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 20.dp, vertical = 12.dp),
                    horizontalArrangement = Arrangement.End,
                ) {
                    PolymetSecondaryButton(text = "Cerrar", onClick = onDismiss)
                }
            }
        }
    }
}

@Composable
private fun QuickDetailRow(
    label: String,
    value: String,
    valueColor: Color = IwmColors.TextPrimary,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, fontSize = 12.sp, color = IwmColors.TextMuted)
        Text(
            text = value,
            fontSize = 12.5.sp,
            fontWeight = FontWeight.SemiBold,
            color = valueColor,
            style = androidx.compose.ui.text.TextStyle(fontFeatureSettings = "tnum"),
        )
    }
}

@Composable
private fun DeliverChangeConfirmDialog(
    item: PayrollQueueClient,
    entry: PayrollEntryItem,
    submitting: Boolean,
    onDismiss: () -> Unit,
    onConfirm: () -> Unit,
) {
    val changeAmount = entry.changeAmount.takeIf { it > 0.0 } ?: item.pendingChangeInRun
    Dialog(onDismissRequest = onDismiss) {
        Surface(
            shape = RoundedCornerShape(26.dp),
            color = IwmColors.Card,
            shadowElevation = 8.dp,
        ) {
            Column(modifier = Modifier.padding(22.dp)) {
                Text(
                    text = "Entregar sobrante",
                    fontSize = 18.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = IwmColors.TextPrimary,
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    text = item.fullName,
                    fontSize = 13.sp,
                    color = IwmColors.TextMuted,
                )
                Spacer(Modifier.height(14.dp))
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = IwmColors.WarningBg,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text("Retirado", fontSize = 12.sp, color = IwmColors.WarningInk)
                            Text(formatDop(entry.withdrawnAmount), fontSize = 12.5.sp, fontWeight = FontWeight.Bold, color = IwmColors.WarningInk)
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text("Aplicado", fontSize = 12.sp, color = IwmColors.WarningInk)
                            Text(formatDop(entry.appliedTotal), fontSize = 12.5.sp, fontWeight = FontWeight.Bold, color = IwmColors.WarningInk)
                        }
                        HorizontalDivider(color = IwmColors.WarningInk.copy(alpha = 0.25f))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text("A entregar", fontSize = 13.5.sp, fontWeight = FontWeight.ExtraBold, color = IwmColors.WarningSolidInk)
                            Text(formatDop(changeAmount), fontSize = 16.sp, fontWeight = FontWeight.ExtraBold, color = IwmColors.WarningSolidInk)
                        }
                    }
                }
                Spacer(Modifier.height(18.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    PolymetSecondaryButton(
                        text = "Cancelar",
                        enabled = !submitting,
                        onClick = onDismiss,
                        modifier = Modifier.weight(1f),
                    )
                    PolymetPrimaryButton(
                        text = "Confirmar entrega",
                        loading = submitting,
                        containerColor = IwmColors.WarningSolid,
                        contentColor = IwmColors.WarningSolidInk,
                        onClick = onConfirm,
                        modifier = Modifier.weight(1.35f),
                    )
                }
            }
        }
    }
}

@Composable
private fun PayrollReceiptReadyDialog(
    title: String,
    data: PayrollHandoverPrintData,
    printing: Boolean,
    isOfficePcMode: Boolean,
    hasPrinterConfigured: Boolean,
    onPrint: () -> Unit,
    onOpenPrinterSettings: () -> Unit,
    onDone: () -> Unit,
) {
    Dialog(onDismissRequest = onDone) {
        Surface(
            shape = RoundedCornerShape(26.dp),
            color = IwmColors.Card,
            shadowElevation = 8.dp,
        ) {
            Column(
                modifier = Modifier.padding(22.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                IconMedallion(
                    icon = Icons.Rounded.ReceiptLong,
                    backgroundColor = IwmColors.PrimarySoft,
                    iconTint = IwmColors.BrandInk,
                    size = 54.dp,
                    iconSize = 26.dp,
                )
                Spacer(Modifier.height(12.dp))
                Text(
                    text = title,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = IwmColors.TextPrimary,
                    textAlign = TextAlign.Center,
                )
                Text(
                    text = "${data.clientName} · ${data.bankCard}",
                    fontSize = 12.5.sp,
                    color = IwmColors.TextMuted,
                    textAlign = TextAlign.Center,
                )
                Spacer(Modifier.height(14.dp))
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = IwmColors.SurfaceSubtle,
                    border = BorderStroke(1.dp, IwmColors.BorderSoft),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("Retirado", fontSize = 12.5.sp, color = IwmColors.TextSecondary)
                            Text(formatDop(data.withdrawnAmount), fontSize = 13.sp, fontWeight = FontWeight.Bold, color = IwmColors.TextPrimary)
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("Aplicado", fontSize = 12.5.sp, color = IwmColors.TextSecondary)
                            Text(formatDop(data.appliedTotal), fontSize = 13.sp, fontWeight = FontWeight.Bold, color = IwmColors.SuccessInk)
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("Devolución / cambio", fontSize = 12.5.sp, color = IwmColors.TextSecondary)
                            Text(formatDop(data.changeAmount), fontSize = 14.sp, fontWeight = FontWeight.ExtraBold, color = IwmColors.WarningInk)
                        }
                    }
                }
                Spacer(Modifier.height(18.dp))
                PolymetPrimaryButton(
                    text = when {
                        isOfficePcMode -> "Imprimir en PC de oficina"
                        hasPrinterConfigured -> "Imprimir comprobante (Bluetooth)"
                        else -> "Configurar impresora"
                    },
                    icon = Icons.Rounded.Print,
                    loading = printing,
                    onClick = if (isOfficePcMode || hasPrinterConfigured) onPrint else onOpenPrinterSettings,
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(8.dp))
                PolymetSecondaryButton(
                    text = "Listo",
                    onClick = onDone,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

@Composable
private fun VoidPayrollEntryDialog(
    target: VoidDialogTarget,
    busy: Boolean,
    onDismiss: () -> Unit,
    onConfirm: (String?) -> Unit,
) {
    var reason by remember { mutableStateOf("") }
    Dialog(onDismissRequest = onDismiss) {
        Surface(
            shape = RoundedCornerShape(24.dp),
            color = IwmColors.Card,
            shadowElevation = 8.dp,
        ) {
            Column(modifier = Modifier.padding(22.dp)) {
                Text(
                    text = "Anular cobro",
                    fontSize = 18.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = IwmColors.DangerInk,
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    text = "${target.clientName} · ${formatDop(target.entry.withdrawnAmount)}",
                    fontSize = 13.sp,
                    color = IwmColors.TextSecondary,
                )
                Spacer(Modifier.height(12.dp))
                OutlinedTextField(
                    value = reason,
                    onValueChange = { reason = it },
                    label = { Text("Motivo (opcional)") },
                    maxLines = 2,
                    shape = RoundedCornerShape(14.dp),
                    colors = payrollFieldColors(),
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(16.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                    PolymetSecondaryButton(
                        text = "Cancelar",
                        enabled = !busy,
                        onClick = onDismiss,
                        modifier = Modifier.weight(1f),
                    )
                    PolymetPrimaryButton(
                        text = "Anular",
                        loading = busy,
                        containerColor = IwmColors.DangerSolid,
                        onClick = { onConfirm(reason.trim().ifBlank { null }) },
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }
}

@Composable
private fun SimpleConfirmDialog(
    title: String,
    message: String,
    confirmLabel: String,
    confirmColor: Color = IwmColors.ActionPrimary,
    busy: Boolean = false,
    onDismiss: () -> Unit,
    onConfirm: () -> Unit,
) {
    Dialog(onDismissRequest = onDismiss) {
        Surface(
            shape = RoundedCornerShape(24.dp),
            color = IwmColors.Card,
            shadowElevation = 8.dp,
        ) {
            Column(modifier = Modifier.padding(22.dp)) {
                Text(title, fontSize = 17.sp, fontWeight = FontWeight.ExtraBold, color = IwmColors.TextPrimary)
                Spacer(Modifier.height(6.dp))
                Text(message, fontSize = 13.sp, color = IwmColors.TextSecondary)
                Spacer(Modifier.height(18.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                    PolymetSecondaryButton(
                        text = "Cancelar",
                        enabled = !busy,
                        onClick = onDismiss,
                        modifier = Modifier.weight(1f),
                    )
                    PolymetPrimaryButton(
                        text = confirmLabel,
                        loading = busy,
                        containerColor = confirmColor,
                        onClick = onConfirm,
                        modifier = Modifier.weight(1.2f),
                    )
                }
            }
        }
    }
}

@Composable
private fun RevealCardPinDialog(
    api: IwmApiClient,
    target: PinDialogTarget,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val syncRevision by api.syncRevision.collectAsState()

    var accessPin by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    var revealedPin by remember { mutableStateOf<String?>(null) }
    var secondsLeft by remember { mutableIntStateOf(0) }

    LaunchedEffect(revealedPin) {
        if (revealedPin != null && secondsLeft > 0) {
            while (secondsLeft > 0) {
                delay(1000)
                secondsLeft--
            }
            revealedPin = null
        }
    }

    Dialog(onDismissRequest = onDismiss) {
        Surface(
            shape = RoundedCornerShape(24.dp),
            color = IwmColors.Card,
            shadowElevation = 8.dp,
        ) {
            Column(modifier = Modifier.padding(22.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconMedallion(
                        icon = Icons.Rounded.Lock,
                        backgroundColor = IwmColors.VioletBg,
                        iconTint = IwmColors.VioletInk,
                        size = 40.dp,
                        iconSize = 18.dp,
                    )
                    Spacer(Modifier.width(10.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Ver PIN de tarjeta", fontSize = 16.sp, fontWeight = FontWeight.ExtraBold, color = IwmColors.TextPrimary)
                        Text(
                            text = "${target.clientName} · ${target.card.bank} •••• ${target.card.last4}",
                            fontSize = 11.5.sp,
                            color = IwmColors.TextMuted,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    IconButton(onClick = onDismiss) {
                        Icon(Icons.Rounded.Close, contentDescription = "Cerrar", tint = IwmColors.TextSecondary)
                    }
                }
                Spacer(Modifier.height(14.dp))

                if (revealedPin == null) {
                    OutlinedTextField(
                        value = accessPin,
                        onValueChange = { accessPin = it },
                        label = { Text("Código de bóveda (PIN acceso)") },
                        singleLine = true,
                        visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                        shape = RoundedCornerShape(14.dp),
                        colors = payrollFieldColors(),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    if (!errorMsg.isNullOrBlank()) {
                        Spacer(Modifier.height(8.dp))
                        Text(errorMsg.orEmpty(), fontSize = 12.sp, color = IwmColors.DangerInk)
                    }
                    Spacer(Modifier.height(16.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        PolymetSecondaryButton(text = "Cerrar", onClick = onDismiss, modifier = Modifier.weight(1f))
                        PolymetPrimaryButton(
                            text = "Desbloquear",
                            loading = loading,
                            enabled = accessPin.isNotBlank(),
                            onClick = {
                                loading = true
                                errorMsg = null
                                scope.launch {
                                    try {
                                        val res = api.revealCardPin(target.clientId, target.card.id, accessPin.trim())
                                        revealedPin = res.pin
                                        secondsLeft = res.expiresInSeconds.coerceAtLeast(10)
                                    } catch (e: Exception) {
                                        errorMsg = e.message ?: "Código incorrecto."
                                    } finally {
                                        loading = false
                                    }
                                }
                            },
                            modifier = Modifier.weight(1.25f),
                        )
                    }
                } else {
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = IwmColors.PrimarySoft,
                        border = BorderStroke(1.dp, IwmColors.PrimaryBorder),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(18.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            Text("PIN DE LA TARJETA", fontSize = 10.5.sp, fontWeight = FontWeight.Bold, color = IwmColors.BrandInk)
                            Spacer(Modifier.height(6.dp))
                            Text(
                                text = revealedPin.orEmpty(),
                                fontSize = 30.sp,
                                fontWeight = FontWeight.ExtraBold,
                                fontFamily = FontFamily.Monospace,
                                color = IwmColors.TextPrimary,
                                letterSpacing = 4.sp,
                            )
                            Spacer(Modifier.height(6.dp))
                            Text(
                                text = "Se ocultará en ${secondsLeft}s",
                                fontSize = 11.5.sp,
                                color = IwmColors.TextMuted,
                            )
                        }
                    }
                    Spacer(Modifier.height(14.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        PolymetSecondaryButton(
                            text = "Copiar",
                            icon = Icons.Rounded.ContentCopy,
                            onClick = {
                                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                cm?.setPrimaryClip(ClipData.newPlainText("PIN", revealedPin.orEmpty()))
                                Toast.makeText(context, "PIN copiado.", Toast.LENGTH_SHORT).show()
                            },
                            modifier = Modifier.weight(1f),
                        )
                        PolymetPrimaryButton(
                            text = "Cerrar",
                            onClick = onDismiss,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun VoucherReviewDialog(
    api: IwmApiClient,
    sessionToken: String,
    result: VoucherScanResult,
    onRescan: () -> Unit,
    onCancel: () -> Unit,
    onConfirmed: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val extracted = result.extracted

    var amountText by remember(result) {
        mutableStateOf(
            extracted.withdrawnAmount?.takeIf { it > 0.0 }?.let { payrollFormatInput(it) }.orEmpty()
        )
    }
    var selectedCandidate by remember(result) {
        mutableStateOf(result.matchedCandidates.firstOrNull() ?: result.allRunClients.firstOrNull())
    }
    var mode by remember { mutableStateOf("REPLACE") }
    var candidateQuery by remember { mutableStateOf("") }
    var submitting by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    val candidatePool = remember(result, candidateQuery) {
        val q = candidateQuery.trim().lowercase()
        val combined = buildList {
            val seen = mutableSetOf<Int>()
            result.matchedCandidates.forEach { if (seen.add(it.clientId)) add(it to true) }
            result.allRunClients.forEach { if (seen.add(it.clientId)) add(it to false) }
        }
        if (q.isEmpty()) combined
        else combined.filter { (cand, _) ->
            cand.clientName.lowercase().contains(q) ||
                (cand.last4?.contains(q) == true) ||
                (cand.bank?.lowercase()?.contains(q) == true)
        }
    }

    val (confLabel, confBg, confInk) = when (extracted.confidence.uppercase()) {
        "HIGH" -> Triple("Alta confianza", IwmColors.SuccessBg, IwmColors.SuccessInk)
        "LOW" -> Triple("Revisar datos", IwmColors.DangerBg, IwmColors.DangerInk)
        else -> Triple("Confianza media", IwmColors.WarningBg, IwmColors.WarningInk)
    }

    Dialog(
        onDismissRequest = { if (!submitting) onCancel() },
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 20.dp)
                .heightIn(max = 680.dp),
            shape = RoundedCornerShape(26.dp),
            color = IwmColors.Card,
            shadowElevation = 8.dp,
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = 20.dp, end = 12.dp, top = 16.dp, bottom = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Revisión de voucher",
                            fontSize = 18.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = IwmColors.TextPrimary,
                        )
                        Text(
                            text = "Verifica monto y cliente antes de confirmar",
                            fontSize = 12.sp,
                            color = IwmColors.TextMuted,
                        )
                    }
                    StatusPill(text = confLabel, backgroundColor = confBg, textColor = confInk)
                    IconButton(onClick = { if (!submitting) onCancel() }) {
                        Icon(Icons.Rounded.Close, contentDescription = "Cancelar escaneo", tint = IwmColors.TextSecondary)
                    }
                }
                HorizontalDivider(color = IwmColors.BorderSoft)

                Column(
                    modifier = Modifier
                        .weight(1f, fill = false)
                        .verticalScroll(rememberScrollState())
                        .padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    // Extracted summary
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = IwmColors.SurfaceSubtle,
                        border = BorderStroke(1.dp, IwmColors.BorderSoft),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text("Banco detectado", fontSize = 12.sp, color = IwmColors.TextMuted)
                                Text(extracted.bank?.ifBlank { "—" } ?: "—", fontSize = 12.5.sp, fontWeight = FontWeight.Bold, color = IwmColors.TextPrimary)
                            }
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text("Últimos 4 dígitos", fontSize = 12.sp, color = IwmColors.TextMuted)
                                Text(
                                    text = extracted.last4?.takeIf { it.isNotBlank() }?.let { "•••• $it" } ?: "—",
                                    fontSize = 12.5.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = IwmColors.TextPrimary,
                                )
                            }
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text("Monto extraído", fontSize = 12.sp, color = IwmColors.TextMuted)
                                Text(
                                    text = extracted.withdrawnAmount?.let { formatDop(it) } ?: "No detectado",
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.ExtraBold,
                                    color = IwmColors.BrandInk,
                                )
                            }
                            if (extracted.availableBalance != null) {
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                    Text("Balance disponible", fontSize = 12.sp, color = IwmColors.TextMuted)
                                    Text(formatDop(extracted.availableBalance), fontSize = 12.sp, color = IwmColors.TextSecondary)
                                }
                            }
                            if (!extracted.transactionDate.isNullOrBlank()) {
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                    Text("Fecha", fontSize = 12.sp, color = IwmColors.TextMuted)
                                    Text(extracted.transactionDate.orEmpty(), fontSize = 12.sp, color = IwmColors.TextSecondary)
                                }
                            }
                        }
                    }

                    // Editable amount
                    OutlinedTextField(
                        value = amountText,
                        onValueChange = { amountText = it },
                        label = { Text("Monto retirado a confirmar (RD$)") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        shape = RoundedCornerShape(14.dp),
                        colors = payrollFieldColors(),
                        modifier = Modifier.fillMaxWidth(),
                    )

                    if ((selectedCandidate?.existingDraftAmount ?: 0.0) > 0.0) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            FilterPillChip(
                                label = "Reemplazar",
                                selected = mode == "REPLACE",
                                onClick = { mode = "REPLACE" },
                            )
                            FilterPillChip(
                                label = "Sumar (+${formatDop(selectedCandidate?.existingDraftAmount ?: 0.0, 0)})",
                                selected = mode == "ADD",
                                onClick = { mode = "ADD" },
                            )
                        }
                    }

                    // Candidate selector
                    Text(
                        text = "Asignar a cliente",
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.Bold,
                        color = IwmColors.TextSecondary,
                    )
                    PolymetSearchBar(
                        value = candidateQuery,
                        onValueChange = { candidateQuery = it },
                        placeholder = "Filtrar cliente o tarjeta...",
                    )
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = IwmColors.Card,
                        border = BorderStroke(1.dp, IwmColors.BorderSoft),
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(max = 220.dp),
                    ) {
                        if (candidatePool.isEmpty()) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(18.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text("Sin clientes coincidentes.", fontSize = 12.5.sp, color = IwmColors.TextMuted)
                            }
                        } else {
                            LazyColumn {
                                items(candidatePool, key = { it.first.clientId }) { (cand, isMatched) ->
                                    val isSelected = selectedCandidate?.clientId == cand.clientId
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clickable { selectedCandidate = cand }
                                            .background(if (isSelected) IwmColors.PrimarySoft else IwmColors.Card)
                                            .padding(horizontal = 12.dp, vertical = 10.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                            ) {
                                                Text(
                                                    text = cand.clientName,
                                                    fontSize = 13.sp,
                                                    fontWeight = FontWeight.Bold,
                                                    color = IwmColors.TextPrimary,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis,
                                                )
                                                if (isMatched) {
                                                    Surface(
                                                        shape = RoundedCornerShape(999.dp),
                                                        color = IwmColors.SuccessBg,
                                                    ) {
                                                        Text(
                                                            text = "Match",
                                                            fontSize = 9.5.sp,
                                                            fontWeight = FontWeight.Bold,
                                                            color = IwmColors.SuccessInk,
                                                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                                                        )
                                                    }
                                                }
                                            }
                                            val meta = listOfNotNull(
                                                cand.bank?.takeIf { it.isNotBlank() }?.let { b ->
                                                    val l4 = cand.last4?.takeIf { it.isNotBlank() }?.let { " •••• $it" }.orEmpty()
                                                    "$b$l4"
                                                },
                                                "Esp. ${formatDop(cand.expectedTotal, 0)}",
                                            ).joinToString(" · ")
                                            Text(meta, fontSize = 11.sp, color = IwmColors.TextMuted)
                                        }
                                        if (isSelected) {
                                            Icon(
                                                Icons.Rounded.Check,
                                                contentDescription = "Seleccionado",
                                                tint = IwmColors.ActionPrimary,
                                                modifier = Modifier.size(18.dp),
                                            )
                                        }
                                    }
                                    HorizontalDivider(color = IwmColors.BorderSoft.copy(alpha = 0.5f))
                                }
                            }
                        }
                    }

                    if (!errorMsg.isNullOrBlank()) {
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = IwmColors.DangerBg,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = errorMsg.orEmpty(),
                                color = IwmColors.DangerInk,
                                fontSize = 12.5.sp,
                                modifier = Modifier.padding(12.dp),
                            )
                        }
                    }
                }

                HorizontalDivider(color = IwmColors.BorderSoft)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 14.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    PolymetSecondaryButton(
                        text = "Reescanear",
                        icon = Icons.Rounded.QrCodeScanner,
                        enabled = !submitting,
                        onClick = onRescan,
                        modifier = Modifier.weight(1f),
                    )
                    PolymetPrimaryButton(
                        text = "Confirmar voucher",
                        icon = Icons.Rounded.CheckCircle,
                        loading = submitting,
                        onClick = {
                            val amount = payrollParseAmount(amountText)
                            val candidate = selectedCandidate
                            errorMsg = when {
                                candidate == null -> "Selecciona un cliente para asignar el voucher."
                                amount == null || amount <= 0.0 -> "Ingresa un monto retirado válido mayor a 0."
                                else -> null
                            }
                            if (errorMsg != null) return@PolymetPrimaryButton

                            submitting = true
                            scope.launch {
                                try {
                                    api.confirmVoucherDraft(
                                        token = sessionToken,
                                        req = ConfirmVoucherDraftRequest(
                                            clientId = candidate!!.clientId,
                                            amount = payrollRoundCents(amount!!),
                                            mode = mode,
                                            cardId = candidate.cardId,
                                            bankSnapshot = extracted.bank ?: candidate.bank,
                                            last4Snapshot = extracted.last4 ?: candidate.last4,
                                        ),
                                    )
                                    onConfirmed()
                                } catch (e: Exception) {
                                    errorMsg = e.message ?: "No se pudo confirmar el voucher."
                                } finally {
                                    submitting = false
                                }
                            }
                        },
                        modifier = Modifier.weight(1.35f),
                    )
                }
            }
        }
    }
}

private fun buildPayrollHandoverData(
    companyName: String,
    runTitle: String,
    item: PayrollQueueClient,
    entry: PayrollEntryItem?,
): PayrollHandoverPrintData {
    val card = item.cards.firstOrNull { it.active } ?: item.cards.firstOrNull()
    val bank = entry?.bankSnapshot?.takeIf { it.isNotBlank() } ?: card?.bank?.takeIf { it.isNotBlank() } ?: "Tarjeta"
    val last4 = entry?.cardLast4Snapshot?.takeIf { it.isNotBlank() } ?: card?.last4?.takeIf { it.isNotBlank() } ?: "----"
    return PayrollHandoverPrintData(
        companyName = companyName,
        clientName = item.fullName.ifBlank { "Cliente #${item.clientId}" },
        runTitle = runTitle,
        bankCard = "$bank **** $last4",
        withdrawnAmount = entry?.withdrawnAmount ?: item.withdrawnInRun,
        appliedTotal = entry?.appliedTotal ?: item.appliedInRun,
        changeAmount = entry?.changeAmount ?: item.pendingChangeInRun.takeIf { it > 0.0 } ?: item.deliveredChangeInRun,
        dateLabel = formatShortDate(entry?.withdrawnDate ?: todayIsoDate()),
    )
}

private data class Quad<A, B, C, D>(val first: A, val second: B, val third: C, val fourth: D)

@Composable
private fun payrollFieldColors() = OutlinedTextFieldDefaults.colors(
    focusedContainerColor = IwmColors.SurfaceSubtle,
    unfocusedContainerColor = IwmColors.SurfaceSubtle,
    focusedBorderColor = IwmColors.ActionPrimary,
    unfocusedBorderColor = IwmColors.BorderSoft,
    focusedTextColor = IwmColors.TextPrimary,
    unfocusedTextColor = IwmColors.TextPrimary,
)

private fun payrollParseAmount(raw: String): Double? {
    val cleaned = raw.trim().replace(",", "").replace("RD$", "", ignoreCase = true).replace(" ", "")
    if (cleaned.isBlank()) return null
    return cleaned.toDoubleOrNull()
}

private fun payrollRoundCents(value: Double): Double = (value * 100.0).roundToLong() / 100.0

private val SANTO_DOMINGO_ZONE: ZoneId = ZoneId.of("America/Santo_Domingo")

private fun isFuturePeriodMonth(periodMonth: String?): Boolean {
    val raw = periodMonth?.trim().orEmpty()
    if (raw.length < 7) return false
    return try {
        val target = YearMonth.parse(raw.take(7), MONTH_PARAM_FORMATTER)
        val current = YearMonth.now(SANTO_DOMINGO_ZONE)
        target.isAfter(current)
    } catch (_: Exception) {
        false
    }
}

private fun formatYearMonthSpanish(ym: YearMonth): String =
    "${SPANISH_MONTHS[ym.monthValue - 1]} ${ym.year}"

private fun formatPeriodMonthLabel(periodMonth: String?): String {
    val raw = periodMonth?.trim().orEmpty()
    return try {
        formatYearMonthSpanish(YearMonth.parse(raw.take(7), MONTH_PARAM_FORMATTER))
    } catch (_: Exception) {
        raw.ifBlank { "este mes" }
    }
}

private fun formatInterestTypeSpanish(raw: String): String = when (raw.uppercase()) {
    "FIXED" -> "Tasa fija"
    "INDEFINITE" -> "Indefinido"
    "REDUCING", "DECLINING" -> "Disminuyendo"
    else -> raw.lowercase().replaceFirstChar { it.uppercase() }
}

private fun formatPaymentFreqSpanish(raw: String): String = when (raw.uppercase()) {
    "MONTHLY" -> "Mensual"
    "BIWEEKLY" -> "Quincenal"
    "WEEKLY" -> "Semanal"
    "DAILY" -> "Diario"
    else -> raw.lowercase().replaceFirstChar { it.uppercase() }
}

private fun payrollLoanStatusBadge(loan: PayrollQueueLoan): Triple<String, Color, Color> = when {
    loan.status.equals("DEFAULTED", ignoreCase = true) || loan.status.equals("EXPIRED", ignoreCase = true) ->
        Triple("Vencido", IwmColors.DangerBg, IwmColors.DangerInk)
    loan.overdueAmount > 0.0 || loan.status.equals("OVERDUE", ignoreCase = true) ->
        Triple("Atrasado", IwmColors.WarningBg, IwmColors.WarningInk)
    else ->
        Triple("Al día", IwmColors.SuccessBg, IwmColors.SuccessInk)
}

private fun payrollFormatInput(value: Double): String {
    val rounded = payrollRoundCents(value)
    return if (rounded % 1.0 == 0.0) rounded.toLong().toString() else String.format(Locale.US, "%.2f", rounded)
}
