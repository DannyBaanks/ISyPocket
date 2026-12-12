// swift-tools-version: 6.0
import PackageDescription

// Standalone ISyPocket app, built from Linux with xtool:
//   cd pocket-app && xtool dev build --ipa
// Sources/ISyPocketUI is a symlink to ../../Sources/Pocket, the same code the
// full iSyCode-based app links, so there is one copy of the UI.
// xtool wants a single library product named like `product` in xtool.yml;
// the @main in ISyPocket makes the app executable.
let package = Package(
    name: "ISyPocket",
    platforms: [.iOS("16.4")],
    products: [.library(name: "ISyPocket", targets: ["ISyPocket"])],
    targets: [
        .target(name: "ISyPocketUI", path: "Sources/ISyPocketUI",
                swiftSettings: [.swiftLanguageMode(.v5)]),
        .target(name: "ISyPocket", dependencies: ["ISyPocketUI"], path: "Sources/ISyPocket",
                swiftSettings: [.swiftLanguageMode(.v5)]),
    ]
)
