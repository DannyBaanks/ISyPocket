// ISyMCP Hub & portable GitHub connector: connects ISyPocket to a closed allowlist
// of MCP tools over isymcp-hub's Unix socket (plus optional direct GitHub REST API
// when a user brings their own GITHUB_TOKEN without isymcp-hub).
// Never exposes shell_exec, DELETE/PUT/PATCH, or arbitrary endpoints.
import net from "node:net";
import path from "node:path";
import { DeviceOfflineError } from "./device.mjs";
import { parseScheduleSpec } from "./heartbeat.mjs";
import { parseSubagentSpec } from "./subagents.mjs";
import { parseConsoleSpec } from "./consoles.mjs";

export function defaultMcpSocket(env = process.env) {
  if (env.POCKET_MCP_SOCKET) return env.POCKET_MCP_SOCKET;
  const uid = typeof process.getuid === "function" ? process.getuid() : 1000;
  const runtimeDir = env.XDG_RUNTIME_DIR || `/run/user/${uid}`;
  return path.join(runtimeDir, "isymcp", "hub.sock");
}

/** Closed allowlist: only these (server, tool) pairs may ever be called via ISyMCP Hub. */
export const MCP_ALLOWLIST = Object.freeze({
  recall_memory: Object.freeze({ server: "isymcp", tool: "memory_recall", readOnly: true }),
  list_projects: Object.freeze({ server: "isymcp", tool: "memory_projects", readOnly: true }),
  check_disk: Object.freeze({ server: "isymcp-disk", tool: "disk_report", readOnly: true }),
  create_note: Object.freeze({ server: "isymcp", tool: "memory_add", readOnly: false }),
  github_repos: Object.freeze({ server: "isymcp", tool: "github_api", readOnly: true }),
  github_issues: Object.freeze({ server: "isymcp", tool: "github_api", readOnly: true }),
  github_create_issue: Object.freeze({ server: "isymcp", tool: "github_api", readOnly: false }),
});

const REPO_RE = /^[A-Za-z0-9._-]{1,64}\/[A-Za-z0-9._-]{1,100}$/;

function isAllowedPair(server, tool) {
  return Object.values(MCP_ALLOWLIST).some((entry) => entry.server === server && entry.tool === tool);
}

function validRepo(str) {
  if (!REPO_RE.test(str)) return false;
  const [owner, repo] = str.split("/");
  return owner !== "." && owner !== ".." && repo !== "." && repo !== ".." && !str.includes("..");
}

/** Extra guard on github_api: only safe GET repos/issues and POST issues on a valid owner/repo. */
export function isAllowedGitHubCall({ method = "GET", endpoint = "" } = {}) {
  const m = String(method).toUpperCase();
  const ep = String(endpoint);
  if (ep.includes("..")) return false;
  if (m === "GET" && ep === "/user/repos") return true;
  const g = ep.match(/^\/repos\/([^/]+\/[^/]+)\/(issues|pulls)$/);
  if (m === "GET" && g && validRepo(g[1])) return true;
  const p = ep.match(/^\/repos\/([^/]+\/[^/]+)\/issues$/);
  if (m === "POST" && p && validRepo(p[1])) return true;
  return false;
}

export class McpError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/** Minimal zero-dependency MCP JSON-RPC client over isymcp-hub's Unix socket. */
export class IsyMcpHubClient {
  constructor({ socketPath = defaultMcpSocket(), timeoutMs = 15_000, connectImpl = net.createConnection, allowTuiBridge = false } = {}) {
    Object.assign(this, { socketPath, timeoutMs, connectImpl, allowTuiBridge });
  }

  /** Optional opt-in bridge for ISyMCP tui.* console actions ONLY (never shell_exec). */
  async callTuiAction({ action, arguments: actionArgs = {} }) {
    if (!this.allowTuiBridge) {
      throw new McpError("tui_bridge_disabled", "ISyMCP TUI bridge is disabled (set POCKET_ISYMCP_CONSOLES=1)");
    }
    if (!["tui.spawn", "tui.capture", "tui.send"].includes(action)) {
      throw new McpError("tool_not_allowed", `Action ${action} is not allowed on TUI bridge`);
    }
    return this.#rawCall({ server: "isymcp", tool: "isymcp", args: { action, arguments: actionArgs } });
  }

  async callTool({ server, tool, args = {} }) {
    if (!isAllowedPair(server, tool)) {
      throw new McpError("tool_not_allowed", `MCP tool ${server}/${tool} is not on the ISyPocket allowlist`);
    }
    if (tool === "github_api" && !isAllowedGitHubCall(args)) {
      throw new McpError("github_endpoint_not_allowed", `GitHub call ${args?.method ?? "GET"} ${args?.endpoint ?? ""} is not allowed`);
    }
    return this.#rawCall({ server, tool, args });
  }

  #rawCall({ server, tool, args = {} }) {
    return new Promise((resolve, reject) => {
      let settled = false;
      let buf = "";
      let step = 0;
      const sock = this.connectImpl(this.socketPath);
      const finish = (err, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try { sock.destroy(); } catch {}
        if (err) reject(err); else resolve(value);
      };
      const timer = setTimeout(() => finish(new McpError("timeout", "ISyMCP Hub timed out")), this.timeoutMs);
      if (typeof timer.unref === "function") timer.unref();

      sock.on("connect", () => {
        sock.write(JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "isypocket", version: "0.2.0" } },
        }) + "\n");
      });

      sock.on("data", (chunk) => {
        buf += chunk.toString("utf8");
        for (let nl; (nl = buf.indexOf("\n")) >= 0;) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          let msg;
          try { msg = JSON.parse(line); } catch { continue; }
          if (msg.id === 1 && step === 0) {
            if (msg.error) return finish(new McpError("init_failed", msg.error.message ?? "MCP init error"));
            step = 1;
            sock.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
            sock.write(JSON.stringify({
              jsonrpc: "2.0",
              id: 2,
              method: "tools/call",
              params: { name: "hub_execute", arguments: { server, tool, arguments: args } },
            }) + "\n");
          } else if (msg.id === 2) {
            if (msg.error) return finish(new McpError("rpc_error", msg.error.message ?? "MCP call error"));
            const text = (msg.result?.content ?? []).filter((c) => c?.type === "text").map((c) => c.text).join("\n");
            let parsed = null;
            try { parsed = JSON.parse(text); } catch {}
            return finish(null, { isError: Boolean(msg.result?.isError), text, parsed });
          }
        }
      });

      sock.on("error", (err) => {
        if (err?.code === "ENOENT" || err?.code === "ECONNREFUSED" || err?.code === "EACCES") {
          return finish(new DeviceOfflineError("ISyMCP Hub offline"));
        }
        return finish(new McpError("socket_error", err?.message ?? "Socket error"));
      });
      sock.on("close", () => {
        if (!settled) finish(new McpError("closed", "ISyMCP Hub closed connection early"));
      });
    });
  }
}

/** Portable direct GitHub REST connector for users who bring their own GITHUB_TOKEN (no isymcp-hub needed). */
export class GitHubRestClient {
  constructor({ token, baseUrl = "https://api.github.com", fetchImpl = fetch, timeoutMs = 10_000 } = {}) {
    if (!token) throw new McpError("no_github_token", "GITHUB_TOKEN is required");
    Object.assign(this, { token, baseUrl, fetchImpl, timeoutMs });
  }

  async callApi({ method = "GET", endpoint, params = null, body = null }) {
    if (!isAllowedGitHubCall({ method, endpoint })) {
      throw new McpError("github_endpoint_not_allowed", `GitHub call ${method} ${endpoint} is not allowed`);
    }
    const url = new URL(`${this.baseUrl}${endpoint}`);
    if (params && typeof params === "object") {
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
      }
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    if (typeof timer.unref === "function") timer.unref();
    try {
      const res = await this.fetchImpl(url.toString(), {
        method,
        signal: controller.signal,
        headers: {
          accept: "application/vnd.github+json",
          authorization: `Bearer ${this.token}`,
          "user-agent": "ISyPocket/0.2",
          ...(body ? { "content-type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        return { isError: true, text: data?.message ?? `GitHub HTTP ${res.status}`, parsed: { ok: false, status: res.status, error: data?.message ?? `HTTP ${res.status}` } };
      }
      return { isError: false, text: JSON.stringify(data), parsed: { ok: true, status: res.status, data } };
    } finally {
      clearTimeout(timer);
    }
  }
}

function clip(text, max = 380) {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  return clean.length > max ? clean.slice(0, max - 1) + "…" : clean;
}

export function parseRepoSpec(detail, defaultRepo = "") {
  const m = String(detail ?? "").match(/\b([A-Za-z0-9._-]{1,64}\/[A-Za-z0-9._-]{1,100})\b/);
  if (m && validRepo(m[1])) return m[1];
  if (defaultRepo && validRepo(defaultRepo.trim())) return defaultRepo.trim();
  return null;
}

export function parseIssueSpec(detail, defaultRepo = "") {
  const text = String(detail ?? "").trim();
  const repo = parseRepoSpec(text, defaultRepo);
  let title = text;
  if (repo) title = title.replace(repo, "").replace(/^[\s:–—-]+/, "").trim();
  title = title.replace(/^["“]|["”]$/g, "").trim();
  return { repo, title: title || "Nuevo issue desde ISyPocket" };
}

export function formatRecallSummary(parsed, rawText, query) {
  if (parsed && typeof parsed === "object") {
    const hits = [];
    for (const space of Object.values(parsed.spaces ?? {})) {
      const list = Array.isArray(space?.items)
        ? space.items
        : Array.isArray(space?.hits)
          ? space.hits
          : Array.isArray(space?.results)
            ? space.results
            : [];
      for (const item of list) {
        const label = item.slug || item.name || item.title || item.id;
        const desc = item.summary || item.desc || item.description || item.snippet || item.text || "";
        if (label) hits.push(desc ? `${label} (${clip(desc, 70)})` : label);
      }
    }
    if (!hits.length && Array.isArray(parsed.hits)) {
      for (const item of parsed.hits) {
        const label = item.slug || item.name || item.text;
        if (label) hits.push(clip(label, 80));
      }
    }
    if (hits.length) return clip(`Memoria "${query}": ${hits.slice(0, 3).join("; ")}`);
    return clip(`Sin coincidencias en memoria para "${query}"`);
  }
  return clip(rawText || `Consulta de memoria "${query}" completada`);
}

export function formatProjectsSummary(parsed, rawText) {
  const projects = parsed?.spaces?.shared?.projects;
  if (Array.isArray(projects)) {
    const open = projects
      .filter((p) => (p.todo ?? 0) > 0 || (p.fail ?? 0) > 0)
      .sort((a, b) => (b.todo + b.fail) - (a.todo + a.fail));
    const top = (open.length ? open : projects).slice(0, 4).map((p) => {
      const counts = [];
      if (p.todo) counts.push(`${p.todo} todo`);
      if (p.fail) counts.push(`${p.fail} fail`);
      return counts.length ? `${p.project} (${counts.join(", ")})` : `${p.project} (${p.memories ?? 0})`;
    });
    return clip(`${projects.length} proyectos en ISyMem. Top activos: ${top.join(", ")}`);
  }
  return clip(rawText || "Lista de proyectos consultada");
}

export function formatDiskSummary(parsed, rawText) {
  if (parsed && typeof parsed === "object") {
    const fs = parsed.filesystem ?? parsed.fs ?? parsed.volume ?? parsed.summary ?? {};
    const free = fs.free_human
      ?? fs.available_human
      ?? (typeof fs.free_bytes === "number" ? `${(fs.free_bytes / (1024 ** 3)).toFixed(1)} GiB` : null)
      ?? (typeof fs.free_gb === "number" ? `${fs.free_gb.toFixed(1)} GB` : null);
    const usedPct = fs.used_percent ?? fs.percent_used;
    const entries = parsed.entries ?? parsed.top ?? parsed.directories ?? [];
    const topDirs = Array.isArray(entries)
      ? entries.slice(0, 3).map((e) => `${path.basename(e.path ?? e.name ?? "?")} (${e.human ?? e.size_human ?? (typeof e.bytes === "number" ? `${(e.bytes / (1024 ** 3)).toFixed(1)} GiB` : "?")})`)
      : [];
    const parts = [];
    if (free) parts.push(`Libre: ${free}`);
    if (usedPct !== undefined) parts.push(`Uso: ${usedPct}%`);
    if (topDirs.length) parts.push(`Mayores: ${topDirs.join(", ")}`);
    if (parts.length) return clip(`Disco — ${parts.join(" · ")}`);
  }
  return clip(rawText || "Reporte de disco consultado");
}

export function formatGitHubReposSummary(parsed, rawText) {
  const list = Array.isArray(parsed?.data) ? parsed.data : Array.isArray(parsed) ? parsed : null;
  if (list) {
    if (!list.length) return "GitHub: no encontré repositorios en esta cuenta";
    const names = list.slice(0, 5).map((r) => `${r.full_name ?? r.name}${r.private ? " (priv)" : ""}`);
    return clip(`GitHub repos recientes: ${names.join(", ")}`);
  }
  return clip(rawText || "Repositorios de GitHub consultados");
}

export function formatGitHubIssuesSummary(parsed, rawText, repo) {
  const list = Array.isArray(parsed?.data) ? parsed.data : Array.isArray(parsed) ? parsed : null;
  if (list) {
    const onlyIssues = list.filter((x) => !x.pull_request);
    if (!onlyIssues.length) return clip(`GitHub ${repo}: sin issues abiertos`);
    const top = onlyIssues.slice(0, 4).map((i) => `#${i.number} ${clip(i.title, 45)}`);
    return clip(`GitHub ${repo} (${onlyIssues.length} abiertos): ${top.join("; ")}`);
  }
  return clip(rawText || `Issues de ${repo} consultados`);
}

export function formatGitHubIssueCreated(parsed, repo, fallbackTitle) {
  const issue = parsed?.data ?? parsed;
  const num = issue?.number ? `#${issue.number}` : "";
  const title = issue?.title ?? fallbackTitle;
  return clip(`Issue ${num} creado en ${repo}: "${title}"`);
}

function parseFxSpec(detail) {
  const s = String(detail ?? "").toUpperCase();
  const amount = Number(s.match(/\b(\d+(?:\.\d+)?)\b/)?.[1] ?? 1);
  const aliases = [
    [/\b(USD|D[OÓ]LAR(?:ES)?)\b/, "USD"],
    [/\b(MXN|PESO(?:S)?)\b/, "MXN"],
    [/\b(EUR|EURO(?:S)?)\b/, "EUR"],
    [/\b(GBP|LIBRA(?:S)?)\b/, "GBP"],
    [/\b(JPY|YEN(?:ES)?)\b/, "JPY"],
    [/\b(CAD)\b/, "CAD"],
  ];
  const found = [];
  for (const [re, code] of aliases) {
    const m = s.match(re);
    if (m) found.push({ idx: m.index ?? 0, code });
  }
  found.sort((a, b) => a.idx - b.idx);
  const codes = [...new Set(found.map((x) => x.code))];
  const from = codes[0] ?? "USD";
  const to = codes[1] ?? (from === "MXN" ? "USD" : "MXN");
  return { from, to, amount: Number.isFinite(amount) && amount > 0 ? amount : 1 };
}

function parseReminderSpec(detail) {
  const text = String(detail ?? "").trim();
  const m = text.match(/^(.*?)\s+(?:para|el|a\s+las|mañana|hoy|en\s+\d+)\s+(.+)$/i);
  if (m && m[1].trim()) return { title: m[1].trim(), when: m[0].slice(m[1].length).trim() };
  const paren = text.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  if (paren && paren[1].trim()) return { title: paren[1].trim(), when: paren[2].trim() };
  return { title: text || "Recordatorio ISyPocket", when: "pronto" };
}

/**
 * Device/executor adapter backed by PocketMCP Hub (portable mini-hub),
 * optional ISyMCP Hub, portable GitHub REST API, and Sandbox Agent,
 * with optional fallback for simulated/iPhone actions.
 */
export class McpDevice {
  constructor({ id = "pocket-hub", owner = "owner", pocketHub = null, client = null, githubClient = null, defaultGitHubRepo = "", sandboxAgent = null, fallback = null, online = true } = {}) {
    Object.assign(this, { id, owner, pocketHub, client, githubClient, defaultGitHubRepo, sandboxAgent, fallback, online, executed: [] });
    this.kind = "mcp";
    this.name = pocketHub && client
      ? "PocketMCP + ISyMCP"
      : pocketHub
        ? "PocketMCP Hub"
        : client
          ? "ISyMCP Hub"
          : sandboxAgent
            ? "ISyPocket Sandbox"
            : "Conectores ISyPocket";
    this.model = pocketHub && sandboxAgent
      ? "PocketMCP Hub + Sandbox"
      : pocketHub
        ? "PocketMCP Hub"
        : client && sandboxAgent
          ? "ISyMCP + Sandbox"
          : client
            ? "ISyMCP Allowlist"
            : sandboxAgent
              ? "Sandbox Agent"
              : "GitHub REST";
    this.counter = 7100;
  }

  async #runPocketHub(task, { server, tool, args = {}, allowMutating = false }) {
    if (!this.pocketHub) return null;
    try {
      const res = await this.pocketHub.execute({ server, tool, args, allowMutating });
      this.executed.push(task.id);
      return {
        ok: true,
        evidence: {
          summary: res.summary,
          receiptCode: res.receiptCode,
          recordedAt: res.recordedAt,
          simulated: false,
          mcpServer: res.server,
          mcpTool: res.tool,
        },
      };
    } catch (err) {
      return { ok: false, reason: clip(err?.message ?? "Error en PocketMCP Hub.", 160) };
    }
  }

  async #callGitHub(args) {
    if (this.client) return { res: await this.client.callTool({ server: "isymcp", tool: "github_api", args }), server: "isymcp", tool: "github_api", prefix: "MCP" };
    if (this.githubClient) return { res: await this.githubClient.callApi(args), server: "github-rest", tool: "github_api", prefix: "GH" };
    return null;
  }

  async execute(task) {
    if (!this.online) throw new DeviceOfflineError("Conectores desconectados");
    const kind = task?.action?.kind;
    const detail = String(task?.action?.detail ?? "").trim();

    // Autonomous coding/workspace + PocketMCP Hub agent inside isolated SandboxWorkspace
    if (kind === "agent_task") {
      if (!this.sandboxAgent) {
        return { ok: false, reason: "El agente de sandbox no está habilitado." };
      }
      const res = await this.sandboxAgent.run(task?.request || detail);
      if (res?.ok) this.executed.push(task.id);
      return res;
    }

    // PocketMCP Hub direct actions (100% portable, zero ISyMCP dependency)
    if (this.pocketHub) {
      if (kind === "hub_discover") {
        const query = detail && detail.toLowerCase() !== "all" ? detail : "";
        const disc = this.pocketHub.discover({ query });
        this.executed.push(task.id);
        this.pocketHub.counter += 1;
        const receiptCode = `HUB-${this.pocketHub.counter}`;
        const list = disc.servers.map((s) => `${s.server} (${s.tools.length})`).join(", ");
        return {
          ok: true,
          evidence: {
            summary: clip(`PocketMCP Hub: ${disc.serverCount} servidores, ${disc.toolCount} tools — ${list || "sin coincidencias"}`, 360),
            receiptCode,
            recordedAt: new Date().toISOString(),
            simulated: false,
            mcpServer: "pocket-hub",
            mcpTool: "hub_discover",
          },
        };
      }
      if (kind === "weather") {
        return this.#runPocketHub(task, { server: "pocket-web", tool: "weather_now", args: { location: detail || "Ciudad de México" } });
      }
      if (kind === "web_fetch") {
        return this.#runPocketHub(task, { server: "pocket-web", tool: "web_fetch", args: { url: detail } });
      }
      if (kind === "fx_rate") {
        return this.#runPocketHub(task, { server: "pocket-web", tool: "fx_rate", args: parseFxSpec(detail) });
      }
      if (kind === "system_health") {
        return this.#runPocketHub(task, { server: "pocket-system", tool: "system_health", args: {} });
      }
      if (kind === "reminder_add") {
        return this.#runPocketHub(task, { server: "pocket-reminders", tool: "reminder_add", args: parseReminderSpec(detail), allowMutating: true });
      }
      if (kind === "reminder_list") {
        return this.#runPocketHub(task, { server: "pocket-reminders", tool: "reminder_list", args: {} });
      }
      if (kind === "github_public_repo") {
        return this.#runPocketHub(task, { server: "pocket-github", tool: "github_public_repo", args: { repo: detail } });
      }
      if (kind === "heartbeat_schedule") {
        const spec = parseScheduleSpec(task?.request || detail);
        return this.#runPocketHub(task, {
          server: "pocket-scheduler",
          tool: "heartbeat_schedule",
          args: { ...spec, chatId: task?.chatId ?? null, ownerId: task?.ownerId ?? "demo-user" },
          allowMutating: true,
        });
      }
      if (kind === "heartbeat_list") {
        return this.#runPocketHub(task, { server: "pocket-scheduler", tool: "heartbeat_list", args: {} });
      }
      if (kind === "heartbeat_cancel") {
        return this.#runPocketHub(task, { server: "pocket-scheduler", tool: "heartbeat_cancel", args: { id: detail }, allowMutating: true });
      }
      if (kind === "subagent_spawn") {
        const spec = parseSubagentSpec(task?.request || detail);
        return this.#runPocketHub(task, {
          server: "pocket-agents",
          tool: "subagent_spawn",
          args: { ...spec, chatId: task?.chatId ?? null, ownerId: task?.ownerId ?? "demo-user", parentTaskId: task?.id ?? null },
          allowMutating: true,
        });
      }
      if (kind === "subagent_list") {
        return this.#runPocketHub(task, { server: "pocket-agents", tool: "subagent_list", args: {} });
      }
      if (kind === "console_spawn") {
        const spec = parseConsoleSpec(task?.request || detail);
        return this.#runPocketHub(task, { server: "pocket-consoles", tool: "console_spawn", args: spec, allowMutating: true });
      }
      if (kind === "console_list") {
        return this.#runPocketHub(task, { server: "pocket-consoles", tool: "console_list", args: {} });
      }
      if (kind === "console_capture") {
        const id = detail.match(/CON-\d+/i)?.[0]?.toUpperCase() ?? detail;
        return this.#runPocketHub(task, { server: "pocket-consoles", tool: "console_capture", args: { id, lines: 40 } });
      }
      if (kind === "console_send") {
        const m = detail.match(/^(CON-\d+)\s*[:\-]?\s*(.+)$/i);
        if (!m) return { ok: false, reason: "Indica la consola y el texto, ej: CON-1: hola" };
        return this.#runPocketHub(task, {
          server: "pocket-consoles",
          tool: "console_send",
          args: { id: m[1].toUpperCase(), text: m[2].trim(), submit: true },
          allowMutating: true,
        });
      }
    }

    // GitHub actions (work via ISyMCP Hub, direct GITHUB_TOKEN, or PocketMCP Hub public fallback)
    if (kind === "github_repos" || kind === "github_issues" || kind === "github_create_issue") {
      let args;
      let repo = null;
      let issueTitle = null;
      if (kind === "github_repos") {
        args = { method: "GET", endpoint: "/user/repos", params: { sort: "updated", per_page: 5 } };
      } else if (kind === "github_issues") {
        repo = parseRepoSpec(detail, this.defaultGitHubRepo);
        if (!repo) return { ok: false, reason: "Especifica el repo como owner/repo o configura POCKET_GITHUB_REPO en .linq.env." };
        args = { method: "GET", endpoint: `/repos/${repo}/issues`, params: { state: "open", per_page: 5 } };
      } else if (kind === "github_create_issue") {
        const spec = parseIssueSpec(detail, this.defaultGitHubRepo);
        repo = spec.repo;
        issueTitle = spec.title;
        if (!repo) return { ok: false, reason: "Especifica el repo como owner/repo o configura POCKET_GITHUB_REPO en .linq.env." };
        args = { method: "POST", endpoint: `/repos/${repo}/issues`, body: { title: issueTitle, body: "Creado desde ISyPocket con aprobación humana." } };
      }

      const call = await this.#callGitHub(args);
      if (!call) {
        if (kind === "github_issues" && this.pocketHub) {
          return this.#runPocketHub(task, { server: "pocket-github", tool: "github_issues_list", args: { repo } });
        }
        if (this.fallback) return this.fallback.execute(task);
        return { ok: false, reason: "GitHub no está configurado (agrega GITHUB_TOKEN en .linq.env o usa un repo público owner/repo)." };
      }
      const { res, server, tool, prefix } = call;
      if (res.isError || res.parsed?.ok === false) {
        return { ok: false, reason: clip(res.parsed?.error ?? res.text ?? "GitHub devolvió un error.", 160) };
      }
      this.executed.push(task.id);
      this.counter += 1;
      const summary = kind === "github_repos"
        ? formatGitHubReposSummary(res.parsed, res.text)
        : kind === "github_issues"
          ? formatGitHubIssuesSummary(res.parsed, res.text, repo)
          : formatGitHubIssueCreated(res.parsed, repo, issueTitle);
      return {
        ok: true,
        evidence: {
          summary,
          receiptCode: `${prefix}-${this.counter}`,
          recordedAt: new Date().toISOString(),
          simulated: false,
          mcpServer: server,
          mcpTool: tool,
        },
      };
    }

    // ISyMCP Hub local tools (optional) — with portable PocketMCP Hub equivalents when ISyMCP is not attached
    const spec = MCP_ALLOWLIST[kind];
    if (!spec || !this.client) {
      if (this.pocketHub) {
        if (kind === "create_note") {
          const cleanText = detail.replace(/^Nota\s+/i, "").replace(/^["“]|["”]$/g, "").trim() || detail || "Nota ISyPocket";
          return this.#runPocketHub(task, { server: "pocket-notes", tool: "notes_add", args: { text: cleanText, kind: "note" }, allowMutating: true });
        }
        if (kind === "recall_memory") {
          return this.#runPocketHub(task, { server: "pocket-notes", tool: "notes_search", args: { query: detail || "isypocket" } });
        }
        if (kind === "list_projects") {
          return this.#runPocketHub(task, { server: "pocket-notes", tool: "notes_list", args: { status: "open" } });
        }
        if (kind === "check_disk") {
          return this.#runPocketHub(task, { server: "pocket-system", tool: "disk_usage", args: {} });
        }
      }
      if (this.fallback) return this.fallback.execute(task);
      return { ok: false, reason: "Acción no disponible en los conectores activos." };
    }

    let args;
    if (kind === "recall_memory") {
      args = { query: detail || "isypocket", limit: 4, space: "all", literal_fallback: true };
    } else if (kind === "list_projects") {
      args = { space: "shared" };
    } else if (kind === "check_disk") {
      args = { path: "~/Development/ISyCo Git", depth: 1, top: 4, min_size_mb: 50, largest_files: 0, timeout_ms: 10_000 };
    } else if (kind === "create_note") {
      args = {
        space: "agent",
        agent: "isypocket",
        destination: "private",
        project: "isypocket",
        kind: "idea",
        text: detail || "Nota ISyPocket",
      };
    }

    const res = await this.client.callTool({ server: spec.server, tool: spec.tool, args });
    if (res.isError || res.parsed?.ok === false) {
      return { ok: false, reason: clip(res.parsed?.error ?? res.text ?? "ISyMCP devolvió un error.", 160) };
    }

    this.executed.push(task.id);
    this.counter += 1;

    let summary;
    if (kind === "recall_memory") summary = formatRecallSummary(res.parsed, res.text, detail);
    else if (kind === "list_projects") summary = formatProjectsSummary(res.parsed, res.text);
    else if (kind === "check_disk") summary = formatDiskSummary(res.parsed, res.text);
    else if (kind === "create_note") summary = clip(`${detail} guardada en ISyMem (privado isypocket)`);
    else summary = clip(res.text || "Acción MCP completada");

    return {
      ok: true,
      evidence: {
        summary,
        receiptCode: `MCP-${this.counter}`,
        recordedAt: new Date().toISOString(),
        simulated: false,
        mcpServer: spec.server,
        mcpTool: spec.tool,
      },
    };
  }
}
