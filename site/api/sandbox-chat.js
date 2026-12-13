// Vercel Serverless Proxy -> ISyPocket Public Bubblewrap Sandbox chat
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    return res.status(405).json({ error: "method_not_allowed" });
  }

  const upstream = (process.env.PUBLIC_SANDBOX_UPSTREAM || "").trim().replace(/\/+$/, "");
  const secret = (process.env.PUBLIC_SANDBOX_SECRET || "").trim();
  if (!upstream || !secret) {
    return res.status(503).json({
      error: "unconfigured",
      message: "El proxy del sandbox público aún no está configurado en Vercel.",
    });
  }

  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
  const message = String(body.message || "").trim();
  if (!message) {
    return res.status(400).json({ error: "empty_message", message: "Escribe un mensaje para el agente." });
  }
  if (message.length > 1200) {
    return res.status(400).json({ error: "message_too_long", message: "Máximo 1200 caracteres por mensaje." });
  }

  const fwd = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "visitor").split(",")[0].trim();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 48_000);

  try {
    const r = await fetch(`${upstream}/api/public/chat`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-pocket-public-key": secret,
        "x-forwarded-for": fwd,
      },
      body: JSON.stringify({
        sessionId: body.sessionId,
        message,
        history: Array.isArray(body.history) ? body.history.slice(-6) : [],
      }),
      signal: controller.signal,
    });
    const data = await r.json().catch(() => ({ error: "bad_upstream_json" }));
    return res.status(r.status).json(data);
  } catch (err) {
    const isAbort = err?.name === "AbortError";
    return res.status(isAbort ? 504 : 503).json({
      error: isAbort ? "timeout" : "upstream_unreachable",
      message: isAbort
        ? "El agente tardó demasiado en responder. Intenta con una tarea más corta."
        : "No se pudo conectar al sandbox bubblewrap en el host en este momento.",
    });
  } finally {
    clearTimeout(timer);
  }
}
