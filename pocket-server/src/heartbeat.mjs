// HeartbeatScheduler: background tick engine for scheduled reminders, recurring
// read-only PocketMCP Hub checks, and proactive Linq iMessage notifications.
// Zero dependencies, JSON-persisted, unref'd timer, verifiable HB-* receipts.
import { randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE_DIR = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_JOBS_FILE = path.resolve(HERE_DIR, "../.pocket-jobs.json");

function clip(text, max = 340) {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  return clean.length > max ? clean.slice(0, max - 1) + "…" : clean;
}

export class HeartbeatError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/** Parse natural Spanish/English schedule phrases into structured job specs. */
export function parseScheduleSpec(raw) {
  const text = String(raw ?? "").trim();
  const lower = text.toLowerCase();

  let everySeconds = null;
  let delaySeconds = null;

  const unitToSec = (n, u) => {
    const num = Number(n);
    if (!Number.isFinite(num) || num <= 0) return null;
    if (/^(s|seg|sec)/.test(u)) return Math.round(num);
    if (/^(m|min)/.test(u)) return Math.round(num * 60);
    if (/^(h|hr|hora)/.test(u)) return Math.round(num * 3600);
    return Math.round(num * 60);
  };

  const rec = lower.match(/\bcada\s+(\d+(?:\.\d+)?)\s*(s|seg(?:undos?)?|sec(?:onds?)?|m|min(?:utos?)?|h|hr|horas?)\b/);
  if (rec) {
    everySeconds = unitToSec(rec[1], rec[2]);
  } else {
    const once = lower.match(/\b(?:en|in)\s+(\d+(?:\.\d+)?)\s*(s|seg(?:undos?)?|sec(?:onds?)?|m|min(?:utos?)?|h|hr|horas?)\b/);
    if (once) delaySeconds = unitToSec(once[1], once[2]);
  }

  // Strip timing preamble to get clean task/title
  const cleaned = text
    .replace(/^(?:programa(?:r)?|agenda(?:r)?|heartbeat|tarea\s+programada|av[ií]same|recu[eé]rdame)\s*/i, "")
    .replace(/\b(?:cada|en|in)\s+\d+(?:\.\d+)?\s*(?:s|seg(?:undos?)?|sec(?:onds?)?|m|min(?:utos?)?|h|hr|horas?)\b/i, "")
    .replace(/^[\s,:;\-–—]+/, "")
    .replace(/^(?:que|de|para|av[ií]same\s*(?:de|que)?|recu[eé]rdame\s*(?:de|que)?)\s*/i, "")
    .trim() || text;

  // Detect read-only PocketMCP Hub check targets automatically
  let kind = "notify";
  let server = null;
  let tool = null;
  let args = {};

  if (/(salud|ram|cpu|sistema|system\s*health|uptime)/.test(lower)) {
    kind = "hub_tool";
    server = "pocket-system";
    tool = "system_health";
  } else if (/(disco|espacio|almacenamiento|disk)/.test(lower)) {
    kind = "hub_tool";
    server = "pocket-system";
    tool = "disk_usage";
  } else if (/(clima|weather|temperatura)/.test(lower)) {
    kind = "hub_tool";
    server = "pocket-web";
    tool = "weather_now";
    const city = cleaned.replace(/.*?(?:clima|weather|temperatura)\s*(?:en|de|para)?\s*/i, "").replace(/[?¿!.]+$/g, "").trim() || "Ciudad de México";
    args = { location: city.slice(0, 60) };
  } else if (/https?:\/\/[^\s"'<>]+/i.test(text)) {
    kind = "hub_tool";
    server = "pocket-web";
    tool = "web_fetch";
    args = { url: text.match(/https?:\/\/[^\s"'<>]+/i)[0] };
  } else if (/(issues|incidencias)/.test(lower) && /\b[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+\b/.test(text)) {
    kind = "hub_tool";
    server = "pocket-github";
    tool = "github_issues_list";
    args = { repo: text.match(/\b([A-Za-z0-9._-]+\/[A-Za-z0-9._-]+)\b/)[1] };
  }

  return {
    title: clip(cleaned, 140),
    kind,
    server,
    tool,
    args,
    everySeconds,
    delaySeconds: delaySeconds ?? (everySeconds ? null : 60),
    maxRuns: everySeconds ? 24 : 1, // bounded by default so forgotten jobs don't spam forever
  };
}

export class HeartbeatScheduler {
  constructor({
    jobsFile = DEFAULT_JOBS_FILE,
    pocketHub = null,
    onNotify = null, // async (job, text) => void
    tickMs = 3_000,
    minIntervalMs = 15_000,
    now = () => Date.now(),
    persist = true,
  } = {}) {
    Object.assign(this, { jobsFile, pocketHub, onNotify, tickMs, minIntervalMs, now, persist });
    this.jobs = [];
    this.watches = new Map(); // watchId -> bidirectional watch record
    this.watchSeq = 0;
    this.recentRuns = [];
    this.timer = null;
    this.totalTicks = 0;
    this.lastTickAt = null;
    this.runningTick = false;
    this.counter = 9000;
    if (this.persist) this.#load();
  }

  #load() {
    if (!this.jobsFile || !existsSync(this.jobsFile)) return;
    try {
      const parsed = JSON.parse(readFileSync(this.jobsFile, "utf8"));
      if (Array.isArray(parsed)) this.jobs = parsed;
    } catch {
      this.jobs = [];
    }
  }

  #save() {
    if (!this.persist || !this.jobsFile) return;
    mkdirSync(path.dirname(this.jobsFile), { recursive: true });
    writeFileSync(this.jobsFile, JSON.stringify(this.jobs, null, 2), { encoding: "utf8", mode: 0o600 });
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.tick().catch(() => {});
    }, this.tickMs);
    if (typeof this.timer.unref === "function") this.timer.unref();
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  schedule({
    title,
    kind = "notify",
    delaySeconds = null,
    everySeconds = null,
    maxRuns = null,
    server = null,
    tool = null,
    args = {},
    chatId = null,
    ownerId = "demo-user",
  }) {
    const cleanTitle = clip(title, 140);
    if (!cleanTitle) throw new HeartbeatError("empty_title", "Falta el título o descripción de la tarea.");
    if (kind !== "notify" && kind !== "hub_tool") {
      throw new HeartbeatError("bad_kind", "Tipo de tarea heartbeat inválido.");
    }
    if (kind === "hub_tool") {
      if (!this.pocketHub) throw new HeartbeatError("no_hub", "PocketMCP Hub no está disponible para jobs hub_tool.");
      const desc = this.pocketHub.describe({ server, tool });
      if (!desc.readOnly) {
        throw new HeartbeatError("mutating_blocked", `Heartbeat solo permite herramientas readOnly (${server}/${tool} requiere aprobación en vivo).`);
      }
    }

    const everyMs = everySeconds ? Math.max(this.minIntervalMs, Math.round(Number(everySeconds) * 1000)) : null;
    const delayMs = delaySeconds !== null && delaySeconds !== undefined
      ? Math.max(1000, Math.round(Number(delaySeconds) * 1000))
      : everyMs ?? 60_000;

    const createdAt = this.now();
    const id = `HBJ-${this.jobs.length + 1}`;
    const job = {
      id,
      ownerId,
      chatId,
      title: cleanTitle,
      kind,
      server: kind === "hub_tool" ? server : null,
      tool: kind === "hub_tool" ? tool : null,
      args: kind === "hub_tool" ? (args ?? {}) : {},
      everyMs,
      maxRuns: maxRuns ?? (everyMs ? 24 : 1),
      runCount: 0,
      status: "active", // active | paused | completed | cancelled
      createdAt,
      nextRunAt: createdAt + delayMs,
      lastRunAt: null,
      lastReceipt: null,
      lastSummary: null,
    };
    this.jobs.push(job);
    this.#save();
    return job;
  }

  cancel(id) {
    const job = this.jobs.find((j) => j.id.toUpperCase() === String(id ?? "").trim().toUpperCase());
    if (!job) throw new HeartbeatError("not_found", `No encontré el job ${id}.`);
    job.status = "cancelled";
    job.nextRunAt = null;
    this.#save();
    return job;
  }

  pause(id) {
    const job = this.jobs.find((j) => j.id.toUpperCase() === String(id ?? "").trim().toUpperCase());
    if (!job) throw new HeartbeatError("not_found", `No encontré el job ${id}.`);
    if (job.status === "active") job.status = "paused";
    this.#save();
    return job;
  }

  resume(id) {
    const job = this.jobs.find((j) => j.id.toUpperCase() === String(id ?? "").trim().toUpperCase());
    if (!job) throw new HeartbeatError("not_found", `No encontré el job ${id}.`);
    if (job.status === "paused") {
      job.status = "active";
      if (!job.nextRunAt || job.nextRunAt < this.now()) job.nextRunAt = this.now() + (job.everyMs ?? 5000);
    }
    this.#save();
    return job;
  }

  list({ includeCompleted = false } = {}) {
    const items = includeCompleted ? this.jobs : this.jobs.filter((j) => j.status === "active" || j.status === "paused");
    return items.map((j) => ({
      id: j.id,
      title: j.title,
      kind: j.kind,
      server: j.server,
      tool: j.tool,
      status: j.status,
      everySeconds: j.everyMs ? Math.round(j.everyMs / 1000) : null,
      runCount: j.runCount,
      maxRuns: j.maxRuns,
      nextRunAt: j.nextRunAt ? new Date(j.nextRunAt).toISOString() : null,
      lastRunAt: j.lastRunAt ? new Date(j.lastRunAt).toISOString() : null,
      lastReceipt: j.lastReceipt,
      lastSummary: j.lastSummary,
    }));
  }

  /**
   * Bidirectional Heartbeat: register a watch on a running agent/console.
   * Heartbeat polls it on each tick AND lets the worker wake Heartbeat immediately
   * via wake({ watchId, wakeToken, ... }) as soon as it finishes.
   */
  registerWatch({
    label,
    agent = "worker",
    consoleId = null,
    subagentId = null,
    resultFile = null,
    chatId = null,
    ownerId = "demo-user",
    timeoutMs = 10 * 60_000,
    pollGraceMs = 0,
    onPoll = null,     // optional async (watch) => { done, ok, summary, output, exitCode } | null
    onComplete = null, // optional async (watch, result) => void
  }) {
    this.watchSeq += 1;
    const watchId = `HBW-${this.watchSeq}`;
    const wakeToken = randomBytes(16).toString("hex");
    const createdAt = this.now();
    const watch = {
      id: watchId,
      wakeToken,
      label: clip(label || `${agent} task`, 140),
      agent,
      consoleId,
      subagentId,
      resultFile,
      chatId,
      ownerId,
      status: "watching", // watching | completed | failed | timed_out
      createdAt,
      pollAfter: createdAt + pollGraceMs,
      expiresAt: createdAt + timeoutMs,
      finishedAt: null,
      wokeBy: null, // "worker_wake" | "result_file" | "poll" | "timeout"
      receiptCode: null,
      summary: null,
      exitCode: null,
      polls: 0,
      onPoll,
      onComplete,
    };
    this.watches.set(watchId, watch);
    return { watchId, wakeToken };
  }

  async #settleWatch(watch, { ok = true, summary = "", output = "", exitCode = 0, wokeBy = "poll" }) {
    if (watch.status !== "watching") return null;
    const t = this.now();
    this.counter += 1;
    const receiptCode = `HB-${this.counter}`;
    const cleanSummary = clip(summary || output || (ok ? `${watch.agent} terminó.` : `${watch.agent} terminó con error (rc=${exitCode}).`), 340);

    watch.status = wokeBy === "timeout" ? "timed_out" : ok ? "completed" : "failed";
    watch.finishedAt = t;
    watch.wokeBy = wokeBy;
    watch.receiptCode = receiptCode;
    watch.summary = cleanSummary;
    watch.exitCode = exitCode;

    const record = {
      at: new Date(t).toISOString(),
      jobId: watch.id,
      title: `${watch.agent}: ${watch.label}`,
      ok: watch.status === "completed",
      receiptCode,
      wokeBy,
      summary: cleanSummary,
    };
    this.recentRuns.push(record);
    if (this.recentRuns.length > 30) this.recentRuns.shift();

    if (watch.onComplete) {
      try {
        await watch.onComplete(watch, { ok: watch.status === "completed", summary: cleanSummary, output, exitCode, receiptCode, wokeBy });
      } catch {}
    }
    if (this.onNotify) {
      const tag = watch.consoleId ? `${watch.agent} ${watch.consoleId}` : watch.subagentId ? `${watch.agent} ${watch.subagentId}` : watch.agent;
      const statusWord = watch.status === "completed" ? "Listo" : watch.status === "timed_out" ? "Timeout" : "Error";
      const body = cleanSummary.replace(/\.+$/, "");
      const msg = `[${tag}] ${statusWord}: ${body}. Recibo ${receiptCode}.`;
      try { await this.onNotify(watch, msg); } catch {}
    }
    return record;
  }

  /** Instant wakeup called by a finishing agent/console (authenticated with per-watch wakeToken). */
  async wake({ watchId, wakeToken, ok = true, summary = "", output = "", exitCode = 0 }) {
    const watch = this.watches.get(String(watchId ?? "").trim().toUpperCase());
    if (!watch) throw new HeartbeatError("watch_not_found", `Watch ${watchId} not found`);
    const a = Buffer.from(String(wakeToken ?? ""));
    const b = Buffer.from(watch.wakeToken);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new HeartbeatError("bad_wake_token", "Invalid wake token");
    }
    if (watch.status !== "watching") {
      return { alreadySettled: true, watchId: watch.id, status: watch.status, receiptCode: watch.receiptCode };
    }
    const rec = await this.#settleWatch(watch, { ok: Boolean(ok), summary, output, exitCode, wokeBy: "worker_wake" });
    return { woken: true, ...rec };
  }

  /** Run all due jobs AND poll active bidirectional watches. */
  async tick() {
    if (this.runningTick) return [];
    this.runningTick = true;
    const fired = [];
    try {
      const t = this.now();
      this.totalTicks += 1;
      this.lastTickAt = new Date(t).toISOString();

      // 1) Poll active bidirectional watches (result file -> onPoll -> timeout)
      for (const watch of this.watches.values()) {
        if (watch.status !== "watching") continue;
        watch.polls += 1;
        if (watch.resultFile && existsSync(watch.resultFile)) {
          try {
            const payload = JSON.parse(readFileSync(watch.resultFile, "utf8"));
            const rec = await this.#settleWatch(watch, {
              ok: payload.ok !== false && (payload.exitCode ?? 0) === 0,
              summary: payload.summary || payload.output || "",
              output: payload.output || "",
              exitCode: payload.exitCode ?? 0,
              wokeBy: "result_file",
            });
            if (rec) fired.push(rec);
            continue;
          } catch {
            // File may still be mid-write; retry next tick
          }
        }
        if (watch.onPoll && t >= (watch.pollAfter ?? 0)) {
          try {
            const polled = await watch.onPoll(watch);
            if (polled?.done) {
              const rec = await this.#settleWatch(watch, {
                ok: polled.ok !== false,
                summary: polled.summary || polled.output || "",
                output: polled.output || "",
                exitCode: polled.exitCode ?? 0,
                wokeBy: "poll",
              });
              if (rec) fired.push(rec);
              continue;
            }
          } catch {}
        }
        if (t >= watch.expiresAt) {
          const rec = await this.#settleWatch(watch, {
            ok: false,
            summary: `${watch.agent} superó el tiempo máximo de espera.`,
            exitCode: 124,
            wokeBy: "timeout",
          });
          if (rec) fired.push(rec);
        }
      }

      // 2) Run scheduled one-shot & recurring jobs
      for (const job of this.jobs) {
        if (job.status !== "active") continue;
        if (!job.nextRunAt || t < job.nextRunAt) continue;

        this.counter += 1;
        const receiptCode = `HB-${this.counter}`;
        let summary;
        let ok = true;

        try {
          if (job.kind === "hub_tool" && this.pocketHub) {
            const res = await this.pocketHub.execute({
              server: job.server,
              tool: job.tool,
              args: job.args ?? {},
              allowMutating: false, // Heartbeat NEVER bypasses approval for mutating tools
            });
            summary = res.summary;
          } else {
            summary = `Recordatorio programado: ${job.title}`;
          }
        } catch (err) {
          ok = false;
          summary = clip(`Error en heartbeat ${job.id}: ${err?.message ?? err}`, 220);
        }

        job.runCount += 1;
        job.lastRunAt = t;
        job.lastReceipt = receiptCode;
        job.lastSummary = summary;

        if (!job.everyMs || (job.maxRuns && job.runCount >= job.maxRuns)) {
          job.status = "completed";
          job.nextRunAt = null;
        } else {
          job.nextRunAt = t + job.everyMs;
        }

        const runRecord = {
          at: new Date(t).toISOString(),
          jobId: job.id,
          title: job.title,
          ok,
          receiptCode,
          summary,
        };
        this.recentRuns.push(runRecord);
        if (this.recentRuns.length > 30) this.recentRuns.shift();
        fired.push(runRecord);

        if (this.onNotify) {
          const msg = `[Heartbeat ${job.id}] ${summary}. Recibo ${receiptCode}.`;
          try { await this.onNotify(job, msg); } catch {}
        }
      }

      if (fired.length) this.#save();
      return fired;
    } finally {
      this.runningTick = false;
    }
  }

  status() {
    const watchList = [...this.watches.values()].slice(-20).reverse().map((w) => ({
      id: w.id,
      agent: w.agent,
      label: w.label,
      consoleId: w.consoleId,
      subagentId: w.subagentId,
      status: w.status,
      wokeBy: w.wokeBy,
      polls: w.polls,
      receiptCode: w.receiptCode,
      summary: w.summary,
      createdAt: new Date(w.createdAt).toISOString(),
      finishedAt: w.finishedAt ? new Date(w.finishedAt).toISOString() : null,
    }));
    return {
      running: Boolean(this.timer),
      tickMs: this.tickMs,
      totalTicks: this.totalTicks,
      lastTickAt: this.lastTickAt,
      activeCount: this.jobs.filter((j) => j.status === "active").length,
      activeWatchCount: [...this.watches.values()].filter((w) => w.status === "watching").length,
      totalJobs: this.jobs.length,
      jobs: this.list({ includeCompleted: true }).slice(-20).reverse(),
      watches: watchList,
      recentRuns: this.recentRuns.slice(-10).reverse(),
    };
  }
}
