import SwiftUI

// MARK: - Surfaces

public struct PocketCard<Content: View>: View {
    private let content: Content
    private let highlighted: Bool

    public init(highlighted: Bool = false, @ViewBuilder content: () -> Content) {
        self.highlighted = highlighted
        self.content = content()
    }

    public var body: some View {
        content
            .padding(PocketSpace.l)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(PocketPalette.surface, in: RoundedRectangle(cornerRadius: PocketRadius.card, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: PocketRadius.card, style: .continuous)
                    .strokeBorder(highlighted ? PocketPalette.attention.opacity(0.6) : PocketPalette.border,
                                  lineWidth: highlighted ? 1.5 : 1)
            )
    }
}

public struct PocketSectionHeader: View {
    let title: LocalizedStringKey
    let trailing: LocalizedStringKey?

    public init(_ title: LocalizedStringKey, trailing: LocalizedStringKey? = nil) {
        self.title = title
        self.trailing = trailing
    }

    public var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(title)
                .font(PocketFont.headline)
                .foregroundStyle(PocketPalette.textPrimary)
                .accessibilityAddTraits(.isHeader)
            Spacer()
            if let trailing {
                Text(trailing).font(PocketFont.caption).foregroundStyle(PocketPalette.textSecondary)
            }
        }
        .padding(.top, PocketSpace.s)
    }
}

/// Shown on every screen while any data is fixture data.
public struct PocketDemoBanner: View {
    public init() {}

    public var body: some View {
        Label("Datos de demostración: nada de esto pasó en un teléfono real.", systemImage: "theatermasks")
            .font(PocketFont.caption)
            .foregroundStyle(PocketPalette.textSecondary)
            .padding(.horizontal, PocketSpace.m)
            .padding(.vertical, PocketSpace.s)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(PocketPalette.neutralSoft, in: RoundedRectangle(cornerRadius: PocketRadius.button, style: .continuous))
            .accessibilityElement(children: .combine)
    }
}

// MARK: - Status

public struct PocketStatusBadge: View {
    let status: PocketTaskStatus

    public init(_ status: PocketTaskStatus) { self.status = status }

    public var body: some View {
        Label(status.label, systemImage: status.symbol)
            .font(PocketFont.caption.weight(.semibold))
            .foregroundStyle(status.tint)
            .padding(.horizontal, 10)
            .padding(.vertical, 5)
            .background(status.fill, in: Capsule())
            .fixedSize()
            .accessibilityLabel(Text("Estado: \(status.label)"))
    }
}

public extension PocketTaskStatus {
    var label: String {
        switch self {
        case .received: return "Recibido"
        case .awaitingApproval: return "Espera tu OK"
        case .running: return "En curso"
        case .completed: return "Hecho"
        case .denied: return "No se hizo"
        case .failed: return "Falló"
        case .unknown: return "Sin confirmar"
        }
    }

    var symbol: String {
        switch self {
        case .received: return "tray.and.arrow.down"
        case .awaitingApproval: return "hand.raised"
        case .running: return "arrow.triangle.2.circlepath"
        case .completed: return "checkmark.seal"
        case .denied: return "xmark.circle"
        case .failed: return "exclamationmark.triangle"
        case .unknown: return "questionmark.circle"
        }
    }

    var tint: Color {
        switch self {
        case .completed, .running, .received: return PocketPalette.accent
        case .awaitingApproval: return PocketPalette.attention
        case .denied, .failed: return PocketPalette.danger
        case .unknown: return PocketPalette.textSecondary
        }
    }

    var fill: Color {
        switch self {
        case .completed, .running, .received: return PocketPalette.accentSoft
        case .awaitingApproval: return PocketPalette.attentionSoft
        case .denied, .failed: return PocketPalette.dangerSoft
        case .unknown: return PocketPalette.neutralSoft
        }
    }
}

public extension PocketConnection {
    var label: String {
        switch self {
        case .connected: return "Conectado"
        case .offline: return "Sin conexión"
        case .notPaired: return "Sin vincular"
        case .simulated: return "Simulado"
        }
    }

    var symbol: String {
        switch self {
        case .connected: return "checkmark.circle.fill"
        case .offline: return "wifi.slash"
        case .notPaired: return "link.badge.plus"
        case .simulated: return "theatermasks"
        }
    }
}

public extension PocketIntegrationState {
    var label: String {
        switch self {
        case .live: return "Activo"
        case .simulated: return "Simulado"
        case .notConfigured: return "Sin configurar"
        }
    }
}

// MARK: - Buttons

public struct PocketPrimaryButtonStyle: ButtonStyle {
    public init() {}

    public func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(PocketFont.headline)
            .foregroundStyle(PocketPalette.onAccent)
            .frame(maxWidth: .infinity, minHeight: 52)
            .background(PocketPalette.accent.opacity(configuration.isPressed ? 0.85 : 1),
                        in: RoundedRectangle(cornerRadius: PocketRadius.button, style: .continuous))
            .scaleEffect(configuration.isPressed ? 0.98 : 1)
            .animation(.spring(response: 0.25, dampingFraction: 0.8), value: configuration.isPressed)
    }
}

public struct PocketSecondaryButtonStyle: ButtonStyle {
    public init() {}

    public func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(PocketFont.headline)
            .foregroundStyle(PocketPalette.textPrimary)
            .frame(maxWidth: .infinity, minHeight: 52)
            .background(PocketPalette.neutralSoft.opacity(configuration.isPressed ? 0.7 : 1),
                        in: RoundedRectangle(cornerRadius: PocketRadius.button, style: .continuous))
    }
}

public struct PocketChip: View {
    let title: String
    let symbol: String
    let action: () -> Void

    public init(_ title: String, symbol: String, action: @escaping () -> Void) {
        self.title = title
        self.symbol = symbol
        self.action = action
    }

    public var body: some View {
        Button(action: action) {
            Label(title, systemImage: symbol)
                .font(PocketFont.callout)
                .foregroundStyle(PocketPalette.textPrimary)
                .padding(.horizontal, PocketSpace.m)
                .frame(minHeight: PocketSpace.tap)
                .background(PocketPalette.surface, in: Capsule())
                .overlay(Capsule().strokeBorder(PocketPalette.border))
        }
        .buttonStyle(.plain)
    }
}

// MARK: - Empty / offline / error

public struct PocketMessageView: View {
    let symbol: String
    let title: LocalizedStringKey
    let message: LocalizedStringKey
    let actionTitle: LocalizedStringKey?
    let action: (() -> Void)?

    public init(symbol: String, title: LocalizedStringKey, message: LocalizedStringKey,
                actionTitle: LocalizedStringKey? = nil, action: (() -> Void)? = nil) {
        self.symbol = symbol
        self.title = title
        self.message = message
        self.actionTitle = actionTitle
        self.action = action
    }

    public var body: some View {
        VStack(spacing: PocketSpace.m) {
            Image(systemName: symbol)
                .font(.system(size: 40, weight: .regular))
                .foregroundStyle(PocketPalette.accent)
                .accessibilityHidden(true)
            Text(title).font(PocketFont.title).multilineTextAlignment(.center)
            Text(message)
                .font(PocketFont.body)
                .foregroundStyle(PocketPalette.textSecondary)
                .multilineTextAlignment(.center)
            if let actionTitle, let action {
                Button(actionTitle, action: action)
                    .buttonStyle(PocketSecondaryButtonStyle())
                    .padding(.top, PocketSpace.s)
            }
        }
        .foregroundStyle(PocketPalette.textPrimary)
        .padding(PocketSpace.xl)
        .frame(maxWidth: .infinity)
    }
}

/// Wraps a screen's content with the loading / offline / error states.
public struct PocketStateContainer<Content: View>: View {
    @ObservedObject var store: PocketStore
    let content: Content

    public init(store: PocketStore, @ViewBuilder content: () -> Content) {
        self.store = store
        self.content = content()
    }

    public var body: some View {
        switch store.state {
        case .loading:
            VStack(spacing: PocketSpace.m) {
                ProgressView().tint(PocketPalette.accent)
                Text("Cargando…").font(PocketFont.caption).foregroundStyle(PocketPalette.textSecondary)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        case .offline:
            PocketMessageView(symbol: "wifi.slash", title: "Sin conexión",
                              message: "Tus solicitudes por mensaje siguen guardadas. Las verás aquí al volver la red.",
                              actionTitle: "Reintentar") { Task { await store.refresh() } }
            .frame(maxHeight: .infinity)
        case .failed(let reason):
            PocketMessageView(symbol: "exclamationmark.triangle", title: "Algo salió mal",
                              message: LocalizedStringKey(reason),
                              actionTitle: "Reintentar") { Task { await store.refresh() } }
            .frame(maxHeight: .infinity)
        case .ready:
            content
        }
    }
}

extension Date {
    var pocketRelative: String {
        let formatter = RelativeDateTimeFormatter()
        formatter.unitsStyle = .full
        formatter.locale = Locale(identifier: "es")
        return formatter.localizedString(for: self, relativeTo: Date())
    }
}
