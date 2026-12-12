// ISyMCP Hub executor: connects ISyPocket to a closed allowlist of MCP tools over the
// local isymcp-hub Unix socket. Never exposes shell_exec or arbitrary tool calls.
// Every action maps to one pre-approved (server, tool) pair and returns a compact,
// non-sensitive receipt summary suitable for iMessage.
import net from "node:net";
import path from "node:path";
import { DeviceOfflineError } from "./device.mjs";

export function defaultMcpSocket(env = process.env) {
  if (env.POCKET_MCP_SOCKET) return env.POCKET_MCP_SOCKET;
  const uid = typeof process.getuid === "function" ? process.getuid() : 1000;
  const runtimeDir = env.XDG_RUNTIME_DIR || `/run/user/${uid}`;
  return path.join(runtimeDir, "isymcp", "hub.sock");
}

/** Closed allowlist: only these (server, tool) pairs may ever be called by ISyPocket. */
export const MCP_ALLOWLIST = Object.freeze({
  recall_memory: Object.freeze({ server: "isymcp", tool: "memory_recall", readOnly: true }),
  list_projects: Object.freeze({ server: "isymcp", tool: "memory_projects", readOnly: true }),
  check_disk: Object.freeze({ server: "isymcp-disk", tool: "disk_report", readOnly: true }),
  create_note: Object.freeze({ server: "isymcp", tool: "memory_add", readOnly: false }),
});

function isAllowedPair(server, tool) {
  return Object.values(MCP_ALLOWLIST).some((entry) => entry.server === server && entry.tool === tool);
}

export class McpError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/** Minimal zero-dependency MCP JSON-RPC client over isymcp-hub's Unix socket. */
export class IsyMcpHubClient {
  constructor({ socketPath = defaultMcpSocket(), timeoutMs = 12_000, connectImpl = net.createConnection } = {}) {
    Object.assign(this, { socketPath, timeoutMs, connectImpl });
  }

  async callTool({ server, tool, args = {} }) {
    if (!isAllowedPair(server, tool)) {
      throw new McpError("tool_not_allowed", `MCP tool ${server}/${tool} is not on the ISyPocket allowlist`);
    }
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
          params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "isypocket", version: "0.1.0" } },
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

function clip(text, max = 380) {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  return clean.length > max ? clean.slice(0, max - 1) + "…" : clean;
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

/**
 * Device/executor adapter backed by ISyMCP Hub (with optional fallback for local/simulated actions).
 */
export class McpDevice {
  constructor({ id = "isymcp-hub", owner = "owner", client = new IsyMcpHubClient(), fallback = null, online = true } = {}) {
    Object.assign(this, { id, owner, client, fallback, online, executed: [] });
    this.kind = "mcp";
    this.name = "ISyMCP Hub";
    this.model = "MCP Allowlist";
    this.counter = 7100;
  }

  async execute(task) {
    if (!this.online) throw new DeviceOfflineError("ISyMCP Hub offline");
    const kind = task?.action?.kind;
    const detail = String(task?.action?.detail ?? "").trim();
    const spec = MCP_ALLOWLIST[kind];

    if (!spec) {
      if (this.fallback) return this.fallback.execute(task);
      return { ok: false, reason: "Acción no soportada por ISyMCP Hub." };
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
