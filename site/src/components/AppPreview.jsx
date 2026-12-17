import { lockedPreview } from "../lib/viewMode";

// Shows a small web app inside a sandboxed frame: scripts run, but with an opaque
// origin, no forms, popups or top navigation, and a policy that blocks network requests.
export default function AppPreview({ html, title, caption }) {
  return (
    <figure className="app-preview">
      <iframe
        title={title}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        srcDoc={lockedPreview(html)}
      />
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}
