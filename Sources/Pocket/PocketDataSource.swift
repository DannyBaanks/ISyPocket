import Foundation

/// Everything the screens read and the few things they can ask for.
/// Implementations: MockPocketDataSource (fixtures) and PocketHTTPDataSource (pocket-server).
public protocol PocketDataSource: Sendable {
    func load() async throws -> PocketSnapshot
    func submit(request: String) async throws -> PocketTask
    func decide(taskID: String, approve: Bool) async throws -> PocketTask
}

public enum PocketDataError: Error, LocalizedError, Equatable {
    case offline
    case notFound
    case expired
    case notAllowed(String)

    public var errorDescription: String? {
        switch self {
        case .offline: return "Sin conexión. Lo intentamos de nuevo cuando vuelvas a tener red."
        case .notFound: return "Esa solicitud ya no existe."
        case .expired: return "La aprobación venció. Pídelo otra vez por mensaje."
        case .notAllowed(let why): return why
        }
    }
}
