// What each commit changed, read once: commits never change, so every place
// that shows one (History, a session's story, the files another computer
// changed) shares the answer.

import type { ChangedFile, VaultClient } from "../../lib/vault/types";

/** Per client, by commit id. */
const read = new WeakMap<VaultClient, Map<string, ChangedFile[]>>();
/** Commits read at the same time at most: each is a look into the history. */
const AT_ONCE = 6;

export function knownFiles(client: VaultClient | null, id: string): ChangedFile[] | null {
  return (client && read.get(client)?.get(id)) ?? null;
}

export async function filesOf(client: VaultClient, id: string): Promise<ChangedFile[]> {
  const known = knownFiles(client, id);
  if (known) return known;
  const files = await client.commitChanges(id);
  const map = read.get(client) ?? new Map<string, ChangedFile[]>();
  map.set(id, files);
  read.set(client, map);
  return files;
}

/** The files of many commits, a few at a time; null for one that could not be read. */
export async function filesOfAll(client: VaultClient, ids: readonly string[]): Promise<(ChangedFile[] | null)[]> {
  const out: (ChangedFile[] | null)[] = ids.map(() => null);
  let next = 0;
  const work = async () => {
    while (next < ids.length) {
      const at = next++;
      out[at] = await filesOf(client, ids[at]!).catch(() => null);
    }
  };
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, ids.length) }, work));
  return out;
}
