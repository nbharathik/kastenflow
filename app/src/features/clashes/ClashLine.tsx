import "./line.css";

import type { ReactNode } from "react";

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

/** A board or a deck, which fills its pane, with the line above it. What is inside stays the same element whether the line shows or not, so an editor keeps its undo. */
export function WithClashLine({ path, children }: { path: string; children: ReactNode }) {
  return (
    <div className="flex h-full flex-col">
      <ClashLine path={path} />
      <div key="view" className="relative min-h-0 flex-1">
        {children}
      </div>
    </div>
  );
}
