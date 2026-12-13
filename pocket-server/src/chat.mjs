// ConversationalResponder: turns ISyPocket into a natural, context-aware
// conversational AI agent over iMessage (backed by Nebius Token Factory or
// any OpenAI-compatible fixture like NVIDIA NIM).
// When the closed-catalogue planner doesn't match a direct action (greetings,
// follow-up questions like "Cómo va el agente?", explanations, clarifications),
// this responder answers naturally in Spanish using a live snapshot of tasks,
// sub-agents, consoles, Heartbeat watches, and sandbox files — without ever
// executing unapproved side effects or inventing receipts.

function clip(text, max = 450) {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  return clean.length > max ? clean.slice(0, max - 1) + "…" : clean;
}

const SYSTEM_PROMPT = [
  "Eres ISyPocket, el asistente personal conversacional del usuario por iMessage.",
  "Responde siempre en español natural, directo y amigable (estilo chat móvil: 1 a 4 frases cortas, <= 420 caracteres, sin tablas markdown largas).",
  "Tienes un resumen en vivo del estado real del sistema (sub-agentes, consolas CLI, Heartbeat, tareas recientes, archivos del sandbox y PocketMCP Hub).",
  "Reglas estrictas:",
  "1. Si preguntan 'cómo va el agente', 'qué pasó', 'ya terminó', 'qué archivos hay', etc., responde con precisión usando el ESTADO EN VIVO proporcionado.",
  "2. Si preguntan algo general o conversan ('hola', 'qué puedes hacer', dudas técnicas), responde útilmente como un asistente inteligente.",
  "3. Si piden algo ambiguo que requeriría ejecutar una acción, sugiere exactamente cómo pedírtelo (ej. 'Lanza un sub-agente de codex para...', 'Clima en...', 'Cada 5 min revisa salud del equipo').",
  "4. NUNCA finjas haber ejecutado una acción ni inventes códigos de recibo. Si piden transferencias bancarias, pagos o mandar mensajes a terceros, recházalo amablemente explicando que está bloqueado por seguridad.",
].join("\n");

export class ConversationalResponder {
  constructor({
    apiKey = null,
    model = null,
    baseUrl = "https://api.tokenfactory.nebius.com/v1",
    extraBody = null,
    providerName = "nebius",
    fetchImpl = fetch,
    timeoutMs = 12_000,
    maxTokens = 240,
    maxHistory = 10,
    getContext = null, // (userId) => compact string
    replyRunner = null, // optional test hook ({ messages, userId, text, context }) => string
  } = {}) {
    Object.assign(this, { apiKey, model, baseUrl, extraBody, providerName, fetchImpl, timeoutMs, maxTokens, maxHistory, getContext, replyRunner });
    this.history = new Map(); // userId -> [{ role, content }]
  }

  /** Record a completed task/reply turn so follow-up questions have conversation continuity. */
  remember(userId, role, text) {
    if (!userId || !text) return;
    const list = this.history.get(userId) ?? [];
    list.push({ role, content: clip(text, 300) });
    while (list.length > this.maxHistory) list.shift();
    this.history.set(userId, list);
  }

  async reply({ userId, text }) {
    const cleanText = String(text ?? "").trim().slice(0, 600);
    const context = this.getContext ? String(this.getContext(userId) ?? "").slice(0, 2200) : "";
    const past = this.history.get(userId) ?? [];

    const messages = [
      { role: "system", content: context ? `${SYSTEM_PROMPT}\n\nESTADO EN VIVO:\n${context}` : SYSTEM_PROMPT },
      ...past,
      { role: "user", content: cleanText },
    ];

    let answer;
    if (this.replyRunner) {
      answer = await this.replyRunner({ messages, userId, text: cleanText, context });
    } else if (!this.apiKey || !this.model) {
      answer = context
        ? `Estado actual: ${clip(context, 320)}`
        : "Estoy listo. Puedo ayudarte con PocketMCP Hub, Heartbeat, sub-agentes (codex/claude/agy) o consultas generales.";
    } else {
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
            temperature: 0.4,
            ...(this.extraBody ?? {}),
            messages,
          }),
        });
        if (!res.ok) throw new Error(`${this.providerName} HTTP ${res.status}`);
        const body = await res.json();
        answer = String(body?.choices?.[0]?.message?.content ?? "").trim();
      } finally {
        clearTimeout(timer);
      }
    }

    const finalReply = clip(answer || "Entendido. ¿En qué te ayudo ahora?", 450);
    this.remember(userId, "user", cleanText);
    this.remember(userId, "assistant", finalReply);
    return finalReply;
  }
}
