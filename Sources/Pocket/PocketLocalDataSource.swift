import Foundation

/// One atomic archive holds the local lists, the decisions and their receipts.
public actor PocketLocalDataSource: PocketDataSource {
    private struct Archive: Codable {
        var tasks: [PocketTask] = []
        var approvals: [PocketApproval] = []
        var notes: [String] = []
        var reminders: [String] = []
    }

    private let file: URL
    private let now: @Sendable () -> Date

    public init(file: URL? = nil, now: @escaping @Sendable () -> Date = { Date() }) {
        self.file = file ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("ISyPocket/local.json")
        self.now = now
    }

    private func read() throws -> Archive {
        guard FileManager.default.fileExists(atPath: file.path) else { return Archive() }
        var archive = try JSONDecoder().decode(Archive.self, from: Data(contentsOf: file))
        let date = now()
        let expired = Set(archive.approvals.filter { $0.isExpired(now: date) }.map(\.taskID))
        if !expired.isEmpty {
            archive.approvals.removeAll { expired.contains($0.taskID) }
            for index in archive.tasks.indices where expired.contains(archive.tasks[index].id) {
                archive.tasks[index].status = .denied
                archive.tasks[index].note = "El permiso venció."
                archive.tasks[index].updatedAt = date
            }
            try save(archive)
        }
        return archive
    }

    private func save(_ archive: Archive) throws {
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        var options: Data.WritingOptions = .atomic
        #if os(iOS)
        options.insert(.completeFileProtection)
        #endif
        try JSONEncoder().encode(archive).write(to: file, options: options)
    }

    public func load() throws -> PocketSnapshot {
        let archive = try read()
        let device = PocketDevice(id: "local", name: "Este iPhone", model: "ISyPocket",
                                  connection: .connected, lastSeen: now(),
                                  allowedActions: [.createNote, .recallMemory, .reminderAdd, .reminderList, .summarizeActivity])
        return PocketSnapshot(ownerName: "Daniel", pocketNumberLabel: "", tasks: archive.tasks,
                              devices: [device], approvals: archive.approvals, messaging: .notConfigured,
                              planner: .notConfigured, isDemoData: false)
    }

    private func proposal(_ text: String) -> PocketAction? {
        let normalized = text.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Locale(identifier: "es"))
        for (prefix, kind) in [("crea una nota", PocketActionKind.createNote), ("prepara una nota", .createNote),
                               ("nota", .createNote), ("recuerdame", .reminderAdd), ("crea un recordatorio", .reminderAdd),
                               ("busca en mis notas", .recallMemory)] {
            guard normalized == prefix || normalized.hasPrefix(prefix + " ") || normalized.hasPrefix(prefix + ":") else { continue }
            let detail = String(text.dropFirst(prefix.count)).trimmingCharacters(in: CharacterSet(charactersIn: " :\n\"“”"))
            guard !detail.isEmpty else { return nil }
            return PocketAction(kind: kind, detail: detail)
        }
        switch normalized.trimmingCharacters(in: CharacterSet(charactersIn: "¿?!. ")) {
        case "mis notas", "ver mis notas": return PocketAction(kind: .recallMemory, detail: "Todas")
        case "mis recordatorios", "que tengo pendiente", "ver mis recordatorios":
            return PocketAction(kind: .reminderList, detail: "Lista de ISyPocket")
        case "resume mi actividad", "mi actividad":
            return PocketAction(kind: .summarizeActivity, detail: "Actividad local")
        default: return nil
        }
    }

    public func submit(request text: String) throws -> PocketTask {
        let text = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty, text.count <= 500 else {
            throw PocketDataError.notAllowed("Escribe entre 1 y 500 caracteres.")
        }
        var archive = try read()
        let date = now()
        let action = proposal(text)
        var task = PocketTask(id: UUID().uuidString, request: text, channel: .app,
                              status: .awaitingApproval, action: action, deviceID: "local", createdAt: date)
        if action != nil {
            archive.approvals.append(PocketApproval(taskID: task.id, requestedBy: "Desde la app",
                                                    expiresAt: date.addingTimeInterval(300)))
        } else {
            task.status = .denied
            task.note = "Prueba «Nota: mi idea», «Recuérdame comprar pan» o «Ver mis notas». Para otras acciones vincula tu servidor."
        }
        archive.tasks.append(task)
        try save(archive)
        return task
    }

    public func decide(taskID: String, approve: Bool) throws -> PocketTask {
        var archive = try read()
        guard let index = archive.tasks.firstIndex(where: { $0.id == taskID }),
              archive.tasks[index].status == .awaitingApproval,
              let action = archive.tasks[index].action,
              let approval = archive.approvals.first(where: { $0.taskID == taskID }),
              !approval.isExpired(now: now()) else { throw PocketDataError.expired }
        archive.approvals.removeAll { $0.taskID == taskID }
        var task = archive.tasks[index]
        task.updatedAt = now()
        if approve {
            let result: String
            switch action.kind {
            case .createNote:
                archive.notes.append(action.detail)
                result = "Nota guardada en ISyPocket\n\(action.detail)"
            case .reminderAdd:
                archive.reminders.append(action.detail)
                result = "Añadido a tu lista de ISyPocket\n\(action.detail)"
            case .reminderList:
                result = archive.reminders.isEmpty ? "Sin recordatorios." : archive.reminders.reversed().joined(separator: "\n")
            case .recallMemory:
                let matches = archive.notes.filter { action.detail == "Todas" || $0.localizedStandardContains(action.detail) }
                result = matches.isEmpty ? "Sin notas coincidentes." : matches.reversed().joined(separator: "\n")
            case .summarizeActivity:
                result = "\(archive.notes.count) notas · \(archive.reminders.count) recordatorios · \(archive.approvals.count) permisos pendientes"
            default:
                throw PocketDataError.notAllowed("Esta acción requiere el servidor.")
            }
            task.evidence = PocketEvidence(summary: result, recordedAt: task.updatedAt,
                                           receiptCode: "PKT-" + task.id.prefix(8))
            task.status = .completed
        } else {
            task.status = .denied
            task.note = "Denegaste la solicitud."
        }
        archive.tasks[index] = task
        try save(archive)
        return task
    }
}
