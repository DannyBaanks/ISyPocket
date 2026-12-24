import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, Copy, MessageCircle, PlayCircle, Smartphone, Terminal } from "lucide-react";
import LuxorPrimes from "./LuxorPrimes";
import RecordedSandboxRun from "./RecordedSandboxRun";

const paths = ["sandbox-luxor", "sandbox-chat", "sandbox-recording", "imessage"];

function currentPath() {
  const hash = window.location.hash.slice(1);
  return paths.includes(hash) ? hash : "";
}

function MessagesGuide({ english }) {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  const t = (es, en) => english ? en : es;
  const number = import.meta.env.VITE_PUBLIC_LINQ_NUMBER?.trim();
  const hasNumber = /^\+[1-9]\d{7,14}$/.test(number || "");
  async function copyStart() {
    try {
      await navigator.clipboard.writeText("START");
      setCopied(true);
    } catch {
      setManual(true);
    }
  }
  return (
    <section className="messages-guide">
      <h2>{t("Desde Mensajes en tu iPhone", "From Messages on your iPhone")}</h2>
      <p>{t("Solo funciona con un remitente vinculado. Instalar la app por sí solo no vincula tu número.",
        "Only linked senders can use this line. Installing the app alone won’t link your number.")}</p>
      <ol>
        <li>{t("Desde tu número vinculado, envía ", "From your linked number, send ")}<code>START</code>
          {t(" por iMessage a ", " via iMessage to ")}
          {hasNumber ? <strong>{number}</strong> : t("la línea de Linq que te dio el organizador de la prueba", "the Linq number your test host gave you")}.</li>
        <li>{t('Espera la bienvenida y envía «Crea una nota "Demo"».', 'Wait for the welcome, then send “Create a note called Demo”.')}</li>
        <li>{t("En la app ISyPocket vinculada, revisa el plan, aprueba una vez y consulta el recibo en Mensajes.",
          "In the paired ISyPocket app, review the plan and approve once. Check Messages for your receipt.")}</li>
      </ol>
      {hasNumber
        ? <a className="fire-btn" href={`sms:${number}?body=START`}>{t("Abrir START en Mensajes", "Open START in Messages")}</a>
        : <button className="copy-btn" type="button" onClick={copyStart}>
          {copied ? <Check size={16} /> : <Copy size={16} />}
          {copied ? t("START copiado", "START copied") : t("Copiar START", "Copy START")}
        </button>}
      {manual && <p role="status">{t("Escribe START en Mensajes.", "Type START in Messages.")}</p>}
      <p>{t("¿Sin vincular? Puedes probar la web sin instalar nada.", "Not linked? Try the web demo without installing anything.")}</p>
    </section>
  );
}

export default function DemoStart({ english, chatReady, checking, children }) {
  const t = (es, en) => english ? en : es;
  const [active, setActive] = useState(currentPath);
  const [luxor, setLuxor] = useState("checking");
  const panel = useRef(null);

  useEffect(() => {
    const onHash = () => setActive(currentPath());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    if (!active || (active === "sandbox-chat" && !checking && !chatReady)) return;
    panel.current.focus({ preventScroll: true });
    panel.current.scrollIntoView({ block: "start" });
  }, [active, checking, chatReady]);

  // With no choice yet (or when the user picked chat but it is paused), show Luxor
  // under the options, or the recording if Luxor is also unavailable.
  const chatKnownPaused = !checking && !chatReady;
  const effectiveActive = (active === "sandbox-chat" && chatKnownPaused) ? "" : active;
  const shown = effectiveActive || (luxor === "offline" ? "sandbox-recording" : "sandbox-luxor");
  const chatState = checking ? "checking" : chatReady ? "live" : "paused";

  const live = t("En vivo", "Live");
  const wait = t("Comprobando", "Checking");
  const routes = [
    [Terminal, t("Ejecutar Python en Luxor", "Run Python on Luxor"),
      t("Elige uno de 4 ejemplos, revisa el código y aprueba una ejecución.", "Pick one of 4 examples, review the code and approve one run."),
      luxor === "ready" ? live : luxor === "checking" ? wait : t("Sin cupo o conexión", "Unavailable")],
    [MessageCircle, t("Chatear con el agente", "Chat with the agent"),
      chatState === "paused"
        ? t("El chat en vivo está en pausa. Mientras tanto, prueba Luxor o la grabación.", "Live chat is paused for now. Try Luxor or the replay meanwhile.")
        : t("Escribe tu propia solicitud en el chat de Bubblewrap.", "Write your own request in the Bubblewrap chat."),
      chatState === "checking" ? wait : chatState === "live" ? live : t("Chat en pausa", "Chat paused")],
    [PlayCircle, t("Ver una ejecución grabada", "Watch a recorded run"),
      t("Recorre el plan, los permisos y el recibo sin ejecutar código.", "See the plan, approvals and receipt without running code."),
      t("Grabación", "Replay")],
    [Smartphone, t("Empezar por iMessage", "Start in iMessage"),
      t("Envía START y aprueba una nota en la app para iPhone.", "Text START and approve a note in the iPhone app."),
      t("Vinculación previa", "Linked only")],
  ];
  return (
    <section id="sandbox-vivo" className="demo-start">
      <div className="container">
        <div className="demo-intro">
          <div className="hero-copy">
            <h1 className="hero-title">{t("Tu agente personal, a un mensaje de distancia.", "Your personal agent, one text away.")}</h1>
            <p className="hero-lead">{t("Pide una tarea, revisa el plan y aprueba una sola vez. El recibo te muestra qué se ejecutó.",
              "Request a task, review the plan and approve once. Your receipt shows what ran.")}</p>
            <p className="demo-hint">{t("Puedes probar la web sin instalar la app.", "Try it in your browser. No app required.")}</p>
          </div>
          <nav className="demo-routes" aria-label={t("Elegir una prueba", "Choose a demo")}>
            <h2>{t("Empieza aquí", "Start here")}</h2>
            {routes.map(([Icon, title, description, state], i) => (
              <a key={paths[i]} href={`#${paths[i]}`} aria-current={shown === paths[i] ? "location" : undefined}>
                <Icon size={21} aria-hidden="true" />
                <span className="demo-label"><strong>{title}</strong>
                  <span className="demo-state" data-live={state === live}
                    data-state={paths[i] === "sandbox-chat" && chatState === "paused" ? "paused" : undefined}>{state}</span>
                  <span className="demo-description">{description}</span>
                </span>
                <ArrowDown size={17} aria-hidden="true" />
              </a>
            ))}
          </nav>
        </div>
        <div ref={panel} className="demo-panel" tabIndex={-1}>
          <div className="demo-tools">
            {effectiveActive && <a href="#sandbox-vivo"><ArrowUp size={15} />{t("Volver a las opciones", "Back to options")}</a>}
            {shown !== "sandbox-luxor" && luxor === "ready" &&
              <a href="#sandbox-luxor"><Terminal size={16} />{t("Probar Luxor en vivo", "Try Luxor live")}</a>}
            {shown !== "sandbox-recording" && <a href="#sandbox-recording"><PlayCircle size={16} />{t("Ver grabación", "Watch replay")}</a>}
          </div>
          <div hidden={shown !== "sandbox-luxor"}>
            <LuxorPrimes english={english} availability={luxor} onAvailability={setLuxor} />
          </div>
          <div hidden={shown !== "sandbox-chat"} id="sandbox-chat">{children}</div>
          <div hidden={shown !== "sandbox-recording"}><RecordedSandboxRun english={english} /></div>
          <div hidden={shown !== "imessage"} id="imessage"><MessagesGuide english={english} /></div>
        </div>
      </div>
    </section>
  );
}
