import { useState } from "react";
import { ChevronRight, Play, RotateCcw } from "lucide-react";
import recording from "../data/recorded-primes.json";
import ScriptBlock from "./ScriptBlock";
import TechDetails from "./TechDetails";

export default function RecordedSandboxRun({ english, simple = false }) {
  const [step, setStep] = useState(0);
  const copy = english ? {
    title: "Recorded run · The first 20 primes",
    description: "Watch a real Bubblewrap run with a scripted plan. No new code runs during playback.",
    stages: ["Request", "Plan", "Approval", "Receipt"],
    request: "Write a Python script that prints the first 20 primes and their sum.",
    plan: "The plan proposes writing /workspace/primos.py.",
    approvals: "The recording includes two separate one-time approvals, one for writing the script and one for running it.",
    result: "Bubblewrap ran the script. The sum is 639.",
    next: ["Show plan", "Show approvals", "Show recorded result"],
    restart: "Replay from the start",
    evidence: "Download recorded evidence",
    receiptLabel: "See the receipt",
  } : {
    title: "Ejecución grabada · Los primeros 20 primos",
    description: "Mira una ejecución real en Bubblewrap con un plan preparado. Al reproducirla no se ejecuta código nuevo.",
    stages: ["Solicitud", "Plan", "Aprobación", "Recibo"],
    request: "Escribe un script de Python que imprima los primeros 20 números primos y su suma.",
    plan: "El plan propone escribir /workspace/primos.py.",
    approvals: "La grabación incluye dos permisos de un solo uso, uno para escribir el script y otro para ejecutarlo.",
    result: "Bubblewrap ejecutó el script. La suma es 639.",
    next: ["Ver plan", "Ver aprobaciones", "Ver resultado grabado"],
    restart: "Volver al inicio de la grabación",
    evidence: "Descargar evidencia grabada",
    receiptLabel: "Ver el comprobante",
  };
  const evidenceUrl = `data:application/json;charset=utf-8,${encodeURIComponent(recording.receipt.evidence)}`;

  return (
    <section className="recorded-run" id="sandbox-recording">
      <h2><Play size={17} aria-hidden="true" /> {copy.title}</h2>
      <div className="recorded-content">
        <p>{simple ? (english
          ? "A run that already happened, step by step: the request, the plan, the OK and the result. Nothing runs again."
          : "Una prueba que ya se hizo, paso a paso: lo que se pidió, el plan, el permiso y el resultado. No se ejecuta nada de nuevo.")
          : copy.description}</p>
        <ol className="recorded-stages">
          {copy.stages.map((stage, index) => (
            <li key={stage} aria-current={step === index ? "step" : undefined}>{stage}</li>
          ))}
        </ol>
        <div className="recorded-panel" aria-live="polite">
          {step === 0 && <p>{copy.request}</p>}
          {step === 1 && <><p>{copy.plan}</p><ScriptBlock code={recording.script} file={recording.file} /></>}
          {step === 2 && <><p>{copy.approvals}</p>
            <TechDetails simple={simple} english={english}><code>{recording.command}</code></TechDetails></>}
          {step === 3 && (
            <>
              <p>{copy.result}</p>
              <pre className="trace-output notranslate" translate="no"><code>{recording.stdout}</code></pre>
              <TechDetails simple={simple} english={english} label={copy.receiptLabel}>
                <code>{recording.receipt.code} · SHA-256 {recording.receipt.sha256}</code>
                <a className="copy-btn" href={evidenceUrl} download={`${recording.receipt.code}.json`}>{copy.evidence}</a>
              </TechDetails>
            </>
          )}
        </div>
        <button className="copy-btn" type="button" onClick={() => setStep(step === 3 ? 0 : step + 1)}>
          {step === 3 ? <RotateCcw size={14} /> : <ChevronRight size={14} />}
          {step === 3 ? copy.restart : copy.next[step]}
        </button>
      </div>
    </section>
  );
}
