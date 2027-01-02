// A row for each kind of file: a page, whiteboard, deck, diagram or PDF, with
// where it lives, when it changed and what else can be done with it.

import type { BoardInfo, DeckInfo, DiagramInfo, NoteMeta, SourceInfo } from "../../../../../lib/vault/types";
import { useShell } from "../../../../../lib/store";
import { lineIcon } from "../../../../../ui/glyph";
import type { IconName } from "../../../../../ui/icons";
import { projectTitle } from "../../../../boards/store";
import { movePageToTrash } from "../../../../projects/trash/request";
import { linkFor } from "../../../links";
import { iconOf, titleOf } from "../../../names";
import { isArchived } from "../../../project-order";
import { useWorkspace } from "../../../store";
import { goesInside, movable, treeOf } from "../../../tree";
import { whereIfShared } from "../../../where";
import type { PaletteAction, PaletteRow } from "../types";
import type { PaletteInput } from "./input";
import { changed, marksIn } from "./marks";

/** A file the box can open, with what finds and orders it. */
export interface FileItem {
  title: string;
  path: string;
  modified: number;
  row(): PaletteRow;
}

const ws = () => useWorkspace.getState();

/** What can be done with any file. */
function fileActions(path: string, note?: NoteMeta): PaletteAction[] {
  const act = (id: string, label: string, icon: IconName, run: () => void): PaletteAction => ({ id, label, icon: lineIcon(icon), run });
  return [
    act("beside", "Open to the right", "split", () => ws().openPath(path, "right")),
    act("tab", "Open in a new tab", "external", () => ws().openPath(path, "tab")),
    ...(note
      ? [
          act("copy-link", "Copy link", "link", () => {
            const { notes, toast } = ws();
            void navigator.clipboard?.writeText(linkFor(note, notes)).then(
              () => toast("Copied the link"),
              () => toast("Could not copy the link", "failed"),
            );
          }),
        ]
      : []),
    ...(note && goesInside(note) ? [act("move", "Move to…", "move-to", () => useShell.getState().setMoving(path))] : []),
    ...(note && movable(note) ? [act("duplicate", "Duplicate", "copy", () => void ws().duplicate(path))] : []),
    act("trash", "Move to Trash", "trash", () => (note ? movePageToTrash(note) : void ws().trash(path))),
  ];
}

/** Where a page lives, in a few words. */
export function placeOf(note: NoteMeta, notes: readonly NoteMeta[]): string {
  if (note.kind === "journal") return "Journal";
  // Archived projects stay findable; the box says what they are.
  if (note.kind === "project") return isArchived(note) ? "Archived project" : "Project";
  const shared = whereIfShared(note, notes);
  if (shared) return shared;
  const index = treeOf(notes);
  const parent = note.parent ? index.byId.get(note.parent) : undefined;
  if (parent && parent.path !== note.path) return `in ${titleOf(parent)}`;
  if (note.project) return `in ${projectTitle(notes, note.project)}`;
  return note.path.startsWith("inbox/") ? "Inbox" : "";
}

const where = (what: string, project: string | null, notes: readonly NoteMeta[]) => (project ? `${what}, in ${projectTitle(notes, project)}` : what);
const slides = (n: number) => `${n} ${n === 1 ? "slide" : "slides"}`;

type Shown = Pick<PaletteInput, "notes" | "now" | "query">;

function fileRow(input: Shown, icon: string, file: { path: string; title: string; modified: number }, detail: string, note?: NoteMeta): PaletteRow {
  return {
    key: `file:${file.path}`,
    icon,
    label: file.title,
    marks: marksIn(file.title, input.query),
    detail: detail || undefined,
    fact: changed(file.modified, input.now),
    path: file.path,
    actions: () => fileActions(file.path, note),
    run: (how) => ws().openPath(file.path, how),
  };
}

export const pageRow = (input: Shown, note: NoteMeta): PaletteRow =>
  fileRow(input, iconOf(note), { path: note.path, title: titleOf(note), modified: note.modified }, placeOf(note, input.notes), note);

export const boardItem = (input: Shown, b: BoardInfo): FileItem => ({ ...b, row: () => fileRow(input, lineIcon("board"), b, where("Whiteboard", b.project, input.notes)) });
export const deckItem = (input: Shown, d: DeckInfo): FileItem => ({ ...d, row: () => fileRow(input, lineIcon("present"), d, where(slides(d.slides), d.project, input.notes)) });
export const diagramItem = (input: Shown, d: DiagramInfo): FileItem => ({ ...d, row: () => fileRow(input, lineIcon("diagram"), d, where("Diagram", d.project, input.notes)) });
export const pdfItem = (input: Shown, s: SourceInfo): FileItem => ({
  ...s,
  row: () => ({ ...fileRow(input, lineIcon("book"), s, "PDF"), run: (how) => ws().go({ view: "highlights", path: s.path }, how) }),
});
export const noteItem = (input: Shown, note: NoteMeta): FileItem => ({ title: titleOf(note), path: note.path, modified: note.modified, row: () => pageRow(input, note) });

/** The whiteboards, decks and diagrams, which are not among the notes. */
export const otherFiles = (input: PaletteInput): FileItem[] => [
  ...input.boards.map((b) => boardItem(input, b)),
  ...input.decks.map((d) => deckItem(input, d)),
  ...input.diagrams.map((d) => diagramItem(input, d)),
];
