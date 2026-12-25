// A tag database's data: the
// notes carrying a tag, its views as the app shows them, and what a view's
// filters, sorts and columns do. Pure functions, unit tested.

import { dayFrom, dayOf, isDay, momentOf } from "../../lib/dates";
import { daySpan, dayWordOf, inSpan } from "../../lib/day-words";
import { isDoneIn } from "../../lib/done";
import type { NoteMeta, PropDef, TagSchema, TagView, TagViewKind, ViewFilter } from "../../lib/vault/types";
import { titleOf } from "../workspace/names";
import { usePrefs } from "../workspace/prefs";
import { firstColumns } from "./views/shown";

export const VIEW_KINDS: readonly TagViewKind[] = ["table", "kanban", "list", "gallery", "calendar", "timeline"];

/** What a new view of each kind is called. */
export const KIND_NAMES: Record<TagViewKind, string> = { table: "Table", kanban: "Board", list: "List", calendar: "Calendar", gallery: "Gallery", timeline: "Timeline" };

const lower = (s: string) => s.toLowerCase();
const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/** Whether a note carries `tag`, matched without regard to case as the core does. */
export const carries = (note: NoteMeta, tag: string) => note.tags.some((t) => lower(t) === lower(tag));

/** The notes a tag's database lists: those carrying it, templates aside. */
export function notesWith(notes: readonly NoteMeta[], tag: string): NoteMeta[] {
  return notes.filter((n) => n.kind !== "template" && carries(n, tag));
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
 * app does not know are kept, so saving the view keeps them too; settings
 * in a shape it cannot use (a filter that is not a list) are left out. */
export function readView(raw: unknown): TagView | null {
  if (!isRecord(raw)) return null;
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!name || !VIEW_KINDS.includes(raw.type as TagViewKind)) return null;
  const view: TagView = { ...raw, name, type: raw.type as TagViewKind };
  const known = <T>(list: (T | null)[]) => list.filter((item): item is T => item !== null);
  if ("filter" in raw) view.filter = known(listOf(raw.filter).map(readFilter));
  if ("sort" in raw) view.sort = known(listOf(raw.sort).map(readSort));
  if ("columns" in raw) view.columns = known(listOf(raw.columns).map(keyOf));
  for (const key of ["group_by", "date", "start", "end"] as const) {
    const value = keyOf(raw[key]);
    if (value) view[key] = value;
    else delete view[key];
  }
  for (const key of ["sub_items", "hide_sub_items", "wrap", "freeze_title"] as const) {
    if (key in raw && typeof raw[key] !== "boolean") delete view[key];
  }
  if ("filter_mode" in raw && raw.filter_mode !== "all" && raw.filter_mode !== "any") delete view.filter_mode;
  if ("density" in raw && raw.density !== "compact" && raw.density !== "comfortable") delete view.density;
  if ("calcs" in raw && !isRecord(raw.calcs)) delete view.calcs;
  if ("scale" in raw && raw.scale !== "week" && raw.scale !== "month" && raw.scale !== "quarter") delete view.scale;
  if ("scope" in raw) {
    if (raw.scope === "project" || raw.scope === "vault") view.scope = raw.scope;
    else delete view.scope;
  }
  return view;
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

/** A note's value for `key`: its property, else a built-in field. */
export function valueOf(note: NoteMeta, key: string): unknown {
  if (Object.hasOwn(note.props, key)) return note.props[key];
  switch (key) {
    case "title":
      return titleOf(note);
    case "created":
      return note.created;
    case "updated":
      return note.updated;
    case "modified":
      return note.modified;
    case "project":
      return note.project;
    case "type":
      return note.kind;
    case "tags":
      return note.tags;
    default:
      return null;
  }
}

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

const isEmpty = (value: unknown) => value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0);
const textOf = (value: unknown): string => (Array.isArray(value) ? value.map(textOf).join(" ") : value === null || value === undefined ? "" : lower(String(value)));
const truthy = (value: unknown) => value === true || value === "true";

function same(value: unknown, wanted: unknown, def: PropDef | undefined): boolean {
  if (def?.type === "checkbox") return truthy(value) === truthy(wanted);
  if (Array.isArray(value)) return value.some((v) => same(v, wanted, undefined));
  return !isEmpty(value) && textOf(value) === textOf(wanted);
}

/** A value as a number, or null when it is empty or not one. */
const numberOf = (value: unknown): number | null => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
};

/** `is more than`, `is at least`, `is less than`, `is at most`: a value with no number never passes. */
function atNumber(value: unknown, filter: ViewFilter): boolean {
  const have = numberOf(value);
  const want = numberOf(filter.value);
  if (have === null || want === null) return false;
  switch (filter.op) {
    case "gt":
      return have > want;
    case "gte":
      return have >= want;
    case "lt":
      return have < want;
    default:
      return have <= want;
  }
}

/** The day a view is looked at on, and the day the person's weeks start on
 * (1 Monday, 0 Sunday, 6 Saturday), for filters such as "this week". */
export interface ViewNow {
  today: string;
  weekStart: number;
}

const viewNow = (): ViewNow => ({ today: dayFrom(0), weekStart: usePrefs.getState().weekStart });

/** Whether `key` holds days, by its type or because a note has it anyway. A
 * property the database does not describe counts when its value is a day. */
function holdsDays(value: unknown, def: PropDef | undefined, key: string): boolean {
  if (def?.type === "date") return true;
  if (def && def.type !== "formula") return false;
  return key === "created" || key === "updated" || key === "modified" || (typeof value === "string" && dayOf(value) !== null);
}

/** `is`, `before` and `after` for a value that is a day, counting whole days;
 * the filter's own value is a day or a word that moves with today. Null when
 * the filter is not about days. The core tests the same (`tag_query.rs`). */
function dayTest(note: NoteMeta, op: "is" | "before" | "after", value: unknown, wanted: unknown, now: () => ViewNow): boolean | null {
  const text = typeof wanted === "string" ? wanted.trim() : "";
  const word = dayWordOf(text);
  if (!word && !isDay(text)) return null;
  const day = dayOf(value);
  if (day === null) return false;
  const at = word ? now() : null;
  const span = word ? daySpan(word, at!.today, at!.weekStart) : { from: text, to: text };
  if (op === "before") return span.from !== null && day < span.from;
  if (op === "after") return span.to !== null && day > span.to;
  return inSpan(day, span) && !(word === "overdue" && isDoneIn(note.props));
}

/** `before` and `after` with a value that is more than a day alone. */
function besideDay(value: unknown, wanted: unknown, op: "before" | "after"): boolean {
  const [have, want] = [dayOf(value), dayOf(wanted)];
  if (have === null || want === null) return false;
  return op === "before" ? have < want : have > want;
}

/** Whether a note passes one filter. */
export function passes(note: NoteMeta, filter: ViewFilter, def: PropDef | undefined, now: () => ViewNow = viewNow): boolean {
  const value = valueOf(note, filter.key);
  switch (filter.op) {
    case "empty":
      return isEmpty(value) || (def?.type === "checkbox" && !truthy(value));
    case "not_empty":
      return !(isEmpty(value) || (def?.type === "checkbox" && !truthy(value)));
    case "is":
    case "is_not": {
      const onDays = holdsDays(value, def, filter.key) ? dayTest(note, "is", value, filter.value, now) : null;
      return (onDays ?? same(value, filter.value, def)) === (filter.op === "is");
    }
    case "contains":
      return textOf(value).includes(textOf(filter.value));
    case "before":
    case "after":
      return dayTest(note, filter.op, value, filter.value, now) ?? besideDay(value, filter.value, filter.op);
    case "gt":
    case "gte":
    case "lt":
    case "lte":
      return atNumber(value, filter);
    default:
      return true;
  }
}

/** Orders two present values by the property's type: numbers by size, dates
 * by day, selects by their options' order, the rest as text. */
function compareValues(a: unknown, b: unknown, def: PropDef | undefined, key: string): number {
  const type = def?.type ?? (key === "modified" ? "number" : key === "created" || key === "updated" ? "date" : "text");
  // Stamps written in different places are in order as moments.
  if (key === "created" || key === "updated") return (momentOf(String(a)) ?? 0) - (momentOf(String(b)) ?? 0);
  switch (type) {
    case "number":
      return Number(a) - Number(b);
    case "formula": {
      // A calculated value is a number or a text; numbers go by size, numbers before text.
      const x = numberOf(a);
      const y = numberOf(b);
      if (x !== null && y !== null) return x - y;
      if (x !== null || y !== null) return x !== null ? -1 : 1;
      return collator.compare(String(a), String(b));
    }
    case "checkbox":
      return Number(truthy(a)) - Number(truthy(b));
    case "select": {
      const at = (v: unknown) => {
        const i = def!.options.findIndex((o) => lower(o) === textOf(v));
        return i < 0 ? def!.options.length : i;
      };
      return at(a) - at(b) || collator.compare(textOf(a), textOf(b));
    }
    default:
      return collator.compare(Array.isArray(a) ? String(a[0] ?? "") : String(a), Array.isArray(b) ? String(b[0] ?? "") : String(b));
  }
}

/** The notes whose title or a property's value holds `query`, ignoring
 * case: the view's quick find, which is not saved with it. */
export function findInView(notes: readonly NoteMeta[], query: string): NoteMeta[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...notes];
  const holds = (value: unknown): boolean => (Array.isArray(value) ? value.some(holds) : value !== null && value !== undefined && String(value).toLowerCase().includes(q));
  return notes.filter((n) => titleOf(n).toLowerCase().includes(q) || Object.values(n.props).some(holds));
}

/** Each id of a view's `order` with its place; null when there is no usable list. */
function manualRank(order: unknown): Map<string, number> | null {
  if (!Array.isArray(order) || order.length === 0) return null;
  const rank = new Map<string, number>();
  for (const id of order) if (typeof id === "string" && !rank.has(id)) rank.set(id, rank.size);
  return rank;
}

/** The notes a view shows, filtered and sorted; empty values sort last
 * either way, and title breaks ties. */
export function applyView(notes: readonly NoteMeta[], view: TagView, schema: TagSchema | null, at: ViewNow = viewNow()): NoteMeta[] {
  const defs = new Map((schema?.properties ?? []).map((p) => [p.key, p]));
  const filters = view.filter ?? [];
  const some = view.filter_mode === "any" && filters.length > 0;
  const ok = (note: NoteMeta, f: ViewFilter) => passes(note, f, defs.get(f.key), () => at);
  const shown = notes.filter((note) => (some ? filters.some((f) => ok(note, f)) : filters.every((f) => ok(note, f))));
  const sorts = view.sort ?? [];
  const titles = new Map(shown.map((n) => [n.path, titleOf(n)]));
  const rank = sorts.length === 0 ? manualRank(view.order) : null;
  return shown.sort((a, b) => {
    if (rank) {
      // Rows put in order by hand come first; new rows and rows without an id follow, by title.
      const ra = a.id ? rank.get(a.id) : undefined;
      const rb = b.id ? rank.get(b.id) : undefined;
      if (ra !== undefined && rb !== undefined) return ra - rb;
      if (ra !== undefined || rb !== undefined) return ra !== undefined ? -1 : 1;
    }
    for (const { key, dir } of sorts) {
      const va = valueOf(a, key);
      const vb = valueOf(b, key);
      if (isEmpty(va) || isEmpty(vb)) {
        if (isEmpty(va) !== isEmpty(vb)) return isEmpty(va) ? 1 : -1;
        continue;
      }
      const order = compareValues(va, vb, defs.get(key), key);
      if (order !== 0) return dir === "desc" ? -order : order;
    }
    return collator.compare(titles.get(a.path)!, titles.get(b.path)!);
  });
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
