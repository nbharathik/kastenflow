// What a chat has staged, to look at before anything is written. The files
// and the steps are drawn by ChangeSet.tsx; this reads them for the chat, and
// plans its steps again.

import "../../review/review.css";
import "./changes.css";

import { useEffect, useState } from "react";

import { Wait } from "../../../ui/Wait";
import { Callout } from "../../review/ui";
import type { Thread } from "../thread";
import type { ChangesView, Recalculated } from "../types";
import { loadChanges, recalcChanges } from "./changes";
import { ChangeSet } from "./ChangeSet";

export function ChangeSetView({ thread }: { thread: Thread }) {
  const [view, setView] = useState<ChangesView | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [dropped, setDropped] = useState<Recalculated["dropped"]>([]);
  const [busy, setBusy] = useState(false);
  const id = thread.id;
  const marker = `${thread.changes?.id ?? ""}:${thread.changes?.count ?? 0}`;

  // Read when opened, and again when the chat stages more or the set is replaced.
  useEffect(() => {
    let live = true;
    loadChanges(id).then(
      (loaded) => live && (setView(loaded), setProblem(null)),
      (err) => live && setProblem(err instanceof Error ? err.message : String(err)),
    );
    return () => {
      live = false;
    };
  }, [id, marker]);

  const recalc = async () => {
    setBusy(true);
    const done = await recalcChanges(id);
    setBusy(false);
    if (done.ok) {
      setDropped(done.value.dropped);
      setProblem(null);
    } else setProblem(done.error);
  };

  if (!view) {
    return (
      <div data-fold-body="" className="kasten-changes-view" aria-busy={problem === null}>
        {problem ? (
          <Callout tone="bad" icon="alert" role="alert">
            {problem}
          </Callout>
        ) : (
          <Wait className="kasten-changes-note" label="Reading the staged changes" />
        )}
      </div>
    );
  }
  return (
    <ChangeSet
      view={view}
      by="the chat"
      note="Nothing here is in your notes yet. Apply writes it all as one change that “Undo this chat's changes” takes back."
      dropped={dropped}
      problem={problem}
      busy={busy}
      onRecalc={() => void recalc()}
    />
  );
}
