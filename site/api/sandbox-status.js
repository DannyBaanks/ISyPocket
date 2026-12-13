// Vercel Serverless Proxy -> ISyPocket Public Bubblewrap Sandbox status
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    return res.status(405).json({ error: "method_not_allowed" });
  }

  const upstream = (process.env.POCKET_SANDBOX_UPSTREAM || "").trim().replace(/\/+$/, "");
  const secret = (process.env.POCKET_SANDBOX_SECRET || "").trim();
  if (!upstream || !secret) {
    return res.status(503).json({
      ok: false,
      offline: true,
      error: "unconfigured",
      message: "El proxy del sandbox público aún no está configurado en Vercel.",
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const r = await fetch(`${upstream}/api/public/status`, {
      method: "GET",
      headers: { "x-pocket-public-key": secret },
      signal: controller.signal,
    });
    const data = await r.json().catch(() => ({ ok: false }));
    return res.status(r.status).json(data);
  } catch {
    return res.status(503).json({
      ok: false,
      offline: true,
      error: "upstream_unreachable",
      message: "El servidor local de pruebas (bubblewrap) está temporalmente fuera de línea.",
    });
  } finally {
    clearTimeout(timer);
  }
}
