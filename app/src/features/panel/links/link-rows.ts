// A page's links as one list: a row for each page, day, whiteboard or missing
// name, however many ways it hangs together with this page, in the order they
// matter: what links here, what is linked from here, what points here through
// a property, whiteboards, and pages that only name it.

import { linkWords } from "../../../lib/dates";
import type { Backlink, BoardInfo, NoteMeta, RelatedNote } from "../../../lib/vault/types";
import type { IconName } from "../../../ui/Icon";
import { projectTitle } from "../../boards/store";
import { readable, titleOf } from "../../workspace/names";
import { noteAt } from "../../workspace/tree";
import { whereIfShared } from "../../workspace/where";
import type { LinkOut } from "./links-out";
import type { RelatedFrom } from "./related";

/** What `loadLinks` finds for a page. */
export interface LinkLists {
  /** The pages that link here. */
  backlinks: readonly Backlink[];
  /** The pages, days and missing names this page links to. */
  out: readonly LinkOut[];
  /** The pages that point here through a property. */
  related: readonly RelatedFrom[];
  boards: readonly BoardInfo[];
  /** The pages that name this one without a link. */
  mentions: readonly Backlink[];
}

/** The ways a row hangs together with the page, which are also the list's filters. */
export type Side = "to" | "from" | "boards" | "mentions" | "similar";
export type Filter = "all" | Side;

export interface LinkRow {
  /** The path, or a name for what has none. */
  id: string;
  title: string;
  /** What to open; null for a link that finds no page. */
  path: string | null;
  /** A page file, which can be dragged. */
  page: boolean;
  icon: { icon: string | null; kind: NoteMeta["kind"] } | null;
  line?: IconName;
  sides: ReadonlySet<Side>;
  /** Where it lives, when another page shares its title. */
  where?: string;
  /** One line about it, as read. */
  context?: string;
  /** The words round the plain mention of this page. */
  mention?: string;
}

type Making = Omit<LinkRow, "sides"> & { sides: Set<Side> };

const things = (n: number) => (n === 1 ? "1 thing on it" : `${n} things on it`);

/** The rows of `lists`, one for each thing. */
export function rowsOf(lists: LinkLists, notes: readonly NoteMeta[]): LinkRow[] {
  const rows = new Map<string, Making>();
  const add = (side: Side, row: Omit<Making, "sides">) => {
    const was = rows.get(row.id);
    if (!was) return void rows.set(row.id, { ...row, sides: new Set([side]) });
    was.sides.add(side);
    was.context ||= row.context;
    was.mention ||= row.mention;
  };
  const found = (path: string, title: string, icon: string | null): Omit<Making, "sides"> => {
    const note = noteAt(notes, path);
    return { id: path, path, page: true, title: note ? titleOf(note) : title, icon: { icon, kind: note?.kind ?? "page" }, where: note && whereIfShared(note, notes) };
  };
  const listed = (note: NoteMeta): Omit<Making, "sides"> => ({ id: note.path, path: note.path, page: true, title: titleOf(note), icon: note, where: whereIfShared(note, notes) });

  for (const b of lists.backlinks) add("to", { ...found(b.path, b.title, b.icon), context: readable(b.snippet, true) });
  for (const link of lists.out) {
    if (link.kind === "missing") add("from", { id: `missing:${link.target.toLowerCase()}`, title: link.target, path: null, page: false, icon: null, line: "alert", context: "No page has this name yet" });
    else if (link.note) add("from", { ...listed(link.note), ...(link.kind === "day" ? { line: "journal" as const } : link.shared > 1 ? { context: `${link.shared} pages share this name; this one is nearest` } : {}) });
    // A day not written yet: its page is made on writing.
    else add("from", { id: `journal/${link.target.slice(0, 4)}/${link.target}.md`, path: `journal/${link.target.slice(0, 4)}/${link.target}.md`, page: false, title: linkWords(link.target), icon: null, line: "journal" });
  }
  for (const { note, keys } of lists.related) add("to", { ...listed(note), context: `through ${keys.join(", ")}` });
  for (const board of lists.boards) add("boards", { id: board.path, path: board.path, page: false, title: board.title, icon: null, line: "board", context: `${board.project ? `${projectTitle(notes, board.project)} · ` : ""}${things(board.nodes)}` });
  for (const m of lists.mentions) add("mentions", { ...found(m.path, m.title, m.icon), mention: readable(m.snippet, true) });
  return [...rows.values()];
}

/** Similar notes as rows of the same list. */
export const similarRows = (found: readonly RelatedNote[], notes: readonly NoteMeta[]): LinkRow[] =>
  found.map((n) => {
    const note = noteAt(notes, n.path);
    const context = [n.linked && "linked", n.shared.length > 0 && `shares ${n.shared.join(", ")}`].filter(Boolean).join(" · ");
    return { id: n.path, path: n.path, page: true, title: note ? titleOf(note) : n.title, icon: { icon: n.icon, kind: note?.kind ?? "page" }, sides: new Set<Side>(["similar"]), where: note && whereIfShared(note, notes), ...(context ? { context } : {}) };
  });

const LABELS: Record<Filter, string> = { all: "All", to: "To this page", from: "From this page", mentions: "Mentions", boards: "Whiteboards", similar: "Similar" };
const ORDER: readonly Side[] = ["to", "from", "mentions", "boards", "similar"];

/** The filters worth showing: those that find something, and none when that is one alone. */
export function filtersOf(rows: readonly LinkRow[], similar: number): { value: Filter; label: string }[] {
  const some = ORDER.filter((side) => (side === "similar" ? similar > 0 : rows.some((row) => row.sides.has(side))));
  return some.length < 2 ? [] : (["all", ...some] as Filter[]).map((value) => ({ value, label: LABELS[value] }));
}

/** The one line under a row's title. */
export function contextOf(row: LinkRow, filter: Filter): string {
  const said = filter === "mentions" ? (row.mention ?? row.context) : (row.context || row.mention);
  return [row.where, said].filter(Boolean).join(" · ");
}

/** How much may stand before the page's title in a line, so that the title is still in view. */
const BEFORE = 24;

/** `text` cut round the first `title` in it: what is before, the title as written, what follows. */
export function pickedOut(text: string, title: string): [before: string, picked: string, after: string] {
  // A link to a day reads as that day's words; one only written out, as it is.
  const place = (words: string) => (words ? text.toLowerCase().indexOf(words.toLowerCase()) : -1);
  const said = linkWords(title);
  const [at, length] = place(said) >= 0 ? [place(said), said.length] : [place(title), title.length];
  if (at < 0) return [text, "", ""];
  const before = text.slice(0, at);
  // Cut at a word, so the line starts with a whole one.
  const near = before.length > BEFORE ? `…${before.slice(before.length - BEFORE).replace(/^\S*\s/, "")}` : before;
  return [near, text.slice(at, at + length), text.slice(at + length)];
}
