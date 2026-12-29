// What a view can filter by: for each kind of property the conditions that
// make sense and what the value beside them is (a day, a choice, a note, a
// number). Pure, unit tested; bar/FilterPanel.tsx draws it.

import { isDay } from "../../../lib/dates";
import { dayWordOf } from "../../../lib/day-words";
import { shownDay } from "../../../lib/typed-day";
import type { NoteKind, NoteMeta, PropDef, TagSchema, TagView, ViewFilter } from "../../../lib/vault/types";
import { relatedNote } from "../../panel/links/related";
import { titleOf } from "../../workspace/names";
import { BUILT_IN, ROW_LABELS, keyLabel, spans } from "../model";
import { lower, numberOf, textOf } from "../values";

export type Op = ViewFilter["op"];

const OPS: Record<Op, { label: string; needs: boolean }> = {
  is: { label: "is", needs: true },
  is_not: { label: "is not", needs: true },
  contains: { label: "contains", needs: true },
  before: { label: "is before", needs: true },
  after: { label: "is after", needs: true },
  gt: { label: "is more than", needs: true },
  gte: { label: "is at least", needs: true },
  lt: { label: "is less than", needs: true },
  lte: { label: "is at most", needs: true },
  empty: { label: "is empty", needs: false },
  not_empty: { label: "is not empty", needs: false },
};

const EMPTIES: Op[] = ["empty", "not_empty"];
const TEXT: Op[] = ["is", "is_not", "contains", ...EMPTIES];
const NUMBER: Op[] = ["is", "is_not", "gt", "gte", "lt", "lte", ...EMPTIES];
const CHOICE: Op[] = ["is", "is_not", ...EMPTIES];
const DAY: Op[] = ["is", "is_not", "before", "after", ...EMPTIES];

/** The conditions for each kind of value; a kind this version does not know is text. */
const BY_KIND: Record<string, Op[]> = {
  title: ["contains", "is", "is_not"],
  number: NUMBER,
  // A formula may come to a number, a day or a text.
  formula: ["is", "is_not", "gt", "gte", "lt", "lte", "contains", "before", "after", ...EMPTIES],
  select: CHOICE,
  multi_select: CHOICE,
  relation: CHOICE,
  checkbox: ["is"],
  date: DAY,
  // Every note has these days.
  stamp: ["is", "is_not", "before", "after"],
  project: CHOICE,
  type: ["is", "is_not"],
  tags: ["is", "is_not", "contains", ...EMPTIES],
};

/** One thing a view can filter and sort by. */
export interface Field {
  key: string;
  label: string;
  /** The property's type, or what a built-in field holds. */
  kind: string;
  def?: PropDef;
}

const BUILT_IN_KIND: Record<string, string> = { created: "stamp", updated: "stamp", modified: "stamp" };

/** The tag's properties, then the fields every note has; a view that spans tags and projects also has project, type and tags. */
export function fieldsOf(schema: TagSchema | null, view: TagView): Field[] {
  const props = (schema?.properties ?? []).map((def) => ({ key: def.key, label: def.key, kind: def.type, def }));
  const own = new Set(props.map((p) => p.key));
  const fields = spans(view) ? { ...BUILT_IN, ...ROW_LABELS } : BUILT_IN;
  const rest = Object.entries(fields).filter(([key]) => !own.has(key));
  return [...props, ...rest.map(([key, label]) => ({ key, label, kind: BUILT_IN_KIND[key] ?? key }))];
}

/** The field a filter names; one the database does not describe is taken as text. */
export const fieldOf = (fields: readonly Field[], view: TagView, key: string): Field => fields.find((f) => f.key === key) ?? { key, label: keyLabel(view, key), kind: "text" };

export const needsValue = (op: Op): boolean => OPS[op]?.needs ?? true;
export const opLabel = (op: Op): string => OPS[op]?.label ?? op;

/** The conditions offered for a field, and the one a filter already has, so an older filter can still be read and changed. */
export function opsFor(field: Field, has?: Op): Op[] {
  const ops = BY_KIND[field.kind] ?? TEXT;
  return has && !ops.includes(has) ? [...ops, has] : ops;
}

export type ValueField = "none" | "day" | "number" | "ticked" | "note" | "choice" | "text";

/** What is beside a condition: the field its value is given in. */
export function valueFieldOf(field: Field, op: Op): ValueField {
  if (!needsValue(op)) return "none";
  if (op === "gt" || op === "gte" || op === "lt" || op === "lte") return "number";
  if (op === "before" || op === "after") return "day";
  if (op === "contains") return "text";
  switch (field.kind) {
    case "checkbox":
      return "ticked";
    case "number":
      return "number";
    case "date":
    case "stamp":
      return "day";
    case "relation":
      return "note";
    case "select":
    case "multi_select":
      return (field.def?.options.length ?? 0) > 0 ? "choice" : "text";
    case "project":
    case "type":
    case "tags":
      return "choice";
    default:
      return "text";
  }
}

export interface Choice {
  value: string;
  label: string;
}

const KIND_LABELS: [NoteKind, string][] = [
  ["page", "Page"],
  ["card", "Card"],
  ["journal", "Journal page"],
  ["project", "Project page"],
  ["highlight", "Highlight"],
  ["chat", "Chat"],
];

/** The values to choose from: a property's options, the vault's projects or tags, the kinds of note. */
export function choicesOf(field: Field, notes: readonly NoteMeta[]): Choice[] {
  switch (field.kind) {
    case "project":
      return notes
        .filter((n) => n.kind === "project" && n.project)
        .map((n) => ({ value: n.project!, label: titleOf(n) }))
        .sort((a, b) => a.label.localeCompare(b.label));
    case "type":
      return KIND_LABELS.map(([value, label]) => ({ value, label }));
    case "tags": {
      const seen = new Map<string, string>();
      for (const note of notes) for (const tag of note.tags) if (!seen.has(lower(tag))) seen.set(lower(tag), tag);
      return [...seen.values()].sort((a, b) => a.localeCompare(b)).map((tag) => ({ value: tag, label: tag }));
    }
    default:
      return (field.def?.options ?? []).map((o) => ({ value: o, label: o }));
  }
}

/** The filter as saved: a number as a number, a tick as yes or no, and a day-word as the word. Null while its value is missing or is none. */
export function filterOf(field: Field, op: Op, typed: string): ViewFilter | null {
  const text = typed.trim();
  switch (valueFieldOf(field, op)) {
    case "none":
      return { key: field.key, op };
    case "ticked":
      return { key: field.key, op, value: text !== "false" };
    case "number": {
      const number = numberOf(text);
      return number === null ? null : { key: field.key, op, value: number };
    }
    case "day":
      return isDay(text) || dayWordOf(text) ? { key: field.key, op, value: dayWordOf(text) ?? text } : null;
    default:
      return text ? { key: field.key, op, value: text } : null;
  }
}

/** A filter's value as its field takes it. */
export const typedOf = (filter: ViewFilter): string => (filter.value === null || filter.value === undefined ? "" : String(filter.value));

/** A filter's value in a sentence: "due is this week", "paper is Heat". */
function valueLabel(field: Field, value: unknown, notes: readonly NoteMeta[]): string {
  if (typeof value === "boolean") return value ? "ticked" : "not ticked";
  if (typeof value !== "string") return String(value ?? "");
  if (field.kind === "checkbox") return value === "true" ? "ticked" : "not ticked";
  if (field.kind === "relation") {
    const note = relatedNote(notes, value);
    return note ? titleOf(note) : value;
  }
  if (field.kind === "project" || field.kind === "type") return choicesOf(field, notes).find((c) => textOf(c.value) === textOf(value))?.label ?? value;
  if (field.kind === "text" || field.kind === "title") return value;
  return dayWordOf(value) ? shownDay(value, true).toLowerCase() : isDay(value) ? shownDay(value) : value;
}

/** A filter as a sentence. */
export const describe = (field: Field, f: ViewFilter, notes: readonly NoteMeta[]): string => `${field.label} ${opLabel(f.op)}${needsValue(f.op) ? ` ${valueLabel(field, f.value, notes)}` : ""}`;
