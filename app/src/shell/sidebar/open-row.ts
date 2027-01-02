// What the tree does with a row: opens it, looks beside, folds it, renames
// it and moves it. Outside the component, so that its keys, its clicks and
// its menu all do the same.

import { howFromSidebar } from "../../features/workspace/open-how";
import { stepAtTop } from "../../features/workspace/project-actions";
import { keyOfPath } from "../../features/workspace/project-order";
import { moveStep } from "../../features/workspace/reorder";
import { usePrefs } from "../../features/workspace/prefs";
import { howFrom, useWorkspace } from "../../features/workspace/store";
import type { OpenEvent } from "../../ui/useListKeys";
import { firstVisible } from "../visible-dom";
import { keysAtTop, listedAtTop } from "./landing";
import { addPage, openProjectView } from "./row-menu";
import type { SideRow, SideSection } from "./rows";
import type { SectionId } from "./sections";
import { rename, setArchivedOpen, setOpen, showMore } from "./tree-state";

/** The vault path in a row's id (rows.ts: its section, then its path). */
export const pathOfRow = (id: string): string => id.slice(id.indexOf("|") + 1).replace(/\|\d+$/, "");

/** Folds or unfolds a row that holds others; false when it holds none. */
export function foldRow(row: SideRow, open = !row.open): boolean {
  if (row.fold === null) return false;
  if (row.kind === "archived") setArchivedOpen(row.section, open);
  else setOpen(row.fold, open);
  return true;
}

export function foldSection(id: SectionId, folded: boolean): void {
  const { foldedSections, set } = usePrefs.getState();
  set({ foldedSections: folded ? [...foldedSections.filter((s) => s !== id), id] : foldedSections.filter((s) => s !== id) });
}

/** A click on a row, or Enter: a page, a file or a view opens the way asked; what only holds rows folds. */
export function openRow(row: SideRow, event: OpenEvent): void {
  if (row.kind === "view") openProjectView(row, howFrom(event));
  else if (row.kind === "more") showMore(row.list!);
  else if (row.kind === "note" || row.kind === "file") useWorkspace.getState().openPath(row.path!, howFromSidebar(event, row.path!));
  else foldRow(row);
}

/** "C": a page beside the row, in the same project or page; for a project's own row, inside it. */
export function newNear(row: SideRow | null, parent: SideRow | null): void {
  const { newPage } = useWorkspace.getState();
  if (row?.note?.kind === "project") addPage(row);
  else if (parent?.note?.kind === "project") newPage({ project: parent.note.project });
  else if (parent?.note?.kind === "page") newPage({ parent: parent.note.path });
  else newPage();
}

/** Starts typing a row's new title. The page that is open is renamed in its own title field, which has its edits. */
export function startRename(row: SideRow): boolean {
  if (row.kind === "file") {
    rename(row.id);
    return true;
  }
  if (row.kind !== "note" || !row.note || row.note.kind === "journal") return false;
  const field = row.active ? firstVisible<HTMLTextAreaElement>('.kasten-pane.is-focused textarea[aria-label="Page title"]') : null;
  if (field) {
    // Before the focus goes to the page, so that a sidebar shown only for a moment stays while the title is typed.
    field.focus();
    field.select();
  } else rename(row.id);
  return true;
}

/** Alt+↑ and Alt+↓: a page or project among those at the top, or among those beside it in its page. */
export function stepRow(row: SideRow, section: SideSection, step: -1 | 1): void {
  if (!row.note || row.kind !== "note") return;
  if (listedAtTop(section).includes(row)) stepAtTop(keysAtTop(section), keyOfPath(row.path!), step);
  else void moveStep(row.path!, step);
}

/** Makes what a section holds, for its "+". */
export function addTo(section: SectionId, newStudio: () => void): void {
  if (section === "Studios") newStudio();
  else useWorkspace.getState().newPage();
}
