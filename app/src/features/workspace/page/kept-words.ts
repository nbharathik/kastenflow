// Words an earlier run of the app could not save, kept on this computer
// (unsaved.ts). A few seconds after the start one line says so, and again at
// each start until the person has looked; the list (KeptWords.tsx) then opens,
// copies or drops each. The palette opens it again for as long as there is
// something in it.

import { useEffect } from "react";
import { create } from "zustand";

import { isDraft } from "../drafts";
import { titleOf } from "../names";
import { useWorkspace } from "../store";
import { noteAt } from "../tree";
import { leftUnsaved, shownLeft, type Left } from "./unsaved";
import { isPagePath } from "../../../lib/vault/note-name";

/** How long after a vault opens the line comes: the pages that open with it have taken their own words back by then. */
const AFTER_MS = 4_000;

/** Between a page and a file of its code, in what the words are kept under. */
const FILE_OF = "\u0000";

/** What kept words are: a page's (or a page that was never made), those of a whiteboard, a file of text with an editor of its own, or a
 * drawing or deck, which only its editor can read. */
export type KeptKind = "page" | "board" | "text" | "drawing";

export function kindOf({ path }: Left): KeptKind {
  if (path.includes(FILE_OF)) return "text";
  if (isDraft(path) || isPagePath(path)) return "page";
  if (path.endsWith(".canvas")) return "board";
  return /\.(?:deck|drawio)$/.test(path) ? "drawing" : "text";
}

/** The file the words are about, and the page it belongs to when it is a file of that page's code. */
export function fileOf({ path }: Left): { path: string; file?: string } {
  const [page = path, file] = path.split(FILE_OF);
  return file === undefined ? { path } : { path: page, file };
}

/** What a person calls it. */
export function nameOf(left: Left): string {
  const typed = left.retitled?.trim() || left.title?.trim();
  if (typed) return typed;
  if (isDraft(left.path)) return "Untitled";
  const note = noteAt(useWorkspace.getState().notes, left.path);
  return note ? titleOf(note) : left.path.slice(left.path.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "") || "Untitled";
}

export const useKeptWords = create<{ open: boolean; list: Left[] }>(() => ({ open: false, list: [] }));

/** Reads the list again; it closes once there is nothing in it. */
export function readKeptWords(): void {
  const list = leftUnsaved();
  useKeptWords.setState((s) => ({ list, open: s.open && list.length > 0 }));
}

export function showKeptWords(): void {
  const list = leftUnsaved();
  shownLeft(list);
  if (list.length > 0) useKeptWords.setState({ list, open: true });
  else useWorkspace.getState().toast("There are no words left that were not saved");
}

export const hideKeptWords = (): void => useKeptWords.setState({ open: false });

/** The line for what the person was not shown yet, if there is any. */
export function tellKeptWords(): void {
  const left = leftUnsaved().filter((one) => one.seen === undefined);
  if (left.length === 0) return;
  const kinds = left.map(kindOf);
  const what = kinds.includes("drawing") ? "Changes to" : "Words from";
  const which = left.length === 1 ? `“${nameOf(left[0]!)}”` : `${left.length} ${kinds.every((kind) => kind === "page") ? "pages" : "files"}`;
  useWorkspace.getState().toast(`${what} ${which} were not saved last time`, { label: "Look", run: showKeptWords });
}

/** Says it once, a moment after a vault opens. */
export function useKeptWordsAtStart(): void {
  const client = useWorkspace((s) => s.client);
  useEffect(() => {
    if (!client || client.kind === "preview") return;
    const timer = setTimeout(tellKeptWords, AFTER_MS);
    return () => clearTimeout(timer);
  }, [client]);
}
