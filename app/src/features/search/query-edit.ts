// The filters of a search, read from what is typed and written back into it.
// The words in the field are all there is: a chip shows a part of them and
// changes that part, so a search can be typed, saved or passed on as text.
// The syntax is the core's (`index/filters.rs`). Pure.

import { addDays, dayFrom, isDay } from "../../lib/dates";
import { daySpan, dayWordOf } from "../../lib/day-words";
import { DATE_PRESETS, rangeFilter, spanOfValue, type DateFilter } from "../library/date-filter";

/** Who wrote: the person, or an agent. */
export type By = "me" | "agent";

export interface QueryFilters {
  /** `type:`, null for any. */
  kind: string | null;
  /** `project:`, the project's folder. */
  project: string | null;
  /** Every `tag:` and `#tag`, in the order typed. */
  tags: string[];
  /** `updated:`, or else `after:` and `before:` as one span of days. */
  changed: DateFilter;
  by: By | null;
}

/** A piece of a query: a word or "quoted words" (no key), or a filter. */
interface Piece {
  text: string;
  key: string | null;
  value: string;
}

const KEYS = ["tag", "project", "type", "before", "after", "on", "created", "updated", "under", "by"];
/** A "phrase", a filter whose value is in quotes, or whatever stands between two spaces. */
const PIECES = /"[^"]*"?|(?:#|[a-z]+:)"[^"]*"?|\S+/g;

function pieces(query: string): Piece[] {
  return (query.match(PIECES) ?? []).map((text) => {
    const [, mark, rest] = /^(#|[a-z]+:)(.+)$/s.exec(text) ?? [];
    const key = mark === "#" ? "tag" : (mark?.slice(0, -1) ?? null);
    const value = (rest ?? "").replace(/^"|"$/g, "");
    if (key === null || !KEYS.includes(key) || !value) return { text, key: null, value: text.replace(/^"|"$/g, "") };
    return { text, key, value: key === "tag" ? value.replace(/^#/, "") : value };
  });
}

/** The words the day presets are written with. */
const WORDS: Partial<Record<DateFilter, string>> = { today: "today", week: "this-week", "last-week": "last-week", month: "this-month", "last-month": "last-month" };

function changedOf(all: readonly Piece[], today: string, weekStart: number): DateFilter {
  // The last one typed counts, as in the core.
  const last = (key: string) => all.findLast((p) => p.key === key)?.value;
  const updated = last("updated");
  if (updated) {
    const word = dayWordOf(updated);
    const preset = DATE_PRESETS.find((p) => word !== null && WORDS[p.id] === word);
    if (preset) return preset.id;
    if (/^\d{4}-\d\d$/.test(updated) && spanOfValue(updated)) return `month:${updated}`;
    const span = spanOfValue(updated, today, weekStart);
    return span ? rangeFilter(span.from ?? "", span.to ?? "") : "any";
  }
  // Both leave out the day they name.
  const edge = (value: string | undefined, end: "from" | "to", by: number): string => {
    const word = dayWordOf(value);
    const day = word ? daySpan(word, today, weekStart)[end] : value && isDay(value) ? value : null;
    return day ? addDays(day, by) : "";
  };
  return rangeFilter(edge(last("after"), "to", 1), edge(last("before"), "from", -1));
}

export function readFilters(query: string, today = dayFrom(0), weekStart = 1): QueryFilters {
  const all = pieces(query);
  const last = (key: string) => all.findLast((p) => p.key === key)?.value.toLowerCase() ?? null;
  const by = last("by");
  return {
    kind: last("type"),
    project: last("project"),
    tags: [...new Set(all.filter((p) => p.key === "tag").map((p) => p.value.toLowerCase()))],
    changed: changedOf(all, today, weekStart),
    by: by === "me" || by === "agent" ? by : null,
  };
}

/** `query` without the filters named, or without those of them with this value. */
export function without(query: string, keys: readonly string[], value?: string): string {
  return pieces(query)
    .filter((p) => p.key === null || !keys.includes(p.key) || (value !== undefined && p.value.toLowerCase() !== value.toLowerCase()))
    .map((p) => p.text)
    .join(" ");
}

const add = (query: string, key: string, value: string): string => `${query} ${key}:${/\s/.test(value) ? `"${value}"` : value}`.trim();

/** `query` with this one filter for `key`, or with none for null. */
export function withFilter(query: string, key: "type" | "project" | "by", value: string | null): string {
  const rest = without(query, [key]);
  return value === null ? rest : add(rest, key, value);
}

/** `query` with the tag, or without it when it has it. */
export function toggleTag(query: string, tag: string): string {
  const has = readFilters(query).tags.includes(tag.toLowerCase());
  return has ? without(query, ["tag"], tag) : add(without(query, []), "tag", tag);
}

/** `query` for notes changed in these days; "any" takes every such filter out. */
export function withChanged(query: string, filter: DateFilter): string {
  const rest = without(query, ["updated", "after", "before"]);
  if (filter === "any") return rest;
  return add(rest, "updated", WORDS[filter] ?? filter.slice(filter.indexOf(":") + 1));
}

/** The words alone, without filters and quotes: what a new page is called and what a replace looks for. */
export const wordsOf = (query: string): string =>
  pieces(query)
    .filter((p) => p.key === null)
    .map((p) => p.value)
    .join(" ")
    .trim();

/** The only filter is the project's, so what is found is "in the project". */
export const onlyProject = (query: string): string | null => {
  const keys = new Set(pieces(query).flatMap((p) => p.key ?? []));
  return keys.size === 1 && keys.has("project") ? readFilters(query).project : null;
};

export const hasFilter = (query: string): boolean => pieces(query).some((p) => p.key !== null);
