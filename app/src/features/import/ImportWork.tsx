// A look or an import under way: what it is doing, how far it is, and Cancel.
// A quick one shows nothing, so the view does not flash.

import { formatCount } from "../../lib/format-count";
import { Button } from "../../ui/Button";
import { useAfter } from "../../ui/Wait";
import { LABELS, canStop, cancel, doing, useImportJob, type Busy } from "./job";

/** Nothing shows for this long. */
const QUIET_MS = 400;

export function ImportWork({ busy }: { busy: Busy }) {
  const job = useImportJob();
  const { at } = job;
  const late = useAfter(QUIET_MS);
  const known = at !== null && at.total > 0;
  const words = doing(job);
  return (
    // It takes the keys as it comes, so Tab goes to Cancel once that shows.
    <section className="kasten-import-work" aria-label={LABELS[busy]} tabIndex={-1} data-import-now>
      {late && (
        <>
          <div className="kasten-import-work-words">
            {/* The words are said once per stage; the count would talk without end. */}
            <span role="status">{words}…</span>
            {known && at.stage !== "copying" && (
              <span className="kasten-import-work-count" aria-hidden="true">
                {formatCount(Math.min(at.done, at.total))} of {formatCount(at.total)}
              </span>
            )}
          </div>
          <div className="kasten-import-work-bar">
            <progress max={known ? at.total : undefined} value={known ? at.done : undefined} aria-label={words} />
            <Button size="sm" disabled={!canStop(job)} onClick={cancel}>
              Cancel
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
