import SwiftUI

public struct PocketHomeView: View {
    @ObservedObject var store: PocketStore
    var openApprovals: () -> Void
    var openActivity: () -> Void
    var manageLink: (() -> Void)?
    @State private var draft = ""
    @State private var selectedTask: PocketTask?
    @State private var guidance: String?
    @FocusState private var composing: Bool

    public init(store: PocketStore, openApprovals: @escaping () -> Void, openActivity: @escaping () -> Void,
                manageLink: (() -> Void)? = nil) {
        self.store = store
        self.openApprovals = openApprovals
        self.openActivity = openActivity
        self.manageLink = manageLink
    }

    private var suggestions: [(String, String)] {
        if store.isLocal {
            return [("Prepara una nota de prueba", "note.text"), ("Ver mis notas", "book"),
                    ("Recuérdame comprar café", "checklist"), ("¿Qué tengo pendiente?", "list.bullet"),
                    ("Resume mi actividad", "text.alignleft")]
        }
        return [
            ("Prepara una nota de prueba", "note.text"),
            ("Ver mis recordatorios", "checklist"),
            ("Revisa el espacio en disco", "internaldrive"),
        ]
    }

    public var body: some View {
        NavigationStack {
            ScrollView {
                PocketStateContainer(store: store) {
                    VStack(alignment: .leading, spacing: PocketSpace.l) {
                        if store.snapshot?.isDemoData == true { PocketDemoBanner() }
                        greeting
                        composer
                        if store.submitting {
                            Label("Preparando tu solicitud…", systemImage: "ellipsis")
                                .font(PocketFont.callout)
                                .foregroundStyle(PocketPalette.textSecondary)
                        }
                        if let guidance {
                            PocketCard {
                                Label(guidance, systemImage: "sparkles")
                                    .font(PocketFont.callout)
                                    .foregroundStyle(PocketPalette.textPrimary)
                            }
                        }
                        suggestionRow
                        approvalsTeaser
                        activeTasks
                        recent
                        textMeCard
                    }
                    .padding(PocketSpace.l)
                }
            }
            .background(PocketPalette.background.ignoresSafeArea())
            .refreshable { await store.refresh() }
            .navigationTitle("Inicio")
            .navigationBarTitleDisplayMode(.inline)
            .sheet(item: $selectedTask) { task in
                NavigationStack {
                    PocketReceiptView(store: store, taskID: task.id)
                        .toolbar {
                            ToolbarItem(placement: .confirmationAction) {
                                Button("Listo") { selectedTask = nil }
                            }
                        }
                }
            }
            .navigationDestination(for: PocketTask.self) { task in
                PocketReceiptView(store: store, taskID: task.id)
            }
        }
    }

    private var greeting: some View {
        VStack(alignment: .leading, spacing: PocketSpace.xs) {
            Text("Hola, \(store.snapshot?.ownerName ?? "")")
                .font(PocketFont.display)
                .foregroundStyle(PocketPalette.textPrimary)
            Text("¿Qué quieres que haga?")
                .font(PocketFont.body)
                .foregroundStyle(PocketPalette.textSecondary)
        }
        .accessibilityElement(children: .combine)
    }

    private var textMeCard: some View {
        PocketCard {
            HStack(alignment: .top, spacing: PocketSpace.m) {
                Image(systemName: "message.fill")
                    .font(.title2)
                    .foregroundStyle(PocketPalette.onAccent)
                    .frame(width: 48, height: 48)
                    .background(PocketPalette.accent, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: PocketSpace.xs) {
                    if store.isLocal {
                        Text("En este iPhone").font(PocketFont.headline)
                        Text("Tus notas y recordatorios se guardan aquí.")
                            .font(PocketFont.callout)
                            .foregroundStyle(PocketPalette.textSecondary)
                        if let manageLink {
                            Button("Conectar iMessage", action: manageLink)
                                .font(PocketFont.callout.weight(.semibold))
                                .foregroundStyle(PocketPalette.accent)
                                .frame(minHeight: PocketSpace.tap)
                        }
                    } else {
                        Text("Escríbele por iMessage").font(PocketFont.headline)
                        Text("Pide una tarea y consulta aquí los permisos pendientes.")
                            .font(PocketFont.callout)
                            .foregroundStyle(PocketPalette.textSecondary)
                        let number = store.snapshot?.pocketNumberLabel ?? ""
                        if store.snapshot?.messaging == .live,
                           number.range(of: #"^\+[1-9][0-9]{6,14}$"#, options: .regularExpression) != nil,
                           let url = URL(string: "sms:\(number)") {
                            Link(number, destination: url).font(PocketFont.mono)
                                .foregroundStyle(PocketPalette.accent)
                                .accessibilityLabel("Abrir Mensajes con \(number)")
                        } else {
                            Text(number).font(PocketFont.mono).foregroundStyle(PocketPalette.textSecondary)
                        }
                    }
                }
            }
            .foregroundStyle(PocketPalette.textPrimary)
        }
    }

    private var composer: some View {
        HStack(spacing: PocketSpace.s) {
            TextField("Pídele algo a ISyPocket…", text: $draft, axis: .vertical)
                .lineLimit(1...4)
                .focused($composing)
                .font(PocketFont.body)
                .padding(.horizontal, PocketSpace.l)
                .padding(.vertical, PocketSpace.m)
                .frame(minHeight: PocketSpace.tap)
                .background(PocketPalette.surface, in: RoundedRectangle(cornerRadius: PocketRadius.card, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: PocketRadius.card, style: .continuous)
                    .strokeBorder(composing ? PocketPalette.accent : PocketPalette.border))
                .submitLabel(.send)
                .onSubmit(send)
            Button(action: send) {
                Group {
                    if store.submitting { ProgressView().tint(PocketPalette.onAccent) }
                    else { Image(systemName: "arrow.up") }
                }
                    .font(.headline)
                    .foregroundStyle(PocketPalette.onAccent)
                    .frame(width: PocketSpace.tap + 4, height: PocketSpace.tap + 4)
                    .background(PocketPalette.accent, in: Circle())
            }
            .disabled(store.submitting || draft.trimmingCharacters(in: .whitespaces).isEmpty)
            .opacity(draft.trimmingCharacters(in: .whitespaces).isEmpty ? 0.45 : 1)
            .accessibilityLabel("Enviar solicitud")
        }
    }

    private var suggestionRow: some View {
        VStack(alignment: .leading, spacing: PocketSpace.s) {
            Text("Prueba con").font(PocketFont.caption).foregroundStyle(PocketPalette.textSecondary)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: PocketSpace.s) {
                    ForEach(suggestions, id: \.0) { suggestion in
                        PocketChip(suggestion.0, symbol: suggestion.1) {
                            guidance = nil
                            draft = suggestion.0
                            composing = true
                        }
                    }
                }
            }
        }
    }

    @ViewBuilder
    private var approvalsTeaser: some View {
        let pending = store.pendingApprovals
        if let first = pending.first {
            Button(action: openApprovals) {
                PocketCard(highlighted: true) {
                    HStack(spacing: PocketSpace.m) {
                        Image(systemName: "hand.raised.fill")
                            .font(.title3)
                            .foregroundStyle(PocketPalette.attention)
                            .accessibilityHidden(true)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(pending.count == 1 ? "1 solicitud espera tu OK" : "\(pending.count) solicitudes esperan tu OK")
                                .font(PocketFont.headline)
                            Text(first.task.action?.kind.title ?? first.task.request)
                                .font(PocketFont.callout)
                                .foregroundStyle(PocketPalette.textSecondary)
                        }
                        Spacer()
                        Image(systemName: "chevron.right").foregroundStyle(PocketPalette.textSecondary)
                    }
                    .foregroundStyle(PocketPalette.textPrimary)
                }
            }
            .buttonStyle(.plain)
        }
    }

    @ViewBuilder
    private var activeTasks: some View {
        let running = store.tasks.filter { $0.status == .running || $0.status == .received }
        if !running.isEmpty {
            PocketSectionHeader("En curso")
            ForEach(running) { task in
                NavigationLink(value: task) { PocketTaskRow(task: task) }
                    .buttonStyle(.plain)
            }
        }
    }

    @ViewBuilder
    private var recent: some View {
        PocketSectionHeader("Recientes")
        let items = Array(store.tasks.filter {
            $0.status != .running && $0.status != .received && $0.status != .awaitingApproval
        }.prefix(3))
        if items.isEmpty {
            PocketCard {
                PocketMessageView(symbol: "sparkles", title: "Todavía nada por aquí",
                                  message: "Tu primera solicitud aparecerá aquí con su recibo.")
            }
        } else {
            VStack(spacing: PocketSpace.s) {
                ForEach(items) { task in
                    NavigationLink(value: task) { PocketTaskRow(task: task) }
                        .buttonStyle(.plain)
                }
            }
            Button("Ver toda la actividad", action: openActivity)
                .font(PocketFont.callout.weight(.semibold))
                .foregroundStyle(PocketPalette.accent)
                .frame(minHeight: PocketSpace.tap)
        }
    }

    private func send() {
        let text = draft
        composing = false
        let normalized = text.trimmingCharacters(in: .whitespacesAndNewlines.union(.punctuationCharacters))
            .folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Locale(identifier: "es"))
        if store.isLocal && ["hola", "buenas", "buenos dias", "que puedes hacer", "ayuda"].contains(normalized) {
            guidance = "Puedo guardar una nota, anotarte un recordatorio o buscar en tus notas. Prueba «Nota: mi próxima idea»."
            draft = ""
            return
        }
        guidance = nil
        Task {
            guard let task = await store.submit(text) else { return }
            if draft == text { draft = "" }
            if task.status == .awaitingApproval { openApprovals() }
            else { selectedTask = task }
        }
    }
}

/// One line in a list of requests.
public struct PocketTaskRow: View {
    let task: PocketTask

    public init(task: PocketTask) { self.task = task }

    public var body: some View {
        PocketCard {
            HStack(alignment: .top, spacing: PocketSpace.m) {
                Image(systemName: task.channel == .iMessage ? "message" : "iphone")
                    .font(.body)
                    .foregroundStyle(PocketPalette.accent)
                    .frame(width: 32, height: 32)
                    .background(PocketPalette.accentSoft, in: Circle())
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: PocketSpace.xs) {
                    Text(task.request)
                        .font(PocketFont.body.weight(.medium))
                        .foregroundStyle(PocketPalette.textPrimary)
                        .lineLimit(2)
                    HStack(spacing: PocketSpace.s) {
                        PocketStatusBadge(task.displayStatus)
                        Text(task.updatedAt.pocketRelative)
                            .font(PocketFont.caption)
                            .foregroundStyle(PocketPalette.textSecondary)
                    }
                }
                Spacer(minLength: 0)
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityHint("Abre el recibo")
    }
}
