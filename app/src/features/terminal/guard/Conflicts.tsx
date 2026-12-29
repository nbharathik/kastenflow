// The changes "Undo all" had to leave, because something was changed on top of
// them since: each by name, with the reason and the way to it.

import { Button, IconButton } from "../../../ui/Button";
import { describeChange } from "../../review/change-words";
import { useWorkspace } from "../../workspace/store";
import { titleOf } from "../../workspace/names";
import type { UndoConflict } from "../types";

export function Conflicts({ conflicts, onClose }: { conflicts: UndoConflict[]; onClose(): void }) {
  const notes = useWorkspace((s) => s.notes);
  return (
    <section className="kg-left" aria-label="Not undone">
      <header>
        <h3>Not undone</h3>
        <IconButton icon="close" size="sm" label="Close this list" onClick={onClose} />
      </header>
      <ul>
        {conflicts.map((one) => {
          const note = notes.find((n) => n.path === one.path);
          return (
            <li key={`${one.commit} ${one.path}`}>
              <div>
                <strong>{note ? titleOf(note) : describeChange(one.summary).subject}</strong>
                <p>{one.detail}</p>
              </div>
              {note && (
                <Button size="sm" onClick={() => useWorkspace.getState().openPath(one.path, "tab")}>
                  Open the page
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
