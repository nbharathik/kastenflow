// Unused pictures into the trash from the images drawer, and back again.

import type { KeptAsset } from "../../lib/vault/asset-types";
import type { VaultClient } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import { inTrash } from "../workspace/undo";
import { trashChanged } from "../workspace/views/trash-changed";
import { assetFilesChanged } from "./events";

const nameOf = (path: string): string => path.split("/").pop() ?? path;
const originalOf = (trashed: string): string => trashed.replace(/^\.trash\/[^/]+\//, "");

/** What went to the trash, and what stayed because something uses it: a link counts here, though the drawer lists only where a picture shows. */
export function trashedWords(paths: readonly string[], kept: readonly KeptAsset[]): string {
  const went = paths.length === 1 ? `Moved “${nameOf(paths[0]!)}” to the trash` : `Moved ${paths.length} pictures to the trash`;
  if (kept.length === 0) return went;
  const stayed = kept.length === 1 ? `“${nameOf(kept[0]!.path)}” stayed, as “${kept[0]!.usedIn}” uses it` : `${kept.length} stayed, as they are still used`;
  return `${went}. ${stayed}`;
}

/** Moves the pictures to the trash as one change, and says so with an Undo. */
export async function trashPictures(client: VaultClient, paths: string[]): Promise<void> {
  let { trashed, kept } = await client.trashAssets(paths);
  const originals = trashed.map(originalOf);
  const seen = () => {
    assetFilesChanged(originals);
    trashChanged();
  };
  seen();
  useWorkspace.getState().toast(trashedWords(originals, kept), {
    label: "Undo",
    run: async () => {
      const back = await client.restoreAssets(trashed);
      seen();
      return back;
    },
    fits: async () => (await Promise.all(trashed.map(inTrash))).every(Boolean),
    again: async () => {
      ({ trashed, kept } = await client.trashAssets(originals));
      seen();
      return trashed;
    },
  });
}
