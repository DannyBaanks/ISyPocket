// Simple mode hides technical detail (terminal output, receipts, hashes, sandbox flags)
// behind "see details". It never removes an approval: every write or run still waits
// for the visitor's one-time yes, in both modes.

export const STORAGE_KEY = "isypocket:view-mode";

// Sections that only make sense for technical readers. A link straight to one of
// them opens the page in technical mode so the link keeps working.
export const TECHNICAL_SECTIONS = ["flujo", "catalogo", "proveedores", "hub", "api"];

const QUERY_VALUES = {
  simple: "simple",
  tecnico: "technical",
  "técnico": "technical",
  technical: "technical",
};

export function readViewMode({ search = "", hash = "", stored = null } = {}) {
  const params = new URLSearchParams(search);
  const asked = (params.get("modo") ?? params.get("mode") ?? "").trim().toLowerCase();
  if (QUERY_VALUES[asked]) return QUERY_VALUES[asked];
  if (TECHNICAL_SECTIONS.includes(String(hash).replace(/^#/, ""))) return "technical";
  if (stored === "simple" || stored === "technical") return stored;
  return "simple";
}

export function loadStoredMode(storage = globalThis.localStorage) {
  try {
    return storage?.getItem(STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

export function saveMode(mode, storage = globalThis.localStorage) {
  try {
    storage?.setItem(STORAGE_KEY, mode);
  } catch {
    // Private windows or blocked storage: the mode still works for this visit.
  }
}

// Generated pages run in a sandboxed frame with an opaque origin. This policy also
// blocks every network request, so a page made by the agent can't load or send anything.
export const PREVIEW_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'";

export function lockedPreview(html) {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${PREVIEW_CSP}">`;
  const source = String(html ?? "");
  const head = source.match(/<head(\s[^>]*)?>/i);
  const script = source.search(/<script\b/i);
  // Only trust a <head> that comes before any script, so text inside a script can't
  // move the policy out of the real head.
  if (head && (script === -1 || head.index < script)) {
    const at = head.index + head[0].length;
    return source.slice(0, at) + meta + source.slice(at);
  }
  const doctype = source.match(/^\s*<!doctype[^>]*>/i);
  if (doctype) {
    const at = doctype.index + doctype[0].length;
    return `${source.slice(0, at)}<head>${meta}</head>${source.slice(at)}`;
  }
  return `<!doctype html><head>${meta}</head>${source}`;
}

export function isHtmlFile(name) {
  return /\.html?$/i.test(String(name ?? ""));
}
