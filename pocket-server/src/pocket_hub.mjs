// PocketMCP Hub: self-contained, zero-dependency Mini-MCP Hub for ISyPocket.
// Mirrors isymcp-hub's progressive discovery (hub_discover / hub_describe / hub_execute)
// without requiring the full personal ISyMCP daemon. Includes 6 portable built-in
// MCP servers plus an allowlisted stdio bridge for external MCP servers (.pocket-hub.json).
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statfsSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isAllowedGitHubCall, parseRepoSpec } from "./mcp.mjs";
import { cleanSandboxEnv } from "./sandbox.mjs";

const HERE_DIR = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_NOTES_FILE = path.resolve(HERE_DIR, "../.pocket-notes.json");
export const DEFAULT_REMINDERS_FILE = path.resolve(HERE_DIR, "../.pocket-reminders.json");
export const DEFAULT_HUB_CONFIG_FILE = path.resolve(HERE_DIR, "../.pocket-hub.local.json");

const REPO_RE = /^[A-Za-z0-9._-]{1,64}\/[A-Za-z0-9._-]{1,100}$/;

function clip(text, max = 380) {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  return clean.length > max ? clean.slice(0, max - 1) + "…" : clean;
}

export class PocketHubError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/** SSRF guard: only public http(s) URLs; blocks loopback, RFC1918, link-local, metadata, .local. */
export function assertSafePublicUrl(rawUrl) {
  let u;
  try { u = new URL(String(rawUrl ?? "").trim()); } catch { throw new PocketHubError("bad_url", "URL inválida."); }
  if (u.protocol !== "https:" && u.protocol !== "http:") {
    throw new PocketHubError("blocked_protocol", "Solo se permiten URLs http/https.");
  }
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new PocketHubError("ssrf_blocked", "Destino local/privado bloqueado por seguridad.");
  }
  if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(host)) {
    throw new PocketHubError("ssrf_blocked", "IP privada o de metadata bloqueada.");
  }
  if (/^(::1|::|fc|fd|fe80:|::ffff:127\.|::ffff:10\.|::ffff:192\.168\.|::ffff:169\.254\.)/i.test(host)) {
    throw new PocketHubError("ssrf_blocked", "Dirección IPv6 local/privada bloqueada.");
  }
  return u;
}

function stripHtml(html) {
  const titleMatch = String(html).match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, " ").trim() : "";
  const text = String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
  return { title: clip(title, 120), text: clip(text, 2400) };
}

const WMO_ES = {
  0: "despejado",
  1: "mayormente despejado",
  2: "parcialmente nublado",
  3: "nublado",
  45: "niebla",
  48: "niebla helada",
  51: "llovizna ligera",
  53: "llovizna moderada",
  55: "llovizna intensa",
  61: "lluvia ligera",
  63: "lluvia moderada",
  65: "lluvia fuerte",
  71: "nieve ligera",
  73: "nieve moderada",
  75: "nieve intensa",
  80: "chubascos ligeros",
  81: "chubascos moderados",
  82: "chubascos fuertes",
  95: "tormenta eléctrica",
};

function readJsonList(filePath) {
  if (!filePath || !existsSync(filePath)) return [];
  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeJsonList(filePath, items) {
  if (!filePath) return;
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, JSON.stringify(items, null, 2), { encoding: "utf8", mode: 0o600 });
}

async function fetchJson(fetchImpl, url, { timeoutMs = 8000, headers = {} } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (typeof timer.unref === "function") timer.unref();
  try {
    const res = await fetchImpl(url, { signal: controller.signal, headers });
    const data = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

/** Spawns a standard stdio MCP server on demand for one allowlisted tool call. */
export async function callStdioMcp({ command, args = [], env = null, tool, toolArgs = {}, timeoutMs = 12_000 }) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let buf = "";
    let step = 0;
    const childEnv = { ...cleanSandboxEnv(), ...(env && typeof env === "object" ? env : {}) };
    const child = spawn(command, args, { stdio: ["pipe", "pipe", "pipe"], env: childEnv });
    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { child.kill("SIGTERM"); } catch {}
      if (err) reject(err); else resolve(value);
    };
    const timer = setTimeout(() => finish(new PocketHubError("stdio_timeout", `MCP stdio server (${command}) timed out`)), timeoutMs);
    if (typeof timer.unref === "function") timer.unref();

    child.stdout.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      for (let nl; (nl = buf.indexOf("\n")) >= 0;) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        let msg;
        try { msg = JSON.parse(line); } catch { continue; }
        if (msg.id === 1 && step === 0) {
          if (msg.error) return finish(new PocketHubError("stdio_init_error", msg.error.message ?? "MCP init failed"));
          step = 1;
          child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
          child.stdin.write(JSON.stringify({
            jsonrpc: "2.0",
            id: 2,
            method: "tools/call",
            params: { name: tool, arguments: toolArgs },
          }) + "\n");
        } else if (msg.id === 2) {
          if (msg.error) return finish(new PocketHubError("stdio_rpc_error", msg.error.message ?? "MCP tool error"));
          const text = (msg.result?.content ?? []).filter((c) => c?.type === "text").map((c) => c.text).join("\n");
          let parsed = null;
          try { parsed = JSON.parse(text); } catch {}
          return finish(null, { isError: Boolean(msg.result?.isError), text, parsed });
        }
      }
    });

    child.on("error", (err) => finish(new PocketHubError("stdio_spawn_error", err.message)));
    child.on("close", (code) => {
      if (!settled) finish(new PocketHubError("stdio_closed", `MCP stdio server exited (${code ?? "signal"})`));
    });

    child.stdin.write(JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "isypocket-hub", version: "0.3.0" } },
    }) + "\n");
  });
}

export class PocketMcpHub {
  constructor({
    notesFile = DEFAULT_NOTES_FILE,
    remindersFile = DEFAULT_REMINDERS_FILE,
    configFile = DEFAULT_HUB_CONFIG_FILE,
    sandboxWorkspace = null,
    githubClient = null,
    defaultGitHubRepo = "",
    fetchImpl = fetch,
    now = () => Date.now(),
    loadExternalConfig = true,
  } = {}) {
    Object.assign(this, {
      notesFile,
      remindersFile,
      configFile,
      sandboxWorkspace,
      githubClient,
      defaultGitHubRepo,
      fetchImpl,
      now,
    });
    this.servers = new Map();
    this.callLog = [];
    this.counter = 8100;
    this.heartbeat = null;
    this.subagents = null;
    this.consoles = null;
    this.#registerBuiltinServers();
    if (loadExternalConfig && configFile && existsSync(configFile)) {
      this.loadExternalConfigFile(configFile);
    }
  }

  /** Attach runtime orchestrators (Heartbeat, Sub-agents, Consoles) as first-class MCP servers. */
  attachRuntime({ heartbeat = null, subagents = null, consoles = null } = {}) {
    if (heartbeat) {
      this.heartbeat = heartbeat;
      this.registerServer({
        name: "pocket-scheduler",
        title: "Pocket Heartbeat Scheduler",
        description: "Tareas programadas, recordatorios con timer y chequeos periódicos con aviso proactivo.",
        tools: [
          {
            name: "heartbeat_schedule",
            description: "Programa un recordatorio único (delaySeconds) o un chequeo periódico readOnly (everySeconds).",
            readOnly: false,
            inputSchema: {
              type: "object",
              properties: {
                title: { type: "string" },
                kind: { type: "string", enum: ["notify", "hub_tool"], default: "notify" },
                delaySeconds: { type: "number" },
                everySeconds: { type: "number" },
                maxRuns: { type: "number" },
                server: { type: "string" },
                tool: { type: "string" },
                args: { type: "object" },
              },
              required: ["title"],
            },
            handler: async (params) => {
              const job = this.heartbeat.schedule(params);
              const cadence = job.everyMs ? `cada ${Math.round(job.everyMs / 1000)}s` : `en ${Math.max(1, Math.round((job.nextRunAt - this.heartbeat.now()) / 1000))}s`;
              return {
                summary: `Heartbeat ${job.id} programado (${cadence}): "${job.title}"`,
                data: job,
              };
            },
          },
          {
            name: "heartbeat_list",
            description: "Lista tareas programadas y estado del Heartbeat.",
            readOnly: true,
            inputSchema: { type: "object", properties: { includeCompleted: { type: "boolean", default: false } } },
            handler: async ({ includeCompleted = false } = {}) => {
              const jobs = this.heartbeat.list({ includeCompleted });
              if (!jobs.length) return { summary: "Heartbeat activo sin tareas pendientes.", data: { jobs: [] } };
              const lines = jobs.slice(0, 4).map((j) => `${j.id} [${j.status}] ${clip(j.title, 45)}`);
              return { summary: `Heartbeat (${jobs.length}): ${lines.join(" · ")}`, data: { jobs } };
            },
          },
          {
            name: "heartbeat_cancel",
            description: "Cancela una tarea programada por ID (ej. HBJ-1).",
            readOnly: false,
            inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
            handler: async ({ id }) => {
              const job = this.heartbeat.cancel(id);
              return { summary: `Heartbeat ${job.id} cancelado ("${job.title}")`, data: job };
            },
          },
        ],
      });
    }

    if (subagents) {
      this.subagents = subagents;
      this.registerServer({
        name: "pocket-agents",
        title: "Pocket Sub-Agents",
        description: "Despacho paralelo de sub-agentes autónomos (coder, researcher, reviewer, monitor).",
        tools: [
          {
            name: "subagent_spawn",
            description: "Lanza un sub-agente autónomo en 2º plano con rol específico y notificación al terminar.",
            readOnly: false,
            inputSchema: {
              type: "object",
              properties: {
                role: { type: "string", enum: ["coder", "researcher", "reviewer", "monitor"], default: "coder" },
                goal: { type: "string" },
              },
              required: ["goal"],
            },
            handler: async (params) => {
              const rec = await this.subagents.spawn(params);
              const watchNote = rec.watchId ? ` · Heartbeat ${rec.watchId} esperando resultado` : " · te aviso al terminar";
              const conNote = rec.consoleId ? ` en consola ${rec.consoleId}` : "";
              return {
                summary: `Sub-agente ${rec.id} (${rec.role}${conNote}) lanzado: "${clip(rec.goal, 90)}" (${watchNote.replace(/^ · /, "")})`,
                data: rec,
              };
            },
          },
          {
            name: "subagent_list",
            description: "Lista sub-agentes corriendo y resultados recientes.",
            readOnly: true,
            inputSchema: { type: "object", properties: { status: { type: "string", default: "all" } } },
            handler: async ({ status = "all" } = {}) => {
              const list = this.subagents.list({ status });
              if (!list.length) return { summary: "No hay sub-agentes registrados todavía.", data: { agents: [] } };
              const lines = list.slice(0, 4).map((a) => `${a.id}(${a.role}:${a.status})`);
              return { summary: `Sub-agentes (${list.length}): ${lines.join(", ")}`, data: { agents: list } };
            },
          },
          {
            name: "subagent_get",
            description: "Consulta el detalle y resultado de un sub-agente por ID (ej. SUB-1).",
            readOnly: true,
            inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
            handler: async ({ id }) => {
              const rec = this.subagents.get(id);
              return { summary: `${rec.id} (${rec.role}) [${rec.status}]: ${rec.summary ?? rec.error ?? rec.goal}`, data: rec };
            },
          },
          {
            name: "subagent_cancel",
            description: "Cancela un sub-agente en ejecución por ID.",
            readOnly: false,
            inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
            handler: async ({ id }) => {
              const rec = this.subagents.cancel(id);
              return { summary: `Sub-agente ${rec.id} marcado como ${rec.status}`, data: rec };
            },
          },
        ],
      });
    }

    if (consoles) {
      this.consoles = consoles;
      this.registerServer({
        name: "pocket-consoles",
        title: "Pocket Console Orchestrator",
        description: "Orquestación segura de consolas CLI locales (agy, claude, codex, opencode) vía tmux o ISyMCP.",
        tools: [
          {
            name: "console_list",
            description: "Lista CLIs de agentes detectados localmente y consolas gestionadas por ISyPocket.",
            readOnly: true,
            inputSchema: { type: "object", properties: {} },
            handler: async () => {
              const list = await this.consoles.list();
              const st = this.consoles.statusSync();
              const avail = st.availableAgents.length ? st.availableAgents.join(", ") : "ninguno";
              const active = list.filter((c) => c.status === "running").map((c) => `${c.id}:${c.agent}`).join(", ") || "ninguna";
              return {
                summary: `Consolas (${st.backend}) · CLIs disponibles: ${avail} · activas: ${active}`,
                data: { ...st, consoles: list },
              };
            },
          },
          {
            name: "console_spawn",
            description: "Abre una consola aislada para un CLI permitido (agy, claude, codex, opencode, gemini).",
            readOnly: false,
            inputSchema: {
              type: "object",
              properties: {
                agent: { type: "string", enum: ["agy", "claude", "codex", "opencode", "gemini"] },
                prompt: { type: "string" },
                cwd: { type: "string" },
              },
              required: ["agent"],
            },
            handler: async (params) => {
              const rec = await this.consoles.spawn(params);
              return {
                summary: `Consola ${rec.id} (${rec.agent} vía ${rec.backend}, sesión ${rec.session}) abierta con tarea: "${clip(rec.prompt || "interactiva", 90)}"`,
                data: rec,
              };
            },
          },
          {
            name: "console_capture",
            description: "Captura las últimas líneas de pantalla de una consola gestionada (solo lectura).",
            readOnly: true,
            inputSchema: {
              type: "object",
              properties: { id: { type: "string" }, lines: { type: "number", default: 40 } },
              required: ["id"],
            },
            handler: async ({ id, lines = 40 }) => {
              const cap = await this.consoles.capture({ id, lines });
              return {
                summary: clip(`Consola ${cap.id} (${cap.agent}, ${cap.alive ? "viva" : "terminada"}): ${cap.output || "(sin salida todavía)"}`, 340),
                data: cap,
              };
            },
          },
          {
            name: "console_send",
            description: "Envía texto o instrucción a una consola gestionada activa.",
            readOnly: false,
            inputSchema: {
              type: "object",
              properties: { id: { type: "string" }, text: { type: "string" }, submit: { type: "boolean", default: true } },
              required: ["id", "text"],
            },
            handler: async (params) => {
              const res = await this.consoles.send(params);
              return { summary: `Instrucción enviada a consola ${res.id} (${res.agent})`, data: res };
            },
          },
          {
            name: "console_stop",
            description: "Detiene una consola gestionada por ISyPocket.",
            readOnly: false,
            inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
            handler: async ({ id }) => {
              const res = await this.consoles.stop({ id });
              return { summary: `Consola ${res.id} (${res.agent}) detenida`, data: res };
            },
          },
        ],
      });
    }
    return this;
  }

  registerServer(spec) {
    if (!spec?.name || !Array.isArray(spec.tools)) throw new PocketHubError("bad_server", "Server spec requires name and tools[]");
    const toolMap = new Map();
    for (const t of spec.tools) {
      if (!t?.name || typeof t.handler !== "function") throw new PocketHubError("bad_tool", `Invalid tool in ${spec.name}`);
      toolMap.set(t.name, {
        name: t.name,
        description: t.description ?? "",
        readOnly: Boolean(t.readOnly),
        inputSchema: t.inputSchema ?? { type: "object", properties: {} },
        handler: t.handler,
      });
    }
    this.servers.set(spec.name, {
      name: spec.name,
      title: spec.title ?? spec.name,
      description: spec.description ?? "",
      transport: spec.transport ?? "in-process",
      tools: toolMap,
    });
  }

  /** Register an external standard stdio MCP server with an explicit tool allowlist. */
  registerStdioServer({ name, title, description = "External stdio MCP server", command, args = [], env = null, tools = [], timeoutMs = 12_000 }) {
    if (!name || !command || !Array.isArray(tools) || !tools.length) {
      throw new PocketHubError("bad_stdio_server", "External MCP server needs name, command, and non-empty tools allowlist");
    }
    this.registerServer({
      name,
      title: title ?? name,
      description,
      transport: "stdio",
      tools: tools.map((t) => ({
        name: t.name,
        description: t.description ?? `External MCP tool ${t.name}`,
        readOnly: Boolean(t.readOnly),
        inputSchema: t.inputSchema ?? { type: "object", properties: {} },
        handler: async (toolArgs) => {
          const res = await callStdioMcp({ command, args, env, tool: t.name, toolArgs, timeoutMs });
          if (res.isError) throw new PocketHubError("external_tool_error", clip(res.text || "External MCP error", 200));
          return {
            summary: clip(res.text || `${name}/${t.name} ejecutado`, 340),
            data: res.parsed ?? { text: res.text },
          };
        },
      })),
    });
  }

  loadExternalConfigFile(filePath) {
    try {
      const cfg = JSON.parse(readFileSync(filePath, "utf8"));
      for (const srv of cfg?.servers ?? []) {
        if (srv?.enabled === false) continue;
        this.registerStdioServer(srv);
      }
    } catch {
      // Ignore malformed optional config so built-in hub always boots cleanly
    }
  }

  /** Progressive discovery L1: list servers and compact tool names/policies. */
  discover({ server = null, query = "" } = {}) {
    const q = String(query ?? "").trim().toLowerCase();
    const out = [];
    for (const srv of this.servers.values()) {
      if (server && srv.name !== server) continue;
      const tools = [...srv.tools.values()]
        .filter((t) => !q || `${srv.name} ${t.name} ${t.description}`.toLowerCase().includes(q))
        .map((t) => ({
          name: t.name,
          readOnly: t.readOnly,
          description: t.description,
        }));
      if (q && !tools.length && !`${srv.name} ${srv.description}`.toLowerCase().includes(q)) continue;
      out.push({
        server: srv.name,
        title: srv.title,
        description: srv.description,
        transport: srv.transport,
        tools,
      });
    }
    return {
      hub: "PocketMCP Hub",
      serverCount: out.length,
      toolCount: out.reduce((acc, s) => acc + s.tools.length, 0),
      servers: out,
    };
  }

  /** Progressive discovery L2: full schema & policy for one (server, tool). */
  describe({ server, tool }) {
    const srv = this.servers.get(server);
    if (!srv) throw new PocketHubError("server_not_found", `MCP server "${server}" not found in PocketMCP Hub`);
    const spec = srv.tools.get(tool);
    if (!spec) throw new PocketHubError("tool_not_found", `Tool "${tool}" not found in MCP server "${server}"`);
    return {
      server: srv.name,
      transport: srv.transport,
      tool: spec.name,
      description: spec.description,
      readOnly: spec.readOnly,
      requiresApproval: !spec.readOnly,
      inputSchema: spec.inputSchema,
    };
  }

  /** Execute one tool with readOnly / mutating policy enforcement and verifiable receipt. */
  async execute({ server, tool, args = {}, allowMutating = false }) {
    const srv = this.servers.get(server);
    if (!srv) throw new PocketHubError("server_not_found", `MCP server "${server}" no está registrado en PocketMCP Hub`);
    const spec = srv.tools.get(tool);
    if (!spec) throw new PocketHubError("tool_not_found", `Herramienta "${tool}" no existe en "${server}"`);
    if (!spec.readOnly && !allowMutating) {
      throw new PocketHubError("approval_required", `La herramienta ${server}/${tool} modifica estado y requiere aprobación humana o modo YOLO.`);
    }
    const result = await spec.handler(args ?? {});
    this.counter += 1;
    const receiptCode = `HUB-${this.counter}`;
    const recordedAt = new Date(this.now()).toISOString();
    this.callLog.push({ at: recordedAt, server: srv.name, tool: spec.name, readOnly: spec.readOnly, receiptCode });
    if (this.callLog.length > 50) this.callLog.shift();
    return {
      ok: true,
      server: srv.name,
      tool: spec.name,
      readOnly: spec.readOnly,
      summary: clip(result?.summary ?? `${srv.name}/${spec.name} completado`, 360),
      data: result?.data ?? null,
      receiptCode,
      recordedAt,
    };
  }

  /** Status card for /api/hub and /api/snapshot (Console UI). */
  summary() {
    const disc = this.discover();
    return {
      name: "PocketMCP Hub",
      serverCount: disc.serverCount,
      toolCount: disc.toolCount,
      totalCalls: this.callLog.length,
      recentCalls: this.callLog.slice(-10).reverse(),
      servers: disc.servers.map((s) => ({
        name: s.server,
        title: s.title,
        description: s.description,
        transport: s.transport,
        toolCount: s.tools.length,
        readOnlyCount: s.tools.filter((t) => t.readOnly).length,
        tools: s.tools,
      })),
    };
  }

  #registerBuiltinServers() {
    // 1. pocket-notes: Portable local knowledge & todos (zero-setup replacement for ISyMem)
    this.registerServer({
      name: "pocket-notes",
      title: "Pocket Notes & Todos",
      description: "Notas, ideas y pendientes locales persistentes (sin necesidad de ISyMem).",
      tools: [
        {
          name: "notes_add",
          description: "Guarda una nota, idea o pendiente en la libreta local de ISyPocket.",
          readOnly: false,
          inputSchema: {
            type: "object",
            properties: {
              text: { type: "string", description: "Texto de la nota o pendiente" },
              kind: { type: "string", enum: ["note", "todo", "idea"], default: "note" },
              tag: { type: "string", description: "Etiqueta opcional (ej. hackathon, personal)" },
            },
            required: ["text"],
          },
          handler: async ({ text, kind = "note", tag = "general" }) => {
            const clean = clip(text, 240);
            if (!clean) throw new PocketHubError("empty_note", "El texto de la nota no puede estar vacío.");
            const items = readJsonList(this.notesFile);
            const id = `N${items.length + 1}`;
            const entry = {
              id,
              kind: ["note", "todo", "idea"].includes(kind) ? kind : "note",
              tag: clip(tag || "general", 32).toLowerCase(),
              text: clean,
              done: false,
              createdAt: new Date(this.now()).toISOString(),
            };
            items.push(entry);
            writeJsonList(this.notesFile, items);
            return { summary: `Nota ${id} guardada (${entry.kind}/${entry.tag}): "${clip(clean, 90)}"`, data: entry };
          },
        },
        {
          name: "notes_list",
          description: "Lista notas y pendientes locales guardados en ISyPocket.",
          readOnly: true,
          inputSchema: {
            type: "object",
            properties: {
              status: { type: "string", enum: ["open", "done", "all"], default: "open" },
              tag: { type: "string" },
              limit: { type: "number", default: 8 },
            },
          },
          handler: async ({ status = "open", tag = "", limit = 8 }) => {
            let items = readJsonList(this.notesFile);
            if (status === "open") items = items.filter((x) => !x.done);
            else if (status === "done") items = items.filter((x) => x.done);
            if (tag) items = items.filter((x) => x.tag === String(tag).toLowerCase());
            const sliced = items.slice(-Math.min(20, Math.max(1, Number(limit) || 8))).reverse();
            if (!sliced.length) return { summary: "No hay notas guardadas en Pocket Notes.", data: { items: [] } };
            const lines = sliced.slice(0, 4).map((n) => `${n.id}${n.done ? "✓" : ""}: ${clip(n.text, 55)}`);
            return { summary: `Pocket Notes (${items.length}): ${lines.join(" · ")}`, data: { total: items.length, items: sliced } };
          },
        },
        {
          name: "notes_search",
          description: "Busca texto o etiquetas dentro de Pocket Notes.",
          readOnly: true,
          inputSchema: {
            type: "object",
            properties: { query: { type: "string" }, limit: { type: "number", default: 6 } },
            required: ["query"],
          },
          handler: async ({ query, limit = 6 }) => {
            const q = String(query ?? "").trim().toLowerCase();
            if (!q) throw new PocketHubError("empty_query", "Falta el texto a buscar.");
            const items = readJsonList(this.notesFile);
            const hits = items.filter((x) => `${x.text} ${x.tag} ${x.kind}`.toLowerCase().includes(q)).slice(-Math.min(15, Number(limit) || 6)).reverse();
            if (!hits.length) return { summary: `Sin notas que coincidan con "${q}".`, data: { query: q, hits: [] } };
            const lines = hits.slice(0, 3).map((n) => `${n.id}: ${clip(n.text, 60)}`);
            return { summary: `Notas sobre "${q}" (${hits.length}): ${lines.join(" · ")}`, data: { query: q, hits } };
          },
        },
        {
          name: "notes_complete",
          description: "Marca una nota o pendiente como completado por ID (ej. N1).",
          readOnly: false,
          inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
          handler: async ({ id }) => {
            const items = readJsonList(this.notesFile);
            const target = items.find((x) => String(x.id).toUpperCase() === String(id ?? "").trim().toUpperCase());
            if (!target) throw new PocketHubError("note_not_found", `No encontré la nota ${id}.`);
            target.done = true;
            target.doneAt = new Date(this.now()).toISOString();
            writeJsonList(this.notesFile, items);
            return { summary: `Nota ${target.id} marcada como completada: "${clip(target.text, 80)}"`, data: target };
          },
        },
      ],
    });

    // 2. pocket-reminders: Lightweight portable schedule/reminders
    this.registerServer({
      name: "pocket-reminders",
      title: "Pocket Reminders",
      description: "Recordatorios y agenda ligera persistente por iMessage o consola.",
      tools: [
        {
          name: "reminder_add",
          description: "Crea un recordatorio con título y fecha/hora opcional.",
          readOnly: false,
          inputSchema: {
            type: "object",
            properties: {
              title: { type: "string" },
              when: { type: "string", description: "Cuándo (ej. 'mañana 10am', '2026-12-13 15:00')" },
            },
            required: ["title"],
          },
          handler: async ({ title, when = "pronto" }) => {
            const clean = clip(title, 140);
            if (!clean) throw new PocketHubError("empty_reminder", "Falta el título del recordatorio.");
            const items = readJsonList(this.remindersFile);
            const id = `R${items.length + 1}`;
            const entry = {
              id,
              title: clean,
              when: clip(when || "pronto", 60),
              done: false,
              createdAt: new Date(this.now()).toISOString(),
            };
            items.push(entry);
            writeJsonList(this.remindersFile, items);
            return { summary: `Recordatorio ${id} guardado: "${clean}" (${entry.when})`, data: entry };
          },
        },
        {
          name: "reminder_list",
          description: "Muestra tus recordatorios pendientes.",
          readOnly: true,
          inputSchema: { type: "object", properties: { includeDone: { type: "boolean", default: false } } },
          handler: async ({ includeDone = false } = {}) => {
            let items = readJsonList(this.remindersFile);
            if (!includeDone) items = items.filter((r) => !r.done);
            if (!items.length) return { summary: "No tienes recordatorios pendientes.", data: { items: [] } };
            const top = items.slice(-5).reverse().map((r) => `${r.id} ${r.title} (${r.when})`);
            return { summary: `Recordatorios (${items.length}): ${top.join(" · ")}`, data: { total: items.length, items: items.slice(-10).reverse() } };
          },
        },
        {
          name: "reminder_done",
          description: "Marca un recordatorio como hecho por ID (ej. R1).",
          readOnly: false,
          inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
          handler: async ({ id }) => {
            const items = readJsonList(this.remindersFile);
            const target = items.find((r) => String(r.id).toUpperCase() === String(id ?? "").trim().toUpperCase());
            if (!target) throw new PocketHubError("reminder_not_found", `No encontré el recordatorio ${id}.`);
            target.done = true;
            target.doneAt = new Date(this.now()).toISOString();
            writeJsonList(this.remindersFile, items);
            return { summary: `Recordatorio ${target.id} completado: "${target.title}"`, data: target };
          },
        },
      ],
    });

    // 3. pocket-web: SSRF-safe public web fetch, live weather (Open-Meteo), FX rates (Frankfurter)
    this.registerServer({
      name: "pocket-web",
      title: "Pocket Web & Live Data",
      description: "Lectura segura de URLs públicas (anti-SSRF), clima en vivo y tipo de cambio sin API keys.",
      tools: [
        {
          name: "web_fetch",
          description: "Lee una URL pública HTTPS/HTTP (anti-SSRF) y extrae título + texto limpio.",
          readOnly: true,
          inputSchema: { type: "object", properties: { url: { type: "string" } }, required: ["url"] },
          handler: async ({ url }) => {
            const safeUrl = assertSafePublicUrl(url);
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 8000);
            if (typeof timer.unref === "function") timer.unref();
            try {
              const res = await this.fetchImpl(safeUrl.toString(), {
                method: "GET",
                signal: controller.signal,
                headers: { "user-agent": "ISyPocket-Hub/0.3", accept: "text/html,application/json,text/plain;q=0.9" },
              });
              const raw = (await res.text()).slice(0, 60_000);
              const ct = res.headers?.get?.("content-type") ?? "";
              const extracted = ct.includes("html") ? stripHtml(raw) : { title: "", text: clip(raw, 2000) };
              const head = extracted.title ? `${extracted.title} — ` : "";
              return {
                summary: clip(`Web (${res.status}) ${safeUrl.hostname}: ${head}${extracted.text}`, 340),
                data: { url: safeUrl.toString(), status: res.status, title: extracted.title, text: extracted.text },
              };
            } finally {
              clearTimeout(timer);
            }
          },
        },
        {
          name: "weather_now",
          description: "Consulta el clima actual de cualquier ciudad (Open-Meteo, sin API key).",
          readOnly: true,
          inputSchema: { type: "object", properties: { location: { type: "string" } }, required: ["location"] },
          handler: async ({ location }) => {
            const place = clip(location, 80);
            if (!place) throw new PocketHubError("empty_location", "Indica una ciudad.");
            const geo = await fetchJson(
              this.fetchImpl,
              `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(place)}&count=1&language=es&format=json`,
            );
            const hit = geo.data?.results?.[0];
            if (!geo.ok || !hit) throw new PocketHubError("location_not_found", `No encontré la ciudad "${place}".`);
            const wx = await fetchJson(
              this.fetchImpl,
              `https://api.open-meteo.com/v1/forecast?latitude=${hit.latitude}&longitude=${hit.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&timezone=auto`,
            );
            const cur = wx.data?.current;
            if (!wx.ok || !cur) throw new PocketHubError("weather_error", "No pude leer el clima en este momento.");
            const desc = WMO_ES[cur.weather_code] ?? `código ${cur.weather_code}`;
            const label = [hit.name, hit.admin1, hit.country_code].filter(Boolean).join(", ");
            return {
              summary: `Clima en ${label}: ${cur.temperature_2m}°C (sensación ${cur.apparent_temperature}°C), ${desc}, humedad ${cur.relative_humidity_2m}%, viento ${cur.wind_speed_10m} km/h`,
              data: { location: label, ...cur, description: desc },
            };
          },
        },
        {
          name: "fx_rate",
          description: "Convierte divisas en tiempo real (ej. USD a MXN, EUR a USD) vía Frankfurter.",
          readOnly: true,
          inputSchema: {
            type: "object",
            properties: {
              from: { type: "string", default: "USD" },
              to: { type: "string", default: "MXN" },
              amount: { type: "number", default: 1 },
            },
          },
          handler: async ({ from = "USD", to = "MXN", amount = 1 }) => {
            const f = String(from).toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3) || "USD";
            const t = String(to).toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3) || "MXN";
            const amt = Number.isFinite(Number(amount)) && Number(amount) > 0 ? Number(amount) : 1;
            if (f === t) return { summary: `${amt} ${f} = ${amt} ${t}`, data: { from: f, to: t, amount: amt, result: amt } };
            const res = await fetchJson(this.fetchImpl, `https://api.frankfurter.dev/v1/latest?amount=${amt}&from=${f}&to=${t}`);
            const val = res.data?.rates?.[t];
            if (!res.ok || typeof val !== "number") throw new PocketHubError("fx_error", `No pude obtener tipo de cambio ${f}→${t}.`);
            return {
              summary: `Tipo de cambio (${res.data.date}): ${amt} ${f} = ${val.toFixed(2)} ${t}`,
              data: { from: f, to: t, amount: amt, result: val, date: res.data.date },
            };
          },
        },
      ],
    });

    // 4. pocket-system: Portable host telemetry & disk usage (zero external dependencies)
    this.registerServer({
      name: "pocket-system",
      title: "Pocket System Telemetry",
      description: "Salud del host (RAM, CPU, uptime) y espacio libre en disco portable.",
      tools: [
        {
          name: "system_health",
          description: "Reporta CPU, carga promedio, RAM libre/total y uptime del equipo.",
          readOnly: true,
          inputSchema: { type: "object", properties: {} },
          handler: async () => {
            const totalGb = os.totalmem() / (1024 ** 3);
            const freeGb = os.freemem() / (1024 ** 3);
            const usedPct = Math.round(((totalGb - freeGb) / totalGb) * 100);
            const [l1, l5] = os.loadavg();
            const upHours = (os.uptime() / 3600).toFixed(1);
            const data = {
              hostname: os.hostname(),
              platform: `${os.platform()}/${os.arch()}`,
              cpus: os.cpus().length,
              load1m: Number(l1.toFixed(2)),
              load5m: Number(l5.toFixed(2)),
              ramTotalGb: Number(totalGb.toFixed(1)),
              ramFreeGb: Number(freeGb.toFixed(1)),
              ramUsedPct: usedPct,
              uptimeHours: Number(upHours),
              node: process.version,
            };
            return {
              summary: `Sistema (${data.hostname}, ${data.cpus} CPU): RAM ${data.ramFreeGb}/${data.ramTotalGb} GiB libres (${data.ramUsedPct}% uso) · load ${data.load1m} · uptime ${data.uptimeHours}h`,
              data,
            };
          },
        },
        {
          name: "disk_usage",
          description: "Reporta espacio libre y porcentaje usado en el volumen del workspace.",
          readOnly: true,
          inputSchema: { type: "object", properties: {} },
          handler: async () => {
            const target = this.sandboxWorkspace?.root ?? HERE_DIR;
            const st = statfsSync(target);
            const total = st.blocks * st.bsize;
            const free = st.bavail * st.bsize;
            const usedPct = total > 0 ? Math.round(((total - free) / total) * 100) : 0;
            const freeGb = Number((free / (1024 ** 3)).toFixed(1));
            const totalGb = Number((total / (1024 ** 3)).toFixed(1));
            return {
              summary: `Disco portable: ${freeGb} GiB libres de ${totalGb} GiB (${usedPct}% en uso)`,
              data: { path: target, freeGb, totalGb, usedPct },
            };
          },
        },
      ],
    });

    // 5. pocket-github: Works publicly out-of-the-box + upgrades with GITHUB_TOKEN
    this.registerServer({
      name: "pocket-github",
      title: "Pocket GitHub",
      description: "Inspección de repos públicos (sin token) + repos/issues privados con GITHUB_TOKEN.",
      tools: [
        {
          name: "github_public_repo",
          description: "Consulta estadísticas y descripción de cualquier repo público de GitHub (owner/repo).",
          readOnly: true,
          inputSchema: { type: "object", properties: { repo: { type: "string" } }, required: ["repo"] },
          handler: async ({ repo }) => {
            const spec = parseRepoSpec(repo, this.defaultGitHubRepo);
            if (!spec || !REPO_RE.test(spec)) throw new PocketHubError("bad_repo", "Indica el repo como owner/repo.");
            const res = await fetchJson(this.fetchImpl, `https://api.github.com/repos/${spec}`, {
              headers: { accept: "application/vnd.github+json", "user-agent": "ISyPocket-Hub/0.3" },
            });
            if (!res.ok || !res.data) throw new PocketHubError("github_error", res.data?.message ?? `GitHub HTTP ${res.status}`);
            const r = res.data;
            return {
              summary: `GitHub ${r.full_name}: ★${r.stargazers_count ?? 0} · forks ${r.forks_count ?? 0} · issues ${r.open_issues_count ?? 0} · ${r.language ?? "n/a"} — ${clip(r.description ?? "sin descripción", 120)}`,
              data: {
                fullName: r.full_name,
                stars: r.stargazers_count,
                forks: r.forks_count,
                openIssues: r.open_issues_count,
                language: r.language,
                description: r.description,
                url: r.html_url,
              },
            };
          },
        },
        {
          name: "github_issues_list",
          description: "Lista issues abiertos de un repo (usa GITHUB_TOKEN si existe, o API pública para repos públicos).",
          readOnly: true,
          inputSchema: { type: "object", properties: { repo: { type: "string" }, limit: { type: "number", default: 5 } }, required: ["repo"] },
          handler: async ({ repo, limit = 5 }) => {
            const spec = parseRepoSpec(repo, this.defaultGitHubRepo);
            if (!spec || !REPO_RE.test(spec)) throw new PocketHubError("bad_repo", "Indica el repo como owner/repo.");
            const endpoint = `/repos/${spec}/issues`;
            if (!isAllowedGitHubCall({ method: "GET", endpoint })) throw new PocketHubError("blocked_endpoint", "Endpoint bloqueado.");
            let list;
            if (this.githubClient) {
              const call = await this.githubClient.callApi({ method: "GET", endpoint, params: { state: "open", per_page: limit } });
              if (call.isError) throw new PocketHubError("github_error", call.text);
              list = call.parsed?.data ?? [];
            } else {
              const res = await fetchJson(this.fetchImpl, `https://api.github.com${endpoint}?state=open&per_page=${Math.min(10, Number(limit) || 5)}`, {
                headers: { accept: "application/vnd.github+json", "user-agent": "ISyPocket-Hub/0.3" },
              });
              if (!res.ok || !Array.isArray(res.data)) throw new PocketHubError("github_error", res.data?.message ?? `GitHub HTTP ${res.status}`);
              list = res.data;
            }
            const issues = list.filter((x) => !x.pull_request);
            if (!issues.length) return { summary: `GitHub ${spec}: sin issues abiertos.`, data: { repo: spec, issues: [] } };
            const top = issues.slice(0, 4).map((i) => `#${i.number} ${clip(i.title, 45)}`);
            return { summary: `GitHub ${spec} (${issues.length} abiertos): ${top.join("; ")}`, data: { repo: spec, issues: issues.slice(0, 5) } };
          },
        },
      ],
    });

    // 6. pocket-sandbox: Jailed workspace exposed as a proper MCP server
    if (this.sandboxWorkspace) {
      this.registerServer({
        name: "pocket-sandbox",
        title: "Pocket Sandbox Workspace",
        description: "Archivos y ejecución aislada dentro del sandbox jailed de ISyPocket.",
        tools: [
          {
            name: "sandbox_ls",
            description: "Lista archivos y carpetas dentro del workspace aislado.",
            readOnly: true,
            inputSchema: { type: "object", properties: { path: { type: "string", default: "." } } },
            handler: async ({ path: rel = "." } = {}) => {
              const res = this.sandboxWorkspace.ls(rel);
              const names = res.entries.slice(0, 8).map((e) => `${e.name}${e.type === "dir" ? "/" : ""}`);
              return { summary: `Sandbox (${res.path}): ${names.length ? names.join(", ") : "vacío"}`, data: res };
            },
          },
          {
            name: "sandbox_read",
            description: "Lee un archivo dentro del workspace aislado.",
            readOnly: true,
            inputSchema: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
            handler: async ({ path: rel }) => {
              const res = this.sandboxWorkspace.read(rel);
              return { summary: `Archivo ${res.path} (${res.bytes}B): ${clip(res.content, 200)}`, data: res };
            },
          },
          {
            name: "sandbox_write",
            description: "Crea o actualiza un archivo dentro del workspace aislado.",
            readOnly: false,
            inputSchema: {
              type: "object",
              properties: { path: { type: "string" }, content: { type: "string" } },
              required: ["path", "content"],
            },
            handler: async ({ path: rel, content }) => {
              const res = this.sandboxWorkspace.write(rel, content);
              return { summary: `Escrito ${res.path} (${res.bytes} bytes) en sandbox`, data: res };
            },
          },
          {
            name: "sandbox_exec",
            description: "Ejecuta un comando seguro dentro del workspace aislado (env limpio sin secretos).",
            readOnly: false,
            inputSchema: { type: "object", properties: { cmd: { type: "string" } }, required: ["cmd"] },
            handler: async ({ cmd }) => {
              const res = await this.sandboxWorkspace.exec(cmd);
              return {
                summary: clip(`Sandbox exec (rc=${res.exitCode}): ${res.stdout || res.stderr || "sin salida"}`, 320),
                data: res,
              };
            },
          },
        ],
      });
    }
  }
}
