// Giving a tag another name everywhere, or making it one with another tag. The
// core writes it as one commit; the window follows: open tabs of the tag, the
// view it was left on, the lists. One Undo takes it back.

import type { TagRename } from "../../../lib/vault/types";
import { reloadLists } from "../../workspace/reload";
import { flushOpenPage, reloadOpenPage } from "../../workspace/page/open-page";
import { useWorkspace } from "../../workspace/store";
import { openPaths } from "../../workspace/tabs";
import type { UndoNotice } from "../../workspace/notices";
import { undoCommitted } from "../../workspace/undo";
import { undoKept } from "../undo-kept";
import { viewKey } from "../active-view";
import { doneWords } from "./words";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The view the tag was left on, under its new name. */
function carryView(from: string, to: string): void {
  try {
    const had = localStorage.getItem(viewKey(from));
    if (had !== null) localStorage.setItem(viewKey(to), had);
  } catch {
    // The first view shows next time.
  }
}

async function follow(from: string, to: string): Promise<void> {
  carryView(from, to);
  await reloadLists();
  reloadOpenPage();
  // Tabs showing the tag's database show it under its new name, however it was written there.
  const { layout, followMoves } = useWorkspace.getState();
  const shown = openPaths(layout).filter((path) => path.toLowerCase() === `#${from}`.toLowerCase());
  followMoves(new Map([`#${from}`, ...shown].map((path) => [path, `#${to}`])));
}

function undoOf(done: TagRename): UndoNotice | undefined {
  const { from, to } = done;
  const told = { said: done.merging ? `#${from} and #${to} are two tags again` : `#${to} is #${from} again`, then: () => follow(to, from) };
  const whole = undoCommitted(done.commit, told);
  if (whole) return whole;
  // Two tags that became one cannot be told apart by a new name.
  return done.merging ? undoKept(done.undo, told) : { label: "Undo", run: () => renameTag(to, from) };
}

/** Renames it and says so; false when it was refused, which is told. */
export async function renameTag(from: string, to: string): Promise<boolean> {
  const { client, toast } = useWorkspace.getState();
  if (!client) return false;
  try {
    // Typing waiting to be written is written first: the change is made in the files.
    await flushOpenPage();
    const done = await client.renameTag(from, to);
    await follow(done.from, done.to);
    toast(doneWords(done), undoOf(done));
    return true;
  } catch (err) {
    toast(message(err), "failed");
    return false;
  }
}
