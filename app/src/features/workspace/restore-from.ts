// Bringing one thing back from the trash: each kind of file has its own op.

import type { VaultClient } from "../../lib/vault/types";
import { putMarksBack } from "./set-aside";

/** Whether what lies in the trash as `trashed` was a file of `assets/`: a picture, a font, a video. */
export const isTrashedAsset = (trashed: string): boolean => /^\.trash\/[^/]+\/assets\//.test(trashed);

function restored(client: VaultClient, trashed: string): Promise<unknown> {
  if (trashed.endsWith(".canvas")) return client.restoreBoard(trashed);
  if (trashed.endsWith(".deck")) return client.restoreDeck(trashed);
  if (trashed.endsWith(".animation.svg")) return client.restoreAnimation(trashed);
  if (trashed.endsWith(".drawio") || trashed.endsWith(".drawio.svg")) return client.restoreDiagram(trashed);
  if (/^\.trash\/[^/]+\/sources\/.+\.pdf$/i.test(trashed)) return client.restoreSource(trashed);
  // Only a saved collection (`views/*.yaml`) is trashed as a YAML file.
  if (trashed.endsWith(".yaml")) return client.restoreCollection(trashed);
  if (isTrashedAsset(trashed)) return client.restoreAssets([trashed]);
  return client.restore(trashed);
}

/** Where what came back is: some ops say only that, a page's gives the page. */
const pathOf = (back: unknown): string | undefined => (typeof back === "string" ? back : (back as { meta?: { path?: string } } | null)?.meta?.path);

/** Restores what went to the trash as `trashed`; what the vault says of it now, or an error. It is a favourite again if it was one. */
export async function restoreFrom(client: VaultClient, trashed: string): Promise<unknown> {
  const back = await restored(client, trashed);
  const path = pathOf(back);
  if (path) putMarksBack(trashed, path);
  return back;
}
