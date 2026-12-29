// What undoing a session needs to know, and taking an undo back: how many of its
// changes are left to undo (a chat asks first only when there are many), and
// "Undo the undo", which undoes the commits an undo made. And taking back some of
// a session's changes, which says how far it came as undoing all of it does.

import type { Undone, VaultClient } from "../../lib/vault/types";
import { changesLeft, undoneIds } from "./group";

/** How far back the history is read for a session's commits. */
const LOOK_BACK = 300;
const SESSIONS = 50;

/** Changes a chat may undo at once. More than this are asked about first, with their count. */
export const ASK_OVER = 5;

/** How many changes undoing the chat whose own session this is would revert: a second agent in it has a session beside the chat's.
 * Without end when they are too long ago to count. */
export async function changesInChat(client: VaultClient, session: string): Promise<number> {
  const [sessions, commits] = await Promise.all([client.sessions(SESSIONS), client.history(null, LOOK_BACK)]);
  const its = sessions.filter((s) => s.id === session || s.chat === session);
  return its.length > 0 ? its.reduce((n, s) => n + changesLeft(s, commits), 0) : Number.POSITIVE_INFINITY;
}

/** Takes single changes back, the newest first, each as a new commit. Stops, and
 * says where, at one that something written since stands in the way of. */
export async function undoChanges(client: VaultClient, newestFirst: readonly string[]): Promise<Undone> {
  const reverted: string[] = [];
  for (const id of newestFirst) {
    const outcome = await client.undoCommit(id);
    reverted.push(...outcome.reverted);
    if (outcome.conflict) return { reverted, conflict: outcome.conflict };
  }
  return { reverted, conflict: null };
}

/** Takes an undo back: the commits that undid `reverted` are themselves undone,
 * newest first, so the notes are as they were before the undo. Stops, and says
 * where, at a change made since that it would overwrite. */
export async function undoTheUndo(client: VaultClient, reverted: readonly string[]): Promise<Undone> {
  const wanted = new Set(reverted);
  // Each change taken back is a commit of its own, so a long undo is looked for as far back as it goes.
  const log = await client.history(null, LOOK_BACK + 2 * reverted.length);
  const redone: string[] = [];
  // An undo that was itself taken back earlier has nothing left to take back.
  const gone = undoneIds(log);
  for (const commit of log.filter((c) => c.undoes !== null && c.undoes !== undefined && wanted.has(c.undoes) && !gone.has(c.id))) {
    const outcome = await client.undoCommit(commit.id);
    redone.push(...outcome.reverted);
    if (outcome.conflict) return { reverted: redone, conflict: outcome.conflict };
  }
  return { reverted: redone, conflict: null };
}
