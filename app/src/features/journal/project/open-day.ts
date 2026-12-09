// One way to write a journal day as a page: in a pane to the right, with the
// same editor as any page, so the page being read stays where it is and the
// day keeps its own scroll, undo and focus. A day nobody wrote in is made, by
// the core's journal op, only when someone asks to open it for writing.

import { said } from "../../../lib/said";
import type { VaultClient } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";

interface Day {
  client: VaultClient;
  /** The project's folder, or null for the vault's own journal. */
  folder: string | null;
  date: string;
  /** The day's page when it exists. */
  path: string | null;
}

/** Opens the day to the right; the path of its page, or null when it could not be made. */
export async function openDayRight({ client, folder, date, path }: Day): Promise<string | null> {
  const ws = useWorkspace.getState();
  // The vault's day shows as the journal does (a blank day offers to start).
  if (folder === null) {
    await ws.openJournal(date, "right");
    return `journal/${date.slice(0, 4)}/${date}.md`;
  }
  let at = path;
  if (!at) {
    try {
      const note = await client.journal(date, folder);
      ws.noteChanged(note.meta);
      at = note.meta.path;
    } catch (err) {
      said("Could not open the day")(err);
      return null;
    }
  }
  ws.openPath(at, "right");
  return at;
}
