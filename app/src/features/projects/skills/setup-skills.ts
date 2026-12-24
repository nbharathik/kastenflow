// "Set up Skills": the Skills project, the #skill tag database and three starter pages, made in one step by the
// core (or the preview), then the project opens. Safe to run again: it only adds what is missing, and the toast
// says which it was. Skills are pages an AI reads before it writes (the `skills` tool and `kasten://skills`).

import { flushOpenPage } from "../../workspace/page/open-page";
import { reloadLists } from "../../workspace/reload";
import { useWorkspace } from "../../workspace/store";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Sets up Skills and opens the Skills project; false when it could not (the notice says why). */
export async function setUpSkills(): Promise<boolean> {
  const { client, toast } = useWorkspace.getState();
  if (!client) return false;
  try {
    // Typing waiting to be written goes first, as its own change.
    await flushOpenPage();
    const done = await client.setupSkills();
    await reloadLists();
    useWorkspace.getState().openPath(done.project);
    toast(done.written.length > 0 ? "Skills are set up: three pages to edit in the Skills project" : "Skills were already set up");
    return true;
  } catch (err) {
    toast(message(err), "failed");
    return false;
  }
}
