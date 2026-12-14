// Asistente interactivo de configuración para ISyPocket pocket-server.
// Cada persona configura sus propias cuentas (Linq, Nebius/NIM, GitHub/ISyMCP).
// Guarda en .linq.env (permisos 600, ignorado por git) y NUNCA imprime claves.
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { existsSync } from "node:fs";
import { loadLocalEnv, setLocalEnv, LOCAL_ENV } from "../src/env.mjs";
import { defaultMcpSocket } from "../src/mcp.mjs";
import { RsaApprovalVault, DEFAULT_VAULT_FILE } from "../src/vault.mjs";

const loaded = loadLocalEnv();
const rl = readline.createInterface({ input, output });

function mask(val) {
  if (!val) return "(no configurada)";
  return `configurada (${val.length} chars)`;
}

async function ask(label, current, { secret = false, defaultValue = "" } = {}) {
  const hint = current ? (secret ? mask(current) : current) : (defaultValue || "Enter para omitir");
  const ans = (await rl.question(`${label} [${hint}]: `)).trim();
  if (ans) return ans;
  return current || defaultValue;
}

try {
  console.log("\n=== ISyPocket — Asistente de Conexiones ===");
  console.log(`Archivo destino: ${LOCAL_ENV} (permisos 600, ignorado por git)`);
  if (loaded.length) console.log(`Variables ya presentes: ${loaded.join(", ")}\n`);

  console.log("1) Linq (iMessage real)");
  console.log("   ¿No tienes API key? Corre `linq signup` y luego `linq tokens show`,");
  console.log("   o créala en https://dashboard.linqapp.com/api-tooling/");
  const linqKey = await ask("   LINQ_API_KEY", process.env.LINQ_API_KEY, { secret: true });
  const ownerHandle = await ask("   Tu número de iPhone E.164 (ej. +525615009116)", process.env.POCKET_OWNER_HANDLE);
  if (linqKey) setLocalEnv("LINQ_API_KEY", linqKey);
  if (ownerHandle) setLocalEnv("POCKET_OWNER_HANDLE", ownerHandle);

  console.log("\n2) Planificador compatible con OpenAI");
  const model = await ask("   POCKET_OPENAI_MODEL", process.env.POCKET_OPENAI_MODEL);
  if (model) {
    const base = await ask("   POCKET_OPENAI_BASE_URL", process.env.POCKET_OPENAI_BASE_URL, { defaultValue: "https://api.openai.com/v1" });
    const key = await ask("   POCKET_OPENAI_API_KEY", process.env.POCKET_OPENAI_API_KEY, { secret: true });
    setLocalEnv("POCKET_OPENAI_MODEL", model);
    setLocalEnv("POCKET_OPENAI_BASE_URL", base);
    if (key) setLocalEnv("POCKET_OPENAI_API_KEY", key);
  }

  console.log("\n3) Conectores MCP y GitHub (allowlist cerrada, sin shell)");
  const sockPath = defaultMcpSocket();
  const hasHub = existsSync(sockPath);
  console.log(`   Socket ISyMCP Hub (${sockPath}): ${hasHub ? "DETECTADO" : "no detectado"}`);
  const useMcp = await ask("   ¿Activar ISyMCP Hub local? (1=sí, 0=no)", process.env.POCKET_MCP, { defaultValue: hasHub ? "1" : "0" });
  setLocalEnv("POCKET_MCP", useMcp === "1" ? "1" : "0");

  const ghToken = await ask("   GITHUB_TOKEN personal (opcional si usas ISyMCP Hub)", process.env.GITHUB_TOKEN, { secret: true });
  if (ghToken) setLocalEnv("GITHUB_TOKEN", ghToken);
  const ghRepo = await ask("   Repo GitHub por defecto owner/repo (ej. tu-usuario/mi-repo)", process.env.POCKET_GITHUB_REPO);
  if (ghRepo) setLocalEnv("POCKET_GITHUB_REPO", ghRepo);

  const autoReads = await ask("   ¿Auto-responder consultas de solo lectura sin pedir toque? (1=sí, 0=no)", process.env.POCKET_AUTO_APPROVE_READS, { defaultValue: "1" });
  setLocalEnv("POCKET_AUTO_APPROVE_READS", autoReads === "1" ? "1" : "0");

  console.log("\n4) Puerto local del servidor");
  const port = await ask("   POCKET_PORT", process.env.POCKET_PORT, { defaultValue: "8787" });
  setLocalEnv("POCKET_PORT", port);

  console.log("\n5) Bóveda RSA-2048 + Frase Secreta (autoriza escrituras y modo YOLO desde iMessage)");
  const vault = new RsaApprovalVault({ vaultFile: DEFAULT_VAULT_FILE });
  const vst = vault.status();
  console.log(`   Estado actual: ${vst.configured ? (vst.expired ? "VENCIDA" : `activa (${vst.daysRemaining} días restantes, rotación cada ${vst.rotateDays}d)`) : "sin frase"} · RSA fp: ${vst.rsaKeyFingerprint}`);
  const phrase = await ask("   Nueva frase secreta (>= 4 chars, Enter para conservar)", vst.configured ? "****" : "", { secret: true });
  if (phrase && phrase !== "****") {
    const days = await ask("   ¿Cada cuántos días quieres renovar tu frase secreta?", String(vst.rotateDays), { defaultValue: "7" });
    const updated = vault.configurePassphrase({ passphrase: phrase, rotateDays: Number(days) || 7 });
    console.log(`   OK: frase guardada solo como hash scrypt · rotación cada ${updated.rotateDays} días (vence ${updated.expiresAt.slice(0, 10)})`);
  }

  console.log("\n================================================================");
  console.log("  Configuración guardada en .linq.env (modo 600, sin mostrar claves).");
  console.log("  Siguientes comandos (copia y pega):");
  console.log("================================================================");
  console.log("  1) Verificar estado y número de Linq:");
  console.log("       npm run doctor");
  console.log("  2) Abrir túnel HTTPS (Terminal 1):");
  console.log(`       cloudflared tunnel --url http://127.0.0.1:${port}`);
  console.log("  3) Registrar webhook (Terminal 2, copia la URL https del paso 2):");
  console.log("       npm run subscribe -- https://<tu-tunel>.trycloudflare.com/webhooks/linq");
  console.log("  4) Arrancar ISyPocket:");
  console.log("       npm start");
  console.log("================================================================\n");
} finally {
  rl.close();
}
