package com.inversioneswilliansmarte.app.ui.screens

import android.widget.Toast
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CalendarToday
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.inversioneswilliansmarte.app.data.ClientListItem
import com.inversioneswilliansmarte.app.data.CreateLoanRequest
import com.inversioneswilliansmarte.app.data.IwmApiClient
import com.inversioneswilliansmarte.app.data.LoanListItem
import com.inversioneswilliansmarte.app.data.LoanProductItem
import com.inversioneswilliansmarte.app.data.PortfolioItem
import com.inversioneswilliansmarte.app.ui.components.EmptyState
import com.inversioneswilliansmarte.app.ui.components.ErrorState
import com.inversioneswilliansmarte.app.ui.components.FilterPillChip
import com.inversioneswilliansmarte.app.ui.components.LoadingState
import com.inversioneswilliansmarte.app.ui.components.MoneyText
import com.inversioneswilliansmarte.app.ui.components.PolymetCard
import com.inversioneswilliansmarte.app.ui.components.PolymetPrimaryButton
import com.inversioneswilliansmarte.app.ui.components.PolymetSearchBar
import com.inversioneswilliansmarte.app.ui.components.PolymetSecondaryButton
import com.inversioneswilliansmarte.app.ui.components.PolymetTopBar
import com.inversioneswilliansmarte.app.ui.components.StatusPill
import com.inversioneswilliansmarte.app.ui.components.formatDop
import com.inversioneswilliansmarte.app.ui.components.formatShortDate
import com.inversioneswilliansmarte.app.ui.components.loanStatusBadgeColors
import com.inversioneswilliansmarte.app.ui.components.todayIsoDate
import com.inversioneswilliansmarte.app.ui.theme.IwmColors
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.format.DateTimeFormatter

private data class LoanStatusFilterOption(
    val label: String,
    val status: String?,
)

private val LOAN_STATUS_FILTERS = listOf(
    LoanStatusFilterOption("Todos", null),
    LoanStatusFilterOption("Activos", "ACTIVE"),
    LoanStatusFilterOption("Atrasados", "OVERDUE"),
    LoanStatusFilterOption("Saldados", "PAID"),
)

private val AMORTIZATION_TYPE_OPTIONS = listOf(
    "FIXED" to "Tasa fija",
    "INDEFINITE" to "Indefinido",
    "REDUCING" to "Sin interés",
)

private val PAYMENT_FREQ_OPTIONS = listOf(
    "MONTHLY" to "Mensual",
    "BIWEEKLY" to "Quincenal",
    "WEEKLY" to "Semanal",
)

private val QUICK_PRINCIPAL_AMOUNTS = listOf(5000, 10000, 20000, 50000)
private val QUICK_INTEREST_RATES = listOf(5, 10, 15, 20)

@Composable
fun LoansScreen(
    api: IwmApiClient,
    onOpenLoan: (String) -> Unit,
) {
    val context = LocalContext.current
    val syncRevision by api.syncRevision.collectAsState()
    val currentUser by api.session.userFlow.collectAsState()
    val canCreateLoan = remember(currentUser) { api.session.can("loans.create") }
    var search by remember { mutableStateOf("") }
    var debouncedSearch by remember { mutableStateOf("") }
    var selectedStatus by remember { mutableStateOf<String?>(null) }
    var refreshTick by remember { mutableIntStateOf(0) }

    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var loans by remember { mutableStateOf<List<LoanListItem>>(emptyList()) }
    var totalCount by remember { mutableIntStateOf(0) }
    var totalPrincipal by remember { mutableStateOf(0.0) }

    var showCreateDialog by remember { mutableStateOf(false) }

    LaunchedEffect(search) {
        delay(280)
        debouncedSearch = search.trim()
    }

    LaunchedEffect(debouncedSearch, selectedStatus, refreshTick) {
        loading = true
        error = null
        try {
            val res = api.getLoans(
                search = debouncedSearch.ifBlank { null },
                status = selectedStatus,
                take = 100,
            )
            loans = res.data
            totalCount = res.total
            totalPrincipal = res.totalPrincipal
        } catch (e: Exception) {
            error = e.message ?: "Error al cargar los préstamos."
        } finally {
            loading = false
        }
    }

    LaunchedEffect(syncRevision) {
        if (syncRevision <= 0) return@LaunchedEffect
        val hadData = loans.isNotEmpty()
        val hadError = error != null
        if (!hadData) loading = true
        if (hadError) error = null
        try {
            val res = api.getLoans(
                search = debouncedSearch.ifBlank { null },
                status = selectedStatus,
                take = 100,
            )
            loans = res.data
            totalCount = res.total
            totalPrincipal = res.totalPrincipal
            error = null
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (e: Exception) {
            if (!hadData || hadError) {
                error = e.message ?: "Error al cargar los préstamos."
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
            title = "Préstamos",
            subtitle = if (!loading && error == null) {
                "$totalCount préstamos · ${formatDop(totalPrincipal, 0)}"
            } else {
                null
            },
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
                        contentDescription = "Actualizar préstamos",
                        tint = IwmColors.TextSecondary,
                        modifier = Modifier.size(20.dp),
                    )
                }
                if (canCreateLoan) {
                    PolymetPrimaryButton(
                        text = "Nuevo",
                        icon = Icons.Rounded.Add,
                        onClick = { showCreateDialog = true },
                        height = 40.dp,
                    )
                }
            },
        )

        Column(modifier = Modifier.padding(horizontal = 16.dp)) {
            PolymetSearchBar(
                value = search,
                onValueChange = { search = it },
                placeholder = "Buscar cliente o # préstamo...",
            )
            Spacer(Modifier.height(10.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                LOAN_STATUS_FILTERS.forEach { option ->
                    FilterPillChip(
                        label = option.label,
                        selected = selectedStatus == option.status,
                        onClick = { selectedStatus = option.status },
                    )
                }
            }
            Spacer(Modifier.height(12.dp))
        }

        when {
            loading && loans.isEmpty() -> LoadingState("Cargando préstamos...")
            error != null && loans.isEmpty() -> ErrorState(error.orEmpty()) { refreshTick++ }
            loans.isEmpty() -> EmptyState(
                title = "Sin préstamos encontrados",
                subtitle = if (debouncedSearch.isNotBlank() || selectedStatus != null) {
                    "Prueba cambiando el filtro o la búsqueda."
                } else {
                    "Crea el primer préstamo con el botón + Nuevo."
                },
            )
            else -> {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    if (loading) {
                        item(key = "loading_bar") {
                            LinearProgressIndicator(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(999.dp)),
                                color = IwmColors.ActionPrimary,
                                trackColor = IwmColors.PrimarySoft,
                            )
                        }
                    }
                    items(loans, key = { it.id }) { loan ->
                        LoanSlimRow(
                            loan = loan,
                            onClick = { onOpenLoan(loan.id) },
                        )
                    }
                }
            }
        }
    }

    if (showCreateDialog) {
        CreateLoanDialog(
            api = api,
            onDismiss = { showCreateDialog = false },
            onCreated = { createdId ->
                showCreateDialog = false
                refreshTick++
                Toast.makeText(context, "Préstamo creado correctamente.", Toast.LENGTH_SHORT).show()
                onOpenLoan(createdId)
            },
        )
    }
}

@Composable
private fun LoanSlimRow(
    loan: LoanListItem,
    onClick: () -> Unit,
) {
    val badgeKey = if (loan.status.equals("PAID", ignoreCase = true)) "PAID" else loan.collectionStatus
    val (statusLabel, statusBg, statusInk) = loanStatusBadgeColors(badgeKey)
    val totalInstallments = loan.totalInstallments.coerceAtLeast(0)
    val paidInstallments = loan.paidInstallments.coerceAtLeast(0)
    val progressLabel = if (totalInstallments > 0) "$paidInstallments/$totalInstallments" else "$paidInstallments"

    PolymetCard(
        padding = 14.dp,
        onClick = onClick,
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = IwmColors.PrimarySoft,
            ) {
                Text(
                    text = "#${loan.loanNumber}",
                    color = IwmColors.BrandInk,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.ExtraBold,
                    modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp),
                )
            }
            Spacer(Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = loan.client.fullName.ifBlank { "Cliente #${loan.clientId}" },
                    fontSize = 14.5.sp,
                    fontWeight = FontWeight.Bold,
                    color = IwmColors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(Modifier.height(2.dp))
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.CalendarToday,
                        contentDescription = null,
                        tint = IwmColors.TextMuted,
                        modifier = Modifier.size(12.dp),
                    )
                    Text(
                        text = if (loan.status.equals("PAID", ignoreCase = true)) {
                            "Saldado"
                        } else {
                            "Próx. ${formatShortDate(loan.nextPaymentDate)}"
                        },
                        fontSize = 11.5.sp,
                        color = IwmColors.TextMuted,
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
            )
        }

        Spacer(Modifier.height(10.dp))
        HorizontalDivider(color = IwmColors.BorderSoft.copy(alpha = 0.7f))
        Spacer(Modifier.height(9.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column {
                Text(
                    text = "Saldo pendiente",
                    fontSize = 10.5.sp,
                    color = IwmColors.TextMuted,
                    fontWeight = FontWeight.SemiBold,
                )
                MoneyText(
                    amount = loan.balance,
                    fontSize = 16.sp,
                    color = if (badgeKey.equals("EXPIRED", true) || badgeKey.equals("LATE", true) || badgeKey.equals("OVERDUE", true)) {
                        IwmColors.DangerInk
                    } else {
                        IwmColors.TextPrimary
                    },
                )
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = IwmColors.SurfaceSubtle,
                    border = BorderStroke(1.dp, IwmColors.BorderSoft),
                ) {
                    Text(
                        text = "Cuotas $progressLabel",
                        color = IwmColors.TextSecondary,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                }
            }
        }
    }
}

@Composable
internal fun CreateLoanDialog(
    api: IwmApiClient,
    onDismiss: () -> Unit,
    onCreated: (String) -> Unit,
    preselectedClientId: Int? = null,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var loadingMeta by remember { mutableStateOf(true) }
    var metaError by remember { mutableStateOf<String?>(null) }
    var clients by remember { mutableStateOf<List<ClientListItem>>(emptyList()) }
    var products by remember { mutableStateOf<List<LoanProductItem>>(emptyList()) }
    var portfolios by remember { mutableStateOf<List<PortfolioItem>>(emptyList()) }

    var selectedClient by remember { mutableStateOf<ClientListItem?>(null) }
    var selectedPortfolio by remember { mutableStateOf<PortfolioItem?>(null) }
    var showClientPicker by remember { mutableStateOf(false) }

    var amortizationType by remember { mutableStateOf("FIXED") }
    var paymentFrequency by remember { mutableStateOf("MONTHLY") }
    var principalText by remember { mutableStateOf("") }
    var interestRateText by remember { mutableStateOf("10") }
    var termText by remember { mutableStateOf("12") }
    var startDateText by remember { mutableStateOf(todayIsoDate()) }
    var firstPaymentDateText by remember {
        mutableStateOf(calculateFirstPaymentDate(todayIsoDate(), "MONTHLY"))
    }
    var customPaymentText by remember { mutableStateOf("") }
    var closingFeeText by remember { mutableStateOf("") }
    var skipNonWorkingDays by remember { mutableStateOf(true) }
    var lateFeeEnabled by remember { mutableStateOf(true) }
    var notes by remember { mutableStateOf("") }

    var submitting by remember { mutableStateOf(false) }
    var submitError by remember { mutableStateOf<String?>(null) }
    var reloadTick by remember { mutableIntStateOf(0) }

    LaunchedEffect(reloadTick) {
        loadingMeta = true
        metaError = null
        try {
            val (clientsRes, productsRes, portfoliosRes) = coroutineScope {
                val c = async { api.getClients(take = 100) }
                val p = async { api.getLoanProducts() }
                val pf = async { runCatching { api.getPortfolios() }.getOrDefault(emptyList()) }
                Triple(c.await(), p.await(), pf.await())
            }
            clients = clientsRes.data
            products = productsRes
            portfolios = portfoliosRes
            if (preselectedClientId != null && selectedClient == null) {
                selectedClient = clientsRes.data.firstOrNull { it.id == preselectedClientId }
            }
        } catch (e: Exception) {
            metaError = e.message ?: "No se pudieron cargar clientes, productos y carteras."
        } finally {
            loadingMeta = false
        }
    }

    val isIndefinite = amortizationType == "INDEFINITE"
    val isNoInterest = amortizationType == "REDUCING"
    val portfolioBlocksLateFee = selectedPortfolio?.noLateFee == true

    // Live calculation matching Web NewLoanPage formula
    val principalVal = parseLoanAmount(principalText)?.takeIf { it > 0.0 } ?: 0.0
    val rawRateVal = if (isNoInterest) 0.0 else (parseLoanAmount(interestRateText)?.takeIf { it >= 0.0 } ?: 0.0)
    val periodicRate = when (paymentFrequency) {
        "BIWEEKLY" -> rawRateVal / 2.0
        "WEEKLY" -> rawRateVal / 4.0
        else -> rawRateVal
    }
    val effectiveTerm = if (isIndefinite) 1 else (termText.toIntOrNull()?.takeIf { it >= 1 } ?: 1)
    val customPmtVal = parseLoanAmount(customPaymentText)?.takeIf { it > 0.0 }
    val closingFeeVal = parseLoanAmount(closingFeeText)?.takeIf { it >= 0.0 } ?: 0.0

    val periodicInterest = if (isNoInterest) 0.0 else principalVal * (periodicRate / 100.0)
    val estimatedPayment = when {
        principalVal <= 0.0 -> 0.0
        isNoInterest -> principalVal / effectiveTerm
        isIndefinite -> customPmtVal ?: periodicInterest
        else -> customPmtVal ?: ((principalVal / effectiveTerm) + periodicInterest)
    }
    val totalToPay = when {
        principalVal <= 0.0 -> 0.0
        isIndefinite -> principalVal + estimatedPayment
        else -> estimatedPayment * effectiveTerm
    }
    val totalInterest = when {
        principalVal <= 0.0 || isNoInterest -> 0.0
        isIndefinite -> estimatedPayment
        else -> (totalToPay - principalVal).coerceAtLeast(0.0)
    }
    val netToDeliver = (principalVal - closingFeeVal).coerceAtLeast(0.0)

    Dialog(
        onDismissRequest = { if (!submitting) onDismiss() },
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 20.dp)
                .heightIn(max = 760.dp),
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
                            text = "Nuevo préstamo",
                            fontSize = 18.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = IwmColors.TextPrimary,
                        )
                        Text(
                            text = "Inicio ${formatShortDate(startDateText)}",
                            fontSize = 12.sp,
                            color = IwmColors.TextMuted,
                        )
                    }
                    IconButton(onClick = { if (!submitting) onDismiss() }) {
                        Icon(Icons.Rounded.Close, contentDescription = "Cerrar", tint = IwmColors.TextSecondary)
                    }
                }
                HorizontalDivider(color = IwmColors.BorderSoft)

                when {
                    loadingMeta -> {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(36.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            CircularProgressIndicator(color = IwmColors.ActionPrimary)
                        }
                    }
                    metaError != null -> {
                        Column(
                            modifier = Modifier.padding(20.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            Text(metaError.orEmpty(), fontSize = 13.sp, color = IwmColors.DangerInk)
                            Spacer(Modifier.height(12.dp))
                            PolymetPrimaryButton(text = "Reintentar", onClick = { reloadTick++ })
                        }
                    }
                    else -> {
                        Column(
                            modifier = Modifier
                                .weight(1f, fill = false)
                                .verticalScroll(rememberScrollState())
                                .padding(20.dp),
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            // 1. Cliente
                            Text("Cliente", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = IwmColors.TextSecondary)
                            Surface(
                                shape = RoundedCornerShape(14.dp),
                                color = IwmColors.SurfaceSubtle,
                                border = BorderStroke(
                                    1.dp,
                                    if (selectedClient != null) IwmColors.ActionPrimary else IwmColors.BorderSoft,
                                ),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(14.dp))
                                    .clickable { showClientPicker = true },
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 13.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Icon(
                                        Icons.Rounded.Person,
                                        contentDescription = null,
                                        tint = if (selectedClient != null) IwmColors.BrandInk else IwmColors.TextMuted,
                                        modifier = Modifier.size(18.dp),
                                    )
                                    Spacer(Modifier.width(10.dp))
                                    Text(
                                        text = selectedClient?.fullName ?: "Seleccionar cliente...",
                                        color = if (selectedClient != null) IwmColors.TextPrimary else IwmColors.TextMuted,
                                        fontSize = 13.5.sp,
                                        fontWeight = if (selectedClient != null) FontWeight.Bold else FontWeight.Normal,
                                        modifier = Modifier.weight(1f),
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    Icon(
                                        Icons.Rounded.KeyboardArrowDown,
                                        contentDescription = null,
                                        tint = IwmColors.TextMuted,
                                    )
                                }
                            }

                            // 2. Cartera (opcional)
                            Text("Cartera (opcional)", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = IwmColors.TextSecondary)
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                FilterPillChip(
                                    label = "Sin cartera",
                                    selected = selectedPortfolio == null,
                                    onClick = { selectedPortfolio = null },
                                )
                                portfolios.forEach { portfolio ->
                                    FilterPillChip(
                                        label = portfolio.name,
                                        selected = selectedPortfolio?.id == portfolio.id,
                                        onClick = {
                                            selectedPortfolio = portfolio
                                            if (portfolio.noLateFee) {
                                                lateFeeEnabled = false
                                            }
                                        },
                                    )
                                }
                            }
                            if (portfolioBlocksLateFee) {
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = IwmColors.WarningBg,
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Text(
                                        text = "Sin mora por política de cartera",
                                        fontSize = 11.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = IwmColors.WarningInk,
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                                    )
                                }
                            }

                            // 3. Modalidad / Tipo de cálculo
                            Text("Modalidad de cálculo", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = IwmColors.TextSecondary)
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                AMORTIZATION_TYPE_OPTIONS.forEach { (code, label) ->
                                    FilterPillChip(
                                        label = label,
                                        selected = amortizationType == code,
                                        onClick = {
                                            amortizationType = code
                                            if (code == "REDUCING") {
                                                interestRateText = "0"
                                            } else if (interestRateText == "0") {
                                                interestRateText = "10"
                                            }
                                        },
                                    )
                                }
                            }

                            // 4. Frecuencia de pago
                            Text("Frecuencia de pago", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = IwmColors.TextSecondary)
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                PAYMENT_FREQ_OPTIONS.forEach { (code, label) ->
                                    FilterPillChip(
                                        label = label,
                                        selected = paymentFrequency == code,
                                        onClick = {
                                            paymentFrequency = code
                                            firstPaymentDateText = calculateFirstPaymentDate(startDateText, code)
                                        },
                                    )
                                }
                            }

                            // 5. Capital a prestar (RD$) + chips rápidos
                            OutlinedTextField(
                                value = principalText,
                                onValueChange = { principalText = it; submitError = null },
                                label = { Text("Capital a prestar (RD$)") },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                shape = RoundedCornerShape(14.dp),
                                colors = loanFieldColors(),
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                QUICK_PRINCIPAL_AMOUNTS.forEach { amount ->
                                    val label = "RD$ ${String.format("%,d", amount)}"
                                    FilterPillChip(
                                        label = label,
                                        selected = principalVal == amount.toDouble(),
                                        onClick = {
                                            principalText = amount.toString()
                                            submitError = null
                                        },
                                    )
                                }
                            }

                            // 6. Tasa mensual (%) — oculto en Sin interés
                            if (!isNoInterest) {
                                OutlinedTextField(
                                    value = interestRateText,
                                    onValueChange = { interestRateText = it; submitError = null },
                                    label = { Text("Tasa mensual (%)") },
                                    singleLine = true,
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                    shape = RoundedCornerShape(14.dp),
                                    colors = loanFieldColors(),
                                    modifier = Modifier.fillMaxWidth(),
                                )
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    QUICK_INTEREST_RATES.forEach { rate ->
                                        FilterPillChip(
                                            label = "$rate%",
                                            selected = rawRateVal == rate.toDouble(),
                                            onClick = {
                                                interestRateText = rate.toString()
                                                submitError = null
                                            },
                                        )
                                    }
                                }
                            }

                            // 7. Número de cuotas — oculto en Indefinido
                            if (!isIndefinite) {
                                OutlinedTextField(
                                    value = termText,
                                    onValueChange = {
                                        termText = it.filter { ch -> ch.isDigit() }
                                        submitError = null
                                    },
                                    label = { Text("Número de cuotas") },
                                    singleLine = true,
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    shape = RoundedCornerShape(14.dp),
                                    colors = loanFieldColors(),
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }

                            // 8. Fecha de inicio y Primer pago
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                OutlinedTextField(
                                    value = startDateText,
                                    onValueChange = { newDate ->
                                        startDateText = newDate
                                        if (isValidIsoDate(newDate)) {
                                            firstPaymentDateText = calculateFirstPaymentDate(newDate, paymentFrequency)
                                        }
                                        submitError = null
                                    },
                                    label = { Text("Fecha de inicio") },
                                    placeholder = { Text("YYYY-MM-DD") },
                                    singleLine = true,
                                    shape = RoundedCornerShape(14.dp),
                                    colors = loanFieldColors(),
                                    modifier = Modifier.weight(1f),
                                )
                                OutlinedTextField(
                                    value = firstPaymentDateText,
                                    onValueChange = { firstPaymentDateText = it; submitError = null },
                                    label = { Text("Primer pago") },
                                    placeholder = { Text("YYYY-MM-DD") },
                                    singleLine = true,
                                    shape = RoundedCornerShape(14.dp),
                                    colors = loanFieldColors(),
                                    modifier = Modifier.weight(1f),
                                )
                            }

                            // 9. Cuota fija personalizada (opcional)
                            OutlinedTextField(
                                value = customPaymentText,
                                onValueChange = { customPaymentText = it; submitError = null },
                                label = { Text("Cuota fija personalizada (opcional)") },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                shape = RoundedCornerShape(14.dp),
                                colors = loanFieldColors(),
                                modifier = Modifier.fillMaxWidth(),
                            )

                            // 10. Gastos de cierre (RD$, opcional)
                            OutlinedTextField(
                                value = closingFeeText,
                                onValueChange = { closingFeeText = it; submitError = null },
                                label = { Text("Gastos de cierre (RD$, opcional)") },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                shape = RoundedCornerShape(14.dp),
                                colors = loanFieldColors(),
                                modifier = Modifier.fillMaxWidth(),
                            )

                            // 11. Opciones (Switches + Notas)
                            Surface(
                                shape = RoundedCornerShape(14.dp),
                                color = IwmColors.SurfaceSubtle,
                                border = BorderStroke(1.dp, IwmColors.BorderSoft),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp)) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Text(
                                            text = "Saltar domingos y feriados RD",
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = IwmColors.TextPrimary,
                                            modifier = Modifier.weight(1f),
                                        )
                                        Switch(
                                            checked = skipNonWorkingDays,
                                            onCheckedChange = { skipNonWorkingDays = it },
                                            colors = SwitchDefaults.colors(
                                                checkedThumbColor = Color.White,
                                                checkedTrackColor = IwmColors.ActionPrimary,
                                            ),
                                        )
                                    }
                                    HorizontalDivider(color = IwmColors.BorderSoft.copy(alpha = 0.7f))
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Text(
                                            text = "Cobrar mora",
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = if (portfolioBlocksLateFee) IwmColors.TextMuted else IwmColors.TextPrimary,
                                            modifier = Modifier.weight(1f),
                                        )
                                        Switch(
                                            checked = if (portfolioBlocksLateFee) false else lateFeeEnabled,
                                            onCheckedChange = { if (!portfolioBlocksLateFee) lateFeeEnabled = it },
                                            enabled = !portfolioBlocksLateFee,
                                            colors = SwitchDefaults.colors(
                                                checkedThumbColor = Color.White,
                                                checkedTrackColor = IwmColors.ActionPrimary,
                                            ),
                                        )
                                    }
                                }
                            }

                            OutlinedTextField(
                                value = notes,
                                onValueChange = { notes = it },
                                label = { Text("Notas (opcional)") },
                                maxLines = 3,
                                shape = RoundedCornerShape(14.dp),
                                colors = loanFieldColors(),
                                modifier = Modifier.fillMaxWidth(),
                            )

                            // 12. Tarjeta de Resumen en vivo
                            Surface(
                                shape = RoundedCornerShape(18.dp),
                                color = IwmColors.PrimarySoft,
                                border = BorderStroke(1.dp, IwmColors.PrimaryBorder),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(
                                    modifier = Modifier.padding(14.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Text(
                                        text = "Resumen en vivo",
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.ExtraBold,
                                        color = IwmColors.BrandInk,
                                    )
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Text(
                                            text = if (isIndefinite) "Cuota de interés" else "Cuota estimada",
                                            fontSize = 12.5.sp,
                                            color = IwmColors.TextSecondary,
                                        )
                                        Text(
                                            text = formatDop(estimatedPayment),
                                            fontSize = 16.sp,
                                            fontWeight = FontWeight.ExtraBold,
                                            color = IwmColors.BrandInk,
                                            style = TextStyle(fontFeatureSettings = "tnum"),
                                        )
                                    }
                                    HorizontalDivider(color = IwmColors.PrimaryBorder.copy(alpha = 0.7f))
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Text(
                                            text = if (isIndefinite) "Interés por período" else "Interés total",
                                            fontSize = 12.sp,
                                            color = IwmColors.TextSecondary,
                                        )
                                        Text(
                                            text = formatDop(totalInterest),
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = IwmColors.TextPrimary,
                                            style = TextStyle(fontFeatureSettings = "tnum"),
                                        )
                                    }
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Text(
                                            text = if (isIndefinite) "Capital + 1er período" else "Total a pagar",
                                            fontSize = 12.sp,
                                            color = IwmColors.TextSecondary,
                                        )
                                        Text(
                                            text = formatDop(totalToPay),
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = IwmColors.TextPrimary,
                                            style = TextStyle(fontFeatureSettings = "tnum"),
                                        )
                                    }
                                    if (closingFeeVal > 0.0) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                        ) {
                                            Text(
                                                text = "Neto a entregar",
                                                fontSize = 12.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                color = IwmColors.BrandInk,
                                            )
                                            Text(
                                                text = formatDop(netToDeliver),
                                                fontSize = 13.5.sp,
                                                fontWeight = FontWeight.ExtraBold,
                                                color = IwmColors.BrandInk,
                                                style = TextStyle(fontFeatureSettings = "tnum"),
                                            )
                                        }
                                    }
                                }
                            }

                            if (!submitError.isNullOrBlank()) {
                                Surface(
                                    shape = RoundedCornerShape(12.dp),
                                    color = IwmColors.DangerBg,
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Text(
                                        text = submitError.orEmpty(),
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
                                onClick = onDismiss,
                                enabled = !submitting,
                                modifier = Modifier.weight(1f),
                            )
                            PolymetPrimaryButton(
                                text = "Crear préstamo",
                                loading = submitting,
                                onClick = {
                                    val client = selectedClient
                                    val resolvedProduct = products.firstOrNull {
                                        it.interestType.equals(amortizationType, ignoreCase = true)
                                    } ?: products.firstOrNull()
                                    val principal = parseLoanAmount(principalText)
                                    val rate = if (isNoInterest) 0.0 else parseLoanAmount(interestRateText)
                                    val term = if (isIndefinite) 1 else termText.toIntOrNull()
                                    val closingFee = parseLoanAmount(closingFeeText)
                                    val customPmt = parseLoanAmount(customPaymentText)
                                    val cleanStartDate = startDateText.trim()
                                    val cleanFirstPayment = firstPaymentDateText.trim().ifBlank { null }

                                    submitError = when {
                                        client == null -> "Selecciona un cliente."
                                        resolvedProduct == null -> "No hay productos de préstamo configurados en el servidor."
                                        principal == null || principal <= 0.0 -> "Ingresa un capital válido mayor a 0."
                                        rate == null || rate < 0.0 -> "Ingresa una tasa mensual válida."
                                        term == null || term < 1 -> "Ingresa un número de cuotas válido (mínimo 1)."
                                        !isValidIsoDate(cleanStartDate) -> "Usa el formato YYYY-MM-DD en la fecha de inicio."
                                        cleanFirstPayment != null && !isValidIsoDate(cleanFirstPayment) ->
                                            "Usa el formato YYYY-MM-DD en la fecha del primer pago."
                                        closingFee != null && closingFee < 0.0 -> "El gasto de cierre no puede ser negativo."
                                        closingFee != null && closingFee >= principal ->
                                            "Los gastos de cierre deben ser menores al capital."
                                        customPmt != null && customPmt <= 0.0 -> "La cuota personalizada debe ser mayor a 0."
                                        else -> null
                                    }
                                    if (submitError != null) return@PolymetPrimaryButton

                                    submitting = true
                                    scope.launch {
                                        try {
                                            val created = api.createLoan(
                                                CreateLoanRequest(
                                                    clientId = client!!.id,
                                                    productId = resolvedProduct!!.id,
                                                    principal = principal!!,
                                                    interestRate = rate,
                                                    term = term!!,
                                                    startDate = cleanStartDate,
                                                    firstPaymentDate = cleanFirstPayment,
                                                    portfolioId = selectedPortfolio?.id,
                                                    amortizationType = amortizationType,
                                                    paymentFrequency = paymentFrequency,
                                                    customPayment = customPmt,
                                                    lateFeeEnabled = if (portfolioBlocksLateFee) false else lateFeeEnabled,
                                                    closingFeeAmount = closingFee?.takeIf { it > 0.0 },
                                                    skipNonWorkingDays = skipNonWorkingDays,
                                                    notes = notes.trim().ifBlank { null },
                                                )
                                            )
                                            onCreated(created.id)
                                        } catch (e: Exception) {
                                            submitError = e.message ?: "No se pudo crear el préstamo."
                                            Toast.makeText(context, submitError, Toast.LENGTH_LONG).show()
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
    }

    if (showClientPicker) {
        ClientPickerDialog(
            clients = clients,
            selectedClientId = selectedClient?.id,
            onSelect = {
                selectedClient = it
                showClientPicker = false
            },
            onDismiss = { showClientPicker = false },
        )
    }
}

@Composable
private fun ClientPickerDialog(
    clients: List<ClientListItem>,
    selectedClientId: Int?,
    onSelect: (ClientListItem) -> Unit,
    onDismiss: () -> Unit,
) {
    var query by remember { mutableStateOf("") }
    val filtered = remember(clients, query) {
        val q = query.trim().lowercase()
        if (q.isEmpty()) clients
        else clients.filter {
            it.fullName.lowercase().contains(q) ||
                (it.identification?.lowercase()?.contains(q) == true) ||
                (it.phone?.contains(q) == true)
        }
    }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 18.dp, vertical = 32.dp)
                .heightIn(max = 560.dp),
            shape = RoundedCornerShape(24.dp),
            color = IwmColors.Card,
            shadowElevation = 8.dp,
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = 18.dp, end = 10.dp, top = 14.dp, bottom = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "Seleccionar cliente",
                        fontSize = 16.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = IwmColors.TextPrimary,
                        modifier = Modifier.weight(1f),
                    )
                    IconButton(onClick = onDismiss) {
                        Icon(Icons.Rounded.Close, contentDescription = "Cerrar", tint = IwmColors.TextSecondary)
                    }
                }
                PolymetSearchBar(
                    value = query,
                    onValueChange = { query = it },
                    placeholder = "Buscar nombre, cédula o teléfono...",
                    modifier = Modifier.padding(horizontal = 16.dp),
                )
                Spacer(Modifier.height(10.dp))
                HorizontalDivider(color = IwmColors.BorderSoft)
                if (filtered.isEmpty()) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(28.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text("No se encontraron clientes.", fontSize = 13.sp, color = IwmColors.TextMuted)
                    }
                } else {
                    LazyColumn(
                        modifier = Modifier.weight(1f, fill = false),
                        contentPadding = PaddingValues(vertical = 6.dp),
                    ) {
                        items(filtered, key = { it.id }) { client ->
                            val isSelected = client.id == selectedClientId
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { onSelect(client) }
                                    .background(if (isSelected) IwmColors.PrimarySoft else IwmColors.Card)
                                    .padding(horizontal = 18.dp, vertical = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = client.fullName.ifBlank { "Cliente #${client.id}" },
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = IwmColors.TextPrimary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    val meta = listOfNotNull(
                                        client.identification?.takeIf { it.isNotBlank() },
                                        client.phone?.takeIf { it.isNotBlank() },
                                    ).joinToString(" · ")
                                    if (meta.isNotBlank()) {
                                        Text(
                                            text = meta,
                                            fontSize = 12.sp,
                                            color = IwmColors.TextMuted,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                }
                                if (isSelected) {
                                    Icon(
                                        Icons.Rounded.Check,
                                        contentDescription = "Seleccionado",
                                        tint = IwmColors.ActionPrimary,
                                        modifier = Modifier.size(20.dp),
                                    )
                                }
                            }
                            HorizontalDivider(color = IwmColors.BorderSoft.copy(alpha = 0.5f))
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun loanFieldColors() = OutlinedTextFieldDefaults.colors(
    focusedContainerColor = IwmColors.SurfaceSubtle,
    unfocusedContainerColor = IwmColors.SurfaceSubtle,
    focusedBorderColor = IwmColors.ActionPrimary,
    unfocusedBorderColor = IwmColors.BorderSoft,
    focusedTextColor = IwmColors.TextPrimary,
    unfocusedTextColor = IwmColors.TextPrimary,
)

private fun parseLoanAmount(raw: String): Double? {
    val cleaned = raw.trim().replace(",", "").replace("RD$", "", ignoreCase = true).replace(" ", "")
    if (cleaned.isBlank()) return null
    return cleaned.toDoubleOrNull()
}

private fun calculateFirstPaymentDate(startDateIso: String, frequency: String): String {
    val start = runCatching { LocalDate.parse(startDateIso.trim()) }.getOrElse { LocalDate.now() }
    val next = when (frequency.uppercase()) {
        "WEEKLY" -> start.plusDays(7)
        "BIWEEKLY" -> start.plusDays(15)
        else -> start.plusMonths(1)
    }
    return next.format(DateTimeFormatter.ISO_LOCAL_DATE)
}

private fun isValidIsoDate(raw: String): Boolean {
    return runCatching { LocalDate.parse(raw.trim(), DateTimeFormatter.ISO_LOCAL_DATE) }.isSuccess
}
