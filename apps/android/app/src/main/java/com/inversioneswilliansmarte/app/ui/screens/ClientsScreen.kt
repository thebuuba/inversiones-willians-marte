package com.inversioneswilliansmarte.app.ui.screens

import android.widget.Toast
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Badge
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.PersonAdd
import androidx.compose.material.icons.rounded.Phone
import androidx.compose.material.icons.rounded.Refresh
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.inversioneswilliansmarte.app.data.ClientListItem
import com.inversioneswilliansmarte.app.data.IwmApiClient
import com.inversioneswilliansmarte.app.ui.components.EmptyState
import com.inversioneswilliansmarte.app.ui.components.ErrorState
import com.inversioneswilliansmarte.app.ui.components.FilterPillChip
import com.inversioneswilliansmarte.app.ui.components.LoadingState
import com.inversioneswilliansmarte.app.ui.components.PolymetCard
import com.inversioneswilliansmarte.app.ui.components.PolymetPrimaryButton
import com.inversioneswilliansmarte.app.ui.components.PolymetSearchBar
import com.inversioneswilliansmarte.app.ui.components.PolymetSecondaryButton
import com.inversioneswilliansmarte.app.ui.components.PolymetTopBar
import com.inversioneswilliansmarte.app.ui.components.StatusPill
import com.inversioneswilliansmarte.app.ui.components.formatDop
import com.inversioneswilliansmarte.app.ui.components.initialsOf
import com.inversioneswilliansmarte.app.ui.components.loanStatusBadgeColors
import com.inversioneswilliansmarte.app.ui.theme.IwmColors
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private val clientFilters = listOf(
    "Todos" to "ALL",
    "Al día" to "CURRENT",
    "Próximos" to "UPCOMING",
    "Atraso" to "OVERDUE",
    "Sin préstamos" to "NO_LOANS",
)

@Composable
fun ClientsScreen(
    api: IwmApiClient,
    onOpenClient: (Int) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val syncRevision by api.syncRevision.collectAsState()
    val currentUser by api.session.userFlow.collectAsState()
    val canCreateClient = remember(currentUser) { api.session.can("clients.create") }

    var searchQuery by remember { mutableStateOf("") }
    var selectedFilter by remember { mutableStateOf("ALL") }
    var refreshTick by remember { mutableIntStateOf(0) }

    var clients by remember { mutableStateOf<List<ClientListItem>>(emptyList()) }
    var totalCount by remember { mutableIntStateOf(0) }
    var isLoading by remember { mutableStateOf(true) }
    var errorMessage by remember { mutableStateOf<String?>(null) }

    var showCreateDialog by remember { mutableStateOf(false) }

    LaunchedEffect(searchQuery, selectedFilter, refreshTick) {
        if (searchQuery.isNotBlank()) {
            delay(280)
        }
        isLoading = true
        errorMessage = null
        try {
            val response = api.getClients(
                search = searchQuery.trim().ifBlank { null },
                filter = selectedFilter,
                take = 100,
            )
            clients = response.data
            totalCount = response.total
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (e: Exception) {
            errorMessage = e.message ?: "Error al cargar los clientes."
        } finally {
            isLoading = false
        }
    }

    LaunchedEffect(syncRevision) {
        if (syncRevision <= 0) return@LaunchedEffect
        val hadData = clients.isNotEmpty()
        val hadError = errorMessage != null
        if (!hadData) isLoading = true
        if (hadError) errorMessage = null
        try {
            val response = api.getClients(
                search = searchQuery.trim().ifBlank { null },
                filter = selectedFilter,
                take = 100,
            )
            clients = response.data
            totalCount = response.total
            errorMessage = null
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (e: Exception) {
            if (!hadData || hadError) {
                errorMessage = e.message ?: "Error al cargar los clientes."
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
            title = "Clientes",
            subtitle = if (!isLoading && errorMessage == null) {
                if (totalCount > 0) "$totalCount registrado${if (totalCount == 1) "" else "s"}" else "Directorio de cartera"
            } else null,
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
                        contentDescription = "Actualizar clientes",
                        tint = IwmColors.TextSecondary,
                        modifier = Modifier.size(20.dp),
                    )
                }
                if (canCreateClient) {
                    IconButton(
                        onClick = { showCreateDialog = true },
                        modifier = Modifier
                            .size(44.dp)
                            .clip(CircleShape)
                            .background(IwmColors.ActionPrimary),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Add,
                            contentDescription = "Nuevo cliente",
                            tint = Color.White,
                            modifier = Modifier.size(22.dp),
                        )
                    }
                }
            },
        )

        PolymetSearchBar(
            value = searchQuery,
            onValueChange = { searchQuery = it },
            placeholder = "Buscar por nombre, cédula o teléfono...",
            modifier = Modifier.padding(horizontal = 16.dp),
        )

        Spacer(Modifier.height(10.dp))

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            clientFilters.forEach { (label, value) ->
                FilterPillChip(
                    label = label,
                    selected = selectedFilter == value,
                    onClick = { selectedFilter = value },
                )
            }
        }

        Spacer(Modifier.height(12.dp))

        when {
            isLoading && clients.isEmpty() -> {
                LoadingState(message = "Cargando clientes...")
            }

            errorMessage != null && clients.isEmpty() -> {
                ErrorState(
                    message = errorMessage.orEmpty(),
                    onRetry = { refreshTick++ },
                )
            }

            clients.isEmpty() -> {
                EmptyState(
                    title = if (searchQuery.isNotBlank()) "Sin resultados" else "No hay clientes en este filtro",
                    subtitle = if (searchQuery.isNotBlank()) {
                        "Intenta buscar con otro nombre, teléfono o cédula."
                    } else {
                        "Crea un cliente nuevo con el botón +."
                    },
                )
            }

            else -> {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 28.dp),
                ) {
                    if (isLoading) {
                        item(key = "sync_hint") {
                            Text(
                                text = "Actualizando...",
                                fontSize = 11.5.sp,
                                color = IwmColors.BrandInk,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.padding(start = 6.dp, bottom = 8.dp),
                            )
                        }
                    }

                    if (!errorMessage.isNullOrBlank()) {
                        item(key = "inline_error") {
                            Surface(
                                shape = RoundedCornerShape(14.dp),
                                color = IwmColors.DangerBg,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(bottom = 10.dp),
                            ) {
                                Text(
                                    text = errorMessage.orEmpty(),
                                    color = IwmColors.DangerInk,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Medium,
                                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                                )
                            }
                        }
                    }

                    item(key = "unified_clients_card") {
                        PolymetCard(padding = 0.dp) {
                            clients.forEachIndexed { index, client ->
                                ClientListRow(
                                    client = client,
                                    onClick = { onOpenClient(client.id) },
                                )
                                if (index < clients.lastIndex) {
                                    HorizontalDivider(
                                        color = IwmColors.BorderSoft.copy(alpha = 0.7f),
                                        thickness = 1.dp,
                                        modifier = Modifier.padding(start = 74.dp, end = 16.dp),
                                    )
                                }
                            }
                        }
                    }

                    if (totalCount > clients.size) {
                        item(key = "more_hint") {
                            Text(
                                text = "Mostrando ${clients.size} de $totalCount clientes. Usa el buscador para filtrar.",
                                fontSize = 11.5.sp,
                                color = IwmColors.TextMuted,
                                modifier = Modifier.padding(top = 10.dp, start = 6.dp, end = 6.dp),
                            )
                        }
                    }
                }
            }
        }
    }

    if (showCreateDialog) {
        CreateClientDialog(
            onDismiss = { showCreateDialog = false },
            onSubmit = { firstName, lastName, identification, phone, address, workplace, notes, onDone ->
                scope.launch {
                    try {
                        val created = api.createClient(
                            firstName = firstName,
                            lastName = lastName,
                            identification = identification,
                            phone = phone,
                            address = address,
                            workplace = workplace,
                            notes = notes,
                        )
                        showCreateDialog = false
                        Toast.makeText(
                            context,
                            "Cliente ${created.fullName} creado correctamente.",
                            Toast.LENGTH_SHORT,
                        ).show()
                        refreshTick++
                        onDone(null)
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (e: Exception) {
                        onDone(e.message ?: "No se pudo crear el cliente.")
                    }
                }
            },
        )
    }
}

@Composable
private fun ClientListRow(
    client: ClientListItem,
    onClick: () -> Unit,
) {
    val (statusLabel, statusBg, statusInk) = loanStatusBadgeColors(
        client.collectionStatus ?: client.loanStatus
    )
    val isOverdue = (client.collectionStatus ?: client.loanStatus)
        .uppercase() in setOf("OVERDUE", "LATE", "EXPIRED")

    val avatarBg = when {
        isOverdue -> IwmColors.DangerBg
        client.activeLoans > 0 -> IwmColors.PrimarySoft
        else -> IwmColors.SurfaceMuted
    }
    val avatarInk = when {
        isOverdue -> IwmColors.DangerInk
        client.activeLoans > 0 -> IwmColors.BrandInk
        else -> IwmColors.TextSecondary
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier
                .size(46.dp)
                .clip(CircleShape)
                .background(avatarBg),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = initialsOf(client.fullName),
                color = avatarInk,
                fontSize = 15.sp,
                fontWeight = FontWeight.ExtraBold,
            )
        }

        Spacer(Modifier.width(12.dp))

        Column(modifier = Modifier.weight(1f)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    text = client.fullName.ifBlank { "Cliente #${client.id}" },
                    fontSize = 14.5.sp,
                    fontWeight = FontWeight.Bold,
                    color = IwmColors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
            }

            Spacer(Modifier.height(3.dp))

            val metaParts = buildList {
                client.phone?.takeIf { it.isNotBlank() }?.let { add(it.trim()) }
                client.identification?.takeIf { it.isNotBlank() }?.let { add(it.trim()) }
            }
            if (metaParts.isNotEmpty()) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Icon(
                        imageVector = if (!client.phone.isNullOrBlank()) Icons.Rounded.Phone else Icons.Rounded.Badge,
                        contentDescription = null,
                        tint = IwmColors.TextMuted,
                        modifier = Modifier.size(12.dp),
                    )
                    Text(
                        text = metaParts.joinToString(" · "),
                        fontSize = 12.sp,
                        color = IwmColors.TextSecondary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            } else {
                Text(
                    text = "Sin teléfono ni cédula",
                    fontSize = 11.5.sp,
                    color = IwmColors.TextMuted,
                    maxLines = 1,
                )
            }

            Spacer(Modifier.height(6.dp))

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                StatusPill(
                    text = statusLabel,
                    backgroundColor = statusBg,
                    textColor = statusInk,
                )
                Text(
                    text = when {
                        client.activeLoans == 1 -> "1 préstamo activo"
                        client.activeLoans > 1 -> "${client.activeLoans} préstamos activos"
                        else -> "Sin activos"
                    },
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Medium,
                    color = IwmColors.TextMuted,
                    maxLines = 1,
                )
            }
        }

        Spacer(Modifier.width(10.dp))

        Column(horizontalAlignment = Alignment.End) {
            Text(
                text = formatDop(client.balance),
                fontSize = 13.5.sp,
                fontWeight = FontWeight.ExtraBold,
                color = if (client.balance > 0.0) IwmColors.TextPrimary else IwmColors.TextMuted,
                style = TextStyle(fontFeatureSettings = "tnum"),
                maxLines = 1,
            )
            if (client.daysOverdue > 0) {
                Spacer(Modifier.height(2.dp))
                Text(
                    text = "${client.daysOverdue}d atraso",
                    fontSize = 10.5.sp,
                    fontWeight = FontWeight.Bold,
                    color = IwmColors.DangerInk,
                    style = TextStyle(fontFeatureSettings = "tnum"),
                )
            }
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
private fun CreateClientDialog(
    onDismiss: () -> Unit,
    onSubmit: (
        firstName: String,
        lastName: String,
        identification: String,
        phone: String,
        address: String,
        workplace: String,
        notes: String,
        onDone: (String?) -> Unit,
    ) -> Unit,
) {
    var firstName by remember { mutableStateOf("") }
    var lastName by remember { mutableStateOf("") }
    var identification by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var address by remember { mutableStateOf("") }
    var workplace by remember { mutableStateOf("") }
    var notes by remember { mutableStateOf("") }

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
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(
                        modifier = Modifier
                            .size(40.dp)
                            .clip(CircleShape)
                            .background(IwmColors.PrimarySoft),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.PersonAdd,
                            contentDescription = null,
                            tint = IwmColors.BrandInk,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                    Spacer(Modifier.width(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Nuevo cliente",
                            fontSize = 18.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = IwmColors.TextPrimary,
                        )
                        Text(
                            text = "Completa los datos básicos de contacto",
                            fontSize = 12.sp,
                            color = IwmColors.TextMuted,
                        )
                    }
                    IconButton(
                        onClick = { if (!isSubmitting) onDismiss() },
                        modifier = Modifier.size(36.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Close,
                            contentDescription = "Cerrar",
                            tint = IwmColors.TextMuted,
                        )
                    }
                }

                Spacer(Modifier.height(16.dp))

                if (!formError.isNullOrBlank()) {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = IwmColors.DangerBg,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(bottom = 12.dp),
                    ) {
                        Text(
                            text = formError.orEmpty(),
                            color = IwmColors.DangerInk,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp),
                        )
                    }
                }

                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    ClientFormField(
                        value = firstName,
                        onValueChange = { firstName = it; formError = null },
                        label = "Nombre *",
                        modifier = Modifier.weight(1f),
                        capitalization = KeyboardCapitalization.Words,
                    )
                    ClientFormField(
                        value = lastName,
                        onValueChange = { lastName = it; formError = null },
                        label = "Apellido *",
                        modifier = Modifier.weight(1f),
                        capitalization = KeyboardCapitalization.Words,
                    )
                }

                Spacer(Modifier.height(10.dp))

                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    ClientFormField(
                        value = identification,
                        onValueChange = { identification = it },
                        label = "Cédula",
                        modifier = Modifier.weight(1f),
                        keyboardType = KeyboardType.Number,
                    )
                    ClientFormField(
                        value = phone,
                        onValueChange = { phone = it },
                        label = "Teléfono",
                        modifier = Modifier.weight(1f),
                        keyboardType = KeyboardType.Phone,
                    )
                }

                Spacer(Modifier.height(10.dp))

                ClientFormField(
                    value = address,
                    onValueChange = { address = it },
                    label = "Dirección",
                    capitalization = KeyboardCapitalization.Sentences,
                )

                Spacer(Modifier.height(10.dp))

                ClientFormField(
                    value = workplace,
                    onValueChange = { workplace = it },
                    label = "Lugar de trabajo",
                    capitalization = KeyboardCapitalization.Words,
                )

                Spacer(Modifier.height(10.dp))

                ClientFormField(
                    value = notes,
                    onValueChange = { notes = it },
                    label = "Notas (opcional)",
                    singleLine = false,
                    minLines = 2,
                    capitalization = KeyboardCapitalization.Sentences,
                )

                Spacer(Modifier.height(18.dp))

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    PolymetSecondaryButton(
                        text = "Cancelar",
                        onClick = onDismiss,
                        enabled = !isSubmitting,
                        modifier = Modifier.weight(1f),
                    )
                    PolymetPrimaryButton(
                        text = "Guardar cliente",
                        loading = isSubmitting,
                        onClick = {
                            val cleanFirst = firstName.trim()
                            val cleanLast = lastName.trim()
                            if (cleanFirst.isBlank() || cleanLast.isBlank()) {
                                formError = "Nombre y apellido son obligatorios."
                                return@PolymetPrimaryButton
                            }
                            isSubmitting = true
                            formError = null
                            onSubmit(
                                cleanFirst,
                                cleanLast,
                                identification.trim(),
                                phone.trim(),
                                address.trim(),
                                workplace.trim(),
                                notes.trim(),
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

@Composable
private fun ClientFormField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    singleLine: Boolean = true,
    minLines: Int = 1,
    keyboardType: KeyboardType = KeyboardType.Text,
    capitalization: KeyboardCapitalization = KeyboardCapitalization.None,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(label, fontSize = 12.sp) },
        singleLine = singleLine,
        minLines = minLines,
        keyboardOptions = KeyboardOptions(
            keyboardType = keyboardType,
            capitalization = capitalization,
        ),
        shape = RoundedCornerShape(14.dp),
        colors = OutlinedTextFieldDefaults.colors(
            focusedBorderColor = IwmColors.ActionPrimary,
            unfocusedBorderColor = IwmColors.BorderSoft,
            focusedContainerColor = IwmColors.SurfaceSubtle.copy(alpha = 0.45f),
            unfocusedContainerColor = IwmColors.SurfaceSubtle.copy(alpha = 0.45f),
            focusedLabelColor = IwmColors.BrandInk,
            unfocusedLabelColor = IwmColors.TextMuted,
            focusedTextColor = IwmColors.TextPrimary,
            unfocusedTextColor = IwmColors.TextPrimary,
        ),
        modifier = modifier.fillMaxWidth(),
    )
}
