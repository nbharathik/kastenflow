// What an undo did: all reverted, or where it stopped and why. History, a
// session's story and the chat say it the same way.

import type { Undone } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import { BUTTON, Callout } from "./ui";
import { count } from "./words";

export type Outcome = Undone | { error: string };

export function UndoOutcome({ outcome }: { outcome: Outcome }) {
  const notes = useWorkspace((s) => s.notes);
  const openPath = useWorkspace((s) => s.openPath);
  if ("error" in outcome) {
    return (
      <Callout tone="bad" icon="alert" role="alert">
        The undo did not run: {outcome.error}
      </Callout>
    );
  }
  const { reverted, conflict } = outcome;
  if (!conflict) {
    return (
      <Callout tone="ok" role="status">
        Reverted {count(reverted.length, "change")}.
      </Callout>
    );
  }
  const exists = notes.some((n) => n.path === conflict.path);
  return (
    <Callout tone="warn" icon="alert" role="alert">
      <p>
        <span className="font-medium">The undo stopped at “{conflict.summary}”</span>
        {reverted.length > 0 ? `, after reverting ${count(reverted.length, "change")}.` : "."}
      </p>
      <p className="mt-1">
        <code className="font-mono text-12">{conflict.path}</code>: {conflict.detail}
      </p>
      {exists && (
        <button type="button" className={`${BUTTON} mt-2`} onClick={() => openPath(conflict.path)}>
          Open the note
        </button>
      )}
    </Callout>
  );
}
