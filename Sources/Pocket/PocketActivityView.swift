import SwiftUI
import CryptoKit

public struct PocketActivityView: View {
    @ObservedObject var store: PocketStore
    @State private var filter: Filter = .all

    enum Filter: String, CaseIterable, Identifiable {
        case all = "Todo"
        case waiting = "Pendientes"
        case done = "Hechas"
        case notDone = "No se hicieron"
        var id: String { rawValue }

        func matches(_ status: PocketTaskStatus) -> Bool {
            switch self {
            case .all: return true
            case .waiting: return [.received, .awaitingApproval, .running].contains(status)
            case .done: return status == .completed
            case .notDone: return [.denied, .failed, .unknown].contains(status)
            }
        }
    }

    public init(store: PocketStore) { self.store = store }

    public var body: some View {
        NavigationStack {
            ScrollView {
                PocketStateContainer(store: store) {
                    VStack(alignment: .leading, spacing: PocketSpace.m) {
                        if store.snapshot?.isDemoData == true { PocketDemoBanner() }
                        Picker("Filtro", selection: $filter) {
                            ForEach(Filter.allCases) { Text($0.rawValue).tag($0) }
                        }
                        .pickerStyle(.segmented)
                        let items = store.tasks.filter { filter.matches($0.displayStatus) }
                        if items.isEmpty {
                            PocketMessageView(symbol: "tray", title: "Sin actividad",
                                              message: "Cuando le escribas a ISyPocket, cada solicitud quedará aquí con su recibo.")
                        } else {
                            ForEach(items) { task in
                                NavigationLink(value: task) { PocketTaskRow(task: task) }
                                    .buttonStyle(.plain)
                            }
                        }
                    }
                    .padding(PocketSpace.l)
                }
            }
            .background(PocketPalette.background.ignoresSafeArea())
            .refreshable { await store.refresh() }
            .navigationTitle("Actividad")
            .navigationDestination(for: PocketTask.self) { task in
                PocketReceiptView(store: store, taskID: task.id)
            }
        }
    }
}

/// The receipt: what was asked, what was proposed, who approved, what happened, proof.
public struct PocketReceiptView: View {
    @ObservedObject var store: PocketStore
    let taskID: String

    public init(store: PocketStore, taskID: String) {
        self.store = store
        self.taskID = taskID
    }

    private var task: PocketTask? { store.tasks.first { $0.id == taskID } }

    public var body: some View {
        ScrollView {
            if let task {
                VStack(alignment: .leading, spacing: PocketSpace.l) {
                    VStack(alignment: .leading, spacing: PocketSpace.s) {
                        PocketStatusBadge(task.displayStatus)
                        Text(task.request)
                            .font(PocketFont.title)
                            .foregroundStyle(PocketPalette.textPrimary)
                        Text(task.channel == .iMessage ? "Por iMessage · \(task.createdAt.pocketRelative)"
                                                       : "Desde la app · \(task.createdAt.pocketRelative)")
                            .font(PocketFont.caption)
                            .foregroundStyle(PocketPalette.textSecondary)
                    }
                    PocketCard {
                        VStack(alignment: .leading, spacing: 0) {
                            ForEach(Array(steps(for: task).enumerated()), id: \.offset) { index, step in
                                ReceiptStepRow(step: step, isLast: index == steps(for: task).count - 1)
                            }
                        }
                    }
                    evidence(for: task)
                }
                .padding(PocketSpace.l)
            } else {
                PocketMessageView(symbol: "questionmark.folder", title: "No encontramos este recibo",
                                  message: "Puede que se haya borrado.")
            }
        }
        .background(PocketPalette.background.ignoresSafeArea())
        .navigationTitle("Recibo")
        .navigationBarTitleDisplayMode(.inline)
    }

    @ViewBuilder
    private func evidence(for task: PocketTask) -> some View {
        if let evidence = task.evidence {
            PocketCard {
                VStack(alignment: .leading, spacing: PocketSpace.s) {
                    Label("Comprobante", systemImage: "checkmark.seal.fill")
                        .font(PocketFont.headline)
                        .foregroundStyle(PocketPalette.accent)
                    Text(evidence.summary).font(PocketFont.body).textSelection(.enabled)
                    HStack {
                        Text(evidence.receiptCode).font(PocketFont.mono)
                        Spacer()
                        Text(evidence.recordedAt, style: .time).font(PocketFont.caption)
                    }
                    .foregroundStyle(PocketPalette.textSecondary)
                    if evidence.simulated == true || evidence.receiptCode.hasPrefix("DEMO-") {
                        Label("Resultado simulado", systemImage: "theatermasks")
                            .foregroundStyle(PocketPalette.attention)
                    }
                    if let json = receiptJSON(task) {
                        let digest = SHA256.hash(data: Data(json.utf8)).map { String(format: "%02x", $0) }.joined()
                        DisclosureGroup("Verificar recibo") {
                            VStack(alignment: .leading, spacing: PocketSpace.s) {
                                Text("SHA-256").font(PocketFont.caption)
                                Text(digest).font(PocketFont.mono).textSelection(.enabled)
                                Text("El JSON incluye el resultado de la acción. Compara su SHA-256 con esta huella.")
                                    .font(PocketFont.caption)
                                ShareLink(item: json) {
                                    Label("Compartir JSON", systemImage: "square.and.arrow.up")
                                }
                            }
                        }
                    }
                    ShareLink(item: evidence.receiptCode) {
                        Label("Compartir código", systemImage: "square.and.arrow.up")
                    }
                    .font(PocketFont.caption)
                }
                .foregroundStyle(PocketPalette.textPrimary)
            }
        } else if task.status == .completed {
            PocketCard(highlighted: true) {
                Label("El dispositivo no envió comprobante, así que no lo damos por hecho.",
                      systemImage: "questionmark.circle")
                    .font(PocketFont.callout)
                    .foregroundStyle(PocketPalette.textPrimary)
            }
        }
    }

    private func receiptJSON(_ task: PocketTask) -> String? {
        guard let evidence = task.evidence else { return nil }
        struct Receipt: Encodable {
            let id: String
            let action: PocketActionKind?
            let channel: PocketChannel
            let evidence: PocketEvidence
        }
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        encoder.dateEncodingStrategy = .millisecondsSince1970
        let receipt = Receipt(id: task.id, action: task.action?.kind, channel: task.channel, evidence: evidence)
        guard let data = try? encoder.encode(receipt) else { return nil }
        return String(decoding: data, as: UTF8.self)
    }

    struct Step {
        let title: String
        let detail: String?
        let state: StepState
    }

    enum StepState { case done, current, stopped, pending }

    private func steps(for task: PocketTask) -> [Step] {
        let status = task.displayStatus
        let proposal = task.action.map { "\($0.kind.title): \($0.detail)" }
        var result = [Step(title: "Recibido", detail: task.channel == .iMessage ? "Por iMessage" : "Desde la app", state: .done)]
        switch status {
        case .received:
            result.append(Step(title: "Entendiendo lo que pediste", detail: nil, state: .current))
        case .awaitingApproval:
            result.append(Step(title: "Propuesta", detail: proposal, state: .done))
            result.append(Step(title: "Espera tu OK", detail: "Nada se hace sin tu aprobación", state: .current))
        case .running:
            result.append(Step(title: "Propuesta", detail: proposal, state: .done))
            result.append(Step(title: task.queued == true ? "En espera de conexión" : "En curso",
                               detail: task.note, state: .current))
        case .completed:
            if let proposal { result.append(Step(title: "Propuesta", detail: proposal, state: .done)) }
            if store.isLocal { result.append(Step(title: "Aprobado por ti", detail: nil, state: .done)) }
            result.append(Step(title: store.isLocal ? "Hecho en este iPhone" : "Resultado recibido",
                               detail: nil, state: .done))
        case .denied:
            if let proposal { result.append(Step(title: "Propuesta", detail: proposal, state: .done)) }
            result.append(Step(title: "No se hizo", detail: task.note, state: .stopped))
        case .failed:
            if let proposal { result.append(Step(title: "Propuesta", detail: proposal, state: .done)) }
            result.append(Step(title: "Falló", detail: task.note, state: .stopped))
        case .unknown:
            result.append(Step(title: "Sin confirmar", detail: "Esperando comprobante del dispositivo", state: .current))
        }
        return result
    }
}

private struct ReceiptStepRow: View {
    let step: PocketReceiptView.Step
    let isLast: Bool

    var body: some View {
        HStack(alignment: .top, spacing: PocketSpace.m) {
            VStack(spacing: 0) {
                Image(systemName: icon)
                    .font(.system(size: 18, weight: .semibold))
                    .foregroundStyle(color)
                    .frame(width: 24, height: 24)
                if !isLast {
                    Rectangle().fill(PocketPalette.border).frame(width: 2).frame(minHeight: 24)
                }
            }
            .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(step.title).font(PocketFont.body.weight(.medium)).foregroundStyle(PocketPalette.textPrimary)
                if let detail = step.detail {
                    Text(detail).font(PocketFont.caption).foregroundStyle(PocketPalette.textSecondary)
                }
            }
            .padding(.bottom, isLast ? 0 : PocketSpace.m)
            Spacer(minLength: 0)
        }
        .accessibilityElement(children: .combine)
    }

    private var icon: String {
        switch step.state {
        case .done: return "checkmark.circle.fill"
        case .current: return "circle.dotted"
        case .stopped: return "xmark.circle.fill"
        case .pending: return "circle"
        }
    }

    private var color: Color {
        switch step.state {
        case .done: return PocketPalette.accent
        case .current: return PocketPalette.attention
        case .stopped: return PocketPalette.danger
        case .pending: return PocketPalette.textSecondary
        }
    }
}
