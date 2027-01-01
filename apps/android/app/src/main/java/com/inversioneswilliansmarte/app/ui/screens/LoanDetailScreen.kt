package com.inversioneswilliansmarte.app.ui.screens

import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.material.icons.rounded.Call
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Payments
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Print
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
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
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.inversioneswilliansmarte.app.data.CreatePaymentRequest
import com.inversioneswilliansmarte.app.data.IwmApiClient
import com.inversioneswilliansmarte.app.data.LoanDetail
import com.inversioneswilliansmarte.app.data.LoanDetailPayment
import com.inversioneswilliansmarte.app.data.LoanScheduleItem
import com.inversioneswilliansmarte.app.data.SystemSettings
import com.inversioneswilliansmarte.app.hardware.BluetoothPrinterManager
import com.inversioneswilliansmarte.app.hardware.EscPosReceiptFormatter
import com.inversioneswilliansmarte.app.hardware.LoanReceiptPrintData
import com.inversioneswilliansmarte.app.hardware.ReceiptHtmlBuilder
import com.inversioneswilliansmarte.app.ui.components.EmptyState
import com.inversioneswilliansmarte.app.ui.components.ErrorState
import com.inversioneswilliansmarte.app.ui.components.FilterPillChip
import com.inversioneswilliansmarte.app.ui.components.IconMedallion
import com.inversioneswilliansmarte.app.ui.components.LoadingState
import com.inversioneswilliansmarte.app.ui.components.MoneyText
import com.inversioneswilliansmarte.app.ui.components.PolymetCard
import com.inversioneswilliansmarte.app.ui.components.PolymetHeroCard
import com.inversioneswilliansmarte.app.ui.components.PolymetPrimaryButton
import com.inversioneswilliansmarte.app.ui.components.PolymetSecondaryButton
import com.inversioneswilliansmarte.app.ui.components.PolymetTopBar
import com.inversioneswilliansmarte.app.ui.components.StatusPill
import com.inversioneswilliansmarte.app.ui.components.formatDop
import com.inversioneswilliansmarte.app.ui.components.formatShortDate
import com.inversioneswilliansmarte.app.ui.components.loanStatusBadgeColors
import com.inversioneswilliansmarte.app.ui.components.openDialer
import com.inversioneswilliansmarte.app.ui.components.openWhatsApp
import com.inversioneswilliansmarte.app.ui.components.sharePlainText
import com.inversioneswilliansmarte.app.ui.components.todayIsoDate
import com.inversioneswilliansmarte.app.ui.theme.IwmColors
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlin.math.roundToLong

private val DETAIL_TABS = listOf("Cuotas", "Pagos", "Detalles")
private val PAYMENT_METHODS = listOf("Efectivo", "Transferencia", "Tarjeta")

@Composable
fun LoanDetailScreen(
    api: IwmApiClient,
    loanId: String,
    onBack: () -> Unit,
    onOpenClient: (Int) -> Unit,
    onOpenPrinterSettings: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val syncRevision by api.syncRevision.collectAsState()

    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var loan by remember { mutableStateOf<LoanDetail?>(null) }
    var settings by remember { mutableStateOf(SystemSettings()) }
    var selectedTab by remember { mutableIntStateOf(0) }
    var refreshTick by remember { mutableIntStateOf(0) }

    var showPayModal by remember { mutableStateOf(false) }
    var receiptAfterPayment by remember { mutableStateOf<LoanReceiptPrintData?>(null) }
    var printing by remember { mutableStateOf(false) }
    var pendingPrintBytes by remember { mutableStateOf<ByteArray?>(null) }

    fun sendToPrinter(bytes: ByteArray) {
        val address = api.session.printerAddress
        if (address.isNullOrBlank()) {
            Toast.makeText(
                context,
                "Configura una impresora Bluetooth antes de imprimir.",
                Toast.LENGTH_LONG,
            ).show()
            onOpenPrinterSettings()
            return
        }
        printing = true
        scope.launch {
            val result = BluetoothPrinterManager.printBytes(context, address, bytes)
            printing = false
            result.onSuccess {
                Toast.makeText(context, "Recibo enviado a la impresora.", Toast.LENGTH_SHORT).show()
            }.onFailure { err ->
                Toast.makeText(
                    context,
                    err.message ?: "No se pudo imprimir el recibo.",
                    Toast.LENGTH_LONG,
                ).show()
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
            Toast.makeText(
                context,
                "Se requieren permisos de Bluetooth para imprimir.",
                Toast.LENGTH_LONG,
            ).show()
            onOpenPrinterSettings()
        }
    }

    fun printReceipt(data: LoanReceiptPrintData) {
        if (api.session.isOfficePcPrintMode()) {
            printing = true
            scope.launch {
                try {
                    val html = ReceiptHtmlBuilder.loanPaymentReceipt(data)
                    val message = api.sendToOfficePrinterAndConfirm(
                        title = "Recibo Préstamo #${data.loanNumber}",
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
            Toast.makeText(
                context,
                "No hay impresora Bluetooth configurada. Abriendo ajustes...",
                Toast.LENGTH_LONG,
            ).show()
            onOpenPrinterSettings()
            return
        }
        val bytes = EscPosReceiptFormatter.formatLoanPaymentEscPos(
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

    fun shareReceiptWhatsApp(phone: String?, data: LoanReceiptPrintData) {
        val text = EscPosReceiptFormatter.formatLoanPaymentWhatsApp(data)
        if (!phone.isNullOrBlank()) {
            openWhatsApp(context, phone, text)
        } else {
            sharePlainText(context, "Recibo Préstamo #${data.loanNumber}", text)
        }
    }

    LaunchedEffect(loanId, refreshTick) {
        loading = loan == null
        error = null
        try {
            val fetched = api.getLoan(loanId)
            loan = fetched
            runCatching { api.getSettings() }.onSuccess { settings = it }
        } catch (e: Exception) {
            error = e.message ?: "Error al cargar el préstamo."
        } finally {
            loading = false
        }
    }

    LaunchedEffect(syncRevision) {
        if (syncRevision <= 0) return@LaunchedEffect
        val hadData = loan != null
        val hadError = error != null
        if (!hadData) loading = true
        if (hadError) error = null
        try {
            val fetched = api.getLoan(loanId)
            loan = fetched
            error = null
            runCatching { api.getSettings() }.onSuccess { settings = it }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (e: Exception) {
            if (!hadData || hadError) {
                error = e.message ?: "Error al cargar el préstamo."
            }
        } finally {
            if (!hadData) loading = false
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(IwmColors.Canvas),
    ) {
        PolymetTopBar(
            title = loan?.let { "Préstamo #${it.loanNumber}" } ?: "Préstamo",
            subtitle = loan?.product?.name?.takeIf { it.isNotBlank() },
            onBack = onBack,
            actions = {
                IconButton(
                    onClick = { refreshTick++ },
                    modifier = Modifier
                        .size(40.dp)
                        .clip(CircleShape)
                        .background(IwmColors.Card),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Refresh,
                        contentDescription = "Actualizar préstamo",
                        tint = IwmColors.TextSecondary,
                        modifier = Modifier.size(20.dp),
                    )
                }
            },
        )

        when {
            loading && loan == null -> LoadingState("Cargando detalle del préstamo...")
            error != null && loan == null -> ErrorState(error.orEmpty()) { refreshTick++ }
            loan != null -> {
                val currentLoan = loan!!
                val canCollect = !currentLoan.status.equals("PAID", ignoreCase = true) && currentLoan.balance > 0.009

                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 28.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    item(key = "hero") {
                        LoanHeroSummaryCard(
                            loan = currentLoan,
                            canCollect = canCollect,
                            onOpenClient = { onOpenClient(currentLoan.clientId) },
                            onCollectClick = { showPayModal = true },
                            onCallClick = { openDialer(context, currentLoan.client.phone) },
                            onWhatsAppClick = {
                                openWhatsApp(
                                    context,
                                    currentLoan.client.phone,
                                    "Hola ${currentLoan.client.fullName}, le saludamos de ${settings.companyName} sobre su préstamo #${currentLoan.loanNumber}. Saldo pendiente: ${formatDop(currentLoan.balance)}.",
                                )
                            },
                        )
                    }

                    item(key = "tabs") {
                        Surface(
                            shape = RoundedCornerShape(999.dp),
                            color = IwmColors.SurfaceMuted,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(4.dp),
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                DETAIL_TABS.forEachIndexed { index, title ->
                                    val selected = selectedTab == index
                                    val label = when (index) {
                                        0 -> "$title (${currentLoan.schedule.size})"
                                        1 -> "$title (${currentLoan.payments.size})"
                                        else -> title
                                    }
                                    Box(
                                        modifier = Modifier
                                            .weight(1f)
                                            .clip(RoundedCornerShape(999.dp))
                                            .background(if (selected) IwmColors.Card else Color.Transparent)
                                            .clickable { selectedTab = index }
                                            .padding(vertical = 9.dp),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            text = label,
                                            fontSize = 12.5.sp,
                                            fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
                                            color = if (selected) IwmColors.TextPrimary else IwmColors.TextSecondary,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                }
                            }
                        }
                    }

                    when (selectedTab) {
                        0 -> {
                            if (currentLoan.schedule.isEmpty()) {
                                item(key = "empty_schedule") {
                                    EmptyState(
                                        title = "Sin cuotas generadas",
                                        subtitle = "Este préstamo aún no tiene un calendario de cuotas.",
                                    )
                                }
                            } else {
                                itemsIndexed(
                                    items = currentLoan.schedule,
                                    key = { _, item -> item.id },
                                ) { idx, item ->
                                    ScheduleRowCard(index = idx + 1, item = item)
                                }
                            }
                        }
                        1 -> {
                            if (currentLoan.payments.isEmpty()) {
                                item(key = "empty_payments") {
                                    EmptyState(
                                        title = "Sin pagos registrados",
                                        subtitle = "Registra un cobro con el botón Cobrar.",
                                    )
                                }
                            } else {
                                items(currentLoan.payments, key = { it.id }) { payment ->
                                    val receiptData = LoanReceiptPrintData(
                                        companyName = settings.companyName,
                                        companyPhone = settings.companyPhone,
                                        clientName = currentLoan.client.fullName.ifBlank { "Cliente #${currentLoan.clientId}" },
                                        loanNumber = currentLoan.loanNumber,
                                        amountPaid = payment.amount,
                                        remainingBalance = currentLoan.balance,
                                        paymentDate = payment.paymentDate,
                                        paymentMethod = payment.paymentMethod ?: "Efectivo",
                                        reference = payment.reference,
                                        receivedBy = payment.receivedBy?.name,
                                        notes = payment.notes,
                                    )
                                    PaymentHistoryCard(
                                        payment = payment,
                                        printing = printing,
                                        onPrint = { printReceipt(receiptData) },
                                        onWhatsApp = { shareReceiptWhatsApp(currentLoan.client.phone, receiptData) },
                                    )
                                }
                            }
                        }
                        2 -> {
                            item(key = "details_card") {
                                LoanDetailsInfoCard(
                                    loan = currentLoan,
                                    onOpenClient = { onOpenClient(currentLoan.clientId) },
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    val currentLoan = loan
    if (showPayModal && currentLoan != null) {
        LoanPaymentModal(
            api = api,
            loan = currentLoan,
            onDismiss = { showPayModal = false },
            onPaid = { req ->
                showPayModal = false
                scope.launch {
                    val refreshedLoan = runCatching { api.getLoan(loanId) }.getOrNull() ?: currentLoan
                    loan = refreshedLoan
                    receiptAfterPayment = LoanReceiptPrintData(
                        companyName = settings.companyName,
                        companyPhone = settings.companyPhone,
                        clientName = refreshedLoan.client.fullName.ifBlank { "Cliente #${refreshedLoan.clientId}" },
                        loanNumber = refreshedLoan.loanNumber,
                        amountPaid = req.amount,
                        remainingBalance = refreshedLoan.balance,
                        paymentDate = req.paymentDate,
                        paymentMethod = req.paymentMethod,
                        reference = req.reference,
                        receivedBy = api.session.userName,
                        notes = req.notes,
                    )
                }
            },
        )
    }

    val receipt = receiptAfterPayment
    if (receipt != null) {
        PaymentSuccessReceiptDialog(
            receipt = receipt,
            printing = printing,
            isOfficePcMode = api.session.isOfficePcPrintMode(),
            hasPrinterConfigured = api.session.isOfficePcPrintMode() || !api.session.printerAddress.isNullOrBlank(),
            onPrint = { printReceipt(receipt) },
            onWhatsApp = { shareReceiptWhatsApp(loan?.client?.phone, receipt) },
            onOpenPrinterSettings = {
                receiptAfterPayment = null
                onOpenPrinterSettings()
            },
            onDone = { receiptAfterPayment = null },
        )
    }
}

@Composable
private fun LoanHeroSummaryCard(
    loan: LoanDetail,
    canCollect: Boolean,
    onOpenClient: () -> Unit,
    onCollectClick: () -> Unit,
    onCallClick: () -> Unit,
    onWhatsAppClick: () -> Unit,
) {
    val badgeKey = if (loan.status.equals("PAID", ignoreCase = true)) "PAID" else loan.collectionStatus
    val (statusLabel, statusBg, statusInk) = loanStatusBadgeColors(badgeKey)
    val isUrgentOverdue = !loan.status.equals("PAID", ignoreCase = true) && (
        loan.collectionStatus.equals("LATE", ignoreCase = true) ||
            loan.collectionStatus.equals("OVERDUE", ignoreCase = true) ||
            loan.collectionStatus.equals("EXPIRED", ignoreCase = true)
        )

    val pulseAlpha = if (isUrgentOverdue) {
        val transition = rememberInfiniteTransition(label = "overdue_pulse")
        transition.animateFloat(
            initialValue = 1f,
            targetValue = 0.58f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 850),
                repeatMode = RepeatMode.Reverse,
            ),
            label = "overdue_alpha",
        ).value
    } else {
        1f
    }

    val computedProgress = when {
        loan.status.equals("PAID", ignoreCase = true) -> 1f
        loan.paymentProgress > 1.0 -> (loan.paymentProgress / 100.0).toFloat().coerceIn(0f, 1f)
        loan.paymentProgress > 0.0 -> loan.paymentProgress.toFloat().coerceIn(0f, 1f)
        loan.totalInstallments > 0 -> (loan.paidInstallments.toFloat() / loan.totalInstallments.toFloat()).coerceIn(0f, 1f)
        loan.totalAmount > 0.0 -> ((loan.totalAmount - loan.balance) / loan.totalAmount).toFloat().coerceIn(0f, 1f)
        else -> 0f
    }

    val gradient = if (isUrgentOverdue) {
        listOf(Color(0xFF9F1239), Color(0xFFBE123C))
    } else {
        listOf(IwmColors.EmeraldHeroStart, IwmColors.EmeraldHeroEnd)
    }

    PolymetHeroCard(gradientColors = gradient, padding = 18.dp) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "Préstamo #${loan.loanNumber}",
                    color = Color.White.copy(alpha = 0.85f),
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                )
                Spacer(Modifier.height(2.dp))
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(10.dp))
                        .clickable(onClick = onOpenClient)
                        .padding(vertical = 2.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Person,
                        contentDescription = null,
                        tint = Color.White,
                        modifier = Modifier.size(16.dp),
                    )
                    Text(
                        text = loan.client.fullName.ifBlank { "Cliente #${loan.clientId}" },
                        color = Color.White,
                        fontSize = 16.sp,
                        fontWeight = FontWeight.ExtraBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            Spacer(Modifier.width(8.dp))
            StatusPill(
                text = statusLabel,
                backgroundColor = statusBg,
                textColor = statusInk,
                modifier = Modifier.alpha(if (isUrgentOverdue) pulseAlpha else 1f),
            )
        }

        Spacer(Modifier.height(14.dp))

        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(
                text = "Saldo pendiente",
                color = Color.White.copy(alpha = 0.82f),
                fontSize = 12.sp,
                fontWeight = FontWeight.Medium,
            )
            if (isUrgentOverdue) {
                Icon(
                    imageVector = Icons.Rounded.Warning,
                    contentDescription = "Mora",
                    tint = Color(0xFFFDE68A),
                    modifier = Modifier
                        .size(15.dp)
                        .alpha(pulseAlpha),
                )
            }
        }
        MoneyText(
            amount = loan.balance,
            fontSize = 28.sp,
            color = Color.White,
            modifier = Modifier.alpha(if (isUrgentOverdue) pulseAlpha else 1f),
        )

        Spacer(Modifier.height(12.dp))

        // Progress bar
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(8.dp)
                .clip(RoundedCornerShape(999.dp))
                .background(Color.White.copy(alpha = 0.24f)),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(computedProgress)
                    .height(8.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color.White),
            )
        }
        Spacer(Modifier.height(5.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                text = "${loan.paidInstallments}/${loan.totalInstallments} cuotas pagadas",
                color = Color.White.copy(alpha = 0.85f),
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                text = "${(computedProgress * 100f).toInt()}%",
                color = Color.White,
                fontSize = 11.sp,
                fontWeight = FontWeight.Bold,
            )
        }

        Spacer(Modifier.height(14.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            HeroStatBox(
                label = "Capital",
                value = formatDop(loan.principal, 0),
                modifier = Modifier.weight(1f),
            )
            HeroStatBox(
                label = "Tasa",
                value = "${formatRate(loan.interestRate)}%",
                modifier = Modifier.weight(0.7f),
            )
            HeroStatBox(
                label = "Próx. pago",
                value = if (loan.status.equals("PAID", true)) "Saldado" else formatShortDate(loan.nextPaymentDate),
                modifier = Modifier.weight(1.1f),
            )
        }

        Spacer(Modifier.height(14.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            PolymetPrimaryButton(
                text = if (canCollect) "Cobrar préstamo" else "Préstamo saldado",
                icon = Icons.Rounded.Payments,
                enabled = canCollect,
                onClick = onCollectClick,
                containerColor = if (isUrgentOverdue) IwmColors.ActionPrimary else Color.White,
                contentColor = if (isUrgentOverdue) Color.White else IwmColors.BrandInk,
                height = 46.dp,
                modifier = Modifier.weight(1f),
            )
            if (!loan.client.phone.isNullOrBlank()) {
                IconMedallion(
                    icon = Icons.Rounded.Call,
                    backgroundColor = Color.White.copy(alpha = 0.22f),
                    iconTint = Color.White,
                    size = 46.dp,
                    iconSize = 20.dp,
                    onClick = onCallClick,
                )
                IconMedallion(
                    icon = Icons.Rounded.Share,
                    backgroundColor = Color.White.copy(alpha = 0.22f),
                    iconTint = Color.White,
                    size = 46.dp,
                    iconSize = 20.dp,
                    onClick = onWhatsAppClick,
                )
            }
        }
    }
}

@Composable
private fun HeroStatBox(
    label: String,
    value: String,
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(14.dp),
        color = Color.White.copy(alpha = 0.16f),
    ) {
        Column(modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp)) {
            Text(
                text = label,
                color = Color.White.copy(alpha = 0.78f),
                fontSize = 10.sp,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
            )
            Text(
                text = value,
                color = Color.White,
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun ScheduleRowCard(
    index: Int,
    item: LoanScheduleItem,
) {
    val (label, bg, ink) = when (item.status.uppercase()) {
        "PAID" -> Triple("Pagada", IwmColors.SuccessBg, IwmColors.SuccessInk)
        "PARTIAL" -> Triple("Parcial", IwmColors.InfoBg, IwmColors.InfoInk)
        "OVERDUE", "LATE" -> Triple("Atrasada", IwmColors.DangerBg, IwmColors.DangerInk)
        else -> Triple("Pendiente", IwmColors.SurfaceMuted, IwmColors.TextSecondary)
    }

    PolymetCard(padding = 13.dp) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(32.dp)
                    .clip(CircleShape)
                    .background(IwmColors.SurfaceSubtle),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = "$index",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = IwmColors.TextSecondary,
                )
            }
            Spacer(Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = formatShortDate(item.dueDate),
                    fontSize = 13.5.sp,
                    fontWeight = FontWeight.Bold,
                    color = IwmColors.TextPrimary,
                )
                val paid = item.paidAmount ?: 0.0
                if (paid > 0.0) {
                    Text(
                        text = "Pagado: ${formatDop(paid)}",
                        fontSize = 11.5.sp,
                        color = IwmColors.SuccessInk,
                        fontWeight = FontWeight.SemiBold,
                    )
                } else {
                    Text(
                        text = "Cap. ${formatDop(item.principalPart, 0)} · Int. ${formatDop(item.interestPart, 0)}",
                        fontSize = 11.sp,
                        color = IwmColors.TextMuted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            Spacer(Modifier.width(8.dp))
            Column(horizontalAlignment = Alignment.End) {
                MoneyText(amount = item.amount, fontSize = 14.5.sp)
                Spacer(Modifier.height(3.dp))
                StatusPill(text = label, backgroundColor = bg, textColor = ink)
            }
        }
    }
}

@Composable
private fun PaymentHistoryCard(
    payment: LoanDetailPayment,
    printing: Boolean,
    onPrint: () -> Unit,
    onWhatsApp: () -> Unit,
) {
    PolymetCard(padding = 14.dp) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconMedallion(
                icon = Icons.Rounded.CheckCircle,
                backgroundColor = IwmColors.SuccessBg,
                iconTint = IwmColors.SuccessInk,
                size = 38.dp,
                iconSize = 18.dp,
            )
            Spacer(Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = formatShortDate(payment.paymentDate),
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold,
                    color = IwmColors.TextPrimary,
                )
                val meta = listOfNotNull(
                    payment.paymentMethod?.takeIf { it.isNotBlank() } ?: "Efectivo",
                    if (!payment.affectsBalance) "Fuera de caja" else null,
                ).joinToString(" · ")
                Text(
                    text = meta,
                    fontSize = 11.5.sp,
                    color = IwmColors.TextMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            MoneyText(
                amount = payment.amount,
                fontSize = 15.5.sp,
                color = IwmColors.SuccessInk,
            )
        }

        if (!payment.notes.isNullOrBlank() || !payment.reference.isNullOrBlank() || !payment.receivedBy?.name.isNullOrBlank()) {
            Spacer(Modifier.height(8.dp))
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                if (!payment.reference.isNullOrBlank()) {
                    Text(
                        text = "Ref: ${payment.reference}",
                        fontSize = 11.5.sp,
                        color = IwmColors.TextSecondary,
                    )
                }
                if (!payment.notes.isNullOrBlank()) {
                    Text(
                        text = payment.notes.orEmpty(),
                        fontSize = 12.sp,
                        color = IwmColors.TextSecondary,
                    )
                }
                if (!payment.receivedBy?.name.isNullOrBlank()) {
                    Text(
                        text = "Recibido por: ${payment.receivedBy?.name}",
                        fontSize = 11.sp,
                        color = IwmColors.TextMuted,
                    )
                }
            }
        }

        Spacer(Modifier.height(10.dp))
        HorizontalDivider(color = IwmColors.BorderSoft.copy(alpha = 0.7f))
        Spacer(Modifier.height(10.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            PolymetSecondaryButton(
                text = "Imprimir",
                icon = Icons.Rounded.Print,
                enabled = !printing,
                onClick = onPrint,
                height = 38.dp,
                modifier = Modifier.weight(1f),
            )
            PolymetSecondaryButton(
                text = "WhatsApp",
                icon = Icons.Rounded.Share,
                onClick = onWhatsApp,
                height = 38.dp,
                modifier = Modifier.weight(1f),
            )
        }
    }
}

@Composable
private fun LoanDetailsInfoCard(
    loan: LoanDetail,
    onOpenClient: () -> Unit,
) {
    val freqLabel = when (loan.paymentFreq.uppercase()) {
        "MONTHLY" -> "Mensual"
        "BIWEEKLY" -> "Quincenal"
        "WEEKLY" -> "Semanal"
        "DAILY" -> "Diario"
        else -> loan.paymentFreq
    }
    val typeLabel = when (loan.interestType.uppercase()) {
        "FIXED" -> "Fijo"
        "INDEFINITE" -> "Indefinido"
        "DECREASING" -> "Decreciente"
        else -> loan.interestType
    }

    PolymetCard(padding = 16.dp) {
        Text(
            text = "Resumen del contrato",
            fontSize = 15.sp,
            fontWeight = FontWeight.ExtraBold,
            color = IwmColors.TextPrimary,
        )
        Spacer(Modifier.height(12.dp))
        DetailKeyValueRow("Cliente", loan.client.fullName.ifBlank { "Cliente #${loan.clientId}" }, onClick = onOpenClient)
        if (!loan.client.identification.isNullOrBlank()) {
            DetailKeyValueRow("Cédula", loan.client.identification.orEmpty())
        }
        if (!loan.client.phone.isNullOrBlank()) {
            DetailKeyValueRow("Teléfono", loan.client.phone.orEmpty())
        }
        DetailKeyValueRow("Producto", loan.product.name.ifBlank { "—" })
        if (!loan.portfolio?.name.isNullOrBlank()) {
            DetailKeyValueRow("Cartera", loan.portfolio?.name.orEmpty())
        }
        DetailKeyValueRow("Capital", formatDop(loan.principal))
        DetailKeyValueRow("Total del contrato", formatDop(loan.totalAmount))
        DetailKeyValueRow("Saldo pendiente", formatDop(loan.balance))
        DetailKeyValueRow("Tasa", "${formatRate(loan.interestRate)}% ($typeLabel)")
        DetailKeyValueRow("Frecuencia", "$freqLabel · ${loan.term} cuotas")
        DetailKeyValueRow("Fecha de inicio", formatShortDate(loan.startDate))
        if (!loan.endDate.isNullOrBlank()) {
            DetailKeyValueRow("Fecha estimada fin", formatShortDate(loan.endDate))
        }
        if (!loan.notes.isNullOrBlank()) {
            Spacer(Modifier.height(10.dp))
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = IwmColors.SurfaceSubtle,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(12.dp)) {
                    Text("Notas", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = IwmColors.TextMuted)
                    Spacer(Modifier.height(2.dp))
                    Text(loan.notes.orEmpty(), fontSize = 12.5.sp, color = IwmColors.TextPrimary)
                }
            }
        }
    }
}

@Composable
private fun DetailKeyValueRow(
    label: String,
    value: String,
    onClick: (() -> Unit)? = null,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .padding(vertical = 7.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, fontSize = 12.5.sp, color = IwmColors.TextMuted)
        Spacer(Modifier.width(12.dp))
        Text(
            text = value,
            fontSize = 13.sp,
            fontWeight = FontWeight.Bold,
            color = if (onClick != null) IwmColors.BrandInk else IwmColors.TextPrimary,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
    HorizontalDivider(color = IwmColors.BorderSoft.copy(alpha = 0.55f))
}

@Composable
private fun LoanPaymentModal(
    api: IwmApiClient,
    loan: LoanDetail,
    onDismiss: () -> Unit,
    onPaid: (CreatePaymentRequest) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val syncRevision by api.syncRevision.collectAsState()

    val suggestedAmount = remember(loan) {
        val nextUnpaid = loan.schedule.firstOrNull { !it.status.equals("PAID", ignoreCase = true) }
        val due = nextUnpaid?.let { (it.amount - (it.paidAmount ?: 0.0)).coerceAtLeast(0.0) }
        roundCents(due?.takeIf { it > 0.0 } ?: loan.balance.coerceAtLeast(0.0))
    }

    var amountText by remember { mutableStateOf(formatDecimalInput(suggestedAmount)) }
    var method by remember { mutableStateOf(loan.portfolio?.defaultPaymentMethod?.takeIf { it in PAYMENT_METHODS } ?: "Efectivo") }
    var affectsBalance by remember { mutableStateOf(true) }
    var discountText by remember { mutableStateOf("") }
    var referenceText by remember { mutableStateOf("") }
    var notesText by remember { mutableStateOf("") }

    var submitting by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    Dialog(
        onDismissRequest = { if (!submitting) onDismiss() },
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 24.dp)
                .heightIn(max = 640.dp),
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
                            text = "Cobrar préstamo #${loan.loanNumber}",
                            fontSize = 18.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = IwmColors.TextPrimary,
                        )
                        Text(
                            text = "${loan.client.fullName} · Saldo ${formatDop(loan.balance)}",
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
                    OutlinedTextField(
                        value = amountText,
                        onValueChange = { amountText = it },
                        label = { Text("Monto a cobrar (RD$)") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        shape = RoundedCornerShape(14.dp),
                        colors = detailFieldColors(),
                        modifier = Modifier.fillMaxWidth(),
                    )

                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterPillChip(
                            label = "Cuota (${formatDop(suggestedAmount, 0)})",
                            selected = parseDecimal(amountText) == suggestedAmount,
                            onClick = { amountText = formatDecimalInput(suggestedAmount) },
                        )
                        FilterPillChip(
                            label = "Saldo total (${formatDop(loan.balance, 0)})",
                            selected = parseDecimal(amountText) == roundCents(loan.balance),
                            onClick = { amountText = formatDecimalInput(roundCents(loan.balance)) },
                        )
                    }

                    Text("Método de pago", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = IwmColors.TextSecondary)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        PAYMENT_METHODS.forEach { option ->
                            FilterPillChip(
                                label = option,
                                selected = method == option,
                                onClick = { method = option },
                            )
                        }
                    }

                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = IwmColors.SurfaceSubtle,
                        border = BorderStroke(1.dp, IwmColors.BorderSoft),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 14.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "Cuenta en Caja",
                                    fontSize = 13.5.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = IwmColors.TextPrimary,
                                )
                                Text(
                                    text = "Suma al balance diario de Caja",
                                    fontSize = 11.5.sp,
                                    color = IwmColors.TextMuted,
                                )
                            }
                            Switch(
                                checked = affectsBalance,
                                onCheckedChange = { affectsBalance = it },
                                colors = SwitchDefaults.colors(
                                    checkedThumbColor = Color.White,
                                    checkedTrackColor = IwmColors.ActionPrimary,
                                ),
                            )
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        OutlinedTextField(
                            value = discountText,
                            onValueChange = { discountText = it },
                            label = { Text("Descuento (opc.)") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            shape = RoundedCornerShape(14.dp),
                            colors = detailFieldColors(),
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedTextField(
                            value = referenceText,
                            onValueChange = { referenceText = it },
                            label = { Text("Referencia (opc.)") },
                            singleLine = true,
                            shape = RoundedCornerShape(14.dp),
                            colors = detailFieldColors(),
                            modifier = Modifier.weight(1f),
                        )
                    }

                    OutlinedTextField(
                        value = notesText,
                        onValueChange = { notesText = it },
                        label = { Text("Notas (opcional)") },
                        maxLines = 2,
                        shape = RoundedCornerShape(14.dp),
                        colors = detailFieldColors(),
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
                                fontWeight = FontWeight.Medium,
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
                        text = "Registrar pago",
                        icon = Icons.Rounded.CheckCircle,
                        loading = submitting,
                        onClick = {
                            val amount = parseDecimal(amountText)
                            val discount = if (discountText.isBlank()) null else parseDecimal(discountText)
                            errorMsg = when {
                                amount == null || amount <= 0.0 -> "Ingresa un monto válido mayor a 0."
                                discountText.isNotBlank() && (discount == null || discount < 0.0) -> "Ingresa un descuento válido."
                                else -> null
                            }
                            if (errorMsg != null) return@PolymetPrimaryButton

                            val req = CreatePaymentRequest(
                                loanId = loan.id,
                                clientId = loan.clientId.takeIf { it > 0 } ?: loan.client.id,
                                amount = roundCents(amount!!),
                                paymentDate = todayIsoDate(),
                                paymentMethod = method,
                                reference = referenceText.trim().ifBlank { null },
                                notes = notesText.trim().ifBlank { null },
                                applicationMode = "AUTOMATIC",
                                affectsBalance = affectsBalance,
                                discountAmount = discount?.takeIf { it > 0.0 },
                            )
                            submitting = true
                            scope.launch {
                                try {
                                    api.createPayment(req)
                                    Toast.makeText(context, "Pago registrado.", Toast.LENGTH_SHORT).show()
                                    onPaid(req)
                                } catch (e: Exception) {
                                    errorMsg = e.message ?: "No se pudo registrar el pago."
                                } finally {
                                    submitting = false
                                }
                            }
                        },
                        modifier = Modifier.weight(1.4f),
                    )
                }
            }
        }
    }
}

@Composable
private fun PaymentSuccessReceiptDialog(
    receipt: LoanReceiptPrintData,
    printing: Boolean,
    isOfficePcMode: Boolean,
    hasPrinterConfigured: Boolean,
    onPrint: () -> Unit,
    onWhatsApp: () -> Unit,
    onOpenPrinterSettings: () -> Unit,
    onDone: () -> Unit,
) {
    Dialog(
        onDismissRequest = onDone,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp),
            shape = RoundedCornerShape(26.dp),
            color = IwmColors.Card,
            shadowElevation = 8.dp,
        ) {
            Column(
                modifier = Modifier.padding(22.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                IconMedallion(
                    icon = Icons.Rounded.CheckCircle,
                    backgroundColor = IwmColors.SuccessBg,
                    iconTint = IwmColors.SuccessInk,
                    size = 56.dp,
                    iconSize = 28.dp,
                )
                Spacer(Modifier.height(12.dp))
                Text(
                    text = "Pago registrado",
                    fontSize = 19.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = IwmColors.TextPrimary,
                )
                Text(
                    text = "Préstamo #${receipt.loanNumber} · ${receipt.clientName}",
                    fontSize = 12.5.sp,
                    color = IwmColors.TextMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )

                Spacer(Modifier.height(16.dp))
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
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text("Monto cobrado", fontSize = 12.5.sp, color = IwmColors.TextSecondary)
                            Text(
                                text = formatDop(receipt.amountPaid),
                                fontSize = 14.5.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = IwmColors.SuccessInk,
                            )
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text("Saldo restante", fontSize = 12.5.sp, color = IwmColors.TextSecondary)
                            Text(
                                text = formatDop(receipt.remainingBalance),
                                fontSize = 13.5.sp,
                                fontWeight = FontWeight.Bold,
                                color = IwmColors.TextPrimary,
                            )
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text("Método", fontSize = 12.5.sp, color = IwmColors.TextSecondary)
                            Text(
                                text = receipt.paymentMethod,
                                fontSize = 12.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = IwmColors.TextPrimary,
                            )
                        }
                    }
                }

                Spacer(Modifier.height(18.dp))
                PolymetPrimaryButton(
                    text = when {
                        isOfficePcMode -> "Imprimir en PC de oficina"
                        hasPrinterConfigured -> "Imprimir recibo (Bluetooth)"
                        else -> "Configurar impresora"
                    },
                    icon = Icons.Rounded.Print,
                    loading = printing,
                    onClick = if (isOfficePcMode || hasPrinterConfigured) onPrint else onOpenPrinterSettings,
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(8.dp))
                PolymetSecondaryButton(
                    text = "Enviar por WhatsApp",
                    icon = Icons.Rounded.Share,
                    onClick = onWhatsApp,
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
private fun detailFieldColors() = OutlinedTextFieldDefaults.colors(
    focusedContainerColor = IwmColors.SurfaceSubtle,
    unfocusedContainerColor = IwmColors.SurfaceSubtle,
    focusedBorderColor = IwmColors.ActionPrimary,
    unfocusedBorderColor = IwmColors.BorderSoft,
    focusedTextColor = IwmColors.TextPrimary,
    unfocusedTextColor = IwmColors.TextPrimary,
)

private fun parseDecimal(raw: String): Double? {
    val cleaned = raw.trim().replace(",", "").replace("RD$", "", ignoreCase = true).replace(" ", "")
    if (cleaned.isBlank()) return null
    return cleaned.toDoubleOrNull()
}

private fun roundCents(value: Double): Double = (value * 100.0).roundToLong() / 100.0

private fun formatDecimalInput(value: Double): String {
    val rounded = roundCents(value)
    return if (rounded % 1.0 == 0.0) rounded.toLong().toString() else String.format(java.util.Locale.US, "%.2f", rounded)
}

private fun formatRate(rate: Double): String {
    return if (rate % 1.0 == 0.0) rate.toLong().toString() else String.format(java.util.Locale.US, "%.2f", rate)
}
