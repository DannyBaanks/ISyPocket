// Isolated workspace sandbox for the autonomous Nebius/NIM agent.
// Every file access is jailed to `root`, dangerous host commands are refused,
// and secret env vars (API keys, tokens, webhook secrets) are stripped before exec.
import { execFile } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync, statSync, realpathSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_SANDBOX_ROOT = fileURLToPath(new URL("../.sandbox-workspace", import.meta.url));
const MAX_READ_BYTES = 8 * 1024;
const MAX_WRITE_BYTES = 64 * 1024;
const MAX_OUTPUT_CHARS = 4000;

const BLOCKED_CMD_PATTERNS = [
  /(^|[;&|]\s*)sudo\b/i,
  /(^|[;&|]\s*)su(\s|$)/i,
  /\brm\s+-[^\n]*r[^\n]*\s+(\/|~|\$HOME)(\s|$)/i,
  /\bmkfs(\.\w+)?\b/i,
  /\bdd\s+if=/i,
  /\b(shutdown|reboot|poweroff|halt)\b/i,
  /:\(\)\s*\{/,
  /\b(curl|wget)\b[^|\n]*\|\s*(ba)?sh\b/i,
];

const SECRET_ENV_RE = /(KEY|TOKEN|SECRET|PASSWORD|PASS|CREDENTIAL|AUTH|COOKIE|LINQ_|NEBIUS_|NVIDIA_|GITHUB_|POCKET_)/i;

export class SandboxError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

export function cleanSandboxEnv(env = process.env) {
  const out = {};
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) continue;
    if (SECRET_ENV_RE.test(k)) continue;
    out[k] = v;
  }
  out.ISYPOCKET_SANDBOX = "1";
  return out;
}

export class SandboxWorkspace {
  constructor({ root = DEFAULT_SANDBOX_ROOT, timeoutMs = 15_000 } = {}) {
    mkdirSync(root, { recursive: true });
    this.root = realpathSync(root);
    this.timeoutMs = timeoutMs;
  }

  resolveSafe(relPath = ".") {
    const raw = String(relPath ?? ".").trim() || ".";
    if (raw.includes("\0")) throw new SandboxError("bad_path", "Ruta inválida.");
    const candidate = path.resolve(this.root, raw);
    const rel = path.relative(this.root, candidate);
    if (rel.startsWith("..") || path.isAbsolute(rel)) {
      throw new SandboxError("path_escape", "Acceso fuera del sandbox bloqueado.");
    }
    // Check existing ancestor realpath to defeat symlinks pointing outside the jail
    let probe = candidate;
    while (!existsSync(probe) && probe !== this.root) probe = path.dirname(probe);
    const realProbe = realpathSync(probe);
    const realRel = path.relative(this.root, realProbe);
    if (realRel.startsWith("..") || path.isAbsolute(realRel)) {
      throw new SandboxError("symlink_escape", "Symlink fuera del sandbox bloqueado.");
    }
    return candidate;
  }

  ls(relPath = ".") {
    const dir = this.resolveSafe(relPath);
    const entries = readdirSync(dir, { withFileTypes: true }).slice(0, 50).map((d) => {
      const full = path.join(dir, d.name);
      let size = 0;
      try { size = statSync(full).size; } catch {}
      return { name: d.name, type: d.isDirectory() ? "dir" : "file", size };
    });
    return { path: path.relative(this.root, dir) || ".", entries };
  }

  read(relPath) {
    const file = this.resolveSafe(relPath);
    const st = statSync(file);
    if (st.isDirectory()) throw new SandboxError("is_dir", "La ruta es un directorio.");
    const buf = readFileSync(file);
    const truncated = buf.length > MAX_READ_BYTES;
    return {
      path: path.relative(this.root, file),
      content: buf.subarray(0, MAX_READ_BYTES).toString("utf8"),
      truncated,
      bytes: buf.length,
    };
  }

  write(relPath, content) {
    const file = this.resolveSafe(relPath);
    const text = String(content ?? "");
    if (Buffer.byteLength(text, "utf8") > MAX_WRITE_BYTES) {
      throw new SandboxError("too_large", `Archivo excede el límite de ${MAX_WRITE_BYTES} bytes.`);
    }
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text, "utf8");
    return { path: path.relative(this.root, file), bytes: Buffer.byteLength(text, "utf8") };
  }

  exec(command) {
    const cmd = String(command ?? "").trim();
    if (!cmd) throw new SandboxError("empty_cmd", "Comando vacío.");
    for (const re of BLOCKED_CMD_PATTERNS) {
      if (re.test(cmd)) throw new SandboxError("blocked_cmd", "Comando bloqueado por política del sandbox.");
    }
    return new Promise((resolve) => {
      execFile(
        "/bin/bash",
        ["-lc", cmd],
        { cwd: this.root, env: cleanSandboxEnv(), timeout: this.timeoutMs, maxBuffer: 256 * 1024 },
        (err, stdout, stderr) => {
          const out = String(stdout ?? "").slice(0, MAX_OUTPUT_CHARS);
          const errOut = String(stderr ?? "").slice(0, MAX_OUTPUT_CHARS);
          const exitCode = err ? (typeof err.code === "number" ? err.code : 1) : 0;
          resolve({
            ok: exitCode === 0,
            exitCode,
            timedOut: Boolean(err?.killed),
            stdout: out.trim(),
            stderr: errOut.trim(),
          });
        },
      );
    });
  }
}
