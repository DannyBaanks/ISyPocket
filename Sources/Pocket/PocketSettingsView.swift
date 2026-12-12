import SwiftUI

public struct PocketSettingsView: View {
    @ObservedObject var store: PocketStore
    @Binding var appearance: String
    var openAdvanced: () -> Void

    public init(store: PocketStore, appearance: Binding<String>, openAdvanced: @escaping () -> Void) {
        self.store = store
        self._appearance = appearance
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
                    statusRow("iMessage (Linq)", symbol: "message", state: store.snapshot?.messaging ?? .notConfigured)
                    statusRow("Planificador (Nebius)", symbol: "sparkles", state: store.snapshot?.planner ?? .notConfigured)
                }
                Section {
                    Label("Solo guardamos qué pediste, qué se hizo y cuándo.", systemImage: "lock")
                    Label("Tus mensajes no se usan para entrenar modelos.", systemImage: "hand.raised")
                    Label("Cada acción necesita tu OK, una vez.", systemImage: "checkmark.shield")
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
                Section {
                    Button(action: openAdvanced) {
                        Label("Modo avanzado", systemImage: "wrench.and.screwdriver")
                    }
                    .frame(minHeight: PocketSpace.tap)
                } footer: {
                    Text("Abre las herramientas completas de iSyCode: modelos locales, agentes, conexiones y más.")
                }
                Section("Acerca de") {
                    LabeledContent("Versión", value: "0.1 · Merry Shipmas")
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
