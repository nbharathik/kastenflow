// Several pages dropped on a project, or on Pages, at once: moved as one
// change, with the notice and the Undo that Move in the bar gives.

import type { NoteMeta } from "../../lib/vault/types";
import { counted } from "../library/bulk";
import { moveChanges } from "../tags/views/table/bulk-changes";
import { projectTitle } from "../boards/store";
import { useWorkspace } from "../workspace/store";
import { runAll, tellAll } from "./run-all";

export async function moveTogether(notes: readonly NoteMeta[], project: string | null): Promise<void> {
  const all = useWorkspace.getState().notes;
  const where = project ? projectTitle(all, project) : "Pages";
  const { changes } = moveChanges(notes, all, project);
  const ran = await runAll(changes, { reason: `Move ${counted(notes.map((n) => n.path), "page")} to ${where}` });
  tellAll(ran, { noun: "page", did: (these) => `Moved ${these} to ${where}`, undone: "Moved back" });
}
