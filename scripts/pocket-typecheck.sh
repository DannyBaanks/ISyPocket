#!/usr/bin/env bash
# Typecheck the ISyPocket SwiftUI layer (Sources/Pocket) against the real iOS SDK
# from Linux, using the xtool Darwin SDK. Does not need the rest of the app.
# usage: scripts/pocket-typecheck.sh
set -euo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
bundle="${DARWIN_SDK_BUNDLE:-$HOME/.swiftpm/swift-sdks/darwin.artifactbundle}"
sdk="$(ls -d "$bundle"/Developer/Platforms/iPhoneOS.platform/Developer/SDKs/iPhoneOS[0-9]*.sdk | sort -V | tail -1)"
resources="$bundle/Developer/Toolchains/XcodeDefault.xctoolchain/usr/lib/swift"

# The SDK's swiftinterfaces must match the compiler: prefer the swiftly 6.4.2 toolchain.
swiftc="${SWIFTC:-}"
if [[ -z "$swiftc" ]]; then
    for candidate in "$HOME"/.local/share/swiftly/toolchains/6.4.2*/usr/bin/swiftc "$(command -v swiftc)"; do
        [[ -x "$candidate" ]] && { swiftc="$candidate"; break; }
    done
fi

echo "swiftc: $swiftc"
echo "sdk:    $sdk"
"$swiftc" -typecheck \
    -sdk "$sdk" \
    -target arm64-apple-ios16.4 \
    -resource-dir "$resources" \
    -Xfrontend -enable-cross-import-overlays \
    -swift-version 5 \
    -module-name ISyPocketUI \
    "$repo"/Sources/Pocket/*.swift
echo "OK: Sources/Pocket typechecks for arm64-apple-ios16.4"
