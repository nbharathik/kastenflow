// Taking a change that is one commit in history back. The vault can refuse: a
// page it touched changed since, and then nothing is undone. Every feature that
// takes a commit back goes through here (a notice's Undo does so by itself, in
// undo.ts), so that none of them says a change was taken back when it was not
// (src/test/undo-notices.test.ts holds it so).

import type { VaultClient } from "../../lib/vault/types";

/** It cannot be undone any more, however often it is tried: what it would change is not as it was left. The message says so. */
export class NoLongerFits extends Error {}

/** Nothing was undone, because the file at `path` changed since. */
export class NotUndone extends NoLongerFits {
  constructor(
    readonly path: string,
    /** How it changed, to stand inside a sentence. */
    readonly how: string,
  ) {
    super(`Not undone: ${path} changed since (${how}).`);
    this.name = "NotUndone";
  }
}

/** Takes the change `commit` back, as a new commit. Throws a sentence when it is not undone: a `NotUndone`, or what went wrong.
 * `watched`: it is an import, which says how far it is. */
export async function takeBack(client: Pick<VaultClient, "undoCommit">, commit: string, watched = false): Promise<void> {
  const { conflict } = await (watched ? client.undoCommit(commit, true) : client.undoCommit(commit));
  if (conflict) throw new NotUndone(conflict.path, conflict.detail.charAt(0).toLowerCase() + conflict.detail.slice(1));
}
