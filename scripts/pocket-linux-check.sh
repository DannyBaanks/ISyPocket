#!/usr/bin/env bash
# Builds the Foundation-only part of Sources/Pocket for Linux and runs it
# against a local pocket-server (mocks only, 127.0.0.1).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$(mktemp -d)"
PORT="${POCKET_PORT:-8799}"
TOKEN="$(head -c 16 /dev/urandom | od -An -tx1 | tr -d ' \n')"
trap 'kill "${SERVER_PID:-}" 2>/dev/null || true; rm -rf "$OUT"' EXIT

SWIFTC="${SWIFTC:-$(command -v swiftc)}"
"$SWIFTC" -parse-as-library -o "$OUT/check" \
  "$ROOT/Sources/Pocket/PocketLocalDataSource.swift" \
  "$ROOT/Sources/Pocket/PocketModels.swift" \
  "$ROOT/Sources/Pocket/PocketDataSource.swift" \
  "$ROOT/Sources/Pocket/MockPocketDataSource.swift" \
  "$ROOT/Sources/Pocket/PocketHTTPDataSource.swift" \
  "$ROOT/scripts/linux-check/main.swift"
[ -x "$OUT/check" ] || { echo "build failed"; exit 1; }

POCKET_MOCK_ONLY=1 POCKET_PORT="$PORT" POCKET_APP_TOKEN="$TOKEN" node "$ROOT/pocket-server/scripts/serve.mjs" >"$OUT/server.log" 2>&1 &
SERVER_PID=$!
for _ in $(seq 50); do grep -q "on http" "$OUT/server.log" && break; sleep 0.1; done
ISYPOCKET_SERVER="http://127.0.0.1:$PORT" ISYPOCKET_TOKEN="$TOKEN" "$OUT/check"

node "$ROOT/scripts/linux-check/hub.mjs" "$OUT/check" "$OUT"
