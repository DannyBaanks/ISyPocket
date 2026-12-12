// SubagentManager: async background worker pool for ISyPocket.
// Spawns role-specialized autonomous sub-agents (coder, researcher, reviewer, monitor)
// over SandboxWorkspace + PocketMCP Hub, tracks live status, and pushes proactive
// completion notices (e.g. Linq iMessage) with verifiable SUB-* receipts.
import { AutonomousSandboxAgent } from "./agent.mjs";

function clip(text, max = 340) {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  return clean.length > max ? clean.slice(0, max - 1) + "…" : clean;
}

export const SUBAGENT_ROLES = Object.freeze({
  coder: "You are a focused CODER sub-agent. Build, test, and verify code inside the sandbox workspace.",
  researcher: "You are a focused RESEARCHER sub-agent. Use PocketMCP Hub (web, github, notes) to gather verified facts concisely.",
  reviewer: "You are a focused REVIEWER sub-agent. Inspect workspace files/code and report concrete bugs, risks, and improvements.",
  monitor: "You are a focused MONITOR sub-agent. Check system health, disk, reminders, and hub state and report actionable status.",
});

export class SubagentError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const CLI_AGENT_RE = /\b(codex|claude(?:\s*code)?|agy|antigravity|opencode|openisy|gemini)\b/i;

export function parseSubagentSpec(raw) {
  const text = String(raw ?? "").trim();
  const lower = text.toLowerCase();
  let role = "coder";
  if (/(investiga|research|busca|analiza\s+web|github|repo)/.test(lower)) role = "researcher";
  else if (/(revisa|audita|review|critica|checa\s+c[oó]digo)/.test(lower)) role = "reviewer";
  else if (/(monitorea|monitor|salud|vigila|sistema|disco)/.test(lower)) role = "monitor";

  const explicit = lower.match(/\b(coder|researcher|reviewer|monitor)\b/);
  if (explicit) role = explicit[1];

  // Detect if user explicitly asked for a local CLI sub-agent (codex/claude/agy/opencode/gemini),
  // excluding repo references like "openai/codex"
  const withoutRepos = text.replace(/\b[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+\b/g, "");
  const cliMatch = withoutRepos.match(CLI_AGENT_RE);
  let cliAgent = null;
  if (cliMatch) {
    const m = cliMatch[1].toLowerCase();
    if (m.startsWith("claude")) cliAgent = "claude";
    else if (m === "antigravity" || m === "agy") cliAgent = "agy";
    else if (m === "openisy" || m === "opencode") cliAgent = "opencode";
    else cliAgent = m;
  }

  const goal = text
    .replace(/^(?:ejecuta|lanza|crea|despacha|inicia|corre|spawn)\s+(?:un\s+)?sub[- ]?agente\s*(?:de\s+|con\s+|como\s+|rol\s+)?(?:coder|researcher|reviewer|monitor|codex|claude(?:\s*code)?|agy|antigravity|opencode|gemini)?\s*(?:para\s+que|para|que|:)?\s*/i, "")
    .replace(/\s*(?:y\s+)?av[ií]same\s+cuando\s+termine[.!]?$/i, "")
    .trim() || text;

  return { role, cliAgent, goal: clip(goal, 320) };
}

export class SubagentManager {
  constructor({
    workspace = null,
    pocketHub = null,
    consoles = null,
    agentOptions = {},
    createAgent = null, // optional factory ({ role, workspace, hub }) => AutonomousSandboxAgent
    onComplete = null,  // async (record, text) => void
    maxConcurrent = 4,
    now = () => Date.now(),
  } = {}) {
    Object.assign(this, { workspace, pocketHub, consoles, agentOptions, createAgent, onComplete, maxConcurrent, now });
    this.agents = new Map();
    this.promises = new Map();
    this.seq = 0;
    this.receiptCounter = 9500;
  }

  #activeCount() {
    let n = 0;
    for (const a of this.agents.values()) if (a.status === "running") n += 1;
    return n;
  }

  /** Launch a sub-agent asynchronously. Uses real CLI + bidirectional Heartbeat watch when cliAgent is requested. */
  async spawn({ role = "coder", cliAgent = null, goal, chatId = null, ownerId = "demo-user", parentTaskId = null }) {
    const cleanRole = SUBAGENT_ROLES[role] ? role : "coder";
    const cleanGoal = clip(goal, 400);
    if (!cleanGoal) throw new SubagentError("empty_goal", "Falta el objetivo del sub-agente.");
    if (this.#activeCount() >= this.maxConcurrent) {
      throw new SubagentError("too_many_subagents", `Ya hay ${this.maxConcurrent} sub-agentes corriendo en paralelo.`);
    }

    this.seq += 1;
    const id = `SUB-${this.seq}`;
    const startedAt = this.now();
    const record = {
      id,
      role: cliAgent ? cliAgent : cleanRole,
      cliAgent: cliAgent || null,
      consoleId: null,
      watchId: null,
      goal: cleanGoal,
      ownerId,
      chatId,
      parentTaskId,
      status: "running", // running | completed | failed | cancelled
      startedAt,
      finishedAt: null,
      durationMs: null,
      summary: null,
      receiptCode: null,
      toolsUsed: [],
      steps: 0,
      error: null,
    };
    this.agents.set(id, record);

    // Real CLI sub-agent (codex / claude / agy / opencode) backed by ConsoleOrchestrator + Bidirectional Heartbeat Watch!
    if (cliAgent && this.consoles) {
      let resolveDone;
      const donePromise = new Promise((r) => { resolveDone = r; });
      this.promises.set(id, donePromise);
      try {
        const con = await this.consoles.spawnTask({
          agent: cliAgent,
          prompt: cleanGoal,
          chatId,
          ownerId,
          subagentId: id,
          onComplete: async (_conRec, res) => {
            if (record.status === "cancelled") return resolveDone(record);
            const finishedAt = this.now();
            record.finishedAt = finishedAt;
            record.durationMs = Math.max(0, finishedAt - startedAt);
            record.status = res.ok ? "completed" : "failed";
            record.summary = clip(res.summary, 340);
            record.receiptCode = res.receiptCode;
            record.toolsUsed = [cliAgent, res.wokeBy || "heartbeat"];
            record.steps = 1;
            if (!res.ok) record.error = record.summary;
            resolveDone(record);
          },
        });
        record.consoleId = con.id;
        record.watchId = con.watchId;
        return this.view(record);
      } catch (err) {
        record.status = "failed";
        record.finishedAt = this.now();
        record.durationMs = Math.max(0, record.finishedAt - startedAt);
        record.error = clip(err?.message ?? "No se pudo lanzar el CLI.", 200);
        resolveDone(record);
        throw err;
      }
    }

    const runner = this.createAgent
      ? this.createAgent({ role: cleanRole, workspace: this.workspace, hub: this.pocketHub })
      : new AutonomousSandboxAgent({
          workspace: this.workspace ?? undefined,
          hub: this.pocketHub,
          ...this.agentOptions,
        });

    const framedGoal = `[Sub-agent ${id} | role=${cleanRole}] ${SUBAGENT_ROLES[cleanRole]}\nTask: ${cleanGoal}`;

    const p = Promise.resolve()
      .then(() => runner.run(framedGoal))
      .then(async (res) => {
        if (record.status === "cancelled") return record;
        const finishedAt = this.now();
        record.finishedAt = finishedAt;
        record.durationMs = Math.max(0, finishedAt - startedAt);
        if (res?.ok) {
          this.receiptCounter += 1;
          record.status = "completed";
          record.summary = clip(res.evidence?.summary ?? "Sub-agente completado.", 340);
          record.receiptCode = `SUB-${this.receiptCounter}`;
          record.toolsUsed = res.evidence?.toolsUsed ?? [];
          record.steps = res.evidence?.sandboxSteps ?? 0;
          if (this.onComplete) {
            const msg = `[Sub-agente ${id} (${cleanRole})] Listo: ${record.summary}. Recibo ${record.receiptCode}.`;
            try { await this.onComplete(record, msg); } catch {}
          }
        } else {
          record.status = "failed";
          record.error = clip(res?.reason ?? "El sub-agente falló.", 200);
          if (this.onComplete) {
            const msg = `[Sub-agente ${id} (${cleanRole})] Falló: ${record.error}.`;
            try { await this.onComplete(record, msg); } catch {}
          }
        }
        return record;
      })
      .catch(async (err) => {
        if (record.status === "cancelled") return record;
        record.finishedAt = this.now();
        record.durationMs = Math.max(0, record.finishedAt - startedAt);
        record.status = "failed";
        record.error = clip(err?.message ?? "Error interno del sub-agente.", 200);
        if (this.onComplete) {
          try { await this.onComplete(record, `[Sub-agente ${id}] Error: ${record.error}.`); } catch {}
        }
        return record;
      });

    this.promises.set(id, p);
    return this.view(record);
  }

  /** Wait for a specific sub-agent to finish (handy for tests & sync callers). */
  async waitFor(id) {
    const p = this.promises.get(String(id).toUpperCase());
    if (!p) throw new SubagentError("not_found", `No encontré el sub-agente ${id}.`);
    await p;
    return this.get(id);
  }

  cancel(id) {
    const record = this.agents.get(String(id ?? "").trim().toUpperCase());
    if (!record) throw new SubagentError("not_found", `No encontré el sub-agente ${id}.`);
    if (record.status === "running") {
      record.status = "cancelled";
      record.finishedAt = this.now();
      record.durationMs = Math.max(0, record.finishedAt - record.startedAt);
    }
    return this.view(record);
  }

  get(id) {
    const record = this.agents.get(String(id ?? "").trim().toUpperCase());
    if (!record) throw new SubagentError("not_found", `No encontré el sub-agente ${id}.`);
    return this.view(record);
  }

  list({ status = "all", limit = 15 } = {}) {
    let arr = [...this.agents.values()];
    if (status !== "all") arr = arr.filter((a) => a.status === status);
    return arr.slice(-Math.min(30, Number(limit) || 15)).reverse().map((a) => this.view(a));
  }

  view(r) {
    return {
      id: r.id,
      role: r.role,
      cliAgent: r.cliAgent ?? null,
      consoleId: r.consoleId ?? null,
      watchId: r.watchId ?? null,
      goal: r.goal,
      status: r.status,
      startedAt: new Date(r.startedAt).toISOString(),
      finishedAt: r.finishedAt ? new Date(r.finishedAt).toISOString() : null,
      durationMs: r.durationMs,
      summary: r.summary,
      receiptCode: r.receiptCode,
      toolsUsed: r.toolsUsed,
      steps: r.steps,
      error: r.error,
    };
  }

  status() {
    const all = [...this.agents.values()];
    return {
      runningCount: all.filter((a) => a.status === "running").length,
      completedCount: all.filter((a) => a.status === "completed").length,
      totalCount: all.length,
      maxConcurrent: this.maxConcurrent,
      roles: Object.keys(SUBAGENT_ROLES),
      agents: this.list({ limit: 15 }),
    };
  }
}
