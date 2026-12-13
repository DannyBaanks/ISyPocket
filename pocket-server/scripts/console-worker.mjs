#!/usr/bin/env node
// Bidirectional CLI worker wrapper run inside an isolated tmux session.
// Reads job spec from argv[2] (JSON file, mode 0600, deleted after read so
// wakeToken never lingers) — avoids tmux server env-inheritance bugs!
// Streams live CLI output to tmux for capture-pane, writes atomic completion
// artifact, and immediately wakes Heartbeat via HTTP.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";

let spec = {};
const jobFile = process.argv[2];
if (jobFile && existsSync(jobFile)) {
  try {
    spec = JSON.parse(readFileSync(jobFile, "utf8"));
  } catch {}
  try { unlinkSync(jobFile); } catch {}
}

const agent = spec.agent || process.env.ISYPOCKET_WORKER_AGENT || "";
const bin = spec.bin || process.env.ISYPOCKET_WORKER_BIN || "";
const prompt = spec.prompt || process.env.ISYPOCKET_WORKER_PROMPT || "";
const resultFile = spec.resultFile || process.env.ISYPOCKET_RESULT_FILE || "";
const wakeUrl = spec.wakeUrl || process.env.ISYPOCKET_WAKE_URL || "";
const watchId = spec.watchId || process.env.ISYPOCKET_WATCH_ID || "";
const wakeToken = spec.wakeToken || process.env.ISYPOCKET_WAKE_TOKEN || "";

function stripAnsi(s) {
  return String(s ?? "").replace(/\x1b\[[0-9;]*[A-Za-z]/g, "").replace(/\r/g, "");
}

function clip(text, max = 340) {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  return clean.length > max ? clean.slice(0, max - 1) + "…" : clean;
}

const lastMsgFile = resultFile ? `${resultFile}.lastmsg.txt` : "";

function buildTaskArgs(agentName, text) {
  if (agentName === "codex") {
    const args = ["exec", "--skip-git-repo-check", "-s", "workspace-write"];
    if (lastMsgFile) args.push("-o", lastMsgFile);
    args.push(text);
    return args;
  }
  if (agentName === "claude") return ["-p", text];
  if (agentName === "agy") return ["--mode", "accept-edits", "-p", text];
  if (agentName === "opencode") return ["run", text];
  if (agentName === "gemini") return ["-p", text];
  return [text];
}

async function finish({ ok, exitCode, output }) {
  let finalText = "";
  if (lastMsgFile && existsSync(lastMsgFile)) {
    try { finalText = readFileSync(lastMsgFile, "utf8").trim(); } catch {}
  }
  const cleanOut = stripAnsi(output).trim();
  if (!finalText) {
    const lines = cleanOut.split("\n").map((l) => l.trim()).filter(Boolean);
    finalText = lines.slice(-6).join(" · ");
  }
  const summary = clip(finalText || (ok ? `${agent} terminó sin salida.` : `${agent} terminó con código ${exitCode}.`), 340);
  const payload = { watchId, ok, exitCode, summary, output: cleanOut.slice(-4000), finishedAt: new Date().toISOString() };

  if (resultFile) {
    mkdirSync(path.dirname(resultFile), { recursive: true });
    const tmp = `${resultFile}.tmp.${process.pid}`;
    writeFileSync(tmp, JSON.stringify(payload, null, 2), { encoding: "utf8", mode: 0o600 });
    renameSync(tmp, resultFile);
  }

  if (wakeUrl && watchId && wakeToken) {
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 5000);
      await fetch(wakeUrl, {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ watchId, wakeToken, ok, exitCode, summary, output: cleanOut.slice(-4000) }),
      });
      clearTimeout(t);
    } catch {
      // Heartbeat poller still picks up resultFile on the next tick
    }
  }
}

if (!agent || !bin) {
  await finish({ ok: false, exitCode: 2, output: "Missing worker agent or binary in job spec" });
  process.exit(2);
}

// Strip ISyPocket/Linq secrets before launching the CLI
const cleanEnv = {};
for (const [k, v] of Object.entries(process.env)) {
  if (v === undefined) continue;
  if (/^(LINQ_|POCKET_APP_TOKEN|POCKET_VAULT|WHSEC|ISYPOCKET_WAKE_TOKEN)/i.test(k)) continue;
  cleanEnv[k] = v;
}
cleanEnv.ISYPOCKET_MANAGED_CONSOLE = "1";

const args = buildTaskArgs(agent, prompt);
const chunks = [];
let totalLen = 0;

process.stdout.write(`[ISyPocket worker ${watchId || "local"}] Running ${agent} in ${process.cwd()}...\n`);
const child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"], env: cleanEnv });

const collect = (stream, chunk) => {
  stream.write(chunk);
  const text = chunk.toString("utf8");
  if (totalLen < 24_000) {
    chunks.push(text);
    totalLen += text.length;
  }
};

child.stdout.on("data", (c) => collect(process.stdout, c));
child.stderr.on("data", (c) => collect(process.stderr, c));

child.on("error", async (err) => {
  await finish({ ok: false, exitCode: 1, output: err.message });
  process.exit(1);
});

child.on("close", async (code) => {
  const exitCode = typeof code === "number" ? code : 1;
  await finish({ ok: exitCode === 0, exitCode, output: chunks.join("") });
  process.exit(exitCode);
});
