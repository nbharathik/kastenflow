// The notice after a capture: where it went, with Open and Undo. A new card
// goes to the trash; a quote put into a page is taken out of it again.

import type { VaultClient } from "../../lib/vault/types";
import type { UndoNotice } from "../workspace/notices";
import { useWorkspace } from "../workspace/store";
import { undoCommitted } from "../workspace/undo";
import type { Saved } from "./types";

/** The card's text without the addresses of its pictures: those change by themselves once the pictures are kept in the vault. */
const words = async (client: VaultClient, path: string): Promise<string | null> => (await client.read(path).catch(() => null))?.text.replace(/(!\[[^\]]*\])\([^)]*\)/g, "$1") ?? null;

/** Undo for a new card, while nothing was written in it. */
async function undoCard(client: VaultClient, path: string): Promise<UndoNotice | undefined> {
  const made = await words(client, path);
  if (made === null) return undefined;
  return {
    label: "Undo",
    run: (say) => useWorkspace.getState().trash(path, false, say),
    fits: async () => {
      const { flushOpenPage } = await import("../workspace/page/open-page");
      return !(await flushOpenPage()).some((file) => file.path === path) && (await words(client, path)) === made;
    },
  };
}

/** Says where a capture went. */
export async function sayKept(saved: Saved): Promise<void> {
  const { client, filesChanged, toast, openPath } = useWorkspace.getState();
  if (!client) return;
  // The lists learn of it now, not when the disk is next looked at.
  void filesChanged([saved.path]);
  const action = saved.quoted ? undoCommitted(saved.commit, { said: `Took the quote out of “${saved.title}”` }) : await undoCard(client, saved.path);
  toast(`Kept in ${saved.place}`, { open: () => openPath(saved.path), ...(action ? { action } : {}) });
}
