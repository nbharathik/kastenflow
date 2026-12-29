// A project's saved views: each is a tag database's view (a table, a board, a
// timeline and so on) with a `scope`, over the project's pages or its tasks
// (`of`), kept in the project page's `overview` property beside `home`. The
// core's properties hold text and lists of text, not nested mappings, so each
// view is one line of JSON in that list. So is what every project has from the
// start (Board and Timeline) once it was changed: its line says which one it
// is in `tab`, and so is the list of pages that `![[Trip#view:Pages]]` shows. One more line, `properties`, holds the properties the project's
// pages have in its views. Lines this version cannot read stay as they are.
// Pure functions, unit tested.

import type { NoteMeta, PropDef, TagView } from "../../../lib/vault/types";
import { applyView, freshName, readView, scoped, VIEW_KINDS } from "../../tags/model";

/** The most tables a project keeps. */
export const MAX_TABLES = 12;
const MAX_NAME = 60;

/** What a new table shows: each note's type, tags and times. */
export const DEFAULT_COLUMNS: readonly string[] = ["type", "tags", "updated", "created"];

/** What a view shows: the project's tasks, or its pages and cards. */
export type ViewOf = "tasks" | "pages";
/** The views every project has from the start and can change. */
export type FixedTab = "board" | "timeline" | "pages";
export const FIXED_TABS: readonly FixedTab[] = ["board", "timeline", "pages"];

export interface Overview {
  /** The views that were added, in order. */
  tables: TagView[];
  /** Board, Timeline and the list of pages as the person changed them. */
  fixed?: Partial<Record<FixedTab, TagView>>;
  /** The properties of the project's pages, for its views. */
  properties?: PropDef[];
  /** Lines this version cannot read, kept. */
  rest?: string[];
}

export const NO_OVERVIEW: Overview = { tables: [] };

/** What they are before anything was changed: Board and Timeline show the project's tasks, Pages its pages, the last changed first. */
export const FIXED_VIEWS: Record<FixedTab, TagView> = {
  board: { name: "Board", type: "kanban", scope: "project", of: "tasks", tab: "board" },
  timeline: { name: "Timeline", type: "timeline", scope: "project", of: "tasks", tab: "timeline", scale: "month" },
  // Only inside a page: the project's own Pages tab lists its whiteboards and decks too.
  pages: { name: "Pages", type: "list", scope: "project", of: "pages", tab: "pages", filter: [{ key: "type", op: "is", value: "page" }], sort: [{ key: "updated", dir: "desc" }] },
};

export const fixedView = (overview: Overview, tab: FixedTab): TagView => overview.fixed?.[tab] ?? FIXED_VIEWS[tab];

/** What `view` shows; a table saved before there was a choice shows pages. */
export const ofView = (view: TagView): ViewOf => (view.of === "tasks" ? "tasks" : "pages");

/** The names no added view may take: the tabs every project has. */
const TAKEN: readonly TagView[] = ["Overview", "Tasks", "Board", "Timeline", "Pages"].map((name) => ({ name, type: "table" }));

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** A table's name as it is kept: one line, no brackets or bars, not too long. */
export const cleanName = (name: string): string => name.replace(/[[\]|]/g, "").replace(/\s+/g, " ").trim().slice(0, MAX_NAME);

/** The saved table written in `text`, or null when it is not one. */
export function readTable(text: unknown): TagView | null {
  if (typeof text !== "string") return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(raw)) return null;
  const view = readView({ ...raw, name: typeof raw.name === "string" ? cleanName(raw.name) : "", type: VIEW_KINDS.includes(raw.type as TagView["type"]) ? raw.type : "table", scope: raw.scope === "vault" ? "vault" : "project" });
  if (!view) return null;
  if ("of" in view && view.of !== "tasks" && view.of !== "pages") delete view.of;
  return view;
}

/** The properties written in `text` (`{"properties":[…]}`), or null when it is something else. */
function readProperties(text: unknown): PropDef[] | null {
  if (typeof text !== "string") return null;
  try {
    const raw: unknown = JSON.parse(text);
    if (!isRecord(raw) || raw.name !== undefined || !Array.isArray(raw.properties)) return null;
    return raw.properties.filter(isRecord).flatMap((p): PropDef[] => (typeof p.key === "string" && p.key && typeof p.type === "string" ? [{ ...p, key: p.key, type: p.type, options: Array.isArray(p.options) ? p.options.filter((o): o is string => typeof o === "string") : [] }] : []));
  } catch {
    return null;
  }
}

/** The overview a project page's properties hold: its views in order, a name kept once; what cannot be read is kept aside. */
export function readOverview(props: Record<string, unknown> | null | undefined): Overview {
  const value = props?.overview;
  const out: Overview = { tables: [] };
  const seen = new Set<string>();
  for (const item of Array.isArray(value) ? value : []) {
    const properties = readProperties(item);
    if (properties && !out.properties) {
      out.properties = properties;
      continue;
    }
    const table = readTable(item);
    const tab = FIXED_TABS.find((t) => t === table?.tab);
    if (table && tab && !out.fixed?.[tab]) {
      out.fixed = { ...out.fixed, [tab]: { ...table, name: FIXED_VIEWS[tab].name, type: FIXED_VIEWS[tab].type } };
      continue;
    }
    if (!table || seen.has(table.name.toLowerCase()) || out.tables.length >= MAX_TABLES) {
      if (typeof item === "string") out.rest = [...(out.rest ?? []), item];
      continue;
    }
    seen.add(table.name.toLowerCase());
    out.tables.push(table);
  }
  return out;
}

/** One table as a line of text: the keys the app knows first, in a steady order, the others after. */
export function tableText(table: TagView): string {
  const { name, type, scope, filter, sort, columns, widths, ...rest } = table;
  const known: Record<string, unknown> = { name, type: type ?? "table", scope: scope ?? "project" };
  if (filter) known.filter = filter;
  if (sort) known.sort = sort;
  if (columns) known.columns = columns;
  if (widths) known.widths = widths;
  return JSON.stringify({ ...known, ...rest });
}

/** The `overview` property for these tables: null (removed) for none, so a project page keeps no setting it does not need. */
export function overviewProp(overview: Overview): string[] | null {
  const lines = [
    ...overview.tables.map(tableText),
    ...FIXED_TABS.flatMap((tab) => (overview.fixed?.[tab] ? [tableText(overview.fixed[tab])] : [])),
    ...(overview.properties?.length ? [JSON.stringify({ properties: overview.properties })] : []),
    ...(overview.rest ?? []),
  ];
  return lines.length === 0 ? null : lines;
}

/** A new table: a name no other has, nothing filtered, newest first, the usual columns. */
export function newTable(overview: Overview, name = "Table", over: Partial<TagView> = {}): TagView {
  return { name: freshName([...TAKEN, ...overview.tables], cleanName(name) || "Table"), type: "table", scope: "project", filter: [], sort: [{ key: "updated", dir: "desc" }], columns: [...DEFAULT_COLUMNS], ...over };
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The overview with `table` added at the end, up to the limit. */
export function addTable(overview: Overview, table: TagView): Overview {
  if (overview.tables.length >= MAX_TABLES) return overview;
  return { ...overview, tables: [...overview.tables, { ...table, name: freshName([...TAKEN, ...overview.tables], cleanName(table.name) || "Table") }] };
}

/** The table called `name` replaced by `next` (a rename keeps it unique). */
export function replaceTable(overview: Overview, name: string, next: TagView): Overview {
  const renamed = cleanName(next.name) || name;
  // A view of an older version may have a tab's name, and keeps it until it gets another.
  const others = [...(same(renamed, name) ? [] : TAKEN), ...overview.tables].filter((t) => !same(t.name, name));
  const unique = others.some((t) => same(t.name, renamed)) ? freshName(others, renamed) : renamed;
  return { ...overview, tables: overview.tables.map((t) => (same(t.name, name) ? { ...next, name: unique } : t)) };
}

export function removeTable(overview: Overview, name: string): Overview {
  return { ...overview, tables: overview.tables.filter((t) => !same(t.name, name)) };
}

/** The notes a saved table lists in `folder`'s project: its scope, then its filters and sorts (no tag schema, so only the built-in keys). */
export function tableNotes(notes: readonly NoteMeta[], table: TagView, folder: string): NoteMeta[] {
  return applyView(scoped(notes, table, folder), table, null);
}

/** The overview with one of the fixed views changed to `next`. */
export const changeFixed = (overview: Overview, tab: FixedTab, next: TagView): Overview => ({ ...overview, fixed: { ...overview.fixed, [tab]: { ...next, name: FIXED_VIEWS[tab].name, type: FIXED_VIEWS[tab].type, tab } } });

/** The overview with these properties for its pages, those it has already left as they are. */
export function addProperties(overview: Overview, defs: readonly PropDef[]): Overview {
  const have = overview.properties ?? [];
  return { ...overview, properties: [...have, ...defs.filter((d) => !have.some((h) => same(h.key, d.key)))] };
}

/** The view called `name`: one that was added, or one every project has. */
export function viewNamed(overview: Overview, name: string): TagView | null {
  const tab = FIXED_TABS.find((t) => t === name.trim().toLowerCase());
  return tab ? fixedView(overview, tab) : (overview.tables.find((t) => same(t.name, name.trim())) ?? null);
}
