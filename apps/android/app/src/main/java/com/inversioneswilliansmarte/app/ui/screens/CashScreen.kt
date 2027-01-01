package com.inversioneswilliansmarte.app.ui.screens

import android.widget.Toast
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Print
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Remove
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDefaults
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.inversioneswilliansmarte.app.data.CashLedgerDay
import com.inversioneswilliansmarte.app.data.CashLedgerMovement
import com.inversioneswilliansmarte.app.data.CreateCashMovementRequest
import com.inversioneswilliansmarte.app.data.IwmApiClient
import com.inversioneswilliansmarte.app.data.UpdateCashMovementRequest
import kotlin.math.roundToInt
import com.inversioneswilliansmarte.app.hardware.BluetoothPrinterManager
import com.inversioneswilliansmarte.app.hardware.CashSummaryPrintData
import com.inversioneswilliansmarte.app.hardware.EscPosReceiptFormatter
import com.inversioneswilliansmarte.app.hardware.ReceiptHtmlBuilder
import com.inversioneswilliansmarte.app.ui.components.EmptyState
import com.inversioneswilliansmarte.app.ui.components.ErrorState
import com.inversioneswilliansmarte.app.ui.components.FilterPillChip
import com.inversioneswilliansmarte.app.ui.components.LoadingState
import com.inversioneswilliansmarte.app.ui.components.PolymetCard
import com.inversioneswilliansmarte.app.ui.components.PolymetHeroCard
import com.inversioneswilliansmarte.app.ui.components.PolymetPrimaryButton
import com.inversioneswilliansmarte.app.ui.components.PolymetSecondaryButton
import com.inversioneswilliansmarte.app.ui.components.PolymetTopBar
import com.inversioneswilliansmarte.app.ui.components.StatusPill
import com.inversioneswilliansmarte.app.ui.components.formatDop
import com.inversioneswilliansmarte.app.ui.components.formatShortDate
import com.inversioneswilliansmarte.app.ui.components.todayIsoDate
import com.inversioneswilliansmarte.app.ui.theme.IwmColors
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

private val cashFilterOptions = listOf(
    "Todos" to "ALL",
    "Entradas" to "IN",
    "Salidas" to "OUT",
    "Externos" to "EXTERNAL",
)

private val cashPaymentMethods = listOf(
    "Efectivo",
    "Transferencia",
    "Cheque",
    "Tarjeta",
)

private val editableCashSourceTypes = setOf(
    "MANUAL",
    "PAYMENT",
    "INVESTOR_PAYMENT",
    "INVESTMENT_CAPITAL",
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CashScreen(
    api: IwmApiClient,
    onBack: () -> Unit,
    onOpenPrinterSettings: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val currentUser by api.session.userFlow.collectAsState()
    val syncRevision by api.syncRevision.collectAsState()
    val canCreateMovement = remember(currentUser) { api.session.can("cash.createMovement") }
    val canDeleteMovement = remember(currentUser) { api.session.can("cash.deleteMovement") }

    val today = remember { LocalDate.now() }
    var selectedDate by remember { mutableStateOf(today) }
    val selectedDateIso = remember(selectedDate) {
        selectedDate.format(DateTimeFormatter.ISO_LOCAL_DATE)
    }

    var filterType by remember { mutableStateOf("ALL") }
    var refreshTick by remember { mutableIntStateOf(0) }

    var ledger by remember { mutableStateOf<CashLedgerDay?>(null) }
    var isLoading by remember { mutableStateOf(true) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    var isPrinting by remember { mutableStateOf(false) }

    var movementDialogType by remember { mutableStateOf<String?>(null) }
    var movementToEdit by remember { mutableStateOf<CashLedgerMovement?>(null) }
    var movementToDelete by remember { mutableStateOf<CashLedgerMovement?>(null) }
    var isDeleting by remember { mutableStateOf(false) }
    var showDatePicker by remember { mutableStateOf(false) }
    var openedMovementKey by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(selectedDateIso, refreshTick, syncRevision) {
        if (ledger == null) {
            isLoading = true
        }
        errorMessage = null
        try {
            ledger = api.getCashLedger(selectedDateIso)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (e: Exception) {
            errorMessage = e.message ?: "No se pudo cargar el cuadre de caja."
        } finally {
            isLoading = false
        }
    }

    val filteredMovements = remember(ledger, filterType) {
        val sorted = ledger?.movements.orEmpty().sortedWith(
            compareBy<CashLedgerMovement> { parseMovementSortMillis(it.movementDate) }
                .thenBy { it.id },
        )
        when (filterType) {
            "IN" -> sorted.filter { it.type.equals("IN", ignoreCase = true) && it.affectsBalance }
            "OUT" -> sorted.filter { it.type.equals("OUT", ignoreCase = true) && it.affectsBalance }
            "EXTERNAL" -> sorted.filter { !it.affectsBalance }
            else -> sorted
        }
    }

    fun printCashSummary() {
        val day = ledger
        if (day == null) {
            Toast.makeText(context, "Carga el cuadre de caja antes de imprimir.", Toast.LENGTH_SHORT).show()
            return
        }
        if (isPrinting) return

        if (api.session.isOfficePcPrintMode()) {
            isPrinting = true
            scope.launch {
                try {
                    val companyName = runCatching { api.getSettings().companyName }
                        .getOrDefault("Inversiones Willians Marte")
                        .ifBlank { "Inversiones Willians Marte" }
                    val html = ReceiptHtmlBuilder.cashCuadre(
                        companyName = companyName,
                        date = formatCashDateLabel(selectedDate),
                        opening = day.totals.openingBalance,
                        income = day.totals.income,
                        expense = day.totals.expense,
                        available = day.totals.availableBalance,
                        movementsCount = day.movements.size,
                    )
                    val message = api.sendToOfficePrinterAndConfirm(
                        title = "Cuadre de Caja ${selectedDateIso}",
                        kind = "RECEIPT_THERMAL",
                        html = html,
                    )
                    Toast.makeText(context, message, Toast.LENGTH_LONG).show()
                } catch (err: Exception) {
                    Toast.makeText(
                        context,
                        err.message ?: "No se pudo imprimir el cuadre en la PC.",
                        Toast.LENGTH_LONG,
                    ).show()
                } finally {
                    isPrinting = false
                }
            }
            return
        }

        val printerMac = api.session.printerAddress
        if (printerMac.isNullOrBlank()) {
            Toast.makeText(
                context,
                "Configura una impresora Bluetooth primero.",
                Toast.LENGTH_SHORT,
            ).show()
            onOpenPrinterSettings()
            return
        }

        isPrinting = true
        scope.launch {
            try {
                val companyName = runCatching { api.getSettings().companyName }
                    .getOrDefault("Inversiones Willians Marte")
                    .ifBlank { "Inversiones Willians Marte" }
                val printData = CashSummaryPrintData(
                    companyName = companyName,
                    dateLabel = formatCashDateLabel(selectedDate),
                    openingBalance = day.totals.openingBalance,
                    totalIncome = day.totals.income,
                    totalExpense = day.totals.expense,
                    closingBalance = day.totals.availableBalance,
                    movementLines = day.movements.map { m ->
                        Triple(m.type, m.person.ifBlank { m.category }, m.amount)
                    },
                )
                val bytes = EscPosReceiptFormatter.formatCashSummaryEscPos(
                    data = printData,
                    widthChars = api.session.printerWidthChars,
                )
                val result = BluetoothPrinterManager.printBytes(context, printerMac, bytes)
                result.onSuccess {
                    Toast.makeText(context, "Cuadre de caja impreso.", Toast.LENGTH_SHORT).show()
                }.onFailure { err ->
                    Toast.makeText(
                        context,
                        err.message ?: "No se pudo imprimir el cuadre.",
                        Toast.LENGTH_LONG,
                    ).show()
                }
            } finally {
                isPrinting = false
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(IwmColors.Canvas),
    ) {
        PolymetTopBar(
            title = "Caja",
            subtitle = formatShortDate(selectedDateIso),
            onBack = onBack,
            actions = {
                IconButton(
                    onClick = { printCashSummary() },
                    enabled = !isPrinting && ledger != null,
                    modifier = Modifier
                        .size(44.dp)
                        .clip(CircleShape)
                        .background(IwmColors.Card),
                ) {
                    if (isPrinting) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(18.dp),
                            strokeWidth = 2.dp,
                            color = IwmColors.ActionPrimary,
                        )
                    } else {
                        Icon(
                            imageVector = Icons.Rounded.Print,
                            contentDescription = "Imprimir cuadre",
                            tint = IwmColors.BrandInk,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                }
                IconButton(
                    onClick = { refreshTick++ },
                    modifier = Modifier
                        .size(44.dp)
                        .clip(CircleShape)
                        .background(IwmColors.Card),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Refresh,
                        contentDescription = "Actualizar caja",
                        tint = IwmColors.TextSecondary,
                        modifier = Modifier.size(20.dp),
                    )
                }
            },
        )

        // Date navigator row
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            IconButton(
                onClick = { selectedDate = selectedDate.minusDays(1) },
                modifier = Modifier
                    .size(40.dp)
                    .clip(CircleShape)
                    .background(IwmColors.Card),
            ) {
                Icon(
                    imageVector = Icons.Rounded.ChevronLeft,
                    contentDescription = "Día anterior",
                    tint = IwmColors.TextPrimary,
                )
            }

            Surface(
                shape = RoundedCornerShape(999.dp),
                color = IwmColors.Card,
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(999.dp))
                    .clickable { showDatePicker = true },
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.Center,
                ) {
                    Icon(
                        imageVector = Icons.Rounded.CalendarMonth,
                        contentDescription = "Seleccionar fecha",
                        tint = IwmColors.BrandInk,
                        modifier = Modifier.size(16.dp),
                    )
                    Spacer(Modifier.width(7.dp))
                    Text(
                        text = formatCashDateLabel(selectedDate),
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.Bold,
                        color = IwmColors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }

            IconButton(
                onClick = { selectedDate = selectedDate.plusDays(1) },
                modifier = Modifier
                    .size(40.dp)
                    .clip(CircleShape)
                    .background(IwmColors.Card),
            ) {
                Icon(
                    imageVector = Icons.Rounded.ChevronRight,
                    contentDescription = "Día siguiente",
                    tint = IwmColors.TextPrimary,
                )
            }

            if (selectedDate != today) {
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = IwmColors.PrimarySoft,
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .clickable { selectedDate = today },
                ) {
                    Text(
                        text = "Hoy",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        color = IwmColors.BrandInk,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                    )
                }
            }
        }

        Spacer(Modifier.height(12.dp))

        when {
            isLoading && ledger == null -> {
                LoadingState(message = "Cargando movimientos de caja...")
            }

            errorMessage != null && ledger == null -> {
                ErrorState(
                    message = errorMessage.orEmpty(),
                    onRetry = { refreshTick++ },
                )
            }

            else -> {
                val totals = ledger?.totals
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(bottom = 32.dp),
                ) {
                    item(key = "hero_summary") {
                        Box(modifier = Modifier.padding(horizontal = 16.dp)) {
                            PolymetHeroCard(
                                gradientColors = listOf(
                                    IwmColors.EmeraldHeroStart,
                                    IwmColors.EmeraldHeroEnd,
                                ),
                                padding = 14.dp,
                            ) {
                                Text(
                                    text = "Saldo disponible",
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = Color.White.copy(alpha = 0.85f),
                                )
                                Spacer(Modifier.height(2.dp))
                                Text(
                                    text = formatDop(totals?.availableBalance ?: 0.0),
                                    fontSize = 24.sp,
                                    fontWeight = FontWeight.ExtraBold,
                                    color = Color.White,
                                    style = TextStyle(fontFeatureSettings = "tnum"),
                                )
                                Spacer(Modifier.height(8.dp))
                                Surface(
                                    shape = RoundedCornerShape(12.dp),
                                    color = Color.White.copy(alpha = 0.16f),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(horizontal = 10.dp, vertical = 7.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        CashHeroStat("Apertura", formatDop(totals?.openingBalance ?: 0.0, 0), Modifier.weight(1f))
                                        CashHeroStat("Entradas", formatDop(totals?.income ?: 0.0, 0), Modifier.weight(1f))
                                        CashHeroStat("Salidas", formatDop(totals?.expense ?: 0.0, 0), Modifier.weight(1f))
                                    }
                                }
                            }
                        }
                        Spacer(Modifier.height(12.dp))
                    }

                    if (canCreateMovement) {
                        item(key = "action_pills") {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 16.dp),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                CashActionPill(
                                    text = "Entrada",
                                    icon = Icons.Rounded.Add,
                                    containerColor = IwmColors.ActionPrimary,
                                    contentColor = Color.White,
                                    onClick = { movementDialogType = "IN" },
                                    modifier = Modifier.weight(1f),
                                )
                                CashActionPill(
                                    text = "Salida",
                                    icon = Icons.Rounded.Remove,
                                    containerColor = IwmColors.DangerBg,
                                    contentColor = IwmColors.DangerInk,
                                    border = BorderStroke(1.dp, IwmColors.DangerSolid.copy(alpha = 0.22f)),
                                    onClick = { movementDialogType = "OUT" },
                                    modifier = Modifier.weight(1f),
                                )
                            }
                            Spacer(Modifier.height(12.dp))
                        }
                    }

                    item(key = "filter_chips") {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Row(
                                modifier = Modifier
                                    .weight(1f)
                                    .horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                cashFilterOptions.forEach { (label, value) ->
                                    FilterPillChip(
                                        label = label,
                                        selected = filterType == value,
                                        onClick = {
                                            openedMovementKey = null
                                            filterType = value
                                        },
                                    )
                                }
                            }
                            Spacer(Modifier.width(8.dp))
                            Text(
                                text = "${filteredMovements.size}",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold,
                                color = IwmColors.TextMuted,
                                style = TextStyle(fontFeatureSettings = "tnum"),
                            )
                        }
                        Spacer(Modifier.height(12.dp))
                    }

                    if (filteredMovements.isEmpty()) {
                        item(key = "empty_movements") {
                            Box(modifier = Modifier.padding(horizontal = 16.dp)) {
                                EmptyState(
                                    title = "Sin movimientos",
                                    subtitle = if (filterType == "ALL") {
                                        "No hay entradas ni salidas registradas para este día."
                                    } else {
                                        "No hay movimientos que coincidan con este filtro."
                                    },
                                )
                            }
                        }
                    } else {
                        item(key = "movements_top_divider") {
                            HorizontalDivider(
                                color = IwmColors.BorderSoft,
                                thickness = 0.8.dp,
                            )
                        }
                        itemsIndexed(
                            items = filteredMovements,
                            key = { _, movement -> "${movement.sourceType}_${movement.id}" },
                        ) { index, movement ->
                            val rowKey = "${movement.sourceType}_${movement.id}"
                            val sourceUpper = movement.sourceType.trim().uppercase()
                            val allowEdit = canCreateMovement && sourceUpper in editableCashSourceTypes
                            val allowDelete = canDeleteMovement
                            CashMovementRow(
                                movement = movement,
                                isRevealed = openedMovementKey == rowKey,
                                onRevealChange = { reveal ->
                                    openedMovementKey = if (reveal) rowKey else if (openedMovementKey == rowKey) null else openedMovementKey
                                },
                                onEdit = if (allowEdit) {
                                    {
                                        openedMovementKey = null
                                        movementToEdit = movement
                                    }
                                } else null,
                                onDelete = if (allowDelete) {
                                    {
                                        openedMovementKey = null
                                        movementToDelete = movement
                                    }
                                } else null,
                                showBottomDivider = index < filteredMovements.lastIndex || index == filteredMovements.lastIndex,
                            )
                        }
                    }
                }
            }
        }
    }

    if (showDatePicker) {
        val initialUtcMillis = remember(selectedDate) {
            selectedDate.atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli()
        }
        val datePickerState = rememberDatePickerState(initialSelectedDateMillis = initialUtcMillis)

        DatePickerDialog(
            onDismissRequest = { showDatePicker = false },
            confirmButton = {
                TextButton(
                    onClick = {
                        datePickerState.selectedDateMillis?.let { millis ->
                            val picked = Instant.ofEpochMilli(millis).atZone(ZoneOffset.UTC).toLocalDate()
                            selectedDate = picked
                            openedMovementKey = null
                        }
                        showDatePicker = false
                    },
                ) {
                    Text(
                        text = "Seleccionar",
                        color = IwmColors.ActionPrimary,
                        fontWeight = FontWeight.Bold,
                    )
                }
            },
            dismissButton = {
                TextButton(onClick = { showDatePicker = false }) {
                    Text(
                        text = "Cancelar",
                        color = IwmColors.TextSecondary,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            },
            colors = DatePickerDefaults.colors(
                containerColor = IwmColors.Card,
            ),
        ) {
            Column {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 4.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    val quickOptions = listOf(
                        "Hoy" to today,
                        "Ayer" to today.minusDays(1),
                        "Hace 7 días" to today.minusDays(7),
                    )
                    quickOptions.forEach { (label, date) ->
                        FilterPillChip(
                            label = label,
                            selected = selectedDate == date,
                            onClick = {
                                selectedDate = date
                                openedMovementKey = null
                                showDatePicker = false
                            },
                        )
                    }
                }
                DatePicker(
                    state = datePickerState,
                    colors = DatePickerDefaults.colors(
                        containerColor = IwmColors.Card,
                        selectedDayContainerColor = IwmColors.ActionPrimary,
                        selectedDayContentColor = Color.White,
                        todayDateBorderColor = IwmColors.ActionPrimary,
                        todayContentColor = IwmColors.BrandInk,
                    ),
                )
            }
        }
    }

    movementDialogType?.let { type ->
        CreateCashMovementDialog(
            initialType = type,
            movementDateIso = selectedDateIso,
            onDismiss = { movementDialogType = null },
            onSubmit = { req, onDone ->
                scope.launch {
                    try {
                        api.createCashMovement(req)
                        movementDialogType = null
                        Toast.makeText(
                            context,
                            if (req.type == "IN") "Entrada registrada." else "Salida registrada.",
                            Toast.LENGTH_SHORT,
                        ).show()
                        refreshTick++
                        onDone(null)
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (e: Exception) {
                        onDone(e.message ?: "No se pudo registrar el movimiento.")
                    }
                }
            },
        )
    }

    movementToEdit?.let { target ->
        EditCashMovementDialog(
            movement = target,
            onDismiss = { movementToEdit = null },
            onSubmit = { req, onDone ->
                scope.launch {
                    try {
                        api.updateCashMovement(target.id, target.sourceType, req)
                        movementToEdit = null
                        Toast.makeText(context, "Movimiento actualizado.", Toast.LENGTH_SHORT).show()
                        refreshTick++
                        onDone(null)
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (e: Exception) {
                        onDone(e.message ?: "No se pudo actualizar el movimiento.")
                    }
                }
            },
        )
    }

    movementToDelete?.let { target ->
        val isManual = target.sourceType.equals("MANUAL", ignoreCase = true)
        AlertDialog(
            onDismissRequest = { if (!isDeleting) movementToDelete = null },
            containerColor = IwmColors.Card,
            shape = RoundedCornerShape(24.dp),
            title = {
                Text(
                    text = if (isManual) "Eliminar movimiento" else "Excluir movimiento de caja",
                    fontSize = 17.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = IwmColors.TextPrimary,
                )
            },
            text = {
                Text(
                    text = if (isManual) {
                        "¿Eliminar el movimiento de ${target.person.ifBlank { "Caja" }} por ${formatDop(target.amount)}? Esta acción no se puede deshacer."
                    } else {
                        "¿Excluir el movimiento de ${target.person.ifBlank { "Caja" }} por ${formatDop(target.amount)} del cuadre de caja?"
                    },
                    fontSize = 13.sp,
                    color = IwmColors.TextSecondary,
                )
            },
            confirmButton = {
                TextButton(
                    enabled = !isDeleting,
                    onClick = {
                        isDeleting = true
                        scope.launch {
                            try {
                                api.deleteCashMovement(target.id, target.sourceType)
                                movementToDelete = null
                                Toast.makeText(context, "Movimiento eliminado.", Toast.LENGTH_SHORT).show()
                                refreshTick++
                            } catch (cancelled: CancellationException) {
                                throw cancelled
                            } catch (e: Exception) {
                                Toast.makeText(
                                    context,
                                    e.message ?: "No se pudo eliminar el movimiento.",
                                    Toast.LENGTH_LONG,
                                ).show()
                            } finally {
                                isDeleting = false
                            }
                        }
                    },
                ) {
                    Text(
                        text = if (isDeleting) "Eliminando..." else "Eliminar",
                        color = IwmColors.DangerSolid,
                        fontWeight = FontWeight.Bold,
                    )
                }
            },
            dismissButton = {
                TextButton(
                    enabled = !isDeleting,
                    onClick = { movementToDelete = null },
                ) {
                    Text("Cancelar", color = IwmColors.TextSecondary, fontWeight = FontWeight.SemiBold)
                }
            },
        )
    }
}

@Composable
private fun CashActionPill(
    text: String,
    icon: ImageVector,
    containerColor: Color,
    contentColor: Color,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    border: BorderStroke? = null,
) {
    val shape = RoundedCornerShape(999.dp)
    Box(
        modifier = modifier
            .height(38.dp)
            .clip(shape)
            .background(containerColor)
            .then(if (border != null) Modifier.border(border, shape) else Modifier)
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp),
        contentAlignment = Alignment.Center,
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = contentColor,
                modifier = Modifier.size(16.dp),
            )
            Spacer(Modifier.width(5.dp))
            Text(
                text = text,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                color = contentColor,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun CashHeroStat(
    label: String,
    value: String,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier, horizontalAlignment = Alignment.CenterHorizontally) {
        Text(
            text = label,
            fontSize = 10.sp,
            color = Color.White.copy(alpha = 0.8f),
            fontWeight = FontWeight.Medium,
            maxLines = 1,
        )
        Spacer(Modifier.height(1.dp))
        Text(
            text = value,
            fontSize = 12.sp,
            color = Color.White,
            fontWeight = FontWeight.ExtraBold,
            style = TextStyle(fontFeatureSettings = "tnum"),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun CashMovementRow(
    movement: CashLedgerMovement,
    isRevealed: Boolean,
    onRevealChange: (Boolean) -> Unit,
    onEdit: (() -> Unit)?,
    onDelete: (() -> Unit)?,
    showBottomDivider: Boolean,
) {
    val isIncome = movement.type.equals("IN", ignoreCase = true)
    val baseStripeColor = if (isIncome) IwmColors.ActionPrimary else IwmColors.DangerSolid
    val stripeColor = if (movement.affectsBalance) baseStripeColor else baseStripeColor.copy(alpha = 0.60f)
    val amountColor = when {
        !movement.affectsBalance -> IwmColors.TextMuted
        isIncome -> IwmColors.SuccessInk
        else -> IwmColors.DangerInk
    }
    val sign = if (isIncome) "+" else "−"

    val hasActions = onEdit != null || onDelete != null
    val actionCount = (if (onEdit != null) 1 else 0) + (if (onDelete != null) 1 else 0)
    val revealWidthDp = if (actionCount == 2) 136.dp else if (actionCount == 1) 68.dp else 0.dp
    val density = LocalDensity.current
    val revealWidthPx = remember(revealWidthDp, density) { with(density) { revealWidthDp.toPx() } }

    var isDragging by remember(movement.id, movement.sourceType) { mutableStateOf(false) }
    var rawDragOffsetPx by remember(movement.id, movement.sourceType) { mutableFloatStateOf(0f) }

    val targetOffsetPx = when {
        !hasActions -> 0f
        isDragging -> rawDragOffsetPx
        isRevealed -> -revealWidthPx
        else -> 0f
    }

    val animatedOffsetPx by animateFloatAsState(
        targetValue = targetOffsetPx,
        animationSpec = spring(
            dampingRatio = Spring.DampingRatioNoBouncy,
            stiffness = Spring.StiffnessMedium,
        ),
        label = "cash_swipe_offset",
    )

    val displayedOffsetPx = if (isDragging) rawDragOffsetPx else animatedOffsetPx
    val revealedWidthPx = (-displayedOffsetPx).coerceAtLeast(0f)
    val eachActionWidthDp = remember(revealedWidthPx, actionCount, density) {
        if (actionCount > 0) with(density) { (revealedWidthPx / actionCount).toDp() } else 0.dp
    }

    Column(modifier = Modifier.fillMaxWidth()) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .clipToBounds(),
        ) {
            if (hasActions && revealedWidthPx > 0.5f) {
                Row(
                    modifier = Modifier
                        .matchParentSize(),
                    horizontalArrangement = Arrangement.End,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (onEdit != null) {
                        Box(
                            modifier = Modifier
                                .width(eachActionWidthDp)
                                .fillMaxHeight()
                                .background(IwmColors.InfoInk)
                                .clickable {
                                    onRevealChange(false)
                                    onEdit()
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.Center,
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Edit,
                                    contentDescription = "Editar",
                                    tint = Color.White,
                                    modifier = Modifier.size(17.dp),
                                )
                                Spacer(Modifier.height(2.dp))
                                Text(
                                    text = "Editar",
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = Color.White,
                                    maxLines = 1,
                                    softWrap = false,
                                    overflow = TextOverflow.Clip,
                                )
                            }
                        }
                    }
                    if (onDelete != null) {
                        Box(
                            modifier = Modifier
                                .width(eachActionWidthDp)
                                .fillMaxHeight()
                                .background(IwmColors.DangerSolid)
                                .clickable {
                                    onRevealChange(false)
                                    onDelete()
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.Center,
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.DeleteOutline,
                                    contentDescription = "Eliminar",
                                    tint = Color.White,
                                    modifier = Modifier.size(17.dp),
                                )
                                Spacer(Modifier.height(2.dp))
                                Text(
                                    text = "Eliminar",
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = Color.White,
                                    maxLines = 1,
                                    softWrap = false,
                                    overflow = TextOverflow.Clip,
                                )
                            }
                        }
                    }
                }
            }

            Surface(
                color = IwmColors.Card,
                shape = RoundedCornerShape(0.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .offset { IntOffset(displayedOffsetPx.roundToInt(), 0) }
                    .then(
                        if (hasActions) {
                            Modifier.pointerInput(revealWidthPx, isRevealed) {
                                val velocityTracker = VelocityTracker()
                                detectHorizontalDragGestures(
                                    onDragStart = {
                                        velocityTracker.resetTracking()
                                        rawDragOffsetPx = if (isRevealed) -revealWidthPx else 0f
                                        isDragging = true
                                    },
                                    onDragEnd = {
                                        val velocityX = velocityTracker.calculateVelocity().x
                                        val shouldOpen = when {
                                            velocityX < -650f -> true
                                            velocityX > 650f -> false
                                            else -> rawDragOffsetPx < -revealWidthPx * 0.45f
                                        }
                                        isDragging = false
                                        onRevealChange(shouldOpen)
                                    },
                                    onDragCancel = {
                                        isDragging = false
                                        onRevealChange(false)
                                    },
                                    onHorizontalDrag = { change, dragAmount ->
                                        velocityTracker.addPosition(change.uptimeMillis, change.position)
                                        rawDragOffsetPx = (rawDragOffsetPx + dragAmount).coerceIn(-revealWidthPx * 1.12f, 0f)
                                    },
                                )
                            }
                        } else {
                            Modifier
                        }
                    )
                    .clickable(enabled = isRevealed) { onRevealChange(false) },
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(IntrinsicSize.Min),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(
                        modifier = Modifier
                            .width(3.dp)
                            .fillMaxHeight()
                            .background(stripeColor),
                    )

                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = movement.person.ifBlank { movement.category.ifBlank { "Movimiento" } },
                                fontSize = 13.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = IwmColors.TextPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )

                            val detail = listOfNotNull(
                                movement.category.takeIf { it.isNotBlank() },
                                movement.description.takeIf { it.isNotBlank() && it != movement.category },
                            ).joinToString(" · ")
                            if (detail.isNotBlank()) {
                                Spacer(Modifier.height(1.dp))
                                Text(
                                    text = detail,
                                    fontSize = 11.5.sp,
                                    color = IwmColors.TextMuted,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }

                            val meta = listOfNotNull(
                                movement.code.takeIf { it.isNotBlank() },
                                movement.paymentMethod?.takeIf { it.isNotBlank() },
                            ).joinToString(" · ")
                            if (meta.isNotBlank() || !movement.affectsBalance) {
                                Spacer(Modifier.height(3.dp))
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    if (meta.isNotBlank()) {
                                        Text(
                                            text = meta,
                                            fontSize = 10.5.sp,
                                            color = IwmColors.TextMuted,
                                            style = TextStyle(fontFeatureSettings = "tnum"),
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                    if (!movement.affectsBalance) {
                                        StatusPill(
                                            text = "Externo",
                                            backgroundColor = IwmColors.WarningBg,
                                            textColor = IwmColors.WarningInk,
                                        )
                                    }
                                }
                            }
                        }

                        Spacer(Modifier.width(8.dp))

                        Text(
                            text = "$sign${formatDop(kotlin.math.abs(movement.amount))}",
                            fontSize = 13.5.sp,
                            fontWeight = FontWeight.Bold,
                            color = amountColor,
                            style = TextStyle(fontFeatureSettings = "tnum"),
                            maxLines = 1,
                        )
                    }
                }
            }
        }
        if (showBottomDivider) {
            HorizontalDivider(
                color = IwmColors.BorderSoft,
                thickness = 0.8.dp,
            )
        }
    }
}

@Composable
private fun EditCashMovementDialog(
    movement: CashLedgerMovement,
    onDismiss: () -> Unit,
    onSubmit: (UpdateCashMovementRequest, onDone: (String?) -> Unit) -> Unit,
) {
    val isManual = movement.sourceType.equals("MANUAL", ignoreCase = true)
    var type by remember { mutableStateOf(if (movement.type.equals("OUT", ignoreCase = true)) "OUT" else "IN") }
    var person by remember { mutableStateOf(movement.person) }
    var amountText by remember { mutableStateOf(if (movement.amount > 0) movement.amount.toString().removeSuffix(".0") else "") }
    var category by remember { mutableStateOf(movement.category) }
    var paymentMethod by remember { mutableStateOf(movement.paymentMethod?.takeIf { it.isNotBlank() } ?: "Efectivo") }
    var description by remember { mutableStateOf(movement.description) }
    var affectsBalance by remember { mutableStateOf(movement.affectsBalance) }

    var isSubmitting by remember { mutableStateOf(false) }
    var formError by remember { mutableStateOf<String?>(null) }

    val accent = if (type == "IN") IwmColors.ActionPrimary else IwmColors.DangerSolid

    Dialog(
        onDismissRequest = { if (!isSubmitting) onDismiss() },
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            shape = RoundedCornerShape(26.dp),
            color = IwmColors.Card,
            shadowElevation = 8.dp,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 18.dp, vertical = 24.dp),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(20.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        modifier = Modifier
                            .size(40.dp)
                            .clip(CircleShape)
                            .background(IwmColors.InfoBg),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Edit,
                            contentDescription = null,
                            tint = IwmColors.InfoInk,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                    Spacer(Modifier.width(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = if (isManual) "Editar movimiento" else "Configurar movimiento",
                            fontSize = 18.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = IwmColors.TextPrimary,
                        )
                        Text(
                            text = if (isManual) "Movimiento manual" else "Registro del sistema (${movement.sourceType})",
                            fontSize = 12.sp,
                            color = IwmColors.TextMuted,
                        )
                    }
                    IconButton(onClick = { if (!isSubmitting) onDismiss() }) {
                        Icon(Icons.Rounded.Close, contentDescription = "Cerrar", tint = IwmColors.TextMuted)
                    }
                }

                Spacer(Modifier.height(14.dp))

                if (!formError.isNullOrBlank()) {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = IwmColors.DangerBg,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(bottom = 10.dp),
                    ) {
                        Text(
                            text = formError.orEmpty(),
                            color = IwmColors.DangerInk,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(10.dp),
                        )
                    }
                }

                if (isManual) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterPillChip(
                            label = "Entrada",
                            selected = type == "IN",
                            onClick = { type = "IN" },
                        )
                        FilterPillChip(
                            label = "Salida",
                            selected = type == "OUT",
                            onClick = { type = "OUT" },
                        )
                    }
                    Spacer(Modifier.height(10.dp))

                    OutlinedTextField(
                        value = person,
                        onValueChange = { person = it; formError = null },
                        label = { Text("Persona / Concepto *", fontSize = 12.sp) },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words),
                        shape = RoundedCornerShape(14.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = accent,
                            unfocusedBorderColor = IwmColors.BorderSoft,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(10.dp))

                    OutlinedTextField(
                        value = amountText,
                        onValueChange = { input ->
                            amountText = input.filter { it.isDigit() || it == '.' || it == ',' }
                            formError = null
                        },
                        label = { Text("Monto (RD$) *", fontSize = 12.sp) },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        shape = RoundedCornerShape(14.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = accent,
                            unfocusedBorderColor = IwmColors.BorderSoft,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(10.dp))

                    OutlinedTextField(
                        value = category,
                        onValueChange = { category = it },
                        label = { Text("Categoría", fontSize = 12.sp) },
                        singleLine = true,
                        shape = RoundedCornerShape(14.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = accent,
                            unfocusedBorderColor = IwmColors.BorderSoft,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(10.dp))

                    Text(
                        text = "Método de pago",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = IwmColors.TextSecondary,
                    )
                    Spacer(Modifier.height(6.dp))
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        cashPaymentMethods.forEach { method ->
                            FilterPillChip(
                                label = method,
                                selected = paymentMethod == method,
                                onClick = { paymentMethod = method },
                            )
                        }
                    }
                    Spacer(Modifier.height(10.dp))

                    OutlinedTextField(
                        value = description,
                        onValueChange = { description = it },
                        label = { Text("Detalle / Descripción", fontSize = 12.sp) },
                        minLines = 2,
                        shape = RoundedCornerShape(14.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = accent,
                            unfocusedBorderColor = IwmColors.BorderSoft,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    )
                } else {
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = IwmColors.SurfaceSubtle,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Text(
                                text = movement.person.ifBlank { movement.category },
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Bold,
                                color = IwmColors.TextPrimary,
                            )
                            Text(
                                text = "${if (movement.type.equals("IN", true)) "Entrada" else "Salida"} · ${formatDop(movement.amount)}",
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = if (movement.type.equals("IN", true)) IwmColors.SuccessInk else IwmColors.DangerInk,
                            )
                            if (movement.description.isNotBlank()) {
                                Text(
                                    text = movement.description,
                                    fontSize = 12.sp,
                                    color = IwmColors.TextSecondary,
                                )
                            }
                            movement.paymentMethod?.takeIf { it.isNotBlank() }?.let {
                                Text(
                                    text = "Método: $it",
                                    fontSize = 11.5.sp,
                                    color = IwmColors.TextMuted,
                                )
                            }
                        }
                    }
                }

                Spacer(Modifier.height(12.dp))

                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = IwmColors.SurfaceSubtle,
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
                                text = "Cuenta en el saldo de Caja",
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                                color = IwmColors.TextPrimary,
                            )
                            Text(
                                text = if (affectsBalance) "Se suma/resta del saldo disponible" else "Se marca como movimiento externo",
                                fontSize = 11.sp,
                                color = IwmColors.TextMuted,
                            )
                        }
                        Switch(
                            checked = affectsBalance,
                            onCheckedChange = { affectsBalance = it },
                            colors = SwitchDefaults.colors(
                                checkedThumbColor = Color.White,
                                checkedTrackColor = accent,
                            ),
                        )
                    }
                }

                Spacer(Modifier.height(18.dp))

                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    PolymetSecondaryButton(
                        text = "Cancelar",
                        onClick = onDismiss,
                        enabled = !isSubmitting,
                        modifier = Modifier.weight(1f),
                    )
                    PolymetPrimaryButton(
                        text = "Guardar cambios",
                        containerColor = accent,
                        contentColor = Color.White,
                        loading = isSubmitting,
                        onClick = {
                            val req = if (isManual) {
                                val cleanPerson = person.trim()
                                val parsedAmount = amountText.trim().replace(",", ".").toDoubleOrNull()
                                if (cleanPerson.isBlank()) {
                                    formError = "Ingresa la persona o concepto."
                                    return@PolymetPrimaryButton
                                }
                                if (parsedAmount == null || parsedAmount <= 0.0) {
                                    formError = "Ingresa un monto válido mayor que cero."
                                    return@PolymetPrimaryButton
                                }
                                UpdateCashMovementRequest(
                                    type = type,
                                    person = cleanPerson,
                                    amount = parsedAmount,
                                    category = category.trim().ifBlank { null },
                                    paymentMethod = paymentMethod,
                                    description = description.trim().ifBlank { null },
                                    affectsBalance = affectsBalance,
                                )
                            } else {
                                UpdateCashMovementRequest(
                                    affectsBalance = affectsBalance,
                                )
                            }
                            isSubmitting = true
                            formError = null
                            onSubmit(req) { err ->
                                isSubmitting = false
                                if (err != null) formError = err
                            }
                        },
                        modifier = Modifier.weight(1.3f),
                    )
                }
            }
        }
    }
}

@Composable
private fun CreateCashMovementDialog(
    initialType: String,
    movementDateIso: String,
    onDismiss: () -> Unit,
    onSubmit: (CreateCashMovementRequest, onDone: (String?) -> Unit) -> Unit,
) {
    val isIncome = initialType == "IN"
    val accent = if (isIncome) IwmColors.ActionPrimary else IwmColors.DangerSolid

    var person by remember { mutableStateOf("") }
    var amountText by remember { mutableStateOf("") }
    var category by remember { mutableStateOf(if (isIncome) "Entrada manual" else "Gasto operativo") }
    var paymentMethod by remember { mutableStateOf("Efectivo") }
    var description by remember { mutableStateOf("") }
    var affectsBalance by remember { mutableStateOf(true) }

    var isSubmitting by remember { mutableStateOf(false) }
    var formError by remember { mutableStateOf<String?>(null) }

    Dialog(
        onDismissRequest = { if (!isSubmitting) onDismiss() },
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            shape = RoundedCornerShape(26.dp),
            color = IwmColors.Card,
            shadowElevation = 8.dp,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 18.dp, vertical = 24.dp),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(20.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        modifier = Modifier
                            .size(40.dp)
                            .clip(CircleShape)
                            .background(if (isIncome) IwmColors.SuccessBg else IwmColors.DangerBg),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = if (isIncome) Icons.Rounded.Add else Icons.Rounded.Remove,
                            contentDescription = null,
                            tint = if (isIncome) IwmColors.SuccessInk else IwmColors.DangerInk,
                            modifier = Modifier.size(22.dp),
                        )
                    }
                    Spacer(Modifier.width(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = if (isIncome) "Registrar entrada" else "Registrar salida",
                            fontSize = 18.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = IwmColors.TextPrimary,
                        )
                        Text(
                            text = "Fecha: ${formatShortDate(movementDateIso)}",
                            fontSize = 12.sp,
                            color = IwmColors.TextMuted,
                        )
                    }
                    IconButton(onClick = { if (!isSubmitting) onDismiss() }) {
                        Icon(Icons.Rounded.Close, contentDescription = "Cerrar", tint = IwmColors.TextMuted)
                    }
                }

                Spacer(Modifier.height(14.dp))

                if (!formError.isNullOrBlank()) {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = IwmColors.DangerBg,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(bottom = 10.dp),
                    ) {
                        Text(
                            text = formError.orEmpty(),
                            color = IwmColors.DangerInk,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(10.dp),
                        )
                    }
                }

                OutlinedTextField(
                    value = person,
                    onValueChange = { person = it; formError = null },
                    label = { Text("Persona / Concepto *", fontSize = 12.sp) },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words),
                    shape = RoundedCornerShape(14.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = accent,
                        unfocusedBorderColor = IwmColors.BorderSoft,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                )

                Spacer(Modifier.height(10.dp))

                OutlinedTextField(
                    value = amountText,
                    onValueChange = { input ->
                        amountText = input.filter { it.isDigit() || it == '.' || it == ',' }
                        formError = null
                    },
                    label = { Text("Monto (RD$) *", fontSize = 12.sp) },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    shape = RoundedCornerShape(14.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = accent,
                        unfocusedBorderColor = IwmColors.BorderSoft,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                )

                Spacer(Modifier.height(10.dp))

                OutlinedTextField(
                    value = category,
                    onValueChange = { category = it },
                    label = { Text("Categoría", fontSize = 12.sp) },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                    shape = RoundedCornerShape(14.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = accent,
                        unfocusedBorderColor = IwmColors.BorderSoft,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                )

                Spacer(Modifier.height(12.dp))

                Text(
                    text = "Método de pago",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = IwmColors.TextSecondary,
                )
                Spacer(Modifier.height(6.dp))

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    cashPaymentMethods.forEach { method ->
                        FilterPillChip(
                            label = method,
                            selected = paymentMethod == method,
                            onClick = { paymentMethod = method },
                        )
                    }
                }

                Spacer(Modifier.height(10.dp))

                OutlinedTextField(
                    value = description,
                    onValueChange = { description = it },
                    label = { Text("Descripción (opcional)", fontSize = 12.sp) },
                    singleLine = false,
                    minLines = 2,
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                    shape = RoundedCornerShape(14.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = accent,
                        unfocusedBorderColor = IwmColors.BorderSoft,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                )

                Spacer(Modifier.height(12.dp))

                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = IwmColors.SurfaceSubtle,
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
                                text = "Afecta saldo en caja",
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                                color = IwmColors.TextPrimary,
                            )
                            Text(
                                text = if (affectsBalance) "Se suma/resta del cuadre diario" else "Se registra como movimiento externo",
                                fontSize = 11.sp,
                                color = IwmColors.TextMuted,
                            )
                        }
                        Switch(
                            checked = affectsBalance,
                            onCheckedChange = { affectsBalance = it },
                            colors = SwitchDefaults.colors(
                                checkedThumbColor = Color.White,
                                checkedTrackColor = accent,
                            ),
                        )
                    }
                }

                Spacer(Modifier.height(18.dp))

                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    PolymetSecondaryButton(
                        text = "Cancelar",
                        onClick = onDismiss,
                        enabled = !isSubmitting,
                        modifier = Modifier.weight(1f),
                    )
                    PolymetPrimaryButton(
                        text = if (isIncome) "Guardar entrada" else "Guardar salida",
                        containerColor = accent,
                        contentColor = Color.White,
                        loading = isSubmitting,
                        onClick = {
                            val cleanPerson = person.trim()
                            val parsedAmount = amountText.trim().replace(",", ".").toDoubleOrNull()
                            if (cleanPerson.isBlank()) {
                                formError = "Ingresa la persona o concepto."
                                return@PolymetPrimaryButton
                            }
                            if (parsedAmount == null || parsedAmount <= 0.0) {
                                formError = "Ingresa un monto válido mayor que cero."
                                return@PolymetPrimaryButton
                            }
                            val resolvedMovementDate = if (movementDateIso == todayIsoDate()) {
                                Instant.now().toString()
                            } else {
                                "${movementDateIso}T16:00:00.000Z"
                            }
                            isSubmitting = true
                            formError = null
                            onSubmit(
                                CreateCashMovementRequest(
                                    type = initialType,
                                    person = cleanPerson,
                                    amount = parsedAmount,
                                    movementDate = resolvedMovementDate,
                                    category = category.trim().ifBlank { "Movimiento manual" },
                                    paymentMethod = paymentMethod,
                                    description = description.trim().ifBlank { null },
                                    affectsBalance = affectsBalance,
                                )
                            ) { err ->
                                isSubmitting = false
                                if (err != null) formError = err
                            }
                        },
                        modifier = Modifier.weight(1.3f),
                    )
                }
            }
        }
    }
}

private fun parseMovementSortMillis(raw: String): Long {
    val value = raw.trim()
    if (value.isBlank()) return Long.MAX_VALUE
    runCatching { return Instant.parse(value).toEpochMilli() }
    runCatching { return OffsetDateTime.parse(value).toInstant().toEpochMilli() }
    runCatching { return LocalDateTime.parse(value).toInstant(ZoneOffset.UTC).toEpochMilli() }
    runCatching {
        return LocalDate.parse(value.take(10))
            .atStartOfDay(ZoneOffset.UTC)
            .toInstant()
            .toEpochMilli()
    }
    return Long.MAX_VALUE
}

private fun formatCashDateLabel(date: LocalDate): String {
    val dayName = when (date.dayOfWeek) {
        DayOfWeek.MONDAY -> "Lun"
        DayOfWeek.TUESDAY -> "Mar"
        DayOfWeek.WEDNESDAY -> "Mié"
        DayOfWeek.THURSDAY -> "Jue"
        DayOfWeek.FRIDAY -> "Vie"
        DayOfWeek.SATURDAY -> "Sáb"
        DayOfWeek.SUNDAY -> "Dom"
    }
    return "$dayName, ${formatShortDate(date.format(DateTimeFormatter.ISO_LOCAL_DATE))}"
}
