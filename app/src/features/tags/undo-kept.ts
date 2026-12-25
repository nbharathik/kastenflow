// Undo for a change of a tag in a vault without history: the core holds what
// it changed until the next one, and puts it back whole.

import { reloadLists } from "../workspace/reload";
import type { UndoNotice } from "../workspace/notices";
import { flushOpenPage, reloadOpenPage } from "../workspace/page/open-page";
import { useWorkspace } from "../workspace/store";

/** `then` runs once it is back (without it the lists and the open page are read again); `said` is what the person is told. */
export function undoKept(id: string | undefined, { said, then }: { said?: string; then?: () => Promise<unknown> } = {}): UndoNotice | undefined {
  if (!id) return undefined;
  return {
    label: "Undo",
    run: async (say) => {
      const { client } = useWorkspace.getState();
      if (!client) return false;
      // Typing waiting to be written is a change like any other, so it is seen as one.
      await flushOpenPage();
      await client.undoTagChange(id);
      if (then) await then();
      else {
        await reloadLists();
        reloadOpenPage();
      }
      if (said) say(said);
      return true;
    },
  };
}
