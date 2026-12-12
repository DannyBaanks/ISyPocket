#!/usr/bin/env node
// Bidirectional CLI worker wrapper run inside an isolated tmux session.
// Executes an allowlisted coding CLI (codex, claude, agy, opencode, gemini)
// in non-interactive task mode, streams output to tmux for live capture,
// writes an atomic completion artifact, and immediately wakes Heartbeat via HTTP.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

const agent = process.env.ISYPOCKET_WORKER_AGENT || "";
const bin = process.env.ISYPOCKET_WORKER_BIN || "";
const prompt = process.env.ISYPOCKET_WORKER_PROMPT || "";
const resultFile = process.env.ISYPOCKET_RESULT_FILE || "";
const wakeUrl = process.env.ISYPOCKET_WAKE_URL || "";
const watchId = process.env.ISYPOCKET_WATCH_ID || "";
const wakeToken = process.env.ISYPOCKET_WAKE_TOKEN || "";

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
  if (agentName === "agy") return ["-p", "--mode", "accept-edits", text];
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
    // Pick the tail meaningful lines of stdout/stderr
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
      // Heartbeat poller will still pick up resultFile on the next tick!
    }
  }
}

if (!agent || !bin) {
  await finish({ ok: false, exitCode: 2, output: "Missing ISYPOCKET_WORKER_AGENT or ISYPOCKET_WORKER_BIN" });
  process.exit(2);
}

const args = buildTaskArgs(agent, prompt);
const chunks = [];
let totalLen = 0;

const child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"], env: process.env });

const collect = (stream, chunk) => {
  stream.write(chunk); // keep tmux pane live for capture-pane!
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
