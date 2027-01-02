// What the "/smart" menu of a page asks for: the lists it shows, read from the
// app, and what its rows do. Loaded when the
// menu first opens, so a page that shows no smart block never needs it.

import { invoke } from "@tauri-apps/api/core";

import { inTauri } from "../../../lib/api";
import { projectTitle } from "../../boards/store";
import { runInChat } from "../../chat/run-action";
import type { SmartPageLink, SmartStarter } from "../../pages/editor/links";
import { pageLink, pageLinks } from "../../workspace/page/page-links";
import { useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import { loadStarters } from "./starters";

/** The starters and the person's own templates, as the menu shows them: what is best inside a page first, then their own. */
export const menuStarters = async (): Promise<SmartStarter[]> =>
  (await loadStarters()).sort((a, b) => Number(b.block) - Number(a.block) || Number(b.mine) - Number(a.mine)).map(({ id, name, summary, icon, words }) => ({ id, name, summary, icon, words }));

/** The smart pages the page at `from` can show, itself left out. */
export async function menuPages(from: string): Promise<SmartPageLink[]> {
  if (!inTauri()) return [];
  const found = await invoke<{ path: string }[]>("smart_pages");
  const { notes } = useWorkspace.getState();
  const links = pageLinks(() => from);
  return found.flatMap(({ path }) => {
    const note = path === from ? undefined : noteAt(notes, path);
    if (!note) return [];
    const link = pageLink(note, notes);
    return [{ embed: links.linkText?.(link) ?? note.title, title: note.title, ...(note.project ? { hint: projectTitle(notes, note.project) } : {}) }];
  });
}

/** A chat that makes a smart page for the page at `path`, as soon as the person has said what it should show. */
export function askForSmart(path: string): void {
  const note = noteAt(useWorkspace.getState().notes, path);
  void runInChat("make-smart-page", note ? [{ kind: "note", label: note.title, ref: [path] }] : [], "", { ask: "What should it show? For example, a countdown to my next talk" });
}
