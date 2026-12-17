// In simple mode, technical detail (receipts, hashes, commands, terminal output) waits
// behind "See details". In technical mode it shows as before.
export default function TechDetails({ simple, english, label, className = "", children }) {
  if (!simple) return children;
  return (
    <details className={`tech-details ${className}`.trim()}>
      <summary>{label ?? (english ? "See details" : "Ver detalles")}</summary>
      <div className="tech-details-body">{children}</div>
    </details>
  );
}
