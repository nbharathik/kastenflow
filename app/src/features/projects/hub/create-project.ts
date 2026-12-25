// Making a project: a name is all it takes, and it opens with the caret in its
// page. A setup (a few pages, a whiteboard, sometimes a deck) is added to a
// project that is there, as one commit that Undo takes back.

import type { SetupInfo } from "../../../lib/vault/project-types";
import { focusPageSoon } from "../../../shell/sidebar/focus-page";
import { flushOpenPage } from "../../workspace/page/open-page";
import { reloadLists } from "../../workspace/reload";
import { useWorkspace } from "../../workspace/store";
import { undoCommitted, untouched } from "../../workspace/undo";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Makes a blank project, and opens it unless told not to. Its page's path; null when the core refused (the notice says why). */
export async function createProject(title: string, open = true): Promise<string | null> {
  const name = title.trim();
  if (!name || !useWorkspace.getState().client) return null;
  // Typing waiting to be written goes first, as its own change.
  await flushOpenPage();
  const { create, toast } = useWorkspace.getState();
  const made = await create({ kind: "project", title: name, template: null }, open);
  if (!made) return null;
  if (open) focusPageSoon(made.meta.title);
  toast(`Created “${made.meta.title}”`, {
    label: "Undo",
    run: (say) => useWorkspace.getState().trash(made.meta.path, false, say),
    // Its folder goes with it: only while nothing was made in it.
    fits: () => useWorkspace.getState().notes.every((n) => n.path === made.meta.path || n.project !== made.meta.project) && untouched(made),
  });
  return made.meta.path;
}

/** A project a setup is added to. */
export interface SetupHome {
  folder: string;
  title: string;
}

/** Adds what a setup makes to the project; what is there already stays as it is. False when the core refused. */
export async function addSetup(project: SetupHome, setup: Pick<SetupInfo, "id" | "name">): Promise<boolean> {
  const { client, toast } = useWorkspace.getState();
  if (!client) return false;
  try {
    await flushOpenPage();
    const applied = await client.applySetup(setup.id, { kind: "existing", folder: project.folder });
    await reloadLists();
    toast(`Added ${setup.name} to “${project.title}”`, undoCommitted(applied.commit, { said: `Took ${setup.name} back out of “${project.title}”`, then: reloadLists }));
    return true;
  } catch (err) {
    toast(message(err), "failed");
    return false;
  }
}
