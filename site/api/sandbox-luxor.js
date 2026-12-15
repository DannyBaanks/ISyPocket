import { LUXOR_EXAMPLES, luxorAvailability, luxorConfig, reserveLuxorRun, runLuxorExample } from "../server/luxor-run.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!["GET", "POST"].includes(req.method)) return res.status(405).json({ error: "method_not_allowed" });

  const config = luxorConfig(process.env);
  if (!config) return res.status(503).json({ available: false, error: "unconfigured" });

  try {
    if (req.method === "GET") {
      return res.status(200).json({ available: await luxorAvailability(config) });
    }
    if (!req.headers["content-type"]?.startsWith("application/json")) {
      return res.status(415).json({ error: "unsupported_content_type" });
    }
    let body;
    try {
      body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    } catch {
      return res.status(400).json({ error: "bad_json" });
    }
    if (!LUXOR_EXAMPLES.has(body?.action) || body.approve !== true ||
        typeof body.id !== "string" || !/^[a-f0-9-]{36}$/.test(body.id)) {
      return res.status(400).json({ error: "invalid_approval" });
    }
    const reserved = await reserveLuxorRun(config, body.id);
    if (reserved === -1) return res.status(409).json({ error: "approval_used" });
    if (reserved === 0) return res.status(429).json({ error: "run_quota_exhausted" });
    return res.status(200).json(await runLuxorExample(config, body.action));
  } catch {
    return res.status(503).json({ available: false, error: "luxor_unavailable" });
  }
}
