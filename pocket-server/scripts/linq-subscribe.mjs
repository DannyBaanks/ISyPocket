// Registers this server's public HTTPS URL as a Linq webhook for message.received.
// Run it yourself:  node scripts/linq-subscribe.mjs https://<your-tunnel>/webhooks/linq
// Needs LINQ_API_KEY (in your shell or in .linq.env). The signing secret Linq returns is
// written to .linq.env (mode 600) and is NOT printed.
import { LINQ_API_BASE } from "../src/linq.mjs";
import { loadLocalEnv, setLocalEnv, LOCAL_ENV } from "../src/env.mjs";

loadLocalEnv();
const target = process.argv[2];
const apiKey = process.env.LINQ_API_KEY;
if (!apiKey) { console.error("Set LINQ_API_KEY first (export it, or put LINQ_API_KEY=... in .linq.env)."); process.exit(1); }
if (!target || !/^https:\/\/[^/]+\/webhooks\/linq$/.test(target)) {
  console.error("Usage: node scripts/linq-subscribe.mjs https://<public-host>/webhooks/linq");
  process.exit(1);
}

const res = await fetch(`${LINQ_API_BASE}/v3/webhook-subscriptions`, {
  method: "POST",
  headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
  body: JSON.stringify({ subscribed_events: ["message.received"], target_url: target }),
});
const body = await res.json().catch(() => ({}));
if (!res.ok) { console.error(`Linq answered HTTP ${res.status}.`); process.exit(1); }
if (!body.signing_secret) { console.error("Subscription created but no signing secret came back."); process.exit(1); }
setLocalEnv("LINQ_WEBHOOK_SECRET", body.signing_secret);
console.log(`Webhook subscription ${body.id} active=${body.is_active}. Signing secret saved to ${LOCAL_ENV}.`);
