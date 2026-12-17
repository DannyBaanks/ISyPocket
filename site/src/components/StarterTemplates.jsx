import { useState } from "react";
import { Calculator, ListChecks, MessageCircle, PartyPopper, PlayCircle, RotateCcw, Sparkles, Store, Terminal } from "lucide-react";
import { APP_CHANGES, STARTER_TEMPLATES, applyChanges, downloadName, templatePrompt } from "../data/starterTemplates";
import AppPreview from "./AppPreview";
import ScriptBlock from "./ScriptBlock";
import TechDetails from "./TechDetails";

const ICONS = { Calculator, ListChecks, PartyPopper, Store };

// The big first question: pick something to make instead of facing a blank chat.
export function TemplatePicker({ english, current }) {
  const lang = english ? "en" : "es";
  return (
    <div className="template-picker">
      <h2>{english ? "What do you want to make?" : "¿Qué quieres crear?"}</h2>
      <ul>
        {STARTER_TEMPLATES.map((item) => {
          const Icon = ICONS[item.icon];
          return (
            <li key={item.id}>
              <a href={`#plantilla-${item.id}`} aria-current={current === item.id ? "true" : undefined}>
                <Icon size={24} aria-hidden="true" />
                <strong>{item.title[lang]}</strong>
                <span>{item.pitch[lang]}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// What a template makes and a saved example to try right away. With the live agent
// on, a button asks it to build the app (it still asks before writing anything).
// With it paused, a saved replay walks through the same steps, approval included.
// Either way the visitor can ask for small changes and download the result.
// Nothing in this panel talks to a server: the replay and the changes run here.
export function TemplatePanel({ english, simple = true, template, chatState, luxorReady, onAskAgent }) {
  const lang = english ? "en" : "es";
  const t = (es, en) => english ? en : es;
  const prompt = templatePrompt(template, lang);
  const example = template.example(lang);
  const [replay, setReplay] = useState(null); // null | "asked" | "done" | "rejected"
  const [pending, setPending] = useState(null); // id of a change waiting for approval
  const [applied, setApplied] = useState([]);
  const html = applyChanges(example, applied);
  const live = chatState === "live";
  const waiting = replay === "asked" || replay === "rejected";
  const change = APP_CHANGES.find((c) => c.id === pending);

  const restart = () => { setReplay(null); setPending(null); setApplied([]); };

  return (
    <section className="template-panel" id={`plantilla-${template.id}`}>
      <div className="template-copy">
        <p className="template-kicker">{t("Agente de apps de una página", "One-page app agent")}</p>
        <h2>{template.title[lang]}</h2>
        <p>{template.pitch[lang]}</p>
        <div className="template-ask">
          <span>{t("Esto es lo que le pedimos al agente:", "This is what we ask the agent:")}</span>
          <p>“{template.ask[lang]}”</p>
        </div>
        {live ? (
          <>
            <button type="button" className="fire-btn template-go" onClick={() => onAskAgent(prompt, template.ask[lang])}>
              <MessageCircle size={17} />{t("Pedirle al agente que la haga", "Ask the agent to make it")}
            </button>
            <p className="template-note">{t("Antes de crear el archivo, el agente te pide permiso. Tú decides.",
              "Before it creates the file, the agent asks for your OK. You decide.")}</p>
          </>
        ) : chatState === "checking" ? (
          <p className="template-note" role="status">{t("Comprobando si el agente está disponible…", "Checking whether the agent is available…")}</p>
        ) : (
          <div className="template-replay">
            <p className="template-note" role="status">
              {t("El agente en vivo está en pausa ahora mismo. Puedes ver una repetición guardada de cómo la hace, con el mismo paso de permiso.",
                "The live agent is paused right now. You can watch a saved replay of how it makes this, with the same approval step.")}
            </p>
            {!replay && (
              <button type="button" className="fire-btn template-go" disabled={Boolean(pending)} onClick={() => { setPending(null); setApplied([]); setReplay("asked"); }}>
                <PlayCircle size={17} />{t("Ver al agente hacerla", "Watch the agent make it")}
              </button>
            )}
            {replay && (
              <ol className="replay-steps" aria-label={t("Repetición guardada", "Saved replay")}>
                <li className="replay-you"><span>{t("Tú", "You")}</span>{template.ask[lang]}</li>
                <li className="replay-agent"><span>{t("Agente", "Agent")}</span>{t("Voy a crear tu app en un solo archivo, index.html.", "I'll make your app as a single file, index.html.")}</li>
                {replay === "asked" && (
                  <li className="replay-approval">
                    <p className="approval-plain">{t("El agente quiere crear el archivo index.html. ¿Le das permiso? Solo vale para esta vez.",
                      "The agent wants to create the file index.html. Do you give your OK? It only counts this once.")}</p>
                    <TechDetails simple={simple} english={english} label={t("Ver el código", "See the code")}>
                      <ScriptBlock code={example} file="/workspace/index.html" label={t("Esto es lo que apruebas", "This is what you approve")} />
                    </TechDetails>
                    <div className="sandbox-approval-actions">
                      <button type="button" className="fire-btn" onClick={() => setReplay("done")}>{t("Aprobar (1×)", "Approve (1×)")}</button>
                      <button type="button" className="copy-btn" onClick={() => setReplay("rejected")}>{t("Rechazar", "Reject")}</button>
                    </div>
                  </li>
                )}
                {replay === "done" && <li className="replay-agent" role="status"><span>{t("Agente", "Agent")}</span>{t("Listo, creé index.html. Ya puedes usar tu app.", "Done, I created index.html. Your app is ready to use.")}</li>}
                {replay === "rejected" && <li className="replay-agent" role="status"><span>{t("Agente", "Agent")}</span>{t("Entendido, no creé nada.", "Understood, I didn't create anything.")}</li>}
              </ol>
            )}
            <p className="template-note small">{t("Es una repetición: tu permiso aquí no manda nada a ningún servidor.",
              "This is a replay: your OK here sends nothing to any server.")}</p>
            {chatState === "paused" && <span className="template-alt">
              {luxorReady && <a href="#sandbox-luxor"><Terminal size={15} />{t("Probar un ejemplo en vivo", "Try a live example")}</a>}
            </span>}
          </div>
        )}

        {!waiting && (
          <div className="app-changes">
            <h3><Sparkles size={16} aria-hidden="true" />{t("Pídele un cambio a la app", "Ask for a change to the app")}</h3>
            <div className="app-change-chips">
              {APP_CHANGES.map((c) => (
                <button key={c.id} type="button" className="quick-prompt-btn" aria-pressed={applied.includes(c.id)}
                  disabled={Boolean(pending) || applied.includes(c.id)} onClick={() => setPending(c.id)}>{c.label[lang]}</button>
              ))}
              {applied.length > 0 && !pending && (
                <button type="button" className="copy-btn" onClick={() => setApplied([])}><RotateCcw size={14} />{t("Quitar cambios", "Undo changes")}</button>
              )}
            </div>
            {change && (
              <div className="sandbox-approval app-change-approval" aria-label={t("Permiso de un solo uso", "One-time approval")}>
                <p className="approval-plain">{t(`El agente quiere cambiar index.html: ${change.plain.es} ¿Le das permiso? Solo vale para esta vez.`,
                  `The agent wants to change index.html: ${change.plain.en} Do you give your OK? It only counts this once.`)}</p>
                <TechDetails simple={simple} english={english} label={t("Ver el cambio", "See the change")}>
                  <ScriptBlock code={`<style>${change.css}</style>`} file="/workspace/index.html" label={t("Esto es lo que se agrega", "This is what gets added")} />
                </TechDetails>
                <div className="sandbox-approval-actions">
                  <button type="button" className="fire-btn" onClick={() => { setApplied((list) => [...list, change.id]); setPending(null); }}>{t("Aprobar (1×)", "Approve (1×)")}</button>
                  <button type="button" className="copy-btn" onClick={() => setPending(null)}>{t("Rechazar", "Reject")}</button>
                </div>
              </div>
            )}
            <p className="template-note small">{live
              ? t("Estos cambios se prueban aquí, sobre el ejemplo guardado. Cuando el agente te haga tu app, también puedes pedírselos a él.",
                "These changes are tried here, on the saved example. Once the agent makes your app, you can ask it for them too.")
              : t("Cada cambio te pide permiso y se hace aquí, en tu navegador.", "Each change asks for your OK and happens here, in your browser.")}</p>
          </div>
        )}
      </div>
      {waiting ? (
        <div className="app-placeholder" role="status">
          <p>{replay === "asked"
            ? t("Aquí aparece tu app cuando le des permiso.", "Your app shows up here once you give your OK.")
            : t("No se creó nada porque no diste permiso.", "Nothing was created because you didn't give your OK.")}</p>
          {replay === "rejected" && <button type="button" className="copy-btn" onClick={restart}><RotateCcw size={14} />{t("Empezar otra vez", "Start over")}</button>}
        </div>
      ) : (
        <AppPreview
          html={html}
          title={t(`Ejemplo: ${template.title.es}`, `Example: ${template.title.en}`)}
          caption={replay === "done"
            ? t("Tu app, hecha en la repetición. Pruébala aquí mismo.", "Your app, made in the replay. Try it right here.")
            : t("Ejemplo guardado de esta plantilla. Pruébalo aquí mismo.", "Saved example of this template. Try it right here.")}
          downloadName={downloadName(template.title[lang])}
          downloadLabel={t("Descargar mi app", "Download my app")}
        />
      )}
    </section>
  );
}
