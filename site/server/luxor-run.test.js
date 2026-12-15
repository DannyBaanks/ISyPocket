import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import test from "node:test";
import { LUXOR_EXAMPLES, luxorAvailability, luxorConfig, reserveLuxorRun, runLuxorExample, runLuxorPrimes } from "./luxor-run.js";

const env = {
  POCKET_LUXOR_ENABLED: "1",
  LUXOR_API_KEY: "lx_test",
  UPSTASH_REDIS_REST_URL: "https://example.com",
  UPSTASH_REDIS_REST_TOKEN: "fixture",
};
const config = luxorConfig(env);

test("configuration requires an explicit opt-in, token, quota store and a bounded cap", () => {
  assert.equal(luxorConfig({ ...env, POCKET_LUXOR_ENABLED: "0" }), null);
  assert.equal(luxorConfig({ ...env, LUXOR_API_KEY: "unrelated" }), null);
  assert.equal(luxorConfig({ ...env, UPSTASH_REDIS_REST_TOKEN: "" }), null);
  assert.equal(luxorConfig({ ...env, POCKET_LUXOR_MAX_RUNS: "100" }), null);
  assert.equal(config.limit, 25);
});

test("a sandbox is locked down, executes the fixed script and closes even after errors", async () => {
  let closed = 0;
  const output = "2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71\n639";
  const client = (key) => {
    assert.equal(key, "lx_test");
    return {
      async create(options) {
        assert.equal(options.allowInbound, false);
        assert.equal(options.allowOutbound, false);
        assert.equal(options.disableTailnet, true);
        assert.equal(options.disableStorageDefaults, true);
        assert.equal(options.maxDurationMs, 120_000);
        return {
          async waitReady() {},
          async writeFile(file, script) {
            assert.equal(file, "primos.py");
            assert.match(script, /print\(sum\(primes\)\)/);
          },
          async exec(command, options) {
            assert.equal(command, "python3");
            assert.deepEqual(options.args, ["-I", "primos.py"]);
            assert.equal(options.withSecrets, false);
            return { exitCode: 0, sessionId: "luxor-fixture", stdout: Buffer.from(output) };
          },
          async close() { closed++; },
        };
      },
    };
  };
  const run = await runLuxorPrimes(config, client);
  assert.equal(closed, 1);
  assert.equal(run.stdout, output);
  assert.equal(run.receipt.sha256, createHash("sha256").update(run.receipt.evidence).digest("hex"));
  assert.equal(JSON.parse(run.receipt.evidence).sessionId, "luxor-fixture");
  await assert.rejects(runLuxorPrimes(config, () => ({
    async create() {
      return {
        async waitReady() { throw new Error("fixture failure"); },
        async close() { closed++; },
      };
    },
  })), /fixture failure/);
  assert.equal(closed, 2);
});

test("a reservation checks the approval and global limit in one Redis command", async () => {
  const id = randomUUID();
  const command = async (target, body) => {
    assert.equal(target, config);
    assert.equal(body[0], "EVAL");
    assert.equal(body[2], "2");
    assert.equal(body[3], body[4] + ":" + id);
    assert.equal(body[5], "25");
    return -1;
  };
  assert.equal(await reserveLuxorRun(config, id, command), -1);
  assert.equal(await luxorAvailability(config, async () => "25"), false);
  await assert.rejects(reserveLuxorRun(config, id, async () => undefined), /quota_store_unavailable/);
});

function fakeClient(stdout, seen = {}) {
  return () => ({
    async create(options) {
      seen.name = options.name;
      return {
        async waitReady() {},
        async writeFile(file, script) { seen.file = file; seen.script = script; },
        async exec(command, options) {
          seen.args = options.args;
          return { exitCode: 0, sessionId: "luxor-fixture", stdout: Buffer.from(stdout) };
        },
        async close() { seen.closed = true; },
      };
    },
  });
}

test("every catalogue example runs its own fixed script and checks its exact output", async () => {
  assert.ok(LUXOR_EXAMPLES.size >= 4);
  for (const example of LUXOR_EXAMPLES.values()) {
    const seen = {};
    const run = await runLuxorExample(config, example.id, fakeClient(example.expected, seen));
    assert.equal(seen.file, example.file);
    assert.equal(seen.script, example.script);
    assert.deepEqual(seen.args, ["-I", example.file]);
    assert.equal(seen.closed, true);
    assert.equal(JSON.parse(run.receipt.evidence).action, example.id);
    assert.ok(example.script.split("\n").length > 4, `${example.id} keeps its line breaks`);
  }
});

test("unknown examples and unexpected output are refused", async () => {
  await assert.rejects(runLuxorExample(config, "rm -rf /", fakeClient("")), /unknown_example/);
  await assert.rejects(runLuxorExample(config, "fibonacci", fakeClient("0, 1\n2")), /unexpected_luxor_result/);
});
