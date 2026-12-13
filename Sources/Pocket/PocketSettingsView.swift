import SwiftUI

public struct PocketSettingsView: View {
    @ObservedObject var store: PocketStore
    @Binding var appearance: String
    var manageLink: (() -> Void)?
    var openAdvanced: (() -> Void)?

    public init(store: PocketStore, appearance: Binding<String>, manageLink: (() -> Void)? = nil, openAdvanced: (() -> Void)?) {
        self.store = store
        self._appearance = appearance
        self.manageLink = manageLink
        self.openAdvanced = openAdvanced
    }

    public var body: some View {
        NavigationStack {
            List {
                if store.snapshot?.isDemoData == true {
                    Section { PocketDemoBanner() }
                        .listRowBackground(Color.clear)
                        .listRowInsets(EdgeInsets())
                }
                Section("Conexión") {
                    if let manageLink {
                        Button(action: manageLink) {
                            Label(store.isRemote ? "Gestionar servidor" : "Vincular servidor", systemImage: "link")
                        }
                    }
                    statusRow("iMessage (Linq)", symbol: "message", state: store.snapshot?.messaging ?? .notConfigured)
                    statusRow(store.snapshot?.plannerName ?? "Planificador", symbol: "sparkles", state: store.snapshot?.planner ?? .notConfigured)
                }
                Section {
                    Label(store.isLocal ? "Datos guardados en este iPhone." : "El servidor procesa las solicitudes y devuelve la actividad.", systemImage: "lock")
                    Label("Revisa la acción antes de aprobarla.", systemImage: "checkmark.shield")
                } header: {
                    Text("Privacidad")
                }
                .font(PocketFont.callout)
                Section("Apariencia") {
                    Picker("Tema", selection: $appearance) {
                        Text("Automático").tag("automatic")
                        Text("Claro").tag("light")
                        Text("Oscuro").tag("dark")
                    }
                }
                if let openAdvanced {
                    Section {
                        Button(action: openAdvanced) {
                            Label("Modo avanzado", systemImage: "wrench.and.screwdriver")
                        }
                        .frame(minHeight: PocketSpace.tap)
                    }
                }
                Section("Acerca de") {
                    LabeledContent("Versión", value: Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "ISyPocket")
                    LabeledContent("Basada en", value: "iSyCode Móvil (MIT)")
                }
            }
            .scrollContentBackground(.hidden)
            .background(PocketPalette.background.ignoresSafeArea())
            .foregroundStyle(PocketPalette.textPrimary)
            .navigationTitle("Ajustes")
        }
    }

    private func statusRow(_ title: String, symbol: String, state: PocketIntegrationState) -> some View {
        HStack {
            Label(title, systemImage: symbol)
            Spacer()
            Text(state.label)
                .font(PocketFont.caption.weight(.semibold))
                .foregroundStyle(state == .live ? PocketPalette.accent : PocketPalette.textSecondary)
        }
        .frame(minHeight: PocketSpace.tap)
        .accessibilityElement(children: .combine)
    }
}
