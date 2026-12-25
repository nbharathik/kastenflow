// A new row's values: what the view's `is` filters imply, so the new note
// shows up in the view it was made in. Pure, unit tested.

import { dayFrom, dayOf } from "../../../../lib/dates";
import { daySpan, dayWordOf } from "../../../../lib/day-words";
import type { PropDef, TagSchema, TagView, ViewFilter } from "../../../../lib/vault/types";
import { BUILT_IN, spans } from "../../model";
import { own } from "./format";

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "");

/** The schema's spelling of an option; the text itself when there are no options; null when it is not one. */
function option(def: PropDef, value: unknown): string | null {
  const wanted = text(value);
  if (!wanted) return null;
  if (def.options.length === 0) return wanted;
  return def.options.find((o) => o.toLowerCase() === wanted.toLowerCase()) ?? null;
}

/** One filter's value in the form the property holds, or undefined when none fits. */
function valueFor(def: PropDef, filter: ViewFilter): unknown {
  if (def.type === "checkbox") {
    if (filter.op === "not_empty") return true;
    return filter.op === "is" ? filter.value === true || filter.value === "true" : undefined;
  }
  if (filter.op !== "is") return undefined;
  const raw = text(filter.value);
  if (!raw) return undefined;
  switch (def.type) {
    case "select":
      return option(def, raw) ?? undefined;
    case "multi_select":
      return option(def, raw) ?? undefined;
    case "number":
      return Number.isFinite(Number(raw)) ? Number(raw) : undefined;
    case "date":
    {
      // "is today" makes a row for today; a longer span has no one day.
      const word = dayWordOf(raw);
      const span = word && daySpan(word, dayFrom(0));
      return span ? (span.from !== null && span.from === span.to ? span.from : undefined) : (dayOf(raw) ?? undefined);
    }
    // Worked out from the others, so there is nothing to write.
    case "formula":
      return undefined;
    case "url":
      return raw.includes("://") || raw.startsWith("mailto:") ? raw : undefined;
    default:
      return raw;
  }
}

const LISTS = new Set(["multi_select", "relation"]);

/** Property values for a new note in a view with these filters. */
export function prefill(filters: readonly ViewFilter[] | undefined, schema: TagSchema | null): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const filter of filters ?? []) {
    if (Object.hasOwn(BUILT_IN, filter.key)) continue;
    const def = schema?.properties.find((p) => p.key === filter.key);
    if (!def) {
      const plain = filter.value;
      const scalar = typeof plain === "number" || typeof plain === "boolean" || (typeof plain === "string" && plain.trim() !== "");
      if (filter.op === "is" && scalar && !Object.hasOwn(out, filter.key)) out[filter.key] = typeof plain === "string" ? plain.trim() : plain;
      continue;
    }
    const value = valueFor(def, filter);
    if (value === undefined) continue;
    if (LISTS.has(def.type)) {
      const list = (own(out, def.key) as string[] | undefined) ?? [];
      if (!list.includes(value as string)) out[def.key] = [...list, value];
    } else if (!Object.hasOwn(out, def.key)) {
      out[def.key] = value;
    }
  }
  return out;
}

/** The values a new note takes from a view, so it shows up where it was made. With "match any" one filter is enough: the first that gives a value. */
export function fillOf(view: Pick<TagView, "filter" | "filter_mode">, schema: TagSchema | null): Record<string, unknown> {
  if (view.filter_mode !== "any") return prefill(view.filter, schema);
  for (const filter of view.filter ?? []) {
    const values = prefill([filter], schema);
    if (Object.keys(values).length > 0) return values;
  }
  return {};
}

/** What puts a new page on a calendar or a timeline: today, in the date the view shows. Other views need no day. */
export function dayFill(view: Pick<TagView, "type" | "date" | "start">, schema: TagSchema | null): Record<string, unknown> {
  if (view.type !== "calendar" && view.type !== "timeline") return {};
  const dates = (schema?.properties ?? []).filter((p) => p.type === "date");
  const shown = view.type === "calendar" ? view.date : view.start;
  const def = shown ? dates.find((p) => p.key === shown) : dates[0];
  return def ? { [def.key]: dayFrom(0) } : {};
}

/** What a view that spans tags and projects gives a new note besides its properties: its tags, and whether it is a card. */
export function placeOf(view: TagView): { tags: string[]; kind: "card" | "page" } {
  const filters = spans(view) ? (view.filter ?? []) : [];
  const wanted = (key: string) => filters.filter((f) => f.key === key && f.op === "is" && typeof f.value === "string" && f.value.trim() !== "").map((f) => (f.value as string).trim());
  const tags = wanted("tags");
  return { tags: view.filter_mode === "any" ? tags.slice(0, 1) : tags, kind: wanted("type")[0] === "card" ? "card" : "page" };
}

/** `fillOf` for a table that spans tags and projects: its project, type and tags are not properties. */
export function rowFill(view: TagView): Record<string, unknown> {
  const own = (view.filter ?? []).filter((f) => !["project", "type", "tags"].includes(f.key));
  return fillOf({ ...view, filter: own }, null);
}
