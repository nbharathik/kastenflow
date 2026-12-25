// "Template…" in the slash menu of an empty page: the gallery, and filling
// the page from the template picked.

import { useShell } from "../../../lib/store";
import type { NoteMeta, VaultClient } from "../../../lib/vault/types";
import { projectTemplateFor } from "../../projects/page-template";
import { readyToType } from "../../templates/ready-to-type";
import { useWorkspace } from "../store";
import { undoCommitted } from "../undo";
import { passTyping } from "./open-page";
import type { PageSession } from "./page-session";
import type { useNoteSession } from "./use-note-session";

/** The page's newest change is the filling; without history there is nothing to take back with one press. */
async function offerUndo(client: VaultClient, path: string): Promise<void> {
  const [newest] = await client.history(path, 1).catch(() => []);
  const undo = undoCommitted(newest?.message.startsWith("template: ") ? newest.id : null, { said: "The page is empty again" });
  if (undo) useWorkspace.getState().toast("Filled from the template", undo);
}

/** Opens the gallery on the project's own template when it names one;
 * nothing shows until asked. */
export function useTemplateFill(
  client: VaultClient,
  session: PageSession,
  onReload: ReturnType<typeof useNoteSession>["reload"],
  live: NoteMeta,
): () => void {
  /** Fills the blank page from a template; the page goes on either way. */
  const fillFrom = async (template: string) => {
    passTyping(session);
    await session.close();
    const filled = await useWorkspace.getState().applyTemplate(session.path, template);
    // Refused (toasted): the page goes on with a live session all the same.
    const next = filled ?? (await client.read(session.path).catch(() => null));
    if (next) onReload(next);
    readyToType(true);
    if (filled) await offerUndo(client, session.path);
  };
  // The list is read when the gallery opens, not subscribed to: a save elsewhere must not draw the page.
  return () => useShell.getState().openGallery({ onPick: (template: string) => void fillFrom(template), select: projectTemplateFor(live, useWorkspace.getState().notes) ?? undefined });
}
