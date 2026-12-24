// A look or an import under way: what it is doing, how far it is, and Cancel.
// A quick one shows nothing, so the view does not flash.

import { useEffect, useState } from "react";

import { formatCount } from "../../lib/format-count";
import type { ImportProgress } from "../../lib/vault/types";
import { Button } from "../../ui/Button";
import { useAfter } from "../../ui/Wait";
import { hearProgress } from "./run";

const STAGES: Record<ImportProgress["stage"], string> = {
  unpacking: "Unpacking the zip file",
  reading: "Reading the notes",
  preparing: "Getting everything ready",
  writing: "Writing to your vault",
  saving: "Saving it as one change",
};

/** Nothing shows for this long. */
const QUIET_MS = 400;

export function ImportWork({ label, stopping, onCancel }: { label: string; stopping: boolean; onCancel(): void }) {
  const [at, setAt] = useState<ImportProgress | null>(null);
  const late = useAfter(QUIET_MS);
  useEffect(() => {
    return hearProgress(setAt);
  }, []);
  const known = at !== null && at.total > 0;
  const words = stopping ? "Stopping" : at ? STAGES[at.stage] : label;
  return (
    <section className="kasten-import-work" aria-label={label} hidden={!late}>
      <div className="kasten-import-work-words">
        {/* The words are said once per stage; the count would talk without end. */}
        <span role="status">{words}…</span>
        {known && (
          <span className="kasten-import-work-count" aria-hidden="true">
            {formatCount(Math.min(at.done, at.total))} of {formatCount(at.total)}
          </span>
        )}
      </div>
      <div className="kasten-import-work-bar">
        <progress max={known ? at.total : undefined} value={known ? at.done : undefined} aria-label={words} />
        {/* What is being saved is written already: from there on, Undo takes it back. */}
        <Button size="sm" disabled={stopping || at?.stage === "saving"} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </section>
  );
}
