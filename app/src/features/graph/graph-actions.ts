// What a click, a double click or a drag on the graph does: open the page where
// the Open menu's rules say, make the page a ghost stands for, make a page
// where the person clicked, or make a page linked from another. Writing goes
// through the vault client (the core's ops), never straight to files.

import { isDay } from "../../lib/dates";
import type { GraphNode, NoteFile, NoteMeta } from "../../lib/vault/types";
import { linkFor, placeOf } from "../workspace/links";
import type { Opens } from "../workspace/opens";
import { allUntouched, bodiesBack, landed, putBodiesBack } from "../workspace/page/body-back";
import { flushOpenPage, flushPath } from "../workspace/page/open-page";
import { howFrom, howFromName, useWorkspace, type OpenHow } from "../workspace/store";
import { noteAt } from "../workspace/tree";
import type { Keys } from "./controller";
import { nodeName } from "./graph-model";
import type { GraphOpens } from "./graph-prefs";
import { isPagePath } from "../../lib/vault/note-name";

/** Where a plain click opens: the choice made in the graph, or with `auto` the way Settings opens links, and to the right when that is the same tab. */
export function plainOpens(setting: GraphOpens, pageLinks: Opens): Opens {
  if (setting !== "auto") return setting;
  return pageLinks === "here" ? "right" : pageLinks;
}

/** Where a click opens: a key says (Ctrl a tab, Alt a split pane, Shift the side stack, Ctrl and Alt the pane to the right), else the plain way. */
export function howToOpen(keys: Pick<Keys, "ctrlKey" | "metaKey" | "shiftKey" | "altKey" | "button">, setting: GraphOpens, pageLinks: Opens): OpenHow {
  const how = howFrom(keys);
  return how === "here" ? howFromName(plainOpens(setting, pageLinks)) : how;
}

/** A missing page's title as the page is made: the index keeps links in lower case. */
export const ghostTitle = (title: string): string => title.charAt(0).toUpperCase() + title.slice(1);

const toast = (text: string, how?: "failed") => useWorkspace.getState().toast(text, how);
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The project a missing page should be made in: the one its linking pages are in, else `fallback`. */
export function projectForGhost(linkedFrom: readonly (GraphNode | undefined)[], fallback: string | null): string | null {
  const found = linkedFrom.find((n) => n?.project);
  return found?.project ?? fallback;
}

/** Makes the page a ghost stands for, without opening it. */
export async function makeGhost(node: GraphNode, project: string | null): Promise<NoteFile | null> {
  return useWorkspace.getState().create({ kind: "page", title: ghostTitle(node.title), project }, false);
}

/** Opens what a node stands for; a ghost is made first, and a day nobody wrote in opens in the journal. */
export async function openNode(node: GraphNode, how: OpenHow, project: string | null = null): Promise<void> {
  const { openPath, openJournal } = useWorkspace.getState();
  if (node.kind === "ghost" && isDay(node.title)) return openJournal(node.title, how);
  if (node.kind === "ghost") {
    const made = await makeGhost(node, project);
    if (made) openPath(made.meta.path, how);
    return;
  }
  if (node.path) openPath(node.path, how);
}

/** A new, empty page for a double click on empty space. */
export async function makePage(project: string | null): Promise<NoteFile | null> {
  return useWorkspace.getState().create({ kind: "page", title: "Untitled", project }, false);
}

/** The page a link can be written into, or null (and says why). */
function writable(source: GraphNode): NoteMeta | null {
  const { notes } = useWorkspace.getState();
  const from = source.path && source.kind !== "ghost" && isPagePath(source.path) ? noteAt(notes, source.path) : undefined;
  if (!from) toast("Only a page can hold a link. Drag from a page.");
  return from ?? null;
}

/** Writes a `[[link]]` to `target` at the end of `source`, for a drag from one node onto another; `linked` when it has one; `undone` runs once its Undo has. Whether it was written; it says what it did, or why not. */
export async function linkNodes(source: GraphNode, target: GraphNode, linked: boolean, undone?: () => void): Promise<boolean> {
  const { client, notes } = useWorkspace.getState();
  const from = writable(source);
  if (!client || !from) return false;
  const [a, b] = [nodeName(source), nodeName(target)];
  if (linked) {
    toast(`“${a}” links to “${b}” already`);
    return false;
  }
  const to = target.path ? noteAt(notes, target.path) : undefined;
  if (!to && target.kind !== "ghost") {
    toast("Only pages can be linked here. Drag onto a page.");
    return false;
  }
  try {
    await flushPath(from.path);
    const was = await client.read(from.path);
    const saved = await client.append(from.path, to ? linkFor(to, notes, placeOf(from)) : `[[${ghostTitle(target.title)}]]`);
    landed(saved);
    useWorkspace.getState().toast(`Linked “${b}” at the end of “${a}”`, bodiesBack(client, [{ was, saved }], undone));
    return true;
  } catch (err) {
    toast(`“${b}” was not linked: ${message(err)}`, "failed");
    return false;
  }
}

/** Makes a page and links it from `source` (a `[[link]]` added to the end of it), for a drag from a node to empty space. Resolves to the new page, or null (and says why). */
export async function makeLinkedPage(source: GraphNode, project: string | null): Promise<NoteFile | null> {
  const state = useWorkspace.getState();
  const { client } = state;
  const from = writable(source);
  if (!client || !from) return null;
  const made = await state.create({ kind: "page", title: "Untitled", project: source.project ?? project }, false);
  if (!made) return null;
  try {
    await flushOpenPage();
    // By title where that finds the new page, by path where another page shares it.
    const link = linkFor(made.meta, useWorkspace.getState().notes, placeOf(from));
    const was = await client.read(from.path);
    const saved = await client.append(from.path, link);
    landed(saved);
    state.toast(`Made a page linked from “${nodeName(source)}”`, {
      label: "Undo",
      fits: () => allUntouched([made, saved]),
      run: async (say) => (await putBodiesBack(client, [{ was, saved }])) && state.trash(made.meta.path, true, say),
    });
  } catch (err) {
    toast(`The page was made, but linking it from “${from.title}” failed: ${message(err)}`, "failed");
  }
  return made;
}
