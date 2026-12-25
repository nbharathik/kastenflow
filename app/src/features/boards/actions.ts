// What a person does with a whole whiteboard: rename it, copy it, move it.
// Each is one call to the core's op and what follows in the window (open
// tabs, favourites, recent places, the pages and boards that name it, the
// notice with its Undo). The core keeps the links in order.

import type { BoardMoved, VaultClient } from "../../lib/vault/types";
import { validTitle } from "../diagrams/names";
import { flushOpenPage, reloadOpenPage } from "../workspace/page/open-page";
import { usePrefs } from "../workspace/prefs";
import { saveRecent } from "../workspace/recent";
import { useWorkspace } from "../workspace/store";
import type { Say } from "../workspace/undo";
import { holdBoard } from "./canvas/state/registry";
import { trailFollows } from "./canvas/trail";
import { boardFilesChanged } from "./events";
import { boardTitle, projectTitle, useBoards } from "./store";
import { isPagePath } from "../../lib/vault/note-name";

const toast: Say = (text, how) => useWorkspace.getState().toast(text, how);
const known = (path: string) => useBoards.getState().list.find((b) => b.path === path);

/** Runs a vault call with everything open saved first, showing its error as a notice instead of throwing. */
async function attempt<T>(run: (client: VaultClient) => Promise<T>, say: Say, again: () => unknown): Promise<T | null> {
  const client = useWorkspace.getState().client;
  if (!client) return null;
  try {
    await flushOpenPage();
    return await run(client);
  } catch (err) {
    say(err instanceof Error ? err.message : String(err), { failed: true, again });
    return null;
  }
}

/** Follows a board that moved in open tabs, favourites and recent places, and reloads what was rewritten after it. */
async function follow(from: string, moved: BoardMoved): Promise<void> {
  const map = new Map(moved.moves);
  for (const [was, now] of map) {
    usePrefs.getState().moveFavourite(was, now);
    trailFollows(was, now);
  }
  if (map.size > 0) {
    const recent = useWorkspace.getState().recent.map((path) => map.get(path) ?? path);
    saveRecent(recent);
    useWorkspace.setState({ recent });
  }
  useWorkspace.getState().followMoves(map);
  for (const path of moved.relinked) if (isPagePath(path)) reloadOpenPage(path);
  boardFilesChanged([from, moved.path, ...moved.relinked]);
  // Its title and project are read from the list, by the notice and its Undo too.
  await useBoards.getState().load();
}

/** Gives a board another path. What is done on it meanwhile is written there. */
async function relocate(path: string, run: (client: VaultClient) => Promise<BoardMoved>, say: Say, again: () => unknown): Promise<BoardMoved | null> {
  let release = () => {};
  try {
    const moved = await attempt(
      (client) => {
        release = holdBoard(path);
        return run(client);
      },
      say,
      again,
    );
    if (moved && moved.moves.length > 0) await follow(path, moved);
    return moved;
  } finally {
    release();
  }
}

/** A new title: the file takes the name, and every link, embed and card that named the board follows. */
export async function renameBoard(path: string, title: string, say: Say = toast): Promise<string | null> {
  const name = title.trim();
  if (!validTitle(name)) {
    say("A title needs some text and no [ ] or | characters", "failed");
    return null;
  }
  const was = boardTitle(useBoards.getState().list, path);
  if (name === was) return path;
  const moved = await relocate(path, (c) => c.renameBoard(path, name), say, () => renameBoard(path, name));
  if (!moved) return null;
  say(`Renamed “${was}” to “${name}”`, { label: "Undo", run: (say) => renameBoard(moved.path, was, say), fits: () => known(moved.path)?.title === name });
  return moved.path;
}

/** Moves a board to a project folder, or with null out of its project. */
export async function moveBoard(path: string, project: string | null, say: Say = toast): Promise<string | null> {
  const from = known(path)?.project ?? null;
  const moved = await relocate(path, (c) => c.moveBoard(path, project), say, () => moveBoard(path, project));
  if (!moved) return null;
  if (moved.moves.length === 0) return moved.path;
  const title = boardTitle(useBoards.getState().list, moved.path);
  const { notes } = useWorkspace.getState();
  say(project ? `Moved “${title}” to ${projectTitle(notes, project)}` : `Moved “${title}” out of its project`, {
    label: "Undo",
    run: (say) => moveBoard(moved.path, from, say),
    fits: () => known(moved.path)?.project === (project ?? null),
  });
  return moved.path;
}

/** Copies a board beside itself, and opens the copy when asked to. */
export async function duplicateBoard(path: string, open = false): Promise<string | null> {
  const copy = await attempt((c) => c.duplicateBoard(path), toast, () => duplicateBoard(path, open));
  if (!copy) return null;
  await useBoards.getState().load();
  if (open) useWorkspace.getState().openPath(copy);
  toast(`Made “${boardTitle(useBoards.getState().list, copy)}”`, { label: "Undo", run: (say) => useWorkspace.getState().trash(copy, false, say), fits: () => known(copy) !== undefined });
  return copy;
}

/** Keeps a board as a template under `title`, for new boards to start from. */
export async function saveTemplate(path: string, title: string): Promise<string | null> {
  const template = await attempt((c) => c.saveBoardTemplate(path, title.trim()), toast, () => saveTemplate(path, title));
  if (!template) return null;
  toast(`Saved “${title.trim()}” as a template`, { label: "Undo", run: (say) => useWorkspace.getState().trash(template, false, say) });
  return template;
}
