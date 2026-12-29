// The pages the page picker lists: those opened lately first, then the rest as
// they were last changed; with words typed, the best match first.

import type { NoteMeta } from "../../../lib/vault/types";
import { lineIcon } from "../../../ui/glyph";
import { iconOf, titleOf } from "../names";
import { whereOf } from "../where";
import type { ChoiceRow } from "./ChooseList";
import { scoreLower } from "./match";
import type { PageAnswer, PageQuestion } from "./page-choice";

export interface PageRow extends ChoiceRow {
  answer: PageAnswer;
}

/** The most pages listed at once: a large vault is searched, not scrolled. */
const MOST = 40;

export function pageRows(notes: readonly NoteMeta[], recent: readonly string[], query: string, { kinds, leave, canCreate }: Pick<PageQuestion, "kinds" | "leave" | "canCreate">): PageRow[] {
  const name = query.trim();
  const words = name.toLowerCase();
  const latest = new Map(recent.map((path, at) => [path, at]));
  const lately = (note: NoteMeta) => latest.get(note.path) ?? recent.length;
  const found = notes
    .filter((note) => kinds.includes(note.kind) && !leave.includes(note.path))
    .map((note) => ({ note, score: scoreLower(titleOf(note).toLowerCase(), words) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || lately(a.note) - lately(b.note) || b.note.modified - a.note.modified)
    .slice(0, MOST);
  const rows: PageRow[] = found.map(({ note }) => ({ key: note.path, icon: iconOf(note), label: titleOf(note), detail: whereOf(note, notes), answer: { path: note.path } }));
  if (canCreate && name) rows.push({ key: "new", icon: lineIcon("plus"), label: `New page “${name}”`, detail: "Make it, and put the blocks there", answer: { title: name } });
  return rows;
}
