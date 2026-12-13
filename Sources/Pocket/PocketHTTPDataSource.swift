import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// Talks to `pocket-server` (G2). Same rules as the mock: the server decides,
/// the app only shows state and sends the person's yes or no.
public actor PocketHTTPDataSource: PocketDataSource {
    private let baseURL: URL
    private let token: String
    private let session: URLSession
    /// One-time approval ids from the last snapshot, by task id.
    private var approvalIDs: [String: String] = [:]

    public init(baseURL: URL, token: String, session: URLSession = .shared) {
        self.baseURL = baseURL
        self.token = token
        self.session = session
    }

    /// Reads `ISYPOCKET_SERVER` and `ISYPOCKET_TOKEN` from the environment
    /// (Xcode scheme or `xtool dev run` env). Nil means "use the mock".
    public static func fromEnvironment(_ env: [String: String] = ProcessInfo.processInfo.environment) -> PocketHTTPDataSource? {
        guard let raw = env["ISYPOCKET_SERVER"], let url = URL(string: raw),
              let token = env["ISYPOCKET_TOKEN"], !token.isEmpty else { return nil }
        return PocketHTTPDataSource(baseURL: url, token: token)
    }

    public func load() async throws -> PocketSnapshot {
        let data = try await request("GET", "api/snapshot")
        try Task.checkCancellation()
        let wire = try Self.decoder.decode(WireSnapshot.self, from: data)
        approvalIDs = Dictionary(wire.approvals.map { ($0.taskID, $0.approvalID) }, uniquingKeysWith: { _, new in new })
        return try Self.decoder.decode(PocketSnapshot.self, from: data)
    }

    public func submit(request text: String) async throws -> PocketTask {
        let body = try JSONEncoder().encode(["text": text])
        let data = try await request("POST", "api/requests", body: body)
        let reply = try Self.decoder.decode(SubmitReply.self, from: data)
        guard let task = reply.task else {
            throw PocketDataError.notAllowed("No pude registrar el pedido. No se hizo nada.")
        }
        return Self.task(from: task, channel: .app)
    }

    public func decide(taskID: String, approve: Bool) async throws -> PocketTask {
        guard let approvalID = approvalIDs[taskID] else { throw PocketDataError.expired }
        let body = try JSONSerialization.data(withJSONObject: ["approvalId": approvalID, "approve": approve])
        let data: Data
        do {
            data = try await request("POST", "api/tasks/\(taskID)/decision", body: body)
        } catch PocketHTTPError.status(404) {
            throw PocketDataError.notFound
        } catch PocketHTTPError.status(409) {
            approvalIDs[taskID] = nil
            throw PocketDataError.expired
        }
        approvalIDs[taskID] = nil
        let reply = try Self.decoder.decode(DecisionReply.self, from: data)
        return Self.task(from: reply.task, channel: .iMessage)
    }

    public func retryQueued() async throws {
        _ = try await request("POST", "api/devices/retry")
    }

    // MARK: - Transport

    private func request(_ method: String, _ path: String, body: Data? = nil) async throws -> Data {
        var req = URLRequest(url: baseURL.appendingPathComponent(path), timeoutInterval: method == "GET" ? 12 : 90)
        req.httpMethod = method
        req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        if let body {
            req.httpBody = body
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await session.data(for: req)
        } catch {
            throw PocketDataError.offline
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 401 { throw PocketDataError.notAllowed("Revisa la clave de acceso en Ajustes.") }
        guard (200..<300).contains(status) else { throw PocketHTTPError.status(status) }
        return data
    }

    // MARK: - Wire types (server view of a task, see pocket-server/src/tasks.mjs `view`)

    private struct WireApproval: Decodable { let taskID: String; let approvalID: String }
    private struct WireSnapshot: Decodable { let approvals: [WireApproval] }
    private struct WireEvidence: Decodable { let summary: String; let receiptCode: String; let recordedAt: Date }
    private struct WireStep: Decodable { let at: Date; let status: String }
    private struct WireTask: Decodable {
        let id: String
        let request: String
        let status: String
        let action: PocketAction?
        let evidence: WireEvidence?
        let reason: String?
        let steps: [WireStep]
    }
    private struct SubmitReply: Decodable { let outcome: String; let task: WireTask? }
    private struct DecisionReply: Decodable { let task: WireTask }

    private static func task(from wire: WireTask, channel: PocketChannel) -> PocketTask {
        let status: PocketTaskStatus = wire.status == "queued_offline" ? .running : (PocketTaskStatus(rawValue: wire.status) ?? .unknown)
        return PocketTask(
            id: wire.id,
            request: wire.request,
            channel: channel,
            status: status,
            action: wire.action,
            createdAt: wire.steps.first?.at ?? Date(),
            updatedAt: wire.steps.last?.at,
            evidence: wire.evidence.map { PocketEvidence(summary: $0.summary, recordedAt: $0.recordedAt, receiptCode: $0.receiptCode) },
            note: wire.reason
        )
    }

    /// The server sends ISO 8601 with milliseconds; accept both forms.
    static let decoder: JSONDecoder = {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { decoder in
            let container = try decoder.singleValueContainer()
            let raw = try container.decode(String.self)
            let withFraction = ISO8601DateFormatter()
            withFraction.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
            if let date = withFraction.date(from: raw) ?? ISO8601DateFormatter().date(from: raw) { return date }
            throw DecodingError.dataCorruptedError(in: container, debugDescription: "Bad date \(raw)")
        }
        return decoder
    }()
}

enum PocketHTTPError: Error, Equatable {
    case status(Int)
}
