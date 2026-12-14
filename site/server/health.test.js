import assert from "node:assert/strict";
import test from "node:test";
import health from "../api/health.js";

function response() {
  return {
    setHeader(key, value) { this[key] = value; },
    status(code) { this.code = code; return this; },
    json(data) { this.data = data; return this; },
  };
}

test("health is read-only and never passes upstream details to the browser", async (t) => {
  const original = process.env;
  process.env = {
    POCKET_SANDBOX_UPSTREAM: "https://private.example",
    POCKET_SANDBOX_SECRET: "private",
    POCKET_LUXOR_ENABLED: "1", LUXOR_API_KEY: "lx_private",
    UPSTASH_REDIS_REST_URL: "https://quota.example", UPSTASH_REDIS_REST_TOKEN: "private",
  };
  t.after(() => { process.env = original; });
  let mode = "ready";
  const commands = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url === "https://quota.example") {
      commands.push(JSON.parse(options.body)[0]);
      return Response.json({ result: mode === "full" ? 25 : 0 });
    }
    if (mode === "down") throw new Error("private");
    return Response.json({
      ok: true, enabled: true, sandbox: { available: true }, approvalVersion: mode === "old" ? 0 : 1,
      provider: "private", budget: { exhausted: mode === "empty" },
    });
  });
  const res = response();
  await health({ method: "POST" }, res);
  assert.equal(res.code, 405);
  for (mode of ["ready", "down", "full", "old", "empty"]) {
    await health({ method: "GET" }, res);
    assert.equal(res.code, 200);
    assert.equal(res["Cache-Control"], "no-store");
    assert.deepEqual(res.data, {
      service: "ISyPocket", status: mode === "ready" ? "ok" : "degraded",
      live: { bubblewrap: ["ready", "full"].includes(mode), luxor: mode !== "full" },
      imessage: "linked_senders_only",
    });
  }
  assert.deepEqual(commands, Array(5).fill("GET"));
});
