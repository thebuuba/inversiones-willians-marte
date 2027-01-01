package com.inversioneswilliansmarte.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AccountBalance
import androidx.compose.material.icons.rounded.AccountBalanceWallet
import androidx.compose.material.icons.rounded.Call
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.CreditCard
import androidx.compose.material.icons.rounded.Print
import androidx.compose.material.icons.rounded.QrCodeScanner
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.inversioneswilliansmarte.app.data.DashboardHomeBundle
import com.inversioneswilliansmarte.app.data.IwmApiClient
import com.inversioneswilliansmarte.app.ui.components.ErrorState
import com.inversioneswilliansmarte.app.ui.components.IconMedallion
import com.inversioneswilliansmarte.app.ui.components.LoadingState
import com.inversioneswilliansmarte.app.ui.components.MoneyText
import com.inversioneswilliansmarte.app.ui.components.PolymetCard
import com.inversioneswilliansmarte.app.ui.components.PolymetHeroCard
import com.inversioneswilliansmarte.app.ui.components.StatusPill
import com.inversioneswilliansmarte.app.ui.components.formatDop
import com.inversioneswilliansmarte.app.ui.components.formatShortDate
import com.inversioneswilliansmarte.app.ui.components.openDialer
import com.inversioneswilliansmarte.app.ui.components.todayIsoDate
import com.inversioneswilliansmarte.app.ui.theme.IwmColors
import java.time.LocalTime
import kotlinx.coroutines.launch

@Composable
fun HomeScreen(
    api: IwmApiClient,
    onOpenLoan: (String) -> Unit,
    onOpenCash: () -> Unit,
    onOpenInvestors: () -> Unit,
    onOpenPayroll: () -> Unit,
    onOpenCollections: () -> Unit,
    onOpenPrinterSettings: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val syncRevision by api.syncRevision.collectAsState()
    var bundle by remember { mutableStateOf<DashboardHomeBundle?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }

    fun load(silent: Boolean = false) {
        if (!silent) {
            loading = true
            error = null
        }
        scope.launch {
            runCatching { api.getDashboardHome(todayIsoDate()) }
                .onSuccess {
                    bundle = it
                    loading = false
                    error = null
                }
                .onFailure {
                    if (!silent || bundle == null) {
                        error = it.message ?: "No se pudo cargar Inicio."
                    }
                    loading = false
                }
        }
    }

    LaunchedEffect(Unit) { load(silent = false) }
    LaunchedEffect(syncRevision) {
        if (syncRevision > 0 && bundle != null) {
            load(silent = true)
        }
    }

    val greeting = remember {
        val hour = LocalTime.now().hour
        when {
            hour < 12 -> "Buenos días"
            hour < 19 -> "Buenas tardes"
            else -> "Buenas noches"
        }
    }
    val userFirstName = remember(api.session.userName) {
        api.session.userName?.trim()?.substringBefore(' ').orEmpty().ifBlank { "Usuario" }
    }

    if (loading && bundle == null) {
        LoadingState("Cargando panel principal...")
        return
    }
    if (error != null && bundle == null) {
        ErrorState(error!!, onRetry = { load(silent = false) })
        return
    }
    val data = bundle ?: return
    val currentUser by api.session.userFlow.collectAsState()
    val isCollector = (currentUser?.role ?: api.session.userRole)?.trim().equals("COLLECTOR", ignoreCase = true)
    val canViewCash = remember(currentUser) { api.session.can("cash.view") }
    val canViewPayroll = remember(currentUser) { api.session.can("payroll.view") }
    val canViewInvestors = remember(currentUser) {
        api.session.can("investors.view") && api.session.can("dashboard.viewInvestorsWidget")
    }
    val canViewCollections = remember(currentUser) { api.session.can("collections.view") }
    val canViewRequests = remember(currentUser) { api.session.can("requests.view") }

    val dash = data.overview.dashboard
    val cashOpening = data.cash?.totals?.openingBalance ?: 0.0
    val cashBalance = data.cash?.totals?.availableBalance ?: 0.0
    val cashIncome = data.cash?.totals?.income ?: 0.0
    val cashExpense = data.cash?.totals?.expense ?: 0.0

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(IwmColors.Canvas),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        // 1. Clean Greeting Header
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "$greeting, $userFirstName",
                        fontSize = 20.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = IwmColors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Spacer(Modifier.height(2.dp))
                    Text(
                        text = formatShortDate(data.date.ifBlank { todayIsoDate() }),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Normal,
                        color = IwmColors.TextMuted,
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    IconButton(
                        onClick = onOpenPrinterSettings,
                        modifier = Modifier
                            .size(40.dp)
                            .clip(CircleShape)
                            .background(IwmColors.Card),
                    ) {
                        Icon(
                            Icons.Rounded.Print,
                            contentDescription = "Impresora Bluetooth",
                            tint = if (api.session.printerAddress != null) IwmColors.ActionPrimary else IwmColors.TextSecondary,
                            modifier = Modifier.size(19.dp),
                        )
                    }
                    IconButton(
                        onClick = { load(silent = false) },
                        modifier = Modifier
                            .size(40.dp)
                            .clip(CircleShape)
                            .background(IwmColors.Card),
                    ) {
                        Icon(
                            Icons.Rounded.Refresh,
                            contentDescription = "Actualizar",
                            tint = IwmColors.TextSecondary,
                            modifier = Modifier.size(19.dp),
                        )
                    }
                }
            }
        }

        // 2. Single Emerald Hero Card
        item {
            if (isCollector || !canViewCash) {
                PolymetHeroCard(
                    gradientColors = listOf(IwmColors.EmeraldHeroStart, IwmColors.EmeraldHeroEnd),
                    padding = 20.dp,
                    onClick = if (canViewCollections) onOpenCollections else null,
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = if (isCollector) "Cobrado hoy · Mi ruta" else "Cobrado hoy",
                            color = Color.White.copy(alpha = 0.88f),
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.Medium,
                        )
                        if (canViewCollections) {
                            Surface(
                                shape = RoundedCornerShape(999.dp),
                                color = Color.White.copy(alpha = 0.18f),
                            ) {
                                Text(
                                    text = "Ver ruta",
                                    color = Color.White,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Medium,
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                )
                            }
                        }
                    }
                    Spacer(Modifier.height(6.dp))
                    Text(
                        text = formatDop(dash.collectionsToday, 2),
                        fontSize = 30.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color.White,
                        style = TextStyle(fontFeatureSettings = "tnum"),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Spacer(Modifier.height(14.dp))
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = Color.White.copy(alpha = 0.14f),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(IntrinsicSize.Min)
                                .padding(vertical = 10.dp, horizontal = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            HeroMetricCell(
                                label = "Activos",
                                value = "${dash.activeLoans}",
                                modifier = Modifier.weight(1f),
                            )
                            VerticalDivider(
                                color = Color.White.copy(alpha = 0.22f),
                                thickness = 1.dp,
                                modifier = Modifier.fillMaxHeight().padding(vertical = 2.dp),
                            )
                            HeroMetricCell(
                                label = "En atraso",
                                value = "${dash.overdueLoans}",
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                }
            } else {
                PolymetHeroCard(
                    gradientColors = listOf(IwmColors.EmeraldHeroStart, IwmColors.EmeraldHeroEnd),
                    padding = 20.dp,
                    onClick = onOpenCash,
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "Disponible en caja hoy",
                            color = Color.White.copy(alpha = 0.88f),
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.Medium,
                        )
                        Surface(
                            shape = RoundedCornerShape(999.dp),
                            color = Color.White.copy(alpha = 0.18f),
                        ) {
                            Text(
                                text = "Ver caja",
                                color = Color.White,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Medium,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                            )
                        }
                    }
                    Spacer(Modifier.height(6.dp))
                    Text(
                        text = formatDop(cashBalance, 2),
                        fontSize = 30.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color.White,
                        style = TextStyle(fontFeatureSettings = "tnum"),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Spacer(Modifier.height(14.dp))
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = Color.White.copy(alpha = 0.14f),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(IntrinsicSize.Min)
                                .padding(vertical = 10.dp, horizontal = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            HeroMetricCell(
                                label = "Apertura",
                                value = formatDop(cashOpening, 0),
                                modifier = Modifier.weight(1f),
                            )
                            VerticalDivider(
                                color = Color.White.copy(alpha = 0.22f),
                                thickness = 1.dp,
                                modifier = Modifier.fillMaxHeight().padding(vertical = 2.dp),
                            )
                            HeroMetricCell(
                                label = "Entradas",
                                value = formatDop(cashIncome, 0),
                                modifier = Modifier.weight(1f),
                            )
                            VerticalDivider(
                                color = Color.White.copy(alpha = 0.22f),
                                thickness = 1.dp,
                                modifier = Modifier.fillMaxHeight().padding(vertical = 2.dp),
                            )
                            HeroMetricCell(
                                label = "Salidas",
                                value = formatDop(cashExpense, 0),
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                }
            }
        }

        // 3. Quick Actions directly on Canvas (no heavy white boxes)
        val hasQuickActions = !isCollector && (canViewCash || canViewPayroll || canViewCollections)
        if (hasQuickActions) {
            item {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 2.dp),
                    horizontalArrangement = Arrangement.SpaceEvenly,
                    verticalAlignment = Alignment.Top,
                ) {
                    if (canViewCash) {
                        QuickCircleAction(
                            label = "Caja",
                            icon = Icons.Rounded.AccountBalanceWallet,
                            bg = IwmColors.InfoBg,
                            tint = IwmColors.InfoInk,
                            onClick = onOpenCash,
                        )
                    }
                    if (canViewPayroll) {
                        QuickCircleAction(
                            label = "Nómina",
                            icon = Icons.Rounded.QrCodeScanner,
                            bg = IwmColors.PrimarySoft,
                            tint = IwmColors.BrandInk,
                            onClick = onOpenPayroll,
                        )
                    }
                    if (canViewCollections) {
                        QuickCircleAction(
                            label = "Cobranza",
                            icon = Icons.Rounded.WarningAmber,
                            bg = IwmColors.WarningBg,
                            tint = IwmColors.WarningInk,
                            onClick = onOpenCollections,
                        )
                    }
                }
            }
        }

        // 4. Unified Summary Card (2x2 grid separated by subtle 1.dp dividers)
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "Resumen",
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = IwmColors.TextSecondary,
                    modifier = Modifier.padding(horizontal = 4.dp),
                )
                PolymetCard(padding = 0.dp) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(IntrinsicSize.Min),
                    ) {
                        SummaryGridCell(
                            label = if (isCollector) "Mi cartera" else "Cartera activa",
                            value = formatDop(dash.portfolioBalance, 0),
                            sub = "${dash.activeLoans} préstamos",
                            modifier = Modifier.weight(1f),
                        )
                        VerticalDivider(
                            color = IwmColors.BorderSoft,
                            thickness = 1.dp,
                            modifier = Modifier.fillMaxHeight(),
                        )
                        if (isCollector) {
                            SummaryGridCell(
                                label = "Clientes",
                                value = "${dash.totalClients}",
                                sub = "En mi ruta",
                                modifier = Modifier.weight(1f),
                            )
                        } else {
                            SummaryGridCell(
                                label = "Cobrado hoy",
                                value = formatDop(dash.collectionsToday, 0),
                                sub = "${dash.totalClients} clientes",
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                    HorizontalDivider(color = IwmColors.BorderSoft, thickness = 1.dp)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(IntrinsicSize.Min),
                    ) {
                        SummaryGridCell(
                            label = "En atraso",
                            value = "${dash.overdueLoans}",
                            valueColor = if (dash.overdueLoans > 0) IwmColors.DangerInk else IwmColors.SuccessInk,
                            sub = if (data.collectionCount.overdueTotalCount > 0) {
                                "${data.collectionCount.overdueTotalCount} alertas"
                            } else {
                                "Sin alertas"
                            },
                            modifier = Modifier.weight(1f),
                        )
                        VerticalDivider(
                            color = IwmColors.BorderSoft,
                            thickness = 1.dp,
                            modifier = Modifier.fillMaxHeight(),
                        )
                        SummaryGridCell(
                            label = if (canViewRequests) "Solicitudes" else "Clientes",
                            value = if (canViewRequests) "${data.requestsCount}" else "${dash.totalClients}",
                            valueColor = IwmColors.TextPrimary,
                            sub = if (canViewRequests) "Pendientes" else "Registrados",
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
        }

        // 5. Compact Investors Row (replaces competing second giant hero card)
        if (!isCollector && canViewInvestors) {
            data.investorsSummary?.let { inv ->
                item {
                    PolymetCard(padding = 14.dp, onClick = onOpenInvestors) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            IconMedallion(
                                icon = Icons.Rounded.AccountBalance,
                                backgroundColor = IwmColors.VioletBg,
                                iconTint = IwmColors.VioletInk,
                                size = 40.dp,
                                iconSize = 19.dp,
                            )
                            Spacer(Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "Inversionistas · ${inv.activeCount} activos",
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Medium,
                                    color = IwmColors.TextSecondary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Spacer(Modifier.height(2.dp))
                                Text(
                                    text = formatDop(inv.totalCapital, 0),
                                    fontSize = 16.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = IwmColors.TextPrimary,
                                    style = TextStyle(fontFeatureSettings = "tnum"),
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    text = if (inv.pendingCount > 0) {
                                        "${inv.pendingCount} pagos pendientes · ${formatDop(inv.pendingAmount, 0)}"
                                    } else {
                                        "Obligación mensual: ${formatDop(inv.monthlyObligation, 0)}"
                                    },
                                    fontSize = 11.5.sp,
                                    color = if (inv.pendingCount > 0) IwmColors.WarningInk else IwmColors.TextMuted,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Icon(
                                imageVector = Icons.Rounded.ChevronRight,
                                contentDescription = null,
                                tint = IwmColors.TextMuted,
                                modifier = Modifier.size(20.dp),
                            )
                        }
                    }
                }
            }
        }

        // 6. Collection Priorities
        if (canViewCollections && data.overview.collectionPriorities.isNotEmpty()) {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 4.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "Cobros prioritarios",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = IwmColors.TextSecondary,
                        )
                        Text(
                            text = "Ver todos",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            color = IwmColors.BrandInk,
                            modifier = Modifier.clickable(onClick = onOpenCollections),
                        )
                    }
                    PolymetCard(padding = 0.dp) {
                        val topPriorities = data.overview.collectionPriorities.take(5)
                        topPriorities.forEachIndexed { index, item ->
                            if (index > 0) HorizontalDivider(color = IwmColors.BorderSoft.copy(alpha = 0.75f))
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { onOpenLoan(item.loanId) }
                                    .padding(horizontal = 16.dp, vertical = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Text(
                                            text = item.clientName,
                                            fontSize = 14.sp,
                                            fontWeight = FontWeight.Medium,
                                            color = IwmColors.TextPrimary,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                            modifier = Modifier.weight(1f, fill = false),
                                        )
                                        Spacer(Modifier.width(6.dp))
                                        Text(
                                            text = "#${item.loanNumber}",
                                            fontSize = 11.5.sp,
                                            fontWeight = FontWeight.Medium,
                                            color = IwmColors.BrandInk,
                                        )
                                    }
                                    Spacer(Modifier.height(4.dp))
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        StatusPill(
                                            text = "${item.daysOverdue}d atraso",
                                            backgroundColor = if (item.level == "URGENT") IwmColors.DangerBg else IwmColors.WarningBg,
                                            textColor = if (item.level == "URGENT") IwmColors.DangerInk else IwmColors.WarningInk,
                                        )
                                        Text(
                                            text = formatDop(item.overdueAmount, 0),
                                            fontSize = 13.5.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = IwmColors.TextPrimary,
                                            style = TextStyle(fontFeatureSettings = "tnum"),
                                        )
                                    }
                                }
                                if (!item.phone.isNullOrBlank()) {
                                    IconMedallion(
                                        icon = Icons.Rounded.Call,
                                        backgroundColor = IwmColors.InfoBg,
                                        iconTint = IwmColors.InfoInk,
                                        size = 36.dp,
                                        iconSize = 17.dp,
                                        onClick = { openDialer(context, item.phone) },
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        // 7. Upcoming Payments
        if (data.overview.upcomingPayments.isNotEmpty()) {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "Próximos cobros",
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = IwmColors.TextSecondary,
                        modifier = Modifier.padding(horizontal = 4.dp),
                    )
                    PolymetCard(padding = 0.dp) {
                        val upcoming = data.overview.upcomingPayments.take(5)
                        upcoming.forEachIndexed { idx, up ->
                            if (idx > 0) HorizontalDivider(color = IwmColors.BorderSoft.copy(alpha = 0.75f))
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { onOpenLoan(up.loanId) }
                                    .padding(horizontal = 16.dp, vertical = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                IconMedallion(
                                    icon = Icons.Rounded.CreditCard,
                                    backgroundColor = IwmColors.PrimarySoft,
                                    iconTint = IwmColors.BrandInk,
                                    size = 34.dp,
                                    iconSize = 16.dp,
                                )
                                Spacer(Modifier.width(12.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = up.clientName,
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.Medium,
                                        color = IwmColors.TextPrimary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    Text(
                                        text = formatShortDate(up.dueDate),
                                        fontSize = 11.5.sp,
                                        color = IwmColors.TextMuted,
                                    )
                                }
                                Text(
                                    text = formatDop(up.amount, 0),
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = IwmColors.TextPrimary,
                                    style = TextStyle(fontFeatureSettings = "tnum"),
                                )
                            }
                        }
                    }
                }
            }
        }

        item { Spacer(Modifier.height(12.dp)) }
    }
}

@Composable
private fun HeroMetricCell(
    label: String,
    value: String,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier.padding(horizontal = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = label,
            fontSize = 10.5.sp,
            fontWeight = FontWeight.Normal,
            color = Color.White.copy(alpha = 0.78f),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Spacer(Modifier.height(2.dp))
        Text(
            text = value,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            color = Color.White,
            style = TextStyle(fontFeatureSettings = "tnum"),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun QuickCircleAction(
    label: String,
    icon: ImageVector,
    bg: Color,
    tint: Color,
    onClick: () -> Unit,
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = Modifier
            .clip(RoundedCornerShape(14.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 6.dp),
    ) {
        Box(
            modifier = Modifier
                .size(48.dp)
                .clip(CircleShape)
                .background(bg),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = label,
                tint = tint,
                modifier = Modifier.size(21.dp),
            )
        }
        Spacer(Modifier.height(6.dp))
        Text(
            text = label,
            fontSize = 11.sp,
            fontWeight = FontWeight.Medium,
            color = IwmColors.TextSecondary,
            textAlign = TextAlign.Center,
            maxLines = 1,
        )
    }
}

@Composable
private fun SummaryGridCell(
    label: String,
    value: String,
    sub: String,
    modifier: Modifier = Modifier,
    valueColor: Color = IwmColors.TextPrimary,
) {
    Column(
        modifier = modifier.padding(horizontal = 16.dp, vertical = 14.dp),
    ) {
        Text(
            text = label,
            fontSize = 11.5.sp,
            fontWeight = FontWeight.Medium,
            color = IwmColors.TextMuted,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Spacer(Modifier.height(4.dp))
        Text(
            text = value,
            fontSize = 16.sp,
            fontWeight = FontWeight.SemiBold,
            color = valueColor,
            style = TextStyle(fontFeatureSettings = "tnum"),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Spacer(Modifier.height(2.dp))
        Text(
            text = sub,
            fontSize = 11.sp,
            color = IwmColors.TextMuted,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}
