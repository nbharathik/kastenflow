// Blocks of cells: which cells a range covers, what copying them gives (text
// for a spreadsheet, and a table for a page or a mail), and the changes that
// clear them or fill them down. Pure, table-tested.

import { dayOf, isoDay } from "../../../../lib/dates";
import type { BatchChange } from "../../../../lib/vault/batch-types";
import type { NoteMeta } from "../../../../lib/vault/types";
import { relatedNote } from "../../../panel/links/related";
import { asList, asText, isChecked, propOf } from "../../../panel/properties/values";
import { titleOf } from "../../../workspace/names";
import { formulaText } from "../../formula/rows";
import { valueOf } from "../../model";
import type { Column } from "./columns";
import { listOrNull, sameValue } from "./format";
import type { CellAt } from "./grid";

/** A block of cells: its first and last row and column. */
export interface Box {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** The block between two cells, whichever comes first. */
export function boxOf(a: CellAt, b: CellAt = a): Box {
  return { top: Math.min(a.row, b.row), bottom: Math.max(a.row, b.row), left: Math.min(a.col, b.col), right: Math.max(a.col, b.col) };
}

export const isRange = (box: Box): boolean => box.top !== box.bottom || box.left !== box.right;

/** Whether a person sets this column's cells: a property that is not calculated. */
export const writable = (column: Column): boolean => column.kind === "prop" && column.def !== null && column.def.type !== "formula";

/** A date as a spreadsheet reads it: its day, and its time when it has one. */
function isoText(value: unknown): string {
  const timed = typeof value === "string" ? /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(value.trim()) : null;
  return timed ? `${timed[1]} ${timed[2]}` : (dayOf(value) ?? asText(value));
}

/** One cell as copied: what it shows, but dates as ISO days, several values with commas and links whole. */
export function cellText(note: NoteMeta, column: Column, notes: readonly NoteMeta[]): string {
  if (column.kind === "title") return titleOf(note);
  const value = valueOf(note, column.key);
  if (column.kind === "builtin") {
    if (column.key === "modified") return typeof value === "number" && value > 0 ? isoDay(new Date(value)) : "";
    if (column.key === "created" || column.key === "updated") return dayOf(value) ?? "";
    return asList(value).join(", ");
  }
  switch (column.type) {
    case "formula":
      return formulaText(value);
    case "checkbox":
      return isChecked(value) ? "TRUE" : "FALSE";
    case "date":
      return isoText(value);
    case "relation":
      return asList(value)
        .map((item) => {
          const found = relatedNote(notes, item);
          return found ? titleOf(found) : item;
        })
        .join(", ");
    default:
      return Array.isArray(value) ? asList(value).join(", ") : asText(value);
  }
}

/** The block's cells as text, row by row. */
export function copyCells(box: Box, rows: readonly NoteMeta[], columns: readonly Column[], notes: readonly NoteMeta[]): string[][] {
  const across = columns.slice(box.left, box.right + 1);
  return rows.slice(box.top, box.bottom + 1).map((note) => across.map((column) => cellText(note, column, notes)));
}

const quoted = (text: string) => (/[\t\r\n]|^"/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);

/** Tab separated text, as spreadsheets copy it. */
export const toTsv = (cells: readonly (readonly string[])[]): string => cells.map((row) => row.map(quoted).join("\t")).join("\n");

const escaped = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replace(/\r\n|\r|\n/g, "<br>");

export const toHtml = (cells: readonly (readonly string[])[]): string =>
  `<table><tbody>${cells.map((row) => `<tr>${row.map((text) => `<td>${escaped(text)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;

/** One row's change, or nothing when it holds these values already. */
function changeOf(note: NoteMeta, values: readonly (readonly [string, unknown])[]): BatchChange[] {
  const props = Object.fromEntries(values.filter(([key, value]) => !sameValue(propOf(note.props, key) ?? null, value)));
  return Object.keys(props).length > 0 ? [{ kind: "update_props", path: note.path, props }] : [];
}

/** Clears the block's properties; titles, calculated and read-only cells stay. */
export function clearChanges(box: Box, rows: readonly NoteMeta[], columns: readonly Column[]): BatchChange[] {
  const keys = columns.slice(box.left, box.right + 1).filter(writable).map((c) => c.key);
  return rows.slice(box.top, box.bottom + 1).flatMap((note) => changeOf(note, keys.map((key) => [key, null] as const)));
}

/** A value for another row: a relation leaves out the row itself, as a page cannot point at itself. */
const valueFor = (value: unknown, column: Column, note: NoteMeta): unknown =>
  column.type === "relation" ? listOrNull(asList(value).filter((item) => item !== note.id && item !== note.path)) : (value ?? null);

/** Fills the rows below the block down to row `to` with its values, over and over when it is several rows high. */
export function fillChanges(box: Box, to: number, rows: readonly NoteMeta[], columns: readonly Column[]): BatchChange[] {
  const across = columns.slice(box.left, box.right + 1).filter(writable);
  const high = box.bottom - box.top + 1;
  return rows.slice(box.bottom + 1, to + 1).flatMap((note, i) => {
    const from = rows[box.top + (i % high)]!;
    return changeOf(note, across.map((column) => [column.key, valueFor(propOf(from.props, column.key), column, note)] as const));
  });
}

/** What Ctrl+D fills: a range from its first row, one cell (or one row of them) from the row above. Null where there is nothing above. */
export function fillDownFrom(box: Box): { box: Box; to: number } | null {
  if (box.bottom > box.top) return { box: { ...box, bottom: box.top }, to: box.bottom };
  return box.top > 0 ? { box: { ...box, top: box.top - 1, bottom: box.top - 1 }, to: box.top } : null;
}
