package com.inversioneswilliansmarte.app.ui.screens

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
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Print
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Security
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.WarningAmber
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.inversioneswilliansmarte.app.BuildConfig
import com.inversioneswilliansmarte.app.Routes
import com.inversioneswilliansmarte.app.data.AuthUser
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
import com.inversioneswilliansmarte.app.data.PortfolioItem
import com.inversioneswilliansmarte.app.data.PortfolioLoanItem
import com.inversioneswilliansmarte.app.data.ProfitLossReport
import com.inversioneswilliansmarte.app.data.RemotePrintBridgeStatus
import com.inversioneswilliansmarte.app.data.RoleTemplatesResponse
import com.inversioneswilliansmarte.app.data.SessionManager
import com.inversioneswilliansmarte.app.data.SystemSettings
import com.inversioneswilliansmarte.app.data.UpdateSettingsRequest
import com.inversioneswilliansmarte.app.data.UpdateUserPayload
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

@Composable
fun CollectionsScreen(
    api: IwmApiClient,
    onBack: () -> Unit,
    onOpenLoan: (String) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var items by remember { mutableStateOf<List<CollectionPriority>?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }

    fun load() {
        loading = true
        error = null
        scope.launch {
            runCatching { api.getCollectionPriorities() }
                .onSuccess {
                    items = it
                    loading = false
                }
                .onFailure {
                    error = it.message ?: "No se pudo cargar la cobranza."
                    loading = false
                }
        }
    }

    LaunchedEffect(Unit) { load() }

    Column(modifier = Modifier.fillMaxSize().background(IwmColors.Canvas)) {
        PolymetTopBar(
            title = "Cobranza",
            subtitle = items?.let { "${it.size} cuentas prioritarias" } ?: "Prioridades de cobro",
            onBack = if (api.session.isCollector) null else onBack,
            actions = { RefreshIconButton(::load) },
        )
        when {
            loading && items == null -> Box(Modifier.weight(1f).fillMaxWidth()) {
                LoadingState("Cargando prioridades de cobranza...")
            }
            error != null && items == null -> Box(Modifier.weight(1f).fillMaxWidth()) {
                ErrorState(error!!, onRetry = ::load)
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
    var items by remember { mutableStateOf<List<PortfolioItem>?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }

    fun load() {
        loading = true
        error = null
        scope.launch {
            runCatching { api.getPortfolios() }
                .onSuccess {
                    items = it
                    loading = false
                }
                .onFailure {
                    error = it.message ?: "No se pudieron cargar las carteras."
                    loading = false
                }
        }
    }

    LaunchedEffect(Unit) { load() }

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
    var portfolio by remember { mutableStateOf<PortfolioItem?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }

    fun load() {
        loading = true
        error = null
        scope.launch {
            runCatching { api.getPortfolio(portfolioId) }
                .onSuccess {
                    portfolio = it
                    loading = false
                }
                .onFailure {
                    error = it.message ?: "No se pudo cargar la cartera."
                    loading = false
                }
        }
    }

    LaunchedEffect(portfolioId) { load() }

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
    val scope = rememberCoroutineScope()
    var items by remember { mutableStateOf<List<InvestorItem>?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }

    fun load() {
        loading = true
        error = null
        scope.launch {
            runCatching { api.getInvestors() }
                .onSuccess {
                    items = it
                    loading = false
                }
                .onFailure {
                    error = it.message ?: "No se pudieron cargar los inversionistas."
                    loading = false
                }
        }
    }

    LaunchedEffect(Unit) { load() }

    Column(modifier = Modifier.fillMaxSize().background(IwmColors.Canvas)) {
        PolymetTopBar(
            title = "Inversionistas",
            subtitle = items?.let { "${it.size} inversionistas" } ?: "Capital de inversionistas",
            onBack = onBack,
            actions = { RefreshIconButton(::load) },
        )
        when {
            loading && items == null -> Box(Modifier.weight(1f).fillMaxWidth()) {
                LoadingState("Cargando inversionistas...")
            }
            error != null && items == null -> Box(Modifier.weight(1f).fillMaxWidth()) {
                ErrorState(error!!, onRetry = ::load)
            }
            else -> {
                val data = items ?: emptyList()
                val totalCapital = data.sumOf { it.totalCapital }
                val totalMonthlyReturn = data.sumOf { it.totalMonthlyReturn }
                val activeInvestments = data.sumOf { it.activeInvestments }
                val activeInvestors = data.count { it.status.equals("ACTIVE", ignoreCase = true) }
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
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Icon(
                                        imageVector = Icons.AutoMirrored.Rounded.TrendingUp,
                                        contentDescription = null,
                                        tint = Color.White,
                                        modifier = Modifier.size(18.dp),
                                    )
                                    Spacer(Modifier.width(8.dp))
                                    Text(
                                        text = "Capital de inversionistas",
                                        color = Color.White,
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.Bold,
                                    )
                                }
                                Text(
                                    text = "$activeInvestors activos",
                                    color = Color.White.copy(alpha = 0.85f),
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                            Spacer(Modifier.height(8.dp))
                            MoneyText(
                                amount = totalCapital,
                                decimals = 0,
                                fontSize = 25.sp,
                                color = Color.White,
                            )
                            Spacer(Modifier.height(6.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                                Text(
                                    text = "Mensual ${formatDop(totalMonthlyReturn, 0)}",
                                    color = Color.White.copy(alpha = 0.92f),
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                Text(
                                    text = "$activeInvestments inversiones",
                                    color = Color.White.copy(alpha = 0.92f),
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                        }
                    }

                    if (data.isEmpty()) {
                        item {
                            EmptyState(
                                title = "Sin inversionistas",
                                subtitle = "Aún no hay inversionistas registrados.",
                            )
                        }
                    } else {
                        items(data) { investor ->
                            PolymetCard(padding = 14.dp, onClick = { onOpenInvestor(investor.id) }) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Box(
                                        modifier = Modifier
                                            .size(42.dp)
                                            .clip(CircleShape)
                                            .background(IwmColors.VioletBg),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            text = initialsOf(investor.name),
                                            color = IwmColors.VioletInk,
                                            fontSize = 14.sp,
                                            fontWeight = FontWeight.ExtraBold,
                                        )
                                    }
                                    Spacer(Modifier.width(10.dp))
                                    Column(modifier = Modifier.weight(1f)) {
                                        Row(verticalAlignment = Alignment.CenterVertically) {
                                            StatusPill(
                                                text = investor.code.ifBlank { "INV" },
                                                backgroundColor = IwmColors.VioletBg,
                                                textColor = IwmColors.VioletInk,
                                            )
                                            Spacer(Modifier.width(6.dp))
                                            Text(
                                                text = investor.name.ifBlank { "Inversionista" },
                                                fontSize = 14.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = IwmColors.TextPrimary,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                                modifier = Modifier.weight(1f),
                                            )
                                        }
                                        Spacer(Modifier.height(8.dp))
                                        Row(horizontalArrangement = Arrangement.spacedBy(18.dp)) {
                                            Column {
                                                Text(
                                                    text = "Capital",
                                                    fontSize = 10.5.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                    color = IwmColors.TextMuted,
                                                )
                                                MoneyText(amount = investor.totalCapital, fontSize = 13.5.sp)
                                            }
                                            Column {
                                                Text(
                                                    text = "Rendimiento mensual",
                                                    fontSize = 10.5.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                    color = IwmColors.TextMuted,
                                                )
                                                MoneyText(
                                                    amount = investor.totalMonthlyReturn,
                                                    fontSize = 13.5.sp,
                                                    color = IwmColors.VioletInk,
                                                )
                                            }
                                        }
                                    }
                                }
                                Spacer(Modifier.height(8.dp))
                                Text(
                                    text = "${investor.activeInvestments} inversiones activas",
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = IwmColors.TextMuted,
                                )
                            }
                        }
                    }
                    item { Spacer(Modifier.height(6.dp)) }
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
    var investor by remember { mutableStateOf<InvestorItem?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var paymentTarget by remember { mutableStateOf<InvestorInvestmentSummary?>(null) }

    fun load() {
        loading = true
        error = null
        scope.launch {
            runCatching { api.getInvestor(investorId) }
                .onSuccess {
                    investor = it
                    loading = false
                }
                .onFailure {
                    if (investor == null) {
                        error = it.message ?: "No se pudo cargar el inversionista."
                    }
                    loading = false
                }
        }
    }

    LaunchedEffect(investorId) { load() }

    Column(modifier = Modifier.fillMaxSize().background(IwmColors.Canvas)) {
        PolymetTopBar(
            title = investor?.name?.ifBlank { "Inversionista" } ?: "Inversionista",
            subtitle = investor?.code?.takeIf { it.isNotBlank() }?.let { "Código $it" } ?: "Detalle del inversionista",
            onBack = onBack,
            actions = { RefreshIconButton(::load) },
        )
        when {
            loading && investor == null -> Box(Modifier.weight(1f).fillMaxWidth()) {
                LoadingState("Cargando inversionista...")
            }
            error != null && investor == null -> Box(Modifier.weight(1f).fillMaxWidth()) {
                ErrorState(error!!, onRetry = ::load)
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

    fun load() {
        loading = true
        error = null
        scope.launch {
            runCatching { api.getRequests() }
                .onSuccess {
                    requests = it
                    loading = false
                }
                .onFailure {
                    if (requests == null) {
                        error = it.message ?: "No se pudieron cargar las solicitudes."
                    }
                    loading = false
                }
        }
    }

    LaunchedEffect(Unit) { load() }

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

// ─── 8. ReportsScreen ────────────────────────────────────────────────────────

@Composable
fun ReportsScreen(
    api: IwmApiClient,
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var report by remember { mutableStateOf<ProfitLossReport?>(null) }
    var rates by remember { mutableStateOf<DrMarketRates?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    val firstDay = remember { todayIsoDate().take(7) + "-01" }

    fun load() {
        loading = true
        error = null
        scope.launch {
            runCatching {
                val profitLoss = api.getProfitLoss(firstDay, todayIsoDate())
                val marketRates = api.getMarketRates()
                profitLoss to marketRates
            }.onSuccess { (profitLoss, marketRates) ->
                report = profitLoss
                rates = marketRates
                loading = false
            }.onFailure {
                if (report == null || rates == null) {
                    error = it.message ?: "No se pudieron cargar los reportes."
                }
                loading = false
            }
        }
    }

    LaunchedEffect(Unit) { load() }

    Column(modifier = Modifier.fillMaxSize().background(IwmColors.Canvas)) {
        PolymetTopBar(
            title = "Reportes",
            subtitle = "Del ${formatShortDate(firstDay)} a hoy",
            onBack = onBack,
            actions = {
                if (loading && report != null) {
                    CircularProgressIndicator(
                        color = IwmColors.ActionPrimary,
                        strokeWidth = 2.dp,
                        modifier = Modifier.size(18.dp),
                    )
                    Spacer(Modifier.width(6.dp))
                }
                RefreshIconButton(::load)
            },
        )
        when {
            loading && (report == null || rates == null) -> Box(Modifier.weight(1f).fillMaxWidth()) {
                LoadingState("Cargando reportes...")
            }
            error != null && (report == null || rates == null) -> Box(Modifier.weight(1f).fillMaxWidth()) {
                ErrorState(error!!, onRetry = ::load)
            }
            report != null && rates != null -> LazyColumn(
                modifier = Modifier.weight(1f).fillMaxWidth(),
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                if (!error.isNullOrBlank()) {
                    item { StatusBanner(error!!, isError = true) }
                }
                item { ProfitLossCard(report = report!!, fromDate = firstDay) }
                item { MarketRatesCard(rates = rates!!) }
                item { Spacer(Modifier.height(6.dp)) }
            }
            else -> Box(Modifier.weight(1f).fillMaxWidth()) {
                EmptyState("Sin datos", "No hay información disponible para el reporte.")
            }
        }
    }
}

@Composable
private fun ProfitLossCard(report: ProfitLossReport, fromDate: String) {
    val positive = report.netProfit >= 0.0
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
                    fontWeight = FontWeight.ExtraBold,
                    color = IwmColors.TextPrimary,
                )
                Text(
                    text = "Desde ${formatShortDate(fromDate)} hasta hoy",
                    fontSize = 11.5.sp,
                    color = IwmColors.TextMuted,
                )
            }
            IconMedallion(
                icon = Icons.Rounded.BarChart,
                backgroundColor = IwmColors.PrimarySoft,
                iconTint = IwmColors.BrandInk,
                size = 38.dp,
                iconSize = 18.dp,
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
                color = Color.White.copy(alpha = 0.9f),
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
            )
            Spacer(Modifier.height(4.dp))
            MoneyText(
                amount = report.netProfit,
                fontSize = 24.sp,
                color = Color.White,
            )
        }
        Spacer(Modifier.height(12.dp))
        ProfitLossRow(label = "Ingresos totales", amount = report.totalIncome)
        ProfitLossRow(label = "Intereses", amount = report.interestIncome)
        ProfitLossRow(label = "Mora", amount = report.lateFeeIncome)
        HorizontalDivider(
            color = IwmColors.BorderSoft.copy(alpha = 0.7f),
            modifier = Modifier.padding(vertical = 6.dp),
        )
        ProfitLossRow(
            label = "Gastos a inversionistas",
            amount = report.investorExpenses,
            amountColor = IwmColors.VioletInk,
        )
        ProfitLossRow(
            label = "Gastos operativos",
            amount = report.operatingExpenses,
            amountColor = IwmColors.WarningInk,
        )
        HorizontalDivider(
            color = IwmColors.BorderSoft.copy(alpha = 0.7f),
            modifier = Modifier.padding(vertical = 6.dp),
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
private fun ProfitLossRow(
    label: String,
    amount: Double,
    amountColor: Color = IwmColors.TextPrimary,
    bold: Boolean = false,
) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = 5.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(
            text = label,
            fontSize = if (bold) 13.5.sp else 12.5.sp,
            fontWeight = if (bold) FontWeight.ExtraBold else FontWeight.Medium,
            color = if (bold) IwmColors.TextPrimary else IwmColors.TextSecondary,
            modifier = Modifier.weight(1f),
        )
        Spacer(Modifier.width(8.dp))
        MoneyText(
            amount = amount,
            fontSize = if (bold) 15.sp else 13.sp,
            color = amountColor,
            fontWeight = { if (bold) FontWeight.ExtraBold else FontWeight.Bold },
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





