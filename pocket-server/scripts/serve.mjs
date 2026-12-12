// Run the ISyPocket server. Mocks by default; nothing leaves the machine.
//   POCKET_PORT (default 8787), POCKET_HOST (default 127.0.0.1)
//   POCKET_APP_TOKEN (default: random, printed once)
// Real Linq mode (all three needed; put them in your shell or in .linq.env):
//   LINQ_API_KEY          your Linq key (never printed)
//   LINQ_WEBHOOK_SECRET   written by scripts/linq-subscribe.mjs
//   POCKET_OWNER_HANDLE   your own number/handle as Linq reports it (E.164, e.g. +52...)
// The planner and the iPhone stay simulated in every mode.
import { randomBytes } from "node:crypto";
import { RecordingSender, LinqSender } from "../src/linq.mjs";
import { MockPlanner } from "../src/planner.mjs";
import { SimulatedDevice } from "../src/device.mjs";
import { TaskService } from "../src/tasks.mjs";
import { createPocketServer } from "../src/server.mjs";
import { loadLocalEnv } from "../src/env.mjs";

const loaded = loadLocalEnv();
const env = process.env;
const port = Number(env.POCKET_PORT ?? 8787);
const host = env.POCKET_HOST ?? "127.0.0.1";
const appToken = env.POCKET_APP_TOKEN ?? randomBytes(16).toString("hex");

const wantsLinq = Boolean(env.LINQ_API_KEY);
if (wantsLinq) {
  const missing = ["LINQ_WEBHOOK_SECRET", "POCKET_OWNER_HANDLE"].filter((k) => !env[k]);
  if (missing.length) {
    console.error(`Linq mode needs: ${missing.join(", ")}. Run scripts/linq-subscribe.mjs first, and set your handle.`);
    process.exit(1);
  }
}
const ownerHandle = wantsLinq ? env.POCKET_OWNER_HANDLE : "+15550000001"; // fictional in mock mode
const webhookSecret = env.LINQ_WEBHOOK_SECRET ?? "whsec_" + randomBytes(24).toString("base64");
const sender = wantsLinq ? new LinqSender({ apiKey: env.LINQ_API_KEY, log: (m) => console.error(m) }) : new RecordingSender();

const device = new SimulatedDevice({ id: "demo-iphone", owner: "demo-user" });
device.name = "iPhone de Daniel";
device.model = "Simulado";
const service = new TaskService({
  identities: new Map([[ownerHandle, { userId: "demo-user", deviceId: "demo-iphone" }]]),
  devices: new Map([["demo-iphone", device]]),
  planner: new MockPlanner(),
  sender,
});
const server = createPocketServer({ service, webhookSecret, appToken, ownerId: "demo-user", profile: { ownerName: "Daniel" } });
server.listen(port, host, () => {
  console.log(`ISyPocket server on http://${host}:${port} · messaging: ${wantsLinq ? "Linq (real)" : "mock"} · planner: mock · iPhone: simulated`);
  if (loaded.length) console.log(`Loaded from .linq.env: ${loaded.join(", ")}`);
  if (!env.POCKET_APP_TOKEN) console.log(`App token for this run: ${appToken}`);
  if (host !== "127.0.0.1") console.log("Warning: listening beyond localhost.");
});
