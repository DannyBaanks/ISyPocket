// Code the visitor approves. Each line is its own block so line breaks and
// indentation survive page translators and inherited white-space rules.
export default function ScriptBlock({ code, file, label }) {
  const lines = String(code ?? "").replace(/\n$/, "").split("\n");
  return (
    <figure className="script-block notranslate" translate="no">
      {(file || label) && (
        <figcaption>
          {file && <span className="mono">{file}</span>}
          {label && <span>{label}</span>}
        </figcaption>
      )}
      <pre className="trace-output" data-lines={lines.length}><code>
        {lines.map((line, index) => (
          // eslint-disable-next-line react/no-array-index-key -- lines are static text
          <span className="script-line" key={index}>{line || " "}{"\n"}</span>
        ))}
      </code></pre>
    </figure>
  );
}

export function randomId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
