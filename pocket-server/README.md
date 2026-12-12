# pocket-server (G2)

Vertical slice of ISyPocket's backend, in plain Node (no dependencies):

```
iMessage → Linq webhook (signed) → planner (closed catalogue) → one-time approval in the app → iPhone adapter → receipt
```

Everything runs with mocks by default: a fake Linq sender that only records messages, a keyword planner instead of Nebius, and a simulated iPhone that marks every receipt `(simulado)` / `DEMO-xxxx`.

```bash
npm run install-reqs  # verifica Node >= 20, instala @linqapp/cli y cloudflared si faltan, corre tests
npm run setup         # asistente interactivo para poner tus propias API keys en .linq.env (chmod 600)
npm run doctor        # verifica Linq, Nebius/NIM, ISyMCP Hub, GitHub y puerto local sin imprimir claves
npm test              # pruebas unitarias y HTTP E2E
npm run demo          # mock end-to-end transcript on 127.0.0.1
npm start             # arranca el servidor (prints a one-run app token)
../scripts/pocket-linux-check.sh    # Swift PocketHTTPDataSource against this server, on Linux
```

Guía completa copy-paste para conectar tus cuentas (Linq, Nebius, GitHub, ISyMCP): **[SETUP_GUIDE.md](./SETUP_GUIDE.md)** · Plantilla: **[.linq.env.example](./.linq.env.example)** · Requisitos: **[requirements.txt](./requirements.txt)**.

| File | What it does |
|---|---|
| `src/linq.mjs` | Standard Webhooks verification (HMAC-SHA256, 5 min tolerance, constant-time), `message.received` parsing |
| `src/planner.mjs` | Closed catalogue, `MockPlanner`, `NebiusPlanner` (off unless `apiKey` and `allowSpend: true`) |
| `src/tasks.mjs` | Rules: dedupe, linked sender, device ownership, one-time expiring approval, evidence required, rate limit, audit without message text |
| `src/device.mjs` | `SimulatedDevice` (the real iPhone adapter is not built) |
| `src/server.mjs` | HTTP on 127.0.0.1: `/webhooks/linq`, `/api/snapshot`, `/api/requests`, `/api/tasks`, `/api/tasks/:id/decision`, `/api/devices/retry` |
| `src/appapi.mjs` | Snapshot in the exact shape of the Swift `PocketSnapshot` |

Not done here: real Linq number, real Nebius calls, the real iPhone adapter, persistence (state is in memory). The app uses `PocketHTTPDataSource` only when `ISYPOCKET_SERVER` and `ISYPOCKET_TOKEN` are set; otherwise demo fixtures.

## Real Linq (messaging only; planner and iPhone stay simulated)

Run these yourself; the key and the signing secret are never printed or committed.

```bash
cd pocket-server
echo 'LINQ_API_KEY=<your key>' >> .linq.env && chmod 600 .linq.env   # .linq.env is git-ignored
echo 'POCKET_OWNER_HANDLE=+52XXXXXXXXXX' >> .linq.env                # your own number, as Linq sends it
cloudflared tunnel --url http://127.0.0.1:8787                       # terminal 1: note the https URL
node scripts/linq-subscribe.mjs https://<tunnel-host>/webhooks/linq  # once: saves LINQ_WEBHOOK_SECRET to .linq.env
node scripts/serve.mjs                                               # terminal 2: says "messaging: Linq (real)"
```

Then text the Linq number from your phone (sandbox is inbound-first). Only `POCKET_OWNER_HANDLE` is linked; other numbers get no reply. Approve in the app or with `curl` against `/api/tasks/:id/decision`.
