import Foundation
import SwiftUI

@MainActor
public final class PocketStore: ObservableObject {
    @Published public private(set) var snapshot: PocketSnapshot?
    @Published public private(set) var state: PocketLoadState = .loading
    @Published public private(set) var busyTaskIDs: Set<String> = []
    @Published public var lastError: String?

    @Published private(set) var submitting = false
    @Published private(set) var retrying = false
    private var refreshID = UUID()
    var isLocal: Bool { source is PocketLocalDataSource }
    var isRemote: Bool { source is PocketHTTPDataSource }

    private let source: PocketDataSource

    public init(source: PocketDataSource) {
        self.source = source
    }

    public var tasks: [PocketTask] {
        (snapshot?.tasks ?? []).sorted { $0.updatedAt > $1.updatedAt }
    }

    public var pendingApprovals: [(approval: PocketApproval, task: PocketTask)] {
        guard let snapshot else { return [] }
        return snapshot.approvals.compactMap { approval in
            guard !approval.isExpired(now: Date()), let task = snapshot.tasks.first(where: { $0.id == approval.taskID }),
                  task.status == .awaitingApproval else { return nil }
            return (approval, task)
        }
    }

    public func device(id: String?) -> PocketDevice? {
        guard let id else { return nil }
        return snapshot?.devices.first { $0.id == id }
    }

    public func refresh() async {
        let id = UUID()
        refreshID = id
        do {
            let latest = try await source.load()
            guard id == refreshID, !Task.isCancelled else { return }
            snapshot = latest
            state = .ready
        } catch {
            guard id == refreshID, !Task.isCancelled else { return }
            state = (error as? PocketDataError) == .offline ? .offline : .failed(error.localizedDescription)
        }
    }

    @discardableResult
    public func submit(_ request: String) async -> PocketTask? {
        let trimmed = request.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !submitting, !trimmed.isEmpty else { return nil }
        guard trimmed.utf16.count <= 500 else {
            lastError = "La solicitud admite hasta 500 caracteres."
            return nil
        }
        submitting = true
        defer { submitting = false }
        do {
            let task = try await source.submit(request: trimmed)
            await refresh()
            return task
        } catch {
            lastError = error.localizedDescription
            return nil
        }
    }

    public func decide(taskID: String, approve: Bool) async {
        guard busyTaskIDs.insert(taskID).inserted else { return }
        defer { busyTaskIDs.remove(taskID) }
        do {
            _ = try await source.decide(taskID: taskID, approve: approve)
        } catch { lastError = error.localizedDescription }
        await refresh()
    }

    func retryQueued() async {
        guard !retrying, let remote = source as? PocketHTTPDataSource else { return }
        retrying = true
        defer { retrying = false }
        do { try await remote.retryQueued() }
        catch { lastError = error.localizedDescription }
        await refresh()
    }
}
