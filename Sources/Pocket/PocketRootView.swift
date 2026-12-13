import SwiftUI

/// The ISyPocket app: five tabs, consumer language, nothing technical on show.
public struct PocketRootView: View {
    public enum Tab: Hashable { case home, activity, approvals, devices, settings }

    @StateObject private var store: PocketStore
    @State private var tab: Tab = .home
    @Binding var appearance: String
    @Environment(\.scenePhase) private var phase
    var manageLink: (() -> Void)?
    var openAdvanced: (() -> Void)?

    public init(source: PocketDataSource = MockPocketDataSource(),
                appearance: Binding<String>,
                manageLink: (() -> Void)? = nil, openAdvanced: (() -> Void)? = nil) {
        _store = StateObject(wrappedValue: PocketStore(source: source))
        _appearance = appearance
        self.manageLink = manageLink
        self.openAdvanced = openAdvanced
    }

    public var body: some View {
        TabView(selection: $tab) {
            PocketHomeView(store: store, openApprovals: { tab = .approvals }, openActivity: { tab = .activity }, manageLink: manageLink)
                .tabItem { Label("Inicio", systemImage: "house") }
                .tag(Tab.home)
            PocketActivityView(store: store)
                .tabItem { Label("Actividad", systemImage: "clock.arrow.circlepath") }
                .tag(Tab.activity)
            PocketApprovalsView(store: store)
                .tabItem { Label("Permisos", systemImage: "hand.raised") }
                .badge(store.pendingApprovals.count)
                .tag(Tab.approvals)
            PocketDevicesView(store: store, manageLink: manageLink)
                .tabItem { Label("Dispositivos", systemImage: "iphone") }
                .tag(Tab.devices)
            PocketSettingsView(store: store, appearance: $appearance, manageLink: manageLink, openAdvanced: openAdvanced)
                .tabItem { Label("Ajustes", systemImage: "gearshape") }
                .tag(Tab.settings)
        }
        .tint(PocketPalette.accent)
        .task(id: phase) {
            guard phase == .active else { return }
            repeat {
                await store.refresh()
                if !store.isRemote { return }
                try? await Task.sleep(nanoseconds: 8_000_000_000)
            } while !Task.isCancelled
        }
        .task(id: store.snapshot?.approvals.map(\.expiresAt).min()) {
            guard store.isLocal, let expiry = store.snapshot?.approvals.map(\.expiresAt).min() else { return }
            let delay = min(300, max(0, expiry.timeIntervalSinceNow))
            try? await Task.sleep(nanoseconds: UInt64(delay * 1_000_000_000))
            if !Task.isCancelled { await store.refresh() }
        }
        .alert("No se pudo completar", isPresented: Binding(
            get: { store.lastError != nil },
            set: { if !$0 { store.lastError = nil } }
        )) {
            Button("Entendido", role: .cancel) {}
        } message: {
            Text(store.lastError ?? "")
        }
    }
}

struct PocketRootView_Previews: PreviewProvider {
    static var previews: some View {
        Group {
            PocketRootView(appearance: .constant("light"))
                .preferredColorScheme(.light)
                .previewDisplayName("Marfil")
            PocketRootView(appearance: .constant("dark"))
                .preferredColorScheme(.dark)
                .previewDisplayName("Carbón")
            PocketRootView(source: MockPocketDataSource(scenario: .empty), appearance: .constant("light"))
                .previewDisplayName("Vacío")
            PocketRootView(source: MockPocketDataSource(scenario: .offline), appearance: .constant("dark"))
                .preferredColorScheme(.dark)
                .previewDisplayName("Sin conexión")
            PocketRootView(source: MockPocketDataSource(scenario: .failure), appearance: .constant("light"))
                .previewDisplayName("Error")
        }
    }
}
