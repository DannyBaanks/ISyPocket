import SwiftUI

public struct PocketHomeView: View {
    @ObservedObject var store: PocketStore
    var openApprovals: () -> Void
    var openActivity: () -> Void
    var manageLink: (() -> Void)?
    @State private var draft = ""
    @State private var selectedTask: PocketTask?
    @State private var guidance: String?
    @State private var latestTaskID: String?
    @State private var showingSuggestions = false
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
            ScrollViewReader { scroll in
                ScrollView {
                    PocketStateContainer(store: store) {
                        LazyVStack(alignment: .leading, spacing: PocketSpace.xl) {
                            if store.snapshot?.isDemoData == true { PocketDemoBanner() }
                            greeting
                            if let guidance {
                                PocketCard {
                                    Label(guidance, systemImage: "sparkles")
                                        .font(PocketFont.callout)
                                        .foregroundStyle(PocketPalette.textPrimary)
                                }
                            }
                            if store.tasks.isEmpty || guidance != nil || showingSuggestions { suggestionRow }
                            conversation
                            textMeCard
                        }
                        .padding(PocketSpace.l)
                    }
                }
                .scrollDismissesKeyboard(.interactively)
                .refreshable { await store.refresh() }
                .onChange(of: latestTaskID) { id in
                    if let id { scroll.scrollTo(id, anchor: .top) }
                }
            }
            .safeAreaInset(edge: .bottom, spacing: 0) {
                if store.state == .ready {
                    VStack(alignment: .leading, spacing: PocketSpace.s) {
                        if store.submitting {
                            Label("Preparando tu solicitud…", systemImage: "ellipsis")
                                .font(PocketFont.caption)
                                .foregroundStyle(PocketPalette.textSecondary)
                        }
                        composer
                    }
                    .padding(.horizontal, PocketSpace.l)
                    .padding(.vertical, PocketSpace.s)
                    .background(PocketPalette.background)
                    .overlay(alignment: .top) {
                        Divider().overlay(PocketPalette.border)
                    }
                }
            }
            .background(PocketPalette.background.ignoresSafeArea())
            .navigationTitle("ISyPocket")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if store.state == .ready && !store.tasks.isEmpty {
                    ToolbarItem(placement: .primaryAction) {
                        Button {
                            showingSuggestions.toggle()
                        } label: {
                            Label("Sugerencias", systemImage: "lightbulb")
                        }
                        .accessibilityAddTraits(showingSuggestions ? .isSelected : [])
                    }
                }
            }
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
        }
    }

    private var greeting: some View {
        VStack(alignment: .leading, spacing: PocketSpace.xs) {
            Text("¿En qué te ayudo hoy?")
                .font(PocketFont.display)
                .foregroundStyle(PocketPalette.textPrimary)
            Text(store.isLocal ? "Notas y recordatorios en este iPhone." : "Cuéntame qué necesitas. Aquí puedes seguir el avance.")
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
            TextField("Escribe una solicitud…", text: $draft, axis: .vertical)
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
            .opacity(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? 0.45 : 1)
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
    private var conversation: some View {
        let pending = store.pendingApprovals
        let active = store.tasks.filter { $0.status == .running || $0.status == .received }
        let finished = store.tasks.filter { task in
            ![.running, .received, .awaitingApproval].contains(task.status)
        }
        let attention = pending.map(\.task) + active
        let visible = Array(attention.prefix(3)) + Array(finished.prefix(3))
        if !visible.isEmpty {
            PocketSectionHeader("Tu conversación")
            ForEach(visible) { task in
                conversationTurn(task, approval: pending.first(where: { $0.task.id == task.id })?.approval)
                    .id(task.id)
            }
            if pending.count + active.count > 3 && !pending.isEmpty {
                Button("Ver permisos pendientes", action: openApprovals)
                    .buttonStyle(PocketSecondaryButtonStyle())
            }
            Button("Ver toda la actividad", action: openActivity)
                .buttonStyle(PocketSecondaryButtonStyle())
        }
    }

    private func conversationTurn(_ task: PocketTask, approval: PocketApproval?) -> some View {
        VStack(alignment: .leading, spacing: PocketSpace.s) {
            VStack(alignment: .trailing, spacing: PocketSpace.xs) {
                Text(task.channel == .iMessage ? "Tú por iMessage" : "Tú")
                    .font(PocketFont.caption)
                    .foregroundStyle(PocketPalette.textSecondary)
                Text(task.request)
                    .font(PocketFont.body)
                    .foregroundStyle(PocketPalette.textPrimary)
                    .padding(PocketSpace.m)
                    .background(PocketPalette.accentSoft, in: RoundedRectangle(cornerRadius: PocketRadius.button))
            }
            .frame(maxWidth: .infinity, alignment: .trailing)
            if let approval {
                PocketApprovalCard(store: store, approval: approval, task: task, showsRequest: false)
            } else {
                PocketCard {
                    VStack(alignment: .leading, spacing: PocketSpace.s) {
                        PocketStatusBadge(task.displayStatus)
                        if let summary = task.evidence?.summary, !summary.isEmpty {
                            Text(summary).lineLimit(5)
                        } else if let note = task.note {
                            Text(note)
                        } else if task.status == .running || task.status == .received {
                            Text(task.queued == true ? "Esperando al dispositivo." : "ISyPocket está trabajando en tu solicitud.")
                        }
                        Button(task.evidence == nil ? "Ver detalle" : "Ver recibo") {
                            selectedTask = task
                        }
                        .font(PocketFont.callout.weight(.semibold))
                        .foregroundStyle(PocketPalette.accent)
                        .frame(minHeight: PocketSpace.tap)
                    }
                    .font(PocketFont.callout)
                    .foregroundStyle(PocketPalette.textPrimary)
                }
            }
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
            latestTaskID = task.id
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
