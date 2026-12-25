// The Edit dialog's form and the edit it makes: only what the person
// changed is sent, so every other line of the collection's file stays.

import { COLLECTION_LIMITS, WHEN_FIELDS, type Collection, type CollectionEdits, type CollectionSort, type CollectionWhen, type WhenField, type WhenToken } from "../../lib/vault/collection-types";
import type { TagViewKind, ViewFilter } from "../../lib/vault/types";

export const FORM_KINDS: readonly { id: TagViewKind; label: string }[] = [
  { id: "table", label: "Table" },
  { id: "list", label: "List" },
  { id: "gallery", label: "Gallery" },
];

export const FILTER_OPS: readonly { id: ViewFilter["op"]; label: string; needsValue: boolean }[] = [
  { id: "is", label: "is", needsValue: true },
  { id: "is_not", label: "is not", needsValue: true },
  { id: "contains", label: "contains", needsValue: true },
  { id: "empty", label: "is empty", needsValue: false },
  { id: "not_empty", label: "is not empty", needsValue: false },
  { id: "before", label: "is before (day)", needsValue: true },
  { id: "after", label: "is after (day)", needsValue: true },
];

export interface FilterRow {
  key: string;
  op: ViewFilter["op"];
  value: string;
}

export interface SortRow {
  key: string;
  dir: "asc" | "desc";
}

export interface Form {
  icon: string;
  query: string;
  /** The day field a span is about, or "" for no span. */
  whenField: WhenField | "";
  whenToken: WhenToken;
  kind: TagViewKind;
  /** Text, so a half-typed number is kept; empty for the default. */
  limit: string;
  filters: FilterRow[];
  sorts: SortRow[];
}

export function formOf(collection: Collection): Form {
  const first = (Object.entries(collection.when ?? {}) as [WhenField, WhenToken][])[0];
  return {
    icon: collection.icon ?? "",
    query: collection.query,
    whenField: first?.[0] ?? "",
    whenToken: first?.[1] ?? "last-30-days",
    kind: collection.display?.type ?? "table",
    limit: collection.display?.limit === undefined ? "" : String(collection.display.limit),
    filters: collection.filter.map((f) => ({ key: f.key, op: f.op, value: f.value === undefined || f.value === null ? "" : String(f.value) })),
    sorts: collection.sort.map((s) => ({ key: s.key, dir: s.dir ?? "asc" })),
  };
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The filters the rows make: a row with no key is no filter, and an op that needs no value carries none. */
export function filtersOf(rows: readonly FilterRow[]): ViewFilter[] {
  return rows
    .filter((row) => row.key.trim() !== "")
    .map((row) => {
      const needs = FILTER_OPS.find((o) => o.id === row.op)?.needsValue ?? true;
      return needs ? { key: row.key.trim(), op: row.op, value: row.value } : { key: row.key.trim(), op: row.op };
    });
}

export const sortsOf = (rows: readonly SortRow[]): CollectionSort[] => rows.filter((row) => row.key.trim() !== "").map((row) => ({ key: row.key.trim(), dir: row.dir }));

/** `rows` turned into what the file holds. A row still as the form opened keeps the file's own entry, so that a number, a yes or no, or a key this version does not know is not rewritten. */
function keeping<Row, Entry>(rows: readonly Row[], was: readonly Row[], entries: readonly Entry[], make: (rows: readonly Row[]) => Entry[]): Entry[] {
  return rows.flatMap((row) => {
    const at = was.findIndex((old) => sameJson(old, row));
    return at >= 0 ? [entries[at]!] : make([row]);
  });
}

/** The days the form names. A file can look at two kinds of day where the form shows one: the other stays, unless the person asked for any time. */
function whenOf(collection: Collection, form: Form): CollectionWhen | null {
  if (form.whenField === "") return null;
  const shown = formOf(collection).whenField;
  const others = Object.entries(collection.when ?? {}).filter(([field]) => field !== shown && field !== form.whenField);
  return { [form.whenField]: form.whenToken, ...(Object.fromEntries(others) as CollectionWhen) };
}

/** What to send to change `collection` into `form`: the keys the person changed in the form, `null` for one the form emptied. */
export function editsOf(collection: Collection, form: Form): CollectionEdits {
  const edits: CollectionEdits = {};
  const was = formOf(collection);
  const icon = form.icon.trim();
  if (icon !== (collection.icon ?? "")) edits.icon = icon === "" ? null : icon;
  if (form.query !== collection.query) edits.query = form.query.trim() === "" ? null : form.query.trim();
  if (form.whenField !== was.whenField || (form.whenField !== "" && form.whenToken !== was.whenToken)) edits.when = whenOf(collection, form);
  const filter = keeping(form.filters, was.filters, collection.filter, filtersOf);
  if (!sameJson(filter, collection.filter)) edits.filter = filter.length === 0 ? null : filter;
  const sort = keeping(form.sorts, was.sorts, collection.sort, sortsOf);
  if (!sameJson(sort, collection.sort)) edits.sort = sort.length === 0 ? null : sort;
  const limit = form.limit.trim() === "" ? undefined : Math.min(COLLECTION_LIMITS.shown, Math.max(1, Math.trunc(Number(form.limit)) || 1));
  const shown = collection.display ?? {};
  const display: Record<string, unknown> = { ...shown, type: form.kind };
  if (limit === undefined) delete display.limit;
  else display.limit = limit;
  // A collection shown the usual way, with nothing said, keeps saying nothing.
  const untouched = (shown.type ?? "table") === form.kind && shown.limit === limit;
  if (!untouched) edits.display = display;
  return edits;
}

export const hasEdits = (edits: CollectionEdits): boolean => Object.keys(edits).length > 0;

/** The fields a `when` can be about, for the form's menu. */
export const WHEN_CHOICES: readonly { id: WhenField | ""; label: string }[] = [{ id: "", label: "Any time" }, ...WHEN_FIELDS.map((id) => ({ id, label: id === "updated" ? "Changed" : id === "created" ? "Made" : "Made or changed" }))];
