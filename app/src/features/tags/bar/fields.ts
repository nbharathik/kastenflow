// What a view's bar says about filters and sorts: the keys and conditions
// offered, a filter as a sentence, and a filter as it is being filled in.
// Pure functions.

import { isDay } from "../../../lib/dates";
import { dayWordOf } from "../../../lib/day-words";
import { shownDay } from "../../../lib/typed-day";
import type { PropDef, TagSchema, TagView, ViewFilter } from "../../../lib/vault/types";
import { BUILT_IN, ROW_LABELS, keyLabel, spans } from "../model";

export type Op = ViewFilter["op"];

export const OPS: { op: Op; label: string; needs: boolean }[] = [
  { op: "is", label: "is", needs: true },
  { op: "is_not", label: "is not", needs: true },
  { op: "contains", label: "contains", needs: true },
  { op: "before", label: "is before", needs: true },
  { op: "after", label: "is after", needs: true },
  { op: "gt", label: "is more than", needs: true },
  { op: "gte", label: "is at least", needs: true },
  { op: "lt", label: "is less than", needs: true },
  { op: "lte", label: "is at most", needs: true },
  { op: "empty", label: "is empty", needs: false },
  { op: "not_empty", label: "is not empty", needs: false },
];

/** The built-in keys that hold a day. */
const DATED: readonly string[] = ["created", "updated", "modified"];
const NUMERIC: readonly Op[] = ["gt", "gte", "lt", "lte"];

export interface Field {
  key: string;
  label: string;
  def?: PropDef;
}

/** The keys a view can filter and sort by: the properties, then built-ins (a view that spans tags and projects also has project, type and tags). */
export function fieldsOf(schema: TagSchema | null, view: TagView): Field[] {
  const props = (schema?.properties ?? []).map((def) => ({ key: def.key, label: def.key, def }));
  const own = new Set(props.map((p) => p.key));
  const built = spans(view) ? { ...BUILT_IN, ...ROW_LABELS } : BUILT_IN;
  return [...props, ...Object.entries(built).filter(([key]) => !own.has(key)).map(([key, label]) => ({ key, label }))];
}

/** The conditions a property offers: the number ones only for numbers and calculated values. */
export const opsFor = (def: PropDef | undefined) => OPS.filter((o) => !NUMERIC.includes(o.op) || def?.type === "number" || def?.type === "formula");

export const needsValue = (op: Op): boolean => OPS.find((o) => o.op === op)?.needs ?? false;

function valueLabel(value: unknown): string {
  if (typeof value === "boolean") return value ? "ticked" : "not ticked";
  if (typeof value !== "string") return String(value ?? "");
  // "due is this week": the word is in the middle of a sentence.
  return dayWordOf(value) ? shownDay(value, true).toLowerCase() : isDay(value) ? shownDay(value) : value;
}

/** A filter as a sentence: "due is before 2 Oct". */
export function describe(view: TagView, filter: ViewFilter): string {
  const op = OPS.find((o) => o.op === filter.op);
  return `${keyLabel(view, filter.key)} ${op?.label ?? filter.op}${op?.needs ? ` ${valueLabel(filter.value)}` : ""}`;
}

/** A filter being filled in: its value as it is typed or chosen. */
export interface Draft {
  key: string;
  op: Op;
  value: string;
}

export const draftOf = (filter: ViewFilter): Draft => ({ key: filter.key, op: filter.op, value: filter.value === null || filter.value === undefined ? "" : String(filter.value) });

/** How a filter's value is given: from a list, as a day, as a number or as text. */
export function valueKind(draft: Draft, def: PropDef | undefined): "none" | "options" | "checkbox" | "day" | "number" | "text" {
  if (!needsValue(draft.op)) return "none";
  if (def?.type === "select" || def?.type === "multi_select") return "options";
  if (def?.type === "checkbox") return "checkbox";
  if (def?.type === "date" || (!def && DATED.includes(draft.key)) || draft.op === "before" || draft.op === "after") return "day";
  return def?.type === "number" || NUMERIC.includes(draft.op) ? "number" : "text";
}

/** The draft with a condition its property offers: one it does not gives way to the first that it does. */
export const fitted = (draft: Draft, def: PropDef | undefined): Draft => (opsFor(def).some((o) => o.op === draft.op) ? draft : { ...draft, op: opsFor(def)[0]!.op });

/** The filter a draft stands for, or null while its value is missing. What else `was` held is kept. */
export function filterOf(draft: Draft, def: PropDef | undefined, was?: ViewFilter): ViewFilter | null {
  const next: ViewFilter = { ...was, key: draft.key, op: draft.op };
  const typed = draft.value.trim();
  switch (valueKind(draft, def)) {
    case "none":
      delete next.value;
      return next;
    case "checkbox":
      // It starts as "ticked", as its list shows.
      return { ...next, value: typed !== "false" };
    default:
      if (!typed) return null;
      return { ...next, value: (def?.type === "number" || NUMERIC.includes(draft.op)) && Number.isFinite(Number(typed)) ? Number(typed) : typed };
  }
}

/** Whether the view leaves pages out by a filter. */
export const isNarrowed = (view: TagView): boolean => (view.filter?.length ?? 0) > 0;

/** The view without its filters. */
export function withoutFilters(view: TagView): TagView {
  const next = { ...view };
  delete next.filter;
  delete next.filter_mode;
  return next;
}
