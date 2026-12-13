import SwiftUI
import Security

private struct PocketLink: Codable {
    let url: URL
    let token: String

    var client: PocketHTTPDataSource {
        PocketHTTPDataSource(baseURL: url, token: token, session: URLSession(configuration: .ephemeral))
    }

    private static var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: "dev.isypocket.app",
         kSecAttrAccount as String: "pocket-server"]
    }

    static func saved() throws -> PocketLink? {
        var request = query
        request[kSecReturnData as String] = true
        var item: CFTypeRef?
        let status = SecItemCopyMatching(request as CFDictionary, &item)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = item as? Data else { throw storageError }
        return try JSONDecoder().decode(Self.self, from: data)
    }

    private static let storageError = PocketDataError.notAllowed("No se pudo acceder al llavero. Desbloquea el iPhone e inténtalo de nuevo.")

    func save() throws {
        let values: [String: Any] = [
            kSecValueData as String: try JSONEncoder().encode(self),
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        ]
        let status = SecItemUpdate(Self.query as CFDictionary, values as CFDictionary)
        if status == errSecItemNotFound {
            let item = Self.query.merging(values) { _, new in new }
            guard SecItemAdd(item as CFDictionary, nil) == errSecSuccess else { throw Self.storageError }
        } else if status != errSecSuccess {
            throw Self.storageError
        }
    }

    static func forget() throws {
        let status = SecItemDelete(query as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw storageError }
    }
}

public struct PocketAppView: View {
    @Binding var appearance: String
    @State private var source: PocketDataSource?
    @State private var linkURL = ""
    @State private var showingLink = false
    @State private var error: String?
    @State private var generation = UUID()

    public init(appearance: Binding<String>) {
        _appearance = appearance
    }

    public var body: some View {
        Group {
            if let source {
                PocketRootView(source: source, appearance: $appearance, manageLink: { showingLink = true })
                    .id(generation)
            } else if let error {
                PocketMessageView(symbol: "lock", title: "Conexión guardada",
                                  message: LocalizedStringKey(error), actionTitle: "Reintentar", action: restore)
            } else {
                ProgressView().onAppear(perform: restore)
            }
        }
        .sheet(isPresented: $showingLink) {
            PocketConnectionView(address: linkURL, linked: source is PocketHTTPDataSource) { client, url in
                source = client
                linkURL = url
                generation = UUID()
                showingLink = false
            }
        }
    }

    private func restore() {
        do {
            let link = try PocketLink.saved()
            linkURL = link?.url.absoluteString ?? ""
            if let remote = link?.client ?? PocketHTTPDataSource.fromEnvironment() {
                source = remote
            } else {
                source = PocketLocalDataSource()
            }
        } catch {
            self.error = error.localizedDescription
        }
    }
}

private struct PocketConnectionView: View {
    @Environment(\.dismiss) private var dismiss
    @State var address: String
    let linked: Bool
    let select: (PocketDataSource, String) -> Void
    @State private var token = ""
    @State private var checking = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("https://tu-servidor", text: $address)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    SecureField("Clave de la app", text: $token)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    Button(checking ? "Comprobando…" : "Comprobar y vincular") {
                        Task { await connect() }
                    }
                    .disabled(address.isEmpty || token.isEmpty)
                } header: {
                    Text("Servidor de ISyPocket")
                } footer: {
                    Text("Usa la URL HTTPS de tu servidor y su clave de app. Se guardan en el llavero de este iPhone. La actividad local y la del servidor se consultan por separado.")
                }
                if let error { Text(error).foregroundStyle(PocketPalette.danger) }
                if linked {
                    Button("Desvincular y usar este iPhone", role: .destructive) {
                        do {
                            try PocketLink.forget()
                            select(PocketLocalDataSource(), "")
                        } catch { self.error = error.localizedDescription }
                    }
                }
            }
            .disabled(checking)
            .navigationTitle("Conexión")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { dismiss() }.disabled(checking)
                }
            }
        }
        .interactiveDismissDisabled(checking)
        .tint(PocketPalette.accent)
    }

    @MainActor private func connect() async {
        guard !checking else { return }
        let key = token.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let url = URL(string: address.trimmingCharacters(in: .whitespacesAndNewlines)),
              url.scheme?.lowercased() == "https", url.host?.isEmpty == false,
              url.user == nil, url.password == nil, url.query == nil, url.fragment == nil,
              key.count >= 16 else {
            error = "Revisa la dirección HTTPS y la clave de la app."
            return
        }
        checking = true
        defer { checking = false }
        do {
            let link = PocketLink(url: url, token: key)
            let client = link.client
            _ = try await client.load()
            try link.save()
            select(client, url.absoluteString)
        } catch {
            self.error = error.localizedDescription
        }
    }
}
