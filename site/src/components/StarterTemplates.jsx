import { Calculator, ListChecks, MessageCircle, PartyPopper, PlayCircle, Store, Terminal } from "lucide-react";
import { STARTER_TEMPLATES, templatePrompt } from "../data/starterTemplates";
import AppPreview from "./AppPreview";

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

// What a template makes, a saved example to try right away, and the button that
// asks the live agent to build it. The agent still asks before writing anything.
export function TemplatePanel({ english, template, chatState, luxorReady, onAskAgent }) {
  const lang = english ? "en" : "es";
  const t = (es, en) => english ? en : es;
  const prompt = templatePrompt(template, lang);
  return (
    <section className="template-panel" id={`plantilla-${template.id}`}>
      <div className="template-copy">
        <p className="template-kicker">{t("Plantilla", "Template")}</p>
        <h2>{template.title[lang]}</h2>
        <p>{template.pitch[lang]}</p>
        <div className="template-ask">
          <span>{t("Esto es lo que le pedimos al agente:", "This is what we ask the agent:")}</span>
          <p>“{template.ask[lang]}”</p>
        </div>
        {chatState === "live" ? (
          <>
            <button type="button" className="fire-btn template-go" onClick={() => onAskAgent(prompt, template.ask[lang])}>
              <MessageCircle size={17} />{t("Pedirle al agente que la haga", "Ask the agent to make it")}
            </button>
            <p className="template-note">{t("Antes de crear el archivo, el agente te pide permiso. Tú decides.",
              "Before it creates the file, the agent asks for your OK. You decide.")}</p>
          </>
        ) : (
          <p className="template-note" role="status">
            {chatState === "checking"
              ? t("Comprobando si el agente está disponible…", "Checking whether the agent is available…")
              : t("El agente en vivo está en pausa ahora mismo. El ejemplo de esta plantilla sí funciona: pruébalo.",
                "The live agent is paused right now. This template’s example does work, so give it a try.")}
            {chatState === "paused" && <span className="template-alt">
              {luxorReady && <a href="#sandbox-luxor"><Terminal size={15} />{t("Probar un ejemplo en vivo", "Try a live example")}</a>}
              <a href="#sandbox-recording"><PlayCircle size={15} />{t("Ver cómo funciona", "See how it works")}</a>
            </span>}
          </p>
        )}
      </div>
      <AppPreview
        html={template.example(lang)}
        title={t(`Ejemplo: ${template.title.es}`, `Example: ${template.title.en}`)}
        caption={t("Ejemplo guardado de esta plantilla. Pruébalo aquí mismo.", "Saved example of this template. Try it right here.")}
      />
    </section>
  );
}
