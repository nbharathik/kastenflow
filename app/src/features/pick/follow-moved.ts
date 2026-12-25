// After a batch that moved pages, or its Undo: open tabs, the page beside, the
// recent pages, the favourites and the sidebar's open rows go along to the new
// paths, for the moved pages and for the sub-pages that went with them.

import type { NoteMeta } from "../../lib/vault/types";
import { followOpenRow } from "../../shell/sidebar/tree-state";
import { dropStats } from "../workspace/note-stats";
import { checkOpenPages } from "../workspace/page/open-page";
import { usePrefs } from "../workspace/prefs";
import { saveRecent } from "../workspace/recent";
import { useWorkspace } from "../workspace/store";

/** Where each note of `before` that is elsewhere in `now` went, told by its id. */
export function movedBetween(before: readonly NoteMeta[], now: readonly NoteMeta[]): Map<string, string> {
  const there = new Set(now.map((n) => n.path));
  const byId = new Map(now.flatMap((n) => (n.id ? [[n.id, n.path] as const] : [])));
  const moved = new Map<string, string>();
  for (const { id, path } of before) {
    const to = id && !there.has(path) ? byId.get(id) : undefined;
    if (to) moved.set(path, to);
  }
  return moved;
}

/** Reads the notes again and lets the window follow those that moved. `known`: where a page went, for one without an id. */
export async function followMoved(known: ReadonlyMap<string, string> = new Map()): Promise<void> {
  const ws = useWorkspace.getState();
  if (!ws.client) return;
  const fresh = await ws.client.list();
  const moved = new Map([...known, ...movedBetween(useWorkspace.getState().notes, fresh)]);
  if (moved.size > 0) {
    for (const [from, to] of moved) {
      dropStats(from);
      usePrefs.getState().moveFavourite(from, to);
      followOpenRow(from, to);
    }
    const recent = useWorkspace.getState().recent.map((path) => moved.get(path) ?? path);
    saveRecent(recent);
    useWorkspace.setState({ recent });
    ws.followMoves(moved);
  }
  await ws.refresh();
  // Pages that link to a moved one have new text on disk.
  checkOpenPages();
}
