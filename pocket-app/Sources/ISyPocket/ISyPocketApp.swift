import SwiftUI
import ISyPocketUI

@main
struct ISyPocketApp: App {
    @AppStorage("isypocket.appearance") private var appearance = "automatic"

    var body: some Scene {
        WindowGroup {
            PocketAppView(appearance: $appearance)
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
