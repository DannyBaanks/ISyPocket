// Diagnóstico integral de ISyPocket pocket-server (`npm run doctor`).
// Nunca imprime secretos; reporta estado real y el comando exacto si falta algo.
import { execFileSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import net from "node:net";
import { loadLocalEnv, LOCAL_ENV } from "../src/env.mjs";
import { LINQ_API_BASE } from "../src/linq.mjs";
import { defaultMcpSocket } from "../src/mcp.mjs";
import { RsaApprovalVault, DEFAULT_VAULT_FILE } from "../src/vault.mjs";
import { DEFAULT_SANDBOX_ROOT } from "../src/sandbox.mjs";

const loaded = loadLocalEnv();
const env = process.env;
const port = Number(env.POCKET_PORT ?? 8787);

function checkBin(cmd, args = ["--version"]) {
  try {
    const out = execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 4000 }).trim();
    return { ok: true, detail: out.split("\n")[0].slice(0, 60) };
  } catch {
    return { ok: false, detail: "no encontrado" };
  }
}

function checkPortFree(p) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(false));
    srv.once("listening", () => { srv.close(() => resolve(true)); });
    srv.listen(p, "127.0.0.1");
  });
}

function row(status, label, detail) {
  const tag = status === "OK" ? "[ OK ]" : status === "WARN" ? "[WARN]" : "[FAIL]";
  console.log(`${tag} ${label.padEnd(22)} ${detail}`);
}

console.log("\n=== ISyPocket Doctor ===\n");

const nodeMajor = Number(process.versions.node.split(".")[0]);
row(nodeMajor >= 20 ? "OK" : "FAIL", "Node.js", process.version);

const cf = checkBin("cloudflared");
row(cf.ok ? "OK" : "FAIL", "cloudflared", cf.ok ? cf.detail : "falta -> bash scripts/install-reqs.sh");

const linqCli = checkBin("linq", ["--version"]);
row(linqCli.ok ? "OK" : "WARN", "@linqapp/cli", linqCli.ok ? linqCli.detail : "opcional -> npm install -g @linqapp/cli");

if (existsSync(LOCAL_ENV)) {
  const mode = (statSync(LOCAL_ENV).mode & 0o777).toString(8);
  row(mode === "600" ? "OK" : "WARN", ".linq.env", `modo ${mode} · claves cargadas: ${loaded.join(", ") || "(ninguna)"}`);
} else {
  row("WARN", ".linq.env", "no existe todavía -> npm run setup");
}

const free = await checkPortFree(port);
row(free ? "OK" : "WARN", `Puerto 127.0.0.1:${port}`, free ? "libre para arrancar" : "ocupado (puede ser pocket-server ya corriendo u otro servicio)");

// Linq connectivity
if (env.LINQ_API_KEY) {
  try {
    const r = await fetch(`${LINQ_API_BASE}/v3/phonenumbers`, { headers: { authorization: `Bearer ${env.LINQ_API_KEY}` } });
    if (r.ok) {
      const body = await r.json().catch(() => ({}));
      const nums = (body.phone_numbers ?? []).map((p) => p.phone_number).join(", ") || "(sin número)";
      row("OK", "Linq API", `conectado · número(s): ${nums}`);
    } else {
      row("FAIL", "Linq API", `HTTP ${r.status} (revisa LINQ_API_KEY)`);
    }
  } catch {
    row("FAIL", "Linq API", "error de red");
  }
  row(env.POCKET_OWNER_HANDLE ? "OK" : "FAIL", "POCKET_OWNER_HANDLE", env.POCKET_OWNER_HANDLE || "falta -> npm run setup");
  row(env.LINQ_WEBHOOK_SECRET ? "OK" : "WARN", "LINQ_WEBHOOK_SECRET", env.LINQ_WEBHOOK_SECRET ? "configurado" : "falta -> npm run subscribe -- https://<tunel>/webhooks/linq");
} else {
  row("WARN", "Linq API", "sin LINQ_API_KEY (correrá en modo mock) -> npm run setup");
}

// Planner connectivity
if (env.NEBIUS_API_KEY && env.NEBIUS_MODEL && env.NEBIUS_ALLOW_SPEND === "1") {
  try {
    const r = await fetch("https://api.tokenfactory.nebius.com/v1/models", { headers: { authorization: `Bearer ${env.NEBIUS_API_KEY}` } });
    row(r.ok ? "OK" : "FAIL", "Planner Nebius", r.ok ? `activo (${env.NEBIUS_MODEL})` : `HTTP ${r.status}`);
  } catch {
    row("FAIL", "Planner Nebius", "error de red");
  }
} else if (env.NVIDIA_API_KEY && env.POCKET_NVIDIA_FIXTURE === "1") {
  row("OK", "Planner (fixture)", `NVIDIA NIM (${env.POCKET_NVIDIA_MODEL || "nvidia/nemotron-3.5-lightning-30b-a3b"})`);
} else {
  const note = env.NEBIUS_API_KEY && env.NEBIUS_ALLOW_SPEND !== "1" ? "NEBIUS_ALLOW_SPEND=0 (pausado)" : "modo mock por palabras clave";
  row("WARN", "Planner LLM", note);
}

// Connectors
const sockPath = defaultMcpSocket(env);
if (env.POCKET_MCP === "1") {
  row(existsSync(sockPath) ? "OK" : "FAIL", "ISyMCP Hub", existsSync(sockPath) ? `socket listo (${sockPath})` : `socket no encontrado (${sockPath})`);
} else {
  row("WARN", "ISyMCP Hub", `apagado (socket ${existsSync(sockPath) ? "disponible" : "no presente"})`);
}

if (env.GITHUB_TOKEN) {
  try {
    const r = await fetch("https://api.github.com/user", {
      headers: { accept: "application/vnd.github+json", authorization: `Bearer ${env.GITHUB_TOKEN}`, "user-agent": "ISyPocket/0.2" },
    });
    const u = await r.json().catch(() => ({}));
    row(r.ok ? "OK" : "FAIL", "GitHub REST", r.ok ? `conectado como @${u.login}` : `HTTP ${r.status}`);
  } catch {
    row("FAIL", "GitHub REST", "error de red");
  }
} else if (env.POCKET_MCP === "1") {
  row("OK", "GitHub", `vía ISyMCP Hub${env.POCKET_GITHUB_REPO ? ` · repo default: ${env.POCKET_GITHUB_REPO}` : ""}`);
} else {
  row("WARN", "GitHub", "sin GITHUB_TOKEN ni ISyMCP Hub -> opcional en npm run setup");
}

if (existsSync(DEFAULT_VAULT_FILE)) {
  const vault = new RsaApprovalVault({ vaultFile: DEFAULT_VAULT_FILE });
  const vst = vault.status();
  row(
    vst.configured && !vst.expired ? "OK" : "WARN",
    "Bóveda RSA-2048",
    vst.configured
      ? (vst.expired ? `frase VENCIDA (rotación ${vst.rotateDays}d) -> npm run setup` : `activa · ${vst.daysRemaining}d restantes · fp ${vst.rsaKeyFingerprint}`)
      : `llaves listas (fp ${vst.rsaKeyFingerprint}) · falta frase -> npm run setup`,
  );
} else {
  row("WARN", "Bóveda RSA-2048", "sin configurar todavía -> npm run setup");
}
row("OK", "Sandbox workspace", env.POCKET_SANDBOX_ROOT || DEFAULT_SANDBOX_ROOT);

console.log("");
