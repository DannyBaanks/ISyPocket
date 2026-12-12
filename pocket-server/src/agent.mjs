// Autonomous multi-step agent loop inside SandboxWorkspace (Codex / Claude Code style),
// powered by Nebius Token Factory (or any OpenAI-compatible fixture like NVIDIA NIM).
// Bounded steps, bounded tokens, jailed workspace, zero secret env leakage.
import { SandboxWorkspace, SandboxError } from "./sandbox.mjs";
import { PocketHubError } from "./pocket_hub.mjs";

function clip(text, max = 380) {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  return clean.length > max ? clean.slice(0, max - 1) + "…" : clean;
}

function buildSystemPrompt(hub) {
  const lines = [
    "You are ISyPocket's autonomous coding & workspace agent running inside an isolated sandbox directory.",
    "You solve the user's request by calling one JSON tool at a time until done.",
    "Reply with ONE valid JSON object ONLY (no markdown fences, no extra prose):",
    '- {"tool":"ls","path":"."}',
    '- {"tool":"read","path":"relative/file"}',
    '- {"tool":"write","path":"relative/file","content":"full file content"}',
    '- {"tool":"exec","cmd":"shell command inside workspace (e.g. python3 script.py, node app.js, ls -la)"}',
  ];
  if (hub) {
    const srvList = hub.discover().servers.map((s) => `${s.server}(${s.tools.map((t) => t.name).join(",")})`).join("; ");
    lines.push(
      '- {"tool":"hub_discover","server":"optional","query":"optional"}',
      '- {"tool":"hub_describe","server":"server_name","toolName":"tool_name"}',
      '- {"tool":"hub_execute","server":"server_name","toolName":"tool_name","args":{}}',
      `Connected PocketMCP Hub servers: ${srvList}`,
    );
  }
  lines.push(
    '- {"tool":"done","summary":"short Spanish summary (<= 320 chars) of what you actually did and verified"}',
    "Rules: always verify scripts/code by running them with exec before calling done; never fabricate output; stay strictly inside the workspace; answer in Spanish in done.summary.",
  );
  return lines.join("\n");
}

export class AutonomousSandboxAgent {
  constructor({
    workspace = new SandboxWorkspace(),
    hub = null,
    apiKey = null,
    model = null,
    baseUrl = "https://api.tokenfactory.nebius.com/v1",
    extraBody = null,
    providerName = "nebius",
    fetchImpl = fetch,
    maxSteps = 6,
    timeoutMs = 15_000,
    maxTokens = 600,
    stepRunner = null, // optional test hook
  } = {}) {
    Object.assign(this, { workspace, hub, apiKey, model, baseUrl, extraBody, providerName, fetchImpl, maxSteps, timeoutMs, maxTokens, stepRunner });
    this.counter = 9100;
  }

  async #nextStep(messages) {
    if (this.stepRunner) return this.stepRunner(messages);
    if (!this.apiKey || !this.model) {
      return { tool: "done", summary: "Agente autónomo requiere un LLM activo (Nebius o NVIDIA NIM fixture) para ejecutar tareas libres en el sandbox." };
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    if (typeof timer.unref === "function") timer.unref();
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json", authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify({
          model: this.model,
          max_tokens: this.maxTokens,
          temperature: 0,
          ...(this.extraBody ?? {}),
          messages,
        }),
      });
      if (!res.ok) throw new Error(`${this.providerName} HTTP ${res.status}`);
      const body = await res.json();
      const content = String(body?.choices?.[0]?.message?.content ?? "").trim();
      const json = content.match(/\{[\s\S]*\}/)?.[0];
      if (!json) return { tool: "done", summary: clip(content || "Sin respuesta del agente.", 320) };
      return JSON.parse(json);
    } finally {
      clearTimeout(timer);
    }
  }

  async run(goal) {
    const messages = [
      { role: "system", content: buildSystemPrompt(this.hub) },
      { role: "user", content: String(goal ?? "").slice(0, 600) },
    ];
    const trace = [];

    for (let step = 1; step <= this.maxSteps; step++) {
      let action;
      try {
        action = await this.#nextStep(messages);
      } catch (err) {
        return { ok: false, reason: clip(`Error del agente (${this.providerName}): ${err.message}`, 160) };
      }

      const tool = action?.tool;
      if (tool === "done") {
        this.counter += 1;
        return {
          ok: true,
          evidence: {
            summary: clip(action.summary || "Tarea completada en el sandbox.", 360),
            receiptCode: `SBX-${this.counter}`,
            recordedAt: new Date().toISOString(),
            simulated: false,
            sandboxSteps: trace.length,
            toolsUsed: trace.map((t) => t.tool),
          },
        };
      }

      let toolResult;
      try {
        if (tool === "ls") toolResult = this.workspace.ls(action.path);
        else if (tool === "read") toolResult = this.workspace.read(action.path);
        else if (tool === "write") toolResult = this.workspace.write(action.path, action.content);
        else if (tool === "exec") toolResult = await this.workspace.exec(action.cmd);
        else if (this.hub && tool === "hub_discover") {
          toolResult = this.hub.discover({ server: action.server ?? null, query: action.query ?? "" });
        } else if (this.hub && tool === "hub_describe") {
          toolResult = this.hub.describe({ server: action.server, tool: action.toolName ?? action.name });
        } else if (this.hub && tool === "hub_execute") {
          toolResult = await this.hub.execute({
            server: action.server,
            tool: action.toolName ?? action.name,
            args: action.args ?? action.arguments ?? {},
            allowMutating: true, // agent_task itself only runs after human/RSA/YOLO approval
          });
        } else toolResult = { error: `Unknown tool: ${String(tool)}` };
      } catch (err) {
        if (err instanceof SandboxError || err instanceof PocketHubError) {
          toolResult = { error: `${err.code}: ${err.message}` };
        } else {
          toolResult = { error: String(err.message) };
        }
      }

      trace.push({ step, tool: String(tool ?? "unknown"), ok: !toolResult?.error });
      messages.push({ role: "assistant", content: JSON.stringify(action) });
      messages.push({
        role: "user",
        content: `Tool result (${tool}): ${JSON.stringify(toolResult).slice(0, 2500)}\nContinue with next JSON tool call or {"tool":"done","summary":"..."}.`,
      });
    }

    this.counter += 1;
    return {
      ok: true,
      evidence: {
        summary: clip(`Agente completó ${trace.length} pasos en sandbox (${trace.map((t) => t.tool).join(" → ")}).`, 340),
        receiptCode: `SBX-${this.counter}`,
        recordedAt: new Date().toISOString(),
        simulated: false,
        sandboxSteps: trace.length,
        toolsUsed: trace.map((t) => t.tool),
      },
    };
  }
}
