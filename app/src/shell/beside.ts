// What stands beside each part of a pane's path, for the list the part opens:
// of a page or a project what it is among in the sidebar, of a view the other
// views.

import { boardTitle, useBoards } from "../features/boards/store";
import { isDiagramPath } from "../features/diagrams/names";
import { useDiagrams } from "../features/diagrams/store";
import { journalOf } from "../features/journal/day-path";
import { sourceTitle, useSources } from "../features/sources/store";
import { deckTitle, useDecks } from "../features/slides/store";
import { iconOf, titleOf } from "../features/workspace/names";
import { besideAtTop } from "../features/workspace/project-actions";
import { isArchived } from "../features/workspace/project-order";
import { useWorkspace } from "../features/workspace/store";
import type { Place, ViewId } from "../features/workspace/tabs";
import { holderOf, inboxCards, journalDays, noteAt, projects, rowsUnder, tagCounts } from "../features/workspace/tree";
import type { NoteMeta } from "../lib/vault/types";
import { lineIcon } from "../ui/glyph";
import { availableNav, placeOfNav } from "./nav";
import type { OpenTarget } from "./open-menu";

export interface Beside {
  id: string;
  icon: string;
  title: string;
  target: OpenTarget;
}

const ofNotes = (notes: readonly NoteMeta[]): Beside[] => notes.map((n) => ({ id: n.path, icon: iconOf(n), title: titleOf(n), target: n.path }));

/** The views, as the sidebar lists them. */
export const viewsBeside = (): Beside[] => [
  { id: "home", icon: lineIcon("home"), title: "Home", target: { view: "home" } },
  ...availableNav().map((item) => ({ id: item.id, icon: lineIcon(item.icon), title: item.label, target: placeOfNav(item.id) })),
];

/** The notes a note is among: those in the page or project it is in, or the pages and projects at the top. */
export function notesBeside(notes: readonly NoteMeta[], note: NoteMeta): Beside[] {
  if (note.kind === "journal") return ofNotes(journalDays(notes, journalOf(note.path)));
  const holder = holderOf(notes, note);
  if (holder) return ofNotes(rowsUnder(notes, holder));
  if (note.kind === "project" && isArchived(note)) return ofNotes(projects(notes).filter(isArchived));
  const inbox = inboxCards(notes);
  return ofNotes(inbox.some((n) => n.path === note.path) ? inbox : besideAtTop(notes, note));
}

/** What a view opens one of, besides the one at `place`. */
export function placesBeside({ view, path }: Place): Beside[] {
  const { notes } = useWorkspace.getState();
  const at = (p: string, icon: string, title: string): Beside => ({ id: p, icon, title, target: { view: view as ViewId, path: p } });
  if (view === "boards") return useBoards.getState().list.map((b) => ({ ...at(b.path, lineIcon("board"), boardTitle(useBoards.getState().list, b.path)), target: b.path }));
  if (view === "slides") return useDecks.getState().list.map((d) => ({ ...at(d.path, lineIcon("present"), deckTitle(useDecks.getState().list, d.path)), target: d.path }));
  if (path && isDiagramPath(path)) return useDiagrams.getState().list.map((d) => ({ ...at(d.path, lineIcon("diagram"), d.title), target: d.path }));
  if (view === "highlights") return (useSources.getState().list ?? []).map((s) => at(s.path, lineIcon("book"), sourceTitle(useSources.getState().list, s.path)));
  if (view === "tags") return tagCounts(notes).map(({ tag }) => at(`#${tag}`, lineIcon("tag"), `#${tag}`));
  if (view === "overview") return projects(notes).map((p) => at(p.path, iconOf(p), titleOf(p)));
  if (view === "journal") return ofNotes(journalDays(notes, journalOf(path)));
  const note = path ? noteAt(notes, path) : undefined;
  return note ? notesBeside(notes, note) : [];
}
