import { useEffect, useState } from "react";
import { Terminal } from "lucide-react";
import recording from "../data/recorded-primes.json";

export default function LuxorPrimes({ english }) {
  const [available, setAvailable] = useState(false);
  const [running, setRunning] = useState(false);
  const [outcome, setOutcome] = useState(null);
  const [error, setError] = useState("");
  const t = (es, en) => english ? en : es;

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/sandbox-luxor", { cache: "no-store", signal: controller.signal })
      .then(async (response) => setAvailable(response.ok && (await response.json()).available === true))
      .catch(() => {});
    return () => controller.abort();
  }, []);

  async function run() {
    setRunning(true);
    setError("");
    setOutcome(null);
    try {
      const response = await fetch("/api/sandbox-luxor", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: crypto.randomUUID(), action: "first-20-primes", approve: true }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(response.status === 429 ? "quota" : "unavailable");
        setAvailable(false);
        return;
      }
      setOutcome(data);
    } catch {
      setError("unavailable");
    } finally {
      setRunning(false);
    }
  }

  if (!available && !running && !error && !outcome) return null;

  return (
    <details className="recorded-run" id="sandbox-luxor">
      <summary><Terminal size={17} aria-hidden="true" /> {t("Ejecutar en Luxor · Los primeros 20 primos", "Run on Luxor · The first 20 primes")}</summary>
      <div className="recorded-content">
        <p>{t(
          "Revisa el script. Al aprobarlo, Luxor abre una máquina Linux temporal, ejecuta Python y la cierra.",
          "Review the script. Once approved, Luxor starts a temporary Linux machine, runs Python and closes it.",
        )}</p>
        <pre className="trace-output"><code>{recording.script}</code></pre>
        <button type="button" className="fire-btn" disabled={!available || running} onClick={run}>
          {running ? t("Ejecutando en Luxor…", "Running on Luxor…") : t("Aprobar y ejecutar (1×)", "Approve and run (1×)")}
        </button>
        {error && <p role="alert">{error === "quota"
          ? t("Se agotó el cupo de ejecuciones en Luxor. Puedes ver la grabación.", "The Luxor run allowance has been used. You can still view the recording.")
          : t("Luxor no pudo completar la ejecución. Puedes ver la grabación.", "Luxor could not complete the run. You can still view the recording.")}</p>}
        {outcome && (
          <div className="recorded-panel" role="status">
            <p>{t("Resultado real de Luxor", "Live output from Luxor")}</p>
            <pre className="trace-output"><code>{outcome.stdout}</code></pre>
            <code>{outcome.receipt.code} · SHA-256 {outcome.receipt.sha256}</code>
            <a className="copy-btn" download={`${outcome.receipt.code}.json`}
              href={`data:application/json;charset=utf-8,${encodeURIComponent(outcome.receipt.evidence)}`}>
              {t("Descargar evidencia de Luxor", "Download Luxor evidence")}
            </a>
          </div>
        )}
      </div>
    </details>
  );
}
