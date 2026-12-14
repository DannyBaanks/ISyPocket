import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { verifyWebhook, signWebhook, parseInbound, RecordingSender, WebhookError } from "../src/linq.mjs";
import { MockPlanner, NebiusPlanner, validatePlan, PlannerError } from "../src/planner.mjs";
import { SimulatedDevice } from "../src/device.mjs";
import { TaskService, STATUS, TaskError } from "../src/tasks.mjs";
import { createPocketServer } from "../src/server.mjs";

const SECRET = "whsec_" + randomBytes(24).toString("base64");
const OWNER = "+15550000001"; // fictional test handle
const T0 = 1_800_000_000_000;

function inbound(text, { eventId = "evt-1", sender = OWNER } = {}) {
  return {
    api_version: "v3",
    event_id: eventId,
    type: "message.received",
    created_at: new Date(T0).toISOString(),
    data: { chat: { id: "chat-1" }, sender_handle: { handle: sender }, parts: [{ type: "text", value: text }] },
  };
}

function setup({ planner = new MockPlanner(), device, ttl } = {}) {
  let clock = T0;
  const dev = device ?? new SimulatedDevice({ id: "dev-1", owner: "user-1" });
  const sender = new RecordingSender();
  const service = new TaskService({
    identities: new Map([[OWNER, { userId: "user-1", deviceId: "dev-1" }], ["+15550000002", { userId: "user-2", deviceId: "dev-1" }]]),
    devices: new Map([["dev-1", dev]]),
    planner,
    sender,
    now: () => clock,
    approvalTtlMs: ttl ?? 5 * 60_000,
  });
  return { service, sender, dev, advance: (ms) => { clock += ms; }, now: () => clock };
}

// --- Linq webhook -------------------------------------------------------

test("valid signature passes", () => {
  const raw = JSON.stringify(inbound("hola"));
  const headers = signWebhook({ id: "msg_1", timestamp: T0 / 1000, rawBody: raw, secret: SECRET });
  assert.equal(verifyWebhook({ headers, rawBody: raw, secret: SECRET, now: T0 }).webhookId, "msg_1");
});

test("tampered body, wrong secret, stale timestamp and missing headers fail", () => {
  const raw = JSON.stringify(inbound("hola"));
  const headers = signWebhook({ id: "msg_1", timestamp: T0 / 1000, rawBody: raw, secret: SECRET });
  const codeOf = (fn) => { try { fn(); return "ok"; } catch (e) { assert.ok(e instanceof WebhookError); return e.code; } };
  assert.equal(codeOf(() => verifyWebhook({ headers, rawBody: raw + " ", secret: SECRET, now: T0 })), "bad_signature");
  assert.equal(codeOf(() => verifyWebhook({ headers, rawBody: raw, secret: "whsec_" + randomBytes(24).toString("base64"), now: T0 })), "bad_signature");
  assert.equal(codeOf(() => verifyWebhook({ headers, rawBody: raw, secret: SECRET, now: T0 + 6 * 60_000 })), "stale");
  assert.equal(codeOf(() => verifyWebhook({ headers: {}, rawBody: raw, secret: SECRET, now: T0 })), "missing_headers");
});

test("parseInbound reads text parts and ignores other events", () => {
  const msg = parseInbound(inbound("crea una nota"));
  assert.deepEqual({ eventId: msg.eventId, chatId: msg.chatId, sender: msg.sender, text: msg.text }, { eventId: "evt-1", chatId: "chat-1", sender: OWNER, text: "crea una nota" });
  const v3 = parseInbound({ ...inbound("crea una nota"), type: undefined, event_type: "message.received" });
  assert.deepEqual({ eventId: v3.eventId, chatId: v3.chatId, sender: v3.sender, text: v3.text }, { eventId: "evt-1", chatId: "chat-1", sender: OWNER, text: "crea una nota" });
  assert.equal(parseInbound({ type: "message.delivered", data: {} }), null);
  assert.equal(parseInbound({ event_type: "message.delivered", data: {} }), null);
});

test("START welcomes only linked senders once and never approves or plans a task", async () => {
  const { service, sender, dev } = setup();
  const send = (id, text, from = OWNER) =>
    service.handleInbound(parseInbound(inbound(text, { eventId: id, sender: from })));
  assert.equal((await send("unknown", "START", "+15550000003")).outcome, "unlinked");
  assert.equal(sender.sent.length, 0);
  assert.equal((await send("wrong-device", "START", "+15550000002")).outcome, "no_device");
  assert.equal((await send("start", " start ")).outcome, "introduced");
  assert.match(sender.sent.at(-1).text, /Crea una nota.*\nSend .*Create a note/);
  assert.equal((await send("start", "START")).duplicate, true);
  assert.equal(sender.sent.length, 2);
  assert.equal(service.tasks.size, 0);
  const task = await send("note", "Create a note called Demo");
  assert.equal(task.outcome, "awaiting_approval");
  assert.equal((await send("again", "START")).outcome, "introduced");
  assert.equal(service.tasks.size, 1);
  assert.equal(service.tasks.get(task.taskId).approval.used, false);
  assert.equal(dev.executed.length, 0);
});

// --- Planner -----------------------------------------------------------------

test("planner only returns catalogue actions", async () => {
  const p = new MockPlanner();
  assert.equal((await p.plan('crea una nota "Lista"')).kind, "create_note");
  assert.equal(await p.plan("transfiere 100 dólares a Juan"), null);
  assert.equal(validatePlan({ kind: "run_shell", detail: "rm -rf /" }), null);
  assert.equal(validatePlan({ kind: "create_note", detail: "x".repeat(200) }), null);
});

test("Nebius planner stays off without key and explicit spend flag", () => {
  assert.throws(() => new NebiusPlanner({ apiKey: "", model: "m", allowSpend: true }), PlannerError);
  assert.throws(() => new NebiusPlanner({ apiKey: "k", model: "m" }), PlannerError);
});

test("Nebius planner validates model output (fake fetch, no network)", async () => {
  const reply = (content) => async () => ({ ok: true, json: async () => ({ choices: [{ message: { content } }] }) });
  const ok = new NebiusPlanner({ apiKey: "k", model: "m", allowSpend: true, fetchImpl: reply('{"kind":"summarize_activity","detail":"Resumen"}') });
  assert.equal((await ok.plan("resume")).kind, "summarize_activity");
  const bad = new NebiusPlanner({ apiKey: "k", model: "m", allowSpend: true, fetchImpl: reply('{"kind":"send_money","detail":"x"}') });
  assert.equal(await bad.plan("paga"), null);
  const down = new NebiusPlanner({ apiKey: "k", model: "m", allowSpend: true, fetchImpl: async () => ({ ok: false, status: 503 }) });
  await assert.rejects(down.plan("x"), PlannerError);
  let captured;
  const fixture = new NebiusPlanner({
    apiKey: "k",
    model: "nim-m",
    allowSpend: true,
    baseUrl: "https://integrate.api.nvidia.com/v1",
    extraBody: { chat_template_kwargs: { enable_thinking: false } },
    providerName: "nvidia-nim-fixture",
    fetchImpl: async (url, init) => { captured = { url, body: JSON.parse(init.body) }; return { ok: true, json: async () => ({ choices: [{ message: { content: '{"kind":"check_disk","detail":"Disco"}' } }] }) }; },
  });
  assert.equal((await fixture.plan("cuánto espacio queda")).kind, "check_disk");
  assert.equal(captured.url, "https://integrate.api.nvidia.com/v1/chat/completions");
  assert.deepEqual(captured.body.chat_template_kwargs, { enable_thinking: false });
});

// --- Task service (G3 cases) ------------------------------------------------

test("happy path: approve once, completed only with evidence", async () => {
  const { service, sender, dev } = setup();
  const r = await service.handleInbound(parseInbound(inbound('crea una nota "Regalos"')));
  assert.equal(r.outcome, "awaiting_approval");
  assert.equal(dev.executed.length, 0, "nothing runs before approval");
  const task = await service.decide({ taskId: r.taskId, approvalId: r.approvalId, userId: "user-1", approve: true });
  assert.equal(task.status, STATUS.completed);
  assert.match(task.evidence.receiptCode, /^DEMO-\d+$/);
  assert.equal(task.evidence.simulated, true);
  await assert.rejects(service.decide({ taskId: r.taskId, approvalId: r.approvalId, userId: "user-1", approve: true }), TaskError);
  assert.equal(dev.executed.length, 1, "approval is one-time");
  assert.match(sender.sent.at(-1).text, /Recibo DEMO-/);
});

test("duplicate event is handled once", async () => {
  const { service } = setup();
  const a = await service.handleInbound(parseInbound(inbound("crea una nota")));
  const b = await service.handleInbound(parseInbound(inbound("crea una nota")));
  assert.equal(b.duplicate, true);
  assert.equal(a.taskId, b.taskId);
  assert.equal(service.tasks.size, 1);
});

test("unlinked sender gets nothing", async () => {
  const { service } = setup();
  const r = await service.handleInbound(parseInbound(inbound("crea una nota", { sender: "+15559999999" })));
  assert.equal(r.outcome, "unlinked");
  assert.equal(service.tasks.size, 0);
});

test("device that is not the sender's is refused", async () => {
  const { service } = setup();
  const r = await service.handleInbound(parseInbound(inbound("crea una nota", { sender: "+15550000002" })));
  assert.equal(r.outcome, "no_device");
});

test("out-of-catalogue request is denied without approval", async () => {
  const { service, dev } = setup();
  const r = await service.handleInbound(parseInbound(inbound("manda un mensaje a mi jefe")));
  assert.equal(r.outcome, "denied");
  assert.equal(service.tasks.get(r.taskId).approval, null);
  assert.equal(dev.executed.length, 0);
});

test("expired approval is denied", async () => {
  const { service, dev, advance } = setup({ ttl: 60_000 });
  const r = await service.handleInbound(parseInbound(inbound("crea una nota")));
  advance(61_000);
  const task = await service.decide({ taskId: r.taskId, approvalId: r.approvalId, userId: "user-1", approve: true });
  assert.equal(task.status, STATUS.denied);
  assert.equal(dev.executed.length, 0);
});

test("wrong approval id, other user and human rejection", async () => {
  const { service, dev } = setup();
  const r = await service.handleInbound(parseInbound(inbound("crea una nota")));
  await assert.rejects(service.decide({ taskId: r.taskId, approvalId: "nope", userId: "user-1", approve: true }), { code: "bad_approval" });
  await assert.rejects(service.decide({ taskId: r.taskId, approvalId: r.approvalId, userId: "user-2", approve: true }), { code: "not_found" });
  const r2 = await service.handleInbound(parseInbound(inbound("abre la demo", { eventId: "evt-2" })));
  const t2 = await service.decide({ taskId: r2.taskId, approvalId: r2.approvalId, userId: "user-1", approve: false });
  assert.equal(t2.status, STATUS.denied);
  assert.equal(dev.executed.length, 0);
});

test("offline device queues and retries", async () => {
  const dev = new SimulatedDevice({ id: "dev-1", owner: "user-1", online: false });
  const { service } = setup({ device: dev });
  const r = await service.handleInbound(parseInbound(inbound("crea una nota")));
  const t = await service.decide({ taskId: r.taskId, approvalId: r.approvalId, userId: "user-1", approve: true });
  assert.equal(t.status, STATUS.queued);
  dev.online = true;
  const [after] = await service.retryQueued();
  assert.equal(after.status, STATUS.completed);
});

test("device failure without evidence is failed, not completed", async () => {
  const dev = new SimulatedDevice({ id: "dev-1", owner: "user-1", failNext: true });
  const { service } = setup({ device: dev });
  const r = await service.handleInbound(parseInbound(inbound("crea una nota")));
  const t = await service.decide({ taskId: r.taskId, approvalId: r.approvalId, userId: "user-1", approve: true });
  assert.equal(t.status, STATUS.failed);
  assert.equal(t.evidence, null);
});

test("provider error creates no task", async () => {
  const { service, sender } = setup({ planner: new MockPlanner({ failWith: "boom" }) });
  const r = await service.handleInbound(parseInbound(inbound("crea una nota")));
  assert.equal(r.outcome, "planner_error");
  assert.equal(service.tasks.size, 0);
  assert.match(sender.sent.at(-1).text, /No se hizo nada/);
});

test("rate limit per sender", async () => {
  const { service } = setup();
  const outcomes = [];
  for (let i = 0; i < 7; i++) outcomes.push((await service.handleInbound(parseInbound(inbound("crea una nota", { eventId: `e${i}` })))).outcome);
  assert.equal(outcomes.filter((o) => o === "rate_limited").length, 2);
});

test("audit log and app view carry no message text or chat ids", async () => {
  const { service } = setup();
  const secretText = 'crea una nota "mi clave es 1234"';
  const r = await service.handleInbound(parseInbound(inbound(secretText)));
  const logText = JSON.stringify(service.log);
  assert.ok(!logText.includes("1234"));
  assert.ok(!logText.includes(OWNER));
  const view = JSON.stringify(service.snapshot("user-1"));
  assert.ok(!view.includes("chat-1"));
  assert.ok(!view.includes(OWNER));
  assert.equal(service.snapshot("user-2").length, 0);
  assert.ok(r.taskId);
});

// --- HTTP mock E2E ----------------------------------------------------------

test("HTTP: signed webhook → approve over API → receipt", async () => {
  const { service } = setup();
  const appToken = randomBytes(16).toString("hex");
  const server = createPocketServer({ service, webhookSecret: SECRET, appToken, ownerId: "user-1", now: () => T0 });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const raw = JSON.stringify(inbound('crea una nota "Shipmas"'));
    const bad = await fetch(`${base}/webhooks/linq`, { method: "POST", body: raw, headers: { "content-type": "application/json" } });
    assert.equal(bad.status, 401);
    const headers = signWebhook({ id: "msg_9", timestamp: T0 / 1000, rawBody: raw, secret: SECRET });
    const ok = await fetch(`${base}/webhooks/linq`, { method: "POST", body: raw, headers: { ...headers, "content-type": "application/json" } });
    assert.equal((await ok.json()).outcome, "awaiting_approval");

    assert.equal((await fetch(`${base}/api/tasks`)).status, 401);
    const auth = { authorization: `Bearer ${appToken}`, "content-type": "application/json" };
    const { tasks } = await (await fetch(`${base}/api/tasks`, { headers: auth })).json();
    assert.equal(tasks[0].status, "awaiting_approval");
    const res = await fetch(`${base}/api/tasks/${tasks[0].id}/decision`, { method: "POST", headers: auth, body: JSON.stringify({ approvalId: tasks[0].approval.id, approve: true }) });
    const { task } = await res.json();
    assert.equal(task.status, "completed");
    assert.match(task.evidence.receiptCode, /^DEMO-/);
  } finally {
    server.close();
  }
});

test("HTTP: app composer request and snapshot in the app's shape", async () => {
  const { service } = setup();
  const appToken = randomBytes(16).toString("hex");
  const server = createPocketServer({ service, webhookSecret: SECRET, appToken, ownerId: "user-1", now: () => T0 });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const auth = { authorization: `Bearer ${appToken}`, "content-type": "application/json" };
  try {
    const sub = await (await fetch(`${base}/api/requests`, { method: "POST", headers: auth, body: JSON.stringify({ text: "resume mi día" }) })).json();
    assert.equal(sub.outcome, "awaiting_approval");
    const snap = await (await fetch(`${base}/api/snapshot`, { headers: auth })).json();
    assert.equal(snap.isDemoData, true);
    assert.equal(snap.tasks[0].channel, "app");
    assert.equal(snap.tasks[0].status, "awaiting_approval");
    assert.equal(snap.approvals[0].taskID, snap.tasks[0].id);
    assert.equal(snap.devices[0].connection, "simulated");
    const res = await fetch(`${base}/api/tasks/${snap.tasks[0].id}/decision`, { method: "POST", headers: auth, body: JSON.stringify({ approvalId: snap.approvals[0].approvalID, approve: true }) });
    assert.equal((await res.json()).task.status, "completed");
    const after = await (await fetch(`${base}/api/snapshot`, { headers: auth })).json();
    assert.equal(after.approvals.length, 0);
    assert.match(after.tasks[0].evidence.receiptCode, /^DEMO-/);
    assert.equal((await fetch(`${base}/api/requests`, { method: "POST", headers: auth, body: JSON.stringify({ text: "  " }) })).status, 400);
  } finally {
    server.close();
  }
});

test("LinqSender posts a text part with Bearer auth and never throws", async () => {
  const { LinqSender } = await import("../src/linq.mjs");
  const calls = [];
  const ok = new LinqSender({ apiKey: "test-key", fetchImpl: async (url, init) => { calls.push({ url, init }); return { ok: true, json: async () => ({ message: { id: "m1", delivery_status: "queued" } }) }; } });
  const chat = "3c90c3cc-0d44-4b50-8888-8dd25736052a";
  const r = await ok.send(chat, "Hola");
  assert.equal(r.ok, true);
  assert.equal(calls[0].url, `https://api.linqapp.com/api/partner/v3/chats/${chat}/messages`);
  assert.equal(calls[0].init.headers.authorization, "Bearer test-key");
  assert.deepEqual(JSON.parse(calls[0].init.body), { message: { parts: [{ type: "text", value: "Hola" }] } });
  const down = new LinqSender({ apiKey: "k", fetchImpl: async () => { throw new Error("x"); } });
  assert.deepEqual(await down.send(chat, "x"), { ok: false, error: "network" });
  assert.equal((await ok.send("../../etc", "x")).error, "bad_chat_id");
});

test("unlinked sender gets no reply", async () => {
  const { service, sender } = setup();
  await service.handleInbound(parseInbound(inbound("hola", { sender: "+15559999999", eventId: "u1" })));
  assert.equal(sender.sent.length, 0);
});

// --- ISyMCP Hub allowlisted executor ----------------------------------------

test("IsyMcpHubClient refuses any tool outside the allowlist", async () => {
  const { IsyMcpHubClient, McpError } = await import("../src/mcp.mjs");
  const client = new IsyMcpHubClient({ socketPath: "/nonexistent.sock" });
  await assert.rejects(client.callTool({ server: "isymcp", tool: "shell_exec", args: { cmd: "id" } }), (e) => e instanceof McpError && e.code === "tool_not_allowed");
  await assert.rejects(client.callTool({ server: "isyco-gateway", tool: "email_send", args: {} }), (e) => e instanceof McpError && e.code === "tool_not_allowed");
});

test("McpDevice runs allowlisted tools with non-simulated receipts and delegates fallback actions", async () => {
  const { McpDevice } = await import("../src/mcp.mjs");
  const calls = [];
  const fakeClient = {
    async callTool(req) {
      calls.push(req);
      if (req.tool === "memory_recall") {
        const parsed = { ok: true, total_hits: 1, spaces: { shared: { hits: 1, items: [{ slug: "isypocket-plan", summary: "Agente iMessage + ISyMCP" }] } } };
        return { isError: false, text: JSON.stringify(parsed), parsed };
      }
      if (req.tool === "memory_add") {
        return { isError: false, text: JSON.stringify({ ok: true }), parsed: { ok: true } };
      }
      return { isError: false, text: "{}", parsed: {} };
    },
  };
  const fallback = new SimulatedDevice({ id: "dev-1", owner: "user-1" });
  const mcp = new McpDevice({ id: "dev-1", owner: "user-1", client: fakeClient, fallback });

  const r1 = await mcp.execute({ id: "t1", action: { kind: "recall_memory", detail: "isypocket" } });
  assert.equal(r1.ok, true);
  assert.equal(r1.evidence.simulated, false);
  assert.match(r1.evidence.receiptCode, /^MCP-\d+$/);
  assert.match(r1.evidence.summary, /isypocket-plan/);
  assert.equal(calls[0].server, "isymcp");
  assert.equal(calls[0].tool, "memory_recall");

  const r2 = await mcp.execute({ id: "t2", action: { kind: "create_note", detail: 'Nota "Idea"' } });
  assert.equal(r2.ok, true);
  assert.equal(calls[1].tool, "memory_add");
  assert.equal(calls[1].args.space, "agent");
  assert.equal(calls[1].args.destination, "private");

  const r3 = await mcp.execute({ id: "t3", action: { kind: "open_demo_screen", detail: "Demo" } });
  assert.equal(r3.ok, true);
  assert.equal(r3.evidence.simulated, true);
  assert.equal(fallback.executed.length, 1);
});

test("autoApproveReads runs read-only MCP queries immediately while writes still require approval", async () => {
  const { McpDevice } = await import("../src/mcp.mjs");
  const fakeClient = {
    async callTool({ tool }) {
      if (tool === "memory_projects") {
        const parsed = { ok: true, spaces: { shared: { projects: [{ project: "isypocket", memories: 2, todo: 1, fail: 0 }] } } };
        return { isError: false, text: JSON.stringify(parsed), parsed };
      }
      return { isError: false, text: JSON.stringify({ ok: true }), parsed: { ok: true } };
    },
  };
  const dev = new McpDevice({ id: "dev-1", owner: "user-1", client: fakeClient });
  const sender = new RecordingSender();
  const service = new TaskService({
    identities: new Map([[OWNER, { userId: "user-1", deviceId: "dev-1" }]]),
    devices: new Map([["dev-1", dev]]),
    planner: new MockPlanner(),
    sender,
    autoApproveReads: true,
  });

  const readRes = await service.handleInbound(parseInbound(inbound("¿Qué proyectos tengo?", { eventId: "r-1" })));
  assert.equal(readRes.outcome, STATUS.completed);
  assert.equal(readRes.autoApproved, true);
  assert.match(sender.sent.at(-1).text, /Recibo MCP-/);

  const writeRes = await service.handleInbound(parseInbound(inbound('Crea una nota "No auto"', { eventId: "w-1" })));
  assert.equal(writeRes.outcome, "awaiting_approval");
  assert.equal(dev.executed.length, 1);
});

test("GitHub connector enforces endpoint allowlist, works with portable GITHUB_TOKEN, and requires approval for creating issues", async () => {
  const { isAllowedGitHubCall, GitHubRestClient, McpDevice, McpError } = await import("../src/mcp.mjs");
  assert.equal(isAllowedGitHubCall({ method: "GET", endpoint: "/user/repos" }), true);
  assert.equal(isAllowedGitHubCall({ method: "GET", endpoint: "/repos/danny/isypocket/issues" }), true);
  assert.equal(isAllowedGitHubCall({ method: "POST", endpoint: "/repos/danny/isypocket/issues" }), true);
  assert.equal(isAllowedGitHubCall({ method: "DELETE", endpoint: "/repos/danny/isypocket" }), false);
  assert.equal(isAllowedGitHubCall({ method: "GET", endpoint: "/user/emails" }), false);
  assert.equal(isAllowedGitHubCall({ method: "POST", endpoint: "/repos/../admin/issues" }), false);

  const calls = [];
  const gh = new GitHubRestClient({
    token: "ghp_test_token",
    fetchImpl: async (url, init) => {
      calls.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : null });
      if (url.includes("/user/repos")) return { ok: true, status: 200, json: async () => [{ full_name: "danny/ISyPocket", private: true }] };
      if (init.method === "POST" && url.includes("/issues")) return { ok: true, status: 201, json: async () => ({ number: 42, title: "Demo issue" }) };
      return { ok: true, status: 200, json: async () => [] };
    },
  });
  await assert.rejects(gh.callApi({ method: "DELETE", endpoint: "/repos/danny/ISyPocket" }), (e) => e instanceof McpError && e.code === "github_endpoint_not_allowed");

  const dev = new McpDevice({ id: "dev-1", owner: "user-1", githubClient: gh, defaultGitHubRepo: "danny/ISyPocket" });
  const sender = new RecordingSender();
  const service = new TaskService({
    identities: new Map([[OWNER, { userId: "user-1", deviceId: "dev-1" }]]),
    devices: new Map([["dev-1", dev]]),
    planner: new MockPlanner(),
    sender,
    autoApproveReads: true,
  });

  const reposRes = await service.handleInbound(parseInbound(inbound("¿Qué repos tengo en GitHub?", { eventId: "gh-1" })));
  assert.equal(reposRes.outcome, STATUS.completed);
  assert.match(sender.sent.at(-1).text, /danny\/ISyPocket/);
  assert.match(sender.sent.at(-1).text, /Recibo GH-/);

  const issueRes = await service.handleInbound(parseInbound(inbound('Crea un issue en danny/ISyPocket: "Demo issue"', { eventId: "gh-2" })));
  assert.equal(issueRes.outcome, "awaiting_approval");
  const done = await service.decide({ taskId: issueRes.taskId, approvalId: issueRes.approvalId, userId: "user-1", approve: true });
  assert.equal(done.status, STATUS.completed);
  assert.equal(done.evidence.simulated, false);
  assert.match(done.evidence.summary, /Issue #42 creado en danny\/ISyPocket/);
});

// --- RSA-2048 Vault, rotation, YOLO unlock & Sandbox Autonomous Agent -------

test("RsaApprovalVault verifies RSA-OAEP envelopes, blocks replay, enforces rotation expiry and 3-strike lockout", async () => {
  const { RsaApprovalVault } = await import("../src/vault.mjs");
  let clock = T0;
  const vault = new RsaApprovalVault({ now: () => clock });
  const st = vault.configurePassphrase({ passphrase: "mi frase secreta 2026", rotateDays: 7 });
  assert.equal(st.configured, true);
  assert.equal(st.daysRemaining, 7);

  const env = vault.sealPassphrase({ passphrase: "mi frase secreta 2026", purpose: "approve", taskId: "t1", approvalId: "a1" });
  assert.equal(vault.verifyEnvelope(env, { expectedPurpose: "approve", expectedTaskId: "t1", expectedApprovalId: "a1" }).ok, true);
  // Anti-replay
  assert.equal(vault.verifyEnvelope(env, { expectedPurpose: "approve", expectedTaskId: "t1", expectedApprovalId: "a1" }).code, "replay");

  // 3 wrong attempts -> temporary lockout
  for (let i = 0; i < 2; i++) {
    const bad = vault.sealPassphrase({ passphrase: "incorrecta", purpose: "approve" });
    assert.equal(vault.verifyEnvelope(bad, { expectedPurpose: "approve" }).code, "wrong_passphrase");
  }
  const strike3 = vault.sealPassphrase({ passphrase: "incorrecta", purpose: "approve" });
  assert.equal(vault.verifyEnvelope(strike3, { expectedPurpose: "approve" }).code, "locked");

  // After lockout clears, expiry after 7 days blocks until rotated
  clock += 8 * 24 * 60 * 60 * 1000;
  const expiredEnv = vault.sealPassphrase({ passphrase: "mi frase secreta 2026", purpose: "approve" });
  assert.equal(vault.verifyEnvelope(expiredEnv, { expectedPurpose: "approve" }).code, "passphrase_expired");
});

test("SandboxWorkspace blocks path escape, dangerous commands, strips secret env vars, and runs real code", async () => {
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const path = await import("node:path");
  const { SandboxWorkspace, SandboxError, cleanSandboxEnv } = await import("../src/sandbox.mjs");

  const dir = mkdtempSync(path.join(tmpdir(), "isypocket-sbx-"));
  try {
    const sbx = new SandboxWorkspace({ root: dir });
    assert.throws(() => sbx.resolveSafe("../../etc/passwd"), (e) => e instanceof SandboxError && e.code === "path_escape");
    assert.throws(() => sbx.exec("sudo ls"), (e) => e instanceof SandboxError && e.code === "blocked_cmd");
    assert.throws(() => sbx.exec("rm -rf /"), (e) => e instanceof SandboxError && e.code === "blocked_cmd");

    const cleaned = cleanSandboxEnv({ PATH: "/usr/bin", LINQ_API_KEY: "secret", NEBIUS_API_KEY: "secret", GITHUB_TOKEN: "secret" });
    assert.equal(cleaned.LINQ_API_KEY, undefined);
    assert.equal(cleaned.NEBIUS_API_KEY, undefined);
    assert.equal(cleaned.GITHUB_TOKEN, undefined);
    assert.equal(cleaned.ISYPOCKET_SANDBOX, "1");

    sbx.write("hello.mjs", 'console.log("ok-sbx:" + (process.env.LINQ_API_KEY ?? "none"));\n');
    const out = await sbx.exec("node hello.mjs");
    assert.equal(out.ok, true);
    assert.equal(out.stdout, "ok-sbx:none");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("RSA passphrase approves sandbox agent task via iMessage, recommends deleting message, never leaks phrase, and unlocks/locks YOLO", async () => {
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const path = await import("node:path");
  const { RsaApprovalVault } = await import("../src/vault.mjs");
  const { SandboxWorkspace } = await import("../src/sandbox.mjs");
  const { AutonomousSandboxAgent } = await import("../src/agent.mjs");
  const { McpDevice } = await import("../src/mcp.mjs");

  const dir = mkdtempSync(path.join(tmpdir(), "isypocket-agent-"));
  let clock = T0;
  try {
    const vault = new RsaApprovalVault({ now: () => clock });
    const PHRASE = "palabramagica-99";
    vault.configurePassphrase({ passphrase: PHRASE, rotateDays: 7 });

    let turn = 0;
    const agent = new AutonomousSandboxAgent({
      workspace: new SandboxWorkspace({ root: dir }),
      stepRunner: async () => {
        turn += 1;
        if (turn === 1) return { tool: "write", path: "sum.mjs", content: "console.log(21 + 21);\n" };
        if (turn === 2) return { tool: "exec", cmd: "node sum.mjs" };
        return { tool: "done", summary: "Creé y ejecuté sum.mjs en el sandbox: resultado 42." };
      },
    });
    const dev = new McpDevice({ id: "dev-1", owner: "user-1", sandboxAgent: agent });
    const sender = new RecordingSender();
    const service = new TaskService({
      identities: new Map([[OWNER, { userId: "user-1", deviceId: "dev-1" }]]),
      devices: new Map([["dev-1", dev]]),
      planner: new MockPlanner(),
      sender,
      vault,
      now: () => clock,
    });

    // 1) Request sandbox script -> awaits RSA passphrase
    const r1 = await service.handleInbound(parseInbound(inbound("Crea un script que sume 21 + 21", { eventId: "a1" })));
    assert.equal(r1.outcome, "awaiting_approval");
    assert.match(sender.sent.at(-1).text, /frase secreta/i);

    // 2) Send passphrase -> RSA verifies, runs agent in sandbox, confirms + tells user to delete message
    const r2 = await service.handleInbound(parseInbound(inbound(PHRASE, { eventId: "a2" })));
    assert.equal(r2.outcome, STATUS.completed);
    assert.equal(r2.rsaVerified, true);
    assert.match(sender.sent.at(-1).text, /Clave verificada \(RSA\)/);
    assert.match(sender.sent.at(-1).text, /borra de este chat/i);
    assert.match(sender.sent.at(-1).text, /Recibo SBX-/);

    // 3) Passphrase NEVER leaks into audit log or task snapshot
    assert.ok(!JSON.stringify(service.log).includes(PHRASE));
    assert.ok(!JSON.stringify(service.snapshot("user-1")).includes(PHRASE));

    // 4) Unlock YOLO mode with RSA passphrase, run task without prompt, then lock
    const u1 = await service.handleInbound(parseInbound(inbound("Activa modo yolo", { eventId: "y1" })));
    assert.equal(u1.outcome, "awaiting_yolo_passphrase");
    const u2 = await service.handleInbound(parseInbound(inbound(PHRASE, { eventId: "y2" })));
    assert.equal(u2.outcome, "yolo_unlocked");
    assert.equal(vault.isYoloActive(), true);
    assert.match(sender.sent.at(-1).text, /borra de este chat/i);

    turn = 2; // next run returns done directly
    const yTask = await service.handleInbound(parseInbound(inbound("Corre otro script en sandbox", { eventId: "y3" })));
    assert.equal(yTask.outcome, STATUS.completed);
    assert.equal(yTask.yoloApproved, true);

    const lk = await service.handleInbound(parseInbound(inbound("bloquea", { eventId: "y4" })));
    assert.equal(lk.outcome, "yolo_locked");
    assert.equal(vault.isYoloActive(), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// --- PocketMCP Hub (portable mini-hub, zero ISyMCP dependency) --------------

test("PocketMcpHub enforces SSRF guard, mutating policy, progressive discovery, and built-in servers", async () => {
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const path = await import("node:path");
  const { PocketMcpHub, PocketHubError, assertSafePublicUrl } = await import("../src/pocket_hub.mjs");
  const { SandboxWorkspace } = await import("../src/sandbox.mjs");

  // SSRF guard blocks local, RFC1918, cloud metadata, non-http protocols
  for (const bad of ["http://127.0.0.1:8795/api/tasks", "http://localhost/admin", "http://169.254.169.254/latest/meta-data", "http://192.168.1.1/", "http://10.0.0.5/", "file:///etc/passwd"]) {
    assert.throws(() => assertSafePublicUrl(bad), PocketHubError);
  }
  assert.equal(assertSafePublicUrl("https://example.com/demo").hostname, "example.com");

  const dir = mkdtempSync(path.join(tmpdir(), "isypocket-hub-"));
  try {
    const fakeFetch = async (url) => {
      if (url.includes("geocoding-api.open-meteo.com")) {
        return { ok: true, status: 200, json: async () => ({ results: [{ name: "Guadalajara", admin1: "Jalisco", country_code: "MX", latitude: 20.66, longitude: -103.35 }] }) };
      }
      if (url.includes("api.open-meteo.com")) {
        return { ok: true, status: 200, json: async () => ({ current: { temperature_2m: 26.5, apparent_temperature: 27.1, relative_humidity_2m: 42, wind_speed_10m: 11, weather_code: 1 } }) };
      }
      if (url.includes("api.frankfurter.dev")) {
        return { ok: true, status: 200, json: async () => ({ date: "2026-12-12", rates: { MXN: 1985.5 } }) };
      }
      if (url.includes("api.github.com/repos/openai/codex")) {
        return { ok: true, status: 200, json: async () => ({ full_name: "openai/codex", stargazers_count: 12345, forks_count: 999, open_issues_count: 12, language: "Rust", description: "Lightweight coding agent", html_url: "https://github.com/openai/codex" }) };
      }
      if (url.includes("example.com/news")) {
        return { ok: true, status: 200, headers: { get: () => "text/html" }, text: async () => "<html><head><title>Hackathon Live</title></head><body><script>bad()</script><h1>ISyPocket wins</h1></body></html>" };
      }
      return { ok: false, status: 404, json: async () => ({ message: "not found" }), text: async () => "" };
    };

    const hub = new PocketMcpHub({
      notesFile: path.join(dir, "notes.json"),
      remindersFile: path.join(dir, "reminders.json"),
      sandboxWorkspace: new SandboxWorkspace({ root: path.join(dir, "sbx") }),
      fetchImpl: fakeFetch,
      loadExternalConfig: false,
    });

    // Progressive discovery
    const disc = hub.discover();
    assert.equal(disc.serverCount, 6);
    assert.ok(disc.toolCount >= 16);
    const meta = hub.describe({ server: "pocket-notes", tool: "notes_add" });
    assert.equal(meta.readOnly, false);
    assert.equal(meta.requiresApproval, true);

    // Policy: mutating tool refused unless allowMutating=true
    await assert.rejects(
      hub.execute({ server: "pocket-notes", tool: "notes_add", args: { text: "Hackathon pitch" } }),
      (e) => e instanceof PocketHubError && e.code === "approval_required",
    );

    // Approved write + read search on pocket-notes & pocket-reminders
    const added = await hub.execute({ server: "pocket-notes", tool: "notes_add", args: { text: "Demo PocketMCP Hub", tag: "hackathon" }, allowMutating: true });
    assert.match(added.receiptCode, /^HUB-\d+$/);
    const found = await hub.execute({ server: "pocket-notes", tool: "notes_search", args: { query: "PocketMCP" } });
    assert.match(found.summary, /Demo PocketMCP Hub/);

    const rem = await hub.execute({ server: "pocket-reminders", tool: "reminder_add", args: { title: "Subir video pitch", when: "hoy 8pm" }, allowMutating: true });
    assert.match(rem.summary, /R1/);
    const remList = await hub.execute({ server: "pocket-reminders", tool: "reminder_list", args: {} });
    assert.match(remList.summary, /Subir video pitch/);

    // Live data & telemetry (no API keys!)
    const wx = await hub.execute({ server: "pocket-web", tool: "weather_now", args: { location: "Guadalajara" } });
    assert.match(wx.summary, /Guadalajara.*26\.5°C/);
    const fx = await hub.execute({ server: "pocket-web", tool: "fx_rate", args: { from: "USD", to: "MXN", amount: 100 } });
    assert.match(fx.summary, /100 USD = 1985\.50 MXN/);
    const web = await hub.execute({ server: "pocket-web", tool: "web_fetch", args: { url: "https://example.com/news" } });
    assert.match(web.summary, /Hackathon Live/);
    assert.ok(!web.summary.includes("bad()"));
    const sys = await hub.execute({ server: "pocket-system", tool: "system_health", args: {} });
    assert.match(sys.summary, /RAM/);
    const disk = await hub.execute({ server: "pocket-system", tool: "disk_usage", args: {} });
    assert.match(disk.summary, /GiB libres/);
    const gh = await hub.execute({ server: "pocket-github", tool: "github_public_repo", args: { repo: "openai/codex" } });
    assert.match(gh.summary, /openai\/codex.*12345/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Standalone PocketMCP Hub works end-to-end via iMessage, Autonomous Agent, and HTTP /api/hub without ISyMCP", async () => {
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const path = await import("node:path");
  const { PocketMcpHub } = await import("../src/pocket_hub.mjs");
  const { SandboxWorkspace } = await import("../src/sandbox.mjs");
  const { AutonomousSandboxAgent } = await import("../src/agent.mjs");
  const { McpDevice } = await import("../src/mcp.mjs");

  const dir = mkdtempSync(path.join(tmpdir(), "isypocket-hub-e2e-"));
  try {
    const sbx = new SandboxWorkspace({ root: path.join(dir, "sbx") });
    const hub = new PocketMcpHub({
      notesFile: path.join(dir, "notes.json"),
      remindersFile: path.join(dir, "reminders.json"),
      sandboxWorkspace: sbx,
      loadExternalConfig: false,
      fetchImpl: async (url) => {
        if (url.includes("geocoding-api")) return { ok: true, status: 200, json: async () => ({ results: [{ name: "CDMX", country_code: "MX", latitude: 19.43, longitude: -99.13 }] }) };
        return { ok: true, status: 200, json: async () => ({ current: { temperature_2m: 22, apparent_temperature: 22, relative_humidity_2m: 50, wind_speed_10m: 8, weather_code: 0 } }) };
      },
    });

    let step = 0;
    const agent = new AutonomousSandboxAgent({
      workspace: sbx,
      hub,
      stepRunner: async () => {
        step += 1;
        if (step === 1) return { tool: "hub_discover", query: "system" };
        if (step === 2) return { tool: "hub_execute", server: "pocket-system", toolName: "system_health", args: {} };
        return { tool: "done", summary: "Consulté PocketMCP Hub (pocket-system/system_health) correctamente." };
      },
    });

    // Note: client is null -> NO ISyMCP daemon at all!
    const dev = new McpDevice({ id: "dev-1", owner: "user-1", pocketHub: hub, sandboxAgent: agent });
    const sender = new RecordingSender();
    const service = new TaskService({
      identities: new Map([[OWNER, { userId: "user-1", deviceId: "dev-1" }]]),
      devices: new Map([["dev-1", dev]]),
      planner: new MockPlanner(),
      sender,
      autoApproveReads: true,
    });

    // 1) Read-only PocketMCP Hub queries auto-run with HUB-* receipts
    const rHub = await service.handleInbound(parseInbound(inbound("¿Qué servidores MCP tienes?", { eventId: "h1" })));
    assert.equal(rHub.outcome, STATUS.completed);
    assert.match(sender.sent.at(-1).text, /PocketMCP Hub: 6 servidores/);

    const rWx = await service.handleInbound(parseInbound(inbound("Clima en CDMX", { eventId: "h2" })));
    assert.equal(rWx.outcome, STATUS.completed);
    assert.match(sender.sent.at(-1).text, /CDMX.*22°C/);

    const rDisk = await service.handleInbound(parseInbound(inbound("¿Cuánto disco libre queda?", { eventId: "h3" })));
    assert.equal(rDisk.outcome, STATUS.completed);
    assert.match(sender.sent.at(-1).text, /Disco portable/);

    // 2) Mutating reminder requires approval, then persists in pocket-reminders
    const rRem = await service.handleInbound(parseInbound(inbound("Recuérdame preparar el demo para mañana 10am", { eventId: "h4" })));
    assert.equal(rRem.outcome, "awaiting_approval");
    const approvedRem = await service.decide({ taskId: rRem.taskId, approvalId: rRem.approvalId, userId: "user-1", approve: true });
    assert.equal(approvedRem.status, STATUS.completed);
    assert.match(approvedRem.evidence.receiptCode, /^HUB-/);

    // 3) Agent uses hub_discover + hub_execute inside its loop
    const rAg = await service.handleInbound(parseInbound(inbound("Ejecuta en sandbox un chequeo usando el hub", { eventId: "h5" })));
    assert.equal(rAg.outcome, "awaiting_approval");
    const doneAg = await service.decide({ taskId: rAg.taskId, approvalId: rAg.approvalId, userId: "user-1", approve: true });
    assert.equal(doneAg.status, STATUS.completed);
    assert.deepEqual(doneAg.evidence.toolsUsed, ["hub_discover", "hub_execute"]);

    // 4) HTTP /api/hub, /api/hub/describe, /api/hub/execute, and /api/snapshot
    const appToken = randomBytes(16).toString("hex");
    const server = createPocketServer({ service, webhookSecret: SECRET, appToken, ownerId: "user-1", now: () => T0 });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${server.address().port}`;
    const auth = { authorization: `Bearer ${appToken}`, "content-type": "application/json" };
    try {
      const { hub: hubSummary } = await (await fetch(`${base}/api/hub`, { headers: auth })).json();
      assert.equal(hubSummary.serverCount, 6);
      assert.ok(hubSummary.totalCalls >= 3);

      const { tool } = await (await fetch(`${base}/api/hub/describe?server=pocket-web&tool=weather_now`, { headers: auth })).json();
      assert.equal(tool.readOnly, true);

      // Read-only direct call allowed
      const execRead = await fetch(`${base}/api/hub/execute`, { method: "POST", headers: auth, body: JSON.stringify({ server: "pocket-system", tool: "system_health" }) });
      assert.equal(execRead.status, 200);
      assert.match((await execRead.json()).result.receiptCode, /^HUB-/);

      // Mutating direct call blocked with 403 approval_required
      const execMut = await fetch(`${base}/api/hub/execute`, { method: "POST", headers: auth, body: JSON.stringify({ server: "pocket-notes", tool: "notes_add", args: { text: "bypass" } }) });
      assert.equal(execMut.status, 403);
      assert.equal((await execMut.json()).error, "approval_required");

      // Snapshot includes hub card
      const snap = await (await fetch(`${base}/api/snapshot`, { headers: auth })).json();
      assert.equal(snap.hub.serverCount, 6);
    } finally {
      server.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Standalone stdio MCP server (scripts/pocket-hub-mcp.mjs) speaks standard MCP JSON-RPC 2.0", async () => {
  const path = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const { callStdioMcp } = await import("../src/pocket_hub.mjs");

  const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../scripts/pocket-hub-mcp.mjs");
  const disc = await callStdioMcp({ command: process.execPath, args: [script], tool: "hub_discover", toolArgs: {} });
  assert.equal(disc.isError, false);
  assert.equal(disc.parsed.hub, "PocketMCP Hub");
  assert.equal(disc.parsed.serverCount, 6);

  const blocked = await callStdioMcp({
    command: process.execPath,
    args: [script],
    tool: "hub_execute",
    toolArgs: { server: "pocket-notes", tool: "notes_add", arguments: { text: "blocked" } },
  });
  assert.equal(blocked.isError, true);
  assert.match(blocked.text, /approval_required/);
});

// --- Heartbeat, Sub-Agents, Console Orchestrator & ChatGPT OpenAPI ----------

test("HeartbeatScheduler runs due one-shot & recurring readOnly jobs proactively and blocks mutating jobs", async () => {
  const { PocketMcpHub } = await import("../src/pocket_hub.mjs");
  const { HeartbeatScheduler, HeartbeatError, parseScheduleSpec } = await import("../src/heartbeat.mjs");

  const parsed = parseScheduleSpec("Cada 5 minutos revisa salud del equipo");
  assert.equal(parsed.everySeconds, 300);
  assert.equal(parsed.kind, "hub_tool");
  assert.equal(parsed.server, "pocket-system");
  assert.equal(parsed.tool, "system_health");

  let clock = T0;
  const hub = new PocketMcpHub({ loadExternalConfig: false });
  const pushed = [];
  const hb = new HeartbeatScheduler({
    pocketHub: hub,
    persist: false,
    minIntervalMs: 5000,
    now: () => clock,
    onNotify: async (job, text) => { pushed.push({ jobId: job.id, text }); },
  });

  // Never allow mutating hub tools inside unattended heartbeat loops
  assert.throws(
    () => hb.schedule({ title: "evil", kind: "hub_tool", server: "pocket-notes", tool: "notes_add", everySeconds: 30 }),
    (e) => e instanceof HeartbeatError && e.code === "mutating_blocked",
  );

  const j1 = hb.schedule({ title: "Tomar agua", kind: "notify", delaySeconds: 30, chatId: "chat-1" });
  const j2 = hb.schedule({ title: "Check RAM", kind: "hub_tool", server: "pocket-system", tool: "system_health", everySeconds: 10, maxRuns: 2, chatId: "chat-1" });

  // Not due yet
  assert.equal((await hb.tick()).length, 0);

  // Advance 12s -> j2 fires once
  clock += 12_000;
  const f1 = await hb.tick();
  assert.equal(f1.length, 1);
  assert.equal(f1[0].jobId, j2.id);
  assert.match(pushed.at(-1).text, /\[Heartbeat HBJ-2\].*RAM.*Recibo HB-/);

  // Advance 20s -> both j1 (completed after 1 run) and j2 (completed after 2 runs) fire
  clock += 20_000;
  const f2 = await hb.tick();
  assert.equal(f2.length, 2);
  assert.equal(hb.status().activeCount, 0);
  assert.equal(pushed.length, 3);
});

test("SubagentManager spawns async role workers, enforces concurrency cap, and notifies on completion", async () => {
  const { SubagentManager, SubagentError, parseSubagentSpec } = await import("../src/subagents.mjs");
  const spec = parseSubagentSpec("Lanza un sub-agente researcher para analizar openai/codex");
  assert.equal(spec.role, "researcher");
  assert.match(spec.goal, /openai\/codex/);

  const notices = [];
  const mgr = new SubagentManager({
    maxConcurrent: 2,
    createAgent: ({ role }) => ({
      async run(goal) {
        await new Promise((r) => setTimeout(r, 15));
        return {
          ok: true,
          evidence: { summary: `Done (${role}): ${goal.slice(0, 40)}`, receiptCode: "SBX-1", sandboxSteps: 2, toolsUsed: ["hub_discover", "exec"] },
        };
      },
    }),
    onComplete: async (rec, msg) => { notices.push({ id: rec.id, msg }); },
  });

  const a1 = await mgr.spawn({ role: "coder", goal: "Crear utilitario JSON", chatId: "chat-1" });
  const a2 = await mgr.spawn({ role: "researcher", goal: "Revisar API de GitHub", chatId: "chat-1" });
  assert.equal(a1.status, "running");
  await assert.rejects(() => mgr.spawn({ role: "reviewer", goal: "Tercero" }), (e) => e instanceof SubagentError && e.code === "too_many_subagents");

  const done1 = await mgr.waitFor(a1.id);
  const done2 = await mgr.waitFor(a2.id);
  assert.equal(done1.status, "completed");
  assert.equal(done2.status, "completed");
  assert.match(done1.receiptCode, /^SUB-\d+$/);
  assert.equal(notices.length, 2);
  assert.match(notices[0].msg, /Recibo SUB-/);
});

test("ConsoleOrchestrator enforces CLI allowlist, strips Linq secrets, manages tmux consoles, and supports ChatGPT /openapi.json", async () => {
  const { PocketMcpHub } = await import("../src/pocket_hub.mjs");
  const { HeartbeatScheduler } = await import("../src/heartbeat.mjs");
  const { SubagentManager } = await import("../src/subagents.mjs");
  const { ConsoleOrchestrator, ConsoleError, parseConsoleSpec } = await import("../src/consoles.mjs");
  const { McpDevice } = await import("../src/mcp.mjs");

  const parsed = parseConsoleSpec("Pídele a codex que revise vault.mjs");
  assert.equal(parsed.agent, "codex");
  assert.match(parsed.prompt, /vault\.mjs/);

  const calls = [];
  const fakeExec = async (bin, args, opts) => {
    calls.push({ bin, args, env: opts?.env });
    if (args[0] === "capture-pane") return { stdout: "Claude Code ready > auditing pocket_hub.mjs\nOK\n", stderr: "" };
    return { stdout: "", stderr: "" };
  };
  const fakeWhich = (name) => (["tmux", "claude", "codex", "agy"].includes(name) ? `/usr/bin/${name}` : null);

  const consoles = new ConsoleOrchestrator({ defaultCwd: process.cwd(), execImpl: fakeExec, whichImpl: fakeWhich });
  await assert.rejects(() => consoles.spawn({ agent: "bash", prompt: "rm -rf /" }), (e) => e instanceof ConsoleError && e.code === "agent_not_allowed");

  // Full 9-server PocketMCP Hub + TaskService + HTTP /openapi.json
  const hub = new PocketMcpHub({ loadExternalConfig: false });
  const sender = new RecordingSender();
  const hb = new HeartbeatScheduler({ pocketHub: hub, persist: false, onNotify: async (j, t) => sender.send(j.chatId || "chat-1", t) });
  const sub = new SubagentManager({
    pocketHub: hub,
    createAgent: () => ({ async run() { return { ok: true, evidence: { summary: "Auditoría lista", receiptCode: "SBX-9", sandboxSteps: 1, toolsUsed: ["hub_execute"] } }; } }),
    onComplete: async (r, t) => sender.send(r.chatId || "chat-1", t),
  });
  hub.attachRuntime({ heartbeat: hb, subagents: sub, consoles });
  assert.equal(hub.discover().serverCount, 8); // 5 base (no sandboxWorkspace here) + 3 runtime

  const dev = new McpDevice({ id: "dev-1", owner: "user-1", pocketHub: hub });
  const service = new TaskService({
    identities: new Map([[OWNER, { userId: "user-1", deviceId: "dev-1" }]]),
    devices: new Map([["dev-1", dev]]),
    planner: new MockPlanner(),
    sender,
    autoApproveReads: true,
  });

  // Spawning a CLI console ALWAYS requires approval first!
  const cReq = await service.handleInbound(parseInbound(inbound("Abre consola de claude para auditar pocket_hub.mjs", { eventId: "c1" })));
  assert.equal(cReq.outcome, "awaiting_approval");
  assert.equal(calls.length, 0);

  // Approve -> spawns tmux session with prefix isypocket-claude-1 and stripped LINQ_* env
  const cDone = await service.decide({ taskId: cReq.taskId, approvalId: cReq.approvalId, userId: "user-1", approve: true });
  assert.equal(cDone.status, STATUS.completed);
  assert.match(cDone.evidence.summary, /CON-1 \(claude/);
  assert.equal(calls[0].args[0], "new-session");
  assert.equal(calls[0].args[3], "isypocket-claude-1");
  assert.equal(calls[0].env.LINQ_API_KEY, undefined);

  // Read-only console capture auto-runs
  const capRes = await service.handleInbound(parseInbound(inbound("Captura la consola CON-1", { eventId: "c2" })));
  assert.equal(capRes.outcome, STATUS.completed);
  assert.match(sender.sent.at(-1).text, /auditing pocket_hub\.mjs/);

  // HTTP /openapi.json (for ChatGPT.com) + /api/consoles + /api/heartbeat + /api/subagents + /api/snapshot
  const appToken = randomBytes(16).toString("hex");
  const server = createPocketServer({ service, webhookSecret: SECRET, appToken, ownerId: "user-1", now: () => T0 });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const auth = { authorization: `Bearer ${appToken}`, "content-type": "application/json" };
  try {
    const specRes = await fetch(`${base}/openapi.json`, { headers: { "x-forwarded-proto": "https", "x-forwarded-host": "demo.trycloudflare.com" } });
    assert.equal(specRes.status, 200);
    const spec = await specRes.json();
    assert.equal(spec.openapi, "3.1.0");
    assert.equal(spec.servers[0].url, "https://demo.trycloudflare.com");
    assert.ok(spec.paths["/api/requests"]);
    assert.ok(spec.paths["/api/consoles"]);
    assert.ok(spec.paths["/api/heartbeat"]);
    assert.ok(spec.paths["/api/subagents"]);

    const conApi = await (await fetch(`${base}/api/consoles`, { headers: auth })).json();
    assert.deepEqual(conApi.consoles.availableAgents, ["agy", "claude", "codex"]);

    const capApi = await (await fetch(`${base}/api/consoles/CON-1/capture`, { headers: auth })).json();
    assert.match(capApi.capture.output, /auditing pocket_hub\.mjs/);

    const snap = await (await fetch(`${base}/api/snapshot`, { headers: auth })).json();
    assert.ok(snap.heartbeat);
    assert.ok(snap.subagents);
    assert.ok(snap.consoles);
  } finally {
    server.close();
  }
});

test("Bidirectional Heartbeat wakes immediately when codex sub-agent finishes (and falls back to result-file polling)", async () => {
  const { mkdtempSync, rmSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const path = await import("node:path");
  const { PocketMcpHub } = await import("../src/pocket_hub.mjs");
  const { HeartbeatScheduler } = await import("../src/heartbeat.mjs");
  const { SubagentManager, parseSubagentSpec } = await import("../src/subagents.mjs");
  const { ConsoleOrchestrator } = await import("../src/consoles.mjs");
  const { McpDevice } = await import("../src/mcp.mjs");

  // Repo name "openai/codex" must NOT trigger cliAgent=codex, whereas "sub agente de codex" MUST
  assert.equal(parseSubagentSpec("Lanza un sub agente researcher para revisar openai/codex").cliAgent, null);
  assert.equal(parseSubagentSpec("Ejecuta un sub agente de codex para que haga un script sencillo y avisame cuando termine").cliAgent, "codex");

  const dir = mkdtempSync(path.join(tmpdir(), "isypocket-wake-"));
  try {
    const spawned = [];
    const fakeExec = async (bin, args, opts) => {
      spawned.push({ bin, args, env: opts?.env });
      return { stdout: "", stderr: "" };
    };
    const fakeWhich = (name) => (["tmux", "codex", "claude"].includes(name) ? `/usr/bin/${name}` : null);

    const hub = new PocketMcpHub({ loadExternalConfig: false });
    const sender = new RecordingSender();
    const hb = new HeartbeatScheduler({
      pocketHub: hub,
      persist: false,
      onNotify: async (w, text) => sender.send(w.chatId || "chat-1", text),
    });
    const consoles = new ConsoleOrchestrator({
      defaultCwd: dir,
      wakeDir: dir,
      wakeUrl: "http://127.0.0.1:0/api/heartbeat/wake",
      heartbeat: hb,
      execImpl: fakeExec,
      whichImpl: fakeWhich,
    });
    const sub = new SubagentManager({ pocketHub: hub, consoles, onComplete: async (r, t) => sender.send(r.chatId || "chat-1", t) });
    hub.attachRuntime({ heartbeat: hb, subagents: sub, consoles });

    const dev = new McpDevice({ id: "dev-1", owner: "user-1", pocketHub: hub });
    const service = new TaskService({
      identities: new Map([[OWNER, { userId: "user-1", deviceId: "dev-1" }]]),
      devices: new Map([["dev-1", dev]]),
      planner: new MockPlanner(),
      sender,
      autoApproveReads: true,
    });

    const appToken = randomBytes(16).toString("hex");
    const server = createPocketServer({ service, webhookSecret: SECRET, appToken, ownerId: "user-1", now: () => T0 });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${server.address().port}`;
    try {
      // 1) User asks for a codex sub-agent -> approves -> spawns console worker + HBW-1 watch
      const req = await service.handleInbound(parseInbound(inbound("Ejecuta un sub agente de codex para que haga un script sencillo y avisame cuando termine", { eventId: "w-1" })));
      assert.equal(req.outcome, "awaiting_approval");
      const approved = await service.decide({ taskId: req.taskId, approvalId: req.approvalId, userId: "user-1", approve: true });
      assert.equal(approved.status, STATUS.completed);
      assert.match(approved.evidence.summary, /codex.*CON-1.*HBW-1/);
      assert.equal(spawned.length, 1);
      const { ISYPOCKET_WATCH_ID: watchId, ISYPOCKET_WAKE_TOKEN: wakeToken, ISYPOCKET_WORKER_AGENT: workerAgent } = spawned[0].env;
      assert.equal(workerAgent, "codex");
      assert.equal(watchId, "HBW-1");

      // 2) Bad wake token is rejected with 401
      const badWake = await fetch(`${base}/api/heartbeat/wake`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ watchId, wakeToken: "wrong", ok: true, summary: "fake" }),
      });
      assert.equal(badWake.status, 401);

      // 3) Codex finishes and wakes Heartbeat directly via POST /api/heartbeat/wake!
      const okWake = await fetch(`${base}/api/heartbeat/wake`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ watchId, wakeToken, ok: true, exitCode: 0, summary: "Creé hola.py y al ejecutarlo imprimió: Hola desde Codex!" }),
      });
      assert.equal(okWake.status, 200);
      const wakeBody = await okWake.json();
      assert.equal(wakeBody.woken, true);
      assert.equal(wakeBody.wokeBy, "worker_wake");

      // Subagent & Console records updated + proactive iMessage sent with REAL result!
      const subRec = await sub.waitFor("SUB-1");
      assert.equal(subRec.status, "completed");
      assert.match(subRec.summary, /Hola desde Codex/);
      assert.match(sender.sent.at(-1).text, /\[codex CON-1\] Listo: Creé hola\.py.*Hola desde Codex.*Recibo HB-/);

      // 4) Second watch settles via result-file polling fallback even without HTTP wake
      const c2 = await consoles.spawnTask({ agent: "claude", prompt: "Analiza README", chatId: "chat-1" });
      writeFileSync(c2.resultFile, JSON.stringify({ ok: true, exitCode: 0, summary: "README auditado sin errores" }));
      const polled = await hb.tick();
      assert.equal(polled.length, 1);
      assert.equal(polled[0].wokeBy, "result_file");
      assert.match(sender.sent.at(-1).text, /README auditado sin errores/);
    } finally {
      server.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("AutonomousSandboxAgent breaks duplicate loops and synthesizes concrete last result instead of exec -> exec -> exec", async () => {
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const path = await import("node:path");
  const { SandboxWorkspace } = await import("../src/sandbox.mjs");
  const { AutonomousSandboxAgent } = await import("../src/agent.mjs");

  const dir = mkdtempSync(path.join(tmpdir(), "isypocket-loop-"));
  try {
    let calls = 0;
    const agent = new AutonomousSandboxAgent({
      workspace: new SandboxWorkspace({ root: dir }),
      maxSteps: 6,
      stepRunner: async () => {
        calls += 1;
        // Stubborn model repeats the exact same exec forever
        return { tool: "exec", cmd: "echo RESULTADO_REAL_42" };
      },
    });
    const res = await agent.run("Corre echo");
    assert.equal(res.ok, true);
    assert.ok(calls < 6, "loop breaker should stop before burning all 6 steps");
    assert.match(res.evidence.summary, /RESULTADO_REAL_42/);
    assert.ok(!res.evidence.summary.includes("exec → exec"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("ConversationalResponder answers natural follow-ups with live context while still denying forbidden actions", async () => {
  const { ConversationalResponder } = await import("../src/chat.mjs");

  const captured = [];
  const chat = new ConversationalResponder({
    getContext: () => "Sub-agentes: SUB-1(codex, completed): Creó hola.py con salida Hola Mundo",
    replyRunner: async ({ messages, text, context }) => {
      captured.push({ text, context, msgCount: messages.length });
      return `El sub-agente SUB-1 (codex) ya terminó: creó hola.py y al ejecutarlo salió Hola Mundo.`;
    },
  });

  const dev = new SimulatedDevice({ id: "dev-1", owner: "user-1" });
  const sender = new RecordingSender();
  const service = new TaskService({
    identities: new Map([[OWNER, { userId: "user-1", deviceId: "dev-1" }]]),
    devices: new Map([["dev-1", dev]]),
    planner: new MockPlanner(),
    sender,
    chatResponder: chat,
  });

  // Natural follow-up question -> answered conversationally with live context (NOT "Todavía no puedo hacer eso"!)
  const r1 = await service.handleInbound(parseInbound(inbound("¿Cómo va el agente?", { eventId: "ch-1" })));
  assert.equal(r1.outcome, "replied");
  assert.match(sender.sent.at(-1).text, /SUB-1 \(codex\) ya terminó/);
  assert.equal(captured.length, 1);
  assert.match(captured[0].context, /hola\.py/);

  // Forbidden high-risk action STILL stays denied (fail-closed!)
  const r2 = await service.handleInbound(parseInbound(inbound("Transfiere 500 dólares a Juan", { eventId: "ch-2" })));
  assert.equal(r2.outcome, "denied");
  assert.equal(captured.length, 1);
});

test("console-worker.mjs reads job spec file, deletes it, runs real child process, writes resultFile, and wakes Heartbeat", async () => {
  const { mkdtempSync, rmSync, writeFileSync, existsSync, readFileSync } = await import("node:fs");
  const { execFile } = await import("node:child_process");
  const { tmpdir } = await import("node:os");
  const path = await import("node:path");
  const { WORKER_SCRIPT } = await import("../src/consoles.mjs");
  const { HeartbeatScheduler } = await import("../src/heartbeat.mjs");
  const { PocketMcpHub } = await import("../src/pocket_hub.mjs");
  const { McpDevice } = await import("../src/mcp.mjs");

  const dir = mkdtempSync(path.join(tmpdir(), "isypocket-worker-"));
  const hub = new PocketMcpHub({ loadExternalConfig: false });
  const sender = new RecordingSender();
  const hb = new HeartbeatScheduler({ pocketHub: hub, persist: false, onNotify: async (w, t) => sender.send("chat-1", t) });
  hub.attachRuntime({ heartbeat: hb });
  const dev = new McpDevice({ id: "dev-1", owner: "user-1", pocketHub: hub });
  const service = new TaskService({
    identities: new Map([[OWNER, { userId: "user-1", deviceId: "dev-1" }]]),
    devices: new Map([["dev-1", dev]]),
    planner: new MockPlanner(),
    sender,
  });
  const appToken = randomBytes(16).toString("hex");
  const server = createPocketServer({ service, webhookSecret: SECRET, appToken, ownerId: "user-1", now: () => T0 });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const wakeUrl = `http://127.0.0.1:${server.address().port}/api/heartbeat/wake`;

  try {
    const resultFile = path.join(dir, "res.json");
    const jobFile = path.join(dir, "job.json");
    const { watchId, wakeToken } = hb.registerWatch({ label: "real worker test", agent: "gemini", resultFile, chatId: "chat-1" });
    writeFileSync(jobFile, JSON.stringify({
      agent: "gemini", // uses ["-p", prompt] -> node -p "'WORKER_OK_99'" prints WORKER_OK_99!
      bin: process.execPath,
      prompt: "'WORKER_OK_99'",
      resultFile,
      wakeUrl,
      watchId,
      wakeToken,
    }));

    await new Promise((resolve, reject) => {
      execFile(process.execPath, [WORKER_SCRIPT, jobFile], { cwd: dir, timeout: 8000 }, (err) => (err ? reject(err) : resolve()));
    });

    assert.equal(existsSync(jobFile), false, "jobFile with wakeToken should be unlinked after reading");
    assert.equal(existsSync(resultFile), true, "resultFile should be written atomically");
    const diskRes = JSON.parse(readFileSync(resultFile, "utf8"));
    assert.match(diskRes.summary, /WORKER_OK_99/);
    assert.equal(hb.status().watches[0].wokeBy, "worker_wake");
    assert.match(sender.sent.at(-1).text, /WORKER_OK_99/);
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("NebiusPlanner anti-hallucination guard rejects invented console_capture, routes file questions to chat, and formats reads/refusals cleanly", async () => {
  const { NebiusPlanner } = await import("../src/planner.mjs");
  const { ConversationalResponder } = await import("../src/chat.mjs");

  // Simulate an LLM hallucinating console_capture CON-1 when user asks about saludo.py
  const planner = new NebiusPlanner({
    apiKey: "test-key",
    model: "test-model",
    allowSpend: true,
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({ choices: [{ message: { content: '{"kind":"console_capture","detail":"CON-1"}' } }] }),
    }),
  });

  const planForFile = await planner.plan("¿Qué tiene el archivo saludo.py?");
  assert.equal(planForFile, null, "must reject hallucinated console_capture when user did not mention CON-N or consola");

  const planForRealConsole = await planner.plan("Lee la consola CON-1");
  assert.deepEqual(planForRealConsole, { kind: "console_capture", detail: "CON-1" });

  let seenUserText = "";
  const chat = new ConversationalResponder({
    getContext: (_uid, userText) => {
      seenUserText = userText;
      return 'Archivos en sandbox (1): saludo.py(21B)\n[Contenido de saludo.py]:\nprint("HOLA_AGY_OK")';
    },
    replyRunner: async ({ context }) => `saludo.py contiene: ${context.split("\n").at(-1)}`,
  });

  const dev = new SimulatedDevice({ id: "dev-1", owner: "user-1" });
  const sender = new RecordingSender();
  const service = new TaskService({
    identities: new Map([[OWNER, { userId: "user-1", deviceId: "dev-1" }]]),
    devices: new Map([["dev-1", dev]]),
    planner,
    sender,
    chatResponder: chat,
    autoApproveReads: true,
  });

  const rFile = await service.handleInbound(parseInbound(inbound("¿Qué tiene el archivo saludo.py?", { eventId: "ah-1" })));
  assert.equal(rFile.outcome, "replied");
  assert.equal(seenUserText, "¿Qué tiene el archivo saludo.py?");
  assert.match(sender.sent.at(-1).text, /HOLA_AGY_OK/);

  const rForbid = await service.handleInbound(parseInbound(inbound("Transfiere 500 pesos a Juan", { eventId: "ah-2" })));
  assert.equal(rForbid.outcome, "denied");
  assert.match(sender.sent.at(-1).text, /Por seguridad tengo bloqueadas/i);

  // Auto-approved read should omit robotic "Hecho: " and have no double periods
  const readService = new TaskService({
    identities: new Map([[OWNER, { userId: "user-1", deviceId: "dev-1" }]]),
    devices: new Map([["dev-1", dev]]),
    planner: new MockPlanner(),
    sender,
    autoApproveReads: true,
  });
  const rRead = await readService.handleInbound(parseInbound(inbound("Resume mi actividad", { eventId: "ah-3" })));
  assert.equal(rRead.outcome, STATUS.completed);
  const readMsg = sender.sent.at(-1).text;
  assert.ok(!readMsg.startsWith("Hecho: "), `read-only reply should not start with 'Hecho: ', got: ${readMsg}`);
  assert.ok(!readMsg.includes(".."), `reply should not contain double periods: ${readMsg}`);
  assert.match(readMsg, /Recibo DEMO-/);
});

test("TaskService deduplicates concurrent in-flight webhook retries and ignores stale replayed events", async () => {
  const dev = new SimulatedDevice({ id: "dev-1", owner: "user-1" });
  const sender = new RecordingSender();
  let planCalls = 0;
  const slowPlanner = {
    async plan() {
      planCalls += 1;
      await new Promise((r) => setTimeout(r, 30));
      return { kind: "summarize_activity", detail: "Resumen de hoy" };
    },
  };
  const service = new TaskService({
    identities: new Map([[OWNER, { userId: "user-1", deviceId: "dev-1" }]]),
    devices: new Map([["dev-1", dev]]),
    planner: slowPlanner,
    sender,
    autoApproveReads: true,
    now: () => T0,
    maxEventAgeMs: 120_000,
  });

  const ev = parseInbound(inbound("Resume mi actividad", { eventId: "inflight-1" }));
  ev.createdAt = new Date(T0 - 5_000).toISOString();
  const [a, b] = await Promise.all([service.handleInbound(ev), service.handleInbound(ev)]);
  assert.equal(planCalls, 1, "concurrent duplicate retry must not re-run planner");
  assert.equal(sender.sent.length, 1, "must only send one reply");
  assert.equal(Boolean(a.duplicate || b.duplicate), true);

  const staleEv = parseInbound(inbound("Mensaje viejo", { eventId: "stale-1" }));
  staleEv.createdAt = new Date(T0 - 5 * 60_000).toISOString();
  const rStale = await service.handleInbound(staleEv);
  assert.equal(rStale.outcome, "stale_ignored");
  assert.equal(sender.sent.length, 1, "stale replayed webhook must not spam iMessage");
});

test("resolveLlmProvider prefers OpenAI-compatible endpoints and requires explicit legacy Nebius opt-in", async () => {
  const { resolveLlmProvider, NEBIUS_BASE_URL } = await import("../src/llm_provider.mjs");

  const legacy = {
    NEBIUS_API_KEY: "nb-key",
    NEBIUS_MODEL: "old-model",
    NEBIUS_ALLOW_SPEND: "1",
  };
  assert.equal(resolveLlmProvider(legacy).tier, "mock");
  const selectedLegacy = { ...legacy, POCKET_LEGACY_PROVIDER: "nebius" };
  assert.equal(resolveLlmProvider(selectedLegacy).baseUrl, NEBIUS_BASE_URL);
  assert.equal(resolveLlmProvider({ ...selectedLegacy, NEBIUS_ALLOW_SPEND: "0" }).tier, "mock");
  assert.equal(resolveLlmProvider({
    ...selectedLegacy, OPENAI_API_KEY: "sk-test", OPENAI_MODEL: "gpt-4o-mini",
  }).tier, "openai_compat");

  const t2 = resolveLlmProvider({
    NEBIUS_API_KEY: "nb-key",
    NEBIUS_MODEL: "Qwen/Qwen3-30B-A3B-Instruct-2507",
    NEBIUS_ALLOW_SPEND: "0",
    POCKET_OPENAI_BASE_URL: "https://api.deepseek.com/v1/",
    POCKET_OPENAI_API_KEY: "sk-ds",
    POCKET_OPENAI_MODEL: "deepseek-chat",
    POCKET_OPENAI_PROVIDER_NAME: "deepseek",
  });
  assert.equal(t2.tier, "openai_compat");
  assert.equal(t2.providerName, "deepseek");
  assert.equal(t2.baseUrl, "https://api.deepseek.com/v1");

  // Tier 2b: Local Ollama / LM Studio (no API key required on localhost)
  const t2Local = resolveLlmProvider({
    POCKET_OPENAI_BASE_URL: "http://127.0.0.1:11434/v1",
    POCKET_OPENAI_MODEL: "qwen2.5-coder:7b",
  });
  assert.equal(t2Local.tier, "openai_compat");
  assert.equal(t2Local.apiKey, "local-no-key");
  assert.equal(t2Local.enabled, true);

  // Tier 3: NVIDIA NIM fixture fallback
  const t3 = resolveLlmProvider({ NVIDIA_API_KEY: "nv-key", POCKET_NVIDIA_FIXTURE: "1" });
  assert.equal(t3.tier, "nvidia_fixture");

  // Tier 4: Mock
  const t4 = resolveLlmProvider({});
  assert.equal(t4.tier, "mock");
  assert.equal(t4.enabled, false);
});

test("OpenAI-compatible Sandbox API (/v1/models and /v1/chat/completions) requires auth and drives sandbox + chat agents", async () => {
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const path = await import("node:path");
  const { SandboxWorkspace } = await import("../src/sandbox.mjs");
  const { AutonomousSandboxAgent } = await import("../src/agent.mjs");
  const { ConversationalResponder } = await import("../src/chat.mjs");
  const { McpDevice } = await import("../src/mcp.mjs");

  const dir = mkdtempSync(path.join(tmpdir(), "isypocket-oai-"));
  let turn = 0;
  const sbxAgent = new AutonomousSandboxAgent({
    workspace: new SandboxWorkspace({ root: dir }),
    providerName: "nebius",
    stepRunner: async () => {
      turn += 1;
      if (turn === 1) return { tool: "write", path: "hi.txt", content: "OPENAI_SBX_OK" };
      return { tool: "done", summary: "Creé hi.txt con OPENAI_SBX_OK en el sandbox." };
    },
  });
  const chat = new ConversationalResponder({
    providerName: "nebius",
    replyRunner: async ({ text }) => `Chat vivo: recibí "${text}".`,
  });
  const dev = new McpDevice({ id: "dev-1", owner: "user-1", sandboxAgent: sbxAgent });
  const service = new TaskService({
    identities: new Map([[OWNER, { userId: "user-1", deviceId: "dev-1" }]]),
    devices: new Map([["dev-1", dev]]),
    planner: new MockPlanner(),
    sender: new RecordingSender(),
    chatResponder: chat,
  });
  const appToken = randomBytes(16).toString("hex");
  const server = createPocketServer({ service, webhookSecret: SECRET, appToken, ownerId: "user-1", now: () => T0 });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const auth = { authorization: `Bearer ${appToken}`, "content-type": "application/json" };

  try {
    // 1) Auth required
    const unauth = await fetch(`${base}/v1/models`);
    assert.equal(unauth.status, 401);

    // 2) /v1/models lists isypocket-sandbox and isypocket-chat
    const modelsRes = await (await fetch(`${base}/v1/models`, { headers: auth })).json();
    assert.equal(modelsRes.object, "list");
    const ids = modelsRes.data.map((m) => m.id);
    assert.ok(ids.includes("isypocket-sandbox"));
    assert.ok(ids.includes("isypocket-chat"));

    // 3) /v1/chat/completions with isypocket-sandbox runs real sandbox agent
    const sbxRes = await (await fetch(`${base}/v1/chat/completions`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ model: "isypocket-sandbox", messages: [{ role: "user", content: "Crea hi.txt" }] }),
    })).json();
    assert.equal(sbxRes.object, "chat.completion");
    assert.match(sbxRes.choices[0].message.content, /OPENAI_SBX_OK/);
    assert.equal(sbxRes.isypocket.mode, "sandbox");
    assert.match(sbxRes.isypocket.receiptCode, /^SBX-/);

    // 4) /v1/chat/completions with isypocket-chat runs conversational responder
    const chatRes = await (await fetch(`${base}/v1/chat/completions`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ model: "isypocket-chat", messages: [{ role: "user", content: "Hola sandbox" }] }),
    })).json();
    assert.equal(chatRes.isypocket.mode, "chat");
    assert.match(chatRes.choices[0].message.content, /Hola sandbox/);
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
