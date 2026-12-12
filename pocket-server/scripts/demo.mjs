// Mock end-to-end demo. No network, no accounts, no credentials, nothing on a phone.
// Runs the real server on 127.0.0.1 with a throwaway secret, sends a signed fake
// Linq webhook, approves through the app API and prints what each side saw.
import { randomBytes } from "node:crypto";
import { signWebhook, RecordingSender } from "../src/linq.mjs";
import { MockPlanner } from "../src/planner.mjs";
import { SimulatedDevice } from "../src/device.mjs";
import { TaskService } from "../src/tasks.mjs";
import { createPocketServer } from "../src/server.mjs";

const secret = "whsec_" + randomBytes(24).toString("base64");
const appToken = randomBytes(16).toString("hex");
const handle = "+15550000001"; // fictional
const sender = new RecordingSender();
const service = new TaskService({
  identities: new Map([[handle, { userId: "demo-user", deviceId: "demo-iphone" }]]),
  devices: new Map([["demo-iphone", new SimulatedDevice({ id: "demo-iphone", owner: "demo-user" })]]),
  planner: new MockPlanner(),
  sender,
});
const server = createPocketServer({ service, webhookSecret: secret, appToken, ownerId: "demo-user" });
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;
const say = (who, text) => console.log(`${who.padEnd(10)} ${text}`);

async function imessage(text, eventId) {
  const raw = JSON.stringify({ event_id: eventId, type: "message.received", data: { chat: { id: "demo-chat" }, sender_handle: { handle }, parts: [{ type: "text", value: text }] } });
  const headers = signWebhook({ id: eventId, timestamp: Math.floor(Date.now() / 1000), rawBody: raw, secret });
  say("iMessage →", text);
  const res = await fetch(`${base}/webhooks/linq`, { method: "POST", body: raw, headers: { ...headers, "content-type": "application/json" } });
  say("servidor", JSON.stringify(await res.json()));
  say("← iMessage", sender.sent.at(-1)?.text ?? "(nada)");
}

const auth = { authorization: `Bearer ${appToken}`, "content-type": "application/json" };
try {
  console.log("ISyPocket G2 · demo simulada (nada de esto pasó en un teléfono real)\n");
  await imessage('Crea una nota "Regalos de Navidad"', "evt-demo-1");
  await imessage('Crea una nota "Regalos de Navidad"', "evt-demo-1"); // Linq retry
  const { tasks } = await (await fetch(`${base}/api/tasks`, { headers: auth })).json();
  say("app", `pendiente: ${tasks[0].action.detail} (vence ${tasks[0].approval.expiresAt})`);
  const { task } = await (await fetch(`${base}/api/tasks/${tasks[0].id}/decision`, { method: "POST", headers: auth, body: JSON.stringify({ approvalId: tasks[0].approval.id, approve: true }) })).json();
  say("app", `aprobado → ${task.status} · ${task.evidence.summary} · ${task.evidence.receiptCode}`);
  say("← iMessage", sender.sent.at(-1).text);
  console.log("");
  await imessage("Manda 500 pesos a mi primo", "evt-demo-2");
  console.log(`\nTareas: ${service.tasks.size} · eventos vistos: ${service.seenEvents.size} · registro: ${service.log.map((l) => l.type).join(", ")}`);
} finally {
  server.close();
}
