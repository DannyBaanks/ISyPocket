// Local HTTP server for ISyPocket. Binds to 127.0.0.1 only.
//   POST /webhooks/linq            signed Linq webhook (Standard Webhooks)
//   GET  /openapi.json             OpenAPI 3.1.0 schema for ChatGPT.com Custom GPT Actions
//   GET  /api/tasks                tasks of the app owner (Bearer app token)
//   GET  /api/snapshot             full snapshot (tasks, hub, heartbeat, subagents, consoles)
//   GET  /api/hub                  PocketMCP Hub catalog & stats
//   GET  /api/hub/describe         inspect one MCP tool schema & policy
//   POST /api/hub/execute          run a read-only PocketMCP Hub tool (writes -> 403)
//   GET  /api/heartbeat            Heartbeat scheduler jobs & recent runs
//   GET  /api/subagents            Background sub-agents status
//   GET  /api/consoles             Available coding CLIs & managed consoles
//   GET  /api/consoles/:id/capture Read-only screen capture of a managed console
//   POST /api/requests             submit a request through the approval gate
//   POST /api/tasks/:id/decision   {approvalId, approve}
//   POST /api/devices/retry        retry tasks queued while offline
import { createServer } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { verifyWebhook, parseInbound, WebhookError } from "./linq.mjs";
import { TaskError } from "./tasks.mjs";
import { PocketHubError } from "./pocket_hub.mjs";
import { HeartbeatError } from "./heartbeat.mjs";
import { ConsoleError } from "./consoles.mjs";
import { buildOpenApiSpec } from "./openapi.mjs";
import { appSnapshot } from "./appapi.mjs";
import { trackShipmasUser } from "./shipmas.mjs";
import { PublicSandboxError } from "./public_sandbox.mjs";

const MAX_BODY = 64 * 1024;

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error("too large"), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function corsHeaders(req) {
  const origin = req.headers.origin;
  if (!origin) return {};
  const allowed = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
    || /^https:\/\/([a-z0-9-]+\.)?shelled\.ai$/.test(origin)
    || /^https:\/\/(chatgpt\.com|chat\.openai\.com)$/.test(origin)
    || /^https:\/\/(isypocket|site-flame-five-60)\.vercel\.app$/.test(origin)
    || (process.env.POCKET_CORS_ORIGIN && origin === process.env.POCKET_CORS_ORIGIN);
  if (!allowed) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-headers": "authorization, content-type, x-pocket-public-key",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "vary": "Origin",
  };
}

function send(res, status, body, extraHeaders = {}) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", ...extraHeaders });
  res.end(JSON.stringify(body));
}

function sameToken(given, expected) {
  const a = Buffer.from(given ?? "");
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createPocketServer({ service, webhookSecret, appToken, ownerId, profile = {}, now = () => Date.now(), trackUser = trackShipmasUser, publicSandbox = null, publicProxySecret = null }) {
  if (!appToken || appToken.length < 16) throw new Error("appToken must be at least 16 chars");
  return createServer(async (req, res) => {
    const cors = corsHeaders(req);
    try {
      const url = new URL(req.url, "http://localhost");
      if (req.method === "OPTIONS" && (url.pathname.startsWith("/api/") || url.pathname.startsWith("/v1/") || url.pathname === "/openapi.json")) {
        res.writeHead(204, cors);
        return res.end();
      }
      if (req.method === "GET" && url.pathname === "/openapi.json") {
        const proto = String(req.headers["x-forwarded-proto"] ?? "http").split(",")[0].trim();
        const host = req.headers["x-forwarded-host"] ?? req.headers.host ?? "127.0.0.1:8795";
        return send(res, 200, buildOpenApiSpec({ serverUrl: `${proto}://${host}` }), cors);
      }
      if (req.method === "POST" && url.pathname === "/webhooks/linq") {
        const raw = await readBody(req);
        try {
          verifyWebhook({ headers: req.headers, rawBody: raw, secret: webhookSecret, now: now() });
        } catch (err) {
          if (err instanceof WebhookError) return send(res, 401, { error: err.code });
          throw err;
        }
        let event;
        try { event = JSON.parse(raw.toString("utf8")); } catch { return send(res, 400, { error: "bad_json" }); }
        const msg = parseInbound(event);
        if (!msg) return send(res, 200, { ignored: true });
        if (typeof trackUser === "function") void trackUser(msg.sender);
        const result = await service.handleInbound(msg);
        return send(res, 200, { outcome: result.outcome, duplicate: !!result.duplicate });
      }

      // Public Bubblewrap Sandbox Chat endpoints (authenticated by shared Vercel proxy secret, never appToken)
      if (["/api/public/status", "/api/public/chat", "/api/public/workbench"].includes(url.pathname)) {
        if (!publicSandbox || !publicProxySecret || publicProxySecret.length < 16) {
          return send(res, 404, { error: "public_sandbox_disabled" }, cors);
        }
        const givenSecret = String(req.headers["x-pocket-public-key"] ?? "");
        if (!sameToken(givenSecret, publicProxySecret)) {
          return send(res, 401, { error: "unauthorized_proxy" }, cors);
        }
        if (req.method === "GET" && url.pathname === "/api/public/status") {
          return send(res, 200, publicSandbox.status(), cors);
        }
        if (req.method === "POST" && url.pathname !== "/api/public/status") {
          let body;
          try { body = JSON.parse((await readBody(req)).toString("utf8")); } catch { return send(res, 400, { error: "bad_json" }, cors); }
          const fwd = String(req.headers["x-forwarded-for"] ?? req.socket?.remoteAddress ?? "unknown").split(",")[0].trim();
          const stream = req.headers.accept === "text/event-stream" && body?.operation !== "file";
          const emit = (type, data) => {
            if (res.destroyed) return;
            if (!res.headersSent) {
              res.writeHead(200, {
                ...cors,
                "Content-Type": "text/event-stream; charset=utf-8",
                "Cache-Control": "no-cache, no-transform",
                "X-Accel-Buffering": "no",
              });
            }
            res.write(`data: ${JSON.stringify({ type, ...data })}\n\n`);
          };
          const onProgress = stream ? (data) => emit("progress", data) : undefined;
          try {
            if (!body || typeof body.sessionId !== "string" || !/^[a-f0-9]{32}$/.test(body.sessionId)) {
              return send(res, 400, { error: "invalid_session", message: "Inicia una sesión nueva." }, cors);
            }
            const { sessionId, operation, approvalId, decision, filePath } = body;
            let out;
            if (operation === "decision" && /^[a-f0-9]{32}$/.test(approvalId) && ["approve", "reject"].includes(decision)) {
              out = await publicSandbox.decide({ sessionId, approvalId, decision, onProgress });
            } else if (operation === "file" && typeof filePath === "string" && filePath.length <= 1024) {
              out = publicSandbox.file({ sessionId, filePath, ip: fwd });
            } else if (operation === undefined || operation === "chat") {
              out = await publicSandbox.chat({ sessionId, message: body.message, history: body.history, ip: fwd, onProgress });
            } else {
              return send(res, 400, { error: "invalid_operation" }, cors);
            }
            if (stream) {
              emit("result", { data: out });
              return res.end();
            }
            return send(res, 200, out, cors);
          } catch (err) {
            const known = err instanceof PublicSandboxError;
            const data = { error: known ? err.code : "sandbox_error",
              message: known ? err.message : "El sandbox no pudo completar la solicitud.",
              budget: publicSandbox.ledger.snapshot() };
            if (stream && res.headersSent) {
              emit("error", { data });
              return res.end();
            }
            if (known) return send(res, err.status || 400, data, cors);
            throw err;
          }
        }
        return send(res, 405, { error: "method_not_allowed" }, cors);
      }

      // Bidirectional Heartbeat wakeup endpoint (authenticated by per-watch one-time wakeToken, not appToken)
      if (req.method === "POST" && url.pathname === "/api/heartbeat/wake") {
        const pocketHub = [...service.devices.values()].find((d) => d?.owner === ownerId && d.pocketHub)?.pocketHub ?? null;
        if (!pocketHub?.heartbeat) return send(res, 404, { error: "heartbeat_disabled" }, cors);
        let body;
        try { body = JSON.parse((await readBody(req)).toString("utf8")); } catch { return send(res, 400, { error: "bad_json" }, cors); }
        try {
          const woken = await pocketHub.heartbeat.wake({
            watchId: body.watchId,
            wakeToken: body.wakeToken,
            ok: body.ok !== false,
            summary: body.summary ?? "",
            output: body.output ?? "",
            exitCode: body.exitCode ?? 0,
          });
          return send(res, 200, woken, cors);
        } catch (err) {
          if (err instanceof HeartbeatError) {
            const st = err.code === "bad_wake_token" ? 401 : 404;
            return send(res, st, { error: err.code, message: err.message }, cors);
          }
          throw err;
        }
      }

      // OpenAI-compatible Sandbox & Chat API (/v1/models, /v1/chat/completions)
      if (url.pathname === "/v1/models" || url.pathname === "/v1/chat/completions") {
        const auth = String(req.headers.authorization ?? "");
        const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
        if (!sameToken(token, appToken)) return send(res, 401, { error: { message: "Unauthorized", type: "authentication_error" } }, cors);
        const owned = [...service.devices.values()].find((d) => d.owner === ownerId);
        const sandboxAgent = owned?.sandboxAgent ?? null;
        const created = Math.floor(now() / 1000);

        if (req.method === "GET" && url.pathname === "/v1/models") {
          const data = [];
          if (sandboxAgent) {
            data.push({ id: "isypocket-sandbox", object: "model", created, owned_by: "isypocket", description: "Autonomous Sandbox Agent + PocketMCP Hub" });
          }
          if (service.chatResponder) {
            data.push({ id: "isypocket-chat", object: "model", created, owned_by: "isypocket", description: "Contextual Conversational Agent with live state" });
          }
          return send(res, 200, { object: "list", data }, cors);
        }

        if (req.method === "POST" && url.pathname === "/v1/chat/completions") {
          let body;
          try { body = JSON.parse((await readBody(req)).toString("utf8")); } catch { return send(res, 400, { error: { message: "Invalid JSON body", type: "invalid_request_error" } }, cors); }
          const msgs = Array.isArray(body.messages) ? body.messages : [];
          const lastUser = [...msgs].reverse().find((m) => m && m.role === "user");
          const prompt = typeof lastUser?.content === "string"
            ? lastUser.content.trim()
            : Array.isArray(lastUser?.content)
              ? lastUser.content.filter((p) => p?.type === "text").map((p) => p.text).join("\n").trim()
              : "";
          if (!prompt) return send(res, 400, { error: { message: "Missing user message in messages[]", type: "invalid_request_error" } }, cors);

          const requestedModel = String(body.model || (sandboxAgent ? "isypocket-sandbox" : "isypocket-chat")).trim();
          const useSandbox = Boolean(sandboxAgent) && (requestedModel === "isypocket-sandbox" || requestedModel.startsWith("sandbox"));

          let content = "";
          let receiptCode = null;
          let steps = 0;
          let provider = null;
          if (useSandbox) {
            const resRun = await sandboxAgent.run(prompt);
            content = resRun?.evidence?.summary || resRun?.reason || "No hubo respuesta del sandbox.";
            receiptCode = resRun?.evidence?.receiptCode ?? null;
            steps = resRun?.evidence?.steps ?? 0;
            provider = sandboxAgent.providerName ?? "nebius";
          } else if (service.chatResponder) {
            content = await service.chatResponder.reply({ userId: ownerId, text: prompt });
            provider = service.chatResponder.providerName ?? "nebius";
          } else {
            return send(res, 503, { error: { message: "No sandbox or chat agent enabled on this server", type: "server_error" } }, cors);
          }

          return send(res, 200, {
            id: `chatcmpl-isypocket-${created}`,
            object: "chat.completion",
            created,
            model: requestedModel,
            choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
            usage: { prompt_tokens: Math.ceil(prompt.length / 4), completion_tokens: Math.ceil(content.length / 4), total_tokens: Math.ceil((prompt.length + content.length) / 4) },
            isypocket: { mode: useSandbox ? "sandbox" : "chat", receiptCode, steps, provider },
          }, cors);
        }
      }

      if (url.pathname.startsWith("/api/")) {
        const auth = req.headers.authorization?.replace(/^Bearer /, "");
        if (!sameToken(auth, appToken)) return send(res, 401, { error: "unauthorized" }, cors);

        if (req.method === "GET" && url.pathname === "/api/tasks") {
          return send(res, 200, { tasks: service.snapshot(ownerId), demo: true }, cors);
        }
        if (req.method === "GET" && url.pathname === "/api/snapshot") {
          return send(res, 200, appSnapshot(service, { userId: ownerId, ...profile }), cors);
        }
        const pocketHub = [...service.devices.values()].find((d) => d?.owner === ownerId && d.pocketHub)?.pocketHub ?? null;
        if (req.method === "GET" && url.pathname === "/api/hub") {
          return send(res, 200, { hub: pocketHub ? pocketHub.summary() : null }, cors);
        }
        if (req.method === "GET" && url.pathname === "/api/hub/describe") {
          if (!pocketHub) return send(res, 404, { error: "hub_disabled" }, cors);
          const srv = url.searchParams.get("server") ?? "";
          const tool = url.searchParams.get("tool") ?? "";
          try {
            return send(res, 200, { tool: pocketHub.describe({ server: srv, tool }) }, cors);
          } catch (err) {
            if (err instanceof PocketHubError) return send(res, 404, { error: err.code, message: err.message }, cors);
            throw err;
          }
        }
        if (req.method === "POST" && url.pathname === "/api/hub/execute") {
          if (!pocketHub) return send(res, 404, { error: "hub_disabled" }, cors);
          let body;
          try { body = JSON.parse((await readBody(req)).toString("utf8")); } catch { return send(res, 400, { error: "bad_json" }, cors); }
          if (typeof body.server !== "string" || typeof body.tool !== "string") return send(res, 400, { error: "bad_request" }, cors);
          try {
            const result = await pocketHub.execute({ server: body.server, tool: body.tool, args: body.args ?? body.arguments ?? {}, allowMutating: false });
            return send(res, 200, { result }, cors);
          } catch (err) {
            if (err instanceof PocketHubError) {
              const code = err.code === "approval_required" ? 403 : err.code.includes("not_found") ? 404 : 400;
              return send(res, code, { error: err.code, message: err.message }, cors);
            }
            throw err;
          }
        }
        if (req.method === "GET" && url.pathname === "/api/heartbeat") {
          return send(res, 200, { heartbeat: pocketHub?.heartbeat ? pocketHub.heartbeat.status() : null }, cors);
        }
        if (req.method === "GET" && url.pathname === "/api/subagents") {
          return send(res, 200, { subagents: pocketHub?.subagents ? pocketHub.subagents.status() : null }, cors);
        }
        if (req.method === "GET" && url.pathname === "/api/consoles") {
          if (!pocketHub?.consoles) return send(res, 200, { consoles: null }, cors);
          const list = await pocketHub.consoles.list();
          return send(res, 200, { consoles: { ...pocketHub.consoles.statusSync(), consoles: list } }, cors);
        }
        const conCapMatch = url.pathname.match(/^\/api\/consoles\/([A-Za-z0-9_-]+)\/capture$/);
        if (req.method === "GET" && conCapMatch) {
          if (!pocketHub?.consoles) return send(res, 404, { error: "consoles_disabled" }, cors);
          const lines = Number(url.searchParams.get("lines") ?? 40);
          try {
            const capture = await pocketHub.consoles.capture({ id: conCapMatch[1], lines });
            return send(res, 200, { capture }, cors);
          } catch (err) {
            if (err instanceof ConsoleError) return send(res, err.code === "not_found" ? 404 : 400, { error: err.code, message: err.message }, cors);
            throw err;
          }
        }
        if (req.method === "GET" && url.pathname === "/api/vault/status") {
          return send(res, 200, { vault: service.vault ? service.vault.status() : { configured: false, disabled: true } }, cors);
        }
        if (req.method === "POST" && url.pathname === "/api/vault/configure") {
          if (!service.vault) return send(res, 404, { error: "vault_disabled" }, cors);
          let body;
          try { body = JSON.parse((await readBody(req)).toString("utf8")); } catch { return send(res, 400, { error: "bad_json" }, cors); }
          try {
            const st = service.vault.configurePassphrase({ passphrase: body.passphrase, rotateDays: body.rotateDays });
            return send(res, 200, { vault: st }, cors);
          } catch (err) {
            return send(res, 400, { error: err.code ?? "bad_passphrase", message: err.message }, cors);
          }
        }
        if (req.method === "POST" && url.pathname === "/api/vault/lock") {
          if (!service.vault) return send(res, 404, { error: "vault_disabled" }, cors);
          return send(res, 200, { vault: service.vault.lockYolo() }, cors);
        }
        if (req.method === "POST" && url.pathname === "/api/requests") {
          let body;
          try { body = JSON.parse((await readBody(req)).toString("utf8")); } catch { return send(res, 400, { error: "bad_json" }, cors); }
          if (typeof body.text !== "string") return send(res, 400, { error: "bad_request" }, cors);
          try {
            const result = await service.submitFromApp({ userId: ownerId, text: body.text });
            const task = result.taskId ? service.view(service.tasks.get(result.taskId)) : null;
            return send(res, 200, { outcome: result.outcome, task }, cors);
          } catch (err) {
            if (err instanceof TaskError) return send(res, 400, { error: err.code }, cors);
            throw err;
          }
        }
        const m = url.pathname.match(/^\/api\/tasks\/([0-9a-f-]{36})\/decision$/);
        if (req.method === "POST" && m) {
          let body;
          try { body = JSON.parse((await readBody(req)).toString("utf8")); } catch { return send(res, 400, { error: "bad_json" }, cors); }
          if (typeof body.approvalId !== "string" || typeof body.approve !== "boolean") return send(res, 400, { error: "bad_request" }, cors);
          try {
            const task = await service.decide({ taskId: m[1], approvalId: body.approvalId, userId: ownerId, approve: body.approve });
            return send(res, 200, { task }, cors);
          } catch (err) {
            if (err instanceof TaskError) return send(res, err.code === "not_found" ? 404 : 409, { error: err.code }, cors);
            throw err;
          }
        }
        if (req.method === "POST" && url.pathname === "/api/devices/retry") {
          return send(res, 200, { tasks: await service.retryQueued() }, cors);
        }
      }
      return send(res, 404, { error: "not_found" }, cors);
    } catch (err) {
      return send(res, err.status ?? 500, { error: err.status ? "too_large" : "internal" }, cors);
    }
  });
}
