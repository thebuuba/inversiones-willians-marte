import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

/// Official Polymet IWM Light Design System tokens for native iOS.
/// Primary CTA fill matches Tailwind v4 emerald-500: oklch(69.6% 0.17 162.48) -> #10B981.
public enum IwmPalette {
    public static let actionPrimary = Color(red: 0.063, green: 0.725, blue: 0.506)      // #10B981
    public static let actionPrimaryHover = Color(red: 0.020, green: 0.588, blue: 0.412) // #059669
    public static let actionForeground = Color.white

    public static let brandInk = Color(red: 0.059, green: 0.463, blue: 0.431)           // #0F766E
    public static let primarySoft = Color(red: 0.925, green: 0.992, blue: 0.961)        // #ECFDF5
    public static let primaryBorder = Color(red: 0.655, green: 0.953, blue: 0.816)      // #A7F3D0

    public static let canvas = Color(red: 0.957, green: 0.957, blue: 0.980)             // #F4F4FA
    public static let card = Color.white
    public static let surfaceSubtle = Color(red: 0.957, green: 0.961, blue: 0.980)      // #F4F5FA
    public static let surfaceMuted = Color(red: 0.925, green: 0.933, blue: 0.965)       // #ECEEF6
    public static let borderSoft = Color(red: 0.902, green: 0.910, blue: 0.941)         // #E6E8F0

    public static let textPrimary = Color(red: 0.125, green: 0.122, blue: 0.212)        // #201F36
    public static let textSecondary = Color(red: 0.353, green: 0.349, blue: 0.459)      // #5A5975
    public static let textMuted = Color(red: 0.514, green: 0.510, blue: 0.620)          // #83829E

    public static let successBg = Color(red: 0.863, green: 0.988, blue: 0.906)          // #DCFCE7
    public static let successInk = Color(red: 0.082, green: 0.502, blue: 0.239)         // #15803D

    public static let warningBg = Color(red: 0.996, green: 0.953, blue: 0.780)          // #FEF3C7
    public static let warningInk = Color(red: 0.706, green: 0.325, blue: 0.035)         // #B45309
    public static let warningSolid = Color(red: 0.984, green: 0.749, blue: 0.141)       // #FBBF24
    public static let warningSolidInk = Color(red: 0.271, green: 0.102, blue: 0.012)    // #451A03

    public static let dangerBg = Color(red: 1.0, green: 0.894, blue: 0.902)             // #FFE4E6
    public static let dangerInk = Color(red: 0.745, green: 0.071, blue: 0.235)          // #BE123C
    public static let dangerSolid = Color(red: 0.882, green: 0.114, blue: 0.282)        // #E11D48

    public static let infoBg = Color(red: 0.878, green: 0.949, blue: 0.996)             // #E0F2FE
    public static let infoInk = Color(red: 0.012, green: 0.412, blue: 0.631)            // #0369A1

    public static let violetBg = Color(red: 0.929, green: 0.914, blue: 0.996)           // #EDE9FE
    public static let violetInk = Color(red: 0.427, green: 0.157, blue: 0.851)          // #6D28D9
    public static let violetHeroStart = Color(red: 0.427, green: 0.157, blue: 0.851)    // #6D28D9
    public static let violetHeroEnd = Color(red: 0.310, green: 0.275, blue: 0.898)      // #4F46E5

    public static let emeraldHeroStart = Color(red: 0.020, green: 0.588, blue: 0.412)   // #059669
    public static let emeraldHeroEnd = Color(red: 0.063, green: 0.725, blue: 0.506)     // #10B981
}

public enum IwmFormat {
    public static func dop(_ value: Double, decimals: Int = 2) -> String {
        let safe = value.isFinite ? value : 0
        let prefix = safe < 0 ? "-RD$ " : "RD$ "
        let formatter = NumberFormatter()
        formatter.locale = Locale(identifier: "en_US")
        formatter.numberStyle = .decimal
        formatter.minimumFractionDigits = decimals
        formatter.maximumFractionDigits = decimals
        let formatted = formatter.string(from: NSNumber(value: abs(safe))) ?? "0"
        return prefix + formatted
    }

    public static func todayIso() -> String {
        isoDate(Date())
    }

    public static func isoDate(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.string(from: date)
    }

    public static func currentPeriodMonth() -> String {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(identifier: "America/Santo_Domingo") ?? .current
        formatter.dateFormat = "yyyy-MM"
        return formatter.string(from: Date())
    }

    public static func isFuturePeriodMonth(_ periodMonth: String?) -> Bool {
        guard let raw = periodMonth?.trimmingCharacters(in: .whitespacesAndNewlines),
              raw.count >= 7 else { return false }
        let target = String(raw.prefix(7))
        return target > currentPeriodMonth()
    }

    public static func shiftPeriodMonth(_ periodMonth: String, by deltaMonths: Int) -> String {
        let parts = periodMonth.split(separator: "-")
        guard parts.count == 2, let y = Int(parts[0]), let m = Int(parts[1]) else {
            return currentPeriodMonth()
        }
        let total = y * 12 + (m - 1) + deltaMonths
        let nextY = total / 12
        let nextM = ((total % 12) + 12) % 12 + 1
        return String(format: "%04d-%02d", nextY, nextM)
    }

    public static func formatPeriodMonth(_ periodMonth: String) -> String {
        let parts = periodMonth.split(separator: "-")
        guard parts.count == 2, let m = Int(parts[1]), (1...12).contains(m) else { return periodMonth }
        let names = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"]
        return "\(names[m - 1]) \(parts[0])"
    }

    public static func shortDate(_ raw: String?) -> String {
        guard let raw, !raw.isEmpty else { return "—" }
        let prefix = String(raw.prefix(10))
        let parts = prefix.split(separator: "-")
        guard parts.count == 3, let m = Int(parts[1]), (1...12).contains(m), let d = Int(parts[2]) else {
            return prefix
        }
        let months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]
        return "\(d) \(months[m - 1]) \(parts[0])"
    }

    public static func initials(_ name: String) -> String {
        let parts = name.split(whereSeparator: { $0.isWhitespace })
        if parts.count >= 2 {
            return "\(parts[0].prefix(1))\(parts[1].prefix(1))".uppercased()
        }
        let firstTwo = String(name.prefix(2)).uppercased()
        return firstTwo.isEmpty ? "IW" : firstTwo
    }

    public static func interestTypeLabel(_ raw: String?) -> String {
        switch raw?.uppercased() {
        case "FIXED", "SIMPLE": "Tasa fija"
        case "INDEFINITE": "Indefinido"
        case "REDUCING": "Disminuyendo"
        default: "Tasa fija"
        }
    }

    public static func paymentFrequencyLabel(_ raw: String?) -> String {
        switch raw?.uppercased() {
        case "MONTHLY": "Mensual"
        case "BIWEEKLY": "Quincenal"
        case "WEEKLY": "Semanal"
        default: "Mensual"
        }
    }

    public static func loanStatus(_ raw: String?) -> (label: String, bg: Color, fg: Color) {
        switch raw?.uppercased() {
        case "CURRENT", "ACTIVE": ("Al día", IwmPalette.successBg, IwmPalette.successInk)
        case "UPCOMING": ("Próximo", IwmPalette.infoBg, IwmPalette.infoInk)
        case "PENDING": ("Pendiente", IwmPalette.infoBg, IwmPalette.infoInk)
        case "LATE", "OVERDUE": ("Atrasado", IwmPalette.warningBg, IwmPalette.warningInk)
        case "EXPIRED": ("Vencido", IwmPalette.dangerBg, IwmPalette.dangerInk)
        case "PAID": ("Saldado", IwmPalette.surfaceMuted, IwmPalette.textSecondary)
        case "WRITTEN_OFF": ("Incobrable", IwmPalette.dangerBg, IwmPalette.dangerInk)
        case "NO_LOANS": ("Sin préstamos", IwmPalette.surfaceMuted, IwmPalette.textMuted)
        default: (raw ?? "Activo", IwmPalette.surfaceMuted, IwmPalette.textSecondary)
        }
    }
}

public enum IwmIntents {
    @MainActor
    public static func call(_ phone: String?) {
        guard let phone else { return }
        let digits = phone.filter { $0.isNumber || $0 == "+" }
        guard !digits.isEmpty, let url = URL(string: "tel://\(digits)") else { return }
#if canImport(UIKit)
        UIApplication.shared.open(url)
#endif
    }

    @MainActor
    public static func whatsApp(_ phone: String?, message: String? = nil) {
        guard let phone else { return }
        let raw = phone.filter { $0.isNumber }
        guard !raw.isEmpty else { return }
        let normalized = raw.count == 10 ? "1\(raw)" : raw
        var link = "https://wa.me/\(normalized)"
        if let message, !message.isEmpty, let encoded = message.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) {
            link += "?text=\(encoded)"
        }
        guard let url = URL(string: link) else { return }
#if canImport(UIKit)
        UIApplication.shared.open(url)
#endif
    }

    @MainActor
    public static func shareText(_ text: String) {
#if canImport(UIKit)
        guard let scene = UIApplication.shared.connectedScenes.first as? UIWindowScene,
              let root = scene.windows.first(where: { $0.isKeyWindow })?.rootViewController else { return }
        var top = root
        while let presented = top.presentedViewController { top = presented }
        let vc = UIActivityViewController(activityItems: [text], applicationActivities: nil)
        top.present(vc, animated: true)
#endif
    }
}

// MARK: - Polymet UI Components

public struct PolymetCard<Content: View>: View {
    var padding: CGFloat = 16
    var cornerRadius: CGFloat = 24
    let content: () -> Content

    public init(padding: CGFloat = 16, cornerRadius: CGFloat = 24, @ViewBuilder content: @escaping () -> Content) {
        self.padding = padding
        self.cornerRadius = cornerRadius
        self.content = content
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            content()
        }
        .padding(padding)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(IwmPalette.card, in: RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                .stroke(IwmPalette.borderSoft.opacity(0.7), lineWidth: 1)
        }
        .shadow(color: IwmPalette.textPrimary.opacity(0.035), radius: 10, y: 3)
    }
}

public struct PolymetHeroCard<Content: View>: View {
    let colors: [Color]
    var padding: CGFloat = 18
    let content: () -> Content

    public init(colors: [Color], padding: CGFloat = 18, @ViewBuilder content: @escaping () -> Content) {
        self.colors = colors
        self.padding = padding
        self.content = content
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            content()
        }
        .padding(padding)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            LinearGradient(colors: colors, startPoint: .topLeading, endPoint: .bottomTrailing),
            in: RoundedRectangle(cornerRadius: 26, style: .continuous)
        )
        .shadow(color: (colors.first ?? IwmPalette.actionPrimary).opacity(0.24), radius: 12, y: 5)
    }
}

public struct PolymetMedallion: View {
    let symbol: String
    let background: Color
    let tint: Color
    var size: CGFloat = 40

    public init(symbol: String, background: Color, tint: Color, size: CGFloat = 40) {
        self.symbol = symbol
        self.background = background
        self.tint = tint
        self.size = size
    }

    public var body: some View {
        Image(systemName: symbol)
            .font(.system(size: size * 0.44, weight: .semibold))
            .foregroundStyle(tint)
            .frame(width: size, height: size)
            .background(background, in: Circle())
    }
}

public struct PolymetStatusPill: View {
    let text: String
    let background: Color
    let foreground: Color

    public init(_ text: String, background: Color, foreground: Color) {
        self.text = text
        self.background = background
        self.foreground = foreground
    }

    public var body: some View {
        Text(text)
            .font(.caption2.weight(.bold))
            .foregroundStyle(foreground)
            .lineLimit(1)
            .padding(.horizontal, 10)
            .padding(.vertical, 4)
            .background(background, in: Capsule())
    }
}

public struct PolymetPrimaryButton: View {
    let title: String
    var symbol: String? = nil
    var background: Color = IwmPalette.actionPrimary
    var foreground: Color = IwmPalette.actionForeground
    var height: CGFloat = 44
    var isLoading: Bool = false
    var isDisabled: Bool = false
    let action: () -> Void

    public init(
        _ title: String,
        symbol: String? = nil,
        background: Color = IwmPalette.actionPrimary,
        foreground: Color = IwmPalette.actionForeground,
        height: CGFloat = 44,
        isLoading: Bool = false,
        isDisabled: Bool = false,
        action: @escaping () -> Void
    ) {
        self.title = title
        self.symbol = symbol
        self.background = background
        self.foreground = foreground
        self.height = height
        self.isLoading = isLoading
        self.isDisabled = isDisabled
        self.action = action
    }

    public var body: some View {
        Button(action: action) {
            HStack(spacing: 7) {
                if isLoading {
                    ProgressView().tint(foreground).scaleEffect(0.85)
                } else if let symbol {
                    Image(systemName: symbol).font(.subheadline.weight(.bold))
                }
                Text(title).font(.subheadline.weight(.bold)).lineLimit(1)
            }
            .foregroundStyle(foreground)
            .frame(maxWidth: .infinity)
            .frame(height: height)
            .background(background.opacity(isDisabled || isLoading ? 0.45 : 1), in: Capsule())
        }
        .buttonStyle(.plain)
        .disabled(isDisabled || isLoading)
    }
}

public struct PolymetSecondaryButton: View {
    let title: String
    var symbol: String? = nil
    var height: CGFloat = 44
    let action: () -> Void

    public init(_ title: String, symbol: String? = nil, height: CGFloat = 44, action: @escaping () -> Void) {
        self.title = title
        self.symbol = symbol
        self.height = height
        self.action = action
    }

    public var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                if let symbol {
                    Image(systemName: symbol).font(.subheadline.weight(.semibold))
                }
                Text(title).font(.subheadline.weight(.semibold)).lineLimit(1)
            }
            .foregroundStyle(IwmPalette.textSecondary)
            .frame(maxWidth: .infinity)
            .frame(height: height)
            .background(IwmPalette.card, in: Capsule())
            .overlay { Capsule().stroke(IwmPalette.borderSoft, lineWidth: 1) }
        }
        .buttonStyle(.plain)
    }
}

public struct PolymetSearchBar: View {
    @Binding var text: String
    let placeholder: String

    public init(text: Binding<String>, placeholder: String) {
        _text = text
        self.placeholder = placeholder
    }

    public var body: some View {
        HStack(spacing: 10) {
            Image(systemName: "magnifyingglass")
                .font(.subheadline)
                .foregroundStyle(IwmPalette.textMuted)
            TextField(placeholder, text: $text)
                .font(.subheadline)
                .foregroundStyle(IwmPalette.textPrimary)
                .autocorrectionDisabled()
            if !text.isEmpty {
                Button { text = "" } label: {
                    Image(systemName: "xmark.circle.fill")
                        .foregroundStyle(IwmPalette.textMuted)
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, 14)
        .frame(height: 44)
        .background(IwmPalette.card, in: Capsule())
        .overlay { Capsule().stroke(IwmPalette.borderSoft, lineWidth: 1) }
    }
}

public struct PolymetFilterChip: View {
    let title: String
    let selected: Bool
    let action: () -> Void

    public init(_ title: String, selected: Bool, action: @escaping () -> Void) {
        self.title = title
        self.selected = selected
        self.action = action
    }

    public var body: some View {
        Button(action: action) {
            Text(title)
                .font(.caption.weight(selected ? .bold : .semibold))
                .foregroundStyle(selected ? IwmPalette.actionForeground : IwmPalette.textSecondary)
                .padding(.horizontal, 13)
                .padding(.vertical, 8)
                .background(selected ? IwmPalette.actionPrimary : IwmPalette.card, in: Capsule())
                .overlay {
                    if !selected {
                        Capsule().stroke(IwmPalette.borderSoft, lineWidth: 1)
                    }
                }
        }
        .buttonStyle(.plain)
    }
}

public struct PolymetLoadingView: View {
    var message: String = "Cargando..."
    public init(_ message: String = "Cargando...") { self.message = message }
    public var body: some View {
        VStack(spacing: 12) {
            ProgressView().tint(IwmPalette.actionPrimary).scaleEffect(1.1)
            Text(message).font(.footnote.weight(.medium)).foregroundStyle(IwmPalette.textMuted)
        }
        .frame(maxWidth: .infinity, minHeight: 240)
    }
}

public struct PolymetErrorCard: View {
    let message: String
    let onRetry: () -> Void
    public init(message: String, onRetry: @escaping () -> Void) {
        self.message = message
        self.onRetry = onRetry
    }
    public var body: some View {
        PolymetCard(padding: 20) {
            Text("No se pudo cargar")
                .font(.headline.weight(.bold))
                .foregroundStyle(IwmPalette.dangerInk)
            Text(message)
                .font(.subheadline)
                .foregroundStyle(IwmPalette.textSecondary)
                .padding(.top, 4)
            PolymetPrimaryButton("Reintentar", symbol: "arrow.clockwise", action: onRetry)
                .padding(.top, 14)
        }
        .padding(16)
    }
}

public struct PolymetEmptyCard: View {
    let symbol: String
    let title: String
    let subtitle: String
    public init(symbol: String, title: String, subtitle: String) {
        self.symbol = symbol
        self.title = title
        self.subtitle = subtitle
    }
    public var body: some View {
        PolymetCard(padding: 22) {
            VStack(spacing: 10) {
                PolymetMedallion(symbol: symbol, background: IwmPalette.primarySoft, tint: IwmPalette.brandInk, size: 46)
                Text(title).font(.headline.weight(.bold)).foregroundStyle(IwmPalette.textPrimary)
                Text(subtitle).font(.footnote).foregroundStyle(IwmPalette.textMuted).multilineTextAlignment(.center)
            }
            .frame(maxWidth: .infinity)
        }
    }
}

public extension View {
    @ViewBuilder
    func iwmInlineTitle() -> some View {
#if os(iOS)
        self.navigationBarTitleDisplayMode(.inline)
#else
        self
#endif
    }
}

public struct PolymetFormField: View {
    let label: String
    let placeholder: String
    @Binding var text: String
    var isDecimal: Bool = false

    public init(_ label: String, placeholder: String = "", text: Binding<String>, isDecimal: Bool = false) {
        self.label = label
        self.placeholder = placeholder
        _text = text
        self.isDecimal = isDecimal
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label)
                .font(.caption.weight(.bold))
                .foregroundStyle(IwmPalette.textSecondary)
            TextField(placeholder, text: $text)
                .font(.subheadline.weight(.medium))
                .foregroundStyle(IwmPalette.textPrimary)
#if os(iOS)
                .keyboardType(isDecimal ? .decimalPad : .default)
#endif
                .padding(.horizontal, 14)
                .frame(height: 44)
                .background(IwmPalette.surfaceSubtle, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay {
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .stroke(IwmPalette.borderSoft, lineWidth: 1)
                }
        }
    }
}
