export async function chatStatus(env, request = fetch) {
  const upstream = (env.POCKET_SANDBOX_UPSTREAM || "").trim().replace(/\/+$/, "");
  const secret = (env.POCKET_SANDBOX_SECRET || "").trim();
  if (!upstream || !secret) {
    return { status: 503, data: {
      ok: false,
      offline: true,
      error: "unconfigured",
      message: "El proxy del sandbox público aún no está configurado en Vercel.",
    } };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const r = await request(`${upstream}/api/public/status`, {
      method: "GET",
      headers: { "x-pocket-public-key": secret },
      signal: controller.signal,
    });
    const data = await r.json().catch(() => ({ ok: false }));
    return { status: r.status, data };
  } catch {
    return { status: 503, data: {
      ok: false,
      offline: true,
      error: "upstream_unreachable",
      message: "El servidor local de pruebas (bubblewrap) está temporalmente fuera de línea.",
    } };
  } finally {
    clearTimeout(timer);
  }
}
