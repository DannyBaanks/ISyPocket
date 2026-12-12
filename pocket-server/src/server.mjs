// Local HTTP server for the G2 slice. Binds to 127.0.0.1 only.
//   POST /webhooks/linq            signed Linq webhook (Standard Webhooks)
//   GET  /api/tasks                tasks of the app owner (Bearer app token)
//   POST /api/tasks/:id/decision   {approvalId, approve}
//   POST /api/devices/retry        retry tasks queued while offline
import { createServer } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { verifyWebhook, parseInbound, WebhookError } from "./linq.mjs";
import { TaskError } from "./tasks.mjs";
import { PocketHubError } from "./pocket_hub.mjs";
import { appSnapshot } from "./appapi.mjs";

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
    || (process.env.POCKET_CORS_ORIGIN && origin === process.env.POCKET_CORS_ORIGIN);
  if (!allowed) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-headers": "authorization, content-type",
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

export function createPocketServer({ service, webhookSecret, appToken, ownerId, profile = {}, now = () => Date.now() }) {
  if (!appToken || appToken.length < 16) throw new Error("appToken must be at least 16 chars");
  return createServer(async (req, res) => {
    const cors = corsHeaders(req);
    try {
      const url = new URL(req.url, "http://localhost");
      if (req.method === "OPTIONS" && url.pathname.startsWith("/api/")) {
        res.writeHead(204, cors);
        return res.end();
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
        const result = await service.handleInbound(msg);
        return send(res, 200, { outcome: result.outcome, duplicate: !!result.duplicate });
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
