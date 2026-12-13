import SwiftUI

public struct PocketDevicesView: View {
    @ObservedObject var store: PocketStore

    var manageLink: (() -> Void)?

    public init(store: PocketStore, manageLink: (() -> Void)? = nil) {
        self.store = store
        self.manageLink = manageLink
    }

    public var body: some View {
        NavigationStack {
            ScrollView {
                PocketStateContainer(store: store) {
                    VStack(alignment: .leading, spacing: PocketSpace.l) {
                        if store.snapshot?.isDemoData == true { PocketDemoBanner() }
                        let devices = store.snapshot?.devices ?? []
                        if devices.isEmpty {
                            PocketMessageView(symbol: "iphone.gen3.badge.plus", title: "Vincula tu iPhone",
                                              message: "ISyPocket solo actúa en un iPhone que tú vinculaste y solo después de tu OK.")
                        } else {
                            ForEach(devices) { PocketDeviceCard(device: $0) }
                        }
                        if let manageLink {
                            Button(action: manageLink) {
                                Label(store.isRemote ? "Gestionar servidor" : "Vincular servidor", systemImage: "link")
                            }
                            .buttonStyle(PocketSecondaryButtonStyle())
                        }
                        if store.isRemote && store.tasks.contains(where: { $0.queued == true }) {
                            Button("Reintentar tareas en espera") { Task { await store.retryQueued() } }
                                .disabled(store.retrying)
                        }
                    }
                    .padding(PocketSpace.l)
                }
            }
            .background(PocketPalette.background.ignoresSafeArea())
            .refreshable { await store.refresh() }
            .navigationTitle("Dispositivos")
        }
    }
}

public struct PocketDeviceCard: View {
    let device: PocketDevice

    public init(device: PocketDevice) { self.device = device }

    public var body: some View {
        PocketCard {
            VStack(alignment: .leading, spacing: PocketSpace.m) {
                HStack(alignment: .top, spacing: PocketSpace.m) {
                    Image(systemName: "iphone")
                        .font(.title)
                        .foregroundStyle(PocketPalette.accent)
                        .frame(width: 52, height: 52)
                        .background(PocketPalette.accentSoft, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                        .accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(device.name).font(PocketFont.headline)
                        Text(device.model).font(PocketFont.callout).foregroundStyle(PocketPalette.textSecondary)
                        Label(device.connection.label, systemImage: device.connection.symbol)
                            .font(PocketFont.caption.weight(.semibold))
                            .foregroundStyle(connectionColor)
                            .padding(.top, 2)
                    }
                    Spacer()
                }
                if let lastSeen = device.lastSeen {
                    Text("Última señal \(lastSeen.pocketRelative)")
                        .font(PocketFont.caption)
                        .foregroundStyle(PocketPalette.textSecondary)
                }
                Divider().overlay(PocketPalette.border)
                Text("Acciones del catálogo").font(PocketFont.caption).foregroundStyle(PocketPalette.textSecondary)
                ForEach(device.allowedActions, id: \.self) { kind in
                    Label(kind.title, systemImage: kind.symbol).font(PocketFont.callout)
                }
            }
            .foregroundStyle(PocketPalette.textPrimary)
        }
        .accessibilityElement(children: .combine)
    }

    private var connectionColor: Color {
        switch device.connection {
        case .connected: return PocketPalette.accent
        case .offline: return PocketPalette.danger
        case .notPaired, .simulated: return PocketPalette.textSecondary
        }
    }
}
