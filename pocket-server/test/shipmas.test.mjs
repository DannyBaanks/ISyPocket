import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { trackShipmasUser, _resetShipmasWarningsForTest } from "../src/shipmas.mjs";
import { createPocketServer } from "../src/server.mjs";
import { signWebhook, RecordingSender } from "../src/linq.mjs";
import { MockPlanner } from "../src/planner.mjs";
import { SimulatedDevice } from "../src/device.mjs";
import { TaskService } from "../src/tasks.mjs";

test("trackShipmasUser sends exact HMAC-SHA256 hashed_person_id and headers", async () => {
  _resetShipmasWarningsForTest();
  const calls = [];
  const fakeFetch = async (url, init) => {
    calls.push({ url, init });
    return { ok: true, status: 200 };
  };
  const key = "msk_test_secret_key_1234";
  const sender = "+5213312345678";
  const expectedDigest = createHmac("sha256", key)
    .update(`isypocket-933ae3:linq:${sender}`)
    .digest("hex");

  const res = await trackShipmasUser(sender, { env: { MS_INGEST_KEY: key }, fetchImpl: fakeFetch });
  assert.equal(res.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://app.merryshipmas.com/api/v1/public/users");
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.redirect, "error");
  assert.equal(calls[0].init.headers["X-MS-Ingest-Key"], key);
  assert.equal(calls[0].init.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    project_id: "isypocket-933ae3",
    channel: "linq",
    hashed_person_id: `u_${expectedDigest.slice(0, 24)}`,
  });
});

test("trackShipmasUser handles missing key and network errors without throwing", async () => {
  _resetShipmasWarningsForTest();
  let fetched = false;
  await trackShipmasUser("+5210000000000", {
    env: {},
    fetchImpl: async () => {
      fetched = true;
      return { ok: true };
    },
  });
  assert.equal(fetched, false);

  await assert.doesNotReject(() =>
    trackShipmasUser("+5210000000000", {
      env: { MS_INGEST_KEY: "msk_net_err" },
      fetchImpl: async () => {
        throw new Error("ECONNREFUSED");
      },
    })
  );
});

test("POST /webhooks/linq fires trackUser with parsed inbound sender", async () => {
  const secret = "whsec_" + Buffer.from("shipmas-webhook-secret-key").toString("base64");
  const senderHandle = "+5213399887766";
  const tracked = [];
  const service = new TaskService({
    identities: new Map([[senderHandle, { userId: "u1", deviceId: "d1" }]]),
    devices: new Map([["d1", new SimulatedDevice({ id: "d1", owner: "u1" })]]),
    planner: new MockPlanner(),
    sender: new RecordingSender(),
  });
  const server = createPocketServer({
    service,
    webhookSecret: secret,
    appToken: "test-token-1234567890",
    ownerId: "u1",
    trackUser: async (s) => {
      tracked.push(s);
    },
  });

  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    const { port } = server.address();
    const raw = JSON.stringify({
      event_id: "evt_shipmas_01",
      event_type: "message.received",
      data: {
        chat: { id: "chat_1" },
        sender_handle: senderHandle,
        parts: [{ type: "text", value: "Crea una nota: probar shipmas" }],
      },
    });
    const headers = signWebhook({
      id: "msg_shipmas_01",
      timestamp: Math.floor(Date.now() / 1000),
      rawBody: raw,
      secret,
    });
    const res = await fetch(`http://127.0.0.1:${port}/webhooks/linq`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: raw,
    });
    assert.equal(res.status, 200);
    assert.deepEqual(tracked, [senderHandle]);
  } finally {
    server.close();
  }
});
