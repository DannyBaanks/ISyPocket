import Foundation

// Pure Foundation on purpose: these types compile and test on Linux too.

/// Where a request came from.
public enum PocketChannel: String, Codable, Sendable {
    case iMessage
    case app
}

/// Lifecycle of one request. Matches the states in PLAN.md / the compose.
public enum PocketTaskStatus: String, Codable, CaseIterable, Sendable {
    case received
    case awaitingApproval = "awaiting_approval"
    case running
    case completed
    case denied
    case failed
    case unknown
}

/// The closed catalogue of things ISyPocket may do on a device.
/// The model can only pick one of these; it never gets a shell.
public enum PocketActionKind: String, Codable, CaseIterable, Sendable {
    case createNote = "create_note"
    case openDemoScreen = "open_demo_screen"
    case summarizeActivity = "summarize_activity"
    case recallMemory = "recall_memory"
    case listProjects = "list_projects"
    case checkDisk = "check_disk"
    case githubRepos = "github_repos"
    case githubIssues = "github_issues"
    case githubCreateIssue = "github_create_issue"
    case systemHealth = "system_health"
    case hubDiscover = "hub_discover"
    case weather = "weather"
    case webFetch = "web_fetch"
    case fxRate = "fx_rate"
    case reminderAdd = "reminder_add"
    case reminderList = "reminder_list"
    case githubPublicRepo = "github_public_repo"
    case heartbeatSchedule = "heartbeat_schedule"
    case heartbeatList = "heartbeat_list"
    case heartbeatCancel = "heartbeat_cancel"
    case subagentSpawn = "subagent_spawn"
    case subagentList = "subagent_list"
    case consoleSpawn = "console_spawn"
    case consoleList = "console_list"
    case consoleCapture = "console_capture"
    case consoleSend = "console_send"
    case chatReply = "chat_reply"
    case agentTask = "agent_task"

    public var title: String {
        switch self {
        case .createNote: return "Crear una nota"
        case .openDemoScreen: return "Abrir la pantalla de demo"
        case .summarizeActivity: return "Resumir tu actividad"
        case .recallMemory: return "Buscar en tu memoria (ISyMem)"
        case .listProjects: return "Ver tus proyectos y pendientes"
        case .checkDisk: return "Revisar espacio en disco"
        case .githubRepos: return "Ver tus repos de GitHub"
        case .githubIssues: return "Ver issues de GitHub"
        case .githubCreateIssue: return "Crear un issue en GitHub"
        case .systemHealth: return "Revisar salud del equipo (RAM/CPU)"
        case .hubDiscover: return "Ver servidores y tools del PocketMCP Hub"
        case .weather: return "Consultar el clima en vivo"
        case .webFetch: return "Leer una página web pública"
        case .fxRate: return "Consultar tipo de cambio"
        case .reminderAdd: return "Crear un recordatorio"
        case .reminderList: return "Ver tus recordatorios"
        case .githubPublicRepo: return "Inspeccionar repo público de GitHub"
        case .heartbeatSchedule: return "Programar tarea / heartbeat periódico"
        case .heartbeatList: return "Ver tareas programadas (heartbeat)"
        case .heartbeatCancel: return "Cancelar tarea programada (heartbeat)"
        case .subagentSpawn: return "Lanzar sub-agente autónomo en 2º plano"
        case .subagentList: return "Ver sub-agentes activos y resultados"
        case .consoleSpawn: return "Abrir consola CLI (agy/claude/codex/opencode)"
        case .consoleList: return "Ver consolas CLI activas y disponibles"
        case .consoleCapture: return "Leer pantalla de consola activa"
        case .consoleSend: return "Enviar texto a una consola activa"
        case .chatReply: return "Respuesta del agente"
        case .agentTask: return "Ejecutar agente autónomo en sandbox"
        }
    }

    /// Plain-language limits shown on the approval screen.
    public var wontDo: [String] {
        switch self {
        case .createNote:
            return ["No lee tus otras notas", "No comparte la nota con nadie"]
        case .openDemoScreen:
            return ["Solo abre la pantalla de demo de ISyPocket", "No toca otras apps"]
        case .summarizeActivity:
            return ["Solo usa el historial de ISyPocket", "No lee mensajes ni correos"]
        case .recallMemory:
            return ["Solo lectura en tu memoria ISyMem", "No modifica ni comparte notas"]
        case .listProjects:
            return ["Solo consulta el índice de proyectos", "No cambia ningún repositorio"]
        case .checkDisk:
            return ["Solo lectura de espacio en disco", "No borra ni mueve archivos"]
        case .githubRepos:
            return ["Solo lista tus repositorios recientes", "No clona ni modifica código"]
        case .githubIssues:
            return ["Solo lee issues abiertos del repositorio", "No cierra ni edita issues"]
        case .githubCreateIssue:
            return ["Solo crea un issue con tu aprobación", "No hace push, merge ni borra nada"]
        case .agentTask:
            return ["Corre aislado dentro del workspace del sandbox", "No recibe tus API keys ni puede usar sudo"]
        default: return []
        }
    }

    public var symbol: String {
        switch self {
        case .createNote: return "note.text"
        case .openDemoScreen: return "rectangle.on.rectangle"
        case .summarizeActivity: return "text.alignleft"
        case .recallMemory: return "brain.head.profile"
        case .listProjects: return "folder"
        case .checkDisk: return "internaldrive"
        case .githubRepos: return "chevron.left.forwardslash.chevron.right"
        case .githubIssues: return "exclamationmark.circle"
        case .githubCreateIssue: return "plus.circle"
        case .reminderAdd, .reminderList: return "checklist"
        case .weather: return "cloud.sun"
        case .systemHealth: return "waveform.path.ecg"
        case .fxRate: return "dollarsign.circle"
        case .heartbeatList, .heartbeatCancel, .heartbeatSchedule: return "clock"
        case .chatReply: return "message"
        case .githubPublicRepo, .webFetch: return "globe"
        case .hubDiscover: return "network"
        case .subagentList, .subagentSpawn: return "person.2"
        case .agentTask, .consoleList, .consoleCapture, .consoleSend, .consoleSpawn: return "terminal"
        }
    }
}

public struct PocketAction: Codable, Hashable, Sendable {
    public var kind: PocketActionKind
    /// Short, already-validated parameters (e.g. the note title).
    public var detail: String

    public init(kind: PocketActionKind, detail: String) {
        self.kind = kind
        self.detail = detail
    }
}

/// Proof that something actually happened on the device.
public struct PocketEvidence: Codable, Hashable, Sendable {
    public var summary: String
    public var recordedAt: Date
    public var simulated: Bool?
    public var receiptCode: String

    public init(summary: String, recordedAt: Date, receiptCode: String) {
        self.summary = summary
        self.recordedAt = recordedAt
        self.receiptCode = receiptCode
    }
}

public struct PocketTask: Identifiable, Codable, Hashable, Sendable {
    public var id: String
    public var request: String
    public var channel: PocketChannel
    public var status: PocketTaskStatus
    public var action: PocketAction?
    public var deviceID: String?
    public var createdAt: Date
    public var updatedAt: Date
    public var evidence: PocketEvidence?
    /// Shown when the task was denied or failed.
    public var queued: Bool?
    public var note: String?

    public init(id: String, request: String, channel: PocketChannel, status: PocketTaskStatus,
                action: PocketAction? = nil, deviceID: String? = nil, createdAt: Date,
                updatedAt: Date? = nil, evidence: PocketEvidence? = nil, note: String? = nil) {
        self.id = id
        self.request = request
        self.channel = channel
        self.status = status
        self.action = action
        self.deviceID = deviceID
        self.createdAt = createdAt
        self.updatedAt = updatedAt ?? createdAt
        self.evidence = evidence
        self.note = note
    }

    /// The status the UI may show. "Completed" without evidence is never shown
    /// as done: it becomes "unknown" until there is proof.
    public var displayStatus: PocketTaskStatus {
        if status == .completed && evidence == nil { return .unknown }
        return status
    }
}

public enum PocketConnection: String, Codable, Sendable {
    /// Verified live connection. Only a real adapter may set this.
    case connected
    case offline
    case notPaired = "not_paired"
    /// Demo data: never presented as a real connection.
    case simulated
}

public struct PocketDevice: Identifiable, Codable, Hashable, Sendable {
    public var id: String
    public var name: String
    public var model: String
    public var connection: PocketConnection
    public var lastSeen: Date?
    public var allowedActions: [PocketActionKind]

    public init(id: String, name: String, model: String, connection: PocketConnection,
                lastSeen: Date?, allowedActions: [PocketActionKind]) {
        self.id = id
        self.name = name
        self.model = model
        self.connection = connection
        self.lastSeen = lastSeen
        self.allowedActions = allowedActions
    }
}

/// A one-time approval. There are no standing permissions.
public struct PocketApproval: Identifiable, Codable, Hashable, Sendable {
    public var id: String { taskID }
    public var taskID: String
    public var requestedBy: String
    public var expiresAt: Date

    public init(taskID: String, requestedBy: String, expiresAt: Date) {
        self.taskID = taskID
        self.requestedBy = requestedBy
        self.expiresAt = expiresAt
    }

    public func isExpired(now: Date) -> Bool { now >= expiresAt }
}

/// What a screen is doing right now.
public enum PocketLoadState: Equatable, Sendable {
    case loading
    case ready
    case offline
    case failed(String)
}

/// Where the integration behind a setting stands. Shown verbatim in Settings.
public enum PocketIntegrationState: String, Codable, Sendable {
    case live
    case simulated
    case notConfigured = "not_configured"
}

public struct PocketSnapshot: Codable, Sendable {
    public var ownerName: String
    public var pocketNumberLabel: String
    public var tasks: [PocketTask]
    public var devices: [PocketDevice]
    public var approvals: [PocketApproval]
    public var messaging: PocketIntegrationState
    public var planner: PocketIntegrationState
    /// True whenever any of the above is fixture data.
    public var plannerName: String?
    public var isDemoData: Bool

    public init(ownerName: String, pocketNumberLabel: String, tasks: [PocketTask], devices: [PocketDevice],
                approvals: [PocketApproval], messaging: PocketIntegrationState,
                planner: PocketIntegrationState, isDemoData: Bool) {
        self.ownerName = ownerName
        self.pocketNumberLabel = pocketNumberLabel
        self.tasks = tasks
        self.devices = devices
        self.approvals = approvals
        self.messaging = messaging
        self.planner = planner
        self.isDemoData = isDemoData
    }
}
