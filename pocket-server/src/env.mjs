// Loads KEY=VALUE lines from pocket-server/.linq.env (git-ignored, mode 600) into
// process.env without overwriting variables already set. Values are never printed.
import { readFileSync, existsSync, statSync, writeFileSync, chmodSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const LOCAL_ENV = fileURLToPath(new URL("../.linq.env", import.meta.url));

export function loadLocalEnv(path = LOCAL_ENV) {
  if (!existsSync(path)) return [];
  if ((statSync(path).mode & 0o077) !== 0) chmodSync(path, 0o600);
  const loaded = [];
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m || line.trim().startsWith("#")) continue;
    if (process.env[m[1]] === undefined) { process.env[m[1]] = m[2]; loaded.push(m[1]); }
  }
  return loaded; // names only
}

export function setLocalEnv(key, value, path = LOCAL_ENV) {
  const lines = existsSync(path) ? readFileSync(path, "utf8").split("\n").filter((l) => l && !l.startsWith(`${key}=`)) : [];
  lines.push(`${key}=${value}`);
  writeFileSync(path, lines.join("\n") + "\n", { mode: 0o600 });
  chmodSync(path, 0o600);
}
