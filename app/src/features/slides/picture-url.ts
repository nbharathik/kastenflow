// The address of a picture on a slide. The window's policy lets the address be shown, not read: an animation's still, which is drawn again
// in the colours of its slide, gets its text through the vault.

import { isAnimationPath, readStillWith } from "@kasten-slides/react";

import { fileUrl } from "../../lib/vault/file-url";
import type { VaultClient } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";

export function pictureUrl(client: Pick<VaultClient, "animation"> | null, path: string): string | undefined {
  const url = fileUrl(path) ?? undefined;
  if (url && client && isAnimationPath(path)) readStillWith(url, async () => (await client.animation(path)).text);
  return url;
}

/** The same for the open vault, for whatever shows slides outside the editor. */
export const vaultPicture = (path: string): string | undefined => pictureUrl(useWorkspace.getState().client, path);
