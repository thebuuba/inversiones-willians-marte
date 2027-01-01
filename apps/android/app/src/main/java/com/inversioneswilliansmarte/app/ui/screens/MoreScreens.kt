package com.inversioneswilliansmarte.app.ui.screens

import android.content.Intent
import android.net.Uri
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
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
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
import androidx.compose.material.icons.automirrored.rounded.Assignment
import androidx.compose.material.icons.automirrored.rounded.Chat
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.automirrored.rounded.TrendingUp
import androidx.compose.material.icons.rounded.AccountBalanceWallet
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.BarChart
import androidx.compose.material.icons.rounded.Bluetooth
import androidx.compose.material.icons.rounded.Call
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Computer
import androidx.compose.material.icons.rounded.CreditCard
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.FolderOpen
import androidx.compose.material.icons.rounded.Group
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.LocationOn
import androidx.compose.material.icons.rounded.Payments
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Print
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Security
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material.icons.rounded.Work
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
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
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.inversioneswilliansmarte.app.BuildConfig
import com.inversioneswilliansmarte.app.Routes
import com.inversioneswilliansmarte.app.data.AuthUser
import com.inversioneswilliansmarte.app.data.CashFlowProjectionReport
import com.inversioneswilliansmarte.app.data.ClientListItem
import com.inversioneswilliansmarte.app.data.CollectionPriority
import com.inversioneswilliansmarte.app.data.CreateRequestPayload
import com.inversioneswilliansmarte.app.data.CreateUserPayload
import com.inversioneswilliansmarte.app.data.DrMarketRates
import com.inversioneswilliansmarte.app.data.InvestorInvestmentSummary
import com.inversioneswilliansmarte.app.data.InvestorItem
import com.inversioneswilliansmarte.app.data.IwmApiClient
import com.inversioneswilliansmarte.app.data.IwmPermissions
import com.inversioneswilliansmarte.app.data.LoanRequestItem
import com.inversioneswilliansmarte.app.data.ManagedUserItem
import com.inversioneswilliansmarte.app.data.MonthlyCollectionPoint
import com.inversioneswilliansmarte.app.data.OverdueAgingBucket
import com.inversioneswilliansmarte.app.data.PortfolioItem
import com.inversioneswilliansmarte.app.data.PortfolioLoanItem
import com.inversioneswilliansmarte.app.data.PortfolioStatusSlice
import com.inversioneswilliansmarte.app.data.ProfitLossReport
import com.inversioneswilliansmarte.app.data.RemotePrintBridgeStatus
import com.inversioneswilliansmarte.app.data.ReportsOverview
import com.inversioneswilliansmarte.app.data.RoleTemplatesResponse
import com.inversioneswilliansmarte.app.data.SessionManager
import com.inversioneswilliansmarte.app.data.SystemSettings
import com.inversioneswilliansmarte.app.data.UpdateSettingsRequest
import com.inversioneswilliansmarte.app.data.UpdateUserPayload
import com.inversioneswilliansmarte.app.data.VisitRouteItem
import com.inversioneswilliansmarte.app.data.VisitRouteResponse
import com.inversioneswilliansmarte.app.data.VisitRouteSummary
import com.inversioneswilliansmarte.app.hardware.BluetoothPrinterManager
import com.inversioneswilliansmarte.app.hardware.CameraVoucherScannerDialog
import com.inversioneswilliansmarte.app.hardware.EscPosReceiptFormatter
import com.inversioneswilliansmarte.app.hardware.PairedPrinterDevice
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
import com.inversioneswilliansmarte.app.ui.components.PolymetSearchBar
import com.inversioneswilliansmarte.app.ui.components.PolymetSecondaryButton
import com.inversioneswilliansmarte.app.ui.components.PolymetTopBar
import com.inversioneswilliansmarte.app.ui.components.StatusPill
import com.inversioneswilliansmarte.app.ui.components.formatDop
import com.inversioneswilliansmarte.app.ui.components.formatShortDate
import com.inversioneswilliansmarte.app.ui.components.initialsOf
import com.inversioneswilliansmarte.app.ui.components.loanStatusBadgeColors
import com.inversioneswilliansmarte.app.ui.components.openDialer
import com.inversioneswilliansmarte.app.ui.components.openWhatsApp
import com.inversioneswilliansmarte.app.ui.components.todayIsoDate
import com.inversioneswilliansmarte.app.ui.theme.IwmColors
import java.io.File
import java.time.LocalDate
import java.util.Locale
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

// ─── Shared helpers ──────────────────────────────────────────────────────────

@Composable
private fun RefreshIconButton(onClick: () -> Unit) {
    IconButton(
        onClick = onClick,
        modifier = Modifier
            .size(40.dp)
            .clip(CircleShape)
            .background(IwmColors.Card),
    ) {
        Icon(
            imageVector = Icons.Rounded.Refresh,
            contentDescription = "Actualizar",
            tint = IwmColors.TextPrimary,
            modifier = Modifier.size(20.dp),
        )
    }
}

@Composable
private fun StatusBanner(message: String, isError: Boolean, modifier: Modifier = Modifier) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(14.dp),
        color = if (isError) IwmColors.DangerBg else IwmColors.SuccessBg,
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(
                imageVector = if (isError) Icons.Rounded.WarningAmber else Icons.Rounded.Check,
                contentDescription = null,
                tint = if (isError) IwmColors.DangerInk else IwmColors.SuccessInk,
                modifier = Modifier.size(18.dp),
            )
            Spacer(Modifier.width(8.dp))
            Text(
                text = message,
                color = if (isError) IwmColors.DangerInk else IwmColors.SuccessInk,
                fontSize = 12.5.sp,
                fontWeight = FontWeight.SemiBold,
            )
        }
    }
}

@Composable
private fun iwmOutlinedTextFieldColors() = OutlinedTextFieldDefaults.colors(
    focusedBorderColor = IwmColors.ActionPrimary,
    unfocusedBorderColor = IwmColors.BorderSoft,
    focusedContainerColor = IwmColors.SurfaceSubtle,
    unfocusedContainerColor = IwmColors.SurfaceSubtle,
    focusedTextColor = IwmColors.TextPrimary,
    unfocusedTextColor = IwmColors.TextPrimary,
    focusedLabelColor = IwmColors.BrandInk,
    unfocusedLabelColor = IwmColors.TextMuted,
)

private fun parseHexColor(raw: String?, fallback: Color = IwmColors.ActionPrimary): Color {
    val clean = raw?.trim()?.removePrefix("#") ?: return fallback
    return try {
        when (clean.length) {
            6 -> Color(("FF$clean").toLong(16))
            8 -> Color(clean.toLong(16))
            else -> fallback
        }
    } catch (_: Exception) {
        fallback
    }
}

private fun formatNumber(value: Double, decimals: Int = 2): String {
    val safe = if (value.isFinite()) value else 0.0
    return String.format(Locale.US, "%,.${decimals}f", safe)
}

private fun formatPercent(value: Double, decimals: Int = 2): String {
    val safe = if (value.isFinite()) value else 0.0
    return String.format(Locale.US, "%.${decimals}f%%", safe)
}

// ─── 1. MoreHubScreen ────────────────────────────────────────────────────────

private data class HubAction(
    val label: String,
    val route: String,
    val icon: ImageVector,
    val medallionBg: Color,
    val medallionTint: Color,
)

private val hubActions = listOf(
    HubAction("Caja", Routes.CASH, Icons.Rounded.AccountBalanceWallet, IwmColors.InfoBg, IwmColors.InfoInk),
    HubAction("Cobranza", Routes.COLLECTIONS, Icons.Rounded.WarningAmber, IwmColors.WarningBg, IwmColors.WarningInk),
    HubAction("Carteras", Routes.PORTFOLIOS, Icons.Rounded.FolderOpen, IwmColors.PrimarySoft, IwmColors.BrandInk),
    HubAction("Inversionistas", Routes.INVESTORS, Icons.AutoMirrored.Rounded.TrendingUp, IwmColors.VioletBg, IwmColors.VioletInk),
    HubAction("Solicitudes", Routes.REQUESTS, Icons.AutoMirrored.Rounded.Assignment, IwmColors.DangerBg, IwmColors.DangerInk),
    HubAction("Reportes", Routes.REPORTS, Icons.Rounded.BarChart, IwmColors.SuccessBg, IwmColors.SuccessInk),
    HubAction("Impresora y Config", Routes.SETTINGS_PRINTER, Icons.Rounded.Print, IwmColors.PrimarySoft, IwmColors.BrandInk),
)

@Composable
fun MoreHubScreen(
    api: IwmApiClient,
    onNavigate: (String) -> Unit,
    onLogout: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val currentUser by api.session.userFlow.collectAsState()
    var profile by remember { mutableStateOf<AuthUser?>(null) }

    fun loadProfile() {
        scope.launch {
            api.syncProfile()?.let { profile = it }
        }
    }

    LaunchedEffect(Unit) { loadProfile() }

    val visibleHubActions = remember(currentUser) {
        hubActions.filter { action ->
            when (action.route) {
                Routes.CASH -> api.session.can("cash.view")
                Routes.COLLECTIONS -> api.session.can("collections.view")
                Routes.PORTFOLIOS -> api.session.can("portfolios.view")
                Routes.INVESTORS -> api.session.can("investors.view")
                Routes.REQUESTS -> api.session.can("requests.view")
                Routes.REPORTS -> api.session.canAny("reports.viewOperational", "reports.viewFinancial")
                else -> true
            }
        }
    }

    val displayName = profile?.name?.takeIf { it.isNotBlank() }
        ?: api.session.userName?.takeIf { it.isNotBlank() }
        ?: "Usuario"
    val username = profile?.username?.takeIf { it.isNotBlank() }
        ?: api.session.userUsername.orEmpty()
    val role = profile?.role?.takeIf { it.isNotBlank() }
        ?: api.session.userRole.orEmpty()
    val roleLabel = when (role.uppercase()) {
        "ADMIN", "ADMINISTRATOR" -> "Administrador"
        "SECRETARIA" -> "Secretaria"
        "SECRETARIO" -> "Secretario"
        "COLLECTOR" -> "Cobrador"
        "USER" -> "Usuario"
        else -> role.ifBlank { "Sesión activa" }
    }

    Column(modifier = Modifier.fillMaxSize().background(IwmColors.Canvas)) {
        PolymetTopBar(
            title = "Más",
            subtitle = "Módulos y configuración",
            actions = { RefreshIconButton(::loadProfile) },
        )
        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 6.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item {
                PolymetCard(padding = 16.dp) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            modifier = Modifier
                                .size(48.dp)
                                .clip(CircleShape)
                                .background(IwmColors.ActionPrimary),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = initialsOf(displayName),
                                color = IwmColors.ActionForeground,
                                fontSize = 16.sp,
                                fontWeight = FontWeight.ExtraBold,
                            )
                        }
                        Spacer(Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = displayName,
                                fontSize = 16.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = IwmColors.TextPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            if (username.isNotBlank()) {
                                Text(
                                    text = "@$username",
                                    fontSize = 12.5.sp,
                                    color = IwmColors.TextMuted,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Spacer(Modifier.height(6.dp))
                            StatusPill(
                                text = roleLabel,
                                backgroundColor = IwmColors.PrimarySoft,
                                textColor = IwmColors.BrandInk,
                            )
                        }
                    }
                }
            }

            item {
                Text(
                    text = "Módulos",
                    fontSize = 15.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = IwmColors.TextPrimary,
                    modifier = Modifier.padding(top = 2.dp),
                )
            }

            item {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    visibleHubActions.chunked(2).forEach { rowItems ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            rowItems.forEach { action ->
                                PolymetCard(
                                    modifier = Modifier.weight(1f),
                                    padding = 14.dp,
                                    onClick = { onNavigate(action.route) },
                                ) {
                                    IconMedallion(
                                        icon = action.icon,
                                        backgroundColor = action.medallionBg,
                                        iconTint = action.medallionTint,
                                        size = 48.dp,
                                        iconSize = 23.dp,
                                    )
                                    Spacer(Modifier.height(10.dp))
                                    Text(
                                        text = action.label,
                                        fontSize = 13.sp,
                                        lineHeight = 17.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = IwmColors.TextPrimary,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                            if (rowItems.size == 1) {
                                Spacer(Modifier.weight(1f))
                            }
                        }
                    }
                }
            }

            item {
                PolymetSecondaryButton(
                    text = "Cerrar sesión",
                    icon = Icons.AutoMirrored.Rounded.Logout,
                    onClick = onLogout,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            item { Spacer(Modifier.height(8.dp)) }
        }
    }

}

// ─── 1b. CollectorProfileScreen ──────────────────────────────────────────────

@Composable
fun CollectorProfileScreen(
    api: IwmApiClient,
    onOpenRequests: () -> Unit,
    onOpenPrinterSettings: () -> Unit,
    onLogout: () -> Unit,
    onNavigate: ((String) -> Unit)? = null,
) {
    val scope = rememberCoroutineScope()
    val currentUser by api.session.userFlow.collectAsState()
    var profile by remember { mutableStateOf<AuthUser?>(null) }

    fun loadProfile() {
        scope.launch {
            api.syncProfile()?.let { profile = it }
        }
    }

    LaunchedEffect(Unit) { loadProfile() }

    val canViewRequests = remember(currentUser) { api.session.can("requests.view") }
    val extraModules = remember(currentUser) {
        buildList {
            if (api.session.can("cash.view")) {
                add(HubAction("Caja", Routes.CASH, Icons.Rounded.AccountBalanceWallet, IwmColors.InfoBg, IwmColors.InfoInk))
            }
            if (api.session.can("portfolios.view")) {
                add(HubAction("Carteras", Routes.PORTFOLIOS, Icons.Rounded.FolderOpen, IwmColors.PrimarySoft, IwmColors.BrandInk))
            }
            if (api.session.can("investors.view")) {
                add(HubAction("Inversionistas", Routes.INVESTORS, Icons.AutoMirrored.Rounded.TrendingUp, IwmColors.VioletBg, IwmColors.VioletInk))
            }
            if (api.session.can("payroll.view")) {
                add(HubAction("Nómina", Routes.PAYROLL, Icons.Rounded.CreditCard, IwmColors.PrimarySoft, IwmColors.BrandInk))
            }
            if (api.session.canAny("reports.viewOperational", "reports.viewFinancial")) {
                add(HubAction("Reportes", Routes.REPORTS, Icons.Rounded.BarChart, IwmColors.SuccessBg, IwmColors.SuccessInk))
            }
        }
    }

    val displayName = profile?.name?.takeIf { it.isNotBlank() }
        ?: api.session.userName?.takeIf { it.isNotBlank() }
        ?: "Cobrador"
    val username = profile?.username?.takeIf { it.isNotBlank() }
        ?: api.session.userUsername.orEmpty()
    val configuredPrinter = if (api.session.isOfficePcPrintMode()) {
        "PC de oficina (puente remoto)"
    } else {
        api.session.printerName?.takeIf { it.isNotBlank() }
            ?: api.session.printerAddress?.takeIf { it.isNotBlank() }
            ?: "Sin configurar"
    }

    Column(modifier = Modifier.fillMaxSize().background(IwmColors.Canvas)) {
        PolymetTopBar(
            title = "Mi perfil",
            subtitle = "Cuenta de cobrador",
            actions = {
                StatusPill(
                    text = "Cobrador",
                    backgroundColor = IwmColors.PrimarySoft,
                    textColor = IwmColors.BrandInk,
                )
                Spacer(Modifier.width(8.dp))
                RefreshIconButton(::loadProfile)
            },
        )
        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 6.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item {
                PolymetCard(padding = 16.dp) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            modifier = Modifier
                                .size(48.dp)
                                .clip(CircleShape)
                                .background(IwmColors.ActionPrimary),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = initialsOf(displayName),
                                color = IwmColors.ActionForeground,
                                fontSize = 16.sp,
                                fontWeight = FontWeight.ExtraBold,
                            )
                        }
                        Spacer(Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = displayName,
                                fontSize = 16.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = IwmColors.TextPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            if (username.isNotBlank()) {
                                Text(
                                    text = "@$username",
                                    fontSize = 12.5.sp,
                                    color = IwmColors.TextMuted,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Spacer(Modifier.height(6.dp))
                            StatusPill(
                                text = "Cobrador",
                                backgroundColor = IwmColors.PrimarySoft,
                                textColor = IwmColors.BrandInk,
                            )
                        }
                    }
                }
            }

            item {
                Text(
                    text = "Herramientas",
                    fontSize = 15.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = IwmColors.TextPrimary,
                    modifier = Modifier.padding(top = 2.dp),
                )
            }

            if (canViewRequests) {
                item {
                    PolymetCard(
                        padding = 16.dp,
                        onClick = onOpenRequests,
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            IconMedallion(
                                icon = Icons.AutoMirrored.Rounded.Assignment,
                                backgroundColor = IwmColors.DangerBg,
                                iconTint = IwmColors.DangerInk,
                                size = 48.dp,
                                iconSize = 23.dp,
                            )
                            Spacer(Modifier.width(14.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "Solicitudes de préstamo",
                                    fontSize = 14.5.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = IwmColors.TextPrimary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Spacer(Modifier.height(2.dp))
                                Text(
                                    text = "Enviar y consultar solicitudes",
                                    fontSize = 12.sp,
                                    color = IwmColors.TextMuted,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                    }
                }
            }

            if (extraModules.isNotEmpty() && onNavigate != null) {
                item {
                    Text(
                        text = "Módulos habilitados",
                        fontSize = 15.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = IwmColors.TextPrimary,
                        modifier = Modifier.padding(top = 2.dp),
                    )
                }
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        extraModules.chunked(2).forEach { rowItems ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                rowItems.forEach { action ->
                                    PolymetCard(
                                        modifier = Modifier.weight(1f),
                                        padding = 14.dp,
                                        onClick = { onNavigate(action.route) },
                                    ) {
                                        IconMedallion(
                                            icon = action.icon,
                                            backgroundColor = action.medallionBg,
                                            iconTint = action.medallionTint,
                                            size = 44.dp,
                                            iconSize = 21.dp,
                                        )
                                        Spacer(Modifier.height(8.dp))
                                        Text(
                                            text = action.label,
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = IwmColors.TextPrimary,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                }
                                if (rowItems.size == 1) Spacer(Modifier.weight(1f))
                            }
                        }
                    }
                }
            }

            item {
                PolymetCard(
                    padding = 16.dp,
                    onClick = onOpenPrinterSettings,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconMedallion(
                            icon = Icons.Rounded.Print,
                            backgroundColor = IwmColors.PrimarySoft,
                            iconTint = IwmColors.BrandInk,
                            size = 48.dp,
                            iconSize = 23.dp,
                        )
                        Spacer(Modifier.width(14.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Impresora Bluetooth",
                                fontSize = 14.5.sp,
                                fontWeight = FontWeight.Bold,
                                color = IwmColors.TextPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Spacer(Modifier.height(2.dp))
                            Text(
                                text = configuredPrinter,
                                fontSize = 12.sp,
                                color = if (configuredPrinter == "Sin configurar") IwmColors.TextMuted else IwmColors.TextSecondary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
            }

            item {
                PolymetSecondaryButton(
                    text = "Cerrar sesión",
                    icon = Icons.AutoMirrored.Rounded.Logout,
                    onClick = onLogout,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            item { Spacer(Modifier.height(8.dp)) }
        }
    }

}

// ─── 2. CollectionsScreen ────────────────────────────────────────────────────

private data class VisitStatusOption(
    val code: String,
    val label: String,
    val bg: Color,
    val ink: Color,
)

private val visitStatusOptions = listOf(
    VisitStatusOption("COLLECTED", "Cobrado", IwmColors.SuccessBg, IwmColors.SuccessInk),
    VisitStatusOption("PROMISED", "Promesa", IwmColors.WarningBg, IwmColors.WarningInk),
    VisitStatusOption("NOT_HOME", "No encontrado", IwmColors.DangerBg, IwmColors.DangerInk),
    VisitStatusOption("SKIPPED", "Omitido", IwmColors.SurfaceMuted, IwmColors.TextSecondary),
    VisitStatusOption("PENDING", "Pendiente", IwmColors.PrimarySoft, IwmColors.BrandInk),
)

private fun visitStatusVisual(status: String): VisitStatusOption =
    visitStatusOptions.firstOrNull { it.code.equals(status, ignoreCase = true) }
        ?: visitStatusOptions.last()

private fun openMapsAddress(context: android.content.Context, rawAddress: String?) {
    val query = rawAddress?.trim().orEmpty()
    if (query.isBlank()) {
        Toast.makeText(context, "Este cliente no tiene dirección registrada.", Toast.LENGTH_SHORT).show()
        return
    }
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0?q=" + Uri.encode(query)))
    runCatching { context.startActivity(intent) }
        .onFailure {
            val webIntent = Intent(
                Intent.ACTION_VIEW,
                Uri.parse("https://www.google.com/maps/search/?api=1&query=" + Uri.encode(query)),
            )
            runCatching { context.startActivity(webIntent) }
                .onFailure {
                    Toast.makeText(context, "No se pudo abrir la app de mapas.", Toast.LENGTH_SHORT).show()
                }
        }
}

@Composable
fun CollectionsScreen(
    api: IwmApiClient,
    onBack: () -> Unit,
    onOpenLoan: (String) -> Unit,
    onOpenClient: ((Int) -> Unit)? = null,
    isCollector: Boolean = api.session.isCollector,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val syncRevision by api.syncRevision.collectAsState()
    val currentUser by api.session.userFlow.collectAsState()

    var selectedTab by remember(isCollector) { mutableStateOf(if (isCollector) 0 else 1) }
    var routeDateOffset by remember { mutableStateOf(0) } // 0 = Hoy, 1 = Mañana
    val selectedDate = remember(routeDateOffset) {
        LocalDate.now().plusDays(routeDateOffset.toLong()).toString()
    }

    var routeData by remember { mutableStateOf<VisitRouteResponse?>(null) }
    var routeLoading by remember { mutableStateOf(true) }
    var routeError by remember { mutableStateOf<String?>(null) }
    var generatingRoute by remember { mutableStateOf(false) }

    var items by remember { mutableStateOf<List<CollectionPriority>?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }

    var statusDialogItem by remember { mutableStateOf<VisitRouteItem?>(null) }

    val canManageCollections = remember(currentUser) { api.session.can("collections.manage") }

    fun loadRoute(silent: Boolean = false) {
        if (!silent) {
            routeLoading = true
            routeError = null
        }
        scope.launch {
            runCatching { api.getVisitRoute(date = selectedDate) }
                .onSuccess {
                    routeData = it
                    routeError = null
                    routeLoading = false
                }
                .onFailure {
                    if (!silent || routeData == null) {
                        routeError = it.message ?: "No se pudo cargar la ruta de visitas."
                    }
                    routeLoading = false
                }
        }
    }

    fun loadPriorities(silent: Boolean = false) {
        if (!silent) {
            loading = true
            error = null
        }
        scope.launch {
            runCatching { api.getCollectionPriorities() }
                .onSuccess {
                    items = it
                    error = null
                    loading = false
                }
                .onFailure {
                    if (!silent || items == null) {
                        error = it.message ?: "No se pudo cargar la cobranza."
                    }
                    loading = false
                }
        }
    }

    fun generateAutoRoute() {
        val collectorId = routeData?.collectorId?.takeIf { it.isNotBlank() }
            ?: currentUser?.id?.takeIf { it.isNotBlank() }
            ?: api.session.userId?.takeIf { it.isNotBlank() }
            ?: return
        generatingRoute = true
        scope.launch {
            runCatching { api.generateVisitRoute(collectorId = collectorId, date = selectedDate) }
                .onSuccess {
                    routeData = it
                    routeError = null
                    generatingRoute = false
                    Toast.makeText(context, "Ruta generada (${it.items.size} paradas).", Toast.LENGTH_SHORT).show()
                }
                .onFailure {
                    generatingRoute = false
                    Toast.makeText(
                        context,
                        it.message ?: "No se pudo generar la ruta automática.",
                        Toast.LENGTH_LONG,
                    ).show()
                }
        }
    }

    LaunchedEffect(selectedDate) { loadRoute(silent = false) }
    LaunchedEffect(Unit) { loadPriorities(silent = false) }
    LaunchedEffect(syncRevision) {
        if (syncRevision > 0) {
            loadRoute(silent = true)
            loadPriorities(silent = true)
        }
    }

    val topSubtitle = if (selectedTab == 0) {
        routeData?.summary?.let { "${it.completed} de ${it.total} visitados" } ?: "Visitas asignadas"
    } else {
        items?.let { "${it.size} cuentas prioritarias" } ?: "Prioridades de cobro"
    }

    Column(modifier = Modifier.fillMaxSize().background(IwmColors.Canvas)) {
        PolymetTopBar(
            title = if (selectedTab == 0) "Mi Ruta" else "Cobranza",
            subtitle = topSubtitle,
            onBack = if (isCollector) null else onBack,
            actions = {
                RefreshIconButton {
                    if (selectedTab == 0) loadRoute(silent = false) else loadPriorities(silent = false)
                }
            },
        )

        // Polymet segmented switcher: Mi Ruta | Mora general
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 4.dp),
            shape = RoundedCornerShape(16.dp),
            color = IwmColors.SurfaceMuted,
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(4.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                listOf("Mi Ruta", "Mora general").forEachIndexed { index, label ->
                    val selected = selectedTab == index
                    Surface(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(12.dp))
                            .clickable { selectedTab = index },
                        shape = RoundedCornerShape(12.dp),
                        color = if (selected) IwmColors.Card else Color.Transparent,
                        shadowElevation = if (selected) 2.dp else 0.dp,
                    ) {
                        Box(
                            modifier = Modifier.padding(vertical = 10.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = label,
                                fontSize = 13.sp,
                                fontWeight = if (selected) FontWeight.ExtraBold else FontWeight.SemiBold,
                                color = if (selected) IwmColors.TextPrimary else IwmColors.TextMuted,
                                maxLines = 1,
                            )
                        }
                    }
                }
            }
        }

        if (selectedTab == 0) {
            // Quick date chips: Hoy | Mañana
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                FilterPillChip(
                    label = "Hoy",
                    selected = routeDateOffset == 0,
                    onClick = { routeDateOffset = 0 },
                )
                FilterPillChip(
                    label = "Mañana",
                    selected = routeDateOffset == 1,
                    onClick = { routeDateOffset = 1 },
                )
                Spacer(Modifier.weight(1f))
                Text(
                    text = formatShortDate(selectedDate),
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = IwmColors.TextMuted,
                )
            }

            when {
                routeLoading && routeData == null -> Box(Modifier.weight(1f).fillMaxWidth()) {
                    LoadingState("Cargando ruta de visitas...")
                }
                routeError != null && routeData == null -> Box(Modifier.weight(1f).fillMaxWidth()) {
                    ErrorState(routeError!!, onRetry = { loadRoute(silent = false) })
                }
                (routeData?.items ?: emptyList()).isEmpty() -> Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .padding(horizontal = 24.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        EmptyState(
                            title = if (routeDateOffset == 0) {
                                "Sin visitas asignadas para hoy"
                            } else {
                                "Sin visitas asignadas para mañana"
                            },
                            subtitle = "Las paradas asignadas desde la oficina aparecerán aquí automáticamente.",
                        )
                        if (canManageCollections) {
                            PolymetPrimaryButton(
                                text = if (generatingRoute) "Generando..." else "Generar ruta automática",
                                icon = Icons.Rounded.Add,
                                enabled = !generatingRoute,
                                onClick = ::generateAutoRoute,
                            )
                        }
                    }
                }
                else -> {
                    val data = routeData!!
                    LazyColumn(
                        modifier = Modifier.weight(1f).fillMaxWidth(),
                        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 6.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        item {
                            VisitRouteProgressCard(summary = data.summary)
                        }
                        items(data.items.size) { index ->
                            val stop = data.items[index]
                            VisitRouteStopCard(
                                stopNumber = if (stop.sortOrder > 0) stop.sortOrder else index + 1,
                                item = stop,
                                onCollect = {
                                    when {
                                        !stop.loanId.isNullOrBlank() -> onOpenLoan(stop.loanId)
                                        onOpenClient != null && stop.clientId > 0 -> onOpenClient(stop.clientId)
                                        else -> Toast.makeText(
                                            context,
                                            "Este cliente no tiene un préstamo seleccionado.",
                                            Toast.LENGTH_SHORT,
                                        ).show()
                                    }
                                },
                                onCall = { openDialer(context, stop.phone) },
                                onWhatsApp = {
                                    val amountToShow = if (stop.overdueAmount > 0.0) stop.overdueAmount else stop.nextDueAmount
                                    val message = buildString {
                                        append("Hola ${stop.clientName}, le saludamos de Inversiones Willians Marte. ")
                                        if (stop.loanNumber != null) {
                                            append("Pasamos a darle seguimiento a su préstamo #${stop.loanNumber}")
                                        } else {
                                            append("Pasamos a darle seguimiento a su cuenta")
                                        }
                                        if (amountToShow > 0.0) {
                                            append(" por un monto de ${formatDop(amountToShow)}")
                                        }
                                        append(".")
                                    }
                                    openWhatsApp(context, stop.phone, message)
                                },
                                onMap = {
                                    val destination = stop.address?.takeIf { it.isNotBlank() }
                                        ?: stop.workplace?.takeIf { it.isNotBlank() }
                                    openMapsAddress(context, destination)
                                },
                                onChangeStatus = { statusDialogItem = stop },
                            )
                        }
                        item { Spacer(Modifier.height(8.dp)) }
                    }
                }
            }
        } else {
            when {
                loading && items == null -> Box(Modifier.weight(1f).fillMaxWidth()) {
                    LoadingState("Cargando prioridades de cobranza...")
                }
                error != null && items == null -> Box(Modifier.weight(1f).fillMaxWidth()) {
                    ErrorState(error!!, onRetry = { loadPriorities(silent = false) })
                }
                (items ?: emptyList()).isEmpty() -> Box(Modifier.weight(1f).fillMaxWidth()) {
                    EmptyState(
                        title = "Sin cobros pendientes",
                        subtitle = "No hay préstamos con atrasos en este momento.",
                    )
                }
                else -> LazyColumn(
                    modifier = Modifier.weight(1f).fillMaxWidth(),
                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    items(items!!) { item ->
                        CollectionPriorityCard(
                            item = item,
                            onCall = { openDialer(context, item.phone) },
                            onWhatsApp = {
                                val message = buildString {
                                    append("Hola ${item.clientName}, le saludamos de Inversiones Willians Marte. ")
                                    append("Tiene un saldo vencido de ${formatDop(item.overdueAmount)}")
                                    append(" en el préstamo #${item.loanNumber}.")
                                    if (item.suggestedAction.isNotBlank()) {
                                        append(" ${item.suggestedAction}")
                                    }
                                }
                                openWhatsApp(context, item.phone, message)
                            },
                            onOpen = { onOpenLoan(item.loanId) },
                        )
                    }
                    item { Spacer(Modifier.height(6.dp)) }
                }
            }
        }
    }

    statusDialogItem?.let { stop ->
        VisitStatusDialog(
            item = stop,
            api = api,
            onDismiss = { statusDialogItem = null },
            onUpdated = { updated ->
                statusDialogItem = null
                routeData = routeData?.let { current ->
                    current.copy(items = current.items.map { if (it.id == updated.id) updated else it })
                }
                loadRoute(silent = true)
            },
        )
    }
}

@Composable
private fun VisitRouteProgressCard(summary: VisitRouteSummary) {
    val fraction = if (summary.total > 0) {
        (summary.completed.toFloat() / summary.total.toFloat()).coerceIn(0f, 1f)
    } else {
        0f
    }
    PolymetCard(padding = 16.dp) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column {
                Text(
                    text = "${summary.completed} de ${summary.total} visitados",
                    fontSize = 15.5.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = IwmColors.TextPrimary,
                )
                Spacer(Modifier.height(2.dp))
                Text(
                    text = "${summary.pending} pendientes en ruta",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium,
                    color = IwmColors.TextMuted,
                )
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(
                    text = "Por cobrar",
                    fontSize = 10.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = IwmColors.TextMuted,
                )
                MoneyText(
                    amount = summary.totalDue,
                    fontSize = 16.sp,
                    color = IwmColors.BrandInk,
                )
            }
        }
        Spacer(Modifier.height(12.dp))
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(8.dp)
                .clip(RoundedCornerShape(999.dp))
                .background(IwmColors.SurfaceMuted),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(fraction)
                    .fillMaxHeight()
                    .clip(RoundedCornerShape(999.dp))
                    .background(IwmColors.ActionPrimary),
            )
        }
        if (summary.collected > 0 || summary.promised > 0 || summary.notHome > 0 || summary.skipped > 0) {
            Spacer(Modifier.height(10.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                if (summary.collected > 0) {
                    StatusPill(
                        text = "${summary.collected} cobrados",
                        backgroundColor = IwmColors.SuccessBg,
                        textColor = IwmColors.SuccessInk,
                    )
                }
                if (summary.promised > 0) {
                    StatusPill(
                        text = "${summary.promised} promesas",
                        backgroundColor = IwmColors.WarningBg,
                        textColor = IwmColors.WarningInk,
                    )
                }
                if (summary.notHome > 0) {
                    StatusPill(
                        text = "${summary.notHome} no enc.",
                        backgroundColor = IwmColors.DangerBg,
                        textColor = IwmColors.DangerInk,
                    )
                }
                if (summary.skipped > 0) {
                    StatusPill(
                        text = "${summary.skipped} omitidos",
                        backgroundColor = IwmColors.SurfaceMuted,
                        textColor = IwmColors.TextSecondary,
                    )
                }
            }
        }
    }
}

@Composable
private fun VisitRouteStopCard(
    stopNumber: Int,
    item: VisitRouteItem,
    onCollect: () -> Unit,
    onCall: () -> Unit,
    onWhatsApp: () -> Unit,
    onMap: () -> Unit,
    onChangeStatus: () -> Unit,
) {
    val visual = visitStatusVisual(item.status)
    val isCollected = item.status.equals("COLLECTED", ignoreCase = true)
    val hasOverdue = item.overdueAmount > 0.0
    val dueDisplay = if (hasOverdue) item.overdueAmount else item.nextDueAmount
    val hasMapDestination = !item.address.isNullOrBlank() || !item.workplace.isNullOrBlank()

    PolymetCard(padding = 14.dp) {
        Row(verticalAlignment = Alignment.Top) {
            Box(
                modifier = Modifier
                    .size(38.dp)
                    .clip(CircleShape)
                    .background(visual.bg),
                contentAlignment = Alignment.Center,
            ) {
                if (isCollected) {
                    Icon(
                        imageVector = Icons.Rounded.Check,
                        contentDescription = "Cobrado",
                        tint = visual.ink,
                        modifier = Modifier.size(20.dp),
                    )
                } else {
                    Text(
                        text = stopNumber.toString(),
                        color = visual.ink,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.ExtraBold,
                    )
                }
            }
            Spacer(Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        text = item.clientName.ifBlank { "Cliente" },
                        fontSize = 14.5.sp,
                        fontWeight = FontWeight.Bold,
                        color = IwmColors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    Spacer(Modifier.width(8.dp))
                    StatusPill(
                        text = visual.label,
                        backgroundColor = visual.bg,
                        textColor = visual.ink,
                    )
                }

                if (!item.address.isNullOrBlank()) {
                    Spacer(Modifier.height(4.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            imageVector = Icons.Rounded.LocationOn,
                            contentDescription = null,
                            tint = IwmColors.TextMuted,
                            modifier = Modifier.size(14.dp),
                        )
                        Spacer(Modifier.width(4.dp))
                        Text(
                            text = item.address,
                            fontSize = 12.sp,
                            color = IwmColors.TextSecondary,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                if (!item.workplace.isNullOrBlank()) {
                    Spacer(Modifier.height(2.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            imageVector = Icons.Rounded.Work,
                            contentDescription = null,
                            tint = IwmColors.TextMuted,
                            modifier = Modifier.size(13.dp),
                        )
                        Spacer(Modifier.width(4.dp))
                        Text(
                            text = item.workplace,
                            fontSize = 11.5.sp,
                            color = IwmColors.TextMuted,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }

                Spacer(Modifier.height(8.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        if (item.loanNumber != null) {
                            Text(
                                text = "Préstamo #${item.loanNumber}",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold,
                                color = IwmColors.BrandInk,
                            )
                        }
                        if (item.daysOverdue > 0) {
                            StatusPill(
                                text = "${item.daysOverdue}d atraso",
                                backgroundColor = IwmColors.DangerBg,
                                textColor = IwmColors.DangerInk,
                            )
                        }
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        Text(
                            text = if (hasOverdue) "Vencido" else "Cuota",
                            fontSize = 10.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = IwmColors.TextMuted,
                        )
                        MoneyText(
                            amount = dueDisplay,
                            fontSize = 15.sp,
                            color = if (hasOverdue) IwmColors.DangerInk else IwmColors.TextPrimary,
                        )
                    }
                }
            }
        }

        if (!item.note.isNullOrBlank()) {
            Spacer(Modifier.height(8.dp))
            Surface(
                color = IwmColors.InfoBg,
                shape = RoundedCornerShape(10.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    text = "Oficina: ${item.note}",
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.Medium,
                    color = IwmColors.InfoInk,
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                )
            }
        }
        if (!item.outcomeNote.isNullOrBlank()) {
            Spacer(Modifier.height(6.dp))
            Surface(
                color = IwmColors.SurfaceSubtle,
                shape = RoundedCornerShape(10.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    text = "Resultado: ${item.outcomeNote}",
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.Medium,
                    color = IwmColors.TextSecondary,
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                )
            }
        }

        Spacer(Modifier.height(10.dp))
        HorizontalDivider(color = IwmColors.BorderSoft, thickness = 0.75.dp)
        Spacer(Modifier.height(10.dp))

        // 1-tap action strip
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Surface(
                shape = RoundedCornerShape(999.dp),
                color = IwmColors.ActionPrimary,
                modifier = Modifier
                    .height(38.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .clickable(onClick = onCollect),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Payments,
                        contentDescription = null,
                        tint = IwmColors.ActionForeground,
                        modifier = Modifier.size(16.dp),
                    )
                    Text(
                        text = "Cobrar",
                        color = IwmColors.ActionForeground,
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.Bold,
                    )
                }
            }

            if (!item.phone.isNullOrBlank()) {
                IconMedallion(
                    icon = Icons.Rounded.Call,
                    backgroundColor = IwmColors.InfoBg,
                    iconTint = IwmColors.InfoInk,
                    size = 38.dp,
                    iconSize = 18.dp,
                    onClick = onCall,
                )
                IconMedallion(
                    icon = Icons.AutoMirrored.Rounded.Chat,
                    backgroundColor = IwmColors.SuccessBg,
                    iconTint = IwmColors.SuccessInk,
                    size = 38.dp,
                    iconSize = 18.dp,
                    onClick = onWhatsApp,
                )
            }
            if (hasMapDestination) {
                IconMedallion(
                    icon = Icons.Rounded.LocationOn,
                    backgroundColor = IwmColors.WarningBg,
                    iconTint = IwmColors.WarningInk,
                    size = 38.dp,
                    iconSize = 18.dp,
                    onClick = onMap,
                )
            }

            Spacer(Modifier.weight(1f))

            Surface(
                shape = RoundedCornerShape(999.dp),
                color = IwmColors.SurfaceSubtle,
                border = BorderStroke(1.dp, IwmColors.BorderSoft),
                modifier = Modifier
                    .height(38.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .clickable(onClick = onChangeStatus),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Edit,
                        contentDescription = null,
                        tint = IwmColors.TextPrimary,
                        modifier = Modifier.size(15.dp),
                    )
                    Text(
                        text = "Estado",
                        color = IwmColors.TextPrimary,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                    )
                }
            }
        }
    }
}

@Composable
private fun VisitStatusDialog(
    item: VisitRouteItem,
    api: IwmApiClient,
    onDismiss: () -> Unit,
    onUpdated: (VisitRouteItem) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var selectedStatus by remember { mutableStateOf(item.status.uppercase()) }
    var outcomeNote by remember { mutableStateOf(item.outcomeNote.orEmpty()) }
    var saving by remember { mutableStateOf(false) }

    AlertDialog(
        onDismissRequest = { if (!saving) onDismiss() },
        containerColor = IwmColors.Card,
        title = {
            Column {
                Text(
                    text = "Actualizar visita",
                    fontSize = 17.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = IwmColors.TextPrimary,
                )
                Spacer(Modifier.height(2.dp))
                Text(
                    text = item.clientName.ifBlank { "Cliente" },
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium,
                    color = IwmColors.TextMuted,
                )
            }
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                visitStatusOptions.forEach { option ->
                    val selected = selectedStatus.equals(option.code, ignoreCase = true)
                    Surface(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .clickable(enabled = !saving) { selectedStatus = option.code },
                        shape = RoundedCornerShape(12.dp),
                        color = if (selected) option.bg else IwmColors.SurfaceSubtle,
                        border = BorderStroke(
                            width = if (selected) 1.5.dp else 1.dp,
                            color = if (selected) option.ink else IwmColors.BorderSoft,
                        ),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                text = option.label,
                                fontSize = 13.5.sp,
                                fontWeight = if (selected) FontWeight.ExtraBold else FontWeight.SemiBold,
                                color = if (selected) option.ink else IwmColors.TextPrimary,
                            )
                            if (selected) {
                                Icon(
                                    imageVector = Icons.Rounded.Check,
                                    contentDescription = null,
                                    tint = option.ink,
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                        }
                    }
                }
                OutlinedTextField(
                    value = outcomeNote,
                    onValueChange = { outcomeNote = it },
                    label = { Text("Nota de visita (opcional)") },
                    placeholder = { Text("Ej. Promete pagar el viernes") },
                    singleLine = false,
                    maxLines = 3,
                    enabled = !saving,
                    colors = iwmOutlinedTextFieldColors(),
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            PolymetPrimaryButton(
                text = if (saving) "Guardando..." else "Guardar",
                enabled = !saving,
                onClick = {
                    saving = true
                    scope.launch {
                        runCatching {
                            api.updateVisitRouteItem(
                                id = item.id,
                                status = selectedStatus,
                                outcomeNote = outcomeNote,
                            )
                        }.onSuccess { updated ->
                            saving = false
                            Toast.makeText(context, "Estado actualizado.", Toast.LENGTH_SHORT).show()
                            onUpdated(updated)
                        }.onFailure { err ->
                            saving = false
                            Toast.makeText(
                                context,
                                err.message ?: "No se pudo actualizar el estado.",
                                Toast.LENGTH_LONG,
                            ).show()
                        }
                    }
                },
            )
        },
        dismissButton = {
            PolymetSecondaryButton(
                text = "Cancelar",
                enabled = !saving,
                onClick = onDismiss,
            )
        },
    )
}

@Composable
private fun CollectionPriorityCard(
    item: CollectionPriority,
    onCall: () -> Unit,
    onWhatsApp: () -> Unit,
    onOpen: () -> Unit,
) {
    val urgent = item.level.uppercase() in setOf("URGENT", "HIGH", "CRITICAL") || item.daysOverdue >= 30
    PolymetCard(padding = 14.dp, onClick = onOpen) {
        Row(verticalAlignment = Alignment.Top) {
            Box(
                modifier = Modifier
                    .size(42.dp)
                    .clip(CircleShape)
                    .background(if (urgent) IwmColors.DangerBg else IwmColors.WarningBg),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = initialsOf(item.clientName),
                    color = if (urgent) IwmColors.DangerInk else IwmColors.WarningInk,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.ExtraBold,
                )
            }
            Spacer(Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = item.clientName.ifBlank { "Cliente" },
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Bold,
                        color = IwmColors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    Spacer(Modifier.width(6.dp))
                    Text(
                        text = "#${item.loanNumber}",
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.Bold,
                        color = IwmColors.BrandInk,
                    )
                }
                Spacer(Modifier.height(5.dp))
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    StatusPill(
                        text = "${item.daysOverdue} días atraso",
                        backgroundColor = if (urgent) IwmColors.DangerBg else IwmColors.WarningBg,
                        textColor = if (urgent) IwmColors.DangerInk else IwmColors.WarningInk,
                    )
                    if (item.overdueInstallments > 0) {
                        Text(
                            text = "${item.overdueInstallments} cuotas",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = IwmColors.TextMuted,
                        )
                    }
                }
                Spacer(Modifier.height(8.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column {
                        Text(
                            text = "Monto vencido",
                            fontSize = 10.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = IwmColors.TextMuted,
                        )
                        MoneyText(
                            amount = item.overdueAmount,
                            fontSize = 16.sp,
                            color = if (urgent) IwmColors.DangerInk else IwmColors.TextPrimary,
                        )
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        Text(
                            text = "Saldo",
                            fontSize = 10.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = IwmColors.TextMuted,
                        )
                        MoneyText(
                            amount = item.balance,
                            fontSize = 13.sp,
                            color = IwmColors.TextSecondary,
                        )
                    }
                }
            }
        }
        if (item.suggestedAction.isNotBlank()) {
            Spacer(Modifier.height(10.dp))
            Surface(
                color = IwmColors.SurfaceSubtle,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    text = item.suggestedAction,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium,
                    color = IwmColors.TextSecondary,
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                )
            }
        }
        Spacer(Modifier.height(10.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = item.phone?.takeIf { it.isNotBlank() } ?: "Sin teléfono registrado",
                fontSize = 12.sp,
                fontWeight = FontWeight.Medium,
                color = IwmColors.TextMuted,
            )
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (!item.phone.isNullOrBlank()) {
                    IconMedallion(
                        icon = Icons.Rounded.Call,
                        backgroundColor = IwmColors.InfoBg,
                        iconTint = IwmColors.InfoInk,
                        size = 38.dp,
                        iconSize = 18.dp,
                        onClick = onCall,
                    )
                    IconMedallion(
                        icon = Icons.AutoMirrored.Rounded.Chat,
                        backgroundColor = IwmColors.SuccessBg,
                        iconTint = IwmColors.SuccessInk,
                        size = 38.dp,
                        iconSize = 18.dp,
                        onClick = onWhatsApp,
                    )
                }
                IconMedallion(
                    icon = Icons.AutoMirrored.Rounded.Assignment,
                    backgroundColor = IwmColors.PrimarySoft,
                    iconTint = IwmColors.BrandInk,
                    size = 38.dp,
                    iconSize = 18.dp,
                    onClick = onOpen,
                )
            }
        }
    }
}

// ─── 3. PortfoliosScreen ─────────────────────────────────────────────────────

@Composable
fun PortfoliosScreen(
    api: IwmApiClient,
    onBack: () -> Unit,
    onOpenPortfolio: (String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val syncRevision by api.syncRevision.collectAsState()
    var items by remember { mutableStateOf<List<PortfolioItem>?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }

    fun load(silent: Boolean = false) {
        val hadError = error != null
        if (!silent) {
            loading = true
            error = null
        } else if (hadError) {
            error = null
        }
        scope.launch {
            runCatching { api.getPortfolios() }
                .onSuccess {
                    items = it
                    error = null
                    loading = false
                }
                .onFailure {
                    if (!silent || items == null || hadError) {
                        error = it.message ?: "No se pudieron cargar las carteras."
                    }
                    loading = false
                }
        }
    }

    LaunchedEffect(Unit) { load(silent = false) }
    LaunchedEffect(syncRevision) {
        if (syncRevision > 0) {
            load(silent = items != null)
        }
    }

    Column(modifier = Modifier.fillMaxSize().background(IwmColors.Canvas)) {
        PolymetTopBar(
            title = "Carteras",
            subtitle = items?.let { "${it.size} carteras" } ?: "Carteras de préstamos",
            onBack = onBack,
            actions = { RefreshIconButton(::load) },
        )
        when {
            loading && items == null -> Box(Modifier.weight(1f).fillMaxWidth()) {
                LoadingState("Cargando carteras...")
            }
            error != null && items == null -> Box(Modifier.weight(1f).fillMaxWidth()) {
                ErrorState(error!!, onRetry = ::load)
            }
            (items ?: emptyList()).isEmpty() -> Box(Modifier.weight(1f).fillMaxWidth()) {
                EmptyState("Sin carteras", "Aún no hay carteras configuradas.")
            }
            else -> LazyColumn(
                modifier = Modifier.weight(1f).fillMaxWidth(),
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                items(items!!) { portfolio ->
                    val accent = parseHexColor(portfolio.color)
                    PolymetCard(padding = 16.dp, onClick = { onOpenPortfolio(portfolio.id) }) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(
                                modifier = Modifier
                                    .size(44.dp)
                                    .clip(CircleShape)
                                    .background(accent.copy(alpha = 0.14f)),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.FolderOpen,
                                    contentDescription = null,
                                    tint = accent,
                                    modifier = Modifier.size(21.dp),
                                )
                            }
                            Spacer(Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(
                                        text = portfolio.name.ifBlank { "Cartera" },
                                        fontSize = 15.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = IwmColors.TextPrimary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f, fill = false),
                                    )
                                    Spacer(Modifier.width(6.dp))
                                    StatusPill(
                                        text = if (portfolio.noLateFee) "Sin mora" else "Con mora",
                                        backgroundColor = if (portfolio.noLateFee) IwmColors.SuccessBg else IwmColors.WarningBg,
                                        textColor = if (portfolio.noLateFee) IwmColors.SuccessInk else IwmColors.WarningInk,
                                    )
                                }
                                if (!portfolio.description.isNullOrBlank()) {
                                    Spacer(Modifier.height(3.dp))
                                    Text(
                                        text = portfolio.description,
                                        fontSize = 12.sp,
                                        color = IwmColors.TextMuted,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                        }
                        Spacer(Modifier.height(12.dp))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column {
                                Text(
                                    text = "Préstamos",
                                    fontSize = 10.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = IwmColors.TextMuted,
                                )
                                Text(
                                    text = "${portfolio.count?.loans ?: portfolio.loans.size}",
                                    fontSize = 16.sp,
                                    fontWeight = FontWeight.ExtraBold,
                                    color = IwmColors.TextPrimary,
                                )
                            }
                            Column(horizontalAlignment = Alignment.End) {
                                Text(
                                    text = "Saldo total",
                                    fontSize = 10.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = IwmColors.TextMuted,
                                )
                                MoneyText(
                                    amount = portfolio.totals?.balance ?: 0.0,
                                    fontSize = 16.sp,
                                )
                            }
                        }
                    }
                }
                item { Spacer(Modifier.height(6.dp)) }
            }
        }
    }
}

// ─── 4. PortfolioDetailScreen ────────────────────────────────────────────────

@Composable
fun PortfolioDetailScreen(
    api: IwmApiClient,
    portfolioId: String,
    onBack: () -> Unit,
    onOpenLoan: (String) -> Unit,
    onOpenClient: (Int) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val syncRevision by api.syncRevision.collectAsState()
    var portfolio by remember { mutableStateOf<PortfolioItem?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }

    fun load(silent: Boolean = false) {
        val hadError = error != null
        if (!silent) {
            loading = true
            error = null
        } else if (hadError) {
            error = null
        }
        scope.launch {
            runCatching { api.getPortfolio(portfolioId) }
                .onSuccess {
                    portfolio = it
                    error = null
                    loading = false
                }
                .onFailure {
                    if (!silent || portfolio == null || hadError) {
                        error = it.message ?: "No se pudo cargar la cartera."
                    }
                    loading = false
                }
        }
    }

    LaunchedEffect(portfolioId) { load(silent = false) }
    LaunchedEffect(syncRevision) {
        if (syncRevision > 0) {
            load(silent = portfolio != null)
        }
    }

    Column(modifier = Modifier.fillMaxSize().background(IwmColors.Canvas)) {
        PolymetTopBar(
            title = portfolio?.name?.ifBlank { "Cartera" } ?: "Cartera",
            subtitle = portfolio?.description?.takeIf { it.isNotBlank() } ?: "Detalle de cartera",
            onBack = onBack,
            actions = { RefreshIconButton(::load) },
        )
        when {
            loading && portfolio == null -> Box(Modifier.weight(1f).fillMaxWidth()) {
                LoadingState("Cargando cartera...")
            }
            error != null && portfolio == null -> Box(Modifier.weight(1f).fillMaxWidth()) {
                ErrorState(error!!, onRetry = ::load)
            }
            portfolio == null -> Box(Modifier.weight(1f).fillMaxWidth()) {
                EmptyState("Cartera no encontrada", "No se pudo cargar esta cartera.")
            }
            else -> {
                val data = portfolio!!
                LazyColumn(
                    modifier = Modifier.weight(1f).fillMaxWidth(),
                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    item {
                        PolymetHeroCard(
                            gradientColors = listOf(IwmColors.EmeraldHeroStart, IwmColors.EmeraldHeroEnd),
                            padding = 16.dp,
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = "Saldo total de la cartera",
                                    color = Color.White.copy(alpha = 0.9f),
                                    fontSize = 12.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                if (data.noLateFee) {
                                    Surface(
                                        shape = RoundedCornerShape(999.dp),
                                        color = Color.White.copy(alpha = 0.2f),
                                    ) {
                                        Text(
                                            text = "Sin mora",
                                            color = Color.White,
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.Bold,
                                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                        )
                                    }
                                }
                            }
                            Spacer(Modifier.height(6.dp))
                            MoneyText(
                                amount = data.totals?.balance ?: 0.0,
                                fontSize = 26.sp,
                                color = Color.White,
                            )
                            Spacer(Modifier.height(10.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(18.dp)) {
                                Text(
                                    text = "Principal ${formatDop(data.totals?.principal ?: 0.0, 0)}",
                                    color = Color.White.copy(alpha = 0.92f),
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                Text(
                                    text = "${data.count?.loans ?: data.loans.size} préstamos",
                                    color = Color.White.copy(alpha = 0.92f),
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                        }
                    }

                    item {
                        Text(
                            text = "Préstamos (${data.loans.size})",
                            fontSize = 15.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = IwmColors.TextPrimary,
                            modifier = Modifier.padding(top = 4.dp),
                        )
                    }

                    if (data.loans.isEmpty()) {
                        item {
                            EmptyState("Sin préstamos", "Esta cartera no tiene préstamos registrados.")
                        }
                    } else {
                        items(data.loans) { loan ->
                            PortfolioLoanRow(
                                item = loan,
                                onOpenLoan = { onOpenLoan(loan.id) },
                                onOpenClient = onOpenClient,
                            )
                        }
                    }
                    item { Spacer(Modifier.height(6.dp)) }
                }
            }
        }
    }
}

@Composable
private fun PortfolioLoanRow(
    item: PortfolioLoanItem,
    onOpenLoan: () -> Unit,
    onOpenClient: (Int) -> Unit,
) {
    val clientId = item.clientId.takeIf { it > 0 } ?: item.client.id
    val badge = loanStatusBadgeColors(item.collectionStatus.ifBlank { item.status })
    PolymetCard(padding = 0.dp) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clickable(onClick = onOpenLoan)
                .padding(horizontal = 12.dp, vertical = 11.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (clientId > 0) {
                IconMedallion(
                    icon = Icons.Rounded.Person,
                    backgroundColor = IwmColors.PrimarySoft,
                    iconTint = IwmColors.BrandInk,
                    size = 36.dp,
                    iconSize = 17.dp,
                    onClick = { onOpenClient(clientId) },
                )
            } else {
                IconMedallion(
                    icon = Icons.Rounded.Person,
                    backgroundColor = IwmColors.SurfaceMuted,
                    iconTint = IwmColors.TextSecondary,
                    size = 36.dp,
                    iconSize = 17.dp,
                )
            }
            Spacer(Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = item.client.fullName.ifBlank { "Cliente" },
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.Bold,
                        color = IwmColors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    Spacer(Modifier.width(6.dp))
                    Text(
                        text = "#${item.loanNumber}",
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.Bold,
                        color = IwmColors.BrandInk,
                    )
                }
                Spacer(Modifier.height(4.dp))
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    StatusPill(
                        text = badge.first,
                        backgroundColor = badge.second,
                        textColor = badge.third,
                    )
                    Text(
                        text = "Próx. ${formatShortDate(item.nextPaymentDate)}",
                        fontSize = 11.5.sp,
                        color = IwmColors.TextMuted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            Spacer(Modifier.width(8.dp))
            Column(horizontalAlignment = Alignment.End) {
                MoneyText(amount = item.balance, fontSize = 13.5.sp)
                if (item.amountToCollect > 0.0) {
                    Spacer(Modifier.height(2.dp))
                    Text(
                        text = "A cobrar ${formatDop(item.amountToCollect, 0)}",
                        fontSize = 10.5.sp,
                        fontWeight = FontWeight.Bold,
                        color = IwmColors.WarningInk,
                        maxLines = 1,
                    )
                }
            }
        }
    }
}

// ─── 5. InvestorsScreen ──────────────────────────────────────────────────────

@Composable
fun InvestorsScreen(
    api: IwmApiClient,
    onBack: () -> Unit,
    onOpenInvestor: (String) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val syncRevision by api.syncRevision.collectAsState()
    var items by remember { mutableStateOf<List<InvestorItem>?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var searchQuery by remember { mutableStateOf("") }
    var selectedFilter by remember { mutableStateOf("ALL") } // ALL | ACTIVE | NO_INVESTMENTS

    fun load(silent: Boolean = false) {
        if (!silent) {
            loading = true
            error = null
        }
        scope.launch {
            runCatching { api.getInvestors() }
                .onSuccess {
                    items = it
                    loading = false
                    error = null
                }
                .onFailure {
                    if (!silent || items == null) {
                        error = it.message ?: "No se pudieron cargar los inversionistas."
                    }
                    loading = false
                }
        }
    }

    LaunchedEffect(Unit) { load(silent = false) }
    LaunchedEffect(syncRevision) {
        if (syncRevision > 0 && items != null) {
            load(silent = true)
        }
    }

    val allInvestors = items ?: emptyList()
    val normalizedQuery = searchQuery.trim().lowercase(Locale.ROOT)
    val filteredInvestors = remember(allInvestors, normalizedQuery, selectedFilter) {
        allInvestors.filter { inv ->
            val matchesFilter = when (selectedFilter) {
                "ACTIVE" -> inv.activeInvestments > 0
                "NO_INVESTMENTS" -> inv.activeInvestments == 0
                else -> true
            }
            if (!matchesFilter) return@filter false
            if (normalizedQuery.isEmpty()) return@filter true
            inv.name.lowercase(Locale.ROOT).contains(normalizedQuery) ||
                inv.phone.orEmpty().lowercase(Locale.ROOT).contains(normalizedQuery) ||
                inv.phone2.orEmpty().lowercase(Locale.ROOT).contains(normalizedQuery) ||
                inv.cedula.orEmpty().lowercase(Locale.ROOT).contains(normalizedQuery) ||
                inv.email.orEmpty().lowercase(Locale.ROOT).contains(normalizedQuery) ||
                inv.notes.orEmpty().lowercase(Locale.ROOT).contains(normalizedQuery) ||
                inv.code.lowercase(Locale.ROOT).contains(normalizedQuery)
        }
    }

    val totalCapital = remember(allInvestors) { allInvestors.sumOf { it.totalCapital } }
    val totalMonthlyReturn = remember(allInvestors) { allInvestors.sumOf { it.totalMonthlyReturn } }
    val activeInvestorsCount = remember(allInvestors) { allInvestors.count { it.activeInvestments > 0 } }

    Column(modifier = Modifier.fillMaxSize().background(IwmColors.Canvas)) {
        PolymetTopBar(
            title = "Inversionistas",
            subtitle = items?.let { "${it.size} registrados · $activeInvestorsCount activos" } ?: "Capital de inversionistas",
            onBack = onBack,
            actions = { RefreshIconButton { load(silent = false) } },
        )
        when {
            loading && items == null -> Box(Modifier.weight(1f).fillMaxWidth()) {
                LoadingState("Cargando inversionistas...")
            }
            error != null && items == null -> Box(Modifier.weight(1f).fillMaxWidth()) {
                ErrorState(error!!, onRetry = { load(silent = false) })
            }
            else -> {
                LazyColumn(
                    modifier = Modifier.weight(1f).fillMaxWidth(),
                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    // 1. Real-time Search Bar
                    item {
                        PolymetSearchBar(
                            value = searchQuery,
                            onValueChange = { searchQuery = it },
                            placeholder = "Buscar por nombre, teléfono o cédula...",
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }

                    // 2. Compact Filter Pills + Result Count
                    item {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Row(
                                modifier = Modifier.weight(1f).horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                FilterPillChip(
                                    label = "Todos",
                                    selected = selectedFilter == "ALL",
                                    onClick = { selectedFilter = "ALL" },
                                )
                                FilterPillChip(
                                    label = "Activos",
                                    selected = selectedFilter == "ACTIVE",
                                    onClick = { selectedFilter = "ACTIVE" },
                                )
                                FilterPillChip(
                                    label = "Sin inversiones",
                                    selected = selectedFilter == "NO_INVESTMENTS",
                                    onClick = { selectedFilter = "NO_INVESTMENTS" },
                                )
                            }
                            Spacer(Modifier.width(8.dp))
                            Text(
                                text = "${filteredInvestors.size}",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium,
                                color = IwmColors.TextMuted,
                                style = TextStyle(fontFeatureSettings = "tnum"),
                            )
                        }
                    }

                    // 3. Calm White Polymet Summary Card with hairline dividers
                    item {
                        PolymetCard(padding = 0.dp) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(IntrinsicSize.Min),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(
                                    modifier = Modifier
                                        .weight(1.3f)
                                        .padding(horizontal = 14.dp, vertical = 14.dp),
                                ) {
                                    Text(
                                        text = "Capital activo total",
                                        fontSize = 11.sp,
                                        color = IwmColors.TextMuted,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    Spacer(Modifier.height(3.dp))
                                    Text(
                                        text = formatDop(totalCapital, 0),
                                        fontSize = 17.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = IwmColors.TextPrimary,
                                        style = TextStyle(fontFeatureSettings = "tnum"),
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                VerticalDivider(
                                    color = IwmColors.BorderSoft,
                                    thickness = 1.dp,
                                    modifier = Modifier.fillMaxHeight().padding(vertical = 10.dp),
                                )
                                Column(
                                    modifier = Modifier
                                        .weight(0.75f)
                                        .padding(horizontal = 10.dp, vertical = 14.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                ) {
                                    Text(
                                        text = "Activos",
                                        fontSize = 11.sp,
                                        color = IwmColors.TextMuted,
                                        maxLines = 1,
                                    )
                                    Spacer(Modifier.height(3.dp))
                                    Text(
                                        text = "$activeInvestorsCount",
                                        fontSize = 17.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = IwmColors.BrandInk,
                                        style = TextStyle(fontFeatureSettings = "tnum"),
                                    )
                                }
                                VerticalDivider(
                                    color = IwmColors.BorderSoft,
                                    thickness = 1.dp,
                                    modifier = Modifier.fillMaxHeight().padding(vertical = 10.dp),
                                )
                                Column(
                                    modifier = Modifier
                                        .weight(1.1f)
                                        .padding(horizontal = 12.dp, vertical = 14.dp),
                                    horizontalAlignment = Alignment.End,
                                ) {
                                    Text(
                                        text = "Interés mensual",
                                        fontSize = 11.sp,
                                        color = IwmColors.TextMuted,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    Spacer(Modifier.height(3.dp))
                                    Text(
                                        text = formatDop(totalMonthlyReturn, 0),
                                        fontSize = 15.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = IwmColors.VioletInk,
                                        style = TextStyle(fontFeatureSettings = "tnum"),
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                        }
                    }

                    // 4. Crisp Investor List Rows
                    if (filteredInvestors.isEmpty()) {
                        item {
                            EmptyState(
                                title = if (normalizedQuery.isNotEmpty() || selectedFilter != "ALL") {
                                    "Sin resultados"
                                } else {
                                    "Sin inversionistas"
                                },
                                subtitle = if (normalizedQuery.isNotEmpty() || selectedFilter != "ALL") {
                                    "Prueba con otro término de búsqueda o cambia el filtro."
                                } else {
                                    "Aún no hay inversionistas registrados."
                                },
                            )
                        }
                    } else {
                        item {
                            PolymetCard(padding = 0.dp) {
                                filteredInvestors.forEachIndexed { idx, investor ->
                                    if (idx > 0) {
                                        HorizontalDivider(color = IwmColors.BorderSoft.copy(alpha = 0.75f))
                                    }
                                    val subtitleParts = buildList {
                                        investor.phone?.takeIf { it.isNotBlank() }?.let { add(it) }
                                        investor.cedula?.takeIf { it.isNotBlank() }?.let { add(it) }
                                        if (isEmpty() && !investor.code.isBlank()) add(investor.code)
                                    }
                                    val hasPhone = !investor.phone.isNullOrBlank()
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clickable { onOpenInvestor(investor.id) }
                                            .padding(horizontal = 14.dp, vertical = 12.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(40.dp)
                                                .clip(CircleShape)
                                                .background(
                                                    if (investor.activeInvestments > 0) IwmColors.PrimarySoft else IwmColors.SurfaceMuted,
                                                ),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text(
                                                text = initialsOf(investor.name),
                                                color = if (investor.activeInvestments > 0) IwmColors.BrandInk else IwmColors.TextSecondary,
                                                fontSize = 13.sp,
                                                fontWeight = FontWeight.SemiBold,
                                            )
                                        }
                                        Spacer(Modifier.width(10.dp))
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(
                                                text = investor.name.ifBlank { "Inversionista" },
                                                fontSize = 14.sp,
                                                fontWeight = FontWeight.Medium,
                                                color = IwmColors.TextPrimary,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                            if (subtitleParts.isNotEmpty()) {
                                                Text(
                                                    text = subtitleParts.joinToString(" · "),
                                                    fontSize = 11.5.sp,
                                                    color = IwmColors.TextMuted,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis,
                                                )
                                            }
                                            Spacer(Modifier.height(4.dp))
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                            ) {
                                                StatusPill(
                                                    text = if (investor.activeInvestments > 0) {
                                                        "${investor.activeInvestments} ${if (investor.activeInvestments == 1) "activa" else "activas"}"
                                                    } else {
                                                        "Sin activas"
                                                    },
                                                    backgroundColor = if (investor.activeInvestments > 0) IwmColors.SuccessBg else IwmColors.SurfaceMuted,
                                                    textColor = if (investor.activeInvestments > 0) IwmColors.SuccessInk else IwmColors.TextMuted,
                                                )
                                                Text(
                                                    text = formatDop(investor.totalCapital, 0),
                                                    fontSize = 13.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                    color = IwmColors.TextPrimary,
                                                    style = TextStyle(fontFeatureSettings = "tnum"),
                                                )
                                            }
                                        }
                                        if (hasPhone) {
                                            Spacer(Modifier.width(6.dp))
                                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                                IconMedallion(
                                                    icon = Icons.Rounded.Call,
                                                    backgroundColor = IwmColors.InfoBg,
                                                    iconTint = IwmColors.InfoInk,
                                                    size = 36.dp,
                                                    iconSize = 16.dp,
                                                    onClick = { openDialer(context, investor.phone) },
                                                )
                                                IconMedallion(
                                                    icon = Icons.AutoMirrored.Rounded.Chat,
                                                    backgroundColor = IwmColors.SuccessBg,
                                                    iconTint = IwmColors.SuccessInk,
                                                    size = 36.dp,
                                                    iconSize = 16.dp,
                                                    onClick = { openWhatsApp(context, investor.phone) },
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    item { Spacer(Modifier.height(8.dp)) }
                }
            }
        }
    }
}

// ─── 6. InvestorDetailScreen ─────────────────────────────────────────────────

@Composable
fun InvestorDetailScreen(
    api: IwmApiClient,
    investorId: String,
    onBack: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val syncRevision by api.syncRevision.collectAsState()
    var investor by remember { mutableStateOf<InvestorItem?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var paymentTarget by remember { mutableStateOf<InvestorInvestmentSummary?>(null) }

    fun load(silent: Boolean = false) {
        if (!silent) {
            loading = true
            error = null
        }
        scope.launch {
            runCatching { api.getInvestor(investorId) }
                .onSuccess {
                    investor = it
                    loading = false
                    error = null
                }
                .onFailure {
                    if (investor == null && !silent) {
                        error = it.message ?: "No se pudo cargar el inversionista."
                    }
                    loading = false
                }
        }
    }

    LaunchedEffect(investorId) { load(silent = false) }
    LaunchedEffect(syncRevision) {
        if (syncRevision > 0 && investor != null) {
            load(silent = true)
        }
    }

    Column(modifier = Modifier.fillMaxSize().background(IwmColors.Canvas)) {
        PolymetTopBar(
            title = investor?.name?.ifBlank { "Inversionista" } ?: "Inversionista",
            subtitle = investor?.code?.takeIf { it.isNotBlank() }?.let { "Código $it" } ?: "Detalle del inversionista",
            onBack = onBack,
            actions = { RefreshIconButton { load(silent = false) } },
        )
        when {
            loading && investor == null -> Box(Modifier.weight(1f).fillMaxWidth()) {
                LoadingState("Cargando inversionista...")
            }
            error != null && investor == null -> Box(Modifier.weight(1f).fillMaxWidth()) {
                ErrorState(error!!, onRetry = { load(silent = false) })
            }
            investor == null -> Box(Modifier.weight(1f).fillMaxWidth()) {
                EmptyState("Inversionista no encontrado", "No se pudo cargar el inversionista.")
            }
            else -> {
                val data = investor!!
                LazyColumn(
                    modifier = Modifier.weight(1f).fillMaxWidth(),
                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    item {
                        PolymetHeroCard(
                            gradientColors = listOf(IwmColors.VioletHeroStart, IwmColors.VioletHeroEnd),
                            padding = 16.dp,
                        ) {
                            Text(
                                text = "Capital invertido",
                                color = Color.White.copy(alpha = 0.9f),
                                fontSize = 12.5.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                            Spacer(Modifier.height(4.dp))
                            MoneyText(
                                amount = data.totalCapital,
                                fontSize = 26.sp,
                                color = Color.White,
                            )
                            Spacer(Modifier.height(8.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                                Text(
                                    text = "Mensual ${formatDop(data.totalMonthlyReturn, 0)}",
                                    color = Color.White.copy(alpha = 0.92f),
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                Text(
                                    text = "${data.activeInvestments} activas",
                                    color = Color.White.copy(alpha = 0.92f),
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                Text(
                                    text = "Pagado ${formatDop(data.totalGainsPaid, 0)}",
                                    color = Color.White.copy(alpha = 0.92f),
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                        }
                    }

                    item {
                        PolymetCard(padding = 14.dp) {
                            Text(
                                text = "Contacto",
                                fontSize = 13.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = IwmColors.TextPrimary,
                            )
                            Spacer(Modifier.height(4.dp))
                            Text(
                                text = data.phone?.takeIf { it.isNotBlank() } ?: "Sin teléfono registrado",
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Medium,
                                color = IwmColors.TextSecondary,
                            )
                            if (!data.email.isNullOrBlank()) {
                                Text(
                                    text = data.email,
                                    fontSize = 12.sp,
                                    color = IwmColors.TextMuted,
                                )
                            }
                            Spacer(Modifier.height(12.dp))
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                PolymetPrimaryButton(
                                    text = "Llamar",
                                    icon = Icons.Rounded.Call,
                                    enabled = !data.phone.isNullOrBlank(),
                                    onClick = { openDialer(context, data.phone) },
                                    modifier = Modifier.weight(1f),
                                )
                                PolymetSecondaryButton(
                                    text = "WhatsApp",
                                    icon = Icons.AutoMirrored.Rounded.Chat,
                                    enabled = !data.phone.isNullOrBlank(),
                                    onClick = { openWhatsApp(context, data.phone) },
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }
                    }

                    item {
                        Text(
                            text = "Inversiones (${data.investments.size})",
                            fontSize = 15.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = IwmColors.TextPrimary,
                            modifier = Modifier.padding(top = 4.dp),
                        )
                    }

                    if (data.investments.isEmpty()) {
                        item {
                            EmptyState(
                                title = "Sin inversiones",
                                subtitle = "Este inversionista no tiene inversiones registradas.",
                            )
                        }
                    } else {
                        items(data.investments) { investment ->
                            InvestmentCard(
                                investment = investment,
                                onPay = { paymentTarget = investment },
                            )
                        }
                    }
                    item { Spacer(Modifier.height(6.dp)) }
                }
            }
        }
    }

    val target = paymentTarget
    if (target != null) {
        InvestorPaymentDialog(
            api = api,
            investment = target,
            onDismiss = { paymentTarget = null },
            onPaid = { message ->
                paymentTarget = null
                Toast.makeText(context, message, Toast.LENGTH_SHORT).show()
                load()
            },
        )
    }
}

private fun investmentStatusBadge(status: String): Triple<String, Color, Color> =
    when (status.uppercase()) {
        "ACTIVE" -> Triple("Activa", IwmColors.SuccessBg, IwmColors.SuccessInk)
        "PAUSED" -> Triple("Pausada", IwmColors.WarningBg, IwmColors.WarningInk)
        "CLOSED", "COMPLETED" -> Triple("Cerrada", IwmColors.SurfaceMuted, IwmColors.TextSecondary)
        else -> Triple(status.ifBlank { "—" }, IwmColors.SurfaceMuted, IwmColors.TextSecondary)
    }

@Composable
private fun InvestmentCard(
    investment: InvestorInvestmentSummary,
    onPay: () -> Unit,
) {
    val badge = investmentStatusBadge(investment.status)
    val closed = investment.status.equals("CLOSED", ignoreCase = true) ||
        investment.status.equals("COMPLETED", ignoreCase = true)
    PolymetCard(padding = 14.dp) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                text = investment.code.ifBlank { "Inversión" },
                fontSize = 14.sp,
                fontWeight = FontWeight.ExtraBold,
                color = IwmColors.TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f, fill = false),
            )
            Spacer(Modifier.width(6.dp))
            StatusPill(
                text = badge.first,
                backgroundColor = badge.second,
                textColor = badge.third,
            )
        }
        Spacer(Modifier.height(3.dp))
        Text(
            text = "Inicio ${formatShortDate(investment.startDate)}",
            fontSize = 11.5.sp,
            color = IwmColors.TextMuted,
        )
        Spacer(Modifier.height(10.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column {
                Text(
                    text = "Capital",
                    fontSize = 10.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = IwmColors.TextMuted,
                )
                MoneyText(amount = investment.capital, fontSize = 14.sp)
            }
            Column {
                Text(
                    text = "Tasa",
                    fontSize = 10.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = IwmColors.TextMuted,
                )
                Text(
                    text = formatPercent(investment.rate),
                    fontSize = 13.5.sp,
                    fontWeight = FontWeight.Bold,
                    color = IwmColors.TextPrimary,
                )
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(
                    text = "Mensual",
                    fontSize = 10.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = IwmColors.TextMuted,
                )
                MoneyText(
                    amount = investment.monthlyPayment,
                    fontSize = 14.sp,
                    color = IwmColors.VioletInk,
                )
            }
        }
        if (investment.pendingAmount > 0.0 || investment.pendingMonths > 0) {
            Spacer(Modifier.height(8.dp))
            Surface(
                color = IwmColors.WarningBg,
                shape = RoundedCornerShape(10.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    text = "Pendiente ${formatDop(investment.pendingAmount, 0)} · ${investment.pendingMonths} mes(es)",
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = IwmColors.WarningInk,
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                )
            }
        }
        Spacer(Modifier.height(10.dp))
        PolymetPrimaryButton(
            text = "Pagar interés",
            icon = Icons.Rounded.Check,
            enabled = !closed,
            onClick = onPay,
            height = 40.dp,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

@Composable
private fun InvestorPaymentDialog(
    api: IwmApiClient,
    investment: InvestorInvestmentSummary,
    onDismiss: () -> Unit,
    onPaid: (String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var amountText by remember(investment.id) {
        mutableStateOf(
            String.format(
                Locale.US,
                "%.2f",
                if (investment.monthlyPayment > 0.0) investment.monthlyPayment else investment.pendingAmount,
            ),
        )
    }
    var paymentDate by remember(investment.id) { mutableStateOf(todayIsoDate()) }
    var paymentMethod by remember(investment.id) { mutableStateOf("Transferencia") }
    var notes by remember(investment.id) { mutableStateOf("") }
    var paying by remember { mutableStateOf(false) }
    var errorMessage by remember { mutableStateOf<String?>(null) }

    fun submit() {
        if (paying) return
        val amount = amountText.trim().replace(",", ".").toDoubleOrNull()
        if (amount == null || amount <= 0.0) {
            errorMessage = "Escribe un monto válido mayor que cero."
            return
        }
        val date = paymentDate.trim()
        if (date.isBlank()) {
            errorMessage = "Indica la fecha de pago (AAAA-MM-DD)."
            return
        }
        paying = true
        errorMessage = null
        scope.launch {
            runCatching {
                api.registerInvestorPayment(
                    investmentId = investment.id,
                    amount = amount,
                    paymentDate = date,
                    paymentMethod = paymentMethod,
                    affectsBalance = true,
                    notes = notes.trim().ifBlank { null },
                )
            }.onSuccess {
                paying = false
                onPaid("Pago de interés registrado.")
            }.onFailure {
                paying = false
                errorMessage = it.message ?: "No se pudo registrar el pago."
            }
        }
    }

    AlertDialog(
        onDismissRequest = { if (!paying) onDismiss() },
        containerColor = IwmColors.Card,
        shape = RoundedCornerShape(24.dp),
        title = {
            Text(
                text = "Pagar interés",
                fontSize = 18.sp,
                fontWeight = FontWeight.ExtraBold,
                color = IwmColors.TextPrimary,
            )
        },
        text = {
            Column(modifier = Modifier.verticalScroll(rememberScrollState())) {
                Text(
                    text = "${investment.code.ifBlank { "Inversión" }} · ${formatDop(investment.monthlyPayment)} mensual",
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.Medium,
                    color = IwmColors.TextMuted,
                )
                Spacer(Modifier.height(12.dp))
                OutlinedTextField(
                    value = amountText,
                    onValueChange = { value ->
                        amountText = value.filter { it.isDigit() || it == '.' || it == ',' }
                        errorMessage = null
                    },
                    label = { Text("Monto (RD$)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    shape = RoundedCornerShape(14.dp),
                    colors = iwmOutlinedTextFieldColors(),
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(10.dp))
                OutlinedTextField(
                    value = paymentDate,
                    onValueChange = { paymentDate = it; errorMessage = null },
                    label = { Text("Fecha de pago (AAAA-MM-DD)") },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    colors = iwmOutlinedTextFieldColors(),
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
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("Transferencia", "Efectivo").forEach { method ->
                        FilterPillChip(
                            label = method,
                            selected = paymentMethod == method,
                            onClick = { paymentMethod = method },
                        )
                    }
                }
                Spacer(Modifier.height(12.dp))
                OutlinedTextField(
                    value = notes,
                    onValueChange = { notes = it },
                    label = { Text("Notas (opcional)") },
                    maxLines = 2,
                    shape = RoundedCornerShape(14.dp),
                    colors = iwmOutlinedTextFieldColors(),
                    modifier = Modifier.fillMaxWidth(),
                )
                if (!errorMessage.isNullOrBlank()) {
                    Spacer(Modifier.height(10.dp))
                    Surface(
                        color = IwmColors.DangerBg,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(
                            text = errorMessage!!,
                            color = IwmColors.DangerInk,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                        )
                    }
                }
            }
        },
        confirmButton = {
            PolymetPrimaryButton(
                text = "Confirmar pago",
                loading = paying,
                enabled = !paying,
                onClick = ::submit,
            )
        },
        dismissButton = {
            PolymetSecondaryButton(
                text = "Cancelar",
                enabled = !paying,
                onClick = onDismiss,
            )
        },
    )
}

// ─── 7. RequestsScreen ───────────────────────────────────────────────────────

private fun requestStatusBadge(status: String): Triple<String, Color, Color> =
    when (status.uppercase()) {
        "PENDING" -> Triple("Pendiente", IwmColors.InfoBg, IwmColors.InfoInk)
        "APPROVED" -> Triple("Aprobada", IwmColors.SuccessBg, IwmColors.SuccessInk)
        "REJECTED" -> Triple("Rechazada", IwmColors.DangerBg, IwmColors.DangerInk)
        else -> Triple(status.ifBlank { "—" }, IwmColors.SurfaceMuted, IwmColors.TextSecondary)
    }

private val requestFilterOptions = listOf(
    "Todas" to "ALL",
    "Pendientes" to "PENDING",
    "Aprobadas" to "APPROVED",
    "Rechazadas" to "REJECTED",
)

private val quickRequestAmounts = listOf(5000, 10000, 20000, 50000)

@Composable
fun RequestsScreen(
    api: IwmApiClient,
    onBack: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val syncRevision by api.syncRevision.collectAsState()
    val currentUser by api.session.userFlow.collectAsState()
    val canCreate = remember(currentUser) { api.session.can("requests.create") }
    val canApprove = remember(currentUser) { api.session.can("requests.approve") }

    var requests by remember { mutableStateOf<List<LoanRequestItem>?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var actionError by remember { mutableStateOf<String?>(null) }
    var workingId by remember { mutableStateOf<String?>(null) }
    var workingAction by remember { mutableStateOf("") }
    var statusFilter by remember { mutableStateOf("ALL") }
    var showCreateDialog by remember { mutableStateOf(false) }

    fun load(silent: Boolean = false) {
        val hadError = error != null
        if (!silent) {
            loading = true
            error = null
        } else if (hadError) {
            error = null
        }
        scope.launch {
            runCatching { api.getRequests() }
                .onSuccess {
                    requests = it
                    error = null
                    loading = false
                }
                .onFailure {
                    if (!silent || requests == null || hadError) {
                        error = it.message ?: "No se pudieron cargar las solicitudes."
                    }
                    loading = false
                }
        }
    }

    LaunchedEffect(Unit) { load(silent = false) }
    LaunchedEffect(syncRevision) {
        if (syncRevision > 0) {
            load(silent = requests != null)
        }
    }

    fun decide(item: LoanRequestItem, approve: Boolean) {
        if (workingId != null) return
        workingId = item.id
        workingAction = if (approve) "approve" else "reject"
        actionError = null
        scope.launch {
            runCatching {
                if (approve) api.approveRequest(item.id) else api.rejectRequest(item.id)
            }.onSuccess {
                workingId = null
                workingAction = ""
                Toast.makeText(
                    context,
                    if (approve) "Solicitud aprobada" else "Solicitud rechazada",
                    Toast.LENGTH_SHORT,
                ).show()
                load()
            }.onFailure {
                workingId = null
                workingAction = ""
                actionError = it.message ?: "No se pudo actualizar la solicitud."
            }
        }
    }

    val filteredRequests = remember(requests, statusFilter) {
        val list = requests.orEmpty()
        val filtered = when (statusFilter) {
            "ALL" -> list
            else -> list.filter { it.status.equals(statusFilter, ignoreCase = true) }
        }
        filtered.sortedBy { if (it.status.equals("PENDING", ignoreCase = true)) 0 else 1 }
    }

    Column(modifier = Modifier.fillMaxSize().background(IwmColors.Canvas)) {
        PolymetTopBar(
            title = "Solicitudes",
            subtitle = requests?.let { list ->
                val pending = list.count { it.status.equals("PENDING", ignoreCase = true) }
                "$pending pendientes de ${list.size}"
            } ?: "Solicitudes de préstamo",
            onBack = onBack,
            actions = {
                if (loading && requests != null) {
                    CircularProgressIndicator(
                        color = IwmColors.ActionPrimary,
                        strokeWidth = 2.dp,
                        modifier = Modifier.size(18.dp),
                    )
                    Spacer(Modifier.width(6.dp))
                }
                RefreshIconButton(::load)
                if (canCreate) {
                    Spacer(Modifier.width(6.dp))
                    PolymetPrimaryButton(
                        text = "Nueva",
                        icon = Icons.Rounded.Add,
                        onClick = { showCreateDialog = true },
                        height = 40.dp,
                    )
                }
            },
        )

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            requestFilterOptions.forEach { (label, code) ->
                FilterPillChip(
                    label = label,
                    selected = statusFilter == code,
                    onClick = { statusFilter = code },
                )
            }
        }

        Spacer(Modifier.height(4.dp))

        when {
            loading && requests == null -> Box(Modifier.weight(1f).fillMaxWidth()) {
                LoadingState("Cargando solicitudes...")
            }
            error != null && requests == null -> Box(Modifier.weight(1f).fillMaxWidth()) {
                ErrorState(error!!, onRetry = ::load)
            }
            filteredRequests.isEmpty() -> Box(Modifier.weight(1f).fillMaxWidth()) {
                EmptyState(
                    title = "Sin solicitudes",
                    subtitle = if (statusFilter == "ALL") {
                        "No hay solicitudes de préstamo registradas."
                    } else {
                        "No hay solicitudes con el estado seleccionado."
                    },
                )
            }
            else -> {
                LazyColumn(
                    modifier = Modifier.weight(1f).fillMaxWidth(),
                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    if (!actionError.isNullOrBlank()) {
                        item { StatusBanner(actionError!!, isError = true) }
                    }
                    items(filteredRequests, key = { it.id }) { item ->
                        val badge = requestStatusBadge(item.status)
                        val pending = item.status.equals("PENDING", ignoreCase = true)
                        PolymetCard(padding = 14.dp) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.Top,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = item.clientName.ifBlank { "Cliente" },
                                        fontSize = 14.5.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = IwmColors.TextPrimary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    if (!item.identification.isNullOrBlank()) {
                                        Text(
                                            text = "ID ${item.identification}",
                                            fontSize = 11.5.sp,
                                            color = IwmColors.TextMuted,
                                        )
                                    }
                                    if (!item.phone.isNullOrBlank()) {
                                        Text(
                                            text = item.phone,
                                            fontSize = 11.5.sp,
                                            color = IwmColors.TextMuted,
                                        )
                                    }
                                    if (!item.reference.isNullOrBlank()) {
                                        Text(
                                            text = "Ref: ${item.reference}",
                                            fontSize = 11.5.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = IwmColors.BrandInk,
                                        )
                                    }
                                }
                                StatusPill(
                                    text = badge.first,
                                    backgroundColor = badge.second,
                                    textColor = badge.third,
                                )
                            }
                            Spacer(Modifier.height(8.dp))
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                MoneyText(amount = item.amount, fontSize = 18.sp)
                                Text(
                                    text = formatShortDate(item.createdAt),
                                    fontSize = 11.5.sp,
                                    color = IwmColors.TextMuted,
                                )
                            }
                            if (!item.notes.isNullOrBlank()) {
                                Spacer(Modifier.height(8.dp))
                                Surface(
                                    color = IwmColors.SurfaceSubtle,
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Text(
                                        text = item.notes,
                                        fontSize = 12.sp,
                                        color = IwmColors.TextSecondary,
                                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                                    )
                                }
                            }
                            if (pending && canApprove) {
                                Spacer(Modifier.height(12.dp))
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    PolymetPrimaryButton(
                                        text = if (workingId == item.id && workingAction == "approve") "Aprobando..." else "Aprobar",
                                        icon = Icons.Rounded.Check,
                                        loading = workingId == item.id && workingAction == "approve",
                                        enabled = workingId == null,
                                        onClick = { decide(item, approve = true) },
                                        modifier = Modifier.weight(1f),
                                    )
                                    PolymetSecondaryButton(
                                        text = if (workingId == item.id && workingAction == "reject") "Rechazando..." else "Rechazar",
                                        enabled = workingId == null,
                                        onClick = { decide(item, approve = false) },
                                        modifier = Modifier.weight(1f),
                                    )
                                }
                            }
                        }
                    }
                    item { Spacer(Modifier.height(6.dp)) }
                }
            }
        }
    }

    if (showCreateDialog && canCreate) {
        CreateRequestDialog(
            api = api,
            onDismiss = { showCreateDialog = false },
            onCreated = {
                showCreateDialog = false
                Toast.makeText(context, "Solicitud registrada.", Toast.LENGTH_SHORT).show()
                load()
            },
        )
    }
}

@Composable
private fun CreateRequestDialog(
    api: IwmApiClient,
    onDismiss: () -> Unit,
    onCreated: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var isExistingClient by remember { mutableStateOf(false) }
    var clients by remember { mutableStateOf<List<ClientListItem>>(emptyList()) }
    var selectedClient by remember { mutableStateOf<ClientListItem?>(null) }
    var showClientPicker by remember { mutableStateOf(false) }
    var clientQuery by remember { mutableStateOf("") }

    var firstName by remember { mutableStateOf("") }
    var lastName by remember { mutableStateOf("") }
    var identification by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var amountText by remember { mutableStateOf("") }
    var reference by remember { mutableStateOf("") }
    var description by remember { mutableStateOf("") }
    var photoFile by remember { mutableStateOf<File?>(null) }
    var showCamera by remember { mutableStateOf(false) }

    var submitting by remember { mutableStateOf(false) }
    var formError by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(isExistingClient) {
        if (isExistingClient && clients.isEmpty()) {
            runCatching { api.getClients(take = 100) }.onSuccess { clients = it.data }
        }
    }

    val filteredClients = remember(clients, clientQuery) {
        val q = clientQuery.trim().lowercase()
        if (q.isBlank()) clients
        else clients.filter {
            it.fullName.lowercase().contains(q) ||
                (it.identification?.lowercase()?.contains(q) == true) ||
                (it.phone?.contains(q) == true)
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
                            text = "Nueva solicitud",
                            fontSize = 18.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = IwmColors.TextPrimary,
                        )
                        Text(
                            text = "Completa los datos para enviar a revisión",
                            fontSize = 12.sp,
                            color = IwmColors.TextMuted,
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
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    if (!formError.isNullOrBlank()) {
                        StatusBanner(formError!!, isError = true)
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterPillChip(
                            label = "Cliente nuevo",
                            selected = !isExistingClient,
                            onClick = {
                                isExistingClient = false
                                selectedClient = null
                            },
                        )
                        FilterPillChip(
                            label = "Cliente existente",
                            selected = isExistingClient,
                            onClick = { isExistingClient = true },
                        )
                    }

                    if (isExistingClient) {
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
                                .clickable { showClientPicker = !showClientPicker },
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Icon(Icons.Rounded.Person, contentDescription = null, tint = IwmColors.BrandInk, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(8.dp))
                                Text(
                                    text = selectedClient?.fullName ?: "Seleccionar cliente...",
                                    fontSize = 13.5.sp,
                                    fontWeight = if (selectedClient != null) FontWeight.Bold else FontWeight.Normal,
                                    color = if (selectedClient != null) IwmColors.TextPrimary else IwmColors.TextMuted,
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }

                        if (showClientPicker) {
                            PolymetSearchBar(
                                value = clientQuery,
                                onValueChange = { clientQuery = it },
                                placeholder = "Buscar cliente...",
                            )
                            Surface(
                                shape = RoundedCornerShape(14.dp),
                                color = IwmColors.SurfaceSubtle,
                                border = BorderStroke(1.dp, IwmColors.BorderSoft),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column {
                                    filteredClients.take(6).forEach { c ->
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .clickable {
                                                    selectedClient = c
                                                    firstName = c.firstName
                                                    lastName = c.lastName
                                                    identification = c.identification.orEmpty()
                                                    phone = c.phone.orEmpty()
                                                    showClientPicker = false
                                                }
                                                .padding(horizontal = 12.dp, vertical = 10.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Column(modifier = Modifier.weight(1f)) {
                                                Text(c.fullName, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = IwmColors.TextPrimary)
                                                val meta = listOfNotNull(c.identification, c.phone).filter { it.isNotBlank() }.joinToString(" · ")
                                                if (meta.isNotBlank()) {
                                                    Text(meta, fontSize = 11.5.sp, color = IwmColors.TextMuted)
                                                }
                                            }
                                            if (selectedClient?.id == c.id) {
                                                Icon(Icons.Rounded.Check, contentDescription = null, tint = IwmColors.ActionPrimary, modifier = Modifier.size(18.dp))
                                            }
                                        }
                                        HorizontalDivider(color = IwmColors.BorderSoft.copy(alpha = 0.5f))
                                    }
                                    if (filteredClients.isEmpty()) {
                                        Text(
                                            text = "No se encontraron clientes.",
                                            fontSize = 12.sp,
                                            color = IwmColors.TextMuted,
                                            modifier = Modifier.padding(12.dp),
                                        )
                                    }
                                }
                            }
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = firstName,
                            onValueChange = { firstName = it; formError = null },
                            label = { Text("Nombre *") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words),
                            shape = RoundedCornerShape(14.dp),
                            colors = iwmOutlinedTextFieldColors(),
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedTextField(
                            value = lastName,
                            onValueChange = { lastName = it; formError = null },
                            label = { Text("Apellido") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words),
                            shape = RoundedCornerShape(14.dp),
                            colors = iwmOutlinedTextFieldColors(),
                            modifier = Modifier.weight(1f),
                        )
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = identification,
                            onValueChange = { identification = it },
                            label = { Text("Cédula") },
                            singleLine = true,
                            shape = RoundedCornerShape(14.dp),
                            colors = iwmOutlinedTextFieldColors(),
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedTextField(
                            value = phone,
                            onValueChange = { phone = it },
                            label = { Text("Teléfono") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                            shape = RoundedCornerShape(14.dp),
                            colors = iwmOutlinedTextFieldColors(),
                            modifier = Modifier.weight(1f),
                        )
                    }

                    OutlinedTextField(
                        value = amountText,
                        onValueChange = { amountText = it.filter { ch -> ch.isDigit() || ch == '.' || ch == ',' }; formError = null },
                        label = { Text("Monto solicitado (RD$) *") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        shape = RoundedCornerShape(14.dp),
                        colors = iwmOutlinedTextFieldColors(),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        quickRequestAmounts.forEach { amt ->
                            FilterPillChip(
                                label = "RD$ ${String.format(Locale.US, "%,d", amt)}",
                                selected = amountText == amt.toString(),
                                onClick = { amountText = amt.toString(); formError = null },
                            )
                        }
                    }

                    OutlinedTextField(
                        value = reference,
                        onValueChange = { reference = it },
                        label = { Text("Referencia / Referido por") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words),
                        shape = RoundedCornerShape(14.dp),
                        colors = iwmOutlinedTextFieldColors(),
                        modifier = Modifier.fillMaxWidth(),
                    )

                    OutlinedTextField(
                        value = description,
                        onValueChange = { description = it },
                        label = { Text("Motivo / Descripción") },
                        minLines = 2,
                        shape = RoundedCornerShape(14.dp),
                        colors = iwmOutlinedTextFieldColors(),
                        modifier = Modifier.fillMaxWidth(),
                    )

                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = IwmColors.SurfaceSubtle,
                        border = BorderStroke(1.dp, IwmColors.BorderSoft),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.CameraAlt,
                                contentDescription = null,
                                tint = if (photoFile != null) IwmColors.SuccessInk else IwmColors.TextMuted,
                                modifier = Modifier.size(20.dp),
                            )
                            Spacer(Modifier.width(10.dp))
                            Text(
                                text = photoFile?.let { "Foto adjunta lista" } ?: "Adjuntar foto (opcional)",
                                fontSize = 12.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = if (photoFile != null) IwmColors.SuccessInk else IwmColors.TextSecondary,
                                modifier = Modifier.weight(1f),
                            )
                            FilterPillChip(
                                label = if (photoFile != null) "Cambiar" else "Tomar foto",
                                selected = photoFile != null,
                                onClick = { showCamera = true },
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
                        text = "Enviar solicitud",
                        loading = submitting,
                        onClick = {
                            val cleanFirst = firstName.trim()
                            val parsedAmount = amountText.trim().replace(",", ".").toDoubleOrNull()
                            if (isExistingClient && selectedClient == null) {
                                formError = "Selecciona un cliente existente."
                                return@PolymetPrimaryButton
                            }
                            if (cleanFirst.isBlank()) {
                                formError = "Ingresa el nombre del cliente."
                                return@PolymetPrimaryButton
                            }
                            if (parsedAmount == null || parsedAmount <= 0.0) {
                                formError = "Ingresa un monto válido mayor a 0."
                                return@PolymetPrimaryButton
                            }
                            submitting = true
                            formError = null
                            scope.launch {
                                try {
                                    val created = api.createRequest(
                                        CreateRequestPayload(
                                            firstName = cleanFirst,
                                            lastName = lastName.trim().ifBlank { null },
                                            identification = identification.trim().ifBlank { null },
                                            phone = phone.trim().ifBlank { null },
                                            amount = parsedAmount,
                                            description = description.trim().ifBlank { null },
                                            reference = reference.trim().ifBlank { null },
                                            clientId = selectedClient?.id,
                                        ),
                                    )
                                    val fileToUpload = photoFile
                                    if (fileToUpload != null && created.id.isNotBlank()) {
                                        runCatching { api.uploadRequestPhoto(created.id, fileToUpload) }
                                        runCatching { fileToUpload.delete() }
                                    }
                                    onCreated()
                                } catch (cancelled: CancellationException) {
                                    throw cancelled
                                } catch (e: Exception) {
                                    formError = e.message ?: "No se pudo crear la solicitud."
                                } finally {
                                    submitting = false
                                }
                            }
                        },
                        modifier = Modifier.weight(1.3f),
                    )
                }
            }
        }
    }

    if (showCamera) {
        CameraVoucherScannerDialog(
            title = "Foto de solicitud",
            subtitle = "Captura documento o evidencia del solicitante",
            onPhotoCaptured = { file ->
                showCamera = false
                photoFile = file
            },
            onDismiss = { showCamera = false },
        )
    }
}

// ─── 8. ReportsScreen (Executive Polymet Dashboard) ─────────────────────────

private enum class ReportPeriod(val label: String) {
    THIS_MONTH("Este mes"),
    LAST_MONTH("Mes pasado"),
    THREE_MONTHS("3 meses"),
    THIS_YEAR("Este año"),
}

private enum class ReportTab(val label: String) {
    SUMMARY("Resumen"),
    PROFIT_LOSS("P&G"),
    PORTFOLIO("Cartera"),
    CASHFLOW("Flujo 30d"),
}

private fun reportDateRange(period: ReportPeriod): Pair<String, String> {
    val today = LocalDate.now()
    return when (period) {
        ReportPeriod.THIS_MONTH -> today.withDayOfMonth(1).toString() to today.toString()
        ReportPeriod.LAST_MONTH -> {
            val last = today.minusMonths(1)
            last.withDayOfMonth(1).toString() to last.withDayOfMonth(last.lengthOfMonth()).toString()
        }
        ReportPeriod.THREE_MONTHS -> today.minusMonths(2).withDayOfMonth(1).toString() to today.toString()
        ReportPeriod.THIS_YEAR -> today.withDayOfYear(1).toString() to today.toString()
    }
}

@Composable
fun ReportsScreen(
    api: IwmApiClient,
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val syncRevision by api.syncRevision.collectAsState()
    val currentUser by api.session.userFlow.collectAsState()
    val canViewFinancial = remember(currentUser) { api.session.can("reports.viewFinancial") }

    var selectedPeriod by remember { mutableStateOf(ReportPeriod.THIS_MONTH) }
    var selectedTab by remember { mutableStateOf(ReportTab.SUMMARY) }

    var overview by remember { mutableStateOf<ReportsOverview?>(null) }
    var report by remember { mutableStateOf<ProfitLossReport?>(null) }
    var projection by remember { mutableStateOf<CashFlowProjectionReport?>(null) }
    var rates by remember { mutableStateOf<DrMarketRates?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }

    val (fromDate, toDate) = remember(selectedPeriod) { reportDateRange(selectedPeriod) }

    fun load(silent: Boolean = false) {
        if (!silent) {
            loading = true
            error = null
        }
        scope.launch {
            runCatching {
                val overviewResult = runCatching { api.getReportsOverview() }.getOrNull()
                val plResult = if (canViewFinancial) {
                    runCatching { api.getProfitLoss(fromDate, toDate) }.getOrNull()
                } else {
                    null
                }
                val projectionResult = runCatching { api.getCashFlowProjection(30) }.getOrNull()
                val ratesResult = runCatching { api.getMarketRates() }.getOrNull()
                listOf(overviewResult, plResult, projectionResult, ratesResult)
            }.onSuccess { results ->
                val o = results[0] as? ReportsOverview
                val p = results[1] as? ProfitLossReport
                val c = results[2] as? CashFlowProjectionReport
                val r = results[3] as? DrMarketRates
                if (o != null) overview = o
                if (p != null) report = p
                if (c != null) projection = c
                if (r != null) rates = r
                if (overview == null && report == null && projection == null && rates == null) {
                    error = "No se pudieron cargar los reportes."
                } else {
                    error = null
                }
                loading = false
            }.onFailure {
                if (!silent && overview == null && report == null) {
                    error = it.message ?: "No se pudieron cargar los reportes."
                }
                loading = false
            }
        }
    }

    LaunchedEffect(selectedPeriod, canViewFinancial) { load(silent = false) }
    LaunchedEffect(syncRevision) {
        if (syncRevision > 0 && (overview != null || report != null)) {
            load(silent = true)
        }
    }

    val visibleTabs = remember(canViewFinancial) {
        if (canViewFinancial) ReportTab.entries
        else listOf(ReportTab.SUMMARY, ReportTab.PORTFOLIO, ReportTab.CASHFLOW)
    }

    Column(modifier = Modifier.fillMaxSize().background(IwmColors.Canvas)) {
        PolymetTopBar(
            title = "Reportes",
            subtitle = "${formatShortDate(fromDate)} – ${formatShortDate(toDate)}",
            onBack = onBack,
            actions = {
                if (loading && (overview != null || report != null)) {
                    CircularProgressIndicator(
                        color = IwmColors.ActionPrimary,
                        strokeWidth = 2.dp,
                        modifier = Modifier.size(18.dp),
                    )
                    Spacer(Modifier.width(6.dp))
                }
                RefreshIconButton { load(silent = false) }
            },
        )
        when {
            loading && overview == null && report == null -> Box(Modifier.weight(1f).fillMaxWidth()) {
                LoadingState("Cargando reportes...")
            }
            error != null && overview == null && report == null -> Box(Modifier.weight(1f).fillMaxWidth()) {
                ErrorState(error!!, onRetry = { load(silent = false) })
            }
            else -> LazyColumn(
                modifier = Modifier.weight(1f).fillMaxWidth(),
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                if (!error.isNullOrBlank()) {
                    item { StatusBanner(error!!, isError = true) }
                }

                // Period chips (used by P&G and range label)
                item {
                    Row(
                        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        ReportPeriod.entries.forEach { period ->
                            FilterPillChip(
                                label = period.label,
                                selected = selectedPeriod == period,
                                onClick = { selectedPeriod = period },
                            )
                        }
                    }
                }

                // Segmented Executive Tabs
                item {
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = IwmColors.SurfaceMuted,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(4.dp),
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            visibleTabs.forEach { tab ->
                                val active = selectedTab == tab
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = if (active) IwmColors.Card else Color.Transparent,
                                    shadowElevation = if (active) 1.dp else 0.dp,
                                    modifier = Modifier
                                        .weight(1f)
                                        .clip(RoundedCornerShape(10.dp))
                                        .clickable { selectedTab = tab },
                                ) {
                                    Text(
                                        text = tab.label,
                                        fontSize = 11.5.sp,
                                        fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                                        color = if (active) IwmColors.TextPrimary else IwmColors.TextMuted,
                                        textAlign = TextAlign.Center,
                                        maxLines = 1,
                                        modifier = Modifier.padding(vertical = 8.dp, horizontal = 4.dp),
                                    )
                                }
                            }
                        }
                    }
                }

                when (selectedTab) {
                    ReportTab.SUMMARY -> {
                        // Emerald Hero Card
                        item {
                            val dash = overview?.dashboard
                            val pl = report
                            val latestMonth = overview?.monthlyCollections?.lastOrNull()
                            val recoveryPct = if (latestMonth != null && latestMonth.expected > 0.0) {
                                (latestMonth.collected / latestMonth.expected * 100.0).coerceIn(0.0, 200.0)
                            } else {
                                0.0
                            }
                            PolymetHeroCard(
                                gradientColors = if (canViewFinancial && pl != null && pl.netProfit < 0.0) {
                                    listOf(IwmColors.DangerSolid, IwmColors.DangerInk)
                                } else {
                                    listOf(IwmColors.EmeraldHeroStart, IwmColors.EmeraldHeroEnd)
                                },
                                padding = 18.dp,
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        text = if (canViewFinancial && pl != null) {
                                            "Ganancia neta · ${selectedPeriod.label}"
                                        } else {
                                            "Cartera activa total"
                                        },
                                        color = Color.White.copy(alpha = 0.88f),
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Medium,
                                    )
                                    if (canViewFinancial && pl != null) {
                                        Surface(
                                            shape = RoundedCornerShape(999.dp),
                                            color = Color.White.copy(alpha = 0.2f),
                                        ) {
                                            Text(
                                                text = "Margen ${formatPercent(pl.netMarginPct, 1)}",
                                                color = Color.White,
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                modifier = Modifier.padding(horizontal = 9.dp, vertical = 3.dp),
                                            )
                                        }
                                    }
                                }
                                Spacer(Modifier.height(6.dp))
                                Text(
                                    text = formatDop(
                                        if (canViewFinancial && pl != null) pl.netProfit
                                        else dash?.portfolioBalance ?: 0.0,
                                        2,
                                    ),
                                    fontSize = 28.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = Color.White,
                                    style = TextStyle(fontFeatureSettings = "tnum"),
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Spacer(Modifier.height(12.dp))
                                Surface(
                                    shape = RoundedCornerShape(12.dp),
                                    color = Color.White.copy(alpha = 0.14f),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .height(IntrinsicSize.Min)
                                            .padding(vertical = 8.dp, horizontal = 10.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Column(
                                            modifier = Modifier.weight(1f),
                                            horizontalAlignment = Alignment.CenterHorizontally,
                                        ) {
                                            Text(
                                                text = "Cartera activa",
                                                fontSize = 10.5.sp,
                                                color = Color.White.copy(alpha = 0.8f),
                                            )
                                            Text(
                                                text = formatDop(dash?.portfolioBalance ?: 0.0, 0),
                                                fontSize = 12.5.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                color = Color.White,
                                                style = TextStyle(fontFeatureSettings = "tnum"),
                                            )
                                        }
                                        VerticalDivider(
                                            color = Color.White.copy(alpha = 0.22f),
                                            thickness = 1.dp,
                                            modifier = Modifier.fillMaxHeight().padding(vertical = 2.dp),
                                        )
                                        Column(
                                            modifier = Modifier.weight(1f),
                                            horizontalAlignment = Alignment.CenterHorizontally,
                                        ) {
                                            Text(
                                                text = "Recuperación mes",
                                                fontSize = 10.5.sp,
                                                color = Color.White.copy(alpha = 0.8f),
                                            )
                                            Text(
                                                text = formatPercent(recoveryPct, 1),
                                                fontSize = 12.5.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                color = Color.White,
                                                style = TextStyle(fontFeatureSettings = "tnum"),
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        // 2x2 Unified Hairline KPI Sheet
                        item {
                            val dash = overview?.dashboard
                            val collectedMonth = overview?.monthlyCollections?.lastOrNull()?.collected ?: 0.0
                            val totalOverdueAmount = overview?.overdueAging?.sumOf { it.amount } ?: 0.0
                            PolymetCard(padding = 0.dp) {
                                Row(
                                    modifier = Modifier.fillMaxWidth().height(IntrinsicSize.Min),
                                ) {
                                    ReportKpiCell(
                                        label = "Cartera activa",
                                        value = formatDop(dash?.portfolioBalance ?: 0.0, 0),
                                        sub = "${dash?.activeLoans ?: 0} préstamos",
                                        modifier = Modifier.weight(1f),
                                    )
                                    VerticalDivider(
                                        color = IwmColors.BorderSoft,
                                        thickness = 1.dp,
                                        modifier = Modifier.fillMaxHeight(),
                                    )
                                    ReportKpiCell(
                                        label = "Cobrado del mes",
                                        value = formatDop(collectedMonth, 0),
                                        sub = "Hoy: ${formatDop(dash?.collectionsToday ?: 0.0, 0)}",
                                        valueColor = IwmColors.SuccessInk,
                                        modifier = Modifier.weight(1f),
                                    )
                                }
                                HorizontalDivider(color = IwmColors.BorderSoft, thickness = 1.dp)
                                Row(
                                    modifier = Modifier.fillMaxWidth().height(IntrinsicSize.Min),
                                ) {
                                    ReportKpiCell(
                                        label = "Mora vencida",
                                        value = formatDop(totalOverdueAmount, 0),
                                        sub = "${overview?.overdueAging?.sumOf { it.count } ?: 0} cuotas",
                                        valueColor = if (totalOverdueAmount > 0.0) IwmColors.DangerInk else IwmColors.SuccessInk,
                                        modifier = Modifier.weight(1f),
                                    )
                                    VerticalDivider(
                                        color = IwmColors.BorderSoft,
                                        thickness = 1.dp,
                                        modifier = Modifier.fillMaxHeight(),
                                    )
                                    ReportKpiCell(
                                        label = "Activos / Vencidos",
                                        value = "${dash?.activeLoans ?: 0} / ${dash?.overdueLoans ?: 0}",
                                        sub = "${dash?.totalClients ?: 0} clientes",
                                        modifier = Modifier.weight(1f),
                                    )
                                }
                            }
                        }

                        // Native Compose Monthly Collections Bar Chart
                        val monthly = overview?.monthlyCollections.orEmpty()
                        if (monthly.isNotEmpty()) {
                            item {
                                MonthlyCollectionsChartCard(points = monthly.takeLast(6))
                            }
                        }

                        rates?.let {
                            item { MarketRatesCard(rates = it) }
                        }
                    }

                    ReportTab.PROFIT_LOSS -> {
                        val pl = report
                        if (pl != null) {
                            item { ProfitLossCard(report = pl, fromDate = fromDate, toDate = toDate) }
                        } else {
                            item {
                                EmptyState(
                                    title = "Sin datos de P&G",
                                    subtitle = "No se encontró información financiera para el período seleccionado.",
                                )
                            }
                        }
                    }

                    ReportTab.PORTFOLIO -> {
                        val slices = overview?.portfolio.orEmpty()
                        if (slices.isNotEmpty()) {
                            item { PortfolioStatusBreakdownCard(slices = slices) }
                        }
                        val aging = overview?.overdueAging.orEmpty()
                        if (aging.isNotEmpty()) {
                            item { OverdueAgingCard(buckets = aging) }
                        }
                        val priorities = overview?.collectionPriorities.orEmpty().take(8)
                        if (priorities.isNotEmpty()) {
                            item { CriticalOverdueCard(priorities = priorities) }
                        }
                        if (slices.isEmpty() && aging.isEmpty() && priorities.isEmpty()) {
                            item {
                                EmptyState(
                                    title = "Sin datos de cartera",
                                    subtitle = "No hay préstamos registrados para analizar.",
                                )
                            }
                        }
                    }

                    ReportTab.CASHFLOW -> {
                        val cf = projection
                        if (cf != null) {
                            item { CashFlowProjectionCard(projection = cf) }
                        } else {
                            item {
                                EmptyState(
                                    title = "Sin proyección disponible",
                                    subtitle = "No se pudo calcular la proyección de flujo a 30 días.",
                                )
                            }
                        }
                    }
                }

                item { Spacer(Modifier.height(10.dp)) }
            }
        }
    }
}

@Composable
private fun ReportKpiCell(
    label: String,
    value: String,
    sub: String,
    modifier: Modifier = Modifier,
    valueColor: Color = IwmColors.TextPrimary,
) {
    Column(modifier = modifier.padding(horizontal = 14.dp, vertical = 12.dp)) {
        Text(
            text = label,
            fontSize = 11.sp,
            color = IwmColors.TextMuted,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Spacer(Modifier.height(3.dp))
        Text(
            text = value,
            fontSize = 15.5.sp,
            fontWeight = FontWeight.SemiBold,
            color = valueColor,
            style = TextStyle(fontFeatureSettings = "tnum"),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Spacer(Modifier.height(2.dp))
        Text(
            text = sub,
            fontSize = 10.5.sp,
            color = IwmColors.TextMuted,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun MonthlyCollectionsChartCard(points: List<MonthlyCollectionPoint>) {
    val maxExpected = points.maxOfOrNull { maxOf(it.expected, it.collected) }?.takeIf { it > 0.0 } ?: 1.0
    val totalCollected = points.sumOf { it.collected }
    val totalExpected = points.sumOf { it.expected }

    PolymetCard(padding = 16.dp) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column {
                Text(
                    text = "Cobros mensuales",
                    fontSize = 14.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = IwmColors.TextPrimary,
                )
                Text(
                    text = "Últimos ${points.size} meses · cobrado vs esperado",
                    fontSize = 11.sp,
                    color = IwmColors.TextMuted,
                )
            }
            Text(
                text = formatPercent(if (totalExpected > 0.0) totalCollected / totalExpected * 100.0 else 0.0, 1),
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = IwmColors.SuccessInk,
                style = TextStyle(fontFeatureSettings = "tnum"),
            )
        }
        Spacer(Modifier.height(16.dp))
        Row(
            modifier = Modifier.fillMaxWidth().height(126.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.Bottom,
        ) {
            points.forEach { point ->
                val expectedFrac = (point.expected / maxExpected).toFloat().coerceIn(0.04f, 1f)
                val collectedFrac = (point.collected / maxExpected).toFloat().coerceIn(0f, 1f)
                Column(
                    modifier = Modifier.weight(1f).fillMaxHeight(),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Bottom,
                ) {
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxWidth(),
                        contentAlignment = Alignment.BottomCenter,
                    ) {
                        // Subtle track for expected amount
                        Box(
                            modifier = Modifier
                                .fillMaxWidth(0.62f)
                                .fillMaxHeight(expectedFrac)
                                .clip(RoundedCornerShape(topStart = 7.dp, topEnd = 7.dp))
                                .background(IwmColors.SurfaceMuted),
                        )
                        // Emerald bar for collected amount
                        if (collectedFrac > 0f) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth(0.62f)
                                    .fillMaxHeight(collectedFrac.coerceAtLeast(0.04f))
                                    .clip(RoundedCornerShape(topStart = 7.dp, topEnd = 7.dp))
                                    .background(IwmColors.ActionPrimary),
                            )
                        }
                    }
                    Spacer(Modifier.height(6.dp))
                    Text(
                        text = point.month.take(6),
                        fontSize = 10.sp,
                        color = IwmColors.TextMuted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
        Spacer(Modifier.height(12.dp))
        HorizontalDivider(color = IwmColors.BorderSoft.copy(alpha = 0.7f))
        Spacer(Modifier.height(10.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column {
                Text("Cobrado", fontSize = 10.5.sp, color = IwmColors.TextMuted)
                Text(
                    text = formatDop(totalCollected, 0),
                    fontSize = 13.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = IwmColors.SuccessInk,
                    style = TextStyle(fontFeatureSettings = "tnum"),
                )
            }
            Column(horizontalAlignment = Alignment.End) {
                Text("Esperado", fontSize = 10.5.sp, color = IwmColors.TextMuted)
                Text(
                    text = formatDop(totalExpected, 0),
                    fontSize = 13.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = IwmColors.TextSecondary,
                    style = TextStyle(fontFeatureSettings = "tnum"),
                )
            }
        }
    }
}

@Composable
private fun ProfitLossCard(report: ProfitLossReport, fromDate: String, toDate: String) {
    val positive = report.netProfit >= 0.0
    val totalIncome = report.income.totalIncome
    val totalExpenses = report.expenses.totalExpenses
    val maxBar = maxOf(totalIncome, totalExpenses, 1.0)
    val expenseRatio = (totalExpenses / maxBar).toFloat().coerceIn(0f, 1f)
    val incomeRatio = (totalIncome / maxBar).toFloat().coerceIn(0f, 1f)

    PolymetCard(padding = 16.dp) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "Ganancias y pérdidas",
                    fontSize = 15.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = IwmColors.TextPrimary,
                )
                Text(
                    text = "${formatShortDate(fromDate)} – ${formatShortDate(toDate)}",
                    fontSize = 11.sp,
                    color = IwmColors.TextMuted,
                )
            }
            StatusPill(
                text = "Margen ${formatPercent(report.netMarginPct, 1)}",
                backgroundColor = if (positive) IwmColors.SuccessBg else IwmColors.DangerBg,
                textColor = if (positive) IwmColors.SuccessInk else IwmColors.DangerInk,
            )
        }
        Spacer(Modifier.height(12.dp))
        PolymetHeroCard(
            gradientColors = if (positive) {
                listOf(IwmColors.EmeraldHeroStart, IwmColors.EmeraldHeroEnd)
            } else {
                listOf(IwmColors.DangerSolid, IwmColors.DangerInk)
            },
            padding = 14.dp,
        ) {
            Text(
                text = "Resultado neto",
                color = Color.White.copy(alpha = 0.88f),
                fontSize = 12.sp,
                fontWeight = FontWeight.Medium,
            )
            Spacer(Modifier.height(4.dp))
            MoneyText(
                amount = report.netProfit,
                fontSize = 24.sp,
                color = Color.White,
            )
        }

        // Visual Income vs Expense bars
        Spacer(Modifier.height(14.dp))
        Text("Ingresos vs Gastos", fontSize = 11.5.sp, fontWeight = FontWeight.Medium, color = IwmColors.TextMuted)
        Spacer(Modifier.height(6.dp))
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(8.dp)
                .clip(RoundedCornerShape(999.dp))
                .background(IwmColors.SurfaceMuted),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(incomeRatio)
                    .fillMaxHeight()
                    .clip(RoundedCornerShape(999.dp))
                    .background(IwmColors.ActionPrimary),
            )
        }
        Spacer(Modifier.height(6.dp))
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(8.dp)
                .clip(RoundedCornerShape(999.dp))
                .background(IwmColors.SurfaceMuted),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(expenseRatio)
                    .fillMaxHeight()
                    .clip(RoundedCornerShape(999.dp))
                    .background(IwmColors.WarningInk),
            )
        }

        Spacer(Modifier.height(14.dp))
        Text("Ingresos", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = IwmColors.SuccessInk)
        Spacer(Modifier.height(4.dp))
        ProfitLossRow(label = "Intereses cobrados", amount = report.income.interestCollected)
        ProfitLossRow(label = "Mora cobrada", amount = report.income.lateFeesCollected)
        ProfitLossRow(label = "Gastos de cierre", amount = report.income.closingFeesCollected)
        ProfitLossRow(label = "Otros ingresos", amount = report.income.otherCashIncome)
        ProfitLossRow(
            label = "Total ingresos",
            amount = totalIncome,
            amountColor = IwmColors.SuccessInk,
            bold = true,
        )

        HorizontalDivider(
            color = IwmColors.BorderSoft.copy(alpha = 0.7f),
            modifier = Modifier.padding(vertical = 8.dp),
        )
        Text("Gastos", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = IwmColors.WarningInk)
        Spacer(Modifier.height(4.dp))
        ProfitLossRow(
            label = "Intereses a inversionistas",
            amount = report.expenses.investorInterestPaid,
            amountColor = IwmColors.VioletInk,
        )
        ProfitLossRow(
            label = "Gastos operativos",
            amount = report.expenses.operatingExpensesTotal,
            amountColor = IwmColors.WarningInk,
        )
        if (report.expenses.operatingByCategory.isNotEmpty()) {
            report.expenses.operatingByCategory.take(6).forEach { cat ->
                Row(
                    modifier = Modifier.fillMaxWidth().padding(start = 12.dp, top = 2.dp, bottom = 2.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        text = "· ${cat.category}",
                        fontSize = 11.5.sp,
                        color = IwmColors.TextMuted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    Text(
                        text = formatDop(cat.amount, 0),
                        fontSize = 11.5.sp,
                        color = IwmColors.TextSecondary,
                        style = TextStyle(fontFeatureSettings = "tnum"),
                    )
                }
            }
        }
        ProfitLossRow(
            label = "Total gastos",
            amount = totalExpenses,
            amountColor = IwmColors.DangerInk,
            bold = true,
        )
        HorizontalDivider(
            color = IwmColors.BorderSoft.copy(alpha = 0.7f),
            modifier = Modifier.padding(vertical = 8.dp),
        )
        ProfitLossRow(
            label = "Ganancia neta",
            amount = report.netProfit,
            amountColor = if (positive) IwmColors.SuccessInk else IwmColors.DangerInk,
            bold = true,
        )
    }
}

@Composable
private fun PortfolioStatusBreakdownCard(slices: List<PortfolioStatusSlice>) {
    val totalBalance = slices.sumOf { it.balance }.takeIf { it > 0.0 } ?: 1.0
    val ordered = slices.sortedByDescending { it.balance }

    PolymetCard(padding = 16.dp) {
        Text(
            text = "Estado de cartera",
            fontSize = 14.5.sp,
            fontWeight = FontWeight.SemiBold,
            color = IwmColors.TextPrimary,
        )
        Spacer(Modifier.height(2.dp))
        Text(
            text = "${slices.sumOf { it.count }} préstamos en total",
            fontSize = 11.sp,
            color = IwmColors.TextMuted,
        )
        Spacer(Modifier.height(14.dp))
        ordered.forEachIndexed { idx, slice ->
            if (idx > 0) Spacer(Modifier.height(10.dp))
            val (label, barColor) = when (slice.status.uppercase()) {
                "CURRENT" -> "Al día" to IwmColors.ActionPrimary
                "PENDING" -> "Por vencer" to IwmColors.InfoInk
                "LATE" -> "Atrasado" to IwmColors.WarningInk
                "EXPIRED" -> "Vencido" to IwmColors.DangerInk
                "PAID" -> "Pagado" to IwmColors.SuccessInk
                "WRITTEN_OFF" -> "Castigado" to IwmColors.TextMuted
                "RESTRUCTURED" -> "Reestructurado" to IwmColors.VioletInk
                else -> slice.status to IwmColors.TextSecondary
            }
            val frac = (slice.balance / totalBalance).toFloat().coerceIn(0f, 1f)
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "$label · ${slice.count}",
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.Medium,
                    color = IwmColors.TextPrimary,
                )
                Text(
                    text = formatDop(slice.balance, 0),
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = IwmColors.TextPrimary,
                    style = TextStyle(fontFeatureSettings = "tnum"),
                )
            }
            Spacer(Modifier.height(4.dp))
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(7.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(IwmColors.SurfaceMuted),
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth(frac.coerceAtLeast(if (slice.count > 0) 0.03f else 0f))
                        .fillMaxHeight()
                        .clip(RoundedCornerShape(999.dp))
                        .background(barColor),
                )
            }
        }
    }
}

@Composable
private fun OverdueAgingCard(buckets: List<OverdueAgingBucket>) {
    PolymetCard(padding = 16.dp) {
        Text(
            text = "Antigüedad de mora",
            fontSize = 14.5.sp,
            fontWeight = FontWeight.SemiBold,
            color = IwmColors.TextPrimary,
        )
        Spacer(Modifier.height(10.dp))
        buckets.forEachIndexed { idx, bucket ->
            if (idx > 0) HorizontalDivider(color = IwmColors.BorderSoft.copy(alpha = 0.6f))
            Row(
                modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = bucket.label,
                    fontSize = 12.5.sp,
                    color = IwmColors.TextSecondary,
                    modifier = Modifier.weight(1f),
                )
                Text(
                    text = "${bucket.count} cuotas",
                    fontSize = 11.5.sp,
                    color = IwmColors.TextMuted,
                    modifier = Modifier.padding(horizontal = 10.dp),
                )
                Text(
                    text = formatDop(bucket.amount, 0),
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = if (bucket.amount > 0.0) IwmColors.DangerInk else IwmColors.TextMuted,
                    style = TextStyle(fontFeatureSettings = "tnum"),
                )
            }
        }
    }
}

@Composable
private fun CriticalOverdueCard(priorities: List<CollectionPriority>) {
    PolymetCard(padding = 0.dp) {
        Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp)) {
            Text(
                text = "Cuentas críticas",
                fontSize = 14.5.sp,
                fontWeight = FontWeight.SemiBold,
                color = IwmColors.TextPrimary,
            )
            Text(
                text = "Top ${priorities.size} por prioridad de cobro",
                fontSize = 11.sp,
                color = IwmColors.TextMuted,
            )
        }
        priorities.forEachIndexed { idx, item ->
            HorizontalDivider(color = IwmColors.BorderSoft.copy(alpha = 0.7f))
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "${item.clientName} · #${item.loanNumber}",
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium,
                        color = IwmColors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = "${item.daysOverdue} días de atraso",
                        fontSize = 11.sp,
                        color = IwmColors.DangerInk,
                    )
                }
                Text(
                    text = formatDop(item.overdueAmount, 0),
                    fontSize = 13.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = IwmColors.DangerInk,
                    style = TextStyle(fontFeatureSettings = "tnum"),
                )
            }
        }
    }
}

@Composable
private fun CashFlowProjectionCard(projection: CashFlowProjectionReport) {
    val positive = projection.netProjected >= 0.0
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        PolymetHeroCard(
            gradientColors = if (positive) {
                listOf(IwmColors.EmeraldHeroStart, IwmColors.EmeraldHeroEnd)
            } else {
                listOf(IwmColors.DangerSolid, IwmColors.DangerInk)
            },
            padding = 16.dp,
        ) {
            Text(
                text = "Flujo neto proyectado (30 días)",
                color = Color.White.copy(alpha = 0.88f),
                fontSize = 12.sp,
                fontWeight = FontWeight.Medium,
            )
            Spacer(Modifier.height(4.dp))
            MoneyText(
                amount = projection.netProjected,
                fontSize = 24.sp,
                color = Color.White,
            )
            Spacer(Modifier.height(10.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column {
                    Text("Entradas", fontSize = 10.5.sp, color = Color.White.copy(alpha = 0.78f))
                    Text(
                        text = formatDop(projection.totalExpectedInflow, 0),
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = Color.White,
                        style = TextStyle(fontFeatureSettings = "tnum"),
                    )
                }
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("Inversionistas", fontSize = 10.5.sp, color = Color.White.copy(alpha = 0.78f))
                    Text(
                        text = formatDop(projection.totalExpectedInvestorOutflow, 0),
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = Color.White,
                        style = TextStyle(fontFeatureSettings = "tnum"),
                    )
                }
                Column(horizontalAlignment = Alignment.End) {
                    Text("Mora acumulada", fontSize = 10.5.sp, color = Color.White.copy(alpha = 0.78f))
                    Text(
                        text = formatDop(projection.overdueBacklog, 0),
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = Color.White,
                        style = TextStyle(fontFeatureSettings = "tnum"),
                    )
                }
            }
        }

        // Weekly summary rows
        val weeks = projection.days.chunked(7)
        PolymetCard(padding = 0.dp) {
            Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp)) {
                Text(
                    text = "Resumen semanal",
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = IwmColors.TextPrimary,
                )
            }
            weeks.forEachIndexed { idx, week ->
                HorizontalDivider(color = IwmColors.BorderSoft.copy(alpha = 0.7f))
                val inflow = week.sumOf { it.expectedInflow }
                val outflow = week.sumOf { it.expectedInvestorOutflow }
                val net = inflow - outflow
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Semana ${idx + 1}",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Medium,
                            color = IwmColors.TextPrimary,
                        )
                        Text(
                            text = "${formatShortDate(week.first().date)} – ${formatShortDate(week.last().date)}",
                            fontSize = 11.sp,
                            color = IwmColors.TextMuted,
                        )
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        Text(
                            text = formatDop(net, 0),
                            fontSize = 13.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = if (net >= 0.0) IwmColors.SuccessInk else IwmColors.DangerInk,
                            style = TextStyle(fontFeatureSettings = "tnum"),
                        )
                        Text(
                            text = "+${formatDop(inflow, 0)} / -${formatDop(outflow, 0)}",
                            fontSize = 10.5.sp,
                            color = IwmColors.TextMuted,
                            style = TextStyle(fontFeatureSettings = "tnum"),
                        )
                    }
                }
            }
        }

        // Next active daily movements
        val activeDays = projection.days.filter { it.expectedInflow > 0.0 || it.expectedInvestorOutflow > 0.0 }.take(10)
        if (activeDays.isNotEmpty()) {
            PolymetCard(padding = 0.dp) {
                Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp)) {
                    Text(
                        text = "Próximos días con movimiento",
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = IwmColors.TextPrimary,
                    )
                }
                activeDays.forEach { day ->
                    HorizontalDivider(color = IwmColors.BorderSoft.copy(alpha = 0.7f))
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 9.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = formatShortDate(day.date),
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.Medium,
                            color = IwmColors.TextPrimary,
                        )
                        Text(
                            text = formatDop(day.net, 0),
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = if (day.net >= 0.0) IwmColors.SuccessInk else IwmColors.DangerInk,
                            style = TextStyle(fontFeatureSettings = "tnum"),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ProfitLossRow(
    label: String,
    amount: Double,
    amountColor: Color = IwmColors.TextPrimary,
    bold: Boolean = false,
) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(
            text = label,
            fontSize = if (bold) 13.sp else 12.5.sp,
            fontWeight = if (bold) FontWeight.SemiBold else FontWeight.Normal,
            color = if (bold) IwmColors.TextPrimary else IwmColors.TextSecondary,
            modifier = Modifier.weight(1f),
        )
        Spacer(Modifier.width(8.dp))
        MoneyText(
            amount = amount,
            fontSize = if (bold) 14.sp else 12.5.sp,
            color = amountColor,
            fontWeight = { if (bold) FontWeight.SemiBold else FontWeight.Medium },
        )
    }
}

@Composable
private fun MarketRatesCard(rates: DrMarketRates) {
    PolymetCard(padding = 16.dp) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "Tasas de mercado",
                    fontSize = 15.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = IwmColors.TextPrimary,
                )
                Text(
                    text = "Fuente: ${rates.sourceLabel.ifBlank { "BCRD" }}${if (rates.source == "fallback") " (respaldo)" else ""}",
                    fontSize = 11.5.sp,
                    color = IwmColors.TextMuted,
                )
            }
            StatusPill(
                text = rates.sourceLabel.ifBlank { "BCRD" },
                backgroundColor = IwmColors.InfoBg,
                textColor = IwmColors.InfoInk,
            )
        }
        Spacer(Modifier.height(10.dp))
        RateRow(label = "Dólar compra", value = "RD$ ${formatNumber(rates.usdBuy, 2)}")
        RateRow(label = "Dólar venta", value = "RD$ ${formatNumber(rates.usdSell, 2)}")
        HorizontalDivider(
            color = IwmColors.BorderSoft.copy(alpha = 0.7f),
            modifier = Modifier.padding(vertical = 6.dp),
        )
        RateRow(label = "TPM", value = formatPercent(rates.tpmAnnual))
        RateRow(label = "Tasa activa", value = formatPercent(rates.activeBankRateAnnual))
        RateRow(label = "Inflación anual", value = formatPercent(rates.inflationAnnual))
    }
}

@Composable
private fun RateRow(label: String, value: String) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = label,
            fontSize = 13.sp,
            fontWeight = FontWeight.Medium,
            color = IwmColors.TextSecondary,
            modifier = Modifier.weight(1f),
        )
        Spacer(Modifier.width(8.dp))
        Text(
            text = value,
            fontSize = 14.sp,
            fontWeight = FontWeight.ExtraBold,
            color = IwmColors.TextPrimary,
            maxLines = 1,
        )
    }
}

// ─── 9. SettingsPrinterScreen ────────────────────────────────────────────────

@Composable
fun SettingsPrinterScreen(
    api: IwmApiClient,
    onBack: () -> Unit,
    onLogout: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val currentUser by api.session.userFlow.collectAsState()
    val isCollector = (currentUser?.role ?: api.session.userRole)?.trim().equals("COLLECTOR", ignoreCase = true)
    val canManageUsers = remember(currentUser) { api.session.can("users.manage") }
    val canManageSettings = remember(currentUser) { api.session.can("settings.manage") }

    var settings by remember { mutableStateOf<SystemSettings?>(null) }
    var settingsLoading by remember { mutableStateOf(!isCollector) }
    var settingsError by remember { mutableStateOf<String?>(null) }

    // Editable company settings fields
    var companyNameInput by remember { mutableStateOf("") }
    var companyTaxIdInput by remember { mutableStateOf("") }
    var companyPhoneInput by remember { mutableStateOf("") }
    var companyEmailInput by remember { mutableStateOf("") }
    var companyAddressInput by remember { mutableStateOf("") }
    var graceDaysInput by remember { mutableStateOf("0") }
    var earlyPayoffDaysInput by remember { mutableStateOf("0") }
    var savingSettings by remember { mutableStateOf(false) }

    // Gemini API key & Card PIN vault
    var geminiKeyInput by remember { mutableStateOf("") }
    var savingGeminiKey by remember { mutableStateOf(false) }
    var currentVaultPinInput by remember { mutableStateOf("") }
    var newVaultPinInput by remember { mutableStateOf("") }
    var savingVaultPin by remember { mutableStateOf(false) }

    // Admin management dialogs
    var showRoleTemplatesDialog by remember { mutableStateOf(false) }
    var showUsersDialog by remember { mutableStateOf(false) }

    var hasBluetoothPermissions by remember {
        mutableStateOf(BluetoothPrinterManager.hasBluetoothPermissions(context))
    }
    var pairedDevices by remember { mutableStateOf<List<PairedPrinterDevice>>(emptyList()) }
    var devicesLoading by remember { mutableStateOf(false) }
    var devicesError by remember { mutableStateOf<String?>(null) }

    var selectedAddress by remember { mutableStateOf(api.session.printerAddress.orEmpty()) }
    var selectedName by remember { mutableStateOf(api.session.printerName.orEmpty()) }
    var widthChars by remember { mutableStateOf(api.session.printerWidthChars) }
    var printMode by remember { mutableStateOf(api.session.printMode) }
    var printing by remember { mutableStateOf(false) }

    // Office PC Remote Print Bridge state
    var bridgeStatus by remember { mutableStateOf<RemotePrintBridgeStatus?>(null) }
    var bridgeLoading by remember { mutableStateOf(false) }
    var bridgeError by remember { mutableStateOf<String?>(null) }
    var testingOfficePc by remember { mutableStateOf(false) }
    var officePcFeedback by remember { mutableStateOf<String?>(null) }
    var officePcFeedbackIsError by remember { mutableStateOf(false) }

    var bannerMessage by remember { mutableStateOf<String?>(null) }
    var bannerIsError by remember { mutableStateOf(false) }

    var apiUrlInput by remember { mutableStateOf(api.session.apiBaseUrl) }

    fun loadBridgeStatus() {
        bridgeLoading = true
        bridgeError = null
        scope.launch {
            runCatching { api.getPrintBridgeStatus() }
                .onSuccess {
                    bridgeStatus = it
                    bridgeLoading = false
                }
                .onFailure {
                    bridgeError = it.message ?: "No se pudo consultar el estado de la PC."
                    bridgeLoading = false
                }
        }
    }

    fun printOfficePcTest() {
        if (testingOfficePc) return
        testingOfficePc = true
        officePcFeedback = null
        scope.launch {
            try {
                val html = ReceiptHtmlBuilder.testTicket(deviceLabel = "Android")
                val result = api.sendToOfficePrinterAndConfirm(
                    title = "Prueba de impresión (Android)",
                    kind = "RECEIPT_THERMAL",
                    html = html,
                )
                officePcFeedback = result
                officePcFeedbackIsError = false
                Toast.makeText(context, result, Toast.LENGTH_LONG).show()
                loadBridgeStatus()
            } catch (failure: Exception) {
                val msg = failure.message ?: "No se pudo imprimir en la PC de oficina."
                officePcFeedback = msg
                officePcFeedbackIsError = true
                Toast.makeText(context, msg, Toast.LENGTH_LONG).show()
            } finally {
                testingOfficePc = false
            }
        }
    }

    fun showBanner(message: String, isError: Boolean) {
        bannerMessage = message
        bannerIsError = isError
    }

    fun loadSettings() {
        settingsLoading = true
        settingsError = null
        scope.launch {
            runCatching { api.getSettings() }
                .onSuccess {
                    settings = it
                    companyNameInput = it.companyName
                    companyTaxIdInput = it.companyTaxId.orEmpty()
                    companyPhoneInput = it.companyPhone.orEmpty()
                    companyEmailInput = it.companyEmail.orEmpty()
                    companyAddressInput = it.companyAddress.orEmpty()
                    graceDaysInput = it.graceDays.toString()
                    earlyPayoffDaysInput = it.earlyPayoffMinInterestDays.toString()
                    settingsLoading = false
                }
                .onFailure {
                    settingsError = it.message ?: "No se pudo cargar la configuración de la empresa."
                    settingsLoading = false
                }
        }
    }

    fun loadPairedDevices() {
        val granted = BluetoothPrinterManager.hasBluetoothPermissions(context)
        hasBluetoothPermissions = granted
        if (!granted) {
            pairedDevices = emptyList()
            devicesError = "Concede los permisos de Bluetooth para listar las impresoras vinculadas."
            devicesLoading = false
            return
        }
        devicesLoading = true
        devicesError = null
        BluetoothPrinterManager.getPairedDevices(context)
            .onSuccess { devices ->
                pairedDevices = devices
                devicesLoading = false
            }
            .onFailure { failure ->
                pairedDevices = emptyList()
                devicesError = failure.message ?: "No se pudieron cargar las impresoras Bluetooth."
                devicesLoading = false
            }
    }

    val permissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestMultiplePermissions(),
    ) {
        val granted = BluetoothPrinterManager.hasBluetoothPermissions(context)
        hasBluetoothPermissions = granted
        if (granted) {
            devicesError = null
            loadPairedDevices()
        } else {
            pairedDevices = emptyList()
            devicesError = "Se necesita permiso de Bluetooth para buscar e imprimir."
            devicesLoading = false
        }
    }

    fun requestBluetoothPermissions() {
        val required = BluetoothPrinterManager.requiredPermissions()
        if (required.isEmpty()) {
            hasBluetoothPermissions = true
            loadPairedDevices()
        } else {
            permissionLauncher.launch(required)
        }
    }

    fun savePrinterSelection(announce: Boolean) {
        val address = selectedAddress.trim()
        if (address.isBlank()) {
            showBanner("Selecciona una impresora Bluetooth vinculada.", isError = true)
            if (announce) {
                Toast.makeText(context, "Selecciona una impresora Bluetooth", Toast.LENGTH_SHORT).show()
            }
            return
        }
        val name = selectedName.trim().ifBlank {
            pairedDevices.firstOrNull { it.address.equals(address, ignoreCase = true) }?.name.orEmpty()
        }
        selectedName = name
        api.session.savePrinter(address, name.ifBlank { null }, widthChars)
        if (announce) {
            val widthLabel = if (widthChars == 48) "80 mm" else "58 mm"
            showBanner("Impresora guardada: ${name.ifBlank { address }} · $widthLabel", isError = false)
            Toast.makeText(context, "Configuración guardada", Toast.LENGTH_SHORT).show()
        }
    }

    fun printTestReceipt() {
        val address = selectedAddress.trim()
        if (address.isBlank()) {
            showBanner("Selecciona una impresora Bluetooth antes de imprimir.", isError = true)
            Toast.makeText(context, "Selecciona una impresora Bluetooth", Toast.LENGTH_SHORT).show()
            return
        }
        if (printing) return
        savePrinterSelection(announce = false)
        val printerName = selectedName.trim().ifBlank { "Bluetooth" }
        val companyName = settings?.companyName?.trim().orEmpty().ifBlank { "Inversiones Willians Marte" }
        printing = true
        bannerMessage = null
        scope.launch {
            val payload = EscPosReceiptFormatter.formatTestReceiptEscPos(
                companyName = companyName,
                printerName = printerName,
                widthChars = widthChars,
            )
            BluetoothPrinterManager.printBytes(context, address, payload)
                .onSuccess {
                    printing = false
                    showBanner("Prueba enviada a $printerName.", isError = false)
                    Toast.makeText(context, "Prueba enviada a la impresora", Toast.LENGTH_SHORT).show()
                }
                .onFailure { failure ->
                    printing = false
                    val message = failure.message ?: "No se pudo imprimir la prueba."
                    showBanner(message, isError = true)
                    Toast.makeText(context, message, Toast.LENGTH_LONG).show()
                }
        }
    }

    fun saveApiUrl() {
        val normalized = apiUrlInput.trim().trimEnd('/')
        if (!normalized.startsWith("http://", ignoreCase = true) &&
            !normalized.startsWith("https://", ignoreCase = true)
        ) {
            showBanner("La URL del servidor debe iniciar con http:// o https://", isError = true)
            return
        }
        api.session.apiBaseUrl = normalized
        apiUrlInput = api.session.apiBaseUrl
        showBanner("Servidor API actualizado.", isError = false)
        loadSettings()
    }

    fun resetApiUrl() {
        api.session.apiBaseUrl = BuildConfig.DEFAULT_API_BASE_URL
        apiUrlInput = api.session.apiBaseUrl
        showBanner("Servidor restaurado a producción.", isError = false)
        loadSettings()
    }

    LaunchedEffect(Unit) {
        if (!isCollector) {
            loadSettings()
        }
        loadBridgeStatus()
        if (BluetoothPrinterManager.hasBluetoothPermissions(context)) {
            hasBluetoothPermissions = true
            loadPairedDevices()
        } else {
            requestBluetoothPermissions()
        }
    }

    val needsBluetoothPermission = BluetoothPrinterManager.requiredPermissions().isNotEmpty() &&
        !hasBluetoothPermissions

    Column(modifier = Modifier.fillMaxSize().background(IwmColors.Canvas)) {
        PolymetTopBar(
            title = if (isCollector) "Impresora" else "Impresora y Configuración",
            subtitle = if (isCollector) "PC de oficina o Bluetooth térmica" else "Impresión, empresa y servidor",
            onBack = onBack,
            actions = {
                RefreshIconButton {
                    if (!isCollector) {
                        loadSettings()
                        apiUrlInput = api.session.apiBaseUrl
                    }
                    loadBridgeStatus()
                    if (BluetoothPrinterManager.hasBluetoothPermissions(context)) {
                        loadPairedDevices()
                    } else {
                        requestBluetoothPermissions()
                    }
                }
            },
        )
        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth().imePadding(),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            if (!bannerMessage.isNullOrBlank()) {
                item { StatusBanner(bannerMessage!!, isError = bannerIsError) }
            }

            item {
                PolymetCard(padding = 16.dp) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconMedallion(
                            icon = Icons.Rounded.Computer,
                            backgroundColor = IwmColors.PrimarySoft,
                            iconTint = IwmColors.BrandInk,
                            size = 40.dp,
                            iconSize = 19.dp,
                        )
                        Spacer(Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Modo de impresión",
                                fontSize = 15.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = IwmColors.TextPrimary,
                            )
                            Text(
                                text = "Elige cómo enviar recibos y cuadres",
                                fontSize = 11.5.sp,
                                color = IwmColors.TextMuted,
                            )
                        }
                    }
                    Spacer(Modifier.height(12.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        FilterPillChip(
                            label = "PC de oficina",
                            selected = printMode == SessionManager.PRINT_MODE_OFFICE_PC,
                            onClick = {
                                printMode = SessionManager.PRINT_MODE_OFFICE_PC
                                api.session.setPrintMode(SessionManager.PRINT_MODE_OFFICE_PC)
                                loadBridgeStatus()
                            },
                        )
                        FilterPillChip(
                            label = "Bluetooth térmica",
                            selected = printMode == SessionManager.PRINT_MODE_BLUETOOTH,
                            onClick = {
                                printMode = SessionManager.PRINT_MODE_BLUETOOTH
                                api.session.setPrintMode(SessionManager.PRINT_MODE_BLUETOOTH)
                            },
                        )
                    }

                    Spacer(Modifier.height(12.dp))
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = IwmColors.SurfaceSubtle,
                        border = BorderStroke(1.dp, IwmColors.BorderSoft),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(modifier = Modifier.padding(14.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                val isOnline = bridgeStatus?.online == true
                                StatusPill(
                                    text = when {
                                        bridgeLoading && bridgeStatus == null -> "Consultando…"
                                        isOnline -> "En línea"
                                        else -> "Desconectada"
                                    },
                                    backgroundColor = when {
                                        isOnline -> IwmColors.SuccessBg
                                        else -> IwmColors.WarningBg
                                    },
                                    textColor = when {
                                        isOnline -> IwmColors.SuccessInk
                                        else -> IwmColors.WarningInk
                                    },
                                )
                                Spacer(Modifier.weight(1f))
                                IconButton(
                                    onClick = ::loadBridgeStatus,
                                    enabled = !bridgeLoading,
                                    modifier = Modifier.size(34.dp),
                                ) {
                                    if (bridgeLoading) {
                                        CircularProgressIndicator(
                                            modifier = Modifier.size(16.dp),
                                            strokeWidth = 2.dp,
                                            color = IwmColors.ActionPrimary,
                                        )
                                    } else {
                                        Icon(
                                            imageVector = Icons.Rounded.Refresh,
                                            contentDescription = "Actualizar estado PC",
                                            tint = IwmColors.TextSecondary,
                                            modifier = Modifier.size(18.dp),
                                        )
                                    }
                                }
                            }
                            Spacer(Modifier.height(8.dp))
                            val activeBridge = bridgeStatus?.activeBridge
                            when {
                                !bridgeError.isNullOrBlank() -> {
                                    Text(
                                        text = bridgeError!!,
                                        fontSize = 12.sp,
                                        color = IwmColors.DangerInk,
                                        fontWeight = FontWeight.Medium,
                                    )
                                }
                                bridgeStatus?.online == true && activeBridge != null -> {
                                    Text(
                                        text = activeBridge.name.ifBlank { "PC de oficina" },
                                        fontSize = 13.5.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = IwmColors.TextPrimary,
                                    )
                                    val printerLabel = activeBridge.receiptPrinter
                                        ?.takeIf { it.isNotBlank() }
                                        ?: activeBridge.documentPrinter?.takeIf { it.isNotBlank() }
                                        ?: "Impresora predeterminada"
                                    Text(
                                        text = "Impresora: $printerLabel",
                                        fontSize = 12.sp,
                                        color = IwmColors.TextSecondary,
                                    )
                                }
                                else -> {
                                    Text(
                                        text = "Abre la app en la computadora de la oficina.",
                                        fontSize = 12.5.sp,
                                        color = IwmColors.TextSecondary,
                                        fontWeight = FontWeight.Medium,
                                    )
                                }
                            }
                        }
                    }

                    if (!officePcFeedback.isNullOrBlank()) {
                        Spacer(Modifier.height(10.dp))
                        StatusBanner(officePcFeedback!!, isError = officePcFeedbackIsError)
                    }

                    Spacer(Modifier.height(12.dp))
                    PolymetPrimaryButton(
                        text = "Imprimir prueba en PC",
                        icon = Icons.Rounded.Print,
                        loading = testingOfficePc,
                        enabled = !testingOfficePc,
                        onClick = ::printOfficePcTest,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }

            item {
                PolymetCard(padding = 16.dp) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconMedallion(
                            icon = Icons.Rounded.Bluetooth,
                            backgroundColor = IwmColors.PrimarySoft,
                            iconTint = IwmColors.BrandInk,
                            size = 40.dp,
                            iconSize = 19.dp,
                        )
                        Spacer(Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Impresora térmica Bluetooth",
                                fontSize = 15.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = IwmColors.TextPrimary,
                            )
                            Text(
                                text = "ESC/POS · 58 mm o 80 mm",
                                fontSize = 11.5.sp,
                                color = IwmColors.TextMuted,
                            )
                        }
                    }
                    Spacer(Modifier.height(12.dp))
                    StatusPill(
                        text = if (needsBluetoothPermission) "Permiso Bluetooth pendiente" else "Bluetooth autorizado",
                        backgroundColor = if (needsBluetoothPermission) IwmColors.WarningBg else IwmColors.SuccessBg,
                        textColor = if (needsBluetoothPermission) IwmColors.WarningInk else IwmColors.SuccessInk,
                    )
                    if (needsBluetoothPermission) {
                        Spacer(Modifier.height(8.dp))
                        PolymetSecondaryButton(
                            text = "Permitir acceso Bluetooth",
                            icon = Icons.Rounded.Bluetooth,
                            onClick = ::requestBluetoothPermissions,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    Spacer(Modifier.height(12.dp))
                    PolymetSecondaryButton(
                        text = if (devicesLoading) "Buscando impresoras..." else "Buscar impresoras",
                        icon = Icons.Rounded.Refresh,
                        enabled = !devicesLoading,
                        onClick = {
                            if (BluetoothPrinterManager.hasBluetoothPermissions(context)) {
                                loadPairedDevices()
                            } else {
                                requestBluetoothPermissions()
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                    )

                    if (!devicesError.isNullOrBlank()) {
                        Spacer(Modifier.height(10.dp))
                        Surface(
                            color = IwmColors.DangerBg,
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = devicesError!!,
                                color = IwmColors.DangerInk,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                            )
                        }
                    } else if (!devicesLoading && pairedDevices.isEmpty()) {
                        Spacer(Modifier.height(10.dp))
                        Text(
                            text = "No hay impresoras Bluetooth vinculadas. Vincúlala desde Ajustes de Android y vuelve a buscar.",
                            fontSize = 12.sp,
                            color = IwmColors.TextMuted,
                        )
                    } else if (pairedDevices.isNotEmpty()) {
                        Spacer(Modifier.height(10.dp))
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            pairedDevices.forEach { device ->
                                val selected = device.address.equals(selectedAddress, ignoreCase = true)
                                Surface(
                                    shape = RoundedCornerShape(16.dp),
                                    color = if (selected) IwmColors.PrimarySoft else IwmColors.SurfaceSubtle,
                                    border = BorderStroke(
                                        1.dp,
                                        if (selected) IwmColors.ActionPrimary else IwmColors.BorderSoft,
                                    ),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(16.dp))
                                        .clickable {
                                            selectedAddress = device.address
                                            selectedName = device.name
                                            bannerMessage = null
                                        },
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        IconMedallion(
                                            icon = Icons.Rounded.Print,
                                            backgroundColor = if (selected) IwmColors.ActionPrimary else IwmColors.Card,
                                            iconTint = if (selected) Color.White else IwmColors.TextSecondary,
                                            size = 36.dp,
                                            iconSize = 17.dp,
                                        )
                                        Spacer(Modifier.width(10.dp))
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(
                                                text = device.name,
                                                fontSize = 13.5.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = IwmColors.TextPrimary,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                            Text(
                                                text = device.address,
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.Medium,
                                                color = IwmColors.TextMuted,
                                            )
                                        }
                                        if (selected) {
                                            Icon(
                                                imageVector = Icons.Rounded.Check,
                                                contentDescription = "Seleccionada",
                                                tint = IwmColors.BrandInk,
                                                modifier = Modifier.size(20.dp),
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }

                    if (selectedAddress.isNotBlank()) {
                        Spacer(Modifier.height(10.dp))
                        Text(
                            text = "Seleccionada: ${selectedName.ifBlank { selectedAddress }} (${selectedAddress})",
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = IwmColors.TextSecondary,
                        )
                    }

                    Spacer(Modifier.height(14.dp))
                    Text(
                        text = "Ancho de papel",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        color = IwmColors.TextSecondary,
                    )
                    Spacer(Modifier.height(6.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterPillChip(
                            label = "58 mm · 32 cols",
                            selected = widthChars == 32,
                            onClick = { widthChars = 32 },
                        )
                        FilterPillChip(
                            label = "80 mm · 48 cols",
                            selected = widthChars == 48,
                            onClick = { widthChars = 48 },
                        )
                    }

                    Spacer(Modifier.height(14.dp))
                    PolymetSecondaryButton(
                        text = "Guardar impresora",
                        icon = Icons.Rounded.Check,
                        onClick = { savePrinterSelection(announce = true) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(8.dp))
                    PolymetPrimaryButton(
                        text = "Imprimir prueba",
                        icon = Icons.Rounded.Print,
                        loading = printing,
                        enabled = !printing,
                        onClick = ::printTestReceipt,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }

            if (canManageUsers) {
                item {
                    PolymetCard(padding = 16.dp) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            IconMedallion(
                                icon = Icons.Rounded.Security,
                                backgroundColor = IwmColors.VioletBg,
                                iconTint = IwmColors.VioletInk,
                                size = 40.dp,
                                iconSize = 19.dp,
                            )
                            Spacer(Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "Equipo, Roles y Permisos",
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.ExtraBold,
                                    color = IwmColors.TextPrimary,
                                )
                                Text(
                                    text = "Administra plantillas de rol y accesos",
                                    fontSize = 11.5.sp,
                                    color = IwmColors.TextMuted,
                                )
                            }
                        }
                        Spacer(Modifier.height(12.dp))
                        PolymetPrimaryButton(
                            text = "Roles y permisos",
                            icon = Icons.Rounded.Security,
                            onClick = { showRoleTemplatesDialog = true },
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(Modifier.height(8.dp))
                        PolymetSecondaryButton(
                            text = "Usuarios y equipo",
                            icon = Icons.Rounded.Group,
                            onClick = { showUsersDialog = true },
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }

            if (!isCollector) {
                item {
                    PolymetCard(padding = 16.dp) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            IconMedallion(
                                icon = Icons.Rounded.Settings,
                                backgroundColor = IwmColors.PrimarySoft,
                                iconTint = IwmColors.BrandInk,
                                size = 40.dp,
                                iconSize = 19.dp,
                            )
                            Spacer(Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "Empresa y Reglas",
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.ExtraBold,
                                    color = IwmColors.TextPrimary,
                                )
                                Text(
                                    text = if (canManageSettings) "Editable por administrador" else "Solo lectura",
                                    fontSize = 11.5.sp,
                                    color = IwmColors.TextMuted,
                                )
                            }
                        }
                        Spacer(Modifier.height(10.dp))
                        when {
                            settingsLoading && settings == null -> Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.padding(vertical = 6.dp),
                            ) {
                                CircularProgressIndicator(
                                    color = IwmColors.ActionPrimary,
                                    strokeWidth = 2.dp,
                                    modifier = Modifier.size(16.dp),
                                )
                                Spacer(Modifier.width(8.dp))
                                Text(
                                    text = "Cargando configuración...",
                                    fontSize = 12.5.sp,
                                    color = IwmColors.TextMuted,
                                )
                            }
                            settingsError != null && settings == null -> {
                                Text(
                                    text = settingsError!!,
                                    fontSize = 12.5.sp,
                                    color = IwmColors.DangerInk,
                                )
                                Spacer(Modifier.height(10.dp))
                                PolymetSecondaryButton(
                                    text = "Reintentar",
                                    icon = Icons.Rounded.Refresh,
                                    onClick = ::loadSettings,
                                )
                            }
                            settings != null && canManageSettings -> {
                                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    OutlinedTextField(
                                        value = companyNameInput,
                                        onValueChange = { companyNameInput = it },
                                        label = { Text("Nombre de la empresa") },
                                        singleLine = true,
                                        shape = RoundedCornerShape(14.dp),
                                        colors = iwmOutlinedTextFieldColors(),
                                        modifier = Modifier.fillMaxWidth(),
                                    )
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        OutlinedTextField(
                                            value = companyTaxIdInput,
                                            onValueChange = { companyTaxIdInput = it },
                                            label = { Text("RNC") },
                                            singleLine = true,
                                            shape = RoundedCornerShape(14.dp),
                                            colors = iwmOutlinedTextFieldColors(),
                                            modifier = Modifier.weight(1f),
                                        )
                                        OutlinedTextField(
                                            value = companyPhoneInput,
                                            onValueChange = { companyPhoneInput = it },
                                            label = { Text("Teléfono") },
                                            singleLine = true,
                                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                                            shape = RoundedCornerShape(14.dp),
                                            colors = iwmOutlinedTextFieldColors(),
                                            modifier = Modifier.weight(1f),
                                        )
                                    }
                                    OutlinedTextField(
                                        value = companyEmailInput,
                                        onValueChange = { companyEmailInput = it },
                                        label = { Text("Correo electrónico") },
                                        singleLine = true,
                                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                                        shape = RoundedCornerShape(14.dp),
                                        colors = iwmOutlinedTextFieldColors(),
                                        modifier = Modifier.fillMaxWidth(),
                                    )
                                    OutlinedTextField(
                                        value = companyAddressInput,
                                        onValueChange = { companyAddressInput = it },
                                        label = { Text("Dirección") },
                                        singleLine = true,
                                        shape = RoundedCornerShape(14.dp),
                                        colors = iwmOutlinedTextFieldColors(),
                                        modifier = Modifier.fillMaxWidth(),
                                    )
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        OutlinedTextField(
                                            value = graceDaysInput,
                                            onValueChange = { graceDaysInput = it.filter(Char::isDigit) },
                                            label = { Text("Días de gracia") },
                                            singleLine = true,
                                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                            shape = RoundedCornerShape(14.dp),
                                            colors = iwmOutlinedTextFieldColors(),
                                            modifier = Modifier.weight(1f),
                                        )
                                        OutlinedTextField(
                                            value = earlyPayoffDaysInput,
                                            onValueChange = { earlyPayoffDaysInput = it.filter(Char::isDigit) },
                                            label = { Text("Días mín. interés") },
                                            singleLine = true,
                                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                            shape = RoundedCornerShape(14.dp),
                                            colors = iwmOutlinedTextFieldColors(),
                                            modifier = Modifier.weight(1f),
                                        )
                                    }
                                    Spacer(Modifier.height(4.dp))
                                    PolymetPrimaryButton(
                                        text = "Guardar empresa y reglas",
                                        loading = savingSettings,
                                        onClick = {
                                            if (savingSettings) return@PolymetPrimaryButton
                                            savingSettings = true
                                            scope.launch {
                                                runCatching {
                                                    api.updateSettings(
                                                        UpdateSettingsRequest(
                                                            companyName = companyNameInput.trim().ifBlank { null },
                                                            companyTaxId = companyTaxIdInput.trim().ifBlank { null },
                                                            companyEmail = companyEmailInput.trim().ifBlank { null },
                                                            companyPhone = companyPhoneInput.trim().ifBlank { null },
                                                            companyAddress = companyAddressInput.trim().ifBlank { null },
                                                            graceDays = graceDaysInput.toIntOrNull() ?: 0,
                                                            earlyPayoffMinInterestDays = earlyPayoffDaysInput.toIntOrNull() ?: 0,
                                                        ),
                                                    )
                                                }.onSuccess { updated ->
                                                    settings = updated
                                                    showBanner("Empresa y reglas guardadas.", isError = false)
                                                    Toast.makeText(context, "Configuración guardada", Toast.LENGTH_SHORT).show()
                                                }.onFailure { err ->
                                                    showBanner(err.message ?: "No se pudieron guardar los ajustes.", isError = true)
                                                }
                                                savingSettings = false
                                            }
                                        },
                                        modifier = Modifier.fillMaxWidth(),
                                    )
                                }
                            }
                            settings != null -> {
                                val current = settings!!
                                CompanyInfoRow("Empresa", current.companyName.ifBlank { "—" })
                                CompanyInfoRow(
                                    "RNC / Identificación",
                                    current.companyTaxId?.takeIf { it.isNotBlank() } ?: "No registrado",
                                )
                                CompanyInfoRow(
                                    "Teléfono",
                                    current.companyPhone?.takeIf { it.isNotBlank() } ?: "No registrado",
                                )
                                CompanyInfoRow(
                                    "Dirección",
                                    current.companyAddress?.takeIf { it.isNotBlank() } ?: "No registrada",
                                )
                                CompanyInfoRow("Días de gracia", "${current.graceDays}")
                                CompanyInfoRow("Días mín. interés anticipado", "${current.earlyPayoffMinInterestDays}")
                            }
                            else -> Text(
                                text = "Sin información disponible.",
                                fontSize = 12.5.sp,
                                color = IwmColors.TextMuted,
                            )
                        }
                    }
                }

                if (canManageSettings) {
                    item {
                        PolymetCard(padding = 16.dp) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                IconMedallion(
                                    icon = Icons.Rounded.Key,
                                    backgroundColor = IwmColors.InfoBg,
                                    iconTint = IwmColors.InfoInk,
                                    size = 40.dp,
                                    iconSize = 19.dp,
                                )
                                Spacer(Modifier.width(12.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = "Clave API de Gemini",
                                        fontSize = 15.sp,
                                        fontWeight = FontWeight.ExtraBold,
                                        color = IwmColors.TextPrimary,
                                    )
                                    Text(
                                        text = if (settings?.hasGeminiApiKey == true) "Configurada en el servidor" else "No configurada",
                                        fontSize = 11.5.sp,
                                        color = if (settings?.hasGeminiApiKey == true) IwmColors.SuccessInk else IwmColors.TextMuted,
                                    )
                                }
                            }
                            Spacer(Modifier.height(10.dp))
                            OutlinedTextField(
                                value = geminiKeyInput,
                                onValueChange = { geminiKeyInput = it },
                                label = { Text("Nueva clave API de Gemini") },
                                singleLine = true,
                                visualTransformation = PasswordVisualTransformation(),
                                shape = RoundedCornerShape(14.dp),
                                colors = iwmOutlinedTextFieldColors(),
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Spacer(Modifier.height(10.dp))
                            PolymetPrimaryButton(
                                text = "Guardar clave Gemini",
                                loading = savingGeminiKey,
                                onClick = {
                                    val key = geminiKeyInput.trim()
                                    if (key.isBlank()) {
                                        showBanner("Ingresa una clave API de Gemini válida.", isError = true)
                                        return@PolymetPrimaryButton
                                    }
                                    savingGeminiKey = true
                                    scope.launch {
                                        runCatching { api.updateGeminiApiKey(key) }
                                            .onSuccess { hasKey ->
                                                geminiKeyInput = ""
                                                settings = settings?.copy(hasGeminiApiKey = hasKey)
                                                showBanner("Clave API de Gemini actualizada.", isError = false)
                                            }
                                            .onFailure { err ->
                                                showBanner(err.message ?: "No se pudo actualizar la clave API.", isError = true)
                                            }
                                        savingGeminiKey = false
                                    }
                                },
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }

                    item {
                        PolymetCard(padding = 16.dp) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                IconMedallion(
                                    icon = Icons.Rounded.Lock,
                                    backgroundColor = IwmColors.WarningBg,
                                    iconTint = IwmColors.WarningInk,
                                    size = 40.dp,
                                    iconSize = 19.dp,
                                )
                                Spacer(Modifier.width(12.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = "PIN de Bóveda de Tarjetas",
                                        fontSize = 15.sp,
                                        fontWeight = FontWeight.ExtraBold,
                                        color = IwmColors.TextPrimary,
                                    )
                                    Text(
                                        text = if (settings?.hasCardPinVault == true || settings?.hasCardPinVaultCode == true) {
                                            "PIN maestro configurado"
                                        } else {
                                            "Sin PIN maestro configurado"
                                        },
                                        fontSize = 11.5.sp,
                                        color = IwmColors.TextMuted,
                                    )
                                }
                            }
                            Spacer(Modifier.height(10.dp))
                            OutlinedTextField(
                                value = currentVaultPinInput,
                                onValueChange = { currentVaultPinInput = it.filter(Char::isDigit) },
                                label = { Text("PIN actual (si ya existe)") },
                                singleLine = true,
                                visualTransformation = PasswordVisualTransformation(),
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                shape = RoundedCornerShape(14.dp),
                                colors = iwmOutlinedTextFieldColors(),
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Spacer(Modifier.height(8.dp))
                            OutlinedTextField(
                                value = newVaultPinInput,
                                onValueChange = { newVaultPinInput = it.filter(Char::isDigit) },
                                label = { Text("Nuevo PIN maestro") },
                                singleLine = true,
                                visualTransformation = PasswordVisualTransformation(),
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                shape = RoundedCornerShape(14.dp),
                                colors = iwmOutlinedTextFieldColors(),
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Spacer(Modifier.height(10.dp))
                            PolymetPrimaryButton(
                                text = "Actualizar PIN de bóveda",
                                loading = savingVaultPin,
                                onClick = {
                                    if (newVaultPinInput.length < 4) {
                                        showBanner("El nuevo PIN debe tener al menos 4 dígitos.", isError = true)
                                        return@PolymetPrimaryButton
                                    }
                                    savingVaultPin = true
                                    scope.launch {
                                        runCatching {
                                            api.updateCardPinVault(
                                                currentPin = currentVaultPinInput.ifBlank { null },
                                                newPin = newVaultPinInput,
                                            )
                                        }.onSuccess {
                                            currentVaultPinInput = ""
                                            newVaultPinInput = ""
                                            settings = settings?.copy(hasCardPinVault = true, hasCardPinVaultCode = true)
                                            showBanner("PIN de bóveda actualizado.", isError = false)
                                        }.onFailure { err ->
                                            showBanner(err.message ?: "No se pudo actualizar el PIN.", isError = true)
                                        }
                                        savingVaultPin = false
                                    }
                                },
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }
                }

                item {
                    PolymetCard(padding = 16.dp) {
                        Text(
                            text = "Servidor API",
                            fontSize = 15.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = IwmColors.TextPrimary,
                        )
                        Spacer(Modifier.height(4.dp))
                        Text(
                            text = "URL base utilizada por la aplicación nativa.",
                            fontSize = 12.sp,
                            color = IwmColors.TextMuted,
                        )
                        Spacer(Modifier.height(12.dp))
                        OutlinedTextField(
                            value = apiUrlInput,
                            onValueChange = { apiUrlInput = it },
                            label = { Text("URL del servidor") },
                            singleLine = true,
                            shape = RoundedCornerShape(14.dp),
                            colors = iwmOutlinedTextFieldColors(),
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(Modifier.height(10.dp))
                        PolymetPrimaryButton(
                            text = "Guardar URL",
                            onClick = ::saveApiUrl,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(Modifier.height(8.dp))
                        PolymetSecondaryButton(
                            text = "Restaurar producción",
                            icon = Icons.Rounded.Refresh,
                            onClick = ::resetApiUrl,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }

            item {
                PolymetSecondaryButton(
                    text = "Cerrar sesión",
                    icon = Icons.AutoMirrored.Rounded.Logout,
                    onClick = onLogout,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            item { Spacer(Modifier.height(8.dp)) }
        }
    }

    if (showRoleTemplatesDialog && canManageUsers) {
        RoleTemplatesDialog(
            api = api,
            onDismiss = { showRoleTemplatesDialog = false },
            onSaved = {
                showBanner("Plantilla de rol actualizada.", isError = false)
            },
        )
    }

    if (showUsersDialog && canManageUsers) {
        UsersManagementDialog(
            api = api,
            onDismiss = { showUsersDialog = false },
        )
    }
}

private val managedRoleOptions = listOf(
    "SECRETARIA" to "Secretaria",
    "SECRETARIO" to "Secretario",
    "COLLECTOR" to "Cobrador",
)

private val roleApplyModeOptions = listOf(
    "future_and_unmodified" to "Nuevos y sin personalizar",
    "reset_all_role_users" to "Aplicar a todos los del rol",
)

@Composable
private fun RoleTemplatesDialog(
    api: IwmApiClient,
    onDismiss: () -> Unit,
    onSaved: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var selectedRole by remember { mutableStateOf("SECRETARIA") }
    var applyMode by remember { mutableStateOf("future_and_unmodified") }
    var loading by remember { mutableStateOf(true) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var response by remember { mutableStateOf<RoleTemplatesResponse?>(null) }
    val draftPerms = remember { mutableStateMapOf<String, Boolean>() }

    fun syncDraft(role: String, data: RoleTemplatesResponse?) {
        draftPerms.clear()
        val base = IwmPermissions.defaultForRole(role)
        val fromTemplate = data?.templates?.get(role) ?: data?.defaults?.get(role) ?: emptyMap()
        IwmPermissions.allKeys.forEach { key ->
            draftPerms[key] = fromTemplate[key] ?: base[key] ?: false
        }
    }

    LaunchedEffect(Unit) {
        loading = true
        error = null
        runCatching { api.getRoleTemplates() }
            .onSuccess {
                response = it
                syncDraft(selectedRole, it)
                loading = false
            }
            .onFailure {
                error = it.message ?: "No se pudieron cargar las plantillas de rol."
                syncDraft(selectedRole, null)
                loading = false
            }
    }

    Dialog(
        onDismissRequest = { if (!saving) onDismiss() },
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 20.dp)
                .heightIn(max = 780.dp),
            shape = RoundedCornerShape(26.dp),
            color = IwmColors.Card,
            shadowElevation = 8.dp,
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = 20.dp, end = 10.dp, top = 16.dp, bottom = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Roles y Permisos",
                            fontSize = 18.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = IwmColors.TextPrimary,
                        )
                        Text(
                            text = "Configura permisos base por rol",
                            fontSize = 12.sp,
                            color = IwmColors.TextMuted,
                        )
                    }
                    IconButton(onClick = { if (!saving) onDismiss() }) {
                        Icon(Icons.Rounded.Close, contentDescription = "Cerrar", tint = IwmColors.TextSecondary)
                    }
                }
                HorizontalDivider(color = IwmColors.BorderSoft)

                Column(
                    modifier = Modifier
                        .weight(1f, fill = false)
                        .verticalScroll(rememberScrollState())
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    if (!error.isNullOrBlank()) {
                        StatusBanner(error!!, isError = true)
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        managedRoleOptions.forEach { (roleCode, label) ->
                            FilterPillChip(
                                label = label,
                                selected = selectedRole == roleCode,
                                onClick = {
                                    selectedRole = roleCode
                                    syncDraft(roleCode, response)
                                },
                            )
                        }
                    }

                    Text(
                        text = "Modo de aplicación",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        color = IwmColors.TextSecondary,
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        roleApplyModeOptions.forEach { (code, label) ->
                            FilterPillChip(
                                label = label,
                                selected = applyMode == code,
                                onClick = { applyMode = code },
                            )
                        }
                    }

                    if (loading) {
                        Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
                            CircularProgressIndicator(color = IwmColors.ActionPrimary)
                        }
                    } else {
                        IwmPermissions.modules.forEach { module ->
                            Surface(
                                shape = RoundedCornerShape(16.dp),
                                color = IwmColors.SurfaceSubtle,
                                border = BorderStroke(1.dp, IwmColors.BorderSoft),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(modifier = Modifier.padding(12.dp)) {
                                    Text(
                                        text = module.label,
                                        fontSize = 13.5.sp,
                                        fontWeight = FontWeight.ExtraBold,
                                        color = IwmColors.BrandInk,
                                    )
                                    Spacer(Modifier.height(6.dp))
                                    module.permissions.forEachIndexed { idx, perm ->
                                        if (idx > 0) HorizontalDivider(color = IwmColors.BorderSoft.copy(alpha = 0.6f))
                                        Row(
                                            modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Column(modifier = Modifier.weight(1f)) {
                                                Text(
                                                    text = perm.label,
                                                    fontSize = 12.5.sp,
                                                    fontWeight = FontWeight.Bold,
                                                    color = IwmColors.TextPrimary,
                                                )
                                                Text(
                                                    text = perm.description,
                                                    fontSize = 11.sp,
                                                    color = IwmColors.TextMuted,
                                                )
                                            }
                                            Spacer(Modifier.width(8.dp))
                                            Switch(
                                                checked = draftPerms[perm.key] == true,
                                                onCheckedChange = { draftPerms[perm.key] = it },
                                                colors = SwitchDefaults.colors(
                                                    checkedThumbColor = Color.White,
                                                    checkedTrackColor = IwmColors.ActionPrimary,
                                                ),
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                HorizontalDivider(color = IwmColors.BorderSoft)
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    PolymetSecondaryButton(
                        text = "Cerrar",
                        enabled = !saving,
                        onClick = onDismiss,
                        modifier = Modifier.weight(1f),
                    )
                    PolymetPrimaryButton(
                        text = "Guardar rol",
                        loading = saving,
                        onClick = {
                            if (saving) return@PolymetPrimaryButton
                            saving = true
                            error = null
                            scope.launch {
                                runCatching {
                                    api.updateRoleTemplate(
                                        role = selectedRole,
                                        permissions = draftPerms.toMap(),
                                        applyMode = applyMode,
                                    )
                                }.onSuccess { updated ->
                                    response = updated
                                    Toast.makeText(context, "Permisos del rol guardados.", Toast.LENGTH_SHORT).show()
                                    onSaved()
                                }.onFailure { err ->
                                    error = err.message ?: "No se pudieron guardar los permisos del rol."
                                }
                                saving = false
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
private fun UsersManagementDialog(
    api: IwmApiClient,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var users by remember { mutableStateOf<List<ManagedUserItem>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var showCreateUser by remember { mutableStateOf(false) }
    var userToEdit by remember { mutableStateOf<ManagedUserItem?>(null) }

    fun loadUsers() {
        loading = true
        error = null
        scope.launch {
            runCatching { api.getUsers() }
                .onSuccess {
                    users = it
                    loading = false
                }
                .onFailure {
                    error = it.message ?: "No se pudieron cargar los usuarios."
                    loading = false
                }
        }
    }

    LaunchedEffect(Unit) { loadUsers() }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 20.dp)
                .heightIn(max = 780.dp),
            shape = RoundedCornerShape(26.dp),
            color = IwmColors.Card,
            shadowElevation = 8.dp,
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = 20.dp, end = 10.dp, top = 16.dp, bottom = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Usuarios y equipo",
                            fontSize = 18.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = IwmColors.TextPrimary,
                        )
                        Text(
                            text = "${users.size} usuarios registrados",
                            fontSize = 12.sp,
                            color = IwmColors.TextMuted,
                        )
                    }
                    PolymetPrimaryButton(
                        text = "Nuevo",
                        icon = Icons.Rounded.Add,
                        onClick = { showCreateUser = true },
                        height = 38.dp,
                    )
                    IconButton(onClick = onDismiss) {
                        Icon(Icons.Rounded.Close, contentDescription = "Cerrar", tint = IwmColors.TextSecondary)
                    }
                }
                HorizontalDivider(color = IwmColors.BorderSoft)

                when {
                    loading && users.isEmpty() -> Box(Modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(color = IwmColors.ActionPrimary)
                    }
                    error != null && users.isEmpty() -> Column(Modifier.padding(20.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(error!!, fontSize = 13.sp, color = IwmColors.DangerInk)
                        Spacer(Modifier.height(10.dp))
                        PolymetSecondaryButton(text = "Reintentar", onClick = ::loadUsers)
                    }
                    else -> LazyColumn(
                        modifier = Modifier.weight(1f, fill = false),
                        contentPadding = PaddingValues(16.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        items(users, key = { it.id }) { user ->
                            Surface(
                                shape = RoundedCornerShape(16.dp),
                                color = IwmColors.SurfaceSubtle,
                                border = BorderStroke(1.dp, IwmColors.BorderSoft),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier.padding(12.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(40.dp)
                                            .clip(CircleShape)
                                            .background(if (user.active) IwmColors.PrimarySoft else IwmColors.SurfaceMuted),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            text = initialsOf(user.name),
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.ExtraBold,
                                            color = if (user.active) IwmColors.BrandInk else IwmColors.TextMuted,
                                        )
                                    }
                                    Spacer(Modifier.width(10.dp))
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = user.name.ifBlank { user.username },
                                            fontSize = 13.5.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = IwmColors.TextPrimary,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        Text(
                                            text = "@${user.username} · ${user.role}",
                                            fontSize = 11.5.sp,
                                            color = IwmColors.TextMuted,
                                        )
                                        Spacer(Modifier.height(4.dp))
                                        StatusPill(
                                            text = if (user.active) "Activo" else "Inactivo",
                                            backgroundColor = if (user.active) IwmColors.SuccessBg else IwmColors.DangerBg,
                                            textColor = if (user.active) IwmColors.SuccessInk else IwmColors.DangerInk,
                                        )
                                    }
                                    IconButton(onClick = { userToEdit = user }) {
                                        Icon(Icons.Rounded.Edit, contentDescription = "Editar usuario", tint = IwmColors.BrandInk)
                                    }
                                    Switch(
                                        checked = user.active,
                                        onCheckedChange = {
                                            scope.launch {
                                                runCatching { api.toggleUserActive(user.id) }
                                                    .onSuccess { loadUsers() }
                                                    .onFailure { err ->
                                                        Toast.makeText(context, err.message ?: "Error al cambiar estado.", Toast.LENGTH_SHORT).show()
                                                    }
                                            }
                                        },
                                        colors = SwitchDefaults.colors(
                                            checkedThumbColor = Color.White,
                                            checkedTrackColor = IwmColors.ActionPrimary,
                                        ),
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showCreateUser) {
        CreateUserDialog(
            api = api,
            onDismiss = { showCreateUser = false },
            onCreated = {
                showCreateUser = false
                Toast.makeText(context, "Usuario creado.", Toast.LENGTH_SHORT).show()
                loadUsers()
            },
        )
    }

    userToEdit?.let { target ->
        EditUserDialog(
            api = api,
            user = target,
            onDismiss = { userToEdit = null },
            onSaved = {
                userToEdit = null
                Toast.makeText(context, "Usuario actualizado.", Toast.LENGTH_SHORT).show()
                loadUsers()
            },
        )
    }
}

@Composable
private fun CreateUserDialog(
    api: IwmApiClient,
    onDismiss: () -> Unit,
    onCreated: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf("") }
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var role by remember { mutableStateOf("COLLECTOR") }
    var saving by remember { mutableStateOf(false) }
    var formError by remember { mutableStateOf<String?>(null) }

    Dialog(
        onDismissRequest = { if (!saving) onDismiss() },
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 18.dp),
            shape = RoundedCornerShape(24.dp),
            color = IwmColors.Card,
        ) {
            Column(
                modifier = Modifier.padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text("Nuevo usuario", fontSize = 18.sp, fontWeight = FontWeight.ExtraBold, color = IwmColors.TextPrimary)
                if (!formError.isNullOrBlank()) StatusBanner(formError!!, isError = true)
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it; formError = null },
                    label = { Text("Nombre completo *") },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    colors = iwmOutlinedTextFieldColors(),
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = username,
                    onValueChange = { username = it.trim(); formError = null },
                    label = { Text("Usuario *") },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    colors = iwmOutlinedTextFieldColors(),
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = password,
                    onValueChange = { password = it; formError = null },
                    label = { Text("Contraseña *") },
                    singleLine = true,
                    visualTransformation = PasswordVisualTransformation(),
                    shape = RoundedCornerShape(14.dp),
                    colors = iwmOutlinedTextFieldColors(),
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    (listOf("ADMIN" to "Admin") + managedRoleOptions).forEach { (code, label) ->
                        FilterPillChip(label = label, selected = role == code, onClick = { role = code })
                    }
                }
                Spacer(Modifier.height(4.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    PolymetSecondaryButton(text = "Cancelar", enabled = !saving, onClick = onDismiss, modifier = Modifier.weight(1f))
                    PolymetPrimaryButton(
                        text = "Crear",
                        loading = saving,
                        onClick = {
                            if (name.isBlank() || username.isBlank() || password.length < 6) {
                                formError = "Completa nombre, usuario y contraseña (mín. 6 caracteres)."
                                return@PolymetPrimaryButton
                            }
                            saving = true
                            scope.launch {
                                runCatching {
                                    api.createUser(
                                        CreateUserPayload(
                                            name = name.trim(),
                                            username = username.trim(),
                                            password = password,
                                            role = role,
                                            permissions = IwmPermissions.defaultForRole(role),
                                        ),
                                    )
                                }.onSuccess {
                                    onCreated()
                                }.onFailure { err ->
                                    formError = err.message ?: "No se pudo crear el usuario."
                                }
                                saving = false
                            }
                        },
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }
}

@Composable
private fun EditUserDialog(
    api: IwmApiClient,
    user: ManagedUserItem,
    onDismiss: () -> Unit,
    onSaved: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf(user.name) }
    var role by remember { mutableStateOf(user.role.uppercase()) }
    var newPassword by remember { mutableStateOf("") }
    val perms = remember {
        mutableStateMapOf<String, Boolean>().apply {
            val base = IwmPermissions.defaultForRole(user.role)
            IwmPermissions.allKeys.forEach { key ->
                this[key] = user.permissions[key] ?: base[key] ?: false
            }
        }
    }
    var saving by remember { mutableStateOf(false) }
    var formError by remember { mutableStateOf<String?>(null) }

    Dialog(
        onDismissRequest = { if (!saving) onDismiss() },
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 20.dp)
                .heightIn(max = 780.dp),
            shape = RoundedCornerShape(26.dp),
            color = IwmColors.Card,
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(start = 20.dp, end = 10.dp, top = 16.dp, bottom = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Editar usuario", fontSize = 18.sp, fontWeight = FontWeight.ExtraBold, color = IwmColors.TextPrimary)
                        Text("@${user.username}", fontSize = 12.sp, color = IwmColors.TextMuted)
                    }
                    IconButton(onClick = { if (!saving) onDismiss() }) {
                        Icon(Icons.Rounded.Close, contentDescription = "Cerrar", tint = IwmColors.TextSecondary)
                    }
                }
                HorizontalDivider(color = IwmColors.BorderSoft)

                Column(
                    modifier = Modifier
                        .weight(1f, fill = false)
                        .verticalScroll(rememberScrollState())
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    if (!formError.isNullOrBlank()) StatusBanner(formError!!, isError = true)
                    OutlinedTextField(
                        value = name,
                        onValueChange = { name = it },
                        label = { Text("Nombre") },
                        singleLine = true,
                        shape = RoundedCornerShape(14.dp),
                        colors = iwmOutlinedTextFieldColors(),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = newPassword,
                        onValueChange = { newPassword = it },
                        label = { Text("Nueva contraseña (opcional)") },
                        singleLine = true,
                        visualTransformation = PasswordVisualTransformation(),
                        shape = RoundedCornerShape(14.dp),
                        colors = iwmOutlinedTextFieldColors(),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Text("Rol", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = IwmColors.TextSecondary)
                    Row(
                        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        (listOf("ADMIN" to "Admin") + managedRoleOptions).forEach { (code, label) ->
                            FilterPillChip(
                                label = label,
                                selected = role == code,
                                onClick = {
                                    role = code
                                    val defaults = IwmPermissions.defaultForRole(code)
                                    IwmPermissions.allKeys.forEach { key ->
                                        perms[key] = defaults[key] ?: false
                                    }
                                },
                            )
                        }
                    }

                    Text("Permisos individuales", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = IwmColors.TextSecondary)
                    IwmPermissions.modules.forEach { module ->
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = IwmColors.SurfaceSubtle,
                            border = BorderStroke(1.dp, IwmColors.BorderSoft),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(modifier = Modifier.padding(10.dp)) {
                                Text(module.label, fontSize = 13.sp, fontWeight = FontWeight.ExtraBold, color = IwmColors.BrandInk)
                                module.permissions.forEach { perm ->
                                    Row(
                                        modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Text(
                                            text = perm.label,
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.Medium,
                                            color = IwmColors.TextPrimary,
                                            modifier = Modifier.weight(1f),
                                        )
                                        Switch(
                                            checked = if (role == "ADMIN") true else perms[perm.key] == true,
                                            enabled = role != "ADMIN",
                                            onCheckedChange = { perms[perm.key] = it },
                                            colors = SwitchDefaults.colors(
                                                checkedThumbColor = Color.White,
                                                checkedTrackColor = IwmColors.ActionPrimary,
                                            ),
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                HorizontalDivider(color = IwmColors.BorderSoft)
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    PolymetSecondaryButton(text = "Cancelar", enabled = !saving, onClick = onDismiss, modifier = Modifier.weight(1f))
                    PolymetPrimaryButton(
                        text = "Guardar",
                        loading = saving,
                        onClick = {
                            if (name.isBlank()) {
                                formError = "El nombre no puede estar vacío."
                                return@PolymetPrimaryButton
                            }
                            saving = true
                            scope.launch {
                                runCatching {
                                    api.updateUser(
                                        user.id,
                                        UpdateUserPayload(
                                            name = name.trim(),
                                            role = role,
                                            password = newPassword.takeIf { it.isNotBlank() },
                                            permissions = if (role == "ADMIN") null else perms.toMap(),
                                        ),
                                    )
                                }.onSuccess {
                                    onSaved()
                                }.onFailure { err ->
                                    formError = err.message ?: "No se pudo actualizar el usuario."
                                }
                                saving = false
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
private fun CompanyInfoRow(label: String, value: String) {
    Column(modifier = Modifier.fillMaxWidth().padding(vertical = 5.dp)) {
        Text(
            text = label,
            fontSize = 10.5.sp,
            fontWeight = FontWeight.Bold,
            color = IwmColors.TextMuted,
        )
        Text(
            text = value,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            color = IwmColors.TextPrimary,
        )
    }
}





