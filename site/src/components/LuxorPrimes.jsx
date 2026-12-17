import { useEffect, useState } from "react";
import { Terminal } from "lucide-react";
import catalogue from "../data/luxor-examples.json";
import ScriptBlock, { randomId } from "./ScriptBlock";
import TechDetails from "./TechDetails";

const { examples } = catalogue;

export default function LuxorPrimes({ english, simple = false, availability, onAvailability }) {
  const available = availability === "ready";
  const [retry, setRetry] = useState(0);
  const [running, setRunning] = useState(false);
  const [outcome, setOutcome] = useState(null);
  const [error, setError] = useState("");
  const [exampleId, setExampleId] = useState(examples[0].id);
  const t = (es, en) => english ? en : es;
  const lang = english ? "en" : "es";
  const example = examples.find((item) => item.id === exampleId) ?? examples[0];

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    let mounted = true;
    onAvailability("checking");
    fetch("/api/sandbox-luxor", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const ready = response.ok && (await response.json()).available === true;
        if (mounted) onAvailability(ready ? "ready" : "offline");
      })
      .catch(() => { if (mounted) onAvailability("offline"); })
      .finally(() => clearTimeout(timer));
    return () => {
      mounted = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [retry, onAvailability]);

  function choose(id) {
    if (running) return;
    setExampleId(id);
    setOutcome(null);
    setError("");
  }

  async function run() {
    setRunning(true);
    setError("");
    setOutcome(null);
    try {
      const response = await fetch("/api/sandbox-luxor", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: randomId(), action: example.id, approve: true }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(response.status === 429 ? "quota" : "unavailable");
        onAvailability("offline");
        return;
      }
      if (!data?.receipt?.evidence || !data.stdout) throw new Error("invalid_result");
      setOutcome({ ...data, exampleId: example.id });
    } catch {
      onAvailability("offline");
      setError("unavailable");
    } finally {
      setRunning(false);
    }
  }

  return (
    <section className="recorded-run" id="sandbox-luxor">
      <h2><Terminal size={20} aria-hidden="true" /> {simple
        ? t("Ejemplos listos para probar", "Ready-made examples to try")
        : t("Python en Luxor · Ejemplos listos para correr", "Python on Luxor · Ready-to-run examples")}</h2>
      <div className="recorded-content">
        {!available && !running && !error && <p role="status">{availability === "checking"
          ? t("Comprobando Luxor…", "Checking Luxor…")
          : t("Luxor no está disponible. Puedes leer los scripts y ver la grabación de los primos.",
            "Luxor is unavailable. You can still read the scripts and watch the primes recording.")}</p>}
        {!available && availability !== "checking" && <button type="button" className="copy-btn"
          onClick={() => { setError(""); setRetry((n) => n + 1); }}>{t("Reintentar conexión", "Retry connection")}</button>}
        <p>{simple ? t(
          "Elige un ejemplo. Abajo ves exactamente lo que va a correr. Si das permiso, corre una sola vez en una computadora temporal sin internet, que luego se borra.",
          "Pick an example. Below is exactly what will run. If you give your OK, it runs once on a temporary computer with no internet, which is then deleted.",
        ) : t(
          "Elige un ejemplo y revisa el script. Al aprobarlo, Luxor abre una máquina Linux temporal sin red, ejecuta Python y la cierra.",
          "Pick an example and review the script. Once approved, Luxor starts a temporary Linux machine with no network, runs Python and closes it.",
        )}</p>
        <fieldset className="example-picker">
          <legend>{t("Ejemplos", "Examples")}</legend>
          {examples.map((item) => (
            <button key={item.id} type="button" aria-pressed={item.id === example.id}
              disabled={running} onClick={() => choose(item.id)}>{item.title[lang]}</button>
          ))}
        </fieldset>
        <p>{example.summary[lang]}</p>
        <ScriptBlock code={example.script} file={example.file}
          label={t("Esto es lo que apruebas", "This is what you approve")} />
        {available && !outcome && <button type="button" className="fire-btn" disabled={running} onClick={run}>
          {running ? t("Ejecutando en Luxor…", "Running on Luxor…") : t("Aprobar y ejecutar (1×)", "Approve and run (1×)")}
        </button>}
        {error && <p role="alert">{error === "quota"
          ? t("Se agotó el cupo de ejecuciones en Luxor. Puedes ver la grabación.", "The Luxor run allowance has been used. You can still view the recording.")
          : t("Luxor no pudo completar la ejecución. Puedes ver la grabación.", "Luxor could not complete the run. You can still view the recording.")}</p>}
        {outcome && (
          <div className="recorded-panel" role="status">
            <p>{simple ? t("Listo. Esto respondió la computadora:", "Done. This is what the computer returned:")
              : t("Resultado real de Luxor", "Live output from Luxor")}</p>
            <pre className="trace-output notranslate" translate="no"><code>{outcome.stdout}</code></pre>
            <TechDetails simple={simple} english={english}
              label={t("Ver el comprobante", "See the receipt")}>
              <code>{outcome.receipt.code} · SHA-256 {outcome.receipt.sha256}</code>
              <a className="copy-btn" download={`${outcome.receipt.code}.json`}
                href={`data:application/json;charset=utf-8,${encodeURIComponent(outcome.receipt.evidence)}`}>
                {t("Descargar evidencia de Luxor", "Download Luxor evidence")}
              </a>
            </TechDetails>
            <button type="button" className="copy-btn" onClick={() => setOutcome(null)}>
              {t("Probar otro ejemplo", "Try another example")}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
