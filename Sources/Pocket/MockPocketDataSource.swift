import Foundation

/// DEMO DATA. Every screen fed by this source shows the "Datos de demostración"
/// banner, devices report `.simulated`, and receipts say "simulado".
/// Mirrors preview/fixtures.json; keep the two in step.
public actor MockPocketDataSource: PocketDataSource {
    public enum Scenario: String, CaseIterable, Sendable {
        case typical, empty, offline, failure
    }

    private var snapshot: PocketSnapshot
    private let scenario: Scenario
    private var counter = 0

    public init(scenario: Scenario = .typical, now: Date = Date()) {
        self.scenario = scenario
        self.snapshot = scenario == .empty ? Self.emptySnapshot() : Self.typicalSnapshot(now: now)
    }

    public func load() async throws -> PocketSnapshot {
        switch scenario {
        case .offline: throw PocketDataError.offline
        case .failure: throw PocketDataError.notAllowed("No pudimos cargar tu actividad. Intenta de nuevo.")
        case .typical, .empty: return snapshot
        }
    }

    public func submit(request: String) async throws -> PocketTask {
        counter += 1
        let now = Date()
        let action = Self.plan(request)
        var task = PocketTask(id: "demo-new-\(counter)", request: request, channel: .app,
                              status: action == nil ? .denied : .awaitingApproval,
                              action: action, deviceID: snapshot.devices.first?.id, createdAt: now)
        if action == nil {
            task.note = "Eso no está en lo que ISyPocket puede hacer todavía."
        } else {
            snapshot.approvals.append(PocketApproval(taskID: task.id, requestedBy: "Tú, desde la app",
                                                     expiresAt: now.addingTimeInterval(5 * 60)))
        }
        snapshot.tasks.append(task)
        return task
    }

    public func decide(taskID: String, approve: Bool) async throws -> PocketTask {
        guard let index = snapshot.tasks.firstIndex(where: { $0.id == taskID }) else {
            throw PocketDataError.notFound
        }
        guard snapshot.tasks[index].status == .awaitingApproval else {
            throw PocketDataError.notAllowed("Esta solicitud ya no espera tu aprobación.")
        }
        let now = Date()
        if let approval = snapshot.approvals.first(where: { $0.taskID == taskID }), approval.isExpired(now: now) {
            snapshot.tasks[index].status = .denied
            snapshot.tasks[index].note = "La aprobación venció sin respuesta."
            snapshot.approvals.removeAll { $0.taskID == taskID }
            throw PocketDataError.expired
        }
        snapshot.approvals.removeAll { $0.taskID == taskID }
        snapshot.tasks[index].updatedAt = now
        if approve {
            snapshot.tasks[index].status = .completed
            let detail = snapshot.tasks[index].action?.detail ?? ""
            snapshot.tasks[index].evidence = PocketEvidence(
                summary: "\(detail) (simulado)", recordedAt: now,
                receiptCode: "DEMO-\(String(format: "%04d", 4100 + counter))")
        } else {
            snapshot.tasks[index].status = .denied
            snapshot.tasks[index].note = "Lo rechazaste. No se hizo nada."
        }
        return snapshot.tasks[index]
    }

    /// Stand-in for the Nebius planner: keyword match into the closed catalogue.
    static func plan(_ request: String) -> PocketAction? {
        let text = request.lowercased()
        if text.contains("nota") || text.contains("note") {
            return PocketAction(kind: .createNote, detail: "Nota \"Prueba ISyPocket\"")
        }
        if text.contains("demo") || text.contains("pantalla") {
            return PocketAction(kind: .openDemoScreen, detail: "Pantalla de demo de ISyPocket")
        }
        if text.contains("resum") || text.contains("pendiente") || text.contains("summary") {
            return PocketAction(kind: .summarizeActivity, detail: "Resumen de hoy")
        }
        return nil
    }

    static func emptySnapshot() -> PocketSnapshot {
        PocketSnapshot(ownerName: "Daniel", pocketNumberLabel: "Número de demostración",
                       tasks: [], devices: [], approvals: [],
                       messaging: .notConfigured, planner: .simulated, isDemoData: true)
    }

    static func typicalSnapshot(now: Date) -> PocketSnapshot {
        func ago(_ minutes: Double) -> Date { now.addingTimeInterval(-minutes * 60) }
        let phone = PocketDevice(id: "demo-iphone", name: "iPhone de Daniel", model: "iPhone de prueba",
                                 connection: .simulated, lastSeen: ago(2),
                                 allowedActions: [.createNote, .openDemoScreen, .summarizeActivity])
        let tasks = [
            PocketTask(id: "demo-1", request: "Prepárame una nota para la demo de mañana", channel: .iMessage,
                       status: .awaitingApproval,
                       action: PocketAction(kind: .createNote, detail: "Nota \"Demo de mañana\""),
                       deviceID: phone.id, createdAt: ago(1)),
            PocketTask(id: "demo-2", request: "Abre la pantalla de demo", channel: .iMessage, status: .completed,
                       action: PocketAction(kind: .openDemoScreen, detail: "Pantalla de demo de ISyPocket"),
                       deviceID: phone.id, createdAt: ago(42), updatedAt: ago(40),
                       evidence: PocketEvidence(summary: "Pantalla de demo abierta (simulado)",
                                                recordedAt: ago(40), receiptCode: "DEMO-4096")),
            PocketTask(id: "demo-3", request: "¿Qué tengo pendiente hoy?", channel: .app, status: .completed,
                       action: PocketAction(kind: .summarizeActivity, detail: "Resumen de hoy"),
                       deviceID: phone.id, createdAt: ago(95), updatedAt: ago(94),
                       evidence: PocketEvidence(summary: "Resumen enviado por mensaje (simulado)",
                                                recordedAt: ago(94), receiptCode: "DEMO-4095")),
            PocketTask(id: "demo-4", request: "Mándale un mensaje a mi jefe", channel: .iMessage, status: .denied,
                       createdAt: ago(180),
                       note: "ISyPocket no escribe a otras personas por ti."),
            PocketTask(id: "demo-5", request: "Crea una nota con la lista del súper", channel: .iMessage,
                       status: .failed,
                       action: PocketAction(kind: .createNote, detail: "Nota \"Súper\""),
                       deviceID: phone.id, createdAt: ago(1500),
                       note: "El iPhone no respondió a tiempo. No se creó nada."),
        ]
        let approvals = [PocketApproval(taskID: "demo-1", requestedBy: "Tú, por iMessage",
                                        expiresAt: now.addingTimeInterval(4 * 60))]
        return PocketSnapshot(ownerName: "Daniel", pocketNumberLabel: "Número de demostración",
                              tasks: tasks, devices: [phone], approvals: approvals,
                              messaging: .simulated, planner: .simulated, isDemoData: true)
    }
}
