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

        let first = try await source.load()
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
