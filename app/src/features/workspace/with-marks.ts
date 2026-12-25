// Undoing a change from History, or putting the vault back to an earlier
// point, can bring things out of the trash without Restore. The places those
// had in Favourites and among the pins come back with them (set-aside.ts).

import type { Trashed, VaultClient } from "../../lib/vault/types";
import { anySetAside, putMarksBack } from "./set-aside";

/** The calls that can take files out of the trash without naming them. */
const TURN_BACK = ["undoCommit", "undoSession", "restoreVault", "restoreToCheckpoint"] as const;

type Call = (...args: unknown[]) => Promise<unknown>;

const inTrash = (client: VaultClient): Promise<Trashed[] | null> => client.listTrash().catch(() => null);

/** The files of the kinds that can be favourites. */
async function filesOf(client: VaultClient): Promise<Set<string>> {
  const lists = await Promise.all([client.list(), client.boards(), client.decks(), client.diagrams()]);
  return new Set(lists.flat().map(({ path }) => path));
}

/** `client`, whose calls that turn changes back give what they bring out of the trash its marks again. */
export function withMarks(client: VaultClient): VaultClient {
  const out = { ...client } as unknown as Record<string, Call>;
  for (const name of TURN_BACK) {
    const call = out[name];
    if (!call) continue;
    out[name] = async (...args) => {
      const before = anySetAside() ? await inTrash(client) : null;
      const answer = await call(...args);
      if (!before?.length) return answer;
      try {
        const after = await inTrash(client);
        const left = after && new Set(after.map(({ trashed }) => trashed));
        const gone = left ? before.filter(({ trashed }) => !left.has(trashed)) : [];
        // Out of the trash is not always back: the trash may have been emptied again.
        const files = gone.length > 0 ? await filesOf(client) : null;
        for (const { trashed, original } of gone) if (files?.has(original)) putMarksBack(trashed, original);
      } catch {
        // The change itself is done; only the marks could not be looked up.
      }
      return answer;
    };
  }
  return out as unknown as VaultClient;
}
