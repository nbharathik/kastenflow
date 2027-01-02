// A tag database's data: the
// notes carrying a tag, its views as the app shows them, and what a view's
// filters, sorts and columns do. Pure functions, unit tested.

import type { ChartInterval, ChartKind, ChartMeasure, NoteMeta, PropDef, TagSchema, TagView, TagViewKind, ViewFilter } from "../../lib/vault/types";
import { isShown, VIEW_KINDS } from "../../lib/vault/unshown-views";
import { dayOf, readableDate } from "../../lib/dates";
import { titleOf } from "../workspace/names";
import { useWorkspace } from "../workspace/store";
import { passes, viewNow, type ViewNow } from "./match";
import { sortRows } from "./sort";
import { NO_TITLES, titlesOf, type Titles } from "./titles";
import { carrying } from "./unread";
import { lower, valueOf } from "./values";
import { firstColumns } from "./views/shown";

export { passes, valueOf, VIEW_KINDS, type ViewNow };

/** What a chart can be drawn as, measured by and gathered by, as the core checks them (tags/chart.rs). */
export const CHART_KINDS: readonly ChartKind[] = ["column", "bar", "line", "area", "pie", "ring", "number"];
export const CHART_MEASURES: readonly ChartMeasure[] = ["count", "sum", "average", "min", "max"];
export const CHART_INTERVALS: readonly ChartInterval[] = ["day", "week", "month", "quarter", "year"];

/** What a new view of each kind is called. */
export const KIND_NAMES: Record<TagViewKind, string> = { table: "Table", kanban: "Board", list: "List", calendar: "Calendar", gallery: "Gallery", timeline: "Timeline", chart: "Chart" };

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/** Whether a note carries `tag`, matched without regard to case as the core does. */
export const carries = (note: NoteMeta, tag: string) => note.tags.some((t) => lower(t) === lower(tag));

/** The notes a tag's database lists: those carrying it, templates aside. */
export function notesWith(notes: readonly NoteMeta[], tag: string): NoteMeta[] {
  const wanted = lower(tag);
  return notes.filter((n) => n.kind !== "template" && n.tags.some((t) => t === tag || lower(t) === wanted));
}

export interface TagInfo {
  tag: string;
  count: number;
  schema: TagSchema | null;
}

/** Every tag, used on notes or given a schema, with its note count: most used first. */
export function vaultTags(counts: readonly { tag: string; count: number }[], schemas: readonly TagSchema[]): TagInfo[] {
  const out = new Map<string, TagInfo>();
  for (const { tag, count } of counts) {
    const known = out.get(lower(tag));
    if (known) known.count += count;
    else out.set(lower(tag), { tag, count, schema: null });
  }
  for (const schema of schemas) {
    const known = out.get(lower(schema.name));
    if (known) known.schema = schema;
    else out.set(lower(schema.name), { tag: schema.name, count: 0, schema });
  }
  return [...out.values()].sort((a, b) => b.count - a.count || collator.compare(a.tag, b.tag));
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
/** A key as YAML may write it: text, or a number such as 2026. */
const keyOf = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : typeof value === "number" ? String(value) : null);
/** A number of entries: 25, "25" or "all". */
const limitIn = (value: unknown) => (value === "all" ? value : (typeof value === "number" || typeof value === "string") && Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : null);
const FILTER_OPS: readonly string[] = ["is", "is_not", "contains", "empty", "not_empty", "before", "after", "gt", "gte", "lt", "lte"];

function readFilter(raw: unknown): ViewFilter | null {
  if (!isRecord(raw)) return null;
  const key = keyOf(raw.key);
  if (!key || !FILTER_OPS.includes(raw.op as string)) return null;
  return { ...raw, key, op: raw.op as ViewFilter["op"] };
}

function readSort(raw: unknown): { key: string; dir: "asc" | "desc" } | null {
  if (!isRecord(raw)) return null;
  const key = keyOf(raw.key);
  return key ? { ...raw, key, dir: raw.dir === "desc" ? "desc" : "asc" } : null;
}

/** A saved view as the app shows it, or null for one it cannot. Keys the
 * app does not know are kept, so saving the view keeps them too; what is in
 * a shape it cannot use (a filter that is not a list) is left out, and goes
 * along unseen until the view is saved (unread.ts). */
export function readView(raw: unknown): TagView | null {
  if (!isShown(raw)) return null;
  const view: TagView = { ...raw, name: (raw.name as string).trim(), type: raw.type };
  const left: Record<string, [number, unknown][]> = {};
  const known = <T>(key: string, read: (item: unknown) => T | null): T[] =>
    listOf(raw[key]).flatMap((item, at) => {
      const one = read(item);
      if (one === null) (left[key] ??= []).push([at, item]);
      return one === null ? [] : [one];
    });
  if ("filter" in raw) view.filter = known("filter", readFilter);
  if ("sort" in raw) view.sort = known("sort", readSort);
  if ("columns" in raw) view.columns = known("columns", keyOf);
  for (const key of ["group_by", "date", "start", "end", "color_by", "value"] as const) {
    const value = keyOf(raw[key]);
    if (value) view[key] = value;
    else delete view[key];
  }
  for (const key of ["sub_items", "hide_sub_items", "wrap", "freeze_title", "hide_empty", "largest_first", "numbers"] as const) {
    if (key in raw && typeof raw[key] !== "boolean") delete view[key];
  }
  for (const key of ["limit", "page_limit"] as const) {
    const count = limitIn(raw[key]);
    if (count) view[key] = count;
    else delete view[key];
  }
  if ("filter_mode" in raw && raw.filter_mode !== "all" && raw.filter_mode !== "any") delete view.filter_mode;
  if ("density" in raw && raw.density !== "compact" && raw.density !== "comfortable") delete view.density;
  if ("calcs" in raw && !isRecord(raw.calcs)) delete view.calcs;
  if ("scale" in raw && raw.scale !== "week" && raw.scale !== "month" && raw.scale !== "quarter") delete view.scale;
  if ("chart" in raw && !CHART_KINDS.includes(raw.chart as ChartKind)) delete view.chart;
  if ("measure" in raw && !CHART_MEASURES.includes(raw.measure as ChartMeasure)) delete view.measure;
  if ("interval" in raw && !CHART_INTERVALS.includes(raw.interval as ChartInterval)) delete view.interval;
  if ("scope" in raw) {
    if (raw.scope === "project" || raw.scope === "vault") view.scope = raw.scope;
    else delete view.scope;
  }
  return carrying(view, raw, left);
}

/** The views a tag shows: its own, else one table of everything. */
export function viewsOf(schema: TagSchema | null): TagView[] {
  const views = (schema?.views ?? []).map(readView).filter((v): v is TagView => v !== null);
  return views.length > 0 ? views : [{ name: "All", type: "table" }];
}

/** A name no view has yet: "Board", else "Board 2", "Board 3"... */
export function freshName(views: readonly TagView[], base: string): string {
  const taken = new Set(views.map((v) => lower(v.name)));
  if (!taken.has(lower(base))) return base;
  let n = 2;
  while (taken.has(lower(`${base} ${n}`))) n++;
  return `${base} ${n}`;
}

const firstOf = (schema: TagSchema | null, type: string) => schema?.properties.find((p) => p.type === type)?.key;

/** A new view of `kind`: a board grouped by the first select, a calendar
 * by the first date. */
export function newView(kind: TagViewKind, schema: TagSchema | null, views: readonly TagView[]): TagView {
  const view: TagView = { name: freshName(views, KIND_NAMES[kind]), type: kind };
  const select = firstOf(schema, "select");
  const date = firstOf(schema, "date");
  if (kind === "kanban" && select) view.group_by = select;
  if (kind === "calendar" && date) view.date = date;
  if (kind === "timeline") {
    // Bars begin at the first date property and end at the second, if the tag has two.
    const dates = (schema?.properties ?? []).filter((p) => p.type === "date");
    if (dates[0]) view.start = dates[0].key;
    if (dates[1]) view.end = dates[1].key;
    view.scale = "month";
  }
  // A choice is what most charts are about; without one the pages stand by when they came.
  if (kind === "chart") view.group_by = select ?? date ?? "created";
  const columns = firstColumns(kind, schema, view.group_by);
  if (columns) view.columns = columns;
  return view;
}

/** Keys every note has besides its properties. */
export const BUILT_IN: Record<string, string> = { title: "Title", created: "Created", updated: "Updated", modified: "Edited" };

/** Three more keys, for views that span more than one tag, such as a project's
 * saved tables (their `scope` key is set): what they are called. A tag's own
 * views do not treat them as built in, so a property of the same name is still
 * only a property there. */
export const ROW_LABELS: Record<string, string> = { project: "Project", type: "Type", tags: "Tags" };

/** What a key is called in a view's chips and headers. */
export const keyLabel = (view: TagView, key: string): string => BUILT_IN[key] ?? (view.scope !== undefined ? ROW_LABELS[key] : undefined) ?? key;

/** The built-in fields only a view that spans tags and projects offers (it has a `scope`): a tag's own views are of one tag. */
export const ROW_FIELDS = ["project", "type", "tags"] as const;

/** Whether a view spans tags and projects: a project's saved table, which has a `scope`. */
export const spans = (view: TagView): boolean => view.scope !== undefined;

/** How far a saved table reaches: only the notes of the project it is saved in (the default), or the whole vault. */
export type TableScope = "project" | "vault";

/** The notes a view with a `scope` covers: the pages and cards in `folder` (not the project's own page) for a project's table, every note for a vault-wide one; a view without a scope is a tag's and covers what it is given. */
export function scoped(notes: readonly NoteMeta[], view: TagView, folder: string | null): NoteMeta[] {
  const scope = view.scope;
  if (scope === undefined) return [...notes];
  const open = notes.filter((n) => n.kind !== "template");
  return scope === "vault" ? open : open.filter((n) => folder !== null && n.project === folder && n.kind !== "project");
}

/** The project folder a page lives in, from its path (`projects/trip/pages/plan.md` is `trip`); null for a page that is in no project. */
export const projectFolderOf = (path: string | null | undefined): string | null => /^projects\/([^/]+)\//.exec(path ?? "")?.[1] ?? null;

/** How values are written in a view, kept as many rows share them. */
const written = new Map<string | number, string>();

function writtenAs(value: string | number): string {
  let text = written.get(value);
  if (text === undefined) {
    text = typeof value === "number" ? value.toLocaleString() : dayOf(value) ? readableDate(value).toLowerCase() : "";
    if (written.size > 5000) written.clear();
    written.set(value, text);
  }
  return text;
}

/** The notes whose title or a property's value holds `query`, ignoring
 * case, as the file has it or as the view writes it ("2026-10-02", "Oct 2"):
 * the view's quick find, which is not saved with it. */
export function findInView(notes: readonly NoteMeta[], query: string): NoteMeta[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...notes];
  const holds = (value: unknown): boolean => {
    if (Array.isArray(value)) return value.some(holds);
    if (value === null || value === undefined) return false;
    if (String(value).toLowerCase().includes(q)) return true;
    return (typeof value === "number" || typeof value === "string") && writtenAs(value).includes(q);
  };
  return notes.filter((n) => titleOf(n).toLowerCase().includes(q) || Object.values(n.props).some(holds));
}

/** The titles a view needs: those of the vault's notes when it filters or sorts by a relation, else none. */
const titlesFor = (view: TagView, schema: TagSchema | null): Titles => (asksTitles(view, schema) ? titlesOf(useWorkspace.getState().notes) : NO_TITLES);

/** Whether a view filters or sorts by a relation, which goes by the titles of other notes. */
export const asksTitles = (view: TagView, schema: TagSchema | null): boolean =>
  [...(view.filter ?? []), ...(view.sort ?? [])].some((part) => schema?.properties.some((p) => p.key === part.key && p.type === "relation") === true);

const defsOf = (schema: TagSchema | null) => new Map((schema?.properties ?? []).map((p) => [p.key, p]));

/** The notes that pass a view's filters, in the order given. */
export function filterView(notes: readonly NoteMeta[], view: TagView, schema: TagSchema | null, at: ViewNow = viewNow(), titles?: Titles): NoteMeta[] {
  const defs = defsOf(schema);
  const known = titles ?? titlesFor(view, schema);
  const filters = view.filter ?? [];
  const some = view.filter_mode === "any" && filters.length > 0;
  const ok = (note: NoteMeta, f: ViewFilter) => passes(note, f, defs.get(f.key), () => at, known);
  return notes.filter((note) => (some ? filters.some((f) => ok(note, f)) : filters.every((f) => ok(note, f))));
}

/** The notes a view shows: those that pass its filters, in its order (`sort.ts`). */
export function applyView(notes: readonly NoteMeta[], view: TagView, schema: TagSchema | null, at: ViewNow = viewNow(), titles?: Titles): NoteMeta[] {
  const known = titles ?? titlesFor(view, schema);
  return sortRows(filterView(notes, view, schema, at, known), view, defsOf(schema), known);
}

/** The select property a board groups by: the view's, else the tag's first. */
export function groupDef(view: TagView, schema: TagSchema | null): PropDef | null {
  const selects = (schema?.properties ?? []).filter((p) => p.type === "select");
  return selects.find((p) => p.key === view.group_by) ?? selects[0] ?? null;
}

export interface Column {
  /** The option the column stands for; null for notes without one. */
  value: string | null;
  label: string;
  notes: NoteMeta[];
}

/** A board's columns: one per option in order, then values the schema does
 * not list, with "No <key>" first when some notes have none. */
export function columnsOf(notes: readonly NoteMeta[], def: PropDef): Column[] {
  const columns: Column[] = def.options.map((o) => ({ value: o, label: o, notes: [] }));
  const none: Column = { value: null, label: `No ${def.key}`, notes: [] };
  for (const note of notes) {
    const raw = valueOf(note, def.key);
    const first = Array.isArray(raw) ? raw[0] : raw;
    const text = typeof first === "string" ? first.trim() : typeof first === "number" ? String(first) : "";
    if (!text) {
      none.notes.push(note);
      continue;
    }
    let column = columns.find((c) => lower(c.value!) === lower(text));
    if (!column) columns.push((column = { value: text, label: text, notes: [] }));
    column.notes.push(note);
  }
  return none.notes.length > 0 ? [none, ...columns] : columns;
}
