package com.inversioneswilliansmarte.app.ui.components

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.inversioneswilliansmarte.app.ui.theme.IwmColors
import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

private val dopFormatter2 = DecimalFormat("#,##0.00", DecimalFormatSymbols(Locale.US))
private val dopFormatter0 = DecimalFormat("#,##0", DecimalFormatSymbols(Locale.US))

fun formatDop(amount: Double, decimals: Int = 2): String {
    val safe = if (amount.isNaN() || amount.isInfinite()) 0.0 else amount
    val prefix = if (safe < 0) "-RD$ " else "RD$ "
    val formatted = if (decimals == 0) {
        dopFormatter0.format(kotlin.math.abs(safe))
    } else {
        dopFormatter2.format(kotlin.math.abs(safe))
    }
    return prefix + formatted
}

fun todayIsoDate(): String = LocalDate.now().format(DateTimeFormatter.ISO_LOCAL_DATE)

fun formatShortDate(raw: String?): String {
    if (raw.isNullOrBlank()) return "—"
    val datePart = raw.take(10)
    return try {
        val parsed = LocalDate.parse(datePart)
        val months = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")
        "${parsed.dayOfMonth} ${months[parsed.monthValue - 1]} ${parsed.year}"
    } catch (_: Exception) {
        datePart
    }
}

fun initialsOf(name: String): String {
    val parts = name.trim().split(Regex("\\s+")).filter { it.isNotBlank() }
    return when {
        parts.size >= 2 -> "${parts[0].first()}${parts[1].first()}".uppercase()
        parts.size == 1 -> parts[0].take(2).uppercase()
        else -> "IW"
    }
}

fun openDialer(context: Context, phone: String?) {
    val digits = phone?.filter { it.isDigit() || it == '+' }.orEmpty()
    if (digits.isBlank()) return
    runCatching {
        context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$digits")))
    }
}

fun openWhatsApp(context: Context, phone: String?, message: String? = null) {
    val raw = phone?.filter { it.isDigit() }.orEmpty()
    if (raw.isBlank()) return
    val normalized = if (raw.length == 10) "1$raw" else raw
    val encoded = if (!message.isNullOrBlank()) "?text=${Uri.encode(message)}" else ""
    runCatching {
        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/$normalized$encoded")))
    }
}

fun sharePlainText(context: Context, subject: String, text: String) {
    val intent = Intent(Intent.ACTION_SEND).apply {
        type = "text/plain"
        putExtra(Intent.EXTRA_SUBJECT, subject)
        putExtra(Intent.EXTRA_TEXT, text)
    }
    runCatching {
        context.startActivity(Intent.createChooser(intent, subject))
    }
}

@Composable
fun PolymetCard(
    modifier: Modifier = Modifier,
    padding: Dp = 16.dp,
    onClick: (() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val shape = RoundedCornerShape(24.dp)
    Surface(
        modifier = modifier
            .fillMaxWidth()
            .then(if (onClick != null) Modifier.clip(shape).clickable(onClick = onClick) else Modifier),
        shape = shape,
        color = IwmColors.Card,
        shadowElevation = 2.dp,
        border = BorderStroke(1.dp, IwmColors.BorderSoft.copy(alpha = 0.65f)),
    ) {
        Column(modifier = Modifier.padding(padding), content = content)
    }
}

@Composable
fun PolymetHeroCard(
    gradientColors: List<Color>,
    modifier: Modifier = Modifier,
    padding: Dp = 18.dp,
    onClick: (() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val shape = RoundedCornerShape(26.dp)
    Box(
        modifier = modifier
            .fillMaxWidth()
            .clip(shape)
            .background(Brush.linearGradient(gradientColors))
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .padding(padding),
    ) {
        Column(content = content)
    }
}

@Composable
fun PolymetPrimaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
    enabled: Boolean = true,
    loading: Boolean = false,
    containerColor: Color = IwmColors.ActionPrimary,
    contentColor: Color = IwmColors.ActionForeground,
    height: Dp = 44.dp,
) {
    Button(
        onClick = onClick,
        enabled = enabled && !loading,
        modifier = modifier.height(height),
        shape = RoundedCornerShape(999.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = containerColor,
            contentColor = contentColor,
            disabledContainerColor = containerColor.copy(alpha = 0.45f),
            disabledContentColor = contentColor.copy(alpha = 0.8f),
        ),
        contentPadding = PaddingValues(horizontal = 18.dp, vertical = 0.dp),
    ) {
        if (loading) {
            CircularProgressIndicator(
                modifier = Modifier.size(16.dp),
                strokeWidth = 2.dp,
                color = contentColor,
            )
            Spacer(Modifier.width(8.dp))
        } else if (icon != null) {
            Icon(icon, contentDescription = null, modifier = Modifier.size(17.dp))
            Spacer(Modifier.width(6.dp))
        }
        Text(
            text = text,
            fontSize = 13.sp,
            fontWeight = FontWeight.Bold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
fun PolymetSecondaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
    enabled: Boolean = true,
    height: Dp = 44.dp,
) {
    OutlinedButton(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier.height(height),
        shape = RoundedCornerShape(999.dp),
        border = BorderStroke(1.dp, IwmColors.BorderSoft),
        colors = ButtonDefaults.outlinedButtonColors(
            containerColor = IwmColors.Card,
            contentColor = IwmColors.TextSecondary,
        ),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 0.dp),
    ) {
        if (icon != null) {
            Icon(icon, contentDescription = null, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(6.dp))
        }
        Text(text = text, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
    }
}

@Composable
fun StatusPill(
    text: String,
    backgroundColor: Color,
    textColor: Color,
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(999.dp),
        color = backgroundColor,
    ) {
        Text(
            text = text,
            color = textColor,
            fontSize = 11.sp,
            fontWeight = FontWeight.Bold,
            maxLines = 1,
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
        )
    }
}

fun loanStatusBadgeColors(status: String?): Triple<String, Color, Color> = when (status?.uppercase()) {
    "CURRENT", "ACTIVE" -> Triple("Al día", IwmColors.SuccessBg, IwmColors.SuccessInk)
    "UPCOMING" -> Triple("Próximo", IwmColors.InfoBg, IwmColors.InfoInk)
    "PENDING" -> Triple("Pendiente", IwmColors.InfoBg, IwmColors.InfoInk)
    "LATE", "OVERDUE" -> Triple("Atrasado", IwmColors.WarningBg, IwmColors.WarningInk)
    "EXPIRED" -> Triple("Vencido", IwmColors.DangerBg, IwmColors.DangerInk)
    "PAID" -> Triple("Saldado", IwmColors.SurfaceMuted, IwmColors.TextSecondary)
    "WRITTEN_OFF" -> Triple("Incobrable", IwmColors.DangerBg, IwmColors.DangerInk)
    "NO_LOANS" -> Triple("Sin préstamos", IwmColors.SurfaceMuted, IwmColors.TextMuted)
    else -> Triple(status ?: "Activo", IwmColors.SurfaceMuted, IwmColors.TextSecondary)
}

@Composable
fun IconMedallion(
    icon: ImageVector,
    backgroundColor: Color,
    iconTint: Color,
    size: Dp = 40.dp,
    iconSize: Dp = 19.dp,
    onClick: (() -> Unit)? = null,
) {
    Box(
        modifier = Modifier
            .size(size)
            .clip(CircleShape)
            .background(backgroundColor)
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, contentDescription = null, tint = iconTint, modifier = Modifier.size(iconSize))
    }
}

@Composable
fun MoneyText(
    amount: Double,
    decimals: Int = 2,
    fontSize: TextUnit = 16.sp,
    color: Color = IwmColors.TextPrimary,
    fontWeight: FontWeight.Companion.() -> FontWeight = { ExtraBold },
    modifier: Modifier = Modifier,
) {
    Text(
        text = formatDop(amount, decimals),
        color = color,
        fontSize = fontSize,
        fontWeight = FontWeight.fontWeight(),
        style = androidx.compose.ui.text.TextStyle(fontFeatureSettings = "tnum"),
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
        modifier = modifier,
    )
}

@Composable
fun PolymetTopBar(
    title: String,
    subtitle: String? = null,
    onBack: (() -> Unit)? = null,
    actions: @Composable () -> Unit = {},
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (onBack != null) {
            IconButton(
                onClick = onBack,
                modifier = Modifier
                    .size(40.dp)
                    .clip(CircleShape)
                    .background(IwmColors.Card),
            ) {
                Icon(
                    Icons.AutoMirrored.Rounded.ArrowBack,
                    contentDescription = "Volver",
                    tint = IwmColors.TextPrimary,
                    modifier = Modifier.size(20.dp),
                )
            }
            Spacer(Modifier.width(12.dp))
        }
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                fontSize = 20.sp,
                fontWeight = FontWeight.ExtraBold,
                color = IwmColors.TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (!subtitle.isNullOrBlank()) {
                Text(
                    text = subtitle,
                    fontSize = 12.sp,
                    color = IwmColors.TextMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        Row(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            actions()
        }
    }
}

@Composable
fun PolymetSearchBar(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    modifier: Modifier = Modifier,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        placeholder = { Text(placeholder, fontSize = 13.sp, color = IwmColors.TextMuted) },
        leadingIcon = {
            Icon(Icons.Rounded.Search, contentDescription = null, tint = IwmColors.TextMuted, modifier = Modifier.size(19.dp))
        },
        trailingIcon = {
            if (value.isNotEmpty()) {
                IconButton(onClick = { onValueChange("") }) {
                    Icon(Icons.Rounded.Close, contentDescription = "Limpiar", tint = IwmColors.TextMuted, modifier = Modifier.size(17.dp))
                }
            }
        },
        singleLine = true,
        shape = RoundedCornerShape(999.dp),
        colors = OutlinedTextFieldDefaults.colors(
            focusedContainerColor = IwmColors.Card,
            unfocusedContainerColor = IwmColors.Card,
            focusedBorderColor = IwmColors.ActionPrimary,
            unfocusedBorderColor = IwmColors.BorderSoft,
            focusedTextColor = IwmColors.TextPrimary,
            unfocusedTextColor = IwmColors.TextPrimary,
        ),
        modifier = modifier.fillMaxWidth(),
    )
}

@Composable
fun FilterPillChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(999.dp),
        color = if (selected) IwmColors.ActionPrimary else IwmColors.Card,
        border = if (selected) null else BorderStroke(1.dp, IwmColors.BorderSoft),
        modifier = Modifier
            .clip(RoundedCornerShape(999.dp))
            .clickable(onClick = onClick),
    ) {
        Text(
            text = label,
            color = if (selected) IwmColors.ActionForeground else IwmColors.TextSecondary,
            fontSize = 12.sp,
            fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
            maxLines = 1,
            modifier = Modifier.padding(horizontal = 13.dp, vertical = 7.dp),
        )
    }
}

@Composable
fun LoadingState(message: String = "Cargando...") {
    Box(modifier = Modifier.fillMaxSize().padding(32.dp), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            CircularProgressIndicator(color = IwmColors.ActionPrimary, strokeWidth = 3.dp)
            Spacer(Modifier.height(12.dp))
            Text(message, fontSize = 13.sp, color = IwmColors.TextMuted, fontWeight = FontWeight.Medium)
        }
    }
}

@Composable
fun ErrorState(message: String, onRetry: () -> Unit) {
    Box(modifier = Modifier.fillMaxSize().padding(24.dp), contentAlignment = Alignment.Center) {
        PolymetCard(padding = 20.dp) {
            Text("No se pudo cargar", fontSize = 16.sp, fontWeight = FontWeight.Bold, color = IwmColors.DangerInk)
            Spacer(Modifier.height(6.dp))
            Text(message, fontSize = 13.sp, color = IwmColors.TextSecondary)
            Spacer(Modifier.height(16.dp))
            PolymetPrimaryButton(text = "Reintentar", icon = Icons.Rounded.Refresh, onClick = onRetry)
        }
    }
}

@Composable
fun EmptyState(title: String, subtitle: String? = null) {
    Box(modifier = Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
        PolymetCard(padding = 22.dp) {
            Text(title, fontSize = 15.sp, fontWeight = FontWeight.Bold, color = IwmColors.TextPrimary)
            if (!subtitle.isNullOrBlank()) {
                Spacer(Modifier.height(4.dp))
                Text(subtitle, fontSize = 12.5.sp, color = IwmColors.TextMuted)
            }
        }
    }
}
