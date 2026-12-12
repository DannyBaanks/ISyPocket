import Foundation
import SwiftUI

@MainActor
public final class PocketStore: ObservableObject {
    @Published public private(set) var snapshot: PocketSnapshot?
    @Published public private(set) var state: PocketLoadState = .loading
    @Published public private(set) var busyTaskIDs: Set<String> = []
    @Published public var lastError: String?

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
            guard let task = snapshot.tasks.first(where: { $0.id == approval.taskID }),
                  task.status == .awaitingApproval else { return nil }
            return (approval, task)
        }
    }

    public func device(id: String?) -> PocketDevice? {
        guard let id else { return nil }
        return snapshot?.devices.first { $0.id == id }
    }

    public func refresh() async {
        if snapshot == nil { state = .loading }
        do {
            snapshot = try await source.load()
            state = .ready
        } catch PocketDataError.offline {
            state = .offline
        } catch {
            state = .failed(error.localizedDescription)
        }
    }

    public func submit(_ request: String) async {
        let trimmed = request.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        do {
            _ = try await source.submit(request: trimmed)
            await refresh()
        } catch {
            lastError = error.localizedDescription
        }
    }

    public func decide(taskID: String, approve: Bool) async {
        busyTaskIDs.insert(taskID)
        defer { busyTaskIDs.remove(taskID) }
        do {
            _ = try await source.decide(taskID: taskID, approve: approve)
            await refresh()
        } catch {
            lastError = error.localizedDescription
        }
    }
}
