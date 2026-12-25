// The technical text behind a plain message, folded away until asked for:
// what a server or program really said, to read or to copy into a report.

import { useEffect, useId, useState } from "react";

import { Button } from "../../../ui/Button";
import { Words } from "../../../ui/Words";
import { copyToClipboard } from "../copy";

/** How long the copy button says how it went. */
const SAID_MS = 2000;

export function Details({ text }: { text: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), SAID_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <div className="flex min-w-0 flex-col items-start gap-1">
      <Button tone="quiet" size="sm" className="-ml-2" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
        Details
      </Button>
      {open && (
        <div id={id} className="flex w-full min-w-0 flex-col items-start gap-1">
          <pre className="m-0 max-h-48 w-full overflow-y-auto rounded-md border border-line bg-canvas px-2 py-1.5 font-mono text-12 whitespace-pre-wrap text-muted select-text [overflow-wrap:anywhere]" tabIndex={0} role="group" aria-label="Details">
            {text}
          </pre>
          <Button tone="quiet" size="sm" className="-ml-2" onClick={() => void copyToClipboard(text).then((went) => setCopied(went ? "yes" : "no"))}>
            <span aria-live="polite"><Words room="Copied">{copied === "yes" ? "Copied" : copied === "no" ? "Could not copy" : "Copy"}</Words></span>
          </Button>
        </div>
      )}
    </div>
  );
}
