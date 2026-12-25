// A table view of a database as a table on paper: its columns, its groups with their counts, sub-items under their parents, and the
// calculations under it. What is folded on the screen is open here.

import type { Block, Inline } from "@kastenflow/web-viewer/render";

import type { NoteMeta } from "../../../lib/vault/types";
import { titleOf } from "../../workspace/names";
import { applyView } from "../../tags/model";
import { relatedNote } from "../../panel/links/related";
import { calcOf, calculate, calcText, kindOf, showsCalcs } from "../../tags/views/table/calc";
import { tableColumns, type Column } from "../../tags/views/table/columns";
import { groupId, groupSpec, inheritedIds, membersOf, partition } from "../../tags/views/table/group";
import { flatten, foldKey } from "../../tags/views/table/subitems";
import { calcWords, cellWords, type DatabaseRows } from "./database-rows";
import { bold, counted, said, words } from "./parts";

/** The rows written at most; how many more there are is said after them. */
export const MOST_ROWS = 1000;

export const moreLine = (left: number): Block[] => (left > 0 ? [said(`And ${counted(left, "more note")}.`)] : []);

const ALIGN: Record<string, "right" | "center"> = { number: "right", checkbox: "center" };

interface Row {
  note: NoteMeta;
  depth: number;
}

/** The rows in their order: as they are, or as a tree with every branch open. */
function rowsOf(rows: DatabaseRows): { list: Row[]; tree: boolean; pool: readonly NoteMeta[] } {
  if (rows.view.sub_items !== true) return { list: rows.shown.map((note) => ({ note, depth: 0 })), tree: false, pool: rows.shown };
  const pool = applyView(rows.tagged, { ...rows.view, filter: [] }, rows.schema);
  return { list: flatten(rows.shown, pool, new Set(pool.map(foldKey))).rows, tree: true, pool };
}

export function tableBlocks(rows: DatabaseRows): Block[] {
  const { view, schema } = rows;
  if (rows.shown.length === 0) return [said(rows.tagged.length > 0 ? "No note passes this view’s filters." : "No notes here yet.")];
  const columns = tableColumns(view, schema);
  const { list, tree, pool } = rowsOf(rows);

  const calcs = (notes: readonly NoteMeta[]) => (column: Column) => {
    const fn = calcOf(view, column);
    return fn ? calcWords(calcText(fn, calculate(fn, notes, column.key, kindOf(column)))) : "";
  };
  const strong = (text: string): Inline[] => (text ? [bold(text)] : []);
  const rowOf = ({ note, depth }: Row): Inline[][] =>
    columns.map((column) => {
      const cell = cellWords(rows, note, column);
      return column.kind === "title" && depth > 0 ? [...words(`${"\u00a0\u00a0\u00a0".repeat(depth)}↳ `), ...cell] : cell;
    });

  const out: Inline[][][] = [];
  const spec = groupSpec(view, schema);
  if (spec) {
    const ids = tree ? inheritedIds(list, spec) : list.map((row) => groupId(row.note, spec));
    const members = membersOf(rows.shown, pool, spec, tree);
    const name = (id: string) => {
      const note = relatedNote(rows.notes, id);
      return note ? titleOf(note) : id;
    };
    let room = MOST_ROWS;
    for (const group of partition(list, ids, spec, name)) {
      if (room <= 0) break;
      const inside = members.get(group.id) ?? [];
      const said = calcs(inside);
      out.push(columns.map((column, i) => (i === 0 ? [bold(group.label), ...words(` (${inside.length.toLocaleString()})`)] : strong(said(column)))));
      out.push(...group.items.slice(0, room).map(rowOf));
      room -= group.items.length;
    }
  } else out.push(...list.slice(0, MOST_ROWS).map(rowOf));
  if (showsCalcs(view)) {
    const last = columns.map(calcs(rows.shown)).map(strong);
    if (last.some((cell) => cell.length > 0)) out.push(last);
  }
  return [
    { type: "table", align: columns.map((column) => ALIGN[column.type] ?? null), head: columns.map((column) => words(column.label)), rows: out },
    ...moreLine(list.length - MOST_ROWS),
  ];
}
