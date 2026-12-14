import { chatStatus } from "../server/chat-status.js";
import { luxorAvailability, luxorConfig } from "../server/luxor-run.js";

// Public liveness and demo availability. Never return upstream payloads or credentials.
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return res.status(405).json({ error: "method_not_allowed" });

  const config = luxorConfig(process.env);
  const [chat, luxor] = await Promise.all([
    chatStatus(process.env),
    config ? luxorAvailability(config).catch(() => false) : false,
  ]);
  const data = chat.data;
  const bubblewrap = Boolean(chat.status === 200 && data?.ok && data.enabled &&
    data.sandbox?.available && data.approvalVersion === 1 && !data.budget?.exhausted);
  return res.status(200).json({
    service: "ISyPocket",
    status: bubblewrap && luxor ? "ok" : "degraded",
    live: { bubblewrap, luxor },
    imessage: "linked_senders_only",
  });
}
