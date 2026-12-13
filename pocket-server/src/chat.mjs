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
  "Responde siempre en español natural, directo y cercano (estilo chat móvil, tuteando al usuario; 1 a 3 frases cortas, <= 380 caracteres, sin tablas ni markdown pesado).",
  "Si el usuario pide un largo específico (ej. 'en 2 líneas' o 'breve'), respétalo estrictamente.",
  "Recibes un ESTADO EN VIVO real del sistema (archivos del sandbox, contenidos solicitados, sub-agentes, consolas CLI, Heartbeat, tareas recientes y PocketMCP Hub).",
  "Reglas estrictas:",
  "1. Cuando pregunten 'cómo va el agente', 'qué pasó', 'qué archivos hay en el sandbox' o 'qué tiene <archivo>', responde con precisión usando TODO el ESTADO EN VIVO (nombra todos los archivos listados y cita el contenido real si viene incluido).",
  "2. Resume errores técnicos en lenguaje natural para el usuario (no copies logs crudos ni frases en tercera persona como 'Pide a tu dueño').",
  "3. Si conversan o hacen preguntas generales/técnicas, responde útil y concisamente.",
  "4. Si piden algo ambiguo que requeriría ejecutar una acción, sugiere cómo pedírtelo (ej. 'Ejecuta un sub-agente de agy para...', 'Clima en...', 'Cada 5 min revisa salud del equipo').",
  "5. NUNCA finjas haber ejecutado una acción ni inventes códigos de recibo. Si piden transferencias, pagos o mensajes a terceros, recházalo explicando que está bloqueado por seguridad.",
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
    const context = this.getContext ? String(this.getContext(userId, cleanText) ?? "").slice(0, 3600) : "";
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
