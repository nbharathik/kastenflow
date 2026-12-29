// What is about to be opened, made ready: a page's code and its text, and of a
// whiteboard or a deck the code of its view only. A slip here is not said:
// opening the thing runs into it again and says so.

import { isDraft } from "../drafts";
import { useWorkspace } from "../store";
import { noteAt } from "../tree";
import { readAhead } from "./ahead";
import { loadNotePage } from "./LazyNotePage";
import { isPagePath } from "../../../lib/vault/note-name";

/** The code each kind of file opens with. Tests leave it out: what they open loads its own. */
function codeFor(path: string): Promise<unknown> | null {
  if (import.meta.env.MODE === "test") return null;
  if (path.endsWith(".canvas")) return import("../../boards/canvas/BoardCanvas");
  if (path.endsWith(".deck")) return import("../../slides/DeckView");
  return isPagePath(path) ? loadNotePage() : null;
}

/** Gets the file at `path` ready to be opened; anything else is left alone. */
export async function getReady(path: string | null | undefined): Promise<void> {
  const { client, notes, place } = useWorkspace.getState();
  // The one in front is there already.
  if (!client || !path || isDraft(path) || place.path === path) return;
  await Promise.all([
    codeFor(path)?.catch(() => {}),
    // A journal day not written yet has no file to read.
    noteAt(notes, path) && readAhead(client, path),
  ]);
}
