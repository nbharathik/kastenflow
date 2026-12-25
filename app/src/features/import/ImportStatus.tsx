// A look or an import that goes on while another view is open: a quiet line in
// the status bar, or in the pane's row where there is none, which leads back to
// it, with its Cancel.

import { Icon } from "../../ui/Icon";
import { useWorkspace } from "../workspace/store";
import { canStop, cancel, doing, openImport, useImportJob } from "./job";

const QUIET = "shrink-0 rounded px-1.5 py-0.5 text-muted hover:bg-hover hover:text-ink";

export function ImportStatus() {
  const busy = useImportJob((s) => s.busy !== null && s.busy !== "undoing");
  const here = useWorkspace((s) => s.place.view === "import");
  return busy && !here ? <UnderWay /> : null;
}

function UnderWay() {
  const job = useImportJob();
  const { at } = job;
  const words = doing(job);
  const part = at && at.total > 0 && !job.stopping ? `${Math.floor((100 * Math.min(at.done, at.total)) / at.total)}%` : "";
  return (
    <span role="group" aria-label="Import" className="flex shrink-0 items-center text-12">
      <button type="button" onClick={openImport} title="Open Import" aria-label={`${words}. Open Import`} className={`${QUIET} flex items-center gap-1.5 tabular-nums`}>
        <Icon name="import" className="size-3.5" />
        <span className="max-sm:hidden">{words}</span>
        {part && <span>{part}</span>}
      </button>
      <button type="button" onClick={cancel} disabled={!canStop(job)} aria-label="Cancel the import" className={`${QUIET} disabled:opacity-50`}>
        Cancel
      </button>
    </span>
  );
}
