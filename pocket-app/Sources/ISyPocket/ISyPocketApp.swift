import SwiftUI
import ISyPocketUI

/// Standalone ISyPocket build. Uses demo data unless ISYPOCKET_SERVER and
/// ISYPOCKET_TOKEN point it at pocket-server (still mocks behind it).
/// The full app (App/IysCodeMovilApp.swift) adds "Modo avanzado" with the iSyCode tools.
@main
struct ISyPocketApp: App {
    @AppStorage("isypocket.appearance") private var appearance = "automatic"
    private let source: PocketDataSource = PocketHTTPDataSource.fromEnvironment() ?? MockPocketDataSource()

    var body: some Scene {
        WindowGroup {
            PocketRootView(source: source, appearance: $appearance)
                .preferredColorScheme(colorScheme)
        }
    }

    private var colorScheme: ColorScheme? {
        switch appearance {
        case "light": return .light
        case "dark": return .dark
        default: return nil
        }
    }
}
