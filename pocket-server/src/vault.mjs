// Cryptographic approval vault for ISyPocket:
//  - RSA-2048 OAEP (SHA-256) envelope between the inbound Linq handler and the verifier
//  - Secret passphrase stored ONLY as a salted scrypt hash (never plaintext, never logged)
//  - Configurable rotation period (e.g. every 7 days) + expiration enforcement
//  - Single-use nonces (anti-replay) + timestamp window + 3-strike temporary lockout
//  - Temporary elevated "YOLO / Full Sandbox" session unlocked ONLY after RSA verification
import {
  generateKeyPairSync,
  publicEncrypt,
  privateDecrypt,
  scryptSync,
  randomBytes,
  timingSafeEqual,
  createHash,
  constants,
} from "node:crypto";
import { existsSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const DEFAULT_VAULT_FILE = fileURLToPath(new URL("../.pocket-vault.json", import.meta.url));
const MAX_ENVELOPE_SKEW_MS = 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;

export class VaultError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function hashPassphrase(passphrase, saltHex) {
  return scryptSync(String(passphrase), Buffer.from(saltHex, "hex"), 32, { N: 16384, r: 8, p: 1 });
}

export class RsaApprovalVault {
  constructor({
    vaultFile = null,
    now = () => Date.now(),
    maxFailures = 3,
    lockoutMs = 5 * 60_000,
    yoloTtlMs = 15 * 60_000,
    keyPair = null,
  } = {}) {
    this.vaultFile = vaultFile;
    this.now = now;
    this.maxFailures = maxFailures;
    this.lockoutMs = lockoutMs;
    this.yoloTtlMs = yoloTtlMs;

    this.usedNonces = new Map(); // nonce -> expiresAt
    this.failures = 0;
    this.lockedUntil = 0;
    this.yoloUntil = 0;

    this.publicKey = null;
    this.privateKey = null;
    this.passHash = null; // hex
    this.passSalt = null; // hex
    this.rotateDays = 7;
    this.setAt = null;
    this.expiresAt = null;

    if (vaultFile && existsSync(vaultFile)) {
      this.#load(vaultFile);
    } else {
      const pair = keyPair ?? generateKeyPairSync("rsa", {
        modulusLength: 2048,
        publicKeyEncoding: { type: "spki", format: "pem" },
        privateKeyEncoding: { type: "pkcs8", format: "pem" },
      });
      this.publicKey = pair.publicKey;
      this.privateKey = pair.privateKey;
      if (vaultFile) this.#save();
    }
  }

  #load(file) {
    const raw = JSON.parse(readFileSync(file, "utf8"));
    this.publicKey = raw.publicKey;
    this.privateKey = raw.privateKey;
    this.passHash = raw.passHash ?? null;
    this.passSalt = raw.passSalt ?? null;
    this.rotateDays = Number(raw.rotateDays ?? 7);
    this.setAt = raw.setAt ?? null;
    this.expiresAt = raw.expiresAt ?? null;
  }

  #save() {
    if (!this.vaultFile) return;
    const data = {
      version: 1,
      publicKey: this.publicKey,
      privateKey: this.privateKey,
      passHash: this.passHash,
      passSalt: this.passSalt,
      rotateDays: this.rotateDays,
      setAt: this.setAt,
      expiresAt: this.expiresAt,
    };
    writeFileSync(this.vaultFile, JSON.stringify(data, null, 2) + "\n", { mode: 0o600 });
    chmodSync(this.vaultFile, 0o600);
  }

  /** Set or rotate the user's secret passphrase. Stored only as scrypt(passphrase, salt). */
  configurePassphrase({ passphrase, rotateDays = 7 }) {
    const clean = String(passphrase ?? "").trim();
    if (clean.length < 4) throw new VaultError("weak_passphrase", "La frase secreta debe tener al menos 4 caracteres.");
    const days = Math.max(1, Math.min(90, Math.round(Number(rotateDays) || 7)));
    const salt = randomBytes(16).toString("hex");
    const hash = hashPassphrase(clean, salt).toString("hex");
    const t = this.now();
    this.passSalt = salt;
    this.passHash = hash;
    this.rotateDays = days;
    this.setAt = t;
    this.expiresAt = t + days * DAY_MS;
    this.failures = 0;
    this.lockedUntil = 0;
    this.#save();
    return this.status();
  }

  isConfigured() {
    return Boolean(this.passHash && this.passSalt);
  }

  isExpired() {
    return this.isConfigured() && this.expiresAt !== null && this.now() > this.expiresAt;
  }

  isYoloActive() {
    return this.yoloUntil > this.now();
  }

  lockYolo() {
    this.yoloUntil = 0;
    return this.status();
  }

  fingerprint() {
    return createHash("sha256").update(this.publicKey).digest("hex").slice(0, 16);
  }

  /** Public, safe status (never leaks privateKey, passHash, passSalt or passphrase). */
  status() {
    const t = this.now();
    const configured = this.isConfigured();
    const expired = this.isExpired();
    const msLeft = configured && this.expiresAt ? Math.max(0, this.expiresAt - t) : 0;
    const daysRemaining = configured ? Math.ceil(msLeft / DAY_MS) : 0;
    const yoloSecondsRemaining = this.isYoloActive() ? Math.ceil((this.yoloUntil - t) / 1000) : 0;
    return {
      configured,
      expired,
      needsRotationSoon: configured && !expired && msLeft <= DAY_MS,
      rotateDays: this.rotateDays,
      daysRemaining,
      expiresAt: this.expiresAt ? new Date(this.expiresAt).toISOString() : null,
      locked: this.lockedUntil > t,
      yoloActive: this.isYoloActive(),
      yoloSecondsRemaining,
      rsaKeyFingerprint: this.fingerprint(),
    };
  }

  /**
   * Step 1 (Linq side): Seal the passphrase into a one-time RSA-OAEP (SHA-256) envelope
   * bound to {purpose, taskId, approvalId, nonce, ts}.
   */
  sealPassphrase({ passphrase, purpose = "approve", taskId = null, approvalId = null }) {
    const payload = JSON.stringify({
      p: String(passphrase ?? "").trim(),
      u: purpose,
      t: taskId,
      a: approvalId,
      n: randomBytes(12).toString("hex"),
      ts: this.now(),
    });
    return publicEncrypt(
      { key: this.publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" },
      Buffer.from(payload, "utf8"),
    ).toString("base64");
  }

  /**
   * Step 2 (Verifier/Executor side): Decrypt with the RSA private key, check anti-replay
   * nonce, expiry, lockout, and constant-time scrypt match.
   */
  verifyEnvelope(envelopeB64, { expectedPurpose = "approve", expectedTaskId = null, expectedApprovalId = null } = {}) {
    const t = this.now();
    if (!this.isConfigured()) return { ok: false, code: "not_configured", reason: "No hay frase secreta configurada." };
    if (this.lockedUntil > t) return { ok: false, code: "locked", reason: "Bóveda bloqueada temporalmente por intentos fallidos." };
    if (this.isExpired()) return { ok: false, code: "passphrase_expired", reason: `Tu frase secreta venció (rotación cada ${this.rotateDays} días). Renuévala en la consola o con npm run setup.` };

    let parsed;
    try {
      const plain = privateDecrypt(
        { key: this.privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" },
        Buffer.from(String(envelopeB64), "base64"),
      ).toString("utf8");
      parsed = JSON.parse(plain);
    } catch {
      return { ok: false, code: "bad_envelope", reason: "Sobre RSA inválido." };
    }

    if (!parsed?.n || typeof parsed.ts !== "number") return { ok: false, code: "bad_envelope", reason: "Sobre incompleto." };
    if (Math.abs(t - parsed.ts) > MAX_ENVELOPE_SKEW_MS) return { ok: false, code: "stale_envelope", reason: "Sobre RSA expirado." };

    // Prune expired nonces and block replay
    for (const [n, exp] of this.usedNonces) if (exp < t) this.usedNonces.delete(n);
    if (this.usedNonces.has(parsed.n)) return { ok: false, code: "replay", reason: "Sobre RSA reutilizado." };
    this.usedNonces.set(parsed.n, t + MAX_ENVELOPE_SKEW_MS * 2);

    if (parsed.u !== expectedPurpose) return { ok: false, code: "wrong_purpose", reason: "Propósito RSA no coincide." };
    if (expectedTaskId && parsed.t !== expectedTaskId) return { ok: false, code: "wrong_task", reason: "Tarea no coincide." };
    if (expectedApprovalId && parsed.a !== expectedApprovalId) return { ok: false, code: "wrong_approval", reason: "Aprobación no coincide." };

    const given = hashPassphrase(parsed.p ?? "", this.passSalt);
    const expected = Buffer.from(this.passHash, "hex");
    const match = given.length === expected.length && timingSafeEqual(given, expected);

    if (!match) {
      this.failures += 1;
      if (this.failures >= this.maxFailures) {
        this.lockedUntil = t + this.lockoutMs;
        this.failures = 0;
        return { ok: false, code: "locked", reason: "Demasiados intentos fallidos. Bóveda bloqueada por 5 minutos." };
      }
      return { ok: false, code: "wrong_passphrase", reason: "Frase secreta incorrecta." };
    }

    this.failures = 0;
    if (expectedPurpose === "unlock_yolo") {
      this.yoloUntil = t + this.yoloTtlMs;
    }
    return {
      ok: true,
      rsaVerified: true,
      rsaFingerprint: this.fingerprint(),
      yoloUntil: expectedPurpose === "unlock_yolo" ? new Date(this.yoloUntil).toISOString() : null,
      needsRotationSoon: (this.expiresAt - t) <= DAY_MS,
    };
  }
}
