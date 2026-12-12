import SwiftUI
import ISyPocketUI

/// Standalone ISyPocket build. Runs on demo data only; the full app
/// (App/IysCodeMovilApp.swift) adds "Modo avanzado" with the iSyCode tools.
@main
struct ISyPocketApp: App {
    @AppStorage("isypocket.appearance") private var appearance = "automatic"

    var body: some Scene {
        WindowGroup {
            PocketRootView(source: MockPocketDataSource(), appearance: $appearance)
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
