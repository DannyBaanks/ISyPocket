import { Download } from "lucide-react";
import { lockedPreview } from "../lib/viewMode";

// Shows a small web app inside a sandboxed frame: scripts run, but with an opaque
// origin, no forms, popups or top navigation, and a policy that blocks network requests.
// With downloadName it also offers the same locked page as a file to keep.
export default function AppPreview({ html, title, caption, downloadName, downloadLabel }) {
  const locked = lockedPreview(html);
  function download() {
    // The file keeps the same no-network policy. It is saved, never opened here,
    // so it can't run with this site's origin.
    const url = URL.createObjectURL(new Blob([locked], { type: "text/html;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = downloadName;
    link.rel = "noopener";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <figure className="app-preview">
      <iframe
        title={title}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        srcDoc={locked}
      />
      {(caption || downloadName) && (
        <figcaption>
          {caption && <span>{caption}</span>}
          {downloadName && (
            <button type="button" className="copy-btn app-download" onClick={download}>
              <Download size={15} aria-hidden="true" />{downloadLabel}
            </button>
          )}
        </figcaption>
      )}
    </figure>
  );
}
