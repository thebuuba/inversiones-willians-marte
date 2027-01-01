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
import androidx.compose.material.icons.rounded.Badge
import androidx.compose.material.icons.rounded.Call
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.Chat
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.CreditCard
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.LocationOn
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Phone
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.TrendingUp
import androidx.compose.material.icons.rounded.UploadFile
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material.icons.rounded.Work
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.inversioneswilliansmarte.app.data.ClientCardSummary
import com.inversioneswilliansmarte.app.data.ClientDetail
import com.inversioneswilliansmarte.app.data.ClientIntelligenceReport
import com.inversioneswilliansmarte.app.data.ClientLoanSummary
import com.inversioneswilliansmarte.app.data.DocumentItem
import com.inversioneswilliansmarte.app.data.IwmApiClient
import com.inversioneswilliansmarte.app.hardware.CameraVoucherScannerDialog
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
import com.inversioneswilliansmarte.app.ui.components.initialsOf
import com.inversioneswilliansmarte.app.ui.components.loanStatusBadgeColors
import com.inversioneswilliansmarte.app.ui.components.openDialer
import com.inversioneswilliansmarte.app.ui.components.openWhatsApp
import com.inversioneswilliansmarte.app.ui.theme.IwmColors
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.io.File
import java.util.Locale

private enum class ClientDetailTab(val label: String) {
    LOANS("Préstamos"),
    CARDS("Tarjetas"),
    DOCUMENTS("Documentos"),
    CREDIT("Crédito"),
}

private val documentCategories = listOf(
    "CEDULA" to "Cédula",
    "CONTRATO" to "Contrato",
    "VOUCHER" to "Voucher",
    "COMPROBANTE" to "Comprobante",
    "OTRO" to "Otro",
)

@Composable
fun ClientDetailScreen(
    api: IwmApiClient,
    clientId: Int,
    onBack: () -> Unit,
    onOpenLoan: (String) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val syncRevision by api.syncRevision.collectAsState()
    val currentUser by api.session.userFlow.collectAsState()
    val canCreateLoan = remember(currentUser) { api.session.can("loans.create") }
    val canEditClient = remember(currentUser) { api.session.can("clients.edit") }
    val canRevealCardPin = remember(currentUser) { api.session.can("clients.revealCardPin") }

    var refreshTick by remember { mutableIntStateOf(0) }
    var selectedTab by remember { mutableStateOf(ClientDetailTab.LOANS) }

    var client by remember { mutableStateOf<ClientDetail?>(null) }
    var intelligence by remember { mutableStateOf<ClientIntelligenceReport?>(null) }
    var documents by remember { mutableStateOf<List<DocumentItem>>(emptyList()) }
    var isLoading by remember { mutableStateOf(true) }
    var errorMessage by remember { mutableStateOf<String?>(null) }

    var showCameraScanner by remember { mutableStateOf(false) }
    var pendingDocFile by remember { mutableStateOf<File?>(null) }
    var showAddCardDialog by remember { mutableStateOf(false) }
    var showCreateLoanDialog by remember { mutableStateOf(false) }
    var cardToReveal by remember { mutableStateOf<ClientCardSummary?>(null) }

    LaunchedEffect(clientId, refreshTick) {
        isLoading = true
        errorMessage = null
        try {
            coroutineScope {
                val clientDeferred = async { api.getClient(clientId) }
                val intelDeferred = async { runCatching { api.getClientIntelligence(clientId) }.getOrNull() }
                val docsDeferred = async { runCatching { api.getDocuments(clientId) }.getOrDefault(emptyList()) }

                client = clientDeferred.await()
                intelligence = intelDeferred.await()
                documents = docsDeferred.await()
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (e: Exception) {
            errorMessage = e.message ?: "No se pudo cargar la ficha del cliente."
        } finally {
            isLoading = false
        }
    }

    LaunchedEffect(syncRevision) {
        if (syncRevision <= 0) return@LaunchedEffect
        val hadData = client != null
        val hadError = errorMessage != null
        if (!hadData) isLoading = true
        if (hadError) errorMessage = null
        try {
            coroutineScope {
                val clientDeferred = async { api.getClient(clientId) }
                val intelDeferred = async { runCatching { api.getClientIntelligence(clientId) }.getOrNull() }
                val docsDeferred = async { runCatching { api.getDocuments(clientId) }.getOrDefault(emptyList()) }

                client = clientDeferred.await()
                intelligence = intelDeferred.await()
                documents = docsDeferred.await()
                errorMessage = null
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (e: Exception) {
            if (!hadData || hadError) {
                errorMessage = e.message ?: "No se pudo cargar la ficha del cliente."
            }
        } finally {
            if (!hadData) isLoading = false
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(IwmColors.Canvas),
    ) {
        PolymetTopBar(
            title = client?.fullName?.ifBlank { "Ficha del cliente" } ?: "Ficha del cliente",
            subtitle = client?.identification?.takeIf { it.isNotBlank() }?.let { "Cédula $it" },
            onBack = onBack,
            actions = {
                IconButton(
                    onClick = { refreshTick++ },
                    modifier = Modifier
                        .size(44.dp)
                        .clip(CircleShape)
                        .background(IwmColors.Card),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Refresh,
                        contentDescription = "Actualizar ficha",
                        tint = IwmColors.TextSecondary,
                        modifier = Modifier.size(20.dp),
                    )
                }
            },
        )

        when {
            isLoading && client == null -> {
                LoadingState(message = "Cargando perfil del cliente...")
            }

            errorMessage != null && client == null -> {
                ErrorState(
                    message = errorMessage.orEmpty(),
                    onRetry = { refreshTick++ },
                )
            }

            client != null -> {
                val currentClient = client!!
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 32.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    item(key = "profile_header") {
                        ClientProfileHeaderCard(
                            client = currentClient,
                            onCall = {
                                if (!currentClient.phone.isNullOrBlank()) {
                                    openDialer(context, currentClient.phone)
                                } else {
                                    Toast.makeText(context, "Este cliente no tiene teléfono registrado.", Toast.LENGTH_SHORT).show()
                                }
                            },
                            onWhatsApp = {
                                if (!currentClient.phone.isNullOrBlank()) {
                                    openWhatsApp(
                                        context,
                                        currentClient.phone,
                                        "Hola ${currentClient.firstName}, le escribimos de Inversiones Willians Marte.",
                                    )
                                } else {
                                    Toast.makeText(context, "Este cliente no tiene teléfono registrado.", Toast.LENGTH_SHORT).show()
                                }
                            },
                            onUploadDocument = { showCameraScanner = true },
                            onAddCard = { showAddCardDialog = true },
                            showAddCard = canEditClient,
                            onCreateLoan = if (canCreateLoan) { { showCreateLoanDialog = true } } else null,
                        )
                    }

                    item(key = "tabs") {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            ClientDetailTab.entries.forEach { tab ->
                                val count = when (tab) {
                                    ClientDetailTab.LOANS -> currentClient.loans.size
                                    ClientDetailTab.CARDS -> currentClient.cards.size
                                    ClientDetailTab.DOCUMENTS -> documents.size
                                    ClientDetailTab.CREDIT -> null
                                }
                                FilterPillChip(
                                    label = if (count != null) "${tab.label} ($count)" else tab.label,
                                    selected = selectedTab == tab,
                                    onClick = { selectedTab = tab },
                                )
                            }
                        }
                    }

                    when (selectedTab) {
                        ClientDetailTab.LOANS -> {
                            if (currentClient.loans.isEmpty()) {
                                item(key = "loans_empty") {
                                    EmptyState(
                                        title = "Sin préstamos registrados",
                                        subtitle = "Cuando este cliente tenga préstamos aparecerán aquí.",
                                    )
                                }
                            } else {
                                item(key = "loans_card") {
                                    PolymetCard(padding = 0.dp) {
                                        currentClient.loans.forEachIndexed { index, loan ->
                                            ClientLoanRow(
                                                loan = loan,
                                                onClick = { onOpenLoan(loan.id) },
                                            )
                                            if (index < currentClient.loans.lastIndex) {
                                                HorizontalDivider(
                                                    color = IwmColors.BorderSoft.copy(alpha = 0.7f),
                                                    thickness = 1.dp,
                                                    modifier = Modifier.padding(horizontal = 16.dp),
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        ClientDetailTab.CARDS -> {
                            item(key = "cards_add_row") {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        text = "Tarjetas registradas",
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = IwmColors.TextPrimary,
                                    )
                                    if (canEditClient) {
                                        PolymetPrimaryButton(
                                            text = "Agregar",
                                            icon = Icons.Rounded.Add,
                                            onClick = { showAddCardDialog = true },
                                            height = 38.dp,
                                        )
                                    }
                                }
                            }
                            if (currentClient.cards.isEmpty()) {
                                item(key = "cards_empty") {
                                    EmptyState(
                                        title = "Sin tarjetas en custodia",
                                        subtitle = if (!canEditClient) {
                                            "Este cliente no tiene tarjetas registradas."
                                        } else {
                                            "Toca Agregar para registrar una tarjeta bancaria."
                                        },
                                    )
                                }
                            } else {
                                items(currentClient.cards, key = { it.id }) { card ->
                                    ClientCardItem(
                                        card = card,
                                        canRevealPin = canRevealCardPin,
                                        onRevealPin = { cardToReveal = card },
                                    )
                                }
                            }
                        }

                        ClientDetailTab.DOCUMENTS -> {
                            item(key = "docs_upload_row") {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        text = "Documentos y fotos",
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = IwmColors.TextPrimary,
                                    )
                                    PolymetPrimaryButton(
                                        text = "Tomar foto",
                                        icon = Icons.Rounded.CameraAlt,
                                        onClick = { showCameraScanner = true },
                                        height = 38.dp,
                                    )
                                }
                            }
                            if (documents.isEmpty()) {
                                item(key = "docs_empty") {
                                    EmptyState(
                                        title = "Sin documentos guardados",
                                        subtitle = "Usa la cámara para subir cédula, contrato o comprobantes.",
                                    )
                                }
                            } else {
                                item(key = "docs_card") {
                                    PolymetCard(padding = 0.dp) {
                                        documents.forEachIndexed { index, doc ->
                                            ClientDocumentRow(document = doc)
                                            if (index < documents.lastIndex) {
                                                HorizontalDivider(
                                                    color = IwmColors.BorderSoft.copy(alpha = 0.7f),
                                                    thickness = 1.dp,
                                                    modifier = Modifier.padding(start = 66.dp, end = 16.dp),
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        ClientDetailTab.CREDIT -> {
                            if (intelligence == null) {
                                item(key = "credit_empty") {
                                    EmptyState(
                                        title = "Perfil crediticio no disponible",
                                        subtitle = "Intenta actualizar la ficha o verifica que el cliente tenga historial.",
                                    )
                                }
                            } else {
                                item(key = "credit_report") {
                                    ClientCreditReportView(report = intelligence!!)
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showCameraScanner) {
        CameraVoucherScannerDialog(
            title = "Capturar documento",
            subtitle = "Enfoca la cédula, contrato o comprobante",
            onPhotoCaptured = { file ->
                showCameraScanner = false
                pendingDocFile = file
            },
            onDismiss = { showCameraScanner = false },
        )
    }

    pendingDocFile?.let { file ->
        UploadDocumentDialog(
            onDismiss = {
                runCatching { file.delete() }
                pendingDocFile = null
            },
            onUpload = { name, category, onDone ->
                scope.launch {
                    try {
                        api.uploadClientDocument(clientId, name, category, file)
                        runCatching { file.delete() }
                        pendingDocFile = null
                        selectedTab = ClientDetailTab.DOCUMENTS
                        Toast.makeText(context, "Documento subido correctamente.", Toast.LENGTH_SHORT).show()
                        refreshTick++
                        onDone(null)
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (e: Exception) {
                        onDone(e.message ?: "No se pudo subir el documento.")
                    }
                }
            },
        )
    }

    if (showAddCardDialog && canEditClient) {
        AddCardDialog(
            onDismiss = { showAddCardDialog = false },
            onSubmit = { bank, last4, pin, onDone ->
                scope.launch {
                    try {
                        api.addClientCard(clientId, bank, last4, pin.ifBlank { null })
                        showAddCardDialog = false
                        selectedTab = ClientDetailTab.CARDS
                        Toast.makeText(context, "Tarjeta agregada correctamente.", Toast.LENGTH_SHORT).show()
                        refreshTick++
                        onDone(null)
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (e: Exception) {
                        onDone(e.message ?: "No se pudo agregar la tarjeta.")
                    }
                }
            },
        )
    }

    if (showCreateLoanDialog && canCreateLoan) {
        CreateLoanDialog(
            api = api,
            preselectedClientId = clientId,
            onDismiss = { showCreateLoanDialog = false },
            onCreated = {
                showCreateLoanDialog = false
                selectedTab = ClientDetailTab.LOANS
                Toast.makeText(context, "Préstamo creado correctamente.", Toast.LENGTH_SHORT).show()
                refreshTick++
            },
        )
    }

    if (canRevealCardPin) {
        cardToReveal?.let { card ->
            RevealCardPinDialog(
                card = card,
                onDismiss = { cardToReveal = null },
                onReveal = { accessPin ->
                    api.revealCardPin(clientId, card.id, accessPin)
                },
            )
        }
    }
}

@Composable
private fun ClientProfileHeaderCard(
    client: ClientDetail,
    onCall: () -> Unit,
    onWhatsApp: () -> Unit,
    onUploadDocument: () -> Unit,
    onAddCard: () -> Unit,
    showAddCard: Boolean = true,
    onCreateLoan: (() -> Unit)? = null,
) {
    val hasPhone = !client.phone.isNullOrBlank()
    PolymetCard(padding = 18.dp) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(58.dp)
                    .clip(CircleShape)
                    .background(
                        Brush.linearGradient(
                            listOf(IwmColors.EmeraldHeroStart, IwmColors.EmeraldHeroEnd)
                        )
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = initialsOf(client.fullName),
                    color = Color.White,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.ExtraBold,
                )
            }

            Spacer(Modifier.width(14.dp))

            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = client.fullName.ifBlank { "Cliente #${client.id}" },
                    fontSize = 18.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = IwmColors.TextPrimary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                if (!client.identification.isNullOrBlank()) {
                    Spacer(Modifier.height(3.dp))
                    ProfileMetaLine(Icons.Rounded.Badge, client.identification.trim())
                }
                if (!client.phone.isNullOrBlank()) {
                    Spacer(Modifier.height(2.dp))
                    ProfileMetaLine(Icons.Rounded.Phone, client.phone.trim())
                }
            }
        }

        if (!client.address.isNullOrBlank() || !client.workplace.isNullOrBlank()) {
            Spacer(Modifier.height(12.dp))
            HorizontalDivider(color = IwmColors.BorderSoft.copy(alpha = 0.7f))
            Spacer(Modifier.height(10.dp))
            Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                client.address?.takeIf { it.isNotBlank() }?.let {
                    ProfileMetaLine(Icons.Rounded.LocationOn, it.trim())
                }
                client.workplace?.takeIf { it.isNotBlank() }?.let {
                    ProfileMetaLine(Icons.Rounded.Work, it.trim())
                }
            }
        }

        Spacer(Modifier.height(16.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceEvenly,
        ) {
            CircularActionButton(
                label = "Llamar",
                icon = Icons.Rounded.Call,
                backgroundColor = IwmColors.InfoBg,
                iconTint = IwmColors.InfoInk,
                enabled = hasPhone,
                onClick = onCall,
            )
            CircularActionButton(
                label = "WhatsApp",
                icon = Icons.Rounded.Chat,
                backgroundColor = IwmColors.SuccessBg,
                iconTint = IwmColors.SuccessInk,
                enabled = hasPhone,
                onClick = onWhatsApp,
            )
            CircularActionButton(
                label = "Subir Doc",
                icon = Icons.Rounded.CameraAlt,
                backgroundColor = IwmColors.VioletBg,
                iconTint = IwmColors.VioletInk,
                onClick = onUploadDocument,
            )
            if (showAddCard) {
                CircularActionButton(
                    label = "Tarjeta",
                    icon = Icons.Rounded.CreditCard,
                    backgroundColor = IwmColors.WarningBg,
                    iconTint = IwmColors.WarningInk,
                    onClick = onAddCard,
                )
            }
        }

        if (onCreateLoan != null) {
            Spacer(Modifier.height(14.dp))
            PolymetPrimaryButton(
                text = "Nuevo préstamo",
                icon = Icons.Rounded.Add,
                onClick = onCreateLoan,
                modifier = Modifier.fillMaxWidth(),
                height = 44.dp,
            )
        }
    }
}

@Composable
private fun ProfileMetaLine(icon: ImageVector, text: String) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = IwmColors.TextMuted,
            modifier = Modifier.size(14.dp),
        )
        Text(
            text = text,
            fontSize = 12.5.sp,
            color = IwmColors.TextSecondary,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun CircularActionButton(
    label: String,
    icon: ImageVector,
    backgroundColor: Color,
    iconTint: Color,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = Modifier
            .clip(RoundedCornerShape(14.dp))
            .clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 6.dp, vertical = 4.dp),
    ) {
        Box(
            modifier = Modifier
                .size(44.dp)
                .clip(CircleShape)
                .background(if (enabled) backgroundColor else IwmColors.SurfaceMuted),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = label,
                tint = if (enabled) iconTint else IwmColors.TextMuted.copy(alpha = 0.5f),
                modifier = Modifier.size(20.dp),
            )
        }
        Spacer(Modifier.height(5.dp))
        Text(
            text = label,
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold,
            color = if (enabled) IwmColors.TextSecondary else IwmColors.TextMuted.copy(alpha = 0.6f),
            maxLines = 1,
        )
    }
}

@Composable
private fun ClientLoanRow(
    loan: ClientLoanSummary,
    onClick: () -> Unit,
) {
    val (statusLabel, statusBg, statusInk) = loanStatusBadgeColors(loan.status)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    text = "Préstamo #${loan.loanNumber}",
                    fontSize = 14.5.sp,
                    fontWeight = FontWeight.Bold,
                    color = IwmColors.TextPrimary,
                )
                StatusPill(
                    text = statusLabel,
                    backgroundColor = statusBg,
                    textColor = statusInk,
                )
            }
            Spacer(Modifier.height(4.dp))
            Text(
                text = "Capital ${formatDop(loan.principal, 0)} · ${loan.interestRate}% · ${formatShortDate(loan.startDate)}",
                fontSize = 12.sp,
                color = IwmColors.TextSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            loan.portfolio?.name?.takeIf { it.isNotBlank() }?.let { portfolioName ->
                Spacer(Modifier.height(2.dp))
                Text(
                    text = "Cartera: $portfolioName",
                    fontSize = 11.sp,
                    color = IwmColors.TextMuted,
                )
            }
        }

        Spacer(Modifier.width(10.dp))

        Column(horizontalAlignment = Alignment.End) {
            Text(
                text = formatDop(loan.balance),
                fontSize = 14.sp,
                fontWeight = FontWeight.ExtraBold,
                color = IwmColors.TextPrimary,
                style = TextStyle(fontFeatureSettings = "tnum"),
            )
            Text(
                text = "Saldo",
                fontSize = 10.5.sp,
                color = IwmColors.TextMuted,
            )
        }

        Spacer(Modifier.width(4.dp))
        Icon(
            imageVector = Icons.Rounded.ChevronRight,
            contentDescription = null,
            tint = IwmColors.TextMuted.copy(alpha = 0.7f),
            modifier = Modifier.size(18.dp),
        )
    }
}

@Composable
private fun ClientCardItem(
    card: ClientCardSummary,
    canRevealPin: Boolean = true,
    onRevealPin: () -> Unit,
) {
    PolymetCard(padding = 16.dp) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(44.dp)
                    .clip(CircleShape)
                    .background(IwmColors.PrimarySoft),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Rounded.CreditCard,
                    contentDescription = null,
                    tint = IwmColors.BrandInk,
                    modifier = Modifier.size(21.dp),
                )
            }

            Spacer(Modifier.width(12.dp))

            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = card.bank.ifBlank { "Tarjeta bancaria" },
                    fontSize = 14.5.sp,
                    fontWeight = FontWeight.Bold,
                    color = IwmColors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(Modifier.height(2.dp))
                Text(
                    text = "•••• ${card.last4.ifBlank { "----" }}",
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = IwmColors.TextSecondary,
                    style = TextStyle(fontFeatureSettings = "tnum"),
                )
                Spacer(Modifier.height(5.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    StatusPill(
                        text = if (card.inCustody) "En custodia" else "Entregada",
                        backgroundColor = if (card.inCustody) IwmColors.SuccessBg else IwmColors.SurfaceMuted,
                        textColor = if (card.inCustody) IwmColors.SuccessInk else IwmColors.TextSecondary,
                    )
                    if (!card.label.isNullOrBlank()) {
                        StatusPill(
                            text = card.label,
                            backgroundColor = IwmColors.InfoBg,
                            textColor = IwmColors.InfoInk,
                        )
                    }
                }
            }

            if (canRevealPin) {
                Spacer(Modifier.width(10.dp))

                if (card.hasPin) {
                    PolymetSecondaryButton(
                        text = "Ver PIN",
                        icon = Icons.Rounded.Lock,
                        onClick = onRevealPin,
                        height = 38.dp,
                    )
                } else {
                    StatusPill(
                        text = "Sin PIN",
                        backgroundColor = IwmColors.SurfaceMuted,
                        textColor = IwmColors.TextMuted,
                    )
                }
            }
        }
    }
}

@Composable
private fun ClientDocumentRow(document: DocumentItem) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 13.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier
                .size(40.dp)
                .clip(CircleShape)
                .background(IwmColors.VioletBg),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = Icons.Rounded.Description,
                contentDescription = null,
                tint = IwmColors.VioletInk,
                modifier = Modifier.size(19.dp),
            )
        }
        Spacer(Modifier.width(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = document.name.ifBlank { "Documento" },
                fontSize = 14.sp,
                fontWeight = FontWeight.Bold,
                color = IwmColors.TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.height(2.dp))
            Text(
                text = formatShortDate(document.createdAt),
                fontSize = 11.5.sp,
                color = IwmColors.TextMuted,
            )
        }
        val tag = document.category?.takeIf { it.isNotBlank() } ?: document.type?.takeIf { it.isNotBlank() }
        if (tag != null) {
            StatusPill(
                text = tag,
                backgroundColor = IwmColors.SurfaceMuted,
                textColor = IwmColors.TextSecondary,
            )
        }
    }
}

@Composable
private fun ClientCreditReportView(report: ClientIntelligenceReport) {
    val gradient = when (report.trafficLight.uppercase()) {
        "RED" -> listOf(Color(0xFFBE123C), Color(0xFFE11D48))
        "YELLOW", "AMBER" -> listOf(Color(0xFFD97706), Color(0xFFF59E0B))
        else -> listOf(IwmColors.EmeraldHeroStart, IwmColors.EmeraldHeroEnd)
    }

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        PolymetHeroCard(gradientColors = gradient, padding = 18.dp) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "Puntaje crediticio",
                        fontSize = 12.sp,
                        color = Color.White.copy(alpha = 0.85f),
                        fontWeight = FontWeight.SemiBold,
                    )
                    Spacer(Modifier.height(2.dp))
                    Text(
                        text = report.score.toString(),
                        fontSize = 36.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = Color.White,
                        style = TextStyle(fontFeatureSettings = "tnum"),
                    )
                }
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = Color.White.copy(alpha = 0.22f),
                ) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 10.dp),
                    ) {
                        Text(
                            text = "GRADO",
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            color = Color.White.copy(alpha = 0.85f),
                        )
                        Text(
                            text = report.grade.ifBlank { "-" },
                            fontSize = 24.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = Color.White,
                        )
                    }
                }
            }
            if (report.headline.isNotBlank()) {
                Spacer(Modifier.height(10.dp))
                Text(
                    text = report.headline,
                    fontSize = 13.sp,
                    color = Color.White.copy(alpha = 0.94f),
                    fontWeight = FontWeight.Medium,
                )
            }
        }

        PolymetCard(padding = 16.dp) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(
                    imageVector = Icons.Rounded.TrendingUp,
                    contentDescription = null,
                    tint = IwmColors.BrandInk,
                    modifier = Modifier.size(18.dp),
                )
                Text(
                    text = "Métricas de comportamiento",
                    fontSize = 14.5.sp,
                    fontWeight = FontWeight.Bold,
                    color = IwmColors.TextPrimary,
                )
            }
            Spacer(Modifier.height(12.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                CreditMetricTile(
                    label = "Puntualidad",
                    value = report.metrics.onTimeRatePct?.let {
                        "${String.format(Locale.US, "%.0f", it)}%"
                    } ?: "—",
                    modifier = Modifier.weight(1f),
                )
                CreditMetricTile(
                    label = "Exposición",
                    value = formatDop(report.metrics.currentExposure, 0),
                    modifier = Modifier.weight(1f),
                )
            }

            Spacer(Modifier.height(8.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                CreditMetricTile(
                    label = "Activos",
                    value = report.metrics.activeLoans.toString(),
                    modifier = Modifier.weight(1f),
                )
                CreditMetricTile(
                    label = "Saldados",
                    value = report.metrics.paidLoans.toString(),
                    modifier = Modifier.weight(1f),
                )
                CreditMetricTile(
                    label = "En atraso",
                    value = report.metrics.overdueLoans.toString(),
                    valueColor = if (report.metrics.overdueLoans > 0) IwmColors.DangerInk else IwmColors.TextPrimary,
                    modifier = Modifier.weight(1f),
                )
            }

            report.metrics.suggestedMaxAmount?.let { maxSuggested ->
                Spacer(Modifier.height(10.dp))
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = IwmColors.PrimarySoft,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "Monto máximo sugerido",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = IwmColors.BrandInk,
                        )
                        Text(
                            text = formatDop(maxSuggested, 0),
                            fontSize = 14.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = IwmColors.BrandInk,
                            style = TextStyle(fontFeatureSettings = "tnum"),
                        )
                    }
                }
            }

            if (report.paymentBehavior.summary.isNotBlank()) {
                Spacer(Modifier.height(10.dp))
                Text(
                    text = report.paymentBehavior.summary,
                    fontSize = 12.5.sp,
                    color = IwmColors.TextSecondary,
                )
            }
        }

        if (report.riskAlerts.isNotEmpty()) {
            PolymetCard(padding = 16.dp) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Warning,
                        contentDescription = null,
                        tint = IwmColors.WarningInk,
                        modifier = Modifier.size(18.dp),
                    )
                    Text(
                        text = "Alertas de riesgo (${report.riskAlerts.size})",
                        fontSize = 14.5.sp,
                        fontWeight = FontWeight.Bold,
                        color = IwmColors.TextPrimary,
                    )
                }
                Spacer(Modifier.height(10.dp))
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    report.riskAlerts.forEach { alert ->
                        val (bg, ink) = when (alert.severity.uppercase()) {
                            "HIGH", "CRITICAL" -> IwmColors.DangerBg to IwmColors.DangerInk
                            "MEDIUM" -> IwmColors.WarningBg to IwmColors.WarningInk
                            else -> IwmColors.InfoBg to IwmColors.InfoInk
                        }
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = bg,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = alert.message,
                                fontSize = 12.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = ink,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp),
                            )
                        }
                    }
                }
            }
        } else {
            PolymetCard(padding = 16.dp) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Shield,
                        contentDescription = null,
                        tint = IwmColors.SuccessInk,
                        modifier = Modifier.size(20.dp),
                    )
                    Text(
                        text = "Sin alertas de riesgo activas",
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = IwmColors.SuccessInk,
                    )
                }
            }
        }
    }
}

@Composable
private fun CreditMetricTile(
    label: String,
    value: String,
    modifier: Modifier = Modifier,
    valueColor: Color = IwmColors.TextPrimary,
) {
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = IwmColors.SurfaceSubtle,
        modifier = modifier,
    ) {
        Column(modifier = Modifier.padding(horizontal = 10.dp, vertical = 10.dp)) {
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
                fontSize = 14.sp,
                fontWeight = FontWeight.ExtraBold,
                color = valueColor,
                style = TextStyle(fontFeatureSettings = "tnum"),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun AddCardDialog(
    onDismiss: () -> Unit,
    onSubmit: (bank: String, last4: String, pin: String, onDone: (String?) -> Unit) -> Unit,
) {
    var bank by remember { mutableStateOf("") }
    var last4 by remember { mutableStateOf("") }
    var pin by remember { mutableStateOf("") }
    var showPin by remember { mutableStateOf(false) }
    var isSubmitting by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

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
                .padding(horizontal = 20.dp),
        ) {
            Column(
                modifier = Modifier
                    .verticalScroll(rememberScrollState())
                    .padding(20.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = "Agregar tarjeta",
                        fontSize = 18.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = IwmColors.TextPrimary,
                        modifier = Modifier.weight(1f),
                    )
                    IconButton(onClick = { if (!isSubmitting) onDismiss() }) {
                        Icon(Icons.Rounded.Close, contentDescription = "Cerrar", tint = IwmColors.TextMuted)
                    }
                }

                Spacer(Modifier.height(8.dp))

                if (!error.isNullOrBlank()) {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = IwmColors.DangerBg,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(bottom = 12.dp),
                    ) {
                        Text(
                            text = error.orEmpty(),
                            color = IwmColors.DangerInk,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(10.dp),
                        )
                    }
                }

                OutlinedTextField(
                    value = bank,
                    onValueChange = { bank = it; error = null },
                    label = { Text("Banco *", fontSize = 12.sp) },
                    placeholder = { Text("Banreservas, Popular, BHD...") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words),
                    shape = RoundedCornerShape(14.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = IwmColors.ActionPrimary,
                        unfocusedBorderColor = IwmColors.BorderSoft,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                )

                Spacer(Modifier.height(10.dp))

                OutlinedTextField(
                    value = last4,
                    onValueChange = { input ->
                        last4 = input.filter { it.isDigit() }.take(4)
                        error = null
                    },
                    label = { Text("Últimos 4 dígitos *", fontSize = 12.sp) },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    shape = RoundedCornerShape(14.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = IwmColors.ActionPrimary,
                        unfocusedBorderColor = IwmColors.BorderSoft,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                )

                Spacer(Modifier.height(10.dp))

                OutlinedTextField(
                    value = pin,
                    onValueChange = { input -> pin = input.filter { it.isDigit() }.take(8) },
                    label = { Text("PIN de tarjeta (opcional)", fontSize = 12.sp) },
                    singleLine = true,
                    visualTransformation = if (showPin) VisualTransformation.None else PasswordVisualTransformation(),
                    trailingIcon = {
                        IconButton(onClick = { showPin = !showPin }) {
                            Icon(
                                imageVector = if (showPin) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                                contentDescription = if (showPin) "Ocultar PIN" else "Mostrar PIN",
                                tint = IwmColors.TextMuted,
                            )
                        }
                    },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                    shape = RoundedCornerShape(14.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = IwmColors.ActionPrimary,
                        unfocusedBorderColor = IwmColors.BorderSoft,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                )

                Spacer(Modifier.height(18.dp))

                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    PolymetSecondaryButton(
                        text = "Cancelar",
                        onClick = onDismiss,
                        enabled = !isSubmitting,
                        modifier = Modifier.weight(1f),
                    )
                    PolymetPrimaryButton(
                        text = "Guardar",
                        loading = isSubmitting,
                        onClick = {
                            if (bank.trim().isBlank()) {
                                error = "Ingresa el nombre del banco."
                                return@PolymetPrimaryButton
                            }
                            if (last4.length != 4) {
                                error = "Ingresa exactamente los últimos 4 dígitos."
                                return@PolymetPrimaryButton
                            }
                            isSubmitting = true
                            error = null
                            onSubmit(bank.trim(), last4, pin.trim()) { err ->
                                isSubmitting = false
                                if (err != null) error = err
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
private fun UploadDocumentDialog(
    onDismiss: () -> Unit,
    onUpload: (name: String, category: String, onDone: (String?) -> Unit) -> Unit,
) {
    var docName by remember { mutableStateOf("Foto documento") }
    var selectedCategory by remember { mutableStateOf("CEDULA") }
    var isUploading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    Dialog(
        onDismissRequest = { if (!isUploading) onDismiss() },
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            shape = RoundedCornerShape(26.dp),
            color = IwmColors.Card,
            shadowElevation = 8.dp,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp),
        ) {
            Column(modifier = Modifier.padding(20.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        modifier = Modifier
                            .size(40.dp)
                            .clip(CircleShape)
                            .background(IwmColors.VioletBg),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.UploadFile,
                            contentDescription = null,
                            tint = IwmColors.VioletInk,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                    Spacer(Modifier.width(12.dp))
                    Text(
                        text = "Guardar documento",
                        fontSize = 18.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = IwmColors.TextPrimary,
                        modifier = Modifier.weight(1f),
                    )
                }

                Spacer(Modifier.height(14.dp))

                if (!error.isNullOrBlank()) {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = IwmColors.DangerBg,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(bottom = 10.dp),
                    ) {
                        Text(
                            text = error.orEmpty(),
                            color = IwmColors.DangerInk,
                            fontSize = 12.sp,
                            modifier = Modifier.padding(10.dp),
                        )
                    }
                }

                OutlinedTextField(
                    value = docName,
                    onValueChange = { docName = it; error = null },
                    label = { Text("Nombre del documento", fontSize = 12.sp) },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = IwmColors.ActionPrimary,
                        unfocusedBorderColor = IwmColors.BorderSoft,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                )

                Spacer(Modifier.height(12.dp))

                Text(
                    text = "Tipo",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = IwmColors.TextSecondary,
                )
                Spacer(Modifier.height(8.dp))

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    documentCategories.forEach { (value, label) ->
                        FilterPillChip(
                            label = label,
                            selected = selectedCategory == value,
                            onClick = { selectedCategory = value },
                        )
                    }
                }

                Spacer(Modifier.height(18.dp))

                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    PolymetSecondaryButton(
                        text = "Descartar",
                        onClick = onDismiss,
                        enabled = !isUploading,
                        modifier = Modifier.weight(1f),
                    )
                    PolymetPrimaryButton(
                        text = "Subir",
                        icon = Icons.Rounded.UploadFile,
                        loading = isUploading,
                        onClick = {
                            val cleanName = docName.trim()
                            if (cleanName.isBlank()) {
                                error = "Escribe un nombre para el documento."
                                return@PolymetPrimaryButton
                            }
                            isUploading = true
                            error = null
                            onUpload(cleanName, selectedCategory) { err ->
                                isUploading = false
                                if (err != null) error = err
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
private fun RevealCardPinDialog(
    card: ClientCardSummary,
    onDismiss: () -> Unit,
    onReveal: suspend (accessPin: String) -> com.inversioneswilliansmarte.app.data.RevealPinResponse,
) {
    val context = LocalContext.current
    val clipboard = LocalClipboardManager.current
    val scope = rememberCoroutineScope()

    var accessPin by remember { mutableStateOf("") }
    var isLoading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var revealedPin by remember { mutableStateOf<String?>(null) }
    var remainingSeconds by remember { mutableIntStateOf(0) }

    LaunchedEffect(revealedPin) {
        if (revealedPin != null && remainingSeconds > 0) {
            while (remainingSeconds > 0) {
                delay(1000)
                remainingSeconds--
            }
            revealedPin = null
        }
    }

    Dialog(
        onDismissRequest = {
            revealedPin = null
            onDismiss()
        },
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            shape = RoundedCornerShape(26.dp),
            color = IwmColors.Card,
            shadowElevation = 8.dp,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp),
        ) {
            Column(
                modifier = Modifier.padding(22.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Box(
                    modifier = Modifier
                        .size(48.dp)
                        .clip(CircleShape)
                        .background(IwmColors.PrimarySoft),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Lock,
                        contentDescription = null,
                        tint = IwmColors.BrandInk,
                        modifier = Modifier.size(22.dp),
                    )
                }

                Spacer(Modifier.height(12.dp))

                Text(
                    text = "${card.bank} •••• ${card.last4}",
                    fontSize = 17.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = IwmColors.TextPrimary,
                    textAlign = TextAlign.Center,
                )

                Spacer(Modifier.height(4.dp))

                if (revealedPin == null) {
                    Text(
                        text = "Ingresa el código de acceso de la bóveda para ver el PIN.",
                        fontSize = 12.5.sp,
                        color = IwmColors.TextSecondary,
                        textAlign = TextAlign.Center,
                    )

                    Spacer(Modifier.height(14.dp))

                    if (!error.isNullOrBlank()) {
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = IwmColors.DangerBg,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(bottom = 10.dp),
                        ) {
                            Text(
                                text = error.orEmpty(),
                                color = IwmColors.DangerInk,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                textAlign = TextAlign.Center,
                                modifier = Modifier.padding(10.dp),
                            )
                        }
                    }

                    OutlinedTextField(
                        value = accessPin,
                        onValueChange = { accessPin = it; error = null },
                        label = { Text("PIN de acceso", fontSize = 12.sp) },
                        singleLine = true,
                        visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                        shape = RoundedCornerShape(14.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = IwmColors.ActionPrimary,
                            unfocusedBorderColor = IwmColors.BorderSoft,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    )

                    Spacer(Modifier.height(18.dp))

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        PolymetSecondaryButton(
                            text = "Cancelar",
                            onClick = onDismiss,
                            enabled = !isLoading,
                            modifier = Modifier.weight(1f),
                        )
                        PolymetPrimaryButton(
                            text = "Ver PIN",
                            loading = isLoading,
                            onClick = {
                                if (accessPin.isBlank()) {
                                    error = "Ingresa tu PIN de acceso."
                                    return@PolymetPrimaryButton
                                }
                                isLoading = true
                                error = null
                                scope.launch {
                                    try {
                                        val res = onReveal(accessPin.trim())
                                        if (res.pin.isBlank()) {
                                            error = "No se encontró un PIN para esta tarjeta."
                                        } else {
                                            remainingSeconds = res.expiresInSeconds.coerceAtLeast(10)
                                            revealedPin = res.pin
                                        }
                                    } catch (cancelled: CancellationException) {
                                        throw cancelled
                                    } catch (e: Exception) {
                                        error = e.message ?: "PIN de acceso incorrecto."
                                    } finally {
                                        isLoading = false
                                    }
                                }
                            },
                            modifier = Modifier.weight(1f),
                        )
                    }
                } else {
                    Text(
                        text = "Se ocultará automáticamente en ${remainingSeconds}s",
                        fontSize = 12.sp,
                        color = IwmColors.WarningInk,
                        fontWeight = FontWeight.SemiBold,
                    )

                    Spacer(Modifier.height(16.dp))

                    Surface(
                        shape = RoundedCornerShape(18.dp),
                        color = IwmColors.PrimarySoft,
                        border = BorderStroke(1.dp, IwmColors.PrimaryBorder),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 18.dp, horizontal = 16.dp),
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = revealedPin.orEmpty().toCharArray().joinToString("  "),
                                fontSize = 30.sp,
                                fontWeight = FontWeight.ExtraBold,
                                fontFamily = FontFamily.Monospace,
                                color = IwmColors.BrandInk,
                                style = TextStyle(fontFeatureSettings = "tnum"),
                            )
                        }
                    }

                    Spacer(Modifier.height(18.dp))

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        PolymetSecondaryButton(
                            text = "Copiar",
                            icon = Icons.Rounded.ContentCopy,
                            onClick = {
                                clipboard.setText(AnnotatedString(revealedPin.orEmpty()))
                                Toast.makeText(context, "PIN copiado", Toast.LENGTH_SHORT).show()
                            },
                            modifier = Modifier.weight(1f),
                        )
                        PolymetPrimaryButton(
                            text = "Cerrar",
                            onClick = {
                                revealedPin = null
                                onDismiss()
                            },
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
        }
    }
}
