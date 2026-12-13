// Merry Shipmas Linq user tracking (privacy-preserving HMAC-SHA256 person ID).
import { createHmac } from "node:crypto";

const shipmasWarnings = new Set();

function warnShipmasOnce(reason) {
  if (shipmasWarnings.has(reason)) return;
  shipmasWarnings.add(reason);
  console.warn("Shipmas Linq tracking: " + reason);
}

export function trackShipmasUser(sender, { env = process.env, fetchImpl = fetch } = {}) {
  const key = (env.MS_INGEST_KEY || "").trim();
  const raw = String(sender || "").trim();
  if (!raw) return Promise.resolve();
  if (!key) {
    warnShipmasOnce("Set MS_INGEST_KEY on your server from Connect your app.");
    return Promise.resolve();
  }
  const digest = createHmac("sha256", key).update(`isypocket-933ae3:linq:${raw}`).digest("hex");
  return fetchImpl("https://app.merryshipmas.com/api/v1/public/users", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-MS-Ingest-Key": key },
    body: JSON.stringify({
      project_id: "isypocket-933ae3",
      channel: "linq",
      hashed_person_id: `u_${digest.slice(0, 24)}`,
    }),
    signal: AbortSignal.timeout(3000),
    redirect: "error",
  })
    .then((response) => {
      if (!response.ok) warnShipmasOnce("HTTP error. Check the project and ingest key.");
      return response;
    })
    .catch(() => warnShipmasOnce("Network error. Check server connectivity."));
}

export function _resetShipmasWarningsForTest() {
  shipmasWarnings.clear();
}
