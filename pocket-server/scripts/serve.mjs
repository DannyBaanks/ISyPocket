// Run the G2 server for the app to talk to. Mocks only; nothing leaves the machine.
//   POCKET_PORT (default 8787), POCKET_HOST (default 127.0.0.1)
//   POCKET_APP_TOKEN (default: random, printed once)
//   LINQ_WEBHOOK_SECRET (default: random throwaway; no Linq account is used)
import { randomBytes } from "node:crypto";
import { RecordingSender } from "../src/linq.mjs";
import { MockPlanner } from "../src/planner.mjs";
import { SimulatedDevice } from "../src/device.mjs";
import { TaskService } from "../src/tasks.mjs";
import { createPocketServer } from "../src/server.mjs";

const port = Number(process.env.POCKET_PORT ?? 8787);
const host = process.env.POCKET_HOST ?? "127.0.0.1";
const appToken = process.env.POCKET_APP_TOKEN ?? randomBytes(16).toString("hex");
const webhookSecret = process.env.LINQ_WEBHOOK_SECRET ?? "whsec_" + randomBytes(24).toString("base64");

const device = new SimulatedDevice({ id: "demo-iphone", owner: "demo-user" });
device.name = "iPhone de Daniel";
device.model = "Simulado";
const service = new TaskService({
  identities: new Map([["+15550000001", { userId: "demo-user", deviceId: "demo-iphone" }]]),
  devices: new Map([["demo-iphone", device]]),
  planner: new MockPlanner(),
  sender: new RecordingSender(),
});
const server = createPocketServer({ service, webhookSecret, appToken, ownerId: "demo-user", profile: { ownerName: "Daniel" } });
server.listen(port, host, () => {
  console.log(`ISyPocket server (mocks) on http://${host}:${port}`);
  if (!process.env.POCKET_APP_TOKEN) console.log(`App token for this run: ${appToken}`);
  if (host !== "127.0.0.1") console.log("Warning: listening beyond localhost.");
});
