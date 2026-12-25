// Pictures and files pasted into a quick note: kept in the vault's assets,
// and linked from the vault's root, as nobody knows yet where the note will be.

import { isImageFile, keepFile } from "../lib/vault/assets";
import type { VaultClient } from "../lib/vault/types";

const linkTo = (file: File, path: string): string => {
  const name = path.split("/").at(-1)!;
  const to = `/${path}`.replace(/%/g, "%25").replace(/\s/g, "%20").replace(/\(/g, "%28").replace(/\)/g, "%29");
  return isImageFile(file) ? `![](${to})` : `[${name.replace(/[[\]\\]/g, "\\$&")}](${to})`;
};

/** Keeps `files`, and gives their links and the first thing that went wrong. */
export async function addFiles(client: Pick<VaultClient, "saveAsset" | "importSource">, files: readonly File[]): Promise<{ links: string[]; problem: string | null }> {
  const links: string[] = [];
  let problem: string | null = null;
  for (const file of files) {
    try {
      links.push(linkTo(file, await keepFile(client, file)));
    } catch (err) {
      problem ??= err instanceof Error ? err.message : String(err);
    }
  }
  return { links, problem };
}
