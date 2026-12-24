// The Undo of a notice, for a change that is one commit in history. Taking it
// back can be refused: a page it touched changed since, and then nothing is
// undone. Every such Undo goes through here, so that none of them says a change
// was taken back when it was not (src/test/undo-notices.test.ts holds it so).

import type { VaultClient } from "../../lib/vault/types";
import { useWorkspace } from "./store";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Nothing was undone, because the file at `path` changed since. */
export class NotUndone extends Error {
  constructor(
    readonly path: string,
    /** How it changed, to stand inside a sentence. */
    readonly how: string,
  ) {
    super(`Not undone: ${path} changed since (${how}).`);
    this.name = "NotUndone";
  }
}

/** Takes the change `commit` back, as a new commit. Throws a sentence when it is not undone: a `NotUndone`, or what went wrong. */
export async function takeBack(client: Pick<VaultClient, "undoCommit">, commit: string): Promise<void> {
  const { conflict } = await client.undoCommit(commit);
  if (conflict) throw new NotUndone(conflict.path, conflict.detail.toLowerCase());
}

/**
 * The Undo to offer in the notice of a change: `said` is what the person is
 * told once it is taken back, and `after` has whatever shows it read again.
 * Undefined when the change left no commit to take back (history is off, or
 * nothing changed).
 */
export function undoNotice(commit: string | null | undefined, said: string, after?: () => unknown): { label: string; run: () => void } | undefined {
  const { client, toast } = useWorkspace.getState();
  if (!commit || !client) return undefined;
  const run = async () => {
    try {
      await takeBack(client, commit);
    } catch (err) {
      return toast(message(err));
    }
    try {
      await after?.();
    } catch {
      // It is undone; what shows it is read again at the next change on disk.
    }
    toast(said);
  };
  return { label: "Undo", run: () => void run() };
}
