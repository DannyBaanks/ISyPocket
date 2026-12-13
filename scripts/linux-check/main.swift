// Linux check: the app's HTTP data source against a real local pocket-server.
// Built by scripts/pocket-linux-check.sh with only the Foundation files of Sources/Pocket.
import Foundation

func check(_ ok: Bool, _ what: String) {
    print(ok ? "ok   \(what)" : "FAIL \(what)")
    if !ok { exit(1) }
}

@main
struct LinuxCheck {
    static func main() async throws {
        let env = ProcessInfo.processInfo.environment
        guard let source = PocketHTTPDataSource.fromEnvironment(env) else {
            print("FAIL set ISYPOCKET_SERVER and ISYPOCKET_TOKEN"); exit(1)
        }

        if env["POCKET_CHECK_HUB"] == "1" {
            let start = try await source.load()
            check(start.devices.first?.connection == .connected && !start.isDemoData, "PocketMCP connected")
            let request = try await source.submit(request: "Crea una nota \"Café de prueba\"")
            let pending = try await source.load()
            check(pending.approvals.contains { $0.taskID == request.id }, "server permission pending")
            let result = try await source.decide(taskID: request.id, approve: true)
            check(result.displayStatus == .completed, "server note completed")
            let snapshot = try await source.load()
            let item = snapshot.tasks.first { $0.id == request.id }
            check(item?.evidence?.simulated == false && item?.evidence?.summary.contains("Café de prueba") == true,
                  "real note receipt in activity")
            let denied = try await source.submit(request: "Crea una nota \"Descartar\"")
            _ = try await source.load()
            let rejected = try await source.decide(taskID: denied.id, approve: false)
            check(rejected.status == .denied && rejected.evidence == nil, "rejection has no receipt")
            return
        }

        let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: file) }
        let local = PocketLocalDataSource(file: file)
        let note = try await local.submit(request: "Nota: Comprar café")
        check(note.status == .awaitingApproval && note.evidence == nil, "local note requires approval")
        let saved = try await local.decide(taskID: note.id, approve: true)
        check(saved.displayStatus == .completed, "local receipt")
        do {
            _ = try await local.decide(taskID: note.id, approve: true)
            check(false, "local duplicate")
        } catch PocketDataError.expired {}
        let reminder = try await local.submit(request: "Recuérdame llamar")
        _ = try await local.decide(taskID: reminder.id, approve: true)
        let rejected = try await local.submit(request: "Nota: descartar")
        _ = try await local.decide(taskID: rejected.id, approve: false)
        let reopened = PocketLocalDataSource(file: file)
        for (query, expected) in [("Ver mis notas", "Comprar café"), ("¿Qué tengo pendiente?", "llamar")] {
            let task = try await reopened.submit(request: query)
            let result = try await reopened.decide(taskID: task.id, approve: true)
            check(result.evidence?.summary == expected, "persistent \(query)")
        }
        let expires = try await reopened.submit(request: "Nota: vence")
        let later = PocketLocalDataSource(file: file, now: { Date().addingTimeInterval(301) })
        let expired = try await later.load()
        check(expired.approvals.isEmpty && expired.tasks.last?.status == .denied, "expired approval")
        do {
            _ = try await later.decide(taskID: expires.id, approve: true)
            check(false, "expired local decision")
        } catch PocketDataError.expired {}

        let first = try await source.load()
        check(first.devices.first?.allowedActions.count == 27, "full server catalog decodes")
        check(first.isDemoData, "snapshot decodes and is marked demo")
        check(first.devices.first?.connection == .simulated, "device is simulated")

        let submitted = try await source.submit(request: "Crea una nota \"Shipmas\"")
        check(submitted.status == .awaitingApproval, "composer request waits for approval")

        let pending = try await source.load()
        check(pending.approvals.contains { $0.taskID == submitted.id }, "approval card appears")
        check(pending.approvals.first!.expiresAt > Date(), "approval expires in the future")

        let done = try await source.decide(taskID: submitted.id, approve: true)
        check(done.displayStatus == .completed, "approved task completes")
        check(done.evidence?.receiptCode.hasPrefix("DEMO-") == true, "receipt is marked demo")

        do {
            _ = try await source.decide(taskID: submitted.id, approve: true)
            check(false, "second approval refused")
        } catch {
            check((error as? PocketDataError) == .expired, "second approval refused")
        }

        let denied = try await source.submit(request: "Manda dinero a mi primo")
        check(denied.status == .denied && denied.note != nil, "out-of-catalogue request denied with a reason")

        let mock = try await MockPocketDataSource().load()
        check(mock.isDemoData, "mock source still loads")
        print("all checks passed")
    }
}
