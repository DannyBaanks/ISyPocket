// ConsoleOrchestrator: portable tmux-based TUI orchestrator for coding CLIs
// (agy, claude, codex, opencode, gemini) — inspired by ISyMCP's tui.spawn/send/capture
// without bundling ISyMCP. Optionally delegates to ISyMCP when explicitly enabled.
// Security: closed CLI allowlist, execFile (no shell interpolation), session prefix
// isolation (isypocket-*), and strips ISyPocket/Linq secrets from child env.
import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_SANDBOX_ROOT } from "./sandbox.mjs";

const HERE_DIR = path.dirname(fileURLToPath(import.meta.url));
export const WORKER_SCRIPT = path.resolve(HERE_DIR, "../scripts/console-worker.mjs");
export const DEFAULT_WAKE_DIR = path.resolve(HERE_DIR, "../.pocket-wake");
const SESSION_PREFIX = "isypocket-";
const POCKET_SECRET_RE = /^(LINQ_|POCKET_APP_TOKEN|POCKET_VAULT|WHSEC)/i;

export const ALLOWED_AGENTS = Object.freeze({
  agy: { bin: "agy", buildArgs: (prompt) => (prompt ? ["-i", prompt] : []) },
  claude: { bin: "claude", buildArgs: (prompt) => (prompt ? [prompt] : []) },
  codex: { bin: "codex", buildArgs: (prompt) => (prompt ? [prompt] : []) },
  opencode: { bin: "opencode", buildArgs: (prompt) => (prompt ? [prompt] : []) },
  gemini: { bin: "gemini", buildArgs: (prompt) => (prompt ? ["-i", prompt] : []) },
});

function clip(text, max = 360) {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  return clean.length > max ? clean.slice(0, max - 1) + "…" : clean;
}

export class ConsoleError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function whichBin(name) {
  try {
    const out = execFileSync("/usr/bin/env", ["which", name], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 2000 }).trim();
    return out || null;
  } catch {
    return null;
  }
}

function cleanConsoleEnv(env = process.env) {
  const out = {};
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) continue;
    if (POCKET_SECRET_RE.test(k)) continue;
    out[k] = v;
  }
  out.ISYPOCKET_MANAGED_CONSOLE = "1";
  return out;
}

function defaultExecFile(file, args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout: 10_000, maxBuffer: 256 * 1024, ...opts }, (err, stdout, stderr) => {
      if (err) {
        const e = new Error((stderr || err.message || "exec failed").trim());
        e.code = err.code;
        return reject(e);
      }
      resolve({ stdout: String(stdout ?? ""), stderr: String(stderr ?? "") });
    });
  });
}

export function parseConsoleSpec(raw) {
  const text = String(raw ?? "").trim();
  const lower = text.toLowerCase();
  let agent = "claude";
  if (/\b(agy|antigravity)\b/.test(lower)) agent = "agy";
  else if (/\bcodex\b/.test(lower)) agent = "codex";
  else if (/\b(opencode|openisy)\b/.test(lower)) agent = "opencode";
  else if (/\bgemini\b/.test(lower)) agent = "gemini";
  else if (/\bclaude(\s*code)?\b/.test(lower)) agent = "claude";

  const prompt = text
    .replace(/^(?:lanza|abre|inicia|corre|p[ií]dele\s+a|manda\s+a|ejecuta\s+en|consola\s+de|spawn)\s*/i, "")
    .replace(/^(?:una\s+consola\s+(?:de\s+)?|un\s+)?(?:claude(?:\s*code)?|codex|agy|antigravity|opencode|openisy|gemini)\s*/i, "")
    .replace(/^(?:para|que|:|-)\s*/i, "")
    .trim() || text;

  return { agent, prompt: clip(prompt, 400) };
}

export class ConsoleOrchestrator {
  constructor({
    defaultCwd = DEFAULT_SANDBOX_ROOT,
    wakeDir = DEFAULT_WAKE_DIR,
    wakeUrl = null,
    heartbeat = null,
    maxConsoles = 6,
    execImpl = defaultExecFile,
    whichImpl = whichBin,
    isymcpDelegate = null, // optional async ({ action, arguments }) => result
    now = () => Date.now(),
  } = {}) {
    Object.assign(this, { defaultCwd, wakeDir, wakeUrl, heartbeat, maxConsoles, execImpl, whichImpl, isymcpDelegate, now });
    this.consoles = new Map();
    this.seq = 0;
    this.receiptCounter = 9800;
    this.tmuxBin = this.whichImpl("tmux");
    this.detected = this.detectAgents();
  }

  detectAgents() {
    const out = {};
    for (const [name, spec] of Object.entries(ALLOWED_AGENTS)) {
      const bin = this.whichImpl(spec.bin);
      out[name] = { available: Boolean(bin), path: bin };
    }
    return out;
  }

  async #isSessionAlive(sessionName) {
    if (!this.tmuxBin || !sessionName.startsWith(SESSION_PREFIX)) return false;
    try {
      await this.execImpl(this.tmuxBin, ["has-session", "-t", sessionName]);
      return true;
    } catch {
      return false;
    }
  }

  /** Spawn an allowlisted coding CLI inside an isolated tmux session (or optional ISyMCP tui.spawn). */
  async spawn({ agent = "claude", prompt = "", cwd = null } = {}) {
    const key = String(agent ?? "").trim().toLowerCase();
    const spec = ALLOWED_AGENTS[key];
    if (!spec) {
      throw new ConsoleError("agent_not_allowed", `Agente "${agent}" no permitido. Permitidos: ${Object.keys(ALLOWED_AGENTS).join(", ")}.`);
    }
    const cleanPrompt = String(prompt ?? "").trim().slice(0, 600);

    // Optional ISyMCP delegate bridge (only when explicitly configured by host operator)
    if (this.isymcpDelegate) {
      const res = await this.isymcpDelegate({ action: "tui.spawn", arguments: { agent: key, prompt: cleanPrompt, mode: "auto" } });
      this.seq += 1;
      this.receiptCounter += 1;
      const id = res?.console_id ?? `CON-${this.seq}`;
      const record = {
        id,
        agent: key,
        backend: "isymcp",
        session: id,
        cwd: cwd ?? this.defaultCwd,
        prompt: clip(cleanPrompt, 160),
        status: "running",
        createdAt: this.now(),
        receiptCode: `CON-${this.receiptCounter}`,
      };
      this.consoles.set(id, record);
      return record;
    }

    if (!this.tmuxBin) {
      throw new ConsoleError("no_tmux", "tmux no está instalado en este equipo (necesario para consolas portables).");
    }
    const resolvedBin = this.detected[key]?.path ?? this.whichImpl(spec.bin);
    if (!resolvedBin) {
      throw new ConsoleError("cli_not_found", `El CLI "${key}" no está instalado en este equipo.`);
    }

    const activeCount = [...this.consoles.values()].filter((c) => c.status === "running").length;
    if (activeCount >= this.maxConsoles) {
      throw new ConsoleError("too_many_consoles", `Límite alcanzado (${this.maxConsoles} consolas simultáneas).`);
    }

    const targetCwd = cwd && existsSync(cwd) ? path.resolve(cwd) : this.defaultCwd;
    this.seq += 1;
    this.receiptCounter += 1;
    const id = `CON-${this.seq}`;
    const session = `${SESSION_PREFIX}${key}-${this.seq}`;
    const cliArgs = spec.buildArgs(cleanPrompt);

    await this.execImpl(
      this.tmuxBin,
      ["new-session", "-d", "-s", session, "-c", targetCwd, "--", resolvedBin, ...cliArgs],
      { env: cleanConsoleEnv() },
    );

    const record = {
      id,
      agent: key,
      backend: "tmux",
      mode: "interactive",
      session,
      cwd: targetCwd,
      prompt: clip(cleanPrompt, 160),
      status: "running",
      createdAt: this.now(),
      receiptCode: `CON-${this.receiptCounter}`,
      watchId: null,
      summary: null,
    };
    this.consoles.set(id, record);
    return record;
  }

  /**
   * Spawn a non-interactive coding CLI task (codex exec / claude -p / agy -p / opencode run)
   * inside a managed tmux pane wrapped by scripts/console-worker.mjs.
   * Automatically registers a bidirectional Heartbeat watch (polling + instant wakeup)
   * so when the CLI finishes it wakes Heartbeat and pushes the real final result.
   */
  async spawnTask({ agent = "codex", prompt = "", cwd = null, chatId = null, ownerId = "demo-user", subagentId = null, onComplete = null } = {}) {
    const key = String(agent ?? "").trim().toLowerCase();
    const spec = ALLOWED_AGENTS[key];
    if (!spec) {
      throw new ConsoleError("agent_not_allowed", `Agente "${agent}" no permitido. Permitidos: ${Object.keys(ALLOWED_AGENTS).join(", ")}.`);
    }
    const cleanPrompt = String(prompt ?? "").trim().slice(0, 800);
    if (!cleanPrompt) throw new ConsoleError("empty_prompt", "Falta la instrucción para el agente CLI.");
    if (!this.tmuxBin) {
      throw new ConsoleError("no_tmux", "tmux no está instalado en este equipo.");
    }
    const resolvedBin = this.detected[key]?.path ?? this.whichImpl(spec.bin);
    if (!resolvedBin) {
      throw new ConsoleError("cli_not_found", `El CLI "${key}" no está instalado en este equipo.`);
    }
    const activeCount = [...this.consoles.values()].filter((c) => c.status === "running").length;
    if (activeCount >= this.maxConsoles) {
      throw new ConsoleError("too_many_consoles", `Límite alcanzado (${this.maxConsoles} consolas simultáneas).`);
    }

    const targetCwd = cwd && existsSync(cwd) ? path.resolve(cwd) : this.defaultCwd;
    this.seq += 1;
    this.receiptCounter += 1;
    const id = `CON-${this.seq}`;
    const session = `${SESSION_PREFIX}${key}-${this.seq}`;

    mkdirSync(this.wakeDir, { recursive: true });
    let watchId = null;
    let wakeToken = null;
    const stamp = Date.now();
    const resultFile = path.join(this.wakeDir, `${id}-${stamp}.json`);
    const jobFile = path.join(this.wakeDir, `${id}-${stamp}.job.json`);

    const record = {
      id,
      agent: key,
      backend: "tmux",
      mode: "task",
      session,
      cwd: targetCwd,
      prompt: clip(cleanPrompt, 160),
      status: "running",
      createdAt: this.now(),
      receiptCode: `CON-${this.receiptCounter}`,
      watchId: null,
      resultFile,
      jobFile,
      summary: null,
    };

    if (this.heartbeat) {
      const reg = this.heartbeat.registerWatch({
        label: cleanPrompt,
        agent: key,
        consoleId: id,
        subagentId,
        resultFile,
        chatId,
        ownerId,
        pollGraceMs: 4000, // don't treat tmux startup race as exit
        onPoll: async () => {
          const alive = await this.#isSessionAlive(session);
          if (alive) return null;
          // If resultFile wasn't written before tmux exited, report unexpected early exit
          return { done: true, ok: false, summary: `${key} (${id}) salió sin reportar resultado final.`, exitCode: 1 };
        },
        onComplete: async (_w, res) => {
          record.status = res.ok ? "completed" : "failed";
          record.summary = res.summary;
          if (onComplete) await onComplete(record, res);
        },
      });
      watchId = reg.watchId;
      wakeToken = reg.wakeToken;
      record.watchId = watchId;
    }

    // Write job spec file (mode 0600) so tmux server env inheritance NEVER strips worker args
    writeFileSync(
      jobFile,
      JSON.stringify({
        agent: key,
        bin: resolvedBin,
        prompt: cleanPrompt,
        resultFile,
        wakeUrl: this.wakeUrl || "",
        watchId: watchId || "",
        wakeToken: wakeToken || "",
      }, null, 2),
      { encoding: "utf8", mode: 0o600 },
    );

    const workerEnv = {
      ...cleanConsoleEnv(),
      ISYPOCKET_WORKER_AGENT: key,
      ISYPOCKET_WORKER_BIN: resolvedBin,
      ISYPOCKET_WORKER_PROMPT: cleanPrompt,
      ISYPOCKET_RESULT_FILE: resultFile,
      ...(this.wakeUrl ? { ISYPOCKET_WAKE_URL: this.wakeUrl } : {}),
      ...(watchId ? { ISYPOCKET_WATCH_ID: watchId } : {}),
      ...(wakeToken ? { ISYPOCKET_WAKE_TOKEN: wakeToken } : {}),
    };

    await this.execImpl(
      this.tmuxBin,
      ["new-session", "-d", "-s", session, "-c", targetCwd, "--", process.execPath, WORKER_SCRIPT, jobFile],
      { env: workerEnv },
    );

    this.consoles.set(id, record);
    return record;
  }

  /** Capture recent terminal lines from an ISyPocket-managed console (read-only). */
  async capture({ id, lines = 40 } = {}) {
    const rec = this.consoles.get(String(id ?? "").trim().toUpperCase()) ?? this.consoles.get(String(id ?? "").trim());
    if (!rec) throw new ConsoleError("not_found", `No encontré la consola ${id}.`);

    const n = Math.min(120, Math.max(5, Number(lines) || 40));
    if (rec.backend === "isymcp" && this.isymcpDelegate) {
      const res = await this.isymcpDelegate({ action: "tui.capture", arguments: { console_id: rec.session, lines: n } });
      return { id: rec.id, agent: rec.agent, alive: true, output: String(res?.output ?? res?.text ?? "").slice(-3000) };
    }

    if (!rec.session.startsWith(SESSION_PREFIX)) {
      throw new ConsoleError("forbidden_session", "Sesión fuera del alcance de ISyPocket.");
    }
    const alive = await this.#isSessionAlive(rec.session);
    if (!alive) {
      rec.status = "exited";
      return { id: rec.id, agent: rec.agent, alive: false, output: "(la sesión ya terminó)" };
    }
    const { stdout } = await this.execImpl(this.tmuxBin, ["capture-pane", "-p", "-t", rec.session, "-S", `-${n}`]);
    return { id: rec.id, agent: rec.agent, alive: true, output: stdout.trim().slice(-3000) };
  }

  /** Send input text to an ISyPocket-managed console (mutating, requires approval). */
  async send({ id, text, submit = true } = {}) {
    const rec = this.consoles.get(String(id ?? "").trim().toUpperCase()) ?? this.consoles.get(String(id ?? "").trim());
    if (!rec) throw new ConsoleError("not_found", `No encontré la consola ${id}.`);
    const clean = String(text ?? "").slice(0, 600);
    if (!clean) throw new ConsoleError("empty_text", "Falta el texto a enviar a la consola.");

    if (rec.backend === "isymcp" && this.isymcpDelegate) {
      await this.isymcpDelegate({ action: "tui.send", arguments: { console_id: rec.session, text: clean, submit: Boolean(submit) } });
      return { id: rec.id, agent: rec.agent, sent: true };
    }

    if (!rec.session.startsWith(SESSION_PREFIX)) {
      throw new ConsoleError("forbidden_session", "Sesión fuera del alcance de ISyPocket.");
    }
    const alive = await this.#isSessionAlive(rec.session);
    if (!alive) {
      rec.status = "exited";
      throw new ConsoleError("console_exited", `La consola ${rec.id} ya terminó.`);
    }
    await this.execImpl(this.tmuxBin, ["send-keys", "-t", rec.session, "-l", "--", clean]);
    if (submit) await this.execImpl(this.tmuxBin, ["send-keys", "-t", rec.session, "Enter"]);
    return { id: rec.id, agent: rec.agent, sent: true };
  }

  /** Stop an ISyPocket-managed tmux console (mutating). */
  async stop({ id } = {}) {
    const rec = this.consoles.get(String(id ?? "").trim().toUpperCase()) ?? this.consoles.get(String(id ?? "").trim());
    if (!rec) throw new ConsoleError("not_found", `No encontré la consola ${id}.`);
    if (rec.backend === "tmux" && rec.session.startsWith(SESSION_PREFIX) && this.tmuxBin) {
      try { await this.execImpl(this.tmuxBin, ["kill-session", "-t", rec.session]); } catch {}
    }
    rec.status = "stopped";
    return { id: rec.id, agent: rec.agent, status: rec.status };
  }

  async list() {
    const items = [];
    for (const rec of this.consoles.values()) {
      if (rec.backend === "tmux" && rec.status === "running") {
        const alive = await this.#isSessionAlive(rec.session);
        if (!alive) rec.status = "exited";
      }
      items.push({
        id: rec.id,
        agent: rec.agent,
        backend: rec.backend,
        session: rec.session,
        prompt: rec.prompt,
        status: rec.status,
        createdAt: new Date(rec.createdAt).toISOString(),
        receiptCode: rec.receiptCode,
      });
    }
    return items.reverse();
  }

  statusSync() {
    const availableAgents = Object.entries(this.detected).filter(([, v]) => v.available).map(([k]) => k);
    return {
      backend: this.isymcpDelegate ? "isymcp" : this.tmuxBin ? "tmux" : "unavailable",
      tmuxAvailable: Boolean(this.tmuxBin),
      availableAgents,
      allowedAgents: Object.keys(ALLOWED_AGENTS),
      activeCount: [...this.consoles.values()].filter((c) => c.status === "running").length,
      consoles: [...this.consoles.values()].slice(-15).reverse().map((r) => ({
        id: r.id,
        agent: r.agent,
        backend: r.backend,
        session: r.session,
        prompt: r.prompt,
        status: r.status,
        createdAt: new Date(r.createdAt).toISOString(),
        receiptCode: r.receiptCode,
      })),
    };
  }
}
