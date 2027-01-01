package com.inversioneswilliansmarte.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

/**
 * Official Polymet IWM Design System palette for native Android.
 * Primary CTA fill matches Tailwind v4 emerald-500: oklch(69.6% 0.17 162.48) -> #10B981.
 * Hover/Pressed matches oklch(59.6% 0.145 163.225) -> #059669.
 */
object IwmColors {
    val ActionPrimary = Color(0xFF10B981)
    val ActionPrimaryPressed = Color(0xFF059669)
    val ActionForeground = Color(0xFFFFFFFF)

    val BrandInk = Color(0xFF0F766E)
    val PrimarySoft = Color(0xFFECFDF5)
    val PrimaryBorder = Color(0xFFA7F3D0)

    val Canvas = Color(0xFFF4F4FA)
    val Card = Color(0xFFFFFFFF)
    val SurfaceSubtle = Color(0xFFF4F5FA)
    val SurfaceMuted = Color(0xFFECEEF6)
    val BorderSoft = Color(0xFFE6E8F0)

    val TextPrimary = Color(0xFF201F36)
    val TextSecondary = Color(0xFF5A5975)
    val TextMuted = Color(0xFF83829E)

    // Semantic tones
    val SuccessBg = Color(0xFFDCFCE7)
    val SuccessInk = Color(0xFF15803D)

    val WarningBg = Color(0xFFFEF3C7)
    val WarningInk = Color(0xFFB45309)
    val WarningSolid = Color(0xFFFBBF24)
    val WarningSolidInk = Color(0xFF451A03)

    val DangerBg = Color(0xFFFFE4E6)
    val DangerInk = Color(0xFFBE123C)
    val DangerSolid = Color(0xFFE11D48)

    val InfoBg = Color(0xFFE0F2FE)
    val InfoInk = Color(0xFF0369A1)

    val VioletBg = Color(0xFFEDE9FE)
    val VioletInk = Color(0xFF6D28D9)
    val VioletHeroStart = Color(0xFF6D28D9)
    val VioletHeroEnd = Color(0xFF4F46E5)

    val EmeraldHeroStart = Color(0xFF059669)
    val EmeraldHeroEnd = Color(0xFF10B981)
}

private val LightColorScheme = lightColorScheme(
    primary = IwmColors.ActionPrimary,
    onPrimary = IwmColors.ActionForeground,
    primaryContainer = IwmColors.PrimarySoft,
    onPrimaryContainer = IwmColors.BrandInk,
    secondary = IwmColors.VioletInk,
    onSecondary = Color.White,
    secondaryContainer = IwmColors.VioletBg,
    onSecondaryContainer = IwmColors.VioletInk,
    background = IwmColors.Canvas,
    onBackground = IwmColors.TextPrimary,
    surface = IwmColors.Card,
    onSurface = IwmColors.TextPrimary,
    surfaceVariant = IwmColors.SurfaceSubtle,
    onSurfaceVariant = IwmColors.TextSecondary,
    outline = IwmColors.BorderSoft,
    error = IwmColors.DangerSolid,
    onError = Color.White,
    errorContainer = IwmColors.DangerBg,
    onErrorContainer = IwmColors.DangerInk,
)

private val IwmTypography = Typography(
    headlineLarge = TextStyle(
        fontWeight = FontWeight.ExtraBold,
        fontSize = 26.sp,
        lineHeight = 32.sp,
        letterSpacing = (-0.5).sp,
        color = IwmColors.TextPrimary,
    ),
    headlineSmall = TextStyle(
        fontWeight = FontWeight.Bold,
        fontSize = 20.sp,
        lineHeight = 26.sp,
        letterSpacing = (-0.3).sp,
        color = IwmColors.TextPrimary,
    ),
    titleMedium = TextStyle(
        fontWeight = FontWeight.Bold,
        fontSize = 15.sp,
        lineHeight = 20.sp,
        color = IwmColors.TextPrimary,
    ),
    bodyMedium = TextStyle(
        fontWeight = FontWeight.Medium,
        fontSize = 13.5.sp,
        lineHeight = 19.sp,
        color = IwmColors.TextPrimary,
    ),
    bodySmall = TextStyle(
        fontWeight = FontWeight.Normal,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        color = IwmColors.TextSecondary,
    ),
    labelMedium = TextStyle(
        fontWeight = FontWeight.SemiBold,
        fontSize = 11.5.sp,
        lineHeight = 15.sp,
        fontFeatureSettings = "tnum",
    ),
    labelSmall = TextStyle(
        fontWeight = FontWeight.Bold,
        fontSize = 10.5.sp,
        lineHeight = 14.sp,
        fontFeatureSettings = "tnum",
    ),
)

@Composable
fun IwmTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = LightColorScheme,
        typography = IwmTypography,
        content = content,
    )
}
