// The other views of a database on paper: a board's columns one after another, lists, a gallery with its covers, and a calendar or a
// timeline as a table by date.

import type { Block, Inline } from "@kastenflow/web-viewer/render";

import { readableDate } from "../../../lib/dates";
import { resolveLink } from "../../../lib/vault/assets";
import type { NoteMeta, PropDef } from "../../../lib/vault/types";
import { dateItems, dateRanges } from "../../calendar/dates";
import { isPictureCover } from "../../pages/page/covers";
import { isFormula } from "../../tags/formula/rows";
import { columnsOf, groupDef } from "../../tags/model";
import { cardDefs } from "../../tags/views/kanban/model";
import { keysOf, laneDef, lanesOf, readItems } from "../../tags/views/timeline/items";
import { titleOf } from "../../workspace/names";
import { factLine, relationName, type DatabaseRows } from "./database-rows";
import { MOST_ROWS, moreLine } from "./database-table";
import { bold, bullets, line, noteLink, quiet, rowsOf, said, words } from "./parts";

const EXCERPT = 160;
/** A gallery of more notes than this is a list: a cover for each would be pages of pictures. */
const MOST_TILES = 60;
const TILES_A_ROW = 3;

/** The note's first words, when they say more than its title. */
function excerptOf(note: NoteMeta): string {
  const text = note.excerpt?.trim() ?? "";
  if (!text || text === titleOf(note)) return "";
  return text.length > EXCERPT ? `${text.slice(0, EXCERPT).trimEnd()}…` : text;
}

/** A card: its title, what its properties say, and its first words on a line of their own. */
function cardLine(rows: DatabaseRows, note: NoteMeta, defs: readonly PropDef[]): Inline[] {
  const facts = factLine(rows, note, defs);
  const excerpt = excerptOf(note);
  return [noteLink(note), ...(facts.length > 0 ? [...words(" · "), ...facts] : []), ...(excerpt ? [{ type: "break" } as const, quiet(excerpt)] : [])];
}

/** The properties a row or a tile shows: the first three, and every calculated one. */
const rowDefs = (rows: DatabaseRows): PropDef[] => (rows.schema?.properties ?? []).filter((def, i) => i < 3 || isFormula(def));

export function listBlocks(rows: DatabaseRows): Block[] {
  if (rows.shown.length === 0) return [said("No notes here yet.")];
  const defs = rowDefs(rows);
  return [bullets(rows.shown.slice(0, MOST_ROWS).map((note) => [line(cardLine(rows, note, defs))])), ...moreLine(rows.shown.length - MOST_ROWS)];
}

export function kanbanBlocks(rows: DatabaseRows): Block[] {
  const def = groupDef(rows.view, rows.schema);
  // Without a property to make columns from, the cards are what there is.
  if (!def) return listBlocks(rows);
  const defs = cardDefs(rows.schema?.properties, def.key);
  const out: Block[] = [];
  let room = MOST_ROWS;
  for (const column of columnsOf(rows.shown, def)) {
    out.push(line([bold(column.label), ...words(` (${column.notes.length.toLocaleString()})`)]));
    const cards = column.notes.slice(0, Math.max(0, room));
    room -= column.notes.length;
    if (cards.length > 0) out.push(bullets(cards.map((note) => [line(cardLine(rows, note, defs))])));
    else out.push(line([quiet(column.notes.length > 0 ? "Not shown here" : "No cards")]));
  }
  return [...out, ...moreLine(rows.shown.length - MOST_ROWS)];
}

const coverOf = (note: NoteMeta): string | null => (note.cover && isPictureCover(note.cover) ? resolveLink(note.path, note.cover.trim()) : null);

/** Tiles three to a row when any has a picture for a cover; a cover that is only a colour says nothing, so without pictures it is a list. */
export function galleryBlocks(rows: DatabaseRows): Block[] {
  const notes = rows.shown;
  if (notes.length > MOST_TILES || !notes.some(coverOf)) return listBlocks(rows);
  const defs = rowDefs(rows);
  const tiles = notes.map((note): Block[] => {
    const cover = coverOf(note);
    const facts = factLine(rows, note, defs);
    return [
      ...(cover ? [{ type: "figure", picture: { from: "vault", path: cover }, alt: "", caption: "", scale: 1 } as const] : []),
      line([bold([noteLink(note)]), ...(facts.length > 0 ? [{ type: "break" } as const, ...facts] : [])]),
    ];
  });
  return rowsOf(tiles, TILES_A_ROW);
}

const table = (head: string[], rows: Inline[][][]): Block => ({ type: "table", align: head.map(() => null), head: head.map(words), rows });
const day = (value: string | null | undefined): Inline[] => words(value ? readableDate(value) : "");

/** Notes with no date to stand on, by name. */
const undated = (notes: readonly NoteMeta[]): Block[] =>
  notes.length === 0 ? [] : [line([bold("Without a date"), ...words(` (${notes.length.toLocaleString()})`)]), bullets(notes.slice(0, MOST_ROWS).map((note) => [line([noteLink(note)])])), ...moreLine(notes.length - MOST_ROWS)];

export function calendarBlocks(rows: DatabaseRows): Block[] {
  const by = rows.view.date;
  const days = [
    ...dateItems(rows.shown, rows.schemas)
      .filter((item) => !by || item.key === by)
      .map((item) => ({ note: item.note, key: item.key, start: item.day, end: "" })),
    ...dateRanges(rows.shown, rows.schemas)
      .filter((range) => !by || range.startKey === by || range.endKey === by)
      .map((range) => ({ note: range.note, key: `${range.startKey} to ${range.endKey}`, start: range.start, end: range.end })),
  ].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end) || titleOf(a.note).localeCompare(titleOf(b.note)));
  const dated = new Set(days.map((item) => item.note.path));
  const rest = undated(rows.shown.filter((note) => !dated.has(note.path)));
  if (days.length === 0) return rest.length > 0 ? rest : [said("Nothing in this calendar yet.")];
  const ends = days.some((item) => item.end);
  const keys = new Set(days.map((item) => item.key)).size > 1;
  const head = [ends ? "Start" : "Date", ...(ends ? ["End"] : []), "Title", ...(keys ? ["What"] : [])];
  const cells = days.slice(0, MOST_ROWS).map((item) => [day(item.start), ...(ends ? [day(item.end)] : []), [noteLink(item.note)], ...(keys ? [words(item.key)] : [])]);
  return [table(head, cells), ...(days.length > MOST_ROWS ? [said(`And ${(days.length - MOST_ROWS).toLocaleString()} more dates.`)] : []), ...rest];
}

export function timelineBlocks(rows: DatabaseRows): Block[] {
  const keys = keysOf(rows.view, rows.schema);
  if (!keys) return listBlocks(rows);
  const { dated, undated: without } = readItems(rows.shown, keys);
  const rest = undated(without.map((item) => item.note));
  if (dated.length === 0) return rest.length > 0 ? rest : [said("Nothing on this timeline yet.")];
  const def = laneDef(rows.view, rows.schema);
  const lanes = lanesOf(dated.slice(0, MOST_ROWS), def).filter((lane) => lane.items.length > 0);
  const ends = keys.end !== null;
  const cells = lanes.flatMap((lane) =>
    lane.items.map((item) => [
      ...(def ? [def.type === "relation" ? relationName(rows, lane.label) : words(lane.label)] : []),
      day(item.dates?.start),
      ...(ends ? [day(item.dates?.end)] : []),
      [noteLink(item.note)],
    ]),
  );
  return [table([...(def ? [def.key] : []), ends ? "Start" : "Date", ...(ends ? ["End"] : []), "Title"], cells), ...moreLine(dated.length - MOST_ROWS), ...rest];
}
