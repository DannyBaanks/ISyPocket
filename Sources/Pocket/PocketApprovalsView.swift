import SwiftUI

/// "Permisos": every action waits here for a one-time yes or no.
public struct PocketApprovalsView: View {
    @ObservedObject var store: PocketStore

    @State private var receipt: PocketTask?

    public init(store: PocketStore) { self.store = store }

    public var body: some View {
        NavigationStack {
            ScrollView {
                PocketStateContainer(store: store) {
                    VStack(alignment: .leading, spacing: PocketSpace.l) {
                        if store.snapshot?.isDemoData == true { PocketDemoBanner() }
                        let pending = store.pendingApprovals
                        if pending.isEmpty {
                            PocketMessageView(symbol: "hand.thumbsup", title: "Nada pendiente",
                                              message: "Cuando ISyPocket quiera hacer algo en tu iPhone, te lo pedirá aquí primero.")
                        } else {
                            ForEach(pending, id: \.approval.id) { item in
                                PocketApprovalCard(store: store, approval: item.approval, task: item.task) { result in
                                    receipt = result
                                }
                            }
                        }
                        rules
                    }
                    .padding(PocketSpace.l)
                }
            }
            .background(PocketPalette.background.ignoresSafeArea())
            .refreshable { await store.refresh() }
            .navigationTitle("Permisos")
            .sheet(item: $receipt) { task in
                NavigationStack {
                    PocketReceiptView(store: store, taskID: task.id)
                        .toolbar {
                            ToolbarItem(placement: .confirmationAction) {
                                Button("Listo") { receipt = nil }
                            }
                        }
                }
            }
        }
    }

    private var rules: some View {
        VStack(alignment: .leading, spacing: PocketSpace.s) {
            PocketSectionHeader("Cómo funciona")
            ruleRow("1.circle", "Cada acción se aprueba una vez. No hay permisos permanentes.")
            ruleRow("2.circle", "Si no respondes a tiempo, la solicitud vence y no se hace nada.")
            ruleRow("3.circle", "ISyPocket no compra, no escribe a otras personas y no toca tus contraseñas.")
        }
    }

    private func ruleRow(_ symbol: String, _ text: String) -> some View {
        Label {
            Text(text).font(PocketFont.callout).foregroundStyle(PocketPalette.textSecondary)
        } icon: {
            Image(systemName: symbol).foregroundStyle(PocketPalette.accent)
        }
    }
}

public struct PocketApprovalCard: View {
    @ObservedObject var store: PocketStore
    let approval: PocketApproval
    let task: PocketTask

    let showReceipt: (PocketTask) -> Void

    public init(store: PocketStore, approval: PocketApproval, task: PocketTask,
                showReceipt: @escaping (PocketTask) -> Void = { _ in }) {
        self.showReceipt = showReceipt
        self.store = store
        self.approval = approval
        self.task = task
    }

    public var body: some View {
        PocketCard(highlighted: true) {
            VStack(alignment: .leading, spacing: PocketSpace.m) {
                HStack {
                    PocketStatusBadge(.awaitingApproval)
                    Spacer()
                    TimelineView(.periodic(from: .now, by: 1)) { context in
                        Text(remaining(now: context.date))
                            .font(PocketFont.caption.monospacedDigit())
                            .foregroundStyle(PocketPalette.textSecondary)
                    }
                }

                VStack(alignment: .leading, spacing: PocketSpace.xs) {
                    Text("Pediste").font(PocketFont.caption).foregroundStyle(PocketPalette.textSecondary)
                    Text("“\(task.request)”").font(PocketFont.body)
                    Text(approval.requestedBy).font(PocketFont.caption).foregroundStyle(PocketPalette.textSecondary)
                }

                if let action = task.action {
                    Divider().overlay(PocketPalette.border)
                    VStack(alignment: .leading, spacing: PocketSpace.s) {
                        Text("ISyPocket va a").font(PocketFont.caption).foregroundStyle(PocketPalette.textSecondary)
                        Label {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(action.kind.title).font(PocketFont.headline)
                                Text(action.detail).font(PocketFont.callout).foregroundStyle(PocketPalette.textSecondary)
                            }
                        } icon: {
                            Image(systemName: action.kind.symbol).foregroundStyle(PocketPalette.accent)
                        }
                        Label(store.device(id: task.deviceID)?.name ?? "Tu iPhone", systemImage: "iphone")
                            .font(PocketFont.callout)
                            .foregroundStyle(PocketPalette.textSecondary)
                        ForEach(store.isLocal ? ["Solo usa los datos de ISyPocket en este iPhone"] : action.kind.wontDo, id: \.self) { line in
                            Label(line, systemImage: "minus.circle")
                                .font(PocketFont.caption)
                                .foregroundStyle(PocketPalette.textSecondary)
                        }
                    }
                }

                let busy = store.busyTaskIDs.contains(task.id)
                HStack(spacing: PocketSpace.m) {
                    Button("Denegar") { Task { await store.decide(taskID: task.id, approve: false) } }
                        .buttonStyle(PocketSecondaryButtonStyle())
                    Button {
                        Task {
                            await store.decide(taskID: task.id, approve: true)
                            if let result = store.tasks.first(where: { $0.id == task.id }),
                               result.status != .awaitingApproval { showReceipt(result) }
                        }
                    } label: {
                        if busy { ProgressView().tint(PocketPalette.onAccent) } else { Text("Aprobar 1×") }
                    }
                    .buttonStyle(PocketPrimaryButtonStyle())
                }
                .disabled(busy)
            }
            .foregroundStyle(PocketPalette.textPrimary)
        }
    }

    private func remaining(now: Date) -> String {
        let seconds = Int(approval.expiresAt.timeIntervalSince(now))
        guard seconds > 0 else { return "Venció" }
        return String(format: "Vence en %d:%02d", seconds / 60, seconds % 60)
    }
}
