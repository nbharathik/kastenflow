// A table view's columns: the title first, then what the view shows
// (../shown.ts, as for every kind of view). Hiding, showing, moving and
// sorting write the view; widths live in its `widths`. Pure functions, unit
// tested.

import type { PropDef, TagSchema, TagView } from "../../../../lib/vault/types";
import { offered, shownDefs, shownKeys, withShown, withShownOrder, type ShownDef } from "../shown";
import { own } from "./format";

export type ColumnKind = "title" | "prop" | "builtin";

export interface Column {
  key: string;
  /** What its header says. */
  label: string;
  kind: ColumnKind;
  /** The property's type; "title" for the title, the key for built-ins. */
  type: string;
  /** The property's definition, for its options. */
  def: PropDef | null;
}

export const TITLE: Column = { key: "title", label: "Title", kind: "title", type: "title", def: null };

/** The column of a property, or of a field every note has (read-only). */
const columnOf = ({ key, label, def }: ShownDef): Column => (def ? { key, label, kind: "prop", type: def.type, def } : { key, label, kind: "builtin", type: key, def: null });

/** Every column the table shows, the title first. */
export function tableColumns(view: TagView, schema: TagSchema | null): Column[] {
  return [TITLE, ...shownDefs(view, schema).map(columnOf)];
}

/** What the "+" menu offers: hidden properties, then built-in fields. */
export function hiddenColumns(view: TagView, schema: TagSchema | null): Column[] {
  const showing = new Set(shownKeys(view, schema));
  return offered(view, schema)
    .filter((d) => !showing.has(d.key))
    .map(columnOf);
}

export const hideColumn = (view: TagView, schema: TagSchema | null, key: string): TagView => withShown(view, schema, key, false);

export const showColumn = (view: TagView, schema: TagSchema | null, key: string): TagView =>
  offered(view, schema).some((d) => d.key === key) ? withShown(view, schema, key, true) : view;

/** Moves a column one place left (-1) or right (1) among the columns shown. */
export function moveColumn(view: TagView, schema: TagSchema | null, key: string, by: -1 | 1): TagView {
  const keys = shownDefs(view, schema).map((d) => d.key);
  const from = keys.indexOf(key);
  const to = from + by;
  if (from < 0 || to < 0 || to >= keys.length) return view;
  return withShownOrder(view, schema, key, by < 0 ? keys[to]! : (keys[to + 1] ?? null));
}

/** The direction the view sorts by `key` first, or null. */
export function sortOf(view: TagView, key: string): "asc" | "desc" | null {
  const first = view.sort?.[0];
  return first?.key === key ? first.dir : null;
}

/** The view sorted by `key` alone. */
export function sortColumn(view: TagView, key: string, dir: "asc" | "desc"): TagView {
  if (view.sort?.length === 1 && sortOf(view, key) === dir) return view;
  return { ...view, sort: [{ key, dir }] };
}

/** Widths a column starts at, by type. */
const DEFAULT_WIDTHS: Record<string, number> = {
  title: 320,
  text: 220,
  number: 120,
  select: 150,
  multi_select: 220,
  date: 150,
  checkbox: 96,
  url: 220,
  relation: 230,
  created: 170,
  updated: 170,
  modified: 140,
  project: 150,
  type: 110,
  tags: 220,
};

const MIN_WIDTH = 64;
const MIN_TITLE = 140;
const MAX_WIDTH = 900;

export function clampWidth(column: Column, px: number): number {
  const min = column.kind === "title" ? MIN_TITLE : MIN_WIDTH;
  return Math.round(Math.min(MAX_WIDTH, Math.max(min, px)));
}

const savedWidths = (view: TagView): Record<string, unknown> =>
  view.widths && typeof view.widths === "object" && !Array.isArray(view.widths) ? (view.widths as Record<string, unknown>) : {};

/** A column's width: the view's, else its type's. */
export function widthOf(view: TagView, column: Column): number {
  const saved = savedWidths(view)[column.key];
  if (typeof saved === "number" && Number.isFinite(saved)) return clampWidth(column, saved);
  return own(DEFAULT_WIDTHS, column.type) ?? DEFAULT_WIDTHS.text!;
}

/** The view with one column's width set; the others stay as they were. */
export function withWidth(view: TagView, column: Column, px: number): TagView {
  const width = clampWidth(column, px);
  if (savedWidths(view)[column.key] === width) return view;
  return { ...view, widths: { ...savedWidths(view), [column.key]: width } };
}

/** The CSS grid columns for these widths, and a filler to the table's edge. */
export function gridTemplate(widths: readonly number[]): string {
  return [...widths.map((w) => `${w}px`), "minmax(44px, 1fr)"].join(" ");
}
