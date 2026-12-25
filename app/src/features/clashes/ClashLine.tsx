import "./line.css";

import { openClash } from "./open";
import { useClashes } from "./store";

/** One quiet line atop a page that another computer changed in the same place, on either version of it. */
export function ClashLine({ path }: { path: string }) {
  const copy = useClashes((s) => s.byPath.get(path)?.copy);
  if (copy === undefined) return null;
  return (
    <div className="kasten-note-banner is-clash" role="note" aria-label="Changed on two computers">
      <span>Changed on two computers</span>
      <button type="button" onClick={() => openClash(copy)}>
        Choose
      </button>
    </div>
  );
}
