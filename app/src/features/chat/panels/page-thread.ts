// The chat behind a page's AI panel. It is the chat engine's own thread (the store, the review of what it
// stages, the saved copy in the app's data folder), tied to the page the way a deck's assistant is: the
// backend keeps the tie, so a restart finds the page's chat again. Never in the page's file.

import type { NoteMeta } from "../../../lib/vault/types";
import { titleOf } from "../../workspace/names";
import { useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import { bindingOf } from "../binding/target";
import { noteChip } from "../context";
import { selectionChip } from "../selection/chip";
import { useChat } from "../store";
import { chipKey, type Chip } from "../thread";
import type { AskedBlock, PanelEntry } from "./state";

type Page = Pick<PanelEntry, "key" | "path" | "id">;

/** The thread of a page, or the saved chat of it that could not be brought back. */
export type Resolved = string | { failed: string };

/** Panel key to the thread this window holds for it. */
const threads = new Map<string, string>();

/** Forgets which thread each page has here (the vault changed, or a test starts again). */
export const forgetPageThreads = (): void => threads.clear();

/** The page's note as the list has it now: by id, so a rename is followed, else by path. */
export function noteOfPanel(page: Pick<Page, "path" | "id">, notes: readonly NoteMeta[]): NoteMeta | undefined {
  return (page.id ? notes.find((n) => n.id === page.id) : undefined) ?? noteAt(notes, page.path);
}

const stem = (path: string) => path.slice(path.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "") || path;

/** The page as the thread's context: its chip. */
function pageChip(page: Page): Chip {
  const note = noteOfPanel(page, useWorkspace.getState().notes);
  return note ? noteChip(note) : { kind: "note", label: stem(page.path), ref: [page.path] };
}

/** Where the page is now: a panel opened before a rename or a move still holds the old path, and the tie must follow the page. */
const pathOf = (page: Page) => noteOfPanel(page, useWorkspace.getState().notes)?.path ?? page.path;

const tieOf = (page: Page) => bindingOf({ kind: "page", path: pathOf(page) }, useWorkspace.getState().notes);

/** A new thread about the page alone. It is not opened in the dock, and it does not follow the page in front. It is tied to the page when its first message is sent. */
export function freshThreadOfPage(page: Page): string {
  const chat = useChat.getState();
  const id = chat.start({ context: [pageChip(page)], open: false, follow: false });
  chat.bindWhenSent(id, tieOf(page));
  threads.set(page.key, id);
  return id;
}

/** The page's thread: the one this window has, else the chat tied to the page from an earlier run (read back first), else a new one. A chat that is tied to the page and cannot be read is not hidden by a new one: the answer says which. */
export async function threadOfPage(page: Page): Promise<Resolved> {
  const chat = useChat.getState();
  const known = threads.get(page.key);
  if (known && chat.threads[known]) return known;
  const found = await chat.ensure().threadFor(tieOf(page)).catch(() => null);
  if (!found) return freshThreadOfPage(page);
  if (!useChat.getState().threads[found.id] && !(await useChat.getState().adopt(found.id))) return { failed: found.id };
  threads.set(page.key, found.id);
  return found.id;
}

/** Tries a chat that could not be brought back once more. */
export async function retryPageThread(page: Page, failed: string): Promise<Resolved> {
  if (!(await useChat.getState().retryAdopt(failed))) return { failed };
  threads.set(page.key, failed);
  return failed;
}

/** Another chat for the page, leaving the old one in the list; the tie moves to the new one. */
export async function newThreadOfPage(page: Page, from: string): Promise<string> {
  const chat = useChat.getState();
  const id = await chat.newThreadFrom(from, { context: [pageChip(page)], open: false, follow: false });
  chat.bindWhenSent(id, tieOf(page));
  threads.set(page.key, id);
  return id;
}

/** Keeps the block "Ask AI" was chosen on with the thread, as a selection of the page. False when the thread already holds five. */
export function addBlockContext(id: string, page: Page, block: AskedBlock): boolean {
  const note = noteOfPanel(page, useWorkspace.getState().notes);
  const title = note ? titleOf(note) : stem(page.path);
  const chip = selectionChip({ source: { kind: "page", path: pathOf(page) }, text: block.text, ...(block.heading ? { heading: block.heading } : {}), title }, true);
  const chat = useChat.getState();
  const held = chat.threads[id]?.context.some((c) => chipKey(c) === chipKey(chip));
  return held || chat.keepSelection(id, chip);
}
