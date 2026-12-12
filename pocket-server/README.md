# pocket-server (G2)

Vertical slice of ISyPocket's backend, in plain Node (no dependencies):

```
iMessage → Linq webhook (signed) → planner (closed catalogue) → one-time approval in the app → iPhone adapter → receipt
```

Everything runs with mocks by default: a fake Linq sender that only records messages, a keyword planner instead of Nebius, and a simulated iPhone that marks every receipt `(simulado)` / `DEMO-xxxx`.

```bash
npm test        # 20 tests: signatures, dedupe, ownership, catalogue, expiry, rejection, offline, provider error, privacy, HTTP E2E
npm run demo    # mock end-to-end transcript on 127.0.0.1
node scripts/serve.mjs              # server for the app (prints a one-run token)
../scripts/pocket-linux-check.sh    # Swift PocketHTTPDataSource against this server, on Linux
```

| File | What it does |
|---|---|
| `src/linq.mjs` | Standard Webhooks verification (HMAC-SHA256, 5 min tolerance, constant-time), `message.received` parsing |
| `src/planner.mjs` | Closed catalogue, `MockPlanner`, `NebiusPlanner` (off unless `apiKey` and `allowSpend: true`) |
| `src/tasks.mjs` | Rules: dedupe, linked sender, device ownership, one-time expiring approval, evidence required, rate limit, audit without message text |
| `src/device.mjs` | `SimulatedDevice` (the real iPhone adapter is not built) |
| `src/server.mjs` | HTTP on 127.0.0.1: `/webhooks/linq`, `/api/snapshot`, `/api/requests`, `/api/tasks`, `/api/tasks/:id/decision`, `/api/devices/retry` |
| `src/appapi.mjs` | Snapshot in the exact shape of the Swift `PocketSnapshot` |

Not done here: real Linq number, real Nebius calls, the real iPhone adapter, persistence (state is in memory). The app uses `PocketHTTPDataSource` only when `ISYPOCKET_SERVER` and `ISYPOCKET_TOKEN` are set; otherwise demo fixtures.
