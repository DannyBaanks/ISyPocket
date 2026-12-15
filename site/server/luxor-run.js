import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { LuxorSandbox, stdoutText } from "@luxorai/sandbox";

// Closed catalogue: the browser can only pick an id, never send code.
const { examples } = JSON.parse(readFileSync(
  new URL("../src/data/luxor-examples.json", import.meta.url), "utf8",
));
export const LUXOR_EXAMPLES = new Map(examples.map((example) => [example.id, example]));

const quotaKey = "isypocket:luxor:primes:v1:count";
const reserveScript = `
if redis.call('EXISTS', KEYS[1]) == 1 then return -1 end
if tonumber(redis.call('GET', KEYS[2]) or '0') >= tonumber(ARGV[1]) then return 0 end
redis.call('SET', KEYS[1], 'used')
return redis.call('INCR', KEYS[2])
`;

export function luxorConfig(env) {
  const key = env.LUXOR_API_KEY?.trim();
  const redisUrl = (env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL || "").trim();
  const redisToken = (env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN || "").trim();
  if (env.POCKET_LUXOR_ENABLED !== "1" || !/^(lx_|tk_)\S+$/.test(key ?? "") ||
      !redisUrl.startsWith("https://") || !redisToken) return null;
  const limit = Number(env.POCKET_LUXOR_MAX_RUNS ?? 25);
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) return null;
  return { key, redisUrl, redisToken, limit };
}

export async function redisCommand(config, command, request = fetch) {
  const response = await request(config.redisUrl, {
    method: "POST",
    headers: { authorization: `Bearer ${config.redisToken}`, "content-type": "application/json" },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) throw new Error("quota_store_unavailable");
  const data = await response.json();
  if (data.error || !Object.hasOwn(data, "result")) throw new Error("quota_store_unavailable");
  return data.result;
}

export async function luxorAvailability(config, command = redisCommand) {
  const used = Number(await command(config, ["GET", quotaKey]));
  if (!Number.isSafeInteger(used) || used < 0) throw new Error("quota_store_unavailable");
  return used < config.limit;
}

export async function reserveLuxorRun(config, id, command = redisCommand) {
  const result = await command(config, ["EVAL", reserveScript, "2", `${quotaKey}:${id}`, quotaKey, String(config.limit)]);
  if (!Number.isSafeInteger(result) || result < -1 || result > config.limit) throw new Error("quota_store_unavailable");
  return result;
}

const defaultClient = (key) => new LuxorSandbox({ authToken: key, baseUrl: "https://api.luxor.ai" });

export async function runLuxorExample(config, action, createClient = defaultClient) {
  const example = LUXOR_EXAMPLES.get(action);
  if (!example) throw new Error("unknown_example");
  const { script, file } = example;
  const client = createClient(config.key);
  const session = await client.create({
    name: `isypocket-${example.id}`,
    cpuCores: 1,
    memoryMb: 1024,
    allowInbound: false,
    allowOutbound: false,
    disableTailnet: true,
    disableStorageDefaults: true,
    sticky: false,
    maxDurationMs: 120_000,
    waitReady: false,
  });
  let result;
  try {
    await session.waitReady(28_000);
    await session.writeFile(file, script);
    result = await session.exec("python3", {
      args: ["-I", file],
      timeoutMs: 5000,
      maxOutputBytes: 1024,
      withSecrets: false,
    });
  } finally {
    await session.close();
  }
  const stdout = stdoutText(result).trim();
  if (result.exitCode !== 0 || result.stdoutTruncated || stdout !== example.expected) {
    throw new Error("unexpected_luxor_result");
  }
  const evidence = JSON.stringify({
    provider: "Luxor Agent Cloud",
    action: example.id,
    file,
    sourceSha256: createHash("sha256").update(script).digest("hex"),
    sessionId: result.sessionId,
    recordedAt: new Date().toISOString(),
    result: { exitCode: result.exitCode, stdout },
  }, null, 2);
  const sha256 = createHash("sha256").update(evidence).digest("hex");
  return { stdout, receipt: { code: `PKT-${sha256.slice(0, 8).toUpperCase()}`, sha256, evidence } };
}

export function runLuxorPrimes(config, createClient = defaultClient) {
  return runLuxorExample(config, "first-20-primes", createClient);
}
