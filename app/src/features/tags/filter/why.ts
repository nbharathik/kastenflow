// Why a filter lets nothing through, in one sentence, for its chip and for a
// view left empty by it: an option that is gone, a day that is none, two
// filters that rule each other out. Said only when no row passes, so a filter
// that works is never called broken. Pure, unit tested.

import { dayFrom, isDay } from "../../../lib/dates";
import { daySpan, dayWordOf } from "../../../lib/day-words";
import type { NoteMeta, PropDef, ViewFilter } from "../../../lib/vault/types";
import { relatedNote } from "../../panel/links/related";
import { passes } from "../match";
import { lower, numberOf, textOf, valueOf } from "../values";
import { needsValue, opLabel, valueFieldOf, type Field } from "./conditions";
import type { Titles } from "../titles";

/** Properties that hold one value, so they cannot be two things at once. */
const LISTS = new Set(["multi_select", "relation", "tags", "formula"]);

/** What is wrong with one filter by itself. */
function alone(filter: ViewFilter, field: Field, known: boolean, rows: readonly NoteMeta[], notes: readonly NoteMeta[]): string | null {
  const { op, value } = filter;
  if (op === "is_not" || op === "empty") return null;
  if (!known && !rows.some((n) => Object.hasOwn(n.props, field.key))) return `No note here has “${field.label}”. It may have been renamed or removed.`;
  if (!needsValue(op)) return null;
  const text = textOf(value).trim();
  if (!text) return "It has no value yet. Click it to give one.";
  switch (valueFieldOf(field, op)) {
    case "number":
      if (numberOf(value) === null) return `“${String(value)}” is not a number.`;
      return rows.some((n) => numberOf(valueOf(n, field.key)) !== null) ? null : `“${opLabel(op)}” counts numbers, and no note here has one in ${field.label}.`;
    case "day":
      return isDay(text) || dayWordOf(text) ? null : `“${String(value)}” is not a day.`;
    case "note":
      return relatedNote(notes, String(value)) ? null : "The page it names is gone.";
    case "choice":
      if (field.def && !field.def.options.some((o) => lower(o) === text)) return `“${String(value)}” is not one of the options of ${field.label}.`;
      return null;
    default:
      return null;
  }
}

/** The days or numbers one filter leaves, as a span; null when it is about neither. */
function spanOf(filter: ViewFilter): { from: string | number | null; to: string | number | null; ends: boolean } | null {
  const number = numberOf(filter.value);
  if (number !== null) {
    if (filter.op === "gt" || filter.op === "gte") return { from: number, to: null, ends: filter.op === "gte" };
    if (filter.op === "lt" || filter.op === "lte") return { from: null, to: number, ends: filter.op === "lte" };
    return null;
  }
  const text = String(filter.value ?? "").trim();
  const word = dayWordOf(text);
  if (!word && !isDay(text)) return null;
  const { from, to } = word ? daySpan(word, dayFrom(0)) : { from: text, to: text };
  if (filter.op === "is") return { from, to, ends: true };
  if (filter.op === "before") return { from: null, to: from, ends: false };
  if (filter.op === "after") return { from: to, to: null, ends: false };
  return null;
}

/** Whether two filters on one property can never both be true. */
function ruleOut(a: ViewFilter, b: ViewFilter, field: Field): boolean {
  const none = (f: ViewFilter) => f.op === "empty";
  const some = (f: ViewFilter) => f.op !== "empty" && f.op !== "is_not";
  if ((none(a) && some(b)) || (none(b) && some(a))) return true;
  if (LISTS.has(field.kind)) return false;
  const [x, y] = [spanOf(a), spanOf(b)];
  if (x && y) {
    const apart = (to: typeof x, from: typeof y) => to.to !== null && from.from !== null && (to.to < from.from || (to.to === from.from && !(to.ends && from.ends)));
    return apart(x, y) || apart(y, x);
  }
  if (a.op === "is" && b.op === "is") return textOf(a.value) !== textOf(b.value);
  return (a.op === "is" && b.op === "is_not" && textOf(a.value) === textOf(b.value)) || (b.op === "is" && a.op === "is_not" && textOf(a.value) === textOf(b.value));
}

export interface Asked {
  filters: readonly ViewFilter[];
  /** Whether a note has to pass one of them, not all. */
  any: boolean;
  fieldOf(key: string): Field;
  /** Whether the database or the app knows this key. */
  known(key: string): boolean;
  /** The notes the filters choose among. */
  rows: readonly NoteMeta[];
  /** Every note of the vault, for the pages relations name. */
  notes: readonly NoteMeta[];
  /** Asked for only where a filter looks wrong. */
  titles?: () => Titles;
}

/** For each filter, why it lets nothing through; null for one that works. */
export function whyNever({ filters, any, fieldOf, known, rows, notes, titles }: Asked): (string | null)[] {
  if (rows.length === 0) return filters.map(() => null);
  const found = filters.map((f) => {
    const field = fieldOf(f.key);
    const def: PropDef | undefined = field.def;
    const why = alone(f, field, known(f.key), rows, notes);
    return why && !rows.some((n) => passes(n, f, def, undefined, titles?.())) ? why : null;
  });
  if (any) return found;
  return filters.map((f, i) => {
    if (found[i]) return found[i]!;
    const other = filters.findIndex((g, j) => j !== i && g.key === f.key && ruleOut(f, g, fieldOf(f.key)));
    return other < 0 ? null : `No note can match both filters on ${fieldOf(f.key).label}. Remove one, or change “Match all” to “Match any”.`;
  });
}
