// Starter templates: one click instead of a blank screen. Every template asks the
// agent for the same kind of thing (one small web app in a single index.html with
// plain HTML, CSS and JavaScript), so results stay consistent and easy to preview.
// Each also ships a saved example so visitors see the result even while the live
// chat is paused. The example is labelled as saved, never as a live result.

const BASE_STYLE = `
:root{--accent:#1f7a5a;--bg:#f7f3ea;--ink:#1b201d;--card:#fff;--line:#e1dacb;--muted:#4e5651;--size:16px}
html{font-size:var(--size)}*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:var(--bg);color:var(--ink)}
main{max-width:460px;margin:0 auto;padding:22px 18px}h1{margin:0 0 4px;font-size:1.5rem}
p{margin:0 0 14px;color:var(--muted)}button{font:inherit;cursor:pointer;border:0;border-radius:10px;padding:10px 14px;background:var(--accent);color:#fff;font-weight:600}
input{font:inherit;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--ink);min-width:0}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px;margin-bottom:12px}`;

function page(lang, title, style, body, script = "") {
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>${BASE_STYLE}${style}</style></head><body>${body}${script ? `<script>${script}</script>` : ""}</body></html>`;
}

const TODO_TEXT = {
  es: { title: "Mis tareas", lead: "Agrega, marca y borra.", add: "Agregar", placeholder: "Nueva tarea", left: "pendientes", items: ["Comprar pan", "Llamar al doctor", "Enviar la factura"], remove: "Borrar" },
  en: { title: "My to-dos", lead: "Add, check off and delete.", add: "Add", placeholder: "New task", left: "left", items: ["Buy bread", "Call the doctor", "Send the invoice"], remove: "Delete" },
};

function todoExample(lang) {
  const t = TODO_TEXT[lang];
  return page(lang, t.title,
    `form{display:flex;gap:8px;margin-bottom:14px}form input{flex:1}ul{list-style:none;margin:0;padding:0}
li{display:flex;align-items:center;gap:10px;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin-bottom:8px}
li span{flex:1}li.done span{text-decoration:line-through;color:var(--muted)}li button{background:transparent;color:#a8322b;padding:4px 6px}
input[type=checkbox]{width:20px;height:20px;accent-color:var(--accent)}.count{font-weight:600;color:var(--accent)}`,
    `<main><h1>${t.title}</h1><p>${t.lead} <span class="count" id="count"></span></p>
<form id="form"><input id="text" placeholder="${t.placeholder}" aria-label="${t.placeholder}" maxlength="80"><button>${t.add}</button></form><ul id="list"></ul></main>`,
    `const items=${JSON.stringify(t.items)}.map((text,i)=>({text,done:i===0}));
const list=document.getElementById("list"),count=document.getElementById("count");
function draw(){list.replaceChildren(...items.map((item,i)=>{const li=document.createElement("li");li.className=item.done?"done":"";
const box=document.createElement("input");box.type="checkbox";box.checked=item.done;box.onchange=()=>{item.done=box.checked;draw()};
const span=document.createElement("span");span.textContent=item.text;const del=document.createElement("button");del.textContent="${t.remove}";
del.onclick=()=>{items.splice(i,1);draw()};li.append(box,span,del);return li}));
count.textContent=items.filter(x=>!x.done).length+" ${t.left}"}
document.getElementById("form").onsubmit=e=>{e.preventDefault();const input=document.getElementById("text");const text=input.value.trim();
if(text){items.push({text,done:false});input.value="";draw()}};draw();`);
}

const SHOP_TEXT = {
  es: { name: "Panadería La Espiga", line: "Pan recién hecho todos los días, desde 1998.", products: [["Concha", "$12"], ["Bolillo", "$4"], ["Pastel de 3 leches", "$280"]], hoursTitle: "Horario", hours: "Lunes a sábado, 7:00 a 20:00", whereTitle: "Dónde estamos", where: "Calle Ejemplo 123, Centro", cta: "Escríbenos por WhatsApp", note: "Datos de ejemplo." },
  en: { name: "Wheat & Co. Bakery", line: "Fresh bread every day since 1998.", products: [["Croissant", "$3"], ["Sourdough loaf", "$7"], ["Carrot cake", "$24"]], hoursTitle: "Hours", hours: "Monday to Saturday, 7 AM to 8 PM", whereTitle: "Find us", where: "123 Example Street, Downtown", cta: "Message us on WhatsApp", note: "Sample details." },
};

function shopExample(lang) {
  const t = SHOP_TEXT[lang];
  return page(lang, t.name,
    `header{background:var(--accent);color:#fff;padding:28px 18px;text-align:center}header h1{font-size:1.7rem}header p{color:rgba(255,255,255,.85);margin:0}
.row{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--line)}.row:last-child{border:0}
h2{font-size:1.05rem;margin:0 0 8px}a.cta{display:block;text-align:center;background:var(--accent);color:#fff;text-decoration:none;font-weight:600;padding:12px;border-radius:12px}
small{display:block;text-align:center;color:var(--muted);margin-top:10px}`,
    `<header><h1>${t.name}</h1><p>${t.line}</p></header><main>
<div class="card">${t.products.map(([n, p]) => `<div class="row"><span>${n}</span><strong>${p}</strong></div>`).join("")}</div>
<div class="card"><h2>${t.hoursTitle}</h2><p>${t.hours}</p><h2>${t.whereTitle}</h2><p>${t.where}</p></div>
<a class="cta" href="#contacto">${t.cta}</a><small>${t.note}</small></main>`);
}

const BILL_TEXT = {
  es: { title: "Dividir la cuenta", lead: "Pon el total, la propina y cuántos son.", total: "Total de la cuenta", tip: "Propina", people: "Personas", each: "Cada quien paga", tipLine: "Propina total" },
  en: { title: "Split the bill", lead: "Enter the total, the tip and how many people.", total: "Bill total", tip: "Tip", people: "People", each: "Each person pays", tipLine: "Total tip" },
};

function billExample(lang) {
  const t = BILL_TEXT[lang];
  return page(lang, t.title,
    `label{display:grid;gap:6px;font-weight:600;margin-bottom:12px}.tips{display:flex;gap:8px}.tips button{flex:1;min-width:0;padding:10px 4px;background:var(--card);color:var(--ink);border:1px solid var(--line)}
.tips button.on{background:var(--accent);color:#fff;border-color:var(--accent)}.result{text-align:center}.result strong{display:block;font-size:2.4rem;color:var(--accent)}`,
    `<main><h1>${t.title}</h1><p>${t.lead}</p><div class="card">
<label>${t.total}<input id="total" type="number" min="0" step="0.01" value="850" inputmode="decimal"></label>
<label>${t.tip}<span class="tips" id="tips"><button type="button" data-t="0">0%</button><button type="button" data-t="10">10%</button><button type="button" data-t="15" class="on">15%</button><button type="button" data-t="20">20%</button></span></label>
<label>${t.people}<input id="people" type="number" min="1" step="1" value="4" inputmode="numeric"></label></div>
<div class="card result"><span>${t.each}</span><strong id="each"></strong><span id="tipTotal"></span></div></main>`,
    `let tip=15;const $=id=>document.getElementById(id);
function calc(){const total=Math.max(0,parseFloat($("total").value)||0),people=Math.max(1,parseInt($("people").value)||1);
const withTip=total*(1+tip/100);$("each").textContent="$"+(withTip/people).toFixed(2);$("tipTotal").textContent="${t.tipLine}: $"+(withTip-total).toFixed(2)}
$("tips").onclick=e=>{const b=e.target.closest("button");if(!b)return;tip=+b.dataset.t;
document.querySelectorAll("#tips button").forEach(x=>x.classList.toggle("on",x===b));calc()};
$("total").oninput=calc;$("people").oninput=calc;calc();`);
}

const PARTY_TEXT = {
  es: { title: "¡Estás invitado!", event: "Posada de fin de año", when: "Sábado 19 de diciembre, 7:00 p. m.", where: "Casa de Ana · Calle Ejemplo 45", bring: "Trae algo para compartir.", yes: "¡Ahí estaré!", no: "No podré ir", thanks: "¡Gracias! Te esperamos.", sorry: "Qué pena, te vamos a extrañar.", going: "personas confirmaron" },
  en: { title: "You're invited!", event: "End-of-year party", when: "Saturday, December 19, 7 PM", where: "Ana's place · 45 Example Street", bring: "Bring something to share.", yes: "I'll be there!", no: "Can't make it", thanks: "Thanks! See you there.", sorry: "Too bad, we'll miss you.", going: "people are going" },
};

function partyExample(lang) {
  const t = PARTY_TEXT[lang];
  return page(lang, t.title,
    `main{text-align:center}.badge{font-size:3rem;margin:8px 0}h2{margin:0 0 6px;font-size:1.3rem}.actions{display:flex;gap:8px;justify-content:center;margin:14px 0}
.actions button+button{background:var(--card);color:var(--ink);border:1px solid var(--line)}#reply{font-weight:600;color:var(--accent);min-height:1.4em}`,
    `<main><div class="badge" aria-hidden="true">🎉</div><h1>${t.title}</h1><div class="card"><h2>${t.event}</h2><p>${t.when}</p><p>${t.where}</p><p>${t.bring}</p></div>
<div class="actions"><button id="yes" type="button">${t.yes}</button><button id="no" type="button">${t.no}</button></div>
<p id="reply" role="status"></p><p><span id="going">12</span> ${t.going}</p></main>`,
    `let answered=false;const reply=document.getElementById("reply"),going=document.getElementById("going");
document.getElementById("yes").onclick=()=>{if(!answered){going.textContent=+going.textContent+1}answered="yes";reply.textContent="${t.thanks}"};
document.getElementById("no").onclick=()=>{if(answered==="yes"){going.textContent=+going.textContent-1}answered="no";reply.textContent="${t.sorry}"};`);
}

const SHARED_RULES = {
  es: "Hazla en un solo archivo index.html con HTML, CSS y JavaScript, sin librerías, sin imágenes externas y sin pedir nada a internet. Que se vea bien en el celular, con textos en español y datos de ejemplo. Si usas localStorage, envuélvelo en try/catch para que la página funcione aunque no esté disponible. Estilo fijo: letra system-ui, fondo crema, tarjetas blancas redondeadas y los colores en variables CSS (--accent, --bg, --ink, --card). Escribe solo index.html y no ejecutes comandos.",
  en: "Build it as a single index.html file with HTML, CSS and JavaScript, with no libraries, no external images and no network requests. Make it look good on a phone, with English text and sample data. If you use localStorage, wrap it in try/catch so the page still works when it is unavailable. Fixed style: system-ui font, cream background, white rounded cards and colors in CSS variables (--accent, --bg, --ink, --card). Write only index.html and don't run any commands.",
};

export const STARTER_TEMPLATES = [
  {
    id: "tareas",
    icon: "ListChecks",
    title: { es: "Una lista de tareas", en: "A to-do list" },
    pitch: { es: "Agrega pendientes, márcalos y bórralos.", en: "Add to-dos, check them off and delete them." },
    ask: {
      es: "Hazme una app de tareas: que pueda agregar una tarea, marcarla como hecha, borrarla y ver cuántas me faltan.",
      en: "Make me a to-do app: I can add a task, mark it done, delete it and see how many are left.",
    },
    example: todoExample,
  },
  {
    id: "negocio",
    icon: "Store",
    title: { es: "Una página para mi negocio", en: "A page for my business" },
    pitch: { es: "Nombre, productos, horario y cómo contactarte.", en: "Your name, products, hours and how to reach you." },
    ask: {
      es: "Hazme una página para mi negocio, por ejemplo una panadería: nombre, una frase, tres productos con precio, horario, dirección y un botón para escribir por WhatsApp.",
      en: "Make me a page for my business, for example a bakery: name, a short tagline, three products with prices, opening hours, address and a button to message on WhatsApp.",
    },
    example: shopExample,
  },
  {
    id: "cuenta",
    icon: "Calculator",
    title: { es: "Dividir la cuenta", en: "Split the bill" },
    pitch: { es: "Total, propina y cuánto paga cada quien.", en: "Total, tip and what each person pays." },
    ask: {
      es: "Hazme una calculadora para dividir la cuenta del restaurante: total, botones de propina de 0, 10, 15 y 20 por ciento, número de personas y cuánto paga cada quien.",
      en: "Make me a calculator to split a restaurant bill: total, tip buttons for 0, 10, 15 and 20 percent, number of people and what each person pays.",
    },
    example: billExample,
  },
  {
    id: "invitacion",
    icon: "PartyPopper",
    title: { es: "Una invitación a mi fiesta", en: "A party invitation" },
    pitch: { es: "Fecha, lugar y botones para confirmar.", en: "Date, place and buttons to reply." },
    ask: {
      es: "Hazme una invitación para una fiesta: nombre del evento, fecha, lugar, qué traer y botones para confirmar o decir que no puedo, con un contador de cuántos van.",
      en: "Make me a party invitation: event name, date, place, what to bring and buttons to say yes or that I can't make it, with a count of how many are going.",
    },
    example: partyExample,
  },
];

export const TEMPLATE_PATHS = STARTER_TEMPLATES.map((item) => `plantilla-${item.id}`);

export function templateFromPath(path) {
  return STARTER_TEMPLATES.find((item) => `plantilla-${item.id}` === path) ?? null;
}

// The full message sent to the agent: what the visitor wants, plus the shared rules
// that keep every template in one language and one style.
export function templatePrompt(template, lang) {
  return `${template.ask[lang]} ${SHARED_RULES[lang]}`;
}

// One-page app agent: small changes the visitor can ask for after the app exists.
// In the saved replay each change adds a short <style> block (shown before approval);
// with the live agent it becomes a request that goes through the normal approval.
export const APP_CHANGES = [
  {
    id: "azul",
    label: { es: "Hazla azul", en: "Make it blue" },
    plain: { es: "Cambiar el color principal a azul.", en: "Change the main color to blue." },
    css: ":root{--accent:#2563eb}",
    ask: {
      es: "haz que el color principal (la variable --accent) sea azul #2563eb",
      en: "make the main color (the --accent variable) blue #2563eb",
    },
  },
  {
    id: "oscuro",
    label: { es: "Modo oscuro", en: "Dark mode" },
    plain: { es: "Poner fondo oscuro y letras claras.", en: "Use a dark background with light text." },
    css: ":root{--bg:#121614;--ink:#eef1ec;--card:#1c2320;--line:#33403a;--muted:#aab4ad}",
    ask: {
      es: "ponle modo oscuro: fondo oscuro, letras claras y tarjetas oscuras",
      en: "give it a dark mode: dark background, light text and dark cards",
    },
  },
  {
    id: "grande",
    label: { es: "Letra más grande", en: "Bigger text" },
    plain: { es: "Hacer la letra más grande para leerla mejor.", en: "Make the text bigger so it is easier to read." },
    css: ":root{--size:19px}",
    ask: {
      es: "haz la letra más grande, unos 19px de base",
      en: "make the text bigger, about 19px as the base size",
    },
  },
];

export function changePrompt(change, lang) {
  return lang === "en"
    ? `Change index.html: ${change.ask.en}. Keep everything else the same, write the whole index.html and don't run any commands.`
    : `Cambia index.html: ${change.ask.es}. Conserva todo lo demás, escribe index.html completo y no ejecutes comandos.`;
}

// Adds the CSS of the approved changes to a saved example, in order.
export function applyChanges(html, ids) {
  const css = ids.map((id) => APP_CHANGES.find((c) => c.id === id)?.css).filter(Boolean).join("");
  if (!css) return html;
  const block = `<style data-change>${css}</style>`;
  return html.includes("</head>") ? html.replace("</head>", `${block}</head>`) : block + html;
}

// File name for "Download my app": letters and numbers only.
export function downloadName(title) {
  const slug = String(title || "mi-app").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return `${slug || "mi-app"}.html`;
}
