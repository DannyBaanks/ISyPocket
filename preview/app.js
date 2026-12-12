// ISyPocket web preview. Mirrors Sources/Pocket/*.swift screen by screen.
// Read-only: renders fixtures.json, never talks to a network service.
"use strict";

const I = {
  // stroke icons, 24x24 (lucide-style), stand-ins for SF Symbols
  house: '<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
  clock: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v4h4"/><path d="M12 7v5l3 2"/>',
  hand: '<path d="M18 11V6a2 2 0 0 0-4 0v5"/><path d="M14 10V4a2 2 0 0 0-4 0v6"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-6-2.4L2.4 16a2 2 0 0 1 2.8-2.8L7 15"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  message: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>',
  note: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M8 13h8M8 17h5"/>',
  screens: '<rect x="3" y="7" width="14" height="14" rx="2"/><path d="M7 3h12a2 2 0 0 1 2 2v12"/>',
  lines: '<path d="M4 6h16M4 12h12M4 18h14"/>',
  arrowUp: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  seal: '<path d="M12 2 14.4 4.3 17.6 3.9 18.4 7l2.9 1.6-1 3.1 1 3.1-2.9 1.6-.8 3.1-3.2-.4L12 22l-2.4-2.3-3.2.4-.8-3.1-2.9-1.6 1-3.1-1-3.1L5.6 7l.8-3.1 3.2.4z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  x: '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>',
  warn: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  question: '<circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"/>',
  dots: '<circle cx="12" cy="12" r="9" stroke-dasharray="2 3"/>',
  tray: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5h13L22 12v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z"/>',
  masks: '<path d="M2 5c3 1 7 1 10 0v6a5 5 0 0 1-10 0z"/><path d="M12 9c3 1 7 1 10 0v6a5 5 0 0 1-10 0"/><path d="M5 9h.01M9 9h.01M15 13h.01M19 13h.01"/>',
  wifiOff: '<path d="M2 2l20 20"/><path d="M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5.2-2.8M19 13a10 10 0 0 0-2.3-1.6M2 8.8a15 15 0 0 1 4.2-2.7M22 8.8A15 15 0 0 0 10.7 5M12 20h.01"/>',
  sparkles: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2 2M16 16l2 2M6 18l2-2M16 8l2-2"/>',
  thumbs: '<path d="M7 10v11H3V10z"/><path d="M7 10l4-8a3 3 0 0 1 3 3v4h5.5a2 2 0 0 1 2 2.3l-1.4 8A2 2 0 0 1 18 21H7"/>',
  minus: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  wrench: '<path d="M14.7 6.3a4 4 0 0 0 5 5L22 14l-8 8-2.3-2.3a4 4 0 0 0-5-5L2 10l8-8z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  one: '<circle cx="12" cy="12" r="9"/><path d="M11 9l2-1v8"/>',
  two: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 0 1 5 0c0 2-5 3.5-5 6.5h5"/>',
  three: '<circle cx="12" cy="12" r="9"/><path d="M9.5 8h5l-3 3.5a2.5 2.5 0 1 1-2 4"/>',
  palette: '<circle cx="12" cy="12" r="9"/><circle cx="8" cy="10" r="1"/><circle cx="12" cy="7.5" r="1"/><circle cx="16" cy="10" r="1"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
};
const icon = (name) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[name] || ""}</svg>`;
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// --- Same rules as PocketModels.swift / PocketComponents.swift ---
const STATUS = {
  received:          { label: "Recibido",      icon: "tray",     cls: "s-ok" },
  awaiting_approval: { label: "Espera tu OK",  icon: "hand",     cls: "s-wait" },
  running:           { label: "En curso",      icon: "clock",    cls: "s-ok" },
  completed:         { label: "Hecho",         icon: "seal",     cls: "s-ok" },
  denied:            { label: "No se hizo",    icon: "x",        cls: "s-bad" },
  failed:            { label: "Falló",         icon: "warn",     cls: "s-bad" },
  unknown:           { label: "Sin confirmar", icon: "question", cls: "s-unk" },
};
const ACTIONS = {
  create_note:        { title: "Crear una nota", icon: "note", wontDo: ["No lee tus otras notas", "No comparte la nota con nadie"] },
  open_demo_screen:   { title: "Abrir la pantalla de demo", icon: "screens", wontDo: ["Solo abre la pantalla de demo de ISyPocket", "No toca otras apps"] },
  summarize_activity: { title: "Resumir tu actividad", icon: "lines", wontDo: ["Solo usa el historial de ISyPocket", "No lee mensajes ni correos"] },
};
const CONNECTION = { connected: "Conectado", offline: "Sin conexión", not_paired: "Sin vincular", simulated: "Simulado" };
const INTEGRATION = { live: "Activo", simulated: "Simulado", not_configured: "Sin configurar" };
// "Completed" without evidence is never shown as done.
const displayStatus = (t) => (t.status === "completed" && !t.evidence ? "unknown" : t.status);

function relative(minutes) {
  if (minutes < 1) return "ahora";
  if (minutes < 60) return `hace ${Math.round(minutes)} min`;
  if (minutes < 60 * 24) { const h = Math.round(minutes / 60); return `hace ${h} ${h === 1 ? "hora" : "horas"}`; }
  const d = Math.round(minutes / 1440); return d === 1 ? "ayer" : `hace ${d} días`;
}

const badge = (status) => { const s = STATUS[status]; return `<span class="badge-s ${s.cls}">${icon(s.icon)}${s.label}</span>`; };
const demoBanner = (data) => data.isDemoData ? `<div class="demo">${icon("masks")}Datos de demostración: nada de esto pasó en un teléfono real.</div>` : "";
const pending = (data) => data.approvals
  .map((a) => ({ a, t: data.tasks.find((t) => t.id === a.taskID) }))
  .filter((x) => x.t && x.t.status === "awaiting_approval");
const sorted = (data) => [...data.tasks].sort((a, b) => a.updatedMinutesAgo - b.updatedMinutesAgo);
const deviceName = (data, id) => (data.devices.find((d) => d.id === id) || {}).name || "tu iPhone";

function taskRow(t) {
  return `<div class="card"><div class="row">
    <div class="iconcircle">${icon(t.channel === "iMessage" ? "message" : "phone")}</div>
    <div class="grow"><div class="body" style="font-weight:500">${esc(t.request)}</div>
      <div class="row" style="gap:8px;align-items:center;margin-top:4px">${badge(displayStatus(t))}<span class="cap muted">${relative(t.updatedMinutesAgo)}</span></div>
    </div></div></div>`;
}

function message(sym, title, text, action) {
  return `<div class="empty">${icon(sym)}<div class="title2 rounded">${title}</div><div class="body muted">${text}</div>${action ? `<div class="btn secondary" style="width:100%;margin-top:8px">${action}</div>` : ""}</div>`;
}

function stateWrap(state, content) {
  if (state === "loading") return `<div class="center"><div class="spinner"></div><div class="cap muted" style="text-align:center;margin-top:12px">Cargando…</div></div>`;
  if (state === "offline") return `<div class="center">${message("wifiOff", "Sin conexión", "Tus solicitudes por mensaje siguen guardadas. Las verás aquí al volver la red.", "Reintentar")}</div>`;
  if (state === "error") return `<div class="center">${message("warn", "Algo salió mal", "No pudimos cargar tu actividad. Intenta de nuevo.", "Reintentar")}</div>`;
  return content;
}

// --- Screens ---
const screens = {
  home(data) {
    const p = pending(data);
    const recent = sorted(data).slice(0, 3);
    return {
      title: "Inicio",
      body: `${demoBanner(data)}
      <div><div class="display rounded">Hola, ${esc(data.ownerName)}</div><div class="body muted" style="margin-top:4px">Tu agente personal, a un mensaje de distancia.</div></div>
      <div class="card"><div class="row"><div class="iconbox">${icon("message")}</div><div class="grow">
        <div class="headline rounded">Escríbele por iMessage</div>
        <div class="callout muted" style="margin-top:4px">Manda un mensaje con lo que necesitas. Te pediremos tu OK aquí antes de hacer nada.</div>
        <div class="mono accent" style="margin-top:6px">${esc(data.pocketNumberLabel)}</div></div></div></div>
      <div class="composer"><div class="field">O pídelo aquí…</div><div class="send">${icon("arrowUp")}</div></div>
      <div><div class="cap muted" style="margin-bottom:8px">Prueba con</div><div class="chips">
        <span class="chip">${icon("note")}Prepara una nota de prueba</span><span class="chip">${icon("screens")}Abre mi pantalla de demo</span></div></div>
      ${p.length ? `<div class="card hl"><div class="row" style="align-items:center"><span style="color:var(--attention);width:24px">${icon("hand")}</span>
        <div class="grow"><div class="headline rounded">${p.length === 1 ? "1 solicitud espera tu OK" : `${p.length} solicitudes esperan tu OK`}</div>
        <div class="callout muted">${esc(ACTIONS[p[0].t.action.kind].title)}</div></div><span class="muted" style="width:18px">${icon("chevron")}</span></div></div>` : ""}
      <div class="h rounded">Recientes</div>
      ${recent.length ? `<div class="list">${recent.map(taskRow).join("")}</div><div class="link">Ver toda la actividad</div>`
        : `<div class="card">${message("sparkles", "Todavía nada por aquí", "Tu primera solicitud aparecerá aquí con su recibo.")}</div>`}`,
    };
  },

  activity(data) {
    const items = sorted(data);
    return {
      title: "Actividad", large: true,
      body: `${demoBanner(data)}
      <div class="segmented"><span class="on">Todo</span><span>Pendientes</span><span>Hechas</span><span>No se hicieron</span></div>
      ${items.length ? `<div class="list">${items.map(taskRow).join("")}</div>`
        : message("tray", "Sin actividad", "Cuando le escribas a ISyPocket, cada solicitud quedará aquí con su recibo.")}`,
    };
  },

  receipt(data, params) {
    const t = data.tasks.find((x) => x.id === (params.get("task") || "demo-2")) || data.tasks[0];
    const st = displayStatus(t);
    const proposal = t.action ? `${ACTIONS[t.action.kind].title}: ${t.action.detail}` : null;
    const steps = [["Recibido", t.channel === "iMessage" ? "Por iMessage" : "Desde la app", "done"]];
    if (st === "awaiting_approval") steps.push(["Propuesta", proposal, "done"], ["Espera tu OK", "Nada se hace sin tu aprobación", "current"]);
    if (st === "completed") {
      steps.push(["Propuesta", proposal, "done"], ["Aprobado por ti", null, "done"], [`Hecho en ${deviceName(data, t.deviceID)}`, null, "done"]);
      if (t.channel === "iMessage") steps.push(["Te respondimos por mensaje", null, "done"]);
    }
    if (st === "denied") { if (proposal) steps.push(["Propuesta", proposal, "done"]); steps.push(["No se hizo", t.note, "stopped"]); }
    if (st === "failed") { if (proposal) steps.push(["Propuesta", proposal, "done"]); steps.push(["Falló", t.note, "stopped"]); }
    if (st === "unknown") steps.push(["Sin confirmar", "Esperando comprobante del dispositivo", "current"]);
    const stepIcon = { done: ["check", "var(--accent)"], current: ["dots", "var(--attention)"], stopped: ["x", "var(--danger)"] };
    return {
      title: "Recibo", back: "Actividad",
      body: `<div>${badge(st)}<div class="title2 rounded" style="margin-top:8px">${esc(t.request)}</div>
        <div class="cap muted" style="margin-top:4px">${t.channel === "iMessage" ? "Por iMessage" : "Desde la app"} · ${relative(t.createdMinutesAgo)}</div></div>
      <div class="card"><div class="steps">${steps.map(([title, detail, s], i) => `<div class="step"><div class="rail"><span style="color:${stepIcon[s][1]}">${icon(stepIcon[s][0])}</span>${i < steps.length - 1 ? '<div class="line"></div>' : ""}</div>
        <div class="txt"><div class="body" style="font-weight:500">${esc(title)}</div>${detail ? `<div class="cap muted">${esc(detail)}</div>` : ""}</div></div>`).join("")}</div></div>
      ${t.evidence ? `<div class="card"><div class="lbl headline accent">${icon("seal")}Comprobante</div>
        <div class="body" style="margin-top:8px">${esc(t.evidence.summary)}</div>
        <div class="row muted" style="justify-content:space-between;margin-top:8px"><span class="mono">${esc(t.evidence.receiptCode)}</span><span class="cap">${relative(t.evidence.minutesAgo)}</span></div>
        <div class="cap muted" style="margin-top:8px">El recibo no guarda contenido privado, solo qué se hizo y cuándo.</div></div>` : ""}`,
    };
  },

  approvals(data) {
    const p = pending(data);
    const card = ({ a, t }) => {
      const act = ACTIONS[t.action.kind];
      const m = Math.floor(a.expiresInSeconds / 60), s = String(a.expiresInSeconds % 60).padStart(2, "0");
      return `<div class="card hl" style="display:flex;flex-direction:column;gap:12px">
        <div class="row" style="justify-content:space-between;align-items:center">${badge("awaiting_approval")}<span class="cap muted" style="font-variant-numeric:tabular-nums">Vence en ${m}:${s}</span></div>
        <div><div class="cap muted">Pediste</div><div class="body">“${esc(t.request)}”</div><div class="cap muted">${esc(a.requestedBy)}</div></div>
        <div class="divider"></div>
        <div style="display:flex;flex-direction:column;gap:8px"><div class="cap muted">ISyPocket va a</div>
          <div class="lbl">${icon(act.icon)}<div><div class="headline rounded">${act.title}</div><div class="callout muted">${esc(t.action.detail)}</div></div></div>
          <div class="lbl mutedicon callout muted">${icon("phone")}${esc(deviceName(data, t.deviceID))}</div>
          ${act.wontDo.map((w) => `<div class="lbl mutedicon cap muted">${icon("minus")}${w}</div>`).join("")}</div>
        <div class="btns"><div class="btn secondary">Denegar</div><div class="btn primary">Aprobar</div></div></div>`;
    };
    const rule = (sym, text) => `<div class="lbl callout muted">${icon(sym)}<span>${text}</span></div>`;
    return {
      title: "Permisos", large: true,
      body: `${demoBanner(data)}
      ${p.length ? p.map(card).join("") : message("thumbs", "Nada pendiente", "Cuando ISyPocket quiera hacer algo en tu iPhone, te lo pedirá aquí primero.")}
      <div style="display:flex;flex-direction:column;gap:8px"><div class="h rounded">Cómo funciona</div>
        ${rule("one", "Cada acción se aprueba una vez. No hay permisos permanentes.")}
        ${rule("two", "Si no respondes a tiempo, la solicitud vence y no se hace nada.")}
        ${rule("three", "ISyPocket no compra, no escribe a otras personas y no toca tus contraseñas.")}</div>`,
    };
  },

  devices(data) {
    const card = (d) => `<div class="card" style="display:flex;flex-direction:column;gap:12px">
      <div class="row"><div class="iconbox" style="width:52px;height:52px;border-radius:16px;background:var(--accent-soft);color:var(--accent)">${icon("phone")}</div>
        <div class="grow"><div class="headline rounded">${esc(d.name)}</div><div class="callout muted">${esc(d.model)}</div>
        <div class="lbl mutedicon cap muted" style="font-weight:600;margin-top:4px">${icon("masks")}${CONNECTION[d.connection]}</div></div></div>
      <div class="cap muted">Última señal ${relative(d.lastSeenMinutesAgo)}</div>
      <div class="divider"></div><div class="cap muted">Puede hacer, siempre con tu OK</div>
      ${d.allowedActions.map((k) => `<div class="lbl callout">${icon(ACTIONS[k].icon)}${ACTIONS[k].title}</div>`).join("")}</div>`;
    return {
      title: "Dispositivos", large: true,
      body: `${demoBanner(data)}
      ${data.devices.length ? data.devices.map(card).join("") : message("phone", "Vincula tu iPhone", "ISyPocket solo actúa en un iPhone que tú vinculaste y solo después de tu OK.")}
      <div class="btn secondary disabled">+ Vincular un iPhone</div>
      <div class="cap muted">Vincular todavía no está disponible en esta versión de demostración.</div>`,
    };
  },

  settings(data) {
    const row = (sym, text, val) => `<div class="settings-row">${icon(sym)}<span>${text}</span>${val ? `<span class="val">${val}</span>` : ""}</div>`;
    const group = (label, rows, foot) => `<div class="settings-group">${label ? `<div class="label">${label}</div>` : ""}<div class="settings-card">${rows}</div>${foot ? `<div class="foot">${foot}</div>` : ""}</div>`;
    return {
      title: "Ajustes", large: true,
      body: `${demoBanner(data)}
      ${group("Conexión", row("message", "iMessage (Linq)", INTEGRATION[data.messaging]) + row("sparkles", "Planificador (Nebius)", INTEGRATION[data.planner]))}
      ${group("Privacidad", row("lock", "Solo guardamos qué pediste, qué se hizo y cuándo.") + row("hand", "Tus mensajes no se usan para entrenar modelos.") + row("shield", "Cada acción necesita tu OK, una vez."))}
      ${group("Apariencia", row("palette", "Tema", "Automático"))}
      ${group("", row("wrench", "Modo avanzado"), "Abre las herramientas completas de iSyCode: modelos locales, agentes, conexiones y más.")}`,
    };
  },
};

const TABS = [["home", "Inicio", "house"], ["activity", "Actividad", "clock"], ["approvals", "Permisos", "hand"], ["devices", "Dispositivos", "phone"], ["settings", "Ajustes", "gear"]];

function phone(data, screen, theme, state, params) {
  const view = screens[screen](data, params);
  const tabFor = screen === "receipt" ? "activity" : screen;
  const count = pending(data).length;
  const nav = view.back
    ? `<div class="navtitle" style="display:flex;padding:6px 16px 10px"><span class="accent" style="font-weight:400;display:flex;align-items:center;gap:2px"><span style="transform:scaleX(-1);width:20px;display:inline-block">${icon("chevron")}</span>${view.back}</span><span style="margin:0 auto;transform:translateX(-40px)">${view.title}</span></div>`
    : `<div class="navtitle ${view.large ? "large rounded" : ""}">${view.title}</div>`;
  return `<div class="phone" data-theme="${theme}" role="img" aria-label="ISyPocket, pantalla ${view.title}, tema ${theme}">
    <div class="statusbar"><span>9:41</span><span>●●● ▮</span></div>
    ${nav}
    <div class="scroll">${stateWrap(state, view.body)}</div>
    <nav class="tabbar">${TABS.map(([id, label, ic]) => `<div class="tab ${id === tabFor ? "on" : ""}">${icon(ic)}${label}${id === "approvals" && count && state === "ready" ? `<span class="badge">${count}</span>` : ""}</div>`).join("")}</nav>
  </div>`;
}

function emptyData(data) {
  return { ...data, tasks: [], devices: [], approvals: [], messaging: "not_configured" };
}

async function main() {
  const data = await (await fetch("fixtures.json")).json();
  const params = new URLSearchParams(location.search);
  const root = document.getElementById("root");
  if (params.has("screen")) {
    const state = params.get("state") || "ready";
    const d = state === "empty" ? emptyData(data) : data;
    root.innerHTML = `<div class="solo">${phone(d, params.get("screen"), params.get("theme") || "light", state === "empty" ? "ready" : state, params)}</div>`;
  } else {
    const shots = [];
    for (const theme of ["light", "dark"]) for (const [id] of TABS) shots.push([id, theme, "ready"]);
    shots.push(["receipt", "light", "ready"], ["receipt", "dark", "ready"], ["home", "light", "empty"], ["activity", "dark", "offline"], ["home", "light", "error"], ["home", "dark", "loading"]);
    root.innerHTML = `<div class="gallery">${shots.map(([s, t, st]) => `<figure>${phone(st === "empty" ? emptyData(data) : data, s, t, st === "empty" ? "ready" : st, params)}<figcaption>${s} · ${t} · ${st}</figcaption></figure>`).join("")}</div>`;
  }
  document.body.dataset.ready = "1";
}
main();
