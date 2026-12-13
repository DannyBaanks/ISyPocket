// Autonomous multi-step agent loop inside SandboxWorkspace (Codex / Claude Code style),
// powered by Nebius Token Factory (or any OpenAI-compatible fixture like NVIDIA NIM).
// Includes duplicate-call loop-breaker, concrete PocketMCP Hub examples, and real
// last-result synthesis so users never receive "exec -> exec -> exec".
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
    '- {"tool":"exec","cmd":"shell command inside workspace (e.g. python3 script.py, node app.js)"}',
  ];
  if (hub) {
    const srvList = hub.discover().servers.map((s) => `${s.server}(${s.tools.map((t) => t.name).join(",")})`).join("; ");
    lines.push(
      '- {"tool":"hub_execute","server":"server_name","toolName":"tool_name","args":{...}}',
      '- Example GitHub lookup: {"tool":"hub_execute","server":"pocket-github","toolName":"github_public_repo","args":{"repo":"openai/codex"}}',
      '- Example Web/Weather: {"tool":"hub_execute","server":"pocket-web","toolName":"weather_now","args":{"location":"Guadalajara"}}',
      '- {"tool":"hub_discover","server":"optional","query":"optional"} (ONLY if you do not see the tool in the list below)',
      `Connected PocketMCP Hub servers: ${srvList}`,
    );
  }
  lines.push(
    '- {"tool":"done","summary":"short Spanish summary (<= 320 chars) of the concrete result you got"}',
    "CRITICAL RULES: NEVER call the same tool with the same arguments twice. You already have the full hub tool list above, so call hub_execute directly instead of hub_discover. Always verify scripts with exec once, then immediately call done with the actual output in Spanish.",
  );
  return lines.join("\n");
}

function summarizeLastResult(lastUseful, trace) {
  if (lastUseful) {
    if (typeof lastUseful.summary === "string" && lastUseful.summary.trim()) return clip(lastUseful.summary, 340);
    if (typeof lastUseful.stdout === "string" && lastUseful.stdout.trim()) return clip(`Resultado en sandbox: ${lastUseful.stdout}`, 340);
    if (typeof lastUseful.content === "string" && lastUseful.content.trim()) return clip(lastUseful.content, 340);
    if (typeof lastUseful.text === "string" && lastUseful.text.trim()) return clip(lastUseful.text, 340);
  }
  const uniq = [...new Set(trace.map((t) => t.tool))];
  return clip(`Agente completó ${trace.length} pasos (${uniq.join(", ")}).`, 340);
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
    timeoutMs = 18_000,
    maxTokens = 1024,
    stepRunner = null, // optional test hook
  } = {}) {
    Object.assign(this, { workspace, hub, apiKey, model, baseUrl, extraBody, providerName, fetchImpl, maxSteps, timeoutMs, maxTokens, stepRunner });
    this.counter = 9100;
  }

  async #nextStep(messages) {
    if (this.stepRunner) return this.stepRunner(messages);
    if (!this.apiKey || !this.model) {
      return { tool: "done", summary: "Agente autónomo requiere un LLM activo (Nebius o un endpoint OpenAI-compatible) para ejecutar tareas libres en el sandbox." };
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    if (typeof timer.unref === "function") timer.unref();
    try {
      const headers = { "content-type": "application/json" };
      if (this.apiKey && this.apiKey !== "local-no-key") headers.authorization = `Bearer ${this.apiKey}`;
      const endpoint = `${String(this.baseUrl).replace(/\/+$/, "")}/chat/completions`;
      const res = await this.fetchImpl(endpoint, {
        method: "POST",
        signal: controller.signal,
        headers,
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
    const seenCalls = new Map(); // signature -> count
    let lastUsefulResult = null;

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
            summary: clip(action.summary || summarizeLastResult(lastUsefulResult, trace), 360),
            receiptCode: `SBX-${this.counter}`,
            recordedAt: new Date().toISOString(),
            simulated: false,
            sandboxSteps: trace.length,
            toolsUsed: trace.map((t) => t.tool),
          },
        };
      }

      // Loop breaker: refuse repeating the exact same tool call
      const sig = JSON.stringify(action ?? {});
      const prevCount = seenCalls.get(sig) ?? 0;
      seenCalls.set(sig, prevCount + 1);
      if (prevCount >= 1) {
        messages.push({ role: "assistant", content: sig });
        messages.push({
          role: "user",
          content: `LOOP BLOCKED: You already executed ${tool} with those exact arguments. Do NOT repeat it. Either call a DIFFERENT tool (e.g. hub_execute, write, exec) or call {"tool":"done","summary":"..."} now with what you already observed.`,
        });
        if (prevCount >= 2) break; // escape stubborn loops cleanly into final summary
        continue;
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
            allowMutating: true,
          });
        } else toolResult = { error: `Unknown tool: ${String(tool)}` };
      } catch (err) {
        if (err instanceof SandboxError || err instanceof PocketHubError) {
          toolResult = { error: `${err.code}: ${err.message}` };
        } else {
          toolResult = { error: String(err.message) };
        }
      }

      if (toolResult && !toolResult.error && tool !== "hub_discover" && tool !== "hub_describe") {
        lastUsefulResult = toolResult;
      }

      trace.push({ step, tool: String(tool ?? "unknown"), ok: !toolResult?.error });
      messages.push({ role: "assistant", content: sig });
      messages.push({
        role: "user",
        content: `Tool result (${tool}): ${JSON.stringify(toolResult).slice(0, 2500)}\nNow either call a DIFFERENT next tool or finish immediately with {"tool":"done","summary":"<short Spanish answer with the actual result>"}.`,
      });
    }

    // Final synthesis turn if model ran out of steps without calling done
    let finalSummary = summarizeLastResult(lastUsefulResult, trace);
    if (!this.stepRunner && this.apiKey && this.model) {
      try {
        messages.push({
          role: "user",
          content: 'Step limit reached. Reply ONLY with {"tool":"done","summary":"<concrete Spanish summary of the actual result obtained above, <= 300 chars>"}.',
        });
        const synth = await this.#nextStep(messages);
        if (synth?.summary) finalSummary = clip(synth.summary, 360);
      } catch {}
    }

    this.counter += 1;
    return {
      ok: true,
      evidence: {
        summary: finalSummary,
        receiptCode: `SBX-${this.counter}`,
        recordedAt: new Date().toISOString(),
        simulated: false,
        sandboxSteps: trace.length,
        toolsUsed: trace.map((t) => t.tool),
      },
    };
  }
}
